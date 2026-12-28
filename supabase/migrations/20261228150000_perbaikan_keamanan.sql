-- =====================================================================
-- BELANJAKU v62 — perbaikan hasil pemeriksaan bug & celah keamanan
--
-- 1. Sisa anggaran memakai FA Detail TAHUN DOKUMEN, bukan FA Detail tahun terbaru. Dokumen 2026 tetap memotong pagu 2026
--    walaupun FA Detail 2027 sudah diunggah. Pengesahan ditolak bila FA Detail tahun dokumennya belum diunggah.
-- 2. "Sudah disahkan" ikut menghitung pengesahan bertanggal setelah periode FA Detail berakhir. Mengunggah FA Detail
--    periode lama tidak lagi membuat sisa anggaran tampak utuh.
-- 3. Akun auth baru menjadi Administrator hanya pada pemasangan pertama (tabel pengguna masih kosong).
-- 4. simpan_nota_dinas menolak paket alur Kontrak (sebelumnya batas HPS ≤ pagu bisa dilewati).
-- 5. Dokumen milik akun yang dihapus / nonaktif bisa diubah dan dihapus Administrator.
-- 6. Ganti MAK saat pengesahan ikut mengganti MAK paketnya (dokumen cetak).
-- 7. Tanggal pengesahan belanja RM tidak boleh sebelum tanggal dokumennya.
-- Tidak ada data yang diubah atau dihapus. Aman dijalankan ulang.
-- =====================================================================

-- 1. Hari terakhir periode FA Detail: 'Oktober 2026' → 2026-10-31; null bila formatnya lain
create or replace function app.akhir_periode(p_periode text)
returns date language sql immutable set search_path = ''
as $function$
  select (make_date(substring(p_periode from '([0-9]{4})\s*$')::integer, b.ke::integer, 1) + interval '1 month' - interval '1 day')::date
  from unnest(array['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'])
    with ordinality as b(nama, ke)
  where b.nama = lower(substring(p_periode from '^\s*([A-Za-z]+)\s+20[0-9]{2}\s*$'))
$function$;
revoke all on function app.akhir_periode(text) from public, anon, authenticated;

-- Sisa MAK pada FA Detail tahun dokumen. Bila FA Detail tahun itu belum diunggah, dipakai FA Detail tahun terbaru
-- (hanya untuk memastikan MAK dikenal saat dokumen dicatat; batas anggaran diperiksa saat pengesahan).
create or replace function app.sisa_mak(p_mak text, p_tahun integer)
returns bigint language sql stable security definer set search_path = ''
as $function$
  select m.pagu - app.lock_efektif(m.unggahan_id, m.kode, m.lock) - m.realisasi
  from public.pok_mak m
  join public.pok_unggahan u on u.id = m.unggahan_id and u.aktif
  where m.kode = p_mak
    and u.tahun = coalesce(
      (select x.tahun from public.pok_unggahan x where x.aktif and x.tahun = p_tahun),
      (select max(x.tahun) from public.pok_unggahan x where x.aktif))
$function$;
revoke all on function app.sisa_mak(text, integer) from public, anon, authenticated;

-- 2. Sisa anggaran per MAK dan tahun dokumen (kolom hasil bertambah, jadi fungsi lama diganti)
drop function if exists app.anggaran_pengesahan(text[]);
create function app.anggaran_pengesahan(p_ids text[])
returns table (mak text, tahun integer, fa_ada boolean, ada boolean, sisa_fa bigint, terpakai bigint, usul bigint, jumlah integer, berlaku_sejak timestamptz)
language sql stable security definer set search_path = ''
as $function$
  with pilih as (
    select k.mak, extract(year from k.tanggal)::integer as tahun, sum(k.nilai)::bigint as usul, count(*)::integer as jumlah
    from public.pengajuan k
    where k.id = any(p_ids) and k.deleted_at is null and k.pengesahan_nomor is null
    group by 1, 2
  )
  select
    p.mak,
    p.tahun,
    u.id is not null,
    m.kode is not null,
    (m.pagu - app.lock_efektif(m.unggahan_id, m.kode, m.lock) - m.realisasi)::bigint,
    -- sudah disahkan tetapi belum termasuk realisasi FA Detail: dibuat setelah FA Detail diunggah,
    -- atau bertanggal setelah periode FA Detail itu berakhir
    coalesce((
      select sum(k.nilai)
      from public.pengajuan k
      join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
      where k.mak = p.mak and extract(year from k.tanggal)::integer = p.tahun and k.deleted_at is null
        and (rs.created_at >= u.created_at or rs.tanggal > app.akhir_periode(u.periode))
    ), 0)::bigint,
    p.usul,
    p.jumlah,
    u.created_at
  from pilih p
  left join public.pok_unggahan u on u.aktif and u.tahun = p.tahun
  left join public.pok_mak m on m.unggahan_id = u.id and m.kode = p.mak
  order by p.mak, p.tahun
