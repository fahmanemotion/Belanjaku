-- =====================================================================
-- BELANJAKU v122 — alur satu pintu: Belanja → Pajak → Pencairan → Pengesahan
--
--   Belanja    : satu pintu untuk semua kegiatan. Kwitansi & SPK divalidasi PPK dan Pejabat Pengadaan; honorarium, gaji, remunerasi,
--                perjadin & invoice dicatat bendahara atau Operator Pencairan.
--   Pajak      : Operator Pajak menghitung lalu memvalidasi pajaknya (validasi_pajak). Perjadin tidak kena pajak, jadi melewati tahap ini.
--   Pencairan  : hanya menerima yang pajaknya sudah divalidasi. RM tetap dicairkan otomatis, tetapi baru setelah pajaknya divalidasi.
--   Pengesahan : seperti sebelumnya.
--
-- Tidak ada lagi langkah mundur langsung. Yang sudah maju hanya bisa diperbaiki lewat pengajuan perubahan (ajukan_perubahan): dibuka satu
-- tahap demi satu tahap dari yang terakhir oleh pemegang tugas tahap itu (buka_perubahan), sampai kembali ke Belanja, lalu maju lagi lewat
-- semua tahap. Yang ditutup: batalkan rekap pencairan & pengesahan, ganti MAK saat pengesahan, membatalkan atau mengubah Kwitansi/SPK yang
-- sudah divalidasi, dan mengubah belanja yang pajaknya sudah divalidasi.
--
-- Data yang tersimpan tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261231120000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- ---------- 1. Kolom baru ----------
-- {oleh, pada}: pajaknya sudah divalidasi, nilai kegiatannya terkunci
alter table public.pengajuan add column if not exists pajak_validasi jsonb;
-- pengajuan perubahan yang sedang berjalan: {status: Berjalan | Diperbaiki, alasan, oleh, pada, dari, langkah: [{tahap, oleh, pada}]}
alter table public.pengajuan add column if not exists perubahan jsonb;
-- potongan yang tersimpan saat validasi berasal dari hitungan aturan (bukan tulisan Operator Pajak)
alter table public.pajak_belanja add column if not exists dari_aturan boolean not null default false;

create or replace view public.v_pengajuan with (security_invoker = true) as
 SELECT k.id,
    k.uraian,
    k.no_dokumen,
    k.jenis_dokumen,
    k.penyedia_id,
    COALESCE(pv.nama, k.penerima) AS penyedia,
    k.dana,
    k.mak,
    k.akun,
    k.unit,
    k.nilai,
    k.tanggal,
    k.dibuat_oleh,
        CASE
            WHEN k.pengesahan_nomor IS NOT NULL THEN 'Disahkan'::text
            WHEN k.pencairan_nomor IS NOT NULL THEN 'Dicairkan'::text
            ELSE 'Belum dicairkan'::text
        END AS status,
    k.pencairan_nomor,
    rp.tanggal AS pencairan_tanggal,
    rp.jenis AS pencairan_jenis,
    k.pengesahan_nomor,
    rs.tanggal AS pengesahan_tanggal,
    k.created_at,
    k.updated_at,
    ( SELECT x.id
           FROM paket_pengadaan x
          WHERE x.pengajuan_id = k.id) AS paket_id,
    k.pajak_validasi,
    k.perubahan
   FROM pengajuan k
     LEFT JOIN penyedia pv ON pv.id = k.penyedia_id
     LEFT JOIN rekap_pencairan rp ON rp.nomor = k.pencairan_nomor
     LEFT JOIN rekap_pengesahan rs ON rs.nomor = k.pengesahan_nomor
  WHERE k.deleted_at IS NULL;

-- ---------- 2. Aturan bersama ----------
-- Boleh maju ke Pencairan: pajaknya sudah divalidasi, atau Perjadin (tidak kena pajak)
create or replace function app.lolos_pajak(k public.pengajuan) returns boolean
language sql immutable set search_path = '' as $$ select k.jenis_dokumen = 'Perjadin' or k.pajak_validasi is not null $$;

-- Tahap terakhir yang sudah dilewati kegiatan ini = tahap yang harus dibuka lebih dulu bila ada perubahan
create or replace function app.tahap_terakhir(k public.pengajuan) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when k.pengesahan_nomor is not null then 'Pengesahan'
    when k.pencairan_nomor is not null then 'Pencairan'
    when k.pajak_validasi is not null then 'Pajak'
    when exists (select 1 from public.paket_pengadaan x where x.pengajuan_id = k.id and x.deleted_at is null) then 'Validasi'
    else 'Belanja'
  end
$$;

-- Pemegang tugas tahap itu; Validasi: PPK atau Pejabat Pengadaan paketnya sendiri
create or replace function app.pemegang_tahap(v_saya public.pengguna, k public.pengajuan, p_tahap text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.izin_peran i where i.peran = v_saya.peran
      and i.izin = case p_tahap when 'Pengesahan' then 'pengesahan.sahkan' when 'Pencairan' then 'pencairan.rekap'
                                when 'Pajak' then 'pajak.kelola' when 'Validasi' then 'pengadaan.validasi' end)
    and (p_tahap <> 'Validasi' or v_saya.peran = 'Administrator' or exists (
      select 1 from public.paket_pengadaan x where x.pengajuan_id = k.id and v_saya.id in (x.ppk_id, x.pp_id)))
$$;

