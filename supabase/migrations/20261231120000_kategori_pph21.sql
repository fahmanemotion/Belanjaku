-- =====================================================================
-- BELANJAKU v119 — tiga kategori PPh 21
--
--   PPh 21 PNS          : 0%, 2,5%, 5%, atau 15% (honorarium otomatis: golongan I–II 0%, III 5%, IV 15%)
--   PPh 21 Non PNS      : 5% dari honor
--   PPh 21 Luar Negeri  : 20% dari honor
--
-- 1. pajak_belanja & simpan_pajak menerima ketiga kategori. "PPh 21" tanpa kategori tetap sah untuk dokumen yang penerimanya beda kategori.
-- 2. Hitungan otomatis honorarium: narasumber non PNS 5% (sebelumnya 5% × 50% honor = 2,5%), narasumber luar negeri 20%.
--
-- Data yang tersimpan tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261231110000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- ---------- 1. Kategori yang bisa dicatat ----------
alter table public.pajak_belanja drop constraint if exists pajak_belanja_pph_jenis_check;
alter table public.pajak_belanja add constraint pajak_belanja_pph_jenis_check
  check (pph_jenis in ('', 'PPh 21', 'PPh 21 PNS', 'PPh 21 Non PNS', 'PPh 21 Luar Negeri', 'PPh 22', 'PPh 23', 'PPh 4(2)'));

