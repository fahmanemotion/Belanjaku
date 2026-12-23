-- =====================================================================
-- BELANJAKU — Belanja RM langsung ke Pengesahan (tanpa Daftar Pencairan)
--
-- - Belanja sumber dana RM tidak dicairkan lewat modul Pencairan: begitu dicatat (Belanja / Kwitansi / Kontrak)
--   langsung masuk Daftar Pengesahan RM. Belanja BLU tetap: Pencairan → Pengesahan.
-- - Saat belanja RM disahkan, rekap pencairan RM dibuat otomatis mengikuti pengesahannya (tanggal, No. dokumen,
--   catatan sama; jenis LS) dan langsung tampil di Riwayat Pencairan RM. Kolom rekap_pencairan.dari_pengesahan
--   menandai rekap otomatis itu.
-- - Batal rekap pengesahan RM ikut menghapus rekap pencairan otomatisnya (belanja kembali ke Daftar Pengesahan);
--   rekap pencairan otomatis tidak bisa dibatalkan sendiri.
-- - buat_rekap_pencairan menolak belanja RM.
-- Aturan sahkan_setelah_cair tetap berlaku: nomor pencairan & pengesahan diisi bersamaan.
-- =====================================================================

-- 1. Penanda rekap pencairan otomatis
alter table public.rekap_pencairan
  add column if not exists dari_pengesahan text references public.rekap_pengesahan(nomor);
create unique index if not exists rekap_pencairan_dari_pengesahan_unik
  on public.rekap_pencairan (dari_pengesahan) where dari_pengesahan is not null;