$function$;
revoke all on function app.anggaran_pengesahan(text[]) from public, anon, authenticated;

create or replace function app.periksa_anggaran_pengesahan(p_ids text[])
returns void language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_tahun text;
  v_tidak_ada text;
  v_kurang text;
begin
  select string_agg(distinct a.tahun::text, ', ') into v_tahun
  from app.anggaran_pengesahan(p_ids) a where not a.fa_ada;
  if v_tahun is not null then
    raise exception 'FA Detail TA % belum diunggah. Unggah lebih dulu sebelum mengesahkan dokumen tahun itu.', v_tahun;
  end if;

  select string_agg(a.mak || ' (TA ' || a.tahun || ')', ', ' order by a.mak, a.tahun) into v_tidak_ada
  from app.anggaran_pengesahan(p_ids) a where not a.ada;
  if v_tidak_ada is not null then
    raise exception 'MAK % tidak ada di FA Detail (Kertas Kerja POK) yang aktif. Unggah FA Detail terbaru sebelum mengesahkan.', v_tidak_ada;
  end if;

  select string_agg(format('MAK %s (TA %s): akan disahkan %s, sisa %s', a.mak, a.tahun, app.rupiah(a.usul), app.rupiah(a.sisa_fa - a.terpakai)), '; ' order by a.mak, a.tahun)
    into v_kurang
  from app.anggaran_pengesahan(p_ids) a
  where a.usul > a.sisa_fa - a.terpakai;
  if v_kurang is not null then
    raise exception 'Sisa anggaran tidak mencukupi — %. Hapus centang kegiatan pada MAK tersebut atau unggah FA Detail terbaru.', v_kurang;
  end if;
end;
$function$;

create or replace function public.cek_anggaran_pengesahan(p_ids text[])
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
begin
  perform app.wajib_izin('pengesahan.sahkan', 'memeriksa sisa anggaran pengesahan');
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'mak', a.mak, 'tahun', a.tahun, 'faAda', a.fa_ada, 'ada', a.ada, 'sisaFa', a.sisa_fa, 'terpakai', a.terpakai,
      'usul', a.usul, 'jumlah', a.jumlah,
      'berlakuSejak', to_char(a.berlaku_sejak at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'))) order by a.mak, a.tahun)
    from app.anggaran_pengesahan(p_ids) a
  ), '[]'::jsonb);
end;
$function$;

-- Pencatatan belanja: MAK diperiksa pada FA Detail tahun dokumen
create or replace function app.periksa_isi_pengajuan(p jsonb, v_profil pengguna)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_mak text := btrim(coalesce(p->>'mak', ''));
  v_dana text := p->>'dana';
  v_nilai numeric;