-- Daftar id yang tidak bisa diproses, mis. karena pajaknya belum divalidasi
create or replace function app.cegah_maju(p_ids text[], p_proses text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  select string_agg(k.id, ', ' order by k.id) into v from public.pengajuan k where k.id = any (p_ids) and k.perubahan is not null;
  if v is not null then raise exception 'Belanja berikut sedang dalam pengajuan perubahan, jadi belum bisa %: %', p_proses, v; end if;
  select string_agg(k.id, ', ' order by k.id) into v from public.pengajuan k
  where k.id = any (p_ids) and k.pencairan_nomor is null and not app.lolos_pajak(k);
  if v is not null then raise exception 'Pajak belanja berikut belum divalidasi Operator Pajak: %', v; end if;
end;
$$;

-- Paket yang sudah divalidasi terkunci lewat jalan apa pun; dibuka hanya oleh buka_perubahan (pengajuan_id dikosongkan)
create or replace function app.kunci_paket_tervalidasi() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.pengajuan_id is not null and new.pengajuan_id is not null and new.deleted_at is null
     and to_jsonb(new) - array['updated_at', 'unit', 'penyedia_id'] is distinct from to_jsonb(old) - array['updated_at', 'unit', 'penyedia_id'] then
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. Ajukan perubahan bila dokumennya harus diubah.', old.id, old.pengajuan_id;
  end if;
  return new;
end;
$$;
drop trigger if exists kunci_paket_tervalidasi on public.paket_pengadaan;
create trigger kunci_paket_tervalidasi before update on public.paket_pengadaan for each row execute function app.kunci_paket_tervalidasi();

-- Isi belanja terkunci setelah pajaknya divalidasi atau sudah dicairkan
create or replace function app.kunci_belanja() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (old.pajak_validasi is not null or old.pencairan_nomor is not null)
     and (new.uraian, new.jenis_dokumen, new.no_dokumen, new.dana, new.mak, new.nilai, new.tanggal, new.deleted_at)
         is distinct from (old.uraian, old.jenis_dokumen, old.no_dokumen, old.dana, old.mak, old.nilai, old.tanggal, old.deleted_at) then
    raise exception '% sudah % sehingga terkunci. Ajukan perubahan bila isinya harus diubah.', old.id,
      case when old.pencairan_nomor is not null then 'dicairkan' else 'divalidasi pajaknya' end;
  end if;
  return new;
end;
$$;
drop trigger if exists kunci_belanja on public.pengajuan;
create trigger kunci_belanja before update on public.pengajuan for each row execute function app.kunci_belanja();

CREATE OR REPLACE FUNCTION app.json_pengajuan(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', k.id, 'uraian', k.uraian, 'noDokumen', k.no_dokumen, 'jenisDokumen', k.jenis_dokumen,
    'penyediaId', k.penyedia_id, 'penyedia', coalesce(pv.nama, k.penerima), 'dana', k.dana, 'mak', k.mak, 'akun', k.akun,
    'unit', k.unit, 'nilai', k.nilai, 'tanggal', to_char(k.tanggal, 'YYYY-MM-DD'),
    'status', case when k.pengesahan_nomor is not null then 'Disahkan'
                   when k.pencairan_nomor is not null then 'Dicairkan' else 'Belum dicairkan' end,
    'dibuatOleh', k.dibuat_oleh,
    'pencairan', case when rp.nomor is null then null else jsonb_build_object(
      'nomor', rp.nomor, 'tanggal', to_char(rp.tanggal, 'YYYY-MM-DD'), 'jenis', rp.jenis) end,
    'pengesahan', case when rs.nomor is null then null else jsonb_build_object(
      'nomor', rs.nomor, 'tanggal', to_char(rs.tanggal, 'YYYY-MM-DD')) end,
    'paketId', (select x.id from public.paket_pengadaan x where x.pengajuan_id = k.id),
    'pajak', k.pajak_validasi, 'perubahan', k.perubahan
  ))
  from public.pengajuan k
  left join public.penyedia pv on pv.id = k.penyedia_id
  left join public.rekap_pencairan rp on rp.nomor = k.pencairan_nomor
  left join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
  where k.id = p_id
$function$;

-- ---------- 3. Mencatat, mengubah & menghapus belanja ----------

CREATE OR REPLACE FUNCTION app.wajib_pemilik(p_id text, v_saya public.pengguna, p_aksi text)
 RETURNS public.pengajuan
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
    raise exception '% terbit dari paket pengadaan %; ubah lewat rincian paketnya di menu Belanja', p_id, v_paket;
  end if;
  -- Pencatat sudah dihapus / nonaktif: Administrator mengambil alih agar dokumennya tidak terkunci selamanya
  if k.dibuat_oleh <> v_saya.id and not (v_saya.peran = 'Administrator' and exists (
       select 1 from public.pengguna x where x.id = k.dibuat_oleh and (not x.aktif or x.deleted_at is not null))) then
    raise exception 'Hanya % (pencatat dokumen) yang dapat % %',
      (select nama from public.pengguna where id = k.dibuat_oleh), p_aksi, p_id using errcode = '42501';
  end if;
  if k.pencairan_nomor is not null then
    raise exception '% sudah dicairkan pada %. Ajukan perubahan bila isinya harus diubah.', p_id, k.pencairan_nomor;
  end if;
  if k.pajak_validasi is not null then
    raise exception 'Pajak % sudah divalidasi sehingga nilainya terkunci. Ajukan perubahan bila isinya harus diubah.', p_id;
  end if;
  return k;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ubah_pengajuan(p_id text, p_data jsonb, p_catatan text DEFAULT NULL::text)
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
  v_unit_lama text; v_unit_baru text;
  v_akun_baru text := right(btrim(p_data->>'mak'), 6);
begin
  -- jenis lama maupun jenis barunya harus boleh dicatat peran ini
  v_saya := app.wajib_catat((select x.jenis_dokumen from public.pengajuan x where x.id = p_id), 'mengubah dokumen belanja');
  v_saya := app.wajib_catat(p_data->>'jenisDokumen', 'mengubah dokumen belanja');
  k := app.wajib_pemilik(p_id, v_saya, 'mengubah atau menghapus');
  perform app.periksa_isi_pengajuan(p_data, v_saya);
  if v_orang then
    v_penerima := app.periksa_penerima(p_data, p_id);
    v_beda := app.beda_penerima(p_id, p_data);
  end if;

  v_pihak_lama := coalesce((select nama from public.penyedia where id = k.penyedia_id), k.penerima);
  v_pihak_baru := coalesce((select nama from public.penyedia where id = v_penyedia), v_penerima);
  select nama into v_unit_lama from public.unit_kerja where kode = k.unit;
  select nama into v_unit_baru from public.unit_kerja where kode = p_data->>'unit';

  if k.uraian <> btrim(p_data->>'uraian') then v_ubah := v_ubah || app.ubah('Uraian', k.uraian, btrim(p_data->>'uraian')); end if;
  if k.jenis_dokumen <> p_data->>'jenisDokumen' then v_ubah := v_ubah || app.ubah('Jenis dokumen', k.jenis_dokumen, p_data->>'jenisDokumen'); end if;
  if k.no_dokumen <> btrim(p_data->>'noDokumen') then v_ubah := v_ubah || app.ubah('No. dokumen', k.no_dokumen, btrim(p_data->>'noDokumen')); end if;
  if k.penyedia_id is distinct from v_penyedia then
    v_ubah := v_ubah || app.ubah(case when v_orang then 'Penerima' else 'Penyedia' end, v_pihak_lama, v_pihak_baru);
  elsif v_beda is not null then
    v_ubah := v_ubah || app.ubah('Penerima', v_pihak_lama, v_pihak_baru || ' (' || v_beda || ')');
  end if;
  if k.unit <> p_data->>'unit' then v_ubah := v_ubah || app.ubah('Unit kerja', v_unit_lama, v_unit_baru); end if;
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
    penyedia_id = v_penyedia, penerima = v_penerima, unit = p_data->>'unit', dana = p_data->>'dana', mak = btrim(p_data->>'mak'),
    nilai = (p_data->>'nilai')::bigint, tanggal = (p_data->>'tanggal')::date,
    perubahan = null -- perubahan yang diajukan sudah dikerjakan; kegiatannya maju lagi dari awal
  where id = p_id;
  perform app.pasang_penerima(p_id, p_data);

  v_akt := app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengubah dokumen belanja', p_id, btrim(p_data->>'uraian'), v_ubah, p_catatan, p_data->>'unit');
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

