-- =====================================================================
-- v80 — HPS rinci: volume & harga satuan boleh pecahan, baris judul kelompok, sampai 300 baris
-- ---------------------------------------------------------------------
--   * Volume (jumlah) boleh pecahan sampai 4 angka di belakang koma, harga satuan sampai 2 angka.
--   * Nilai tiap baris (volume × harga satuan) dibulatkan ke rupiah; JUMLAH, PPN, dan TOTAL tetap bilangan bulat.
--   * Baris judul kelompok ("judul": true, mis. "B. PEKERJAAN SIPIL") tersimpan tanpa jumlah & harga dan tidak dihitung.
--   * Maksimal 300 baris per paket (sebelumnya 50) untuk pekerjaan yang rinciannya banyak.
-- Paket yang sudah ada (bilangan bulat, tanpa judul) tidak berubah dan nilainya tetap sama.
-- Aman dijalankan ulang. Bila ada bagian yang tidak cocok, seluruh skrip dibatalkan.
-- =====================================================================
begin;

alter table public.paket_pengadaan drop constraint if exists paket_pengadaan_item_check;
alter table public.paket_pengadaan add constraint paket_pengadaan_item_check
  check (jsonb_typeof(item) = 'array' and jsonb_array_length(item) between 1 and 300);

-- Jumlah (Σ volume × harga satuan, tiap baris dibulatkan ke rupiah) — sama dengan nilaiBaris() di lib/pengadaan.ts
create or replace function app.jumlah_item(p_item jsonb, p_kolom text)
returns bigint language sql immutable set search_path = ''
as $$
  select coalesce(sum(round((e->>'jumlah')::numeric * (e->>p_kolom)::numeric)), 0)::bigint
  from jsonb_array_elements(p_item) e
$$;