begin
  if length(btrim(coalesce(p->>'uraian', ''))) < 3 then raise exception 'Uraian kegiatan minimal 3 karakter'; end if;
  if coalesce(p->>'jenisDokumen', '') not in ('Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Perjadin') then raise exception 'Jenis dokumen tidak dikenal'; end if;
  if length(btrim(coalesce(p->>'noDokumen', ''))) = 0 then raise exception 'Nomor dokumen wajib diisi'; end if;
  if not exists (select 1 from public.penyedia x where x.id = (p->>'penyediaId')::uuid and x.aktif and x.deleted_at is null) then
    raise exception 'Penyedia tidak ditemukan atau tidak aktif';
  end if;
  if not exists (select 1 from public.unit_kerja u where u.kode = p->>'unit' and u.aktif and u.deleted_at is null) then
    raise exception 'Unit kerja tidak ditemukan atau tidak aktif';
  end if;
  if not exists (select 1 from public.izin_peran i where i.peran = v_profil.peran and i.izin = 'belanja.lihatSemua')
     and p->>'unit' is distinct from v_profil.unit then
    raise exception 'Peran Anda hanya dapat mencatat belanja untuk unitnya sendiri';
  end if;
  if coalesce(v_dana, '') not in ('RM', 'BLU') then raise exception 'Sumber dana harus RM atau BLU'; end if;
  if v_mak !~ '^[0-9]{4}\.[A-Z]{3}\.[0-9]{3}\.[0-9]{3}\.[0-9A-Z]{1,3}\.[0-9]{6}$' then raise exception 'Format MAK tidak valid: %', v_mak; end if;
  if (v_dana = 'BLU') <> (left(right(v_mak, 6), 3) in ('525', '537')) then
    raise exception 'MAK % tidak sesuai untuk sumber dana %', v_mak, v_dana;
  end if;
  begin
    v_nilai := (p->>'nilai')::numeric;
  exception when others then
    raise exception 'Nilai harus berupa angka';
  end;
  if v_nilai is null or v_nilai <= 0 or v_nilai <> trunc(v_nilai) then raise exception 'Nilai harus bilangan bulat lebih dari 0'; end if;
  if v_nilai > 999999999999999 then raise exception 'Nilai terlalu besar'; end if;
  if (p->>'tanggal') is null then raise exception 'Tanggal dokumen wajib diisi'; end if;
  -- Sisa anggaran MAK sengaja tidak diperiksa di sini; batasnya berlaku saat pengesahan.
  if app.sisa_mak(v_mak, extract(year from (p->>'tanggal')::date)::integer) is null then
    raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak;
  end if;
end;
$function$;

-- 3. Akun auth baru: Administrator hanya untuk pemasangan pertama
create or replace function app.pengguna_auth_baru()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if not exists (select 1 from public.pengguna) then
    insert into public.pengguna (auth_id, nama, email, peran, unit, aktif)
    values (
      new.id,
      coalesce(nullif(btrim(new.raw_user_meta_data->>'nama'), ''), initcap(replace(split_part(new.email, '@', 1), '.', ' '))),
      lower(new.email),
      'Administrator',
      null,
      true
    )
    on conflict do nothing;
  end if;
  return new;
end;
$function$;

