-- =====================================================================
-- BELANJAKU v117 — aturan pajak PIP Makassar
--
--   Honor narasumber        PPh 21     menurut golongan penerimanya (PP 80/2010 Pasal 4; PMK 168/2023 Pasal 12 & 16)
--   Pengadaan barang        PPh 22     1,5%  (PMK 51/2025)
--   Pemeliharaan & jasa     PPh 23     2%    (PMK 141/PMK.03/2015)
--   Pekerjaan konstruksi    PPh Final  1,75% / 2,65% / 4%  (PP 9/2022 Pasal 3)
--
-- 1. pph21_honorarium() : hitungan PPh 21 tiap dokumen Honorarium per golongan penerima. Hanya jumlah orang dan jumlah rupiahnya;
--    nama, NIP & jumlah per orang tidak ikut keluar.
-- 2. simpan_aturan_pajak : cara Otomatis untuk Honorarium berarti menurut golongan penerima.
-- 3. Riwayat Aktivitas menulis "PPh Final", bukan "PPh 4(2)".
--
-- Tidak ada tabel atau data yang berubah; potongan yang sudah ditulis manual tetap. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230280000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- ---------- 1. PPh 21 honorarium ----------
/* Golongan pajak satu penerima:
   I/II, III, IV = PNS (narasumber: juga TNI, Polri & pejabat negara yang setara); bukan = narasumber bukan PNS;
   pegawai = pegawai sendiri yang bukan PNS (honornya digabung dengan gajinya, tarif efektif bulanan); belum = golongannya belum diisi */
create or replace function app.golongan_pph21(p_kelompok text, p_status text, p_golongan text)
returns text language sql immutable set search_path = ''
as $$
  select case
    when p_kelompok = 'narasumber' and x.g ~* '^bukan pns' then 'bukan'
    when p_kelompok = 'pegawai' and p_status in ('PPPK', 'Pegawai BLU', 'Lainnya') then 'pegawai'
    when p_kelompok = 'pegawai' and coalesce(p_status, '') <> 'PNS' then 'belum'
    when x.g ~* '\mIV\M' or x.g ~* '^pembina' then 'IV'
    when x.g ~* '\mIII\M' or x.g ~* '^penata' then 'III'
    -- "I" sendirian juga ada di "Tk. I", jadi harus diikuti ruangnya (I/a–I/d) atau nama pangkatnya
    when x.g ~* '\mII\M' or x.g ~* '^pengatur' or x.g ~* '\mI\s*/\s*[a-d]\M' or x.g ~* '^juru' then 'I/II'
    else 'belum' end
  from (select btrim(coalesce(p_golongan, ''))) x(g)
$$;

/* PPh 21 satu orang, dibulatkan ke bawah; null = tidak bisa dihitung dari honornya saja.
   PNS: final dari honor bruto. Bukan PNS: tarif Pasal 17 ayat (1) huruf a UU PPh × 50% honor bruto */
create or replace function app.pph21_orang(p_gol text, p_bruto bigint)
returns bigint language sql immutable set search_path = ''
as $$
  select case p_gol
    when 'I/II' then 0::bigint
    when 'III' then floor(x.b * 0.05)::bigint
    when 'IV' then floor(x.b * 0.15)::bigint
    when 'bukan' then floor(
        least(x.b * 0.5, 60000000) * 0.05
      + greatest(least(x.b * 0.5, 250000000) - 60000000, 0) * 0.15
      + greatest(least(x.b * 0.5, 500000000) - 250000000, 0) * 0.25
      + greatest(least(x.b * 0.5, 5000000000) - 500000000, 0) * 0.30
      + greatest(x.b * 0.5 - 5000000000, 0) * 0.35)::bigint
  end
  from (select p_bruto::numeric) x(b)
  where p_bruto is not null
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
      -- jumlah per orang tidak dirinci: tetap bisa dihitung bila semua penerimanya satu golongan yang tarifnya rata
      select id, gol, orang, coalesce(bruto, case when banyak_gol = 1 then total end) as bruto,
             coalesce(pph, case when banyak_gol = 1 and (gol <> 'bukan' or orang = 1 or total <= 120000000) then app.pph21_orang(gol, total) end) as pph
      from grup
    ), dokumen as (
      select id, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('gol', gol, 'orang', orang, 'bruto', bruto, 'pph', pph))
                           order by array_position(array['I/II', 'III', 'IV', 'bukan', 'pegawai', 'belum']::text[], gol)) as rincian
      from hitung group by id
    )
    select jsonb_agg(jsonb_build_object('id', id, 'rincian', rincian) order by id) from dokumen), '[]'::jsonb);
end;
$$;

-- ---------- 2. Sebutan di Riwayat Aktivitas ----------
create or replace function app.teks_pajak(x public.pajak_belanja)
returns text language sql immutable set search_path = ''
as $$
  select case when x.pengajuan_id is null then 'Mengikuti aturan'
    else 'PPN ' || app.persen(x.ppn_persen) || ' · ' ||
      case when x.pph_jenis = '' then 'tanpa PPh'
           else replace(x.pph_jenis, 'PPh 4(2)', 'PPh Final') || ' ' || coalesce(app.persen(x.pph_persen), app.rupiah(x.pph_nilai)) end
  end
$$;

create or replace function app.teks_aturan_pajak(x jsonb)
returns text language sql immutable set search_path = ''
as $$
  select case when x is null then 'Bawaan aplikasi'
    when x->>'cara' = 'manual' then 'Tulis manual'
    else 'PPN ' || app.persen((x->>'ppn')::numeric) || ' (di atas ' || app.rupiah((x->>'ppnBatas')::bigint) || ') · ' ||
      case when x->>'pphJenis' = '' then 'tanpa PPh'
           else replace(x->>'pphJenis', 'PPh 4(2)', 'PPh Final') || ' ' || app.persen((x->>'pph')::numeric) || ' (di atas ' || app.rupiah((x->>'pphBatas')::bigint) || ')' end
  end