-- Rapikan & periksa daftar barang/jasa HPS
create or replace function app.rapikan_item_paket(p jsonb)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare
  v jsonb := '[]'::jsonb;
  x jsonb;
  s jsonb;
  i int := 0;
  v_barang int := 0;
  v_uraian text;
  v_satuan text;
  v_ket text;
  v_baris text;
  v_spek jsonb;
  v_jumlah numeric;
  v_harga numeric;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 then raise exception 'Isi minimal satu barang/jasa'; end if;
  if jsonb_array_length(p) > 300 then raise exception 'Maksimal 300 baris barang/jasa dalam satu paket'; end if;
  for x in select value from jsonb_array_elements(p) loop
    i := i + 1;
    if jsonb_typeof(x) <> 'object' then raise exception 'Barang/jasa ke-% tidak valid', i; end if;
    v_uraian := btrim(coalesce(x->>'uraian', ''));
    if length(v_uraian) < 2 or length(v_uraian) > 200 then raise exception 'Uraian barang/jasa ke-% wajib diisi (2–200 karakter)', i; end if;
    v_ket := btrim(coalesce(x->>'ket', ''));
    if length(v_ket) > 100 then raise exception 'Keterangan barang/jasa ke-% maksimal 100 karakter', i; end if;
    -- baris judul kelompok: hanya uraian
    if x->'judul' = 'true'::jsonb then
      v := v || jsonb_build_array(jsonb_build_object(
        'uraian', v_uraian, 'judul', true, 'spesifikasi', '[]'::jsonb, 'jumlah', 0, 'satuan', '', 'hargaHps', 0, 'ket', v_ket));
      continue;
    end if;
    v_barang := v_barang + 1;
    v_satuan := btrim(coalesce(x->>'satuan', ''));
    if length(v_satuan) < 1 or length(v_satuan) > 30 then raise exception 'Satuan barang/jasa ke-% wajib diisi (maksimal 30 karakter)', i; end if;
    begin
      v_jumlah := (x->>'jumlah')::numeric;
      v_harga := (x->>'hargaHps')::numeric;
    exception when others then
      raise exception 'Jumlah dan harga satuan barang/jasa ke-% harus berupa angka', i;
    end;
    if v_jumlah is null or not (v_jumlah > 0 and v_jumlah <= 100000) or v_jumlah <> round(v_jumlah, 4) then
      raise exception 'Jumlah barang/jasa ke-% harus lebih dari 0 sampai 100.000, paling banyak 4 angka di belakang koma', i;
    end if;
    if v_harga is null or not (v_harga >= 1 and v_harga <= 10000000000) or v_harga <> round(v_harga, 2) then
      raise exception 'Harga satuan HPS barang/jasa ke-% harus Rp1 s.d. Rp10.000.000.000, paling banyak 2 angka di belakang koma', i;
    end if;
    v_spek := '[]'::jsonb;
    if jsonb_typeof(x->'spesifikasi') = 'array' then
      for s in select value from jsonb_array_elements(x->'spesifikasi') loop
        v_baris := btrim(coalesce(s #>> '{}', ''));
        if v_baris <> '' then
          if length(v_baris) > 200 then raise exception 'Satu baris spesifikasi barang/jasa ke-% maksimal 200 karakter', i; end if;
          v_spek := v_spek || to_jsonb(v_baris);
        end if;
      end loop;
    end if;
    if jsonb_array_length(v_spek) > 20 then raise exception 'Spesifikasi barang/jasa ke-% maksimal 20 baris', i; end if;
    v := v || jsonb_build_array(jsonb_build_object(
      'uraian', v_uraian, 'spesifikasi', v_spek, 'jumlah', trim_scale(v_jumlah), 'satuan', v_satuan,
      'hargaHps', trim_scale(v_harga), 'ket', v_ket));
  end loop;
  if v_barang = 0 then raise exception 'Isi minimal satu barang/jasa'; end if;
  return v;
end;
$$;

-- Ringkasan barang/jasa untuk riwayat aktivitas, mis. "2 item · HPS Rp47.917.035" (baris judul tidak dihitung)
create or replace function app.ringkas_item(p_item jsonb, p_ppn boolean)
returns text language sql immutable set search_path = ''
as $$
  select (select count(*) from jsonb_array_elements(p_item) e where not e ? 'judul') || ' item · HPS ' ||
         app.rupiah(app.total_ppn(app.jumlah_item(p_item, 'hargaHps'), p_ppn))
$$;

-- Pasang harga satuan (pembelian / penawaran / negosiasi) ke daftar barang, urut sesuai HPS; harga baris judul selalu 0
create or replace function app.pasang_harga(p_item jsonb, p_harga jsonb, p_kolom text, p_label text)
returns jsonb language plpgsql immutable set search_path = ''
as $function$
declare
  v jsonb := '[]'::jsonb;
  x jsonb;
  i int := 0;
  h numeric;
begin
  if p_harga is null or jsonb_typeof(p_harga) <> 'array' or jsonb_array_length(p_harga) <> jsonb_array_length(p_item) then
    raise exception 'Isi % untuk setiap barang/jasa', p_label;
  end if;
  for x in select value from jsonb_array_elements(p_item) loop
    if x ? 'judul' then
      h := 0;
    else
      begin
        h := (p_harga->>i)::numeric;
      exception when others then
        h := null;
      end;
      if h is null or not (h >= 1 and h <= 10000000000) or h <> round(h, 2) then
        raise exception '% barang/jasa ke-% harus lebih dari 0, paling banyak 2 angka di belakang koma', initcap(left(p_label, 1)) || substr(p_label, 2), i + 1;
      end if;
    end if;
    i := i + 1;
    v := v || jsonb_build_array(x || jsonb_build_object(p_kolom, trim_scale(h)));
  end loop;
  return v;
end;
$function$;

-- Nota Pembelian memakai pemeriksaan harga yang sama dengan penawaran & negosiasi
do $tambal$
declare
  d text := pg_get_functiondef('public.simpan_pembelian(text, jsonb)'::regprocedure);
  v_baru constant text := $b$  v_item := app.pasang_harga(p.item, v_harga, 'harga', 'harga satuan pembelian');
$b$;
  v_lama constant text := $l$  if v_harga is null or jsonb_typeof(v_harga) <> 'array' or jsonb_array_length(v_harga) <> jsonb_array_length(p.item) then
    raise exception 'Isi harga satuan untuk setiap barang/jasa';
  end if;
  for x in select value from jsonb_array_elements(p.item) loop
    begin
      v_h := (v_harga->>i)::numeric;
    exception when others then
      v_h := null;
    end;
    i := i + 1;
    if v_h is null or v_h < 1 or v_h <> trunc(v_h) or v_h > 10000000000 then
      raise exception 'Harga satuan pembelian barang/jasa ke-% harus bilangan bulat lebih dari 0', i;
    end if;
    v_item := v_item || jsonb_build_array(x || jsonb_build_object('harga', v_h::bigint));
  end loop;
$l$;
begin
  if position(v_baru in d) > 0 then return; end if; -- sudah dipasang
  if (length(d) - length(replace(d, v_lama, ''))) <> length(v_lama) then
    raise exception 'simpan_pembelian: bagian harga tidak ditemukan tepat satu kali; skrip dibatalkan, tidak ada yang berubah';
  end if;
  execute replace(d, v_lama, v_baru);
end;
$tambal$;

commit;