-- 4. Nota dinas: isi bersama kedua alur (app, tidak bisa dipanggil dari luar) + pintu masuk per alur
create or replace function app.simpan_nota_dinas_inti(p_id text, p_data jsonb, p_alur text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  v_pekerjaan text := btrim(coalesce(p_data->>'pekerjaan', ''));
  v_unit text := p_data->>'unit';
  v_dana text := p_data->>'dana';
  v_mak text := btrim(coalesce(p_data->>'mak', ''));
  v_nomor text;
  v_tanggal date;
  v_ppn boolean;
  v_item jsonb;
  v_ppk uuid;
  v_total bigint;
  v_tahun smallint;
  v_id text;
  v_ubah jsonb := '[]'::jsonb;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pengadaan.ppk', 'menerbitkan nota dinas pengadaan');
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Isian nota dinas tidak valid'; end if;
  if length(v_pekerjaan) < 3 or length(v_pekerjaan) > 300 then raise exception 'Nama pekerjaan wajib diisi (3–300 karakter)'; end if;
  if not exists (select 1 from public.unit_kerja u where u.kode = v_unit and u.aktif and u.deleted_at is null) then
    raise exception 'Unit kerja tidak ditemukan atau tidak aktif';
  end if;
  if coalesce(v_dana, '') not in ('RM', 'BLU') then raise exception 'Sumber dana harus RM atau BLU'; end if;
  if v_mak !~ '^[0-9]{4}\.[A-Z]{3}\.[0-9]{3}\.[0-9]{3}\.[0-9A-Z]{1,3}\.[0-9]{6}$' then raise exception 'Format MAK tidak valid: %', v_mak; end if;
  if (v_dana = 'BLU') <> (left(right(v_mak, 6), 3) in ('525', '537')) then
    raise exception 'MAK % tidak sesuai untuk sumber dana %', v_mak, v_dana;
  end if;
  v_nomor := app.nomor_isian(p_data->>'ndNomor', 'Nomor nota dinas');
  v_tanggal := app.tanggal_isian(p_data->>'ndTanggal', 'Tanggal nota dinas');
  if app.sisa_mak(v_mak, extract(year from v_tanggal)::integer) is null then
    raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak;
  end if;
  v_ppn := coalesce((p_data->>'ppn')::boolean, true);
  v_item := app.rapikan_item_paket(p_data->'item');
  v_total := app.total_ppn(app.jumlah_item(v_item, 'hargaHps'), v_ppn);
  if v_total > 1000000000000 then raise exception 'Total HPS terlalu besar (maksimal Rp1.000.000.000.000)'; end if;
  -- PPK dibatasi per sumber dana: paket RM → PPK RM, paket BLU → PPK BLU
  if v_saya.peran in ('PPK RM', 'PPK BLU') and v_saya.peran <> 'PPK ' || v_dana then
    raise exception 'Akun % hanya dapat menangani paket sumber dana %', v_saya.peran, substr(v_saya.peran, 5) using errcode = '42501';
  end if;
  v_ppk := app.pilih_pejabat(v_saya, 'PPK ' || v_dana, p_data->>'ppkId');

  -- Paket baru
  if p_id is null then
    v_tahun := extract(year from v_tanggal)::smallint;
    v_id := 'PKT-' || v_tahun || '-' || lpad(app.nomor_berikut('paket', v_tahun)::text, 4, '0');
    insert into public.paket_pengadaan (id, tahun, pekerjaan, unit, dana, mak, item, ppn, nd_nomor, nd_tanggal, ppk_id, dibuat_oleh)
    values (v_id, v_tahun, v_pekerjaan, v_unit, v_dana, v_mak, v_item, v_ppn, v_nomor, v_tanggal, v_ppk, v_saya.id);
    v_akt := app.catat(v_saya.id, 'Buat', 'Pengadaan', 'menerbitkan nota dinas & HPS', v_id, v_pekerjaan, null,
      'ND ' || v_nomor || ' · ' || app.ringkas_item(v_item, v_ppn), v_unit);
    return jsonb_build_object('berubah', 1, 'paket', app.json_paket(v_id), 'aktivitas', jsonb_build_array(v_akt));
  end if;

  -- Ubah: hanya selama Surat Pesanan belum terbit
  select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  if p.alur <> p_alur then
    raise exception 'Paket % memakai alur %; ubah lewat modul %', p_id, p.alur, case when p.alur = 'Kontrak' then 'Kontrak' else 'Pengadaan' end;
  end if;
  if p.tahap <> 1 then
    raise exception 'Nota dinas % tidak bisa diubah karena tahap berikutnya sudah terbit. Minta Pejabat Pengadaan membatalkannya lebih dulu.', p_id;
  end if;
  perform app.wajib_pejabat_paket(v_saya, p.ppk_id, 'PPK', 'mengubah nota dinas', p_id);
  if v_saya.peran <> 'Administrator' then v_ppk := p.ppk_id; end if;
  if extract(year from v_tanggal) <> p.tahun then raise exception 'Tanggal nota dinas harus pada tahun anggaran %', p.tahun; end if;

  if p.pekerjaan <> v_pekerjaan then v_ubah := v_ubah || app.ubah('Pekerjaan', p.pekerjaan, v_pekerjaan); end if;
  if p.unit <> v_unit then
    v_ubah := v_ubah || app.ubah('Unit kerja', (select nama from public.unit_kerja where kode = p.unit), (select nama from public.unit_kerja where kode = v_unit));
  end if;
  if p.dana <> v_dana then v_ubah := v_ubah || app.ubah('Sumber dana', p.dana, v_dana); end if;
  if p.mak <> v_mak then v_ubah := v_ubah || app.ubah('MAK', p.mak, v_mak); end if;
  if p.nd_nomor <> v_nomor then v_ubah := v_ubah || app.ubah('No. nota dinas', p.nd_nomor, v_nomor); end if;
  if p.nd_tanggal <> v_tanggal then v_ubah := v_ubah || app.ubah('Tanggal nota dinas', app.tgl(p.nd_tanggal), app.tgl(v_tanggal)); end if;
  if p.ppk_id <> v_ppk then
    v_ubah := v_ubah || app.ubah('PPK', (select nama from public.pengguna where id = p.ppk_id), (select nama from public.pengguna where id = v_ppk));
  end if;
  if p.ppn <> v_ppn then v_ubah := v_ubah || app.ubah('PPN 11%', case when p.ppn then 'Ya' else 'Tidak' end, case when v_ppn then 'Ya' else 'Tidak' end); end if;
  -- harga pembelian lama (dari nota yang dibatalkan) ikut terhapus bila daftar barang berubah
  if (select coalesce(jsonb_agg(e.value - 'harga' - 'hargaTawar' order by e.ordinality), '[]'::jsonb) from jsonb_array_elements(p.item) with ordinality e) = v_item then
    v_item := p.item;
  else
    v_ubah := v_ubah || app.ubah('Barang/jasa', app.ringkas_item(p.item, p.ppn), app.ringkas_item(v_item, v_ppn));
  end if;

  if jsonb_array_length(v_ubah) = 0 then
    return jsonb_build_object('berubah', 0, 'paket', app.json_paket(p_id), 'aktivitas', '[]'::jsonb);
  end if;
  update public.paket_pengadaan set
    pekerjaan = v_pekerjaan, unit = v_unit, dana = v_dana, mak = v_mak, nd_nomor = v_nomor, nd_tanggal = v_tanggal,
    ppk_id = v_ppk, ppn = v_ppn, item = v_item
  where id = p_id;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengubah nota dinas & HPS', p_id, v_pekerjaan, v_ubah, null, v_unit);
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'paket', app.json_paket(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;
revoke all on function app.simpan_nota_dinas_inti(text, jsonb, text) from public, anon, authenticated;

create or replace function public.simpan_nota_dinas(p_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
begin
  return app.simpan_nota_dinas_inti(p_id, p_data, 'Kwitansi');
end;
$function$;

create or replace function public.simpan_nota_dinas_kontrak(p_id text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  r jsonb;
  k jsonb := p_data->'kontrak';
  v_id text;
  v_nd jsonb;
  v_hps bigint;
  v_ubah jsonb;
  v_akt jsonb;
  v_label constant jsonb := '{"kegiatan":"Nama kegiatan","jenis":"Jenis pengadaan","pagu":"Pagu anggaran","jangkaHari":"Jangka waktu (hari)","syarat":"Bidang/sub bidang"}';
begin
  v_saya := app.wajib_izin('pengadaan.ppk', 'menerbitkan nota dinas pengadaan');
  if k is null or jsonb_typeof(k) <> 'object' then raise exception 'Isian kontrak tidak valid'; end if;
  v_nd := jsonb_build_object(
    'kegiatan', app.teks_isian(k->>'kegiatan', 'Nama kegiatan', 3, 300),
    'jenis', app.teks_isian(k->>'jenis', 'Jenis pengadaan', 3, 100),
    'pagu', app.bulat_isian(k->>'pagu', 'Pagu anggaran', 1, 1000000000000),
    'jangkaHari', app.bulat_isian(k->>'jangkaHari', 'Jangka waktu pelaksanaan', 1, 365),
    'syarat', app.teks_isian(k->>'syarat', 'Bidang/sub bidang penyedia', 3, 300));
  if p_id is not null then
    select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
    if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
    if p.alur <> 'Kontrak' then raise exception 'Paket % memakai alur Kwitansi', p_id; end if;
  end if;

  r := app.simpan_nota_dinas_inti(p_id, p_data, 'Kontrak');
  v_id := r->'paket'->>'id';
  select app.total_ppn(app.jumlah_item(x.item, 'hargaHps'), x.ppn) into v_hps from public.paket_pengadaan x where x.id = v_id;
  if v_hps > (v_nd->>'pagu')::bigint then
    raise exception 'Total HPS % melebihi pagu anggaran %', app.rupiah(v_hps), app.rupiah((v_nd->>'pagu')::bigint);
  end if;

  if p_id is null then
    update public.paket_pengadaan set alur = 'Kontrak', kontrak = jsonb_build_object('nd', v_nd) where id = v_id;
    return r || jsonb_build_object('paket', app.json_paket(v_id));
  end if;

  v_ubah := app.beda_tahap(p.kontrak->'nd', v_nd, v_label);
  if jsonb_array_length(v_ubah) = 0 then return r || jsonb_build_object('paket', app.json_paket(v_id)); end if;
  update public.paket_pengadaan set kontrak = kontrak || jsonb_build_object('nd', v_nd) where id = v_id;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengubah data kontrak pada nota dinas', v_id, r->'paket'->>'pekerjaan', v_ubah, null, r->'paket'->>'unit');
  return r || jsonb_build_object('berubah', (r->>'berubah')::int + jsonb_array_length(v_ubah), 'paket', app.json_paket(v_id),
                                 'aktivitas', (r->'aktivitas') || jsonb_build_array(v_akt));
end;
$function$;

-- 5. Dokumen milik akun yang dihapus / nonaktif
create or replace function app.wajib_pemilik(p_id text, v_saya pengguna, p_aksi text)
 RETURNS pengajuan
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k public.pengajuan;
  v_paket text;
begin
  select * into k from public.pengajuan where id = p_id and deleted_at is null for update;
  if k.id is null then raise exception 'Dokumen belanja % tidak ditemukan', p_id; end if;
  select x.id into v_paket from public.paket_pengadaan x where x.pengajuan_id = p_id;
  if v_paket is not null then
    raise exception '% terbit dari paket pengadaan %; ubah atau batalkan lewat modul Pengadaan', p_id, v_paket;
  end if;
  -- Pencatat sudah dihapus / nonaktif: Administrator mengambil alih agar dokumennya tidak terkunci selamanya
  if k.dibuat_oleh <> v_saya.id and not (v_saya.peran = 'Administrator' and exists (
       select 1 from public.pengguna x where x.id = k.dibuat_oleh and (not x.aktif or x.deleted_at is not null))) then
    raise exception 'Hanya % (pencatat dokumen) yang dapat % %',
      (select nama from public.pengguna where id = k.dibuat_oleh), p_aksi, p_id using errcode = '42501';
  end if;
  if k.pencairan_nomor is not null then
    raise exception '% sudah dicairkan pada % sehingga tidak bisa diubah atau dihapus', p_id, k.pencairan_nomor;
  end if;
  return k;
end;
$function$;

-- 6. Ganti MAK ikut mengganti MAK paket
create or replace function public.ganti_mak_pengajuan(p_id text, p_mak text, p_alasan text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_mak text := btrim(coalesce(p_mak, ''));
  v_catatan text := coalesce(nullif(btrim(coalesce(p_alasan, '')), ''), 'Penyesuaian MAK saat pengesahan');
  v_paket text;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pengesahan.sahkan', 'mengganti MAK kegiatan');
  select * into k from public.pengajuan where id = p_id and deleted_at is null for update;
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan', p_id; end if;
  if k.pengesahan_nomor is not null then
    raise exception 'Kegiatan % sudah disahkan (%); batalkan rekap pengesahannya lebih dulu', p_id, k.pengesahan_nomor;
  end if;
  if v_mak !~ '^[0-9]{4}\.[A-Z]{3}\.[0-9]{3}\.[0-9]{3}\.[0-9A-Z]{1,3}\.[0-9]{6}$' then raise exception 'Format MAK tidak valid: %', v_mak; end if;
  if v_mak = k.mak then raise exception 'MAK baru sama dengan MAK sekarang'; end if;
  if (k.dana = 'BLU') <> (left(right(v_mak, 6), 3) in ('525', '537')) then
    raise exception 'MAK % tidak sesuai untuk sumber dana %', v_mak, k.dana;
  end if;
  if app.sisa_mak(v_mak, extract(year from k.tanggal)::integer) is null then
    raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak;
  end if;
  if not exists (select 1 from public.akun a where a.kode = right(v_mak, 6) and a.deleted_at is null) then
    raise exception 'Akun % belum ada di Referensi Akun Belanja. Tambahkan dulu di modul Referensi.', right(v_mak, 6);
  end if;

  update public.pengajuan set mak = v_mak where id = p_id;
  v_akt := jsonb_build_array(app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengganti MAK', p_id, k.uraian,
                     jsonb_build_array(app.ubah('MAK', k.mak, v_mak)),
                     v_catatan, k.unit));
  -- Dokumen dari paket Pengadaan/Kontrak: MAK paketnya ikut diganti supaya dokumen cetak sama
  update public.paket_pengadaan set mak = v_mak where pengajuan_id = p_id and deleted_at is null and mak <> v_mak returning id into v_paket;
  if v_paket is not null then
    v_akt := v_akt || app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengganti MAK paket (mengikuti ' || p_id || ')', v_paket, k.uraian,
                                jsonb_build_array(app.ubah('MAK', k.mak, v_mak)), v_catatan, k.unit);
  end if;
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id),
    'paket', case when v_paket is null then null else app.json_paket(v_paket) end, 'aktivitas', v_akt);
end;
$function$;

-- 7. Tanggal pengesahan RM
create or replace function public.buat_rekap_pengesahan(p_ids text[], p_tanggal date, p_referensi text DEFAULT NULL::text, p_catatan text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  v_ids text[];
  v_dana text[];
  v_jumlah int;
  v_total bigint;
  v_cair_akhir date;
  v_dok_akhir date;
  v_tahun smallint;
  v_nomor text;
  v_cair text;
  v_jumlah_cair int;
  v_total_cair bigint;
  v_ref text := nullif(btrim(coalesce(p_referensi, '')), '');
  v_catatan text := nullif(btrim(coalesce(p_catatan, '')), '');
  k public.pengajuan;
  v_akt jsonb := '[]'::jsonb;
  v_hasil jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pengesahan.sahkan', 'mengesahkan belanja');
  -- Pengesahan dijalankan bergiliran agar dua operator tidak bersamaan memakai sisa anggaran yang sama
  perform pg_advisory_xact_lock(hashtext('belanjaku.pengesahan'));
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'Pilih minimal satu belanja'; end if;
  if p_tanggal is null then raise exception 'Tanggal pengesahan wajib diisi'; end if;
  if length(coalesce(v_ref, '')) > 100 then raise exception 'Nomor referensi maksimal 100 karakter'; end if;
  if length(coalesce(p_catatan, '')) > 500 then raise exception 'Catatan maksimal 500 karakter'; end if;
  select array_agg(distinct x) into v_ids from unnest(p_ids) x;
  perform 1 from public.pengajuan where id = any(v_ids) and deleted_at is null for update;
  if (select count(*) from public.pengajuan where id = any(v_ids) and deleted_at is null) <> cardinality(v_ids) then
    raise exception 'Sebagian belanja tidak ditemukan atau sudah dihapus. Muat ulang halaman lalu coba lagi.';
  end if;
  -- BLU wajib dicairkan dulu; RM langsung dari belanja
  if exists (select 1 from public.pengajuan where id = any(v_ids) and pencairan_nomor is null and dana <> 'RM') then
    raise exception 'Belanja berikut belum dicairkan: %',
      (select string_agg(id, ', ' order by id) from public.pengajuan where id = any(v_ids) and pencairan_nomor is null and dana <> 'RM');
  end if;
  if exists (select 1 from public.pengajuan where id = any(v_ids) and pengesahan_nomor is not null) then
    raise exception 'Belanja berikut sudah disahkan: %',
      (select string_agg(id || ' (' || pengesahan_nomor || ')', ', ' order by id) from public.pengajuan where id = any(v_ids) and pengesahan_nomor is not null);
  end if;
  select array_agg(distinct k2.dana), count(*), sum(k2.nilai), max(rp.tanggal)
    into v_dana, v_jumlah, v_total, v_cair_akhir
  from public.pengajuan k2 left join public.rekap_pencairan rp on rp.nomor = k2.pencairan_nomor
  where k2.id = any(v_ids);
  if cardinality(v_dana) > 1 then
    raise exception 'Satu rekap pengesahan hanya untuk satu sumber dana. Pilih belanja RM saja atau BLU saja.';
  end if;
  if v_cair_akhir is not null and p_tanggal < v_cair_akhir then
    raise exception 'Tanggal pengesahan tidak boleh sebelum tanggal pencairan (%)', app.tgl(v_cair_akhir);
  end if;
  -- Belanja RM tidak lewat Daftar Pencairan, jadi batasnya tanggal dokumen
  select max(tanggal) into v_dok_akhir from public.pengajuan where id = any(v_ids) and dana = 'RM';
  if p_tanggal < v_dok_akhir then
    raise exception 'Tanggal pengesahan belanja RM tidak boleh sebelum tanggal dokumennya (%)', app.tgl(v_dok_akhir);
  end if;
  -- Sisa anggaran MAK pada FA Detail tahun dokumen berlaku di sini
  perform app.periksa_anggaran_pengesahan(v_ids);

  v_tahun := extract(year from p_tanggal)::smallint;
  v_nomor := 'SAH-' || v_tahun || '-' || lpad(app.nomor_berikut('pengesahan', v_tahun)::text, 4, '0');
  insert into public.rekap_pengesahan (nomor, tanggal, dana, referensi, catatan, jumlah, total, dibuat_oleh)
  values (v_nomor, p_tanggal, v_dana[1], v_ref, v_catatan, v_jumlah, v_total, v_saya.id);

  -- Belanja RM yang belum punya rekap pencairan: rekap pencairan dibuat otomatis mengikuti pengesahan ini
  select count(*), sum(nilai) into v_jumlah_cair, v_total_cair
  from public.pengajuan where id = any(v_ids) and pencairan_nomor is null;
  if v_jumlah_cair > 0 then
    v_cair := 'CAIR-' || v_tahun || '-' || lpad(app.nomor_berikut('pencairan', v_tahun)::text, 4, '0');
    insert into public.rekap_pencairan (nomor, tanggal, dana, jenis, referensi, catatan, jumlah, total, dibuat_oleh, dari_pengesahan)
    values (v_cair, p_tanggal, v_dana[1], 'LS', v_ref, v_catatan, v_jumlah_cair, v_total_cair, v_saya.id, v_nomor);
  end if;
  update public.pengajuan set pengesahan_nomor = v_nomor, pencairan_nomor = coalesce(pencairan_nomor, v_cair) where id = any(v_ids);

  v_akt := v_akt || app.catat(v_saya.id, 'Pengesahan', 'Pengesahan', 'membuat rekap pengesahan', v_nomor,
    'Rekap pengesahan ' || v_dana[1] || ' · ' || v_jumlah || ' belanja', null,
    app.tgl(p_tanggal) || ' · ' || app.rupiah(v_total) || coalesce(' · No. ' || v_ref, ''), null);
  if v_cair is not null then
    v_akt := v_akt || app.catat(v_saya.id, 'Pencairan', 'Pencairan', 'membuat rekap pencairan otomatis (mengikuti ' || v_nomor || ')', v_cair,
      'Rekap pencairan ' || v_dana[1] || ' · ' || v_jumlah_cair || ' belanja', null,
      'LS · ' || app.tgl(p_tanggal) || ' · ' || app.rupiah(v_total_cair) || coalesce(' · No. ' || v_ref, ''), null);
  end if;
  for k in select * from public.pengajuan where id = any(v_ids) order by id loop
    v_akt := v_akt || app.catat(v_saya.id, 'Pengesahan', 'Pengesahan', 'mengesahkan pada ' || v_nomor, k.id, k.uraian, null,
                                app.rupiah(k.nilai), k.unit);
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('rekap', app.json_rekap('pengesahan', v_nomor),
    'rekapPencairan', case when v_cair is null then null else app.json_rekap('pencairan', v_cair) end,
    'pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$function$;