CREATE OR REPLACE FUNCTION app.wajib_catat(p_jenis text, p_aksi text)
 RETURNS public.pengguna
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.pengguna;
  v_buat boolean;
  v_langsung boolean;
  v_jenis_langsung boolean := coalesce(p_jenis, '') in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice');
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

-- ---------- 4. Pajak: dihitung lalu divalidasi sebelum pencairan ----------
-- Memeriksa & menyimpan potongan satu kegiatan; dipakai simpan_pajak dan validasi_pajak
create or replace function app.pasang_pajak(v_saya public.pengguna, g public.pengajuan, p_data jsonb, p_aturan boolean) returns public.pajak_belanja
language plpgsql security definer set search_path = '' as $$
declare
  v_ppn numeric;
  v_jenis text := btrim(coalesce(p_data->>'pphJenis', ''));
  v_persen numeric;
  v_nilai numeric;
  v_baru public.pajak_belanja;
begin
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
  insert into public.pajak_belanja (pengajuan_id, ppn_persen, pph_jenis, pph_persen, pph_nilai, nilai_dasar, dari_aturan, diubah_oleh, updated_at)
  values (g.id, v_ppn, v_jenis, v_persen, v_nilai, g.nilai, p_aturan, v_saya.id, now())
  on conflict (pengajuan_id) do update
    set ppn_persen = excluded.ppn_persen, pph_jenis = excluded.pph_jenis, pph_persen = excluded.pph_persen, pph_nilai = excluded.pph_nilai,
        nilai_dasar = excluded.nilai_dasar, dari_aturan = excluded.dari_aturan, diubah_oleh = excluded.diubah_oleh, updated_at = now()
  returning * into v_baru;
  return v_baru;
end;
$$;