create or replace function public.simpan_pajak(p_id text, p_data jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_ppn numeric;
  v_jenis text := btrim(coalesce(p_data->>'pphJenis', ''));
  v_persen numeric;
  v_nilai numeric;
  g public.pengajuan;
  v_lama public.pajak_belanja;
  v_baru public.pajak_belanja;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'mengatur pajak belanja');
  select * into g from public.pengajuan k where k.id = p_id and k.deleted_at is null for update;
  if g.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if g.jenis_dokumen = 'Perjadin' then raise exception 'Perjadin tidak masuk rekap pajak'; end if;
  if g.dana <> 'RM' and g.pencairan_nomor is null then raise exception 'Kegiatan % belum dicairkan, jadi pajaknya belum bisa diatur', g.id; end if;
  select * into v_lama from public.pajak_belanja b where b.pengajuan_id = g.id;

  if p_data is null then
    if v_lama.pengajuan_id is null then return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb); end if;
    delete from public.pajak_belanja b where b.pengajuan_id = g.id;
  else
    begin
      v_ppn := (p_data->>'ppnPersen')::numeric;
      v_persen := (p_data->>'pphPersen')::numeric;
      v_nilai := (p_data->>'pphNilai')::numeric;
    exception when others then
      raise exception 'Persen dan nilai pajak harus berupa angka';
    end;
    if v_jenis not in ('', 'PPh 21', 'PPh 21 PNS', 'PPh 21 Non PNS', 'PPh 21 Luar Negeri', 'PPh 22', 'PPh 23', 'PPh 4(2)') then raise exception 'Jenis PPh tidak dikenal'; end if;
    if v_jenis = '' then
      v_persen := 0; v_nilai := null;
    elsif num_nonnulls(v_persen, v_nilai) <> 1 then
      raise exception 'Isi potongan % dalam persen atau rupiah', v_jenis;
    end if;
    if v_ppn is null or v_ppn not between 0 and 20 or v_ppn <> round(v_ppn, 2) then
      raise exception 'PPN diisi 0%% sampai 20%%, paling banyak dua angka di belakang koma';
    end if;
    if v_persen is not null and (v_persen not between 0 and 50 or v_persen <> round(v_persen, 2)) then
      raise exception '% diisi 0%% sampai 50%%, paling banyak dua angka di belakang koma', v_jenis;
    end if;
    if v_nilai is not null and (v_nilai < 0 or v_nilai <> trunc(v_nilai)) then raise exception 'Nilai PPh harus bilangan bulat, minimal Rp0'; end if;
    if v_nilai > round(g.nilai * 100 / (100 + v_ppn)) then
      raise exception 'Nilai PPh tidak boleh melebihi nilai kegiatan sebelum PPN (%)', app.rupiah(round(g.nilai * 100 / (100 + v_ppn))::bigint);
    end if;
    if v_lama.pengajuan_id is not null
       and (v_lama.ppn_persen, v_lama.pph_jenis, v_lama.pph_persen, v_lama.pph_nilai, v_lama.nilai_dasar) is not distinct from (v_ppn, v_jenis, v_persen, v_nilai::bigint, g.nilai) then
      return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb);
    end if;
    insert into public.pajak_belanja (pengajuan_id, ppn_persen, pph_jenis, pph_persen, pph_nilai, nilai_dasar, diubah_oleh, updated_at)
    values (g.id, v_ppn, v_jenis, v_persen, v_nilai, g.nilai, v_saya.id, now())
    on conflict (pengajuan_id) do update
      set ppn_persen = excluded.ppn_persen, pph_jenis = excluded.pph_jenis, pph_persen = excluded.pph_persen,
          pph_nilai = excluded.pph_nilai, nilai_dasar = excluded.nilai_dasar, diubah_oleh = excluded.diubah_oleh, updated_at = now()
    returning * into v_baru;
  end if;

  v_akt := app.catat(v_saya.id, 'Ubah', 'Pajak',
    case when p_data is null then 'mengembalikan pajak ke aturan' else 'mengatur pajak belanja' end,
    g.id, left(g.uraian, 200),
    jsonb_build_array(app.ubah('Pajak', app.teks_pajak(v_lama), app.teks_pajak(v_baru))), null, g.unit);
  return jsonb_build_object('berubah', true, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

-- ---------- 2. Hitungan otomatis honorarium ----------
/* Golongan pajak satu penerima:
   I/II, III, IV = PNS (narasumber: juga TNI, Polri & pejabat negara yang setara); bukan = narasumber non PNS; luar = narasumber luar negeri;
   pegawai = pegawai sendiri yang bukan PNS (honornya digabung dengan gajinya, tarif efektif bulanan); belum = golongannya belum diisi */
create or replace function app.golongan_pph21(p_kelompok text, p_status text, p_golongan text)
returns text language sql immutable set search_path = ''
as $$
  select case
    when p_kelompok = 'narasumber' and x.g ~* '^(non|bukan) pns' then 'bukan'
    when p_kelompok = 'narasumber' and x.g ~* '^luar negeri' then 'luar'
    when p_kelompok = 'pegawai' and p_status in ('PPPK', 'Pegawai BLU', 'Lainnya') then 'pegawai'
    when p_kelompok = 'pegawai' and coalesce(p_status, '') <> 'PNS' then 'belum'
    when x.g ~* '\mIV\M' or x.g ~* '^pembina' then 'IV'
    when x.g ~* '\mIII\M' or x.g ~* '^penata' then 'III'
    -- "I" sendirian juga ada di "Tk. I", jadi harus diikuti ruangnya (I/a–I/d) atau nama pangkatnya
    when x.g ~* '\mII\M' or x.g ~* '^pengatur' or x.g ~* '\mI\s*/\s*[a-d]\M' or x.g ~* '^juru' then 'I/II'
    else 'belum' end
  from (select btrim(coalesce(p_golongan, ''))) x(g)
$$;

/* PPh 21 satu orang dari honor brutonya, dibulatkan ke bawah; null = tidak bisa dihitung dari honornya saja */
create or replace function app.pph21_orang(p_gol text, p_bruto bigint)
returns bigint language sql immutable set search_path = ''
as $$
  select floor(p_bruto::numeric * case p_gol when 'I/II' then 0 when 'III' then 5 when 'IV' then 15 when 'bukan' then 5 when 'luar' then 20 end / 100)::bigint
$$;

create or replace function public.pph21_honorarium()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.wajib_profil();
  if not app.punya_izin('belanja.lihatSemua') then return '[]'::jsonb; end if;
  return coalesce((
    with orang as (
      select k.id, k.nilai as total, app.golongan_pph21(o.kelompok, o.status, o.golongan) as gol, z.nilai
      from public.pengajuan k
      join public.pengajuan_penerima z on z.pengajuan_id = k.id
      join public.penerima o on o.id = z.penerima_id
      where k.deleted_at is null and k.jenis_dokumen = 'Honorarium'
    ), grup as (
      select id, total, gol, count(*) as orang, sum(nilai)::bigint as bruto, sum(app.pph21_orang(gol, nilai))::bigint as pph,
             count(*) over (partition by id) as banyak_gol
      from orang group by id, total, gol
    ), hitung as (
      -- jumlah per orang tidak dirinci: tetap bisa dihitung bila semua penerimanya satu golongan
      select id, gol, orang, coalesce(bruto, case when banyak_gol = 1 then total end) as bruto,
             coalesce(pph, case when banyak_gol = 1 then app.pph21_orang(gol, total) end) as pph
      from grup
    ), dokumen as (
      select id, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('gol', gol, 'orang', orang, 'bruto', bruto, 'pph', pph))
                           order by array_position(array['I/II', 'III', 'IV', 'bukan', 'luar', 'pegawai', 'belum']::text[], gol)) as rincian
      from hitung group by id
    )
    select jsonb_agg(jsonb_build_object('id', id, 'rincian', rincian) order by id) from dokumen), '[]'::jsonb);
end;
$$;

-- ---------- 3. Hak panggil ----------
revoke all on function app.golongan_pph21(text, text, text), app.pph21_orang(text, bigint) from public, anon, authenticated;
revoke all on function public.simpan_pajak(text, jsonb), public.pph21_honorarium() from public, anon;
grant execute on function public.simpan_pajak(text, jsonb), public.pph21_honorarium() to authenticated;

commit;