$$;

-- ---------- 3. Simpan aturan satu tahun anggaran ----------
create or replace function public.simpan_aturan_pajak(p_tahun integer, p_isi jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_kelompok constant text[] := array[
    ['barang', 'Barang & modal'], ['jasa', 'Jasa & pemeliharaan'], ['konstruksi', 'Konstruksi'],
    ['honorarium', 'Honorarium'], ['gaji', 'Gaji'], ['remunerasi', 'Remunerasi'], ['invoice', 'Invoice']];
  v_golongan constant text := 'PPh 21 menurut golongan penerima';
  v_lama jsonb;
  v_baru jsonb := '{}'::jsonb;
  v_ubah jsonb := '[]'::jsonb;
  v_ppn numeric; v_pph numeric; v_bppn numeric; v_bpph numeric; v_jenis text;
  v text[]; -- [kode, nama] satu kelompok
  x jsonb;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'mengubah aturan pajak');
  if p_tahun is null or p_tahun not between 2020 and 2100 then raise exception 'Tahun anggaran tidak valid'; end if;
  foreach v slice 1 in array v_kelompok loop
    x := p_isi->v[1];
    if x is null or jsonb_typeof(x) <> 'object' then raise exception 'Aturan % belum lengkap', v[2]; end if;
    if coalesce(x->>'cara', '') not in ('aturan', 'manual') then raise exception 'Cara pajak % tidak dikenal', v[2]; end if;
    begin
      v_ppn := coalesce((x->>'ppn')::numeric, 0); v_pph := coalesce((x->>'pph')::numeric, 0);
      v_bppn := coalesce((x->>'ppnBatas')::numeric, 0); v_bpph := coalesce((x->>'pphBatas')::numeric, 0);
    exception when others then
      raise exception 'Aturan %: persen dan batas nilai harus berupa angka', v[2];
    end;
    v_jenis := btrim(coalesce(x->>'pphJenis', ''));
    if v_ppn < 0 or v_ppn > 20 or v_ppn <> round(v_ppn, 2) then raise exception 'Aturan %: PPN diisi 0%% sampai 20%%', v[2]; end if;
    if v_jenis not in ('', 'PPh 21', 'PPh 22', 'PPh 23', 'PPh 4(2)') then raise exception 'Aturan %: jenis PPh tidak dikenal', v[2]; end if;
    if v_pph < 0 or v_pph > 50 or v_pph <> round(v_pph, 2) then raise exception 'Aturan %: PPh diisi 0%% sampai 50%%', v[2]; end if;
    if v_jenis = '' and v_pph > 0 then raise exception 'Aturan %: pilih jenis PPh-nya', v[2]; end if;
    if least(v_bppn, v_bpph) < 0 or greatest(v_bppn, v_bpph) > 999999999999 or v_bppn <> trunc(v_bppn) or v_bpph <> trunc(v_bpph) then
      raise exception 'Aturan %: batas nilai harus bilangan bulat, minimal Rp0', v[2];
    end if;
    -- v117: honorarium otomatis selalu PPh 21 menurut golongan penerimanya, tanpa PPN dan tanpa persen sendiri
    if v[1] = 'honorarium' and x->>'cara' = 'aturan' then
      v_ppn := 0; v_bppn := 0; v_jenis := 'PPh 21'; v_pph := 0; v_bpph := 0;
    end if;
    v_baru := v_baru || jsonb_build_object(v[1], jsonb_build_object('cara', x->>'cara', 'ppn', v_ppn, 'ppnBatas', v_bppn, 'pphJenis', v_jenis, 'pph', v_pph, 'pphBatas', v_bpph));
  end loop;

  perform pg_advisory_xact_lock(hashtext('belanjaku.aturan_pajak'));
  -- tahun yang belum punya aturan sendiri memakai aturan tahun terakhir sebelumnya
  select a.isi into v_lama from public.aturan_pajak a where a.tahun <= p_tahun order by a.tahun desc limit 1;
  if v_lama = v_baru then return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb); end if;
  insert into public.aturan_pajak (tahun, isi, diubah_oleh, updated_at) values (p_tahun, v_baru, v_saya.id, now())
  on conflict (tahun) do update set isi = excluded.isi, diubah_oleh = excluded.diubah_oleh, updated_at = now();

  foreach v slice 1 in array v_kelompok loop
    if v_lama->v[1] is distinct from v_baru->v[1] then
      v_ubah := v_ubah || jsonb_build_array(app.ubah(v[2],
        case when v[1] = 'honorarium' and v_lama->v[1]->>'cara' = 'aturan' then v_golongan else app.teks_aturan_pajak(v_lama->v[1]) end,
        case when v[1] = 'honorarium' and v_baru->v[1]->>'cara' = 'aturan' then v_golongan else app.teks_aturan_pajak(v_baru->v[1]) end));
    end if;
  end loop;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pajak', 'mengubah aturan pajak', 'ATURAN-PAJAK-' || p_tahun, 'Aturan pajak TA ' || p_tahun, v_ubah);
  return jsonb_build_object('berubah', true, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

-- ---------- 4. Hak panggil ----------
revoke all on function app.golongan_pph21(text, text, text), app.pph21_orang(text, bigint), app.teks_pajak(public.pajak_belanja), app.teks_aturan_pajak(jsonb) from public, anon, authenticated;
revoke all on function public.pph21_honorarium(), public.simpan_aturan_pajak(integer, jsonb) from public, anon;
grant execute on function public.pph21_honorarium(), public.simpan_aturan_pajak(integer, jsonb) to authenticated;

commit;