-- Alasan pajak satu kegiatan tidak bisa dihitung atau divalidasi sekarang
create or replace function app.cegah_hitung_pajak(g public.pengajuan, p_id text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if g.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if g.jenis_dokumen = 'Perjadin' then raise exception 'Perjadin tidak dipotong pajak'; end if;
  if g.pajak_validasi is not null then
    raise exception 'Pajak % sudah divalidasi. Ajukan perubahan bila pajaknya harus dihitung ulang.', g.id;
  end if;
  if g.pencairan_nomor is not null then raise exception '% sudah dicairkan pada %. Ajukan perubahan bila pajaknya harus dihitung ulang.', g.id, g.pencairan_nomor; end if;
  if g.perubahan is not null then raise exception '% sedang dalam pengajuan perubahan. Tunggu sampai perubahannya selesai.', g.id; end if;
end;
$$;

create or replace function public.simpan_pajak(p_id text, p_data jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  g public.pengajuan;
  v_lama public.pajak_belanja;
  v_baru public.pajak_belanja;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'mengatur pajak belanja');
  select * into g from public.pengajuan k where k.id = p_id and k.deleted_at is null for update;
  perform app.cegah_hitung_pajak(g, p_id);
  select * into v_lama from public.pajak_belanja b where b.pengajuan_id = g.id;
  if p_data is null then
    delete from public.pajak_belanja b where b.pengajuan_id = g.id;
  else
    v_baru := app.pasang_pajak(v_saya, g, p_data, false);
  end if;
  if (v_lama.pengajuan_id, v_lama.ppn_persen, v_lama.pph_jenis, v_lama.pph_persen, v_lama.pph_nilai, v_lama.nilai_dasar)
     is not distinct from (v_baru.pengajuan_id, v_baru.ppn_persen, v_baru.pph_jenis, v_baru.pph_persen, v_baru.pph_nilai, v_baru.nilai_dasar) then
    return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb);
  end if;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pajak',
    case when p_data is null then 'mengembalikan pajak ke aturan' else 'mengatur pajak belanja' end,
    g.id, left(g.uraian, 200),
    jsonb_build_array(app.ubah('Pajak', app.teks_pajak(v_lama), app.teks_pajak(v_baru))), null, g.unit);
  return jsonb_build_object('berubah', true, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

-- Validasi pajak beberapa kegiatan sekaligus: [{id, nilai, ppnPersen, pphJenis, pphPersen | pphNilai, aturan}].
-- Potongannya disimpan apa adanya, jadi tidak ikut berubah bila aturannya nanti berbeda.
create or replace function public.validasi_pajak(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  d jsonb;
  g public.pengajuan;
  x public.pajak_belanja;
  v_hasil jsonb := '[]'::jsonb;
  v_akt jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'memvalidasi pajak belanja');
  if jsonb_typeof(p_data) is distinct from 'array' or jsonb_array_length(p_data) = 0 then raise exception 'Centang minimal satu kegiatan yang pajaknya akan divalidasi'; end if;
  if jsonb_array_length(p_data) > 200 then raise exception 'Paling banyak 200 kegiatan sekali validasi'; end if;
  for d in select e.value from jsonb_array_elements(p_data) e order by e.value->>'id' loop
    select * into g from public.pengajuan k where k.id = d->>'id' and k.deleted_at is null for update;
    perform app.cegah_hitung_pajak(g, d->>'id');
    if (d->>'nilai')::bigint is distinct from g.nilai then
      raise exception 'Nilai kegiatan % baru saja berubah menjadi %. Muat ulang halaman lalu periksa lagi pajaknya.', g.id, app.rupiah(g.nilai);
    end if;
    x := app.pasang_pajak(v_saya, g, d, coalesce((d->>'aturan')::boolean, false));
    update public.pengajuan set pajak_validasi = jsonb_build_object('oleh', v_saya.id, 'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'))
    where id = g.id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pajak', 'memvalidasi pajak belanja', g.id, left(g.uraian, 200), null,
      app.teks_pajak(x) || ' · bruto ' || app.rupiah(g.nilai) || ' · masuk ' || case when g.dana = 'RM' then 'Daftar Pengesahan (dicairkan otomatis)' else 'Daftar Pencairan' end, g.unit);
    v_hasil := v_hasil || app.json_pengajuan(g.id);
  end loop;
  return jsonb_build_object('pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$$;

-- ---------- 5. Pencairan & Pengesahan ----------

CREATE OR REPLACE FUNCTION public.buat_rekap_pencairan(p_ids text[], p_tanggal date, p_jenis text, p_referensi text DEFAULT NULL::text, p_catatan text DEFAULT NULL::text)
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
  perform app.cegah_maju(v_ids, 'dicairkan');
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

CREATE OR REPLACE FUNCTION public.buat_rekap_pengesahan(p_ids text[], p_tanggal date, p_referensi text DEFAULT NULL::text, p_catatan text DEFAULT NULL::text)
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
  -- BLU wajib dicairkan dulu; RM dicairkan otomatis setelah pajaknya divalidasi
  if exists (select 1 from public.pengajuan where id = any(v_ids) and pencairan_nomor is null and dana <> 'RM') then
    raise exception 'Belanja berikut belum dicairkan: %',
      (select string_agg(id, ', ' order by id) from public.pengajuan where id = any(v_ids) and pencairan_nomor is null and dana <> 'RM');
  end if;
  if exists (select 1 from public.pengajuan where id = any(v_ids) and pengesahan_nomor is not null) then
    raise exception 'Belanja berikut sudah disahkan: %',
      (select string_agg(id || ' (' || pengesahan_nomor || ')', ', ' order by id) from public.pengajuan where id = any(v_ids) and pengesahan_nomor is not null);
  end if;
  perform app.cegah_maju(v_ids, 'disahkan');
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

-- ---------- 6. Pengajuan perubahan: satu-satunya jalan mundur ----------
-- Mengeluarkan satu kegiatan dari rekapnya: jumlah & total rekap dihitung ulang; rekap yang menjadi kosong dihapus (nomornya tidak dipakai lagi)
create or replace function app.hitung_ulang_rekap(p_jenis text, p_nomor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  v_total bigint;
begin
  if p_jenis = 'pencairan' then
    perform 1 from public.rekap_pencairan where nomor = p_nomor for update;
    select count(*), sum(k.nilai) into n, v_total from public.pengajuan k where k.pencairan_nomor = p_nomor;
    if n = 0 then delete from public.rekap_pencairan where nomor = p_nomor; else update public.rekap_pencairan set jumlah = n, total = v_total where nomor = p_nomor; end if;
  else
    perform 1 from public.rekap_pengesahan where nomor = p_nomor for update;
    select count(*), sum(k.nilai) into n, v_total from public.pengajuan k where k.pengesahan_nomor = p_nomor;
    if n = 0 then delete from public.rekap_pengesahan where nomor = p_nomor; else update public.rekap_pengesahan set jumlah = n, total = v_total where nomor = p_nomor; end if;
  end if;
  return jsonb_build_object('jenis', p_jenis, 'nomor', p_nomor, 'rekap', case when n > 0 then app.json_rekap(p_jenis, p_nomor) end);
end;
$$;

-- Diajukan siapa pun yang bertugas di alur ini, dengan alasan. PPK & Pejabat Pengadaan: hanya paketnya sendiri.
create or replace function public.ajukan_perubahan(p_id text, p_alasan text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_tahap text;
  v_akt jsonb;
begin
  v_saya := app.wajib_profil();
  if not exists (select 1 from public.izin_peran i where i.peran = v_saya.peran and i.izin in
       ('belanja.buat', 'belanja.langsung', 'pengadaan.ppk', 'pengadaan.pp', 'pajak.kelola', 'pencairan.rekap', 'pengesahan.sahkan')) then
    raise exception 'Peran % tidak berwenang mengajukan perubahan', v_saya.peran using errcode = '42501';
  end if;
  if length(v_alasan) < 5 or length(v_alasan) > 500 then raise exception 'Tuliskan apa yang harus diubah (5–500 karakter)'; end if;
  select * into k from public.pengajuan x where x.id = p_id and x.deleted_at is null for update;
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if k.perubahan is not null then raise exception 'Perubahan % sudah diajukan dan sedang berjalan', p_id; end if;
  if v_saya.peran in ('PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU')
     and not exists (select 1 from public.paket_pengadaan x where x.pengajuan_id = p_id and v_saya.id in (x.ppk_id, x.pp_id)) then
    raise exception 'PPK dan Pejabat Pengadaan hanya dapat mengajukan perubahan paketnya sendiri' using errcode = '42501';
  end if;
  v_tahap := app.tahap_terakhir(k);
  if v_tahap = 'Belanja' and k.dibuat_oleh = v_saya.id then raise exception '% masih bisa langsung Anda ubah di menu Belanja', p_id; end if;
  update public.pengajuan set perubahan = jsonb_build_object(
    'status', case when v_tahap = 'Belanja' then 'Diperbaiki' else 'Berjalan' end, 'alasan', v_alasan, 'oleh', v_saya.id,
    'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'), 'dari', v_tahap, 'langkah', '[]'::jsonb)
  where id = p_id;
  v_akt := app.catat(v_saya.id, 'Status', 'Belanja', 'mengajukan perubahan', p_id, left(k.uraian, 200), null,
    v_alasan || ' · ' || case when v_tahap = 'Belanja' then 'menunggu diperbaiki pencatatnya' else 'menunggu dibuka di tahap ' || v_tahap end, k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

-- Membuka satu tahap terakhir. p_tahap = tahap yang dilihat pengguna, supaya satu klik tidak membuka dua tahap.
create or replace function public.buka_perubahan(p_id text, p_tahap text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  p public.paket_pengadaan;
  v_tahap text;
  v_sisa text;
  v_ubah jsonb;
  v_rekap jsonb := '[]'::jsonb;
  v_akt jsonb := '[]'::jsonb;
  v_alasan text;
begin
  v_saya := app.wajib_profil();
  if p_tahap = 'Pengesahan' then perform pg_advisory_xact_lock(hashtext('belanjaku.pengesahan')); end if;
  select * into k from public.pengajuan x where x.id = p_id and x.deleted_at is null for update;
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if coalesce(k.perubahan->>'status', '') <> 'Berjalan' then raise exception 'Tidak ada pengajuan perubahan % yang menunggu dibuka', p_id; end if;
  v_tahap := app.tahap_terakhir(k);
  if v_tahap is distinct from p_tahap then raise exception 'Tahap % sudah dibuka. Muat ulang halaman.', coalesce(p_tahap, '-'); end if;
  if not app.pemegang_tahap(v_saya, k, v_tahap) then
    raise exception 'Tahap % dibuka oleh %', v_tahap, case v_tahap when 'Validasi' then 'PPK atau Pejabat Pengadaan paket ini' when 'Pajak' then 'Operator Pajak' else 'Operator ' || v_tahap || ' atau bendahara' end
      using errcode = '42501';
  end if;
  v_alasan := k.perubahan->>'alasan';
  v_ubah := jsonb_set(k.perubahan, '{langkah}', (k.perubahan->'langkah') || jsonb_build_array(jsonb_build_object(
    'tahap', v_tahap, 'oleh', v_saya.id, 'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'))));

  if v_tahap = 'Validasi' then
    -- paket kembali ke Belanja sebagai dokumen yang dikembalikan; dokumen belanjanya terbit lagi setelah divalidasi ulang
    select * into p from public.paket_pengadaan x where x.pengajuan_id = p_id for update;
    update public.paket_pengadaan set pengajuan_id = null, validasi = app.catatan_kembali(v_saya, p, v_alasan) where id = p.id;
    update public.pengajuan set perubahan = null, deleted_at = now(), dihapus_oleh = v_saya.id, alasan_hapus = left('Perubahan paket ' || p.id || ': ' || v_alasan, 1000) where id = p_id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membuka validasi untuk perubahan', p.id, p.pekerjaan, null,
      v_alasan || ' · ' || p_id || ' ditarik; terbit lagi setelah dokumennya diperbaiki dan divalidasi ulang', p.unit);
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Belanja', 'membuka validasi untuk perubahan (paket ' || p.id || ')', p_id, k.uraian, null, v_alasan, k.unit);
    return jsonb_build_object('pengajuanDihapus', p_id, 'paket', app.json_paket(p.id), 'rekap', v_rekap, 'aktivitas', v_akt);
  end if;

  if v_tahap = 'Pengesahan' then
    -- rekap pencairan RM yang dibuat otomatis mengikuti pengesahan ikut dikeluarkan
    update public.pengajuan set pengesahan_nomor = null,
      pencairan_nomor = case when exists (select 1 from public.rekap_pencairan r where r.nomor = k.pencairan_nomor and r.dari_pengesahan = k.pengesahan_nomor) then null else k.pencairan_nomor end
    where id = p_id;
    if exists (select 1 from public.rekap_pencairan r where r.nomor = k.pencairan_nomor and r.dari_pengesahan = k.pengesahan_nomor) then
      v_rekap := v_rekap || app.hitung_ulang_rekap('pencairan', k.pencairan_nomor);
    end if;
    v_rekap := v_rekap || app.hitung_ulang_rekap('pengesahan', k.pengesahan_nomor);
  elsif v_tahap = 'Pencairan' then
    update public.pengajuan set pencairan_nomor = null where id = p_id;
    v_rekap := v_rekap || app.hitung_ulang_rekap('pencairan', k.pencairan_nomor);
  else -- Pajak: potongan hasil aturan dihitung ulang nanti; yang ditulis Operator Pajak tetap
    update public.pengajuan set pajak_validasi = null where id = p_id;
    delete from public.pajak_belanja b where b.pengajuan_id = p_id and b.dari_aturan;
  end if;
  select app.tahap_terakhir(x) into v_sisa from public.pengajuan x where x.id = p_id;
  if v_sisa = 'Belanja' then v_ubah := v_ubah || '{"status":"Diperbaiki"}'::jsonb; end if;
  update public.pengajuan set perubahan = v_ubah where id = p_id;
  v_akt := v_akt || app.catat(v_saya.id, 'Status', v_tahap, 'membuka tahap ' || lower(v_tahap) || ' untuk perubahan', p_id, left(k.uraian, 200),
    case v_tahap when 'Pengesahan' then jsonb_build_array(app.ubah('Rekap pengesahan', k.pengesahan_nomor, 'dikeluarkan'))
                 when 'Pencairan' then jsonb_build_array(app.ubah('Rekap pencairan', k.pencairan_nomor, 'dikeluarkan')) end,
    v_alasan || ' · ' || case when v_sisa = 'Belanja' then 'menunggu diperbaiki pencatatnya' else 'menunggu dibuka di tahap ' || v_sisa end, k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'rekap', v_rekap, 'aktivitas', v_akt);
end;
$$;

-- Menolak (pemegang tugas tahap yang menunggu), menghentikan (pengaju, Administrator), atau menyatakan selesai tanpa perubahan (pencatat).
-- Tahap yang sudah dibuka tidak kembali sendiri: kegiatannya maju lagi lewat tahap itu.
create or replace function public.tutup_perubahan(p_id text, p_alasan text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_tahap text;
  v_kata text;
  v_akt jsonb;
begin
  v_saya := app.wajib_profil();
  if length(v_alasan) < 5 or length(v_alasan) > 500 then raise exception 'Tuliskan alasannya (5–500 karakter)'; end if;
  select * into k from public.pengajuan x where x.id = p_id and x.deleted_at is null for update;
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if k.perubahan is null then raise exception 'Tidak ada pengajuan perubahan % yang berjalan. Muat ulang halaman.', p_id; end if;
  v_tahap := app.tahap_terakhir(k);
  v_kata := case when (k.perubahan->>'oleh')::uuid = v_saya.id then 'menghentikan pengajuan perubahan'
                 when k.perubahan->>'status' = 'Diperbaiki' and k.dibuat_oleh = v_saya.id then 'menyelesaikan perubahan tanpa mengubah isinya'
                 when k.perubahan->>'status' = 'Berjalan' and app.pemegang_tahap(v_saya, k, v_tahap) then 'menolak pengajuan perubahan'
                 when v_saya.peran = 'Administrator' then 'menghentikan pengajuan perubahan' end;
  if v_kata is null then raise exception 'Perubahan % hanya dapat dihentikan pengajunya atau pemegang tugas tahap %', p_id, v_tahap using errcode = '42501'; end if;
  update public.pengajuan set perubahan = null where id = p_id;
  v_akt := app.catat(v_saya.id, 'Status', case when v_tahap = 'Validasi' then 'Belanja' else v_tahap end, v_kata, p_id, left(k.uraian, 200), null, v_alasan, k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

-- ---------- 7. Jalan mundur langsung ditutup ----------
drop function if exists public.batal_rekap_pencairan(text, text);
drop function if exists public.batal_rekap_pengesahan(text, text);
drop function if exists public.ganti_mak_pengajuan(text, text, text);

CREATE OR REPLACE FUNCTION public.batal_tahap_paket(p_id text, p_alasan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  v_akt jsonb := '[]'::jsonb;
  v_alasan text := btrim(coalesce(p_alasan, ''));
begin
  v_saya := app.wajib_profil();
  if length(v_alasan) < 5 then raise exception 'Tuliskan alasan pembatalan (minimal 5 karakter)'; end if;
  if length(v_alasan) > 500 then raise exception 'Alasan pembatalan maksimal 500 karakter'; end if;
  select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  perform app.cegah_operator_tervalidasi(v_saya, p);
  if p.alur = 'Kontrak' then return app.batal_tahap_kontrak(v_saya, p, v_alasan); end if;

  if p.tahap = 1 then
    raise exception 'Paket % masih di tahap Nota Dinas. Hapus paket bila nota dinas tidak jadi dipakai.', p_id;
  elsif p.tahap in (2, 3) then
    perform app.wajib_izin('pengadaan.pp', 'membatalkan tahap pengadaan');
    perform app.wajib_pejabat_paket(v_saya, p.pp_id, 'Pejabat Pengadaan', 'membatalkan', p_id);
    update public.paket_pengadaan set tahap = p.tahap - 1 where id = p_id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan',
      case when p.tahap = 2 then 'membatalkan surat pesanan' else 'membatalkan nota pembelian' end,
      p_id, p.pekerjaan, null, v_alasan, p.unit);
    return jsonb_build_object('paket', app.json_paket(p_id), 'aktivitas', v_akt);
  end if;

  -- tahap 4 yang belum selesai divalidasi
  perform app.wajib_izin('pengadaan.ppk', 'membatalkan kwitansi');
  perform app.wajib_pejabat_paket(v_saya, p.ppk_id, 'PPK', 'membatalkan kwitansi', p_id);
  update public.paket_pengadaan set tahap = 3, arsip = null, validasi = app.validasi_setelah_batal(v_saya, p, v_alasan) where id = p_id;
  v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membatalkan kwitansi, BAP & BAST', p_id, p.pekerjaan, null, v_alasan, p.unit);
  return jsonb_build_object('paket', app.json_paket(p_id), 'aktivitas', v_akt);
end;
$function$;

CREATE OR REPLACE FUNCTION app.batal_tahap_kontrak(v_saya public.pengguna, p public.paket_pengadaan, v_alasan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_nama text := app.nama_tahap_kontrak(p.tahap);
  v_akt jsonb := '[]'::jsonb;
begin
  if p.tahap = 1 then
    raise exception 'Paket % masih di tahap Nota Dinas. Hapus paket bila nota dinas tidak jadi dipakai.', p.id;
  elsif p.tahap <= 4 then
    perform app.wajib_izin('pengadaan.pp', 'membatalkan tahap pengadaan');
    perform app.wajib_pejabat_paket(v_saya, p.pp_id, 'Pejabat Pengadaan', 'membatalkan', p.id);
  else
    perform app.wajib_izin('pengadaan.ppk', 'membatalkan tahap pengadaan');
    perform app.wajib_pejabat_paket(v_saya, p.ppk_id, 'PPK', 'membatalkan', p.id);
  end if;
  if p.tahap < 7 then
    update public.paket_pengadaan set tahap = p.tahap - 1 where id = p.id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membatalkan ' || v_nama, p.id, p.pekerjaan, null, v_alasan, p.unit);
    return jsonb_build_object('paket', app.json_paket(p.id), 'aktivitas', v_akt);
  end if;

  update public.paket_pengadaan set tahap = 6, arsip = null, validasi = app.validasi_setelah_batal(v_saya, p, v_alasan) where id = p.id;
  v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membatalkan ' || v_nama, p.id, p.pekerjaan, null, v_alasan, p.unit);
  return jsonb_build_object('paket', app.json_paket(p.id), 'aktivitas', v_akt);
end;
$function$;

-- Paket yang sudah selesai divalidasi tidak bisa diubah atau dibatalkan siapa pun; jalannya pengajuan perubahan
create or replace function app.cegah_operator_tervalidasi(v_saya public.pengguna, p public.paket_pengadaan) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p.pengajuan_id is not null then
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. Ajukan perubahan bila dokumennya harus diubah.', p.id, p.pengajuan_id;
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.kembalikan_paket(p_id text, p_catatan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  v_catatan text := btrim(coalesce(p_catatan, ''));
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pengadaan.validasi', 'mengembalikan dokumen Kwitansi & Kontrak');
  if length(v_catatan) < 5 or length(v_catatan) > 500 then raise exception 'Tuliskan apa yang harus diperbaiki (5–500 karakter)'; end if;
  select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  if v_saya.peran <> 'Administrator' and v_saya.id is distinct from p.ppk_id and v_saya.id is distinct from p.pp_id then
    raise exception 'Hanya PPK dan Pejabat Pengadaan paket ini yang dapat mengembalikan %', p_id using errcode = '42501';
  end if;
  if p.tahap <> (case when p.alur = 'Kontrak' then 7 else 4 end) then
    raise exception 'Paket % belum sampai tahap akhir; dokumennya masih bisa diubah langsung', p_id;
  end if;
  if p.pengajuan_id is not null then
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. Ajukan perubahan bila dokumennya harus diubah.', p_id, p.pengajuan_id;
  end if;
  if coalesce(p.validasi ? 'kembali', false) then raise exception 'Paket % sudah dikembalikan dan sedang diperbaiki', p_id; end if;
  update public.paket_pengadaan set validasi = app.catatan_kembali(v_saya, p, v_catatan) where id = p_id;
  v_akt := app.catat(v_saya.id, 'Status', 'Pengadaan', 'mengembalikan dokumen untuk diperbaiki', p_id, p.pekerjaan, null, v_catatan, p.unit);
  return jsonb_build_object('paket', app.json_paket(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

CREATE OR REPLACE FUNCTION public.ubah_tahap_paket(p_id text, p_ubah jsonb, p_dari integer DEFAULT NULL::integer, p_lanjut jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  p0 public.paket_pengadaan; -- sebelum diubah
  p public.paket_pengadaan;
  v_lama public.paket_pengadaan; -- sebelum satu tahap diubah
  v_kontrak boolean;
  v_akhir int;
  v_penuh int;
  v_tahap int[];
  t int;
  d jsonb;
  r jsonb;
  n int := 0;
  v_jangka int;
  v_akt jsonb := '[]'::jsonb;
  v_ikut jsonb := '[]'::jsonb;
  v_penyedia boolean := false;
  v_ulang boolean; -- dikembalikan pejabat, dan tahap akhirnya (yang mencatatnya sendiri) tidak ikut disimpan
begin
  v_saya := app.wajib_profil();
  if p_ubah is null or jsonb_typeof(p_ubah) <> 'object' or p_ubah = '{}'::jsonb
     or exists (select 1 from jsonb_each(p_ubah) e where e.key !~ '^[1-7]$' or jsonb_typeof(e.value) <> 'object') then
    raise exception 'Isian perubahan tidak valid';
  end if;
  select * into p0 from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p0.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  v_kontrak := p0.alur = 'Kontrak';
  v_akhir := p0.tahap;
  v_penuh := case when v_kontrak then 7 else 4 end;
  if p0.pengajuan_id is not null then
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. Ajukan perubahan bila dokumennya harus diubah.', p_id, p0.pengajuan_id;
  end if;
  select array_agg(e.key::int order by e.key::int) into v_tahap from jsonb_each(p_ubah) e;
  if v_tahap[cardinality(v_tahap)] > v_akhir then
    raise exception 'Paket % sudah diubah pengguna lain (kini tahap %). Muat ulang halaman.', p_id, v_akhir;
  end if;

  foreach t in array v_tahap loop
    -- fungsi tiap tahap hanya mengubah tahap terakhir, jadi tahapnya dimundurkan sementara di transaksi ini
    update public.paket_pengadaan set tahap = t, arsip = coalesce(arsip, p0.arsip) where id = p_id returning * into v_lama;
    d := p_ubah->(t::text);
    if t = 1 then
      if v_kontrak then r := public.simpan_nota_dinas_kontrak(p_id, d); else r := public.simpan_nota_dinas(p_id, d); end if;
    else
      d := app.isian_tahap(v_lama, t) || d;
      if v_kontrak then r := public.simpan_tahap_kontrak(p_id, t, d);
      elsif t = 2 then r := public.simpan_pesanan(p_id, d);
      elsif t = 3 then r := public.simpan_pembelian(p_id, d);
      else r := public.simpan_kwitansi(p_id, d); end if;
    end if;
    n := n + coalesce((r->>'berubah')::int, 0);
    v_akt := coalesce(r->'aktivitas', '[]'::jsonb) || v_akt; -- terbaru di atas
    v_penyedia := v_penyedia or coalesce(r->>'penyedia', '') = 'true';

    -- yang tadinya sama ikut berubah
    select * into p from public.paket_pengadaan where id = p_id;
    if v_akhir > 1 and p.dana <> p0.dana then
      raise exception 'Sumber dana paket % tidak bisa diubah karena dokumen berikutnya sudah tersimpan', p_id;
    end if;
    if t = 1 then
      if v_akhir >= 3 and p.item is distinct from v_lama.item then p.item := app.bawa_harga(v_lama.item, p.item, v_kontrak, v_akhir); end if;
      if v_kontrak and v_akhir >= 3 and p.kontrak->'penawaran'->'hari' = v_lama.kontrak->'nd'->'jangkaHari' then
        p.kontrak := jsonb_set(p.kontrak, '{penawaran,hari}', p.kontrak->'nd'->'jangkaHari');
      end if;
      if v_kontrak and v_akhir >= 5 then
        v_jangka := (p.kontrak->'nd'->>'jangkaHari')::int;
        p.kontrak := jsonb_set(p.kontrak, '{spk,selesai}', to_jsonb((p.kontrak->'spk'->>'spTanggal')::date + v_jangka - 1));
      end if;
      if not v_kontrak and v_akhir >= 3 and v_lama.ppn_beli = v_lama.ppn then p.ppn_beli := p.ppn; end if;
    elsif t = 3 and v_kontrak and v_akhir >= 4 then
      select jsonb_agg(case when (o.value->>'harga')::numeric = (o.value->>'hargaTawar')::numeric then b.value || jsonb_build_object('harga', b.value->'hargaTawar')
                            else b.value end order by b.ordinality) into p.item
      from jsonb_array_elements(p.item) with ordinality b join jsonb_array_elements(v_lama.item) with ordinality o using (ordinality);
    end if;
    if t in (1, 3) then update public.paket_pengadaan set item = p.item, kontrak = p.kontrak, ppn_beli = p.ppn_beli where id = p_id; end if;
  end loop;

  select * into p from public.paket_pengadaan where id = p_id;
  p.tahap := v_akhir;
  perform app.periksa_urutan_paket(p);
  -- hari terakhir kontrak atau tanggal BAST berubah: dokumen pembayaran yang sudah tersimpan ikut diperiksa, kecuali SPK-nya terlambat
  -- (sudah terlambat sebelumnya, atau serah terimanya ikut diubah: pilihan Terlambat-nya diperiksa di simpan_tahap_kontrak)
  if v_kontrak and v_akhir >= 6
     and (p.kontrak->'spk'->'selesai', p.kontrak->'terima'->'bastTanggal') is distinct from (p0.kontrak->'spk'->'selesai', p0.kontrak->'terima'->'bastTanggal')
     and not (app.hari_terlambat(p.kontrak) > 0 and (app.hari_terlambat(p0.kontrak) > 0 or 6 = any (v_tahap))) then
    perform app.wajib_dalam_kontrak(p.kontrak->'spk'->>'selesai', p.kontrak->'terima',
      '{"bapTanggal":"Tanggal BA pemeriksaan","bastTanggal":"Tanggal BAST","bsthpTanggal":"Tanggal serah terima ke KPA"}');
    if v_akhir >= 7 then
      perform app.wajib_dalam_kontrak(p.kontrak->'spk'->>'selesai', p.kontrak->'bayar',
        '{"mohonTanggal":"Tanggal permohonan pembayaran","bapTanggal":"Tanggal BA pembayaran","kwTanggal":"Tanggal kuitansi"}');
    end if;
  end if;
  -- menyimpan paket yang dikembalikan berarti mengajukannya lagi, walau isiannya sudah benar (sama dengan simpan_kwitansi)
  v_ulang := v_akhir = v_penuh and coalesce(p0.validasi ? 'kembali', false) and not v_penuh = any (v_tahap);
  if v_ulang then n := n + 1; end if;
  update public.paket_pengadaan set
    tahap = v_akhir,
    arsip = case when v_akhir < v_penuh then p0.arsip when n > 0 then app.arsip_paket(p) else p0.arsip end,
    -- hanya tahap akhir yang diubah: aturan yang sama dengan sebelumnya; tahap lain: divalidasi ulang
    validasi = case when v_akhir < v_penuh or n = 0 then p0.validasi
                    when v_tahap = array[v_penuh] then app.validasi_setelah_ubah(v_saya, p0) end
  where id = p_id;

  -- catat yang ikut menyesuaikan
  if n > 0 then
    if v_kontrak and v_akhir >= 3 and not 3 = any (v_tahap) then
      if app.total_ppn(app.jumlah_item(p0.item, 'hargaTawar'), p0.ppn) <> app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn) then
        v_ikut := v_ikut || app.ubah('Total penawaran', app.rupiah(app.total_ppn(app.jumlah_item(p0.item, 'hargaTawar'), p0.ppn)), app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn)));
      end if;
      if p0.kontrak->'penawaran'->'hari' <> p.kontrak->'penawaran'->'hari' then
        v_ikut := v_ikut || app.ubah('Waktu pelaksanaan ditawarkan', (p0.kontrak->'penawaran'->>'hari') || ' hari', (p.kontrak->'penawaran'->>'hari') || ' hari');
      end if;
    end if;
    if v_kontrak and v_akhir >= 4 and not 4 = any (v_tahap)
       and app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn) <> app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn) then
      v_ikut := v_ikut || app.ubah('Total hasil negosiasi', app.rupiah(app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn)), app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn)));
    end if;
    if v_kontrak and v_akhir >= 5 and not 5 = any (v_tahap) and p0.kontrak->'spk'->'selesai' <> p.kontrak->'spk'->'selesai' then
      v_ikut := v_ikut || app.ubah('Batas penyelesaian', app.tgl((p0.kontrak->'spk'->>'selesai')::date), app.tgl((p.kontrak->'spk'->>'selesai')::date));
    end if;
    if not v_kontrak and v_akhir >= 3 and not 3 = any (v_tahap)
       and app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn_beli) <> app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn_beli) then
      v_ikut := v_ikut || app.ubah('Total pembelian', app.rupiah(app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn_beli)), app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn_beli)));
    end if;
    if jsonb_array_length(v_ikut) > 0 then
      v_akt := jsonb_build_array(app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'menyesuaikan dokumen lain setelah perubahan', p_id, p.pekerjaan, v_ikut, null, p.unit)) || v_akt;
    end if;
  end if;

  if v_ulang then
    v_akt := jsonb_build_array(app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengajukan ulang dokumen untuk divalidasi', p_id, p.pekerjaan,
      jsonb_build_array(app.ubah('Validasi', 'dikembalikan', 'diajukan ulang')), null, p.unit)) || v_akt;
  end if;

  if p_lanjut is not null then
    r := public.lanjutkan_belanja(p_id, p_dari, p_lanjut);
    n := n + (r->>'berubah')::int;
    v_akt := coalesce(r->'aktivitas', '[]'::jsonb) || v_akt;
  end if;
  return jsonb_build_object('berubah', n, 'paket', app.json_paket(p_id), 'aktivitas', v_akt, 'penyedia', v_penyedia, 'ikut', v_ikut);