-- 2. JSON rekap memuat penanda rekap otomatis
create or replace function app.json_rekap(p_jenis text, p_nomor text)
returns jsonb language sql stable security definer set search_path = ''
as $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'nomor', r.nomor, 'jenisRekap', 'pencairan', 'tanggal', to_char(r.tanggal, 'YYYY-MM-DD'), 'dana', r.dana,
    'jenisBayar', r.jenis, 'referensi', r.referensi, 'catatan', r.catatan, 'jumlah', r.jumlah, 'total', r.total,
    'dariPengesahan', r.dari_pengesahan,
    'dibuatOleh', r.dibuat_oleh, 'dibuatPada', to_char(r.created_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS')))
  from public.rekap_pencairan r where p_jenis = 'pencairan' and r.nomor = p_nomor
  union all
  select jsonb_strip_nulls(jsonb_build_object(
    'nomor', r.nomor, 'jenisRekap', 'pengesahan', 'tanggal', to_char(r.tanggal, 'YYYY-MM-DD'), 'dana', r.dana,
    'referensi', r.referensi, 'catatan', r.catatan, 'jumlah', r.jumlah, 'total', r.total,
    'dibuatOleh', r.dibuat_oleh, 'dibuatPada', to_char(r.created_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS')))
  from public.rekap_pengesahan r where p_jenis = 'pengesahan' and r.nomor = p_nomor
$function$;

-- 3. Pencairan hanya untuk belanja BLU
create or replace function public.buat_rekap_pencairan(p_ids text[], p_tanggal date, p_jenis text, p_referensi text default null, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  v_ids text[];
  v_dana text[];
  v_jumlah int;
  v_total bigint;
  v_tahun smallint;
  v_nomor text;
  v_ref text := nullif(btrim(coalesce(p_referensi, '')), '');
  k public.pengajuan;
  v_akt jsonb := '[]'::jsonb;
  v_hasil jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pencairan.rekap', 'mencairkan belanja');
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'Pilih minimal satu belanja'; end if;
  if p_tanggal is null then raise exception 'Tanggal pencairan wajib diisi'; end if;
  if coalesce(p_jenis, '') not in ('LS', 'GU', 'TUP') then raise exception 'Jenis pembayaran harus LS, GU, atau TUP'; end if;
  if length(coalesce(v_ref, '')) > 100 then raise exception 'Nomor referensi maksimal 100 karakter'; end if;
  if length(coalesce(p_catatan, '')) > 500 then raise exception 'Catatan maksimal 500 karakter'; end if;
  select array_agg(distinct x) into v_ids from unnest(p_ids) x;
  -- kunci baris terpilih agar belanja yang sama tidak dicairkan dua kali bersamaan
  perform 1 from public.pengajuan where id = any(v_ids) and deleted_at is null for update;
  if (select count(*) from public.pengajuan where id = any(v_ids) and deleted_at is null) <> cardinality(v_ids) then
    raise exception 'Sebagian belanja tidak ditemukan atau sudah dihapus. Muat ulang halaman lalu coba lagi.';
  end if;
  if exists (select 1 from public.pengajuan where id = any(v_ids) and pencairan_nomor is not null) then
    raise exception 'Belanja berikut sudah dicairkan: %',
      (select string_agg(id || ' (' || pencairan_nomor || ')', ', ' order by id) from public.pengajuan where id = any(v_ids) and pencairan_nomor is not null);
  end if;
  if exists (select 1 from public.pengajuan where id = any(v_ids) and dana = 'RM') then
    raise exception 'Belanja RM tidak melalui Pencairan — langsung disahkan di modul Pengesahan; rekap pencairannya dibuat otomatis saat disahkan (%).',
      (select string_agg(id, ', ' order by id) from public.pengajuan where id = any(v_ids) and dana = 'RM');
  end if;
  select array_agg(distinct dana), count(*), sum(nilai) into v_dana, v_jumlah, v_total from public.pengajuan where id = any(v_ids);
  if cardinality(v_dana) > 1 then
    raise exception 'Satu rekap pencairan hanya untuk satu sumber dana. Pilih belanja RM saja atau BLU saja.';
  end if;

  v_tahun := extract(year from p_tanggal)::smallint;
  v_nomor := 'CAIR-' || v_tahun || '-' || lpad(app.nomor_berikut('pencairan', v_tahun)::text, 4, '0');
  insert into public.rekap_pencairan (nomor, tanggal, dana, jenis, referensi, catatan, jumlah, total, dibuat_oleh)
  values (v_nomor, p_tanggal, v_dana[1], p_jenis, v_ref, nullif(btrim(coalesce(p_catatan, '')), ''), v_jumlah, v_total, v_saya.id);
  update public.pengajuan set pencairan_nomor = v_nomor where id = any(v_ids);

  v_akt := v_akt || app.catat(v_saya.id, 'Pencairan', 'Pencairan', 'membuat rekap pencairan', v_nomor,
    'Rekap pencairan ' || v_dana[1] || ' · ' || v_jumlah || ' belanja', null,
    p_jenis || ' · ' || app.tgl(p_tanggal) || ' · ' || app.rupiah(v_total) || coalesce(' · No. ' || v_ref, ''), null);
  for k in select * from public.pengajuan where id = any(v_ids) order by id loop
    v_akt := v_akt || app.catat(v_saya.id, 'Pencairan', 'Pencairan', 'mencairkan pada ' || v_nomor, k.id, k.uraian, null,
                                p_jenis || ' · ' || app.rupiah(k.nilai), k.unit);
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('rekap', app.json_rekap('pencairan', v_nomor), 'pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$function$;

-- 4. Pengesahan: belanja RM boleh langsung disahkan; rekap pencairan RM dibuat otomatis mengikuti pengesahan
create or replace function public.buat_rekap_pengesahan(p_ids text[], p_tanggal date, p_referensi text default null, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  v_ids text[];
  v_dana text[];
  v_jumlah int;
  v_total bigint;
  v_cair_akhir date;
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
  -- Sisa anggaran MAK pada FA Detail aktif berlaku di sini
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

-- 5. Batal pengesahan: rekap pencairan otomatis (RM) ikut dihapus, belanja kembali ke Daftar Pengesahan
create or replace function public.batal_rekap_pengesahan(p_nomor text, p_alasan text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  r public.rekap_pengesahan;
  rc public.rekap_pencairan;
  v_ids text[];
  k public.pengajuan;
  v_akt jsonb := '[]'::jsonb;
  v_hasil jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pengesahan.sahkan', 'membatalkan rekap pengesahan');
  if length(btrim(coalesce(p_alasan, ''))) < 5 then raise exception 'Tuliskan alasan pembatalan (minimal 5 karakter)'; end if;
  select * into r from public.rekap_pengesahan where nomor = p_nomor for update;
  if r.nomor is null then raise exception 'Rekap % tidak ditemukan', p_nomor; end if;
  select * into rc from public.rekap_pencairan where dari_pengesahan = p_nomor for update;
  perform 1 from public.pengajuan where pengesahan_nomor = p_nomor for update;
  select array_agg(id order by id) into v_ids from public.pengajuan where pengesahan_nomor = p_nomor;
  update public.pengajuan
     set pengesahan_nomor = null,
         pencairan_nomor = case when rc.nomor is not null and pencairan_nomor = rc.nomor then null else pencairan_nomor end
   where pengesahan_nomor = p_nomor;
  if rc.nomor is not null then
    delete from public.rekap_pencairan where nomor = rc.nomor;
  end if;
  delete from public.rekap_pengesahan where nomor = p_nomor;

  v_akt := v_akt || app.catat(v_saya.id, 'Pengesahan', 'Pengesahan', 'membatalkan rekap pengesahan', p_nomor,
    'Rekap pengesahan ' || r.dana || ' · ' || r.jumlah || ' belanja',
    jsonb_build_array(
      app.ubah('Belanja', array_to_string(v_ids, ', '), 'kembali ke daftar pengesahan'),
      app.ubah('Total', app.rupiah(r.total), 'dibatalkan')),
    p_alasan, null);
  if rc.nomor is not null then
    v_akt := v_akt || app.catat(v_saya.id, 'Pencairan', 'Pencairan', 'membatalkan rekap pencairan otomatis (ikut ' || p_nomor || ')', rc.nomor,
      'Rekap pencairan ' || rc.dana || ' · ' || rc.jumlah || ' belanja', null, p_alasan, null);
  end if;
  for k in select * from public.pengajuan where id = any(v_ids) order by id loop
    v_akt := v_akt || app.catat(v_saya.id, 'Pengesahan', 'Pengesahan', 'dikeluarkan dari ' || p_nomor || ' (rekap dibatalkan)', k.id, k.uraian,
                                null, p_alasan, k.unit);
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('pengajuan', v_hasil, 'aktivitas', v_akt,
    'rekapPencairanBatal', case when rc.nomor is null then '[]'::jsonb else jsonb_build_array(rc.nomor) end);
end;
$function$;

-- 6. Rekap pencairan otomatis tidak bisa dibatalkan sendiri
create or replace function public.batal_rekap_pencairan(p_nomor text, p_alasan text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  r public.rekap_pencairan;
  v_ids text[];
  k public.pengajuan;
  v_akt jsonb := '[]'::jsonb;
  v_hasil jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pencairan.rekap', 'membatalkan rekap pencairan');
  if length(btrim(coalesce(p_alasan, ''))) < 5 then raise exception 'Tuliskan alasan pembatalan (minimal 5 karakter)'; end if;
  select * into r from public.rekap_pencairan where nomor = p_nomor for update;
  if r.nomor is null then raise exception 'Rekap % tidak ditemukan', p_nomor; end if;
  if r.dari_pengesahan is not null then
    raise exception 'Rekap % dibuat otomatis saat pengesahan % (belanja RM). Batalkan rekap pengesahannya; rekap pencairan ini ikut terhapus.',
      p_nomor, r.dari_pengesahan;
  end if;
  perform 1 from public.pengajuan where pencairan_nomor = p_nomor for update;
  if exists (select 1 from public.pengajuan where pencairan_nomor = p_nomor and pengesahan_nomor is not null) then
    raise exception 'Rekap % tidak bisa dibatalkan karena sebagian belanjanya sudah disahkan (%). Batalkan rekap pengesahannya terlebih dahulu.',
      p_nomor, (select string_agg(distinct pengesahan_nomor, ', ') from public.pengajuan where pencairan_nomor = p_nomor and pengesahan_nomor is not null);
  end if;
  select array_agg(id order by id) into v_ids from public.pengajuan where pencairan_nomor = p_nomor;
  update public.pengajuan set pencairan_nomor = null where pencairan_nomor = p_nomor;
  delete from public.rekap_pencairan where nomor = p_nomor;

  v_akt := v_akt || app.catat(v_saya.id, 'Pencairan', 'Pencairan', 'membatalkan rekap pencairan', p_nomor,
    'Rekap pencairan ' || r.dana || ' · ' || r.jumlah || ' belanja',
    jsonb_build_array(
      app.ubah('Belanja', array_to_string(v_ids, ', '), 'kembali ke daftar pencairan'),
      app.ubah('Total', app.rupiah(r.total), 'dibatalkan')),
    p_alasan, null);
  for k in select * from public.pengajuan where id = any(v_ids) order by id loop
    v_akt := v_akt || app.catat(v_saya.id, 'Pencairan', 'Pencairan', 'dikeluarkan dari ' || p_nomor || ' (rekap dibatalkan)', k.id, k.uraian,
                                null, p_alasan, k.unit);
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$function$;
