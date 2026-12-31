-- =====================================================================
-- BELANJAKU v135 — jenis dokumen Honor Narsum, dan unit kerja tidak diisi untuk Honor Narsum & Invoice
--
-- * Honor Narsum: penerimanya hanya dari Referensi → Narasumber. Honorarium kini hanya dari Nominatif Pegawai. Perjadin tetap boleh keduanya.
-- * PPh 21 Honor Narsum dihitung dari golongan narasumbernya, sama seperti Honorarium.
-- * Unit kerja tidak diisi (dikosongkan) untuk Honor Narsum & Invoice; jenis lain tetap wajib.
-- Data yang sudah ada tidak diubah. Aman dijalankan ulang. Jalankan sebelum menerbitkan v135.
-- =====================================================================
begin;

alter table public.pengajuan alter column unit drop not null;
alter table public.pengajuan drop constraint if exists pengajuan_jenis_dokumen_check;
alter table public.pengajuan add constraint pengajuan_jenis_dokumen_check
  check (jenis_dokumen in ('Kwitansi', 'Kontrak', 'Honorarium', 'Honor Narsum', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice'));
alter table public.pengajuan drop constraint if exists pihak_sesuai_jenis;
alter table public.pengajuan add constraint pihak_sesuai_jenis check (
  case when jenis_dokumen in ('Honorarium', 'Honor Narsum', 'Gaji', 'Remunerasi', 'Perjadin')
       then penyedia_id is null and coalesce(length(btrim(penerima)), 0) > 0
       else penyedia_id is not null and penerima is null end);
alter table public.pengajuan drop constraint if exists unit_sesuai_jenis;
alter table public.pengajuan add constraint unit_sesuai_jenis check (unit is not null or jenis_dokumen in ('Honor Narsum', 'Invoice'));

-- Jenis dokumen yang dicatat per unit kerja (sama dengan memakaiUnit di lib/data.ts)
create or replace function app.memakai_unit(p_jenis text) returns boolean
language sql immutable set search_path = ''
as $function$ select coalesce(p_jenis, '') not in ('Honor Narsum', 'Invoice') $function$;
revoke all on function app.memakai_unit(text) from public, anon, authenticated;

create or replace function app.jenis_penerima(p_jenis text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$ select coalesce(p_jenis, '') in ('Honorarium', 'Honor Narsum', 'Gaji', 'Remunerasi', 'Perjadin') $function$;

create or replace function app.wajib_catat(p_jenis text, p_aksi text)
 RETURNS pengguna
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.pengguna;
  v_buat boolean;
  v_langsung boolean;
  v_jenis_langsung boolean := coalesce(p_jenis, '') in ('Honorarium', 'Honor Narsum', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice');
begin
  v := app.wajib_profil();
  v_buat := exists (select 1 from public.izin_peran i where i.peran = v.peran and i.izin = 'belanja.buat');
  v_langsung := exists (select 1 from public.izin_peran i where i.peran = v.peran and i.izin = 'belanja.langsung');
  -- v83: dokumen baru selain jenis langsung hanya terbit dari paket yang sudah divalidasi
  if not v_jenis_langsung and v_buat and p_aksi = 'mencatat dokumen belanja' then
    raise exception 'Kwitansi dan SPK dibuat lewat tahapannya di menu Belanja supaya divalidasi PPK dan Pejabat Pengadaan. Muat ulang halaman bila tombol itu belum tampil.'
      using errcode = '42501';
  end if;
  if (v_jenis_langsung and v_langsung) or (not v_jenis_langsung and v_buat) then
    return v;
  end if;
  if v_buat then
    raise exception 'Peran % tidak mencatat honorarium, gaji, remunerasi, perjadin, dan invoice; semuanya dicatat bendahara atau Operator Pencairan di menu Belanja', v.peran
      using errcode = '42501';
  end if;
  if v_langsung then
    raise exception 'Peran % hanya dapat mencatat honorarium, gaji, remunerasi, perjadin, dan invoice; belanja lain lewat Pengadaan, Kontrak, atau Operator Pengadaan', v.peran
      using errcode = '42501';
  end if;
  raise exception 'Peran % tidak berwenang %', v.peran, p_aksi using errcode = '42501';
end;
$function$;

create or replace function app.periksa_isi_pengajuan(p jsonb, v_profil pengguna, p_mak_bebas boolean)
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
  if coalesce(p->>'jenisDokumen', '') not in ('Kwitansi', 'Kontrak', 'Honorarium', 'Honor Narsum', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice') then raise exception 'Jenis dokumen tidak dikenal'; end if;
  if length(btrim(coalesce(p->>'noDokumen', ''))) = 0 then raise exception 'Nomor dokumen wajib diisi'; end if;
  -- v113: penerima honorarium, gaji, remunerasi & perjadin diperiksa app.periksa_penerima
  if not app.jenis_penerima(p->>'jenisDokumen')
     and not exists (select 1 from public.penyedia x where x.id = (p->>'penyediaId')::uuid and x.kelompok = 'penyedia' and x.aktif and x.deleted_at is null) then
    raise exception 'Penyedia tidak ditemukan atau tidak aktif';
  end if;
  if app.memakai_unit(p->>'jenisDokumen') and not exists (select 1 from public.unit_kerja u where u.kode = p->>'unit' and u.aktif and u.deleted_at is null) then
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
  if not coalesce(p_mak_bebas, false) and app.sisa_mak(v_mak, extract(year from (p->>'tanggal')::date)::integer) is null then
    raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak;
  end if;
end;
$function$;

create or replace function app.periksa_penerima(p_data jsonb, p_id text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_jenis text := lower(p_data->>'jenisDokumen');
  v_isi jsonb := p_data->'penerima';
  v_orang uuid[];
  v_banyak int; v_terisi int; v_jumlah numeric; v_dikenal int; v_luar text; v_pegawai text;
begin
  if v_isi is null or jsonb_typeof(v_isi) <> 'array' or jsonb_array_length(v_isi) = 0 then
    raise exception 'Pilih penerima % dari daftar pegawai atau narasumber. Muat ulang halaman bila pilihannya belum tampil.', v_jenis;
  end if;
  v_banyak := jsonb_array_length(v_isi);
  if v_banyak > 1000 then raise exception 'Paling banyak 1.000 penerima per dokumen'; end if;
  if exists (select 1 from jsonb_array_elements(v_isi) x where coalesce(x->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Penerima tidak dikenal';
  end if;
  if exists (select 1 from jsonb_array_elements(v_isi) x where coalesce(x->>'nilai', '1') !~ '^[1-9][0-9]{0,14}$') then
    raise exception 'Jumlah per orang harus bilangan bulat lebih dari 0';
  end if;
  select array_agg(distinct (x->>'id')::uuid), count(x->>'nilai'), coalesce(sum((x->>'nilai')::numeric), 0) into v_orang, v_terisi, v_jumlah
  from jsonb_array_elements(v_isi) x;
  if cardinality(v_orang) <> v_banyak then raise exception 'Ada penerima yang dipilih dua kali'; end if;
  -- yang sudah tidak aktif boleh tetap di dokumen lamanya
  select count(*), min(o.nama) filter (where o.kelompok <> 'pegawai'), min(o.nama) filter (where o.kelompok = 'pegawai') into v_dikenal, v_luar, v_pegawai from public.penerima o
  where o.id = any (v_orang)
    and (o.aktif or exists (select 1 from public.pengajuan_penerima z where z.pengajuan_id = p_id and z.penerima_id = o.id));
  if v_dikenal <> v_banyak then raise exception 'Ada penerima yang tidak ditemukan atau tidak aktif'; end if;
  -- v135: honorarium, gaji & remunerasi hanya pegawai; honor narsum hanya narasumber; perjadin boleh keduanya
  if v_luar is not null and p_data->>'jenisDokumen' in ('Honorarium', 'Gaji', 'Remunerasi') then
    raise exception 'Penerima % dipilih dari daftar nominatif pegawai; "%" ada di daftar narasumber%', v_jenis, v_luar,
      case when p_data->>'jenisDokumen' = 'Honorarium' then '. Pakai jenis dokumen Honor Narsum (muat ulang halaman bila belum tampil)' else '' end;
  end if;
  if v_pegawai is not null and p_data->>'jenisDokumen' = 'Honor Narsum' then
    raise exception 'Penerima honor narsum dipilih dari daftar narasumber; "%" ada di daftar nominatif pegawai. Pakai jenis dokumen Honorarium', v_pegawai;
  end if;
  if v_terisi not in (0, v_banyak) then raise exception '% penerima belum diisi jumlahnya', v_banyak - v_terisi; end if;
  if v_terisi > 0 and v_jumlah <> (p_data->>'nilai')::numeric then
    raise exception 'Jumlah semua penerima (%) tidak sama dengan nilai dokumen (%)', app.rupiah(v_jumlah::bigint), app.rupiah((p_data->>'nilai')::bigint);
  end if;
  return app.ringkas_penerima(v_orang);
end;
$function$;

create or replace function public.pph21_honorarium()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform app.wajib_profil();
  if not app.punya_izin('belanja.lihatSemua') then return '[]'::jsonb; end if;
  return coalesce((
    with orang as (
      select k.id, k.nilai as total, app.golongan_pph21(o.kelompok, o.status, o.golongan) as gol, z.nilai
      from public.pengajuan k
      join public.pengajuan_penerima z on z.pengajuan_id = k.id
      join public.penerima o on o.id = z.penerima_id
      where k.deleted_at is null and k.jenis_dokumen in ('Honorarium', 'Honor Narsum')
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
$function$;

create or replace function public.buat_pengajuan(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  v_tahun smallint := app.tahun_ini();
  v_orang boolean := app.jenis_penerima(p_data->>'jenisDokumen');
  v_unit text := case when app.memakai_unit(p_data->>'jenisDokumen') then p_data->>'unit' end;
  v_penerima text;
  v_id text;
  v_akt jsonb;
begin
  v_saya := app.wajib_catat(p_data->>'jenisDokumen', 'mencatat dokumen belanja');
  perform app.periksa_isi_pengajuan(p_data, v_saya, true);
  perform app.periksa_mak_langsung(v_saya, p_data);
  if v_orang then v_penerima := app.periksa_penerima(p_data); end if;
  v_id := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
  insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, penerima, unit, dana, mak, nilai, tanggal, dibuat_oleh)
  values (v_id, btrim(p_data->>'uraian'), p_data->>'jenisDokumen', btrim(p_data->>'noDokumen'), case when not v_orang then (p_data->>'penyediaId')::uuid end, v_penerima,
          v_unit, p_data->>'dana', btrim(p_data->>'mak'), (p_data->>'nilai')::bigint, (p_data->>'tanggal')::date, v_saya.id);
  perform app.pasang_penerima(v_id, p_data);
  v_akt := app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja', v_id, btrim(p_data->>'uraian'), null,
                     concat_ws(' · ', p_data->>'jenisDokumen', v_penerima, app.rupiah((p_data->>'nilai')::bigint), 'MAK ' || btrim(p_data->>'mak')),
                     v_unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(v_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

create or replace function public.ubah_pengajuan(p_id text, p_data jsonb, p_catatan text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_ubah jsonb := '[]'::jsonb;
  v_akt jsonb;
  v_orang boolean := app.jenis_penerima(p_data->>'jenisDokumen');
  v_penerima text;
  v_beda text;
  v_penyedia uuid := case when not v_orang then (p_data->>'penyediaId')::uuid end;
  v_pihak_lama text; v_pihak_baru text;
  v_unit text := case when app.memakai_unit(p_data->>'jenisDokumen') then p_data->>'unit' end;
  v_unit_lama text; v_unit_baru text;
  v_akun_baru text := right(btrim(p_data->>'mak'), 6);
begin
  -- jenis lama maupun jenis barunya harus boleh dicatat peran ini
  v_saya := app.wajib_catat((select x.jenis_dokumen from public.pengajuan x where x.id = p_id), 'mengubah dokumen belanja');
  v_saya := app.wajib_catat(p_data->>'jenisDokumen', 'mengubah dokumen belanja');
  k := app.wajib_pemilik(p_id, v_saya, 'mengubah atau menghapus');
  perform app.periksa_isi_pengajuan(p_data, v_saya, true);
  perform app.periksa_mak_langsung(v_saya, p_data);
  if v_orang then
    v_penerima := app.periksa_penerima(p_data, p_id);
    v_beda := app.beda_penerima(p_id, p_data);
  end if;

  v_pihak_lama := coalesce((select nama from public.penyedia where id = k.penyedia_id), k.penerima);
  v_pihak_baru := coalesce((select nama from public.penyedia where id = v_penyedia), v_penerima);
  select nama into v_unit_lama from public.unit_kerja where kode = k.unit;
  select nama into v_unit_baru from public.unit_kerja where kode = v_unit;

  if k.uraian <> btrim(p_data->>'uraian') then v_ubah := v_ubah || app.ubah('Uraian', k.uraian, btrim(p_data->>'uraian')); end if;
  if k.jenis_dokumen <> p_data->>'jenisDokumen' then v_ubah := v_ubah || app.ubah('Jenis dokumen', k.jenis_dokumen, p_data->>'jenisDokumen'); end if;
  if k.no_dokumen <> btrim(p_data->>'noDokumen') then v_ubah := v_ubah || app.ubah('No. dokumen', k.no_dokumen, btrim(p_data->>'noDokumen')); end if;
  if k.penyedia_id is distinct from v_penyedia then
    v_ubah := v_ubah || app.ubah(case when v_orang then 'Penerima' else 'Penyedia' end, v_pihak_lama, v_pihak_baru);
  elsif v_beda is not null then
    v_ubah := v_ubah || app.ubah('Penerima', v_pihak_lama, v_pihak_baru || ' (' || v_beda || ')');
  end if;
  if k.unit is distinct from v_unit then v_ubah := v_ubah || app.ubah('Unit kerja', v_unit_lama, v_unit_baru); end if;
  if k.dana <> p_data->>'dana' then v_ubah := v_ubah || app.ubah('Sumber dana', k.dana, p_data->>'dana'); end if;
  if k.mak <> btrim(p_data->>'mak') then v_ubah := v_ubah || app.ubah('MAK', k.mak, btrim(p_data->>'mak')); end if;
  if k.akun <> v_akun_baru then
    v_ubah := v_ubah || app.ubah('Akun',
      k.akun || ' ' || coalesce((select uraian from public.akun where kode = k.akun), '-'),
      v_akun_baru || ' ' || coalesce((select uraian from public.akun where kode = v_akun_baru), '-'));
  end if;
  if k.nilai <> (p_data->>'nilai')::bigint then v_ubah := v_ubah || app.ubah('Nilai', app.rupiah(k.nilai), app.rupiah((p_data->>'nilai')::bigint)); end if;
  if k.tanggal <> (p_data->>'tanggal')::date then v_ubah := v_ubah || app.ubah('Tanggal dokumen', app.tgl(k.tanggal), app.tgl((p_data->>'tanggal')::date)); end if;

  if jsonb_array_length(v_ubah) = 0 then
    return jsonb_build_object('berubah', 0, 'pengajuan', app.json_pengajuan(p_id), 'aktivitas', '[]'::jsonb);
  end if;

  update public.pengajuan set
    uraian = btrim(p_data->>'uraian'), jenis_dokumen = p_data->>'jenisDokumen', no_dokumen = btrim(p_data->>'noDokumen'),
    penyedia_id = v_penyedia, penerima = v_penerima, unit = v_unit, dana = p_data->>'dana', mak = btrim(p_data->>'mak'),
    nilai = (p_data->>'nilai')::bigint, tanggal = (p_data->>'tanggal')::date,
    perubahan = null -- perubahan yang diajukan sudah dikerjakan; kegiatannya maju lagi dari awal
  where id = p_id;
  perform app.pasang_penerima(p_id, p_data);

  v_akt := app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengubah dokumen belanja', p_id, btrim(p_data->>'uraian'), v_ubah, p_catatan, v_unit);
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

create or replace function app.json_pengajuan(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', k.id, 'uraian', k.uraian, 'noDokumen', k.no_dokumen, 'jenisDokumen', k.jenis_dokumen,
    'penyediaId', k.penyedia_id, 'penyedia', coalesce(pv.nama, k.penerima), 'dana', k.dana, 'mak', k.mak, 'akun', k.akun,
    'unit', coalesce(k.unit, ''), 'nilai', k.nilai, 'tanggal', to_char(k.tanggal, 'YYYY-MM-DD'),
    'status', case when k.pengesahan_nomor is not null then 'Disahkan'
                   when k.pencairan_nomor is not null then 'Dicairkan' else 'Belum dicairkan' end,
    'dibuatOleh', k.dibuat_oleh,
    'pencairan', case when rp.nomor is null then null else jsonb_build_object(
      'nomor', rp.nomor, 'tanggal', to_char(rp.tanggal, 'YYYY-MM-DD'), 'jenis', rp.jenis) end,
    'pengesahan', case when rs.nomor is null then null else jsonb_build_object(
      'nomor', rs.nomor, 'tanggal', to_char(rs.tanggal, 'YYYY-MM-DD')) end,
    'paketId', (select x.id from public.paket_pengadaan x where x.pengajuan_id = k.id),
    'setor', k.dokumen_setor, 'dokumen', k.dokumen_validasi, 'pajak', k.pajak_validasi, 'perubahan', k.perubahan,
    'bayarPajak', case when rj.nomor is null then null else jsonb_build_object('nomor', rj.nomor, 'tanggal', to_char(rj.tanggal, 'YYYY-MM-DD')) end
  ))
  from public.pengajuan k
  left join public.penyedia pv on pv.id = k.penyedia_id
  left join public.rekap_pencairan rp on rp.nomor = k.pencairan_nomor
  left join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
  left join public.rekap_pajak rj on rj.nomor = k.pajak_nomor
  where k.id = p_id
$function$;

commit;

-- Hasilnya harus true
select app.jenis_penerima('Honor Narsum') and not app.memakai_unit('Invoice')
   and exists (select 1 from pg_constraint where conrelid = 'public.pengajuan'::regclass and conname = 'unit_sesuai_jenis') as honor_narsum_siap;