end;
$function$;

CREATE OR REPLACE FUNCTION public.validasi_paket(p_ids text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  v_ids text[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null);
  v_ada int := 0;
  v_bagian text[];
  v_val jsonb;
  v_blj text;
  v_stempel jsonb;
  v_paket jsonb := '[]'::jsonb;
  v_belanja jsonb := '[]'::jsonb;
  v_akt jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pengadaan.validasi', 'memvalidasi dokumen Kwitansi & Kontrak');
  if cardinality(v_ids) = 0 then raise exception 'Centang minimal satu paket yang akan divalidasi'; end if;
  if cardinality(v_ids) > 200 then raise exception 'Paling banyak 200 paket sekali validasi'; end if;
  v_stempel := jsonb_build_object('oleh', v_saya.id, 'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'));

  for p in select * from public.paket_pengadaan x where x.id = any (v_ids) and x.deleted_at is null order by x.id for update loop
    v_ada := v_ada + 1;
    if p.tahap <> (case when p.alur = 'Kontrak' then 7 else 4 end) then
      raise exception 'Dokumen paket % belum lengkap sampai tahap akhir sehingga belum bisa divalidasi', p.id;
    end if;
    if p.pengajuan_id is not null then raise exception 'Paket % sudah divalidasi dan masuk sebagai %', p.id, p.pengajuan_id; end if;
    if coalesce(p.validasi ? 'kembali', false) then
      raise exception 'Paket % sedang diperbaiki (dikembalikan %). Tunggu dokumennya disimpan ulang.', p.id, p.validasi->'kembali'->>'peran';
    end if;
    v_val := coalesce(p.validasi, '{}'::jsonb);
    v_bagian := case when v_saya.peran = 'Administrator' then array['pp', 'ppk']
                     when v_saya.id = p.ppk_id then array['ppk']
                     when v_saya.id = p.pp_id then array['pp'] end;
    if v_bagian is null then
      raise exception 'Hanya % (PPK) dan % (Pejabat Pengadaan) paket ini yang dapat memvalidasi %',
        (select nama from public.pengguna where id = p.ppk_id), (select nama from public.pengguna where id = p.pp_id), p.id using errcode = '42501';
    end if;
    v_bagian := array(select b from unnest(v_bagian) b where not v_val ? b);
    if cardinality(v_bagian) = 0 then raise exception 'Paket % sudah Anda validasi', p.id; end if;
    select v_val || jsonb_object_agg(b, v_stempel) into v_val from unnest(v_bagian) b;

    v_blj := null;
    if v_val ?& array['ppk', 'pp'] then
      begin
        v_blj := app.terbitkan_belanja_paket(v_saya, p);
      exception when raise_exception then
        raise exception '%: %', p.id, sqlerrm;
      end;
    end if;
    update public.paket_pengadaan set validasi = v_val, pengajuan_id = v_blj where id = p.id;

    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan',
      'memvalidasi dokumen sebagai ' || case when v_saya.peran = 'Administrator' then 'Administrator' when v_bagian = array['ppk'] then 'PPK' else 'Pejabat Pengadaan' end,
      p.id, p.pekerjaan, null,
      case when v_blj is not null then 'Validasi lengkap · masuk menu Pajak sebagai ' || v_blj
           when v_val ? 'ppk' then 'Menunggu validasi Pejabat Pengadaan'
           else 'Menunggu validasi PPK' end, p.unit);
    if v_blj is not null then
      v_akt := v_akt || app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja dari paket ' || p.id, v_blj, p.pekerjaan, null,
        p.alur || ' · ' || app.rupiah((select nilai from public.pengajuan where id = v_blj)) || ' · MAK ' || p.mak, p.unit);
      v_belanja := v_belanja || jsonb_build_array(app.json_pengajuan(v_blj));
    end if;
    v_paket := v_paket || jsonb_build_array(app.json_paket(p.id));
  end loop;

  if v_ada <> cardinality(v_ids) then
    raise exception 'Paket % tidak ditemukan', (select string_agg(x, ', ' order by x) from unnest(v_ids) x
      where not exists (select 1 from public.paket_pengadaan y where y.id = x and y.deleted_at is null));
  end if;
  return jsonb_build_object('paket', v_paket, 'pengajuan', v_belanja, 'aktivitas', v_akt);
end;
$function$;

-- ---------- 8. Hak panggil ----------
revoke all on function app.lolos_pajak(public.pengajuan), app.tahap_terakhir(public.pengajuan), app.pemegang_tahap(public.pengguna, public.pengajuan, text),
  app.cegah_maju(text[], text), app.kunci_paket_tervalidasi(), app.kunci_belanja(), app.pasang_pajak(public.pengguna, public.pengajuan, jsonb, boolean),
  app.cegah_hitung_pajak(public.pengajuan, text), app.hitung_ulang_rekap(text, text) from public, anon, authenticated;
revoke all on function public.simpan_pajak(text, jsonb), public.validasi_pajak(jsonb), public.ajukan_perubahan(text, text),
  public.buka_perubahan(text, text), public.tutup_perubahan(text, text) from public, anon;
grant execute on function public.simpan_pajak(text, jsonb), public.validasi_pajak(jsonb), public.ajukan_perubahan(text, text),
  public.buka_perubahan(text, text), public.tutup_perubahan(text, text) to authenticated;

commit;
