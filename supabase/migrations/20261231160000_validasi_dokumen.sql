-- =====================================================================
-- BELANJAKU v130 — menu Validasi & peran Validator Dokumen
--
-- Alurnya menjadi Belanja → Validasi → Pajak → Pencairan → Pengesahan.
--   Validator Dokumen mencocokkan dokumen asli setiap kegiatan (Kwitansi, SPK, honorarium, gaji, remunerasi, invoice & perjadin):
--     1. dokumen aslinya sudah disetor ke keuangan (tandai_dokumen_setor: tanggal & yang menyerahkan), lalu
--     2. isinya sesuai dengan data di aplikasi (validasi_dokumen). Baru sesudah itu masuk menu Pajak; Perjadin langsung ke Pencairan.
--   Yang tidak sesuai dikembalikan lewat pengajuan perubahan, seperti tahap lain. "Validasi Dokumen" menjadi satu tahap yang dibuka
--   berurutan: Pengesahan → Pencairan → Pajak → Validasi Dokumen → Validasi (PPK & Pejabat Pengadaan) → Belanja.
--
-- Peran baru Validator Dokumen memakai izin dokumen.validasi; Administrator juga memilikinya.
-- Data yang tersimpan tidak berubah: kegiatan yang pajaknya sudah divalidasi tetap di tempatnya, yang masih menunggu pajak masuk ke
-- menu Validasi lebih dulu. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261231150000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- ---------- 1. Peran & izin ----------
alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;
alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu', 'Perencanaan', 'Operator Pengadaan',
  'Validator Dokumen', 'Operator Pencairan', 'Operator Pengesahan', 'Operator Pajak', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu', 'Perencanaan', 'Operator Pengadaan',
  'Validator Dokumen', 'Operator Pencairan', 'Operator Pengesahan', 'Operator Pajak', 'Manajemen'
]));
insert into public.izin_peran (peran, izin) values
  ('Administrator', 'dokumen.validasi'),
  ('Validator Dokumen', 'dokumen.validasi'),
  ('Validator Dokumen', 'belanja.lihatSemua'),
  ('Validator Dokumen', 'aktivitas.semua')
on conflict do nothing;

-- ---------- 2. Kolom baru ----------
-- {tanggal, penyetor, oleh, pada}: dokumen aslinya sudah disetor ke keuangan
alter table public.pengajuan add column if not exists dokumen_setor jsonb;
-- {oleh, pada}: dokumen aslinya sesuai; sejak itu isi kegiatannya terkunci
alter table public.pengajuan add column if not exists dokumen_validasi jsonb;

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
    k.perubahan,
    k.pajak_nomor,
    rj.tanggal AS pajak_tanggal,
    k.dokumen_setor,
    k.dokumen_validasi
   FROM pengajuan k
     LEFT JOIN penyedia pv ON pv.id = k.penyedia_id
     LEFT JOIN rekap_pencairan rp ON rp.nomor = k.pencairan_nomor
     LEFT JOIN rekap_pengesahan rs ON rs.nomor = k.pengesahan_nomor
     LEFT JOIN rekap_pajak rj ON rj.nomor = k.pajak_nomor
  WHERE k.deleted_at IS NULL;

-- ---------- 3. Riwayat Aktivitas ----------
alter table public.aktivitas drop constraint if exists aktivitas_modul_check;
alter table public.aktivitas add constraint aktivitas_modul_check
  check (modul in ('Belanja', 'Pengadaan', 'Validasi', 'Pencairan', 'Pengesahan', 'Pajak', 'Pengguna', 'Referensi', 'Sistem'));
alter policy "membaca aktivitas" on public.aktivitas using (
  (select app.aktif_saya()) and (
    (select app.punya_izin('aktivitas.semua'))
    or oleh = (select app.id_saya())
    or (modul in ('Belanja', 'Pengadaan', 'Validasi', 'Pencairan', 'Pengesahan', 'Pajak') and (select app.punya_izin('belanja.lihatSemua')))
    or (unit is not null and unit = (select app.unit_saya()))
  )
);

-- ---------- 4. Aturan bersama ----------
-- Boleh maju ke Pencairan: pajaknya sudah divalidasi; Perjadin (tidak kena pajak) cukup dokumen aslinya yang divalidasi
create or replace function app.lolos_pajak(k public.pengajuan) returns boolean
language sql immutable set search_path = '' as $$
  select case when k.jenis_dokumen = 'Perjadin' then k.dokumen_validasi is not null else k.pajak_validasi is not null end
$$;

-- Sebutan tahap untuk pesan & riwayat
create or replace function app.nama_tahap(p_tahap text) returns text
language sql immutable set search_path = '' as $$ select case p_tahap when 'Validasi' then 'Validasi PPK & PP' else p_tahap end $$;

CREATE OR REPLACE FUNCTION app.tahap_terakhir(k pengajuan)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when k.pengesahan_nomor is not null then 'Pengesahan'
    when k.pencairan_nomor is not null then 'Pencairan'
    when k.pajak_validasi is not null then 'Pajak'
    when k.dokumen_validasi is not null then 'Validasi Dokumen'
    when exists (select 1 from public.paket_pengadaan x where x.pengajuan_id = k.id and x.deleted_at is null) then 'Validasi'
    else 'Belanja'
  end
$function$;

CREATE OR REPLACE FUNCTION app.pemegang_tahap(v_saya pengguna, k pengajuan, p_tahap text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.izin_peran i where i.peran = v_saya.peran
      and i.izin = case p_tahap when 'Pengesahan' then 'pengesahan.sahkan' when 'Pencairan' then 'pencairan.rekap'
                                when 'Pajak' then 'pajak.kelola' when 'Validasi Dokumen' then 'dokumen.validasi' when 'Validasi' then 'pengadaan.validasi' end)
    and (p_tahap <> 'Validasi' or v_saya.peran = 'Administrator' or exists (
      select 1 from public.paket_pengadaan x where x.pengajuan_id = k.id and v_saya.id in (x.ppk_id, x.pp_id)))
$function$;

CREATE OR REPLACE FUNCTION app.cegah_maju(p_ids text[], p_proses text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  select string_agg(k.id, ', ' order by k.id) into v from public.pengajuan k where k.id = any (p_ids) and k.perubahan is not null;
  if v is not null then raise exception 'Belanja berikut sedang dalam pengajuan perubahan, jadi belum bisa %: %', p_proses, v; end if;
  select string_agg(k.id, ', ' order by k.id) into v from public.pengajuan k
  where k.id = any (p_ids) and k.pencairan_nomor is null and k.pajak_validasi is null and k.dokumen_validasi is null;
  if v is not null then raise exception 'Dokumen asli belanja berikut belum divalidasi Validator Dokumen: %', v; end if;
  select string_agg(k.id, ', ' order by k.id) into v from public.pengajuan k
  where k.id = any (p_ids) and k.pencairan_nomor is null and not app.lolos_pajak(k);
  if v is not null then raise exception 'Pajak belanja berikut belum divalidasi Operator Pajak: %', v; end if;
end;
$function$;

-- Isi belanja terkunci setelah dokumen aslinya divalidasi, pajaknya divalidasi, atau sudah dicairkan
CREATE OR REPLACE FUNCTION app.kunci_belanja()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if (old.dokumen_validasi is not null or old.pajak_validasi is not null or old.pencairan_nomor is not null)
     and (new.uraian, new.jenis_dokumen, new.no_dokumen, new.dana, new.mak, new.nilai, new.tanggal, new.deleted_at)
         is distinct from (old.uraian, old.jenis_dokumen, old.no_dokumen, old.dana, old.mak, old.nilai, old.tanggal, old.deleted_at) then
    raise exception '% sudah % sehingga terkunci. Ajukan perubahan bila isinya harus diubah.', old.id,
      case when old.pencairan_nomor is not null then 'dicairkan' when old.pajak_validasi is not null then 'divalidasi pajaknya' else 'divalidasi dokumen aslinya' end;
  end if;
  return new;
end;
$function$;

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

CREATE OR REPLACE FUNCTION app.wajib_pemilik(p_id text, v_saya pengguna, p_aksi text)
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
  if k.dokumen_validasi is not null then
    raise exception 'Dokumen asli % sudah divalidasi sehingga isinya terkunci. Ajukan perubahan bila isinya harus diubah.', p_id;
  end if;
  return k;
end;
$function$;

CREATE OR REPLACE FUNCTION app.cegah_hitung_pajak(g pengajuan, p_id text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if g.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if g.jenis_dokumen = 'Perjadin' then raise exception 'Perjadin tidak dipotong pajak'; end if;
  if g.pajak_validasi is not null then
    raise exception 'Pajak % sudah divalidasi. Ajukan perubahan bila pajaknya harus dihitung ulang.', g.id;
  end if;
  if g.pencairan_nomor is not null then raise exception '% sudah dicairkan pada %. Ajukan perubahan bila pajaknya harus dihitung ulang.', g.id, g.pencairan_nomor; end if;
  if g.perubahan is not null then raise exception '% sedang dalam pengajuan perubahan. Tunggu sampai perubahannya selesai.', g.id; end if;
  if g.dokumen_validasi is null then raise exception 'Dokumen asli % belum divalidasi Validator Dokumen, jadi pajaknya belum bisa dihitung', g.id; end if;
end;
$function$;

-- ---------- 5. Validasi dokumen asli ----------
-- Alasan dokumen satu kegiatan tidak bisa diperiksa sekarang
create or replace function app.cegah_periksa_dokumen(k public.pengajuan, p_id text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if k.dokumen_validasi is not null then raise exception 'Dokumen asli % sudah divalidasi. Muat ulang halaman.', k.id; end if;
  if k.pajak_validasi is not null or k.pencairan_nomor is not null then raise exception '% sudah melewati tahap Validasi. Muat ulang halaman.', k.id; end if;
  if k.perubahan is not null then raise exception '% sedang dalam pengajuan perubahan. Tunggu sampai perubahannya selesai.', k.id; end if;
end;
$$;

-- Isi kolom dokumen_setor untuk satu kegiatan
create or replace function app.isi_setor(v_saya public.pengguna, k public.pengajuan, p_tanggal date, p_penyetor text) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_tanggal is null then raise exception 'Tanggal dokumen asli disetor wajib diisi (%)', k.id; end if;
  if p_tanggal < k.tanggal then raise exception 'Tanggal disetor % tidak boleh sebelum tanggal dokumennya (%)', k.id, app.tgl(k.tanggal); end if;
  if p_tanggal > k.tanggal + 366 then raise exception 'Tanggal disetor % terlalu jauh dari tanggal dokumennya (%). Periksa tahunnya.', k.id, app.tgl(k.tanggal); end if;
  if length(btrim(coalesce(p_penyetor, ''))) > 120 then raise exception 'Nama yang menyerahkan maksimal 120 karakter'; end if;
  return jsonb_strip_nulls(jsonb_build_object('tanggal', to_char(p_tanggal, 'YYYY-MM-DD'), 'penyetor', nullif(btrim(coalesce(p_penyetor, '')), ''),
    'oleh', v_saya.id, 'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS')));
end;
$$;

create or replace function app.teks_setor(p_setor jsonb) returns text
language sql stable set search_path = '' as $$
  select case when p_setor is null then 'belum disetor'
    else 'disetor ' || app.tgl((p_setor->>'tanggal')::date) || coalesce(' oleh ' || (p_setor->>'penyetor'), '') end
$$;

-- Menandai dokumen asli sudah disetor ke keuangan, atau memperbaiki tandanya; p_tanggal kosong = tandanya dibatalkan
create or replace function public.tandai_dokumen_setor(p_ids text[], p_tanggal date, p_penyetor text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  v_ids text[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null order by x);
  v_id text;
  k public.pengajuan;
  v_setor jsonb;
  v_hasil jsonb := '[]'::jsonb;
  v_akt jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('dokumen.validasi', 'memeriksa dokumen asli');
  if cardinality(v_ids) = 0 then raise exception 'Centang minimal satu kegiatan yang dokumennya diperiksa'; end if;
  if cardinality(v_ids) > 200 then raise exception 'Paling banyak 200 kegiatan sekali simpan'; end if;
  foreach v_id in array v_ids loop
    select * into k from public.pengajuan x where x.id = v_id and x.deleted_at is null for update;
    perform app.cegah_periksa_dokumen(k, v_id);
    v_setor := case when p_tanggal is not null then app.isi_setor(v_saya, k, p_tanggal, p_penyetor) end;
    if (v_setor->>'tanggal', v_setor->>'penyetor') is distinct from (k.dokumen_setor->>'tanggal', k.dokumen_setor->>'penyetor') then
      update public.pengajuan set dokumen_setor = v_setor where id = k.id;
      v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Validasi',
        case when v_setor is null then 'membatalkan tanda dokumen asli disetor' when k.dokumen_setor is null then 'menandai dokumen asli sudah disetor' else 'mengubah tanda dokumen asli disetor' end,
        k.id, left(k.uraian, 200), jsonb_build_array(app.ubah('Dokumen asli', app.teks_setor(k.dokumen_setor), app.teks_setor(v_setor))), null, k.unit);
    end if;
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$$;

-- Memvalidasi dokumen asli beberapa kegiatan: [{id, nilai, noDokumen}] seperti yang terlihat saat dicocokkan.
-- p_tanggal & p_penyetor dipakai untuk yang belum ditandai disetor. Satu gagal = semuanya batal.
create or replace function public.validasi_dokumen(p_data jsonb, p_tanggal date default null, p_penyetor text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  d jsonb;
  k public.pengajuan;
  v_setor jsonb;
  v_hasil jsonb := '[]'::jsonb;
  v_akt jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('dokumen.validasi', 'memvalidasi dokumen asli');
  if jsonb_typeof(p_data) is distinct from 'array' or jsonb_array_length(p_data) = 0 then raise exception 'Centang minimal satu kegiatan yang dokumennya akan divalidasi'; end if;
  if jsonb_array_length(p_data) > 200 then raise exception 'Paling banyak 200 kegiatan sekali validasi'; end if;
  for d in select e.value from jsonb_array_elements(p_data) e order by e.value->>'id' loop
    select * into k from public.pengajuan x where x.id = d->>'id' and x.deleted_at is null for update;
    perform app.cegah_periksa_dokumen(k, d->>'id');
    if (d->>'nilai')::bigint is distinct from k.nilai or d->>'noDokumen' is distinct from k.no_dokumen then
      raise exception 'Nomor atau nilai % baru saja berubah menjadi % · %. Muat ulang halaman lalu cocokkan lagi dokumennya.', k.id, k.no_dokumen, app.rupiah(k.nilai);
    end if;
    if k.dokumen_setor is null and p_tanggal is null then raise exception 'Dokumen asli % belum disetor ke keuangan', k.id; end if;
    v_setor := coalesce(k.dokumen_setor, app.isi_setor(v_saya, k, p_tanggal, p_penyetor));
    update public.pengajuan set dokumen_setor = v_setor,
      dokumen_validasi = jsonb_build_object('oleh', v_saya.id, 'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'))
    where id = k.id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Validasi', 'memvalidasi dokumen asli', k.id, left(k.uraian, 200), null,
      'Sesuai · ' || app.teks_setor(v_setor) || ' · masuk ' || case when k.jenis_dokumen <> 'Perjadin' then 'menu Pajak'
        when k.dana = 'RM' then 'Daftar Pengesahan (dicairkan otomatis)' else 'Daftar Pencairan' end, k.unit);
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$$;

-- ---------- 6. Pengajuan perubahan melewati tahap Validasi Dokumen ----------
CREATE OR REPLACE FUNCTION public.ajukan_perubahan(p_id text, p_alasan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_tahap text;
  v_akt jsonb;
begin
  v_saya := app.wajib_profil();
  if not exists (select 1 from public.izin_peran i where i.peran = v_saya.peran and i.izin in
       ('belanja.buat', 'belanja.langsung', 'pengadaan.ppk', 'pengadaan.pp', 'dokumen.validasi', 'pajak.kelola', 'pencairan.rekap', 'pengesahan.sahkan')) then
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
    'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'), 'dari', v_tahap, 'langkah', '[]'::jsonb),
    -- langsung kembali ke pencatatnya: dokumen aslinya ikut dikembalikan dan harus disetor lagi
    dokumen_setor = case when v_tahap <> 'Belanja' then k.dokumen_setor end
  where id = p_id;
  v_akt := app.catat(v_saya.id, 'Status', 'Belanja', 'mengajukan perubahan', p_id, left(k.uraian, 200), null,
    v_alasan || ' · ' || case when v_tahap = 'Belanja' then 'menunggu diperbaiki pencatatnya' else 'menunggu dibuka di tahap ' || app.nama_tahap(v_tahap) end, k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

CREATE OR REPLACE FUNCTION public.buka_perubahan(p_id text, p_tahap text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    raise exception 'Tahap % dibuka oleh %', app.nama_tahap(v_tahap), case v_tahap when 'Validasi' then 'PPK atau Pejabat Pengadaan paket ini' when 'Pajak' then 'Operator Pajak' when 'Validasi Dokumen' then 'Validator Dokumen' else 'Operator ' || v_tahap || ' atau bendahara' end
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
  elsif v_tahap = 'Validasi Dokumen' then -- dokumen aslinya dikembalikan untuk diperbaiki, lalu disetor lagi
    update public.pengajuan set dokumen_validasi = null, dokumen_setor = null where id = p_id;
  else -- Pajak: potongan hasil aturan dihitung ulang nanti; yang ditulis Operator Pajak tetap
    update public.pengajuan set pajak_validasi = null, pajak_nomor = null where id = p_id;
    if k.pajak_nomor is not null then v_rekap := v_rekap || app.hitung_ulang_rekap_pajak(k.pajak_nomor); end if;
    delete from public.pajak_belanja b where b.pengajuan_id = p_id and b.dari_aturan;
  end if;
  select app.tahap_terakhir(x) into v_sisa from public.pengajuan x where x.id = p_id;
  if v_sisa = 'Belanja' then v_ubah := v_ubah || '{"status":"Diperbaiki"}'::jsonb; end if;
  update public.pengajuan set perubahan = v_ubah where id = p_id;
  v_akt := v_akt || app.catat(v_saya.id, 'Status', case v_tahap when 'Validasi Dokumen' then 'Validasi' else v_tahap end, 'membuka tahap ' || lower(v_tahap) || ' untuk perubahan', p_id, left(k.uraian, 200),
    case v_tahap when 'Pengesahan' then jsonb_build_array(app.ubah('Rekap pengesahan', k.pengesahan_nomor, 'dikeluarkan'))
                 when 'Pencairan' then jsonb_build_array(app.ubah('Rekap pencairan', k.pencairan_nomor, 'dikeluarkan'))
                 when 'Pajak' then case when k.pajak_nomor is not null then jsonb_build_array(app.ubah('Rekap pajak', k.pajak_nomor, 'dikeluarkan')) end end,
    v_alasan || ' · ' || case when v_sisa = 'Belanja' then 'menunggu diperbaiki pencatatnya' else 'menunggu dibuka di tahap ' || app.nama_tahap(v_sisa) end, k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'rekap', v_rekap, 'aktivitas', v_akt);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tutup_perubahan(p_id text, p_alasan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if v_kata is null then raise exception 'Perubahan % hanya dapat dihentikan pengajunya atau pemegang tugas tahap %', p_id, app.nama_tahap(v_tahap) using errcode = '42501'; end if;
  update public.pengajuan set perubahan = null where id = p_id;
  v_akt := app.catat(v_saya.id, 'Status', case v_tahap when 'Validasi' then 'Belanja' when 'Validasi Dokumen' then 'Validasi' else v_tahap end, v_kata, p_id, left(k.uraian, 200), null, v_alasan, k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

-- Setelah divalidasi PPK & Pejabat Pengadaan, kegiatannya masuk menu Validasi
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
      case when v_blj is not null then 'Validasi lengkap · masuk menu Validasi sebagai ' || v_blj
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

-- ---------- 7. Hak panggil ----------
revoke all on function app.nama_tahap(text), app.cegah_periksa_dokumen(public.pengajuan, text), app.isi_setor(public.pengguna, public.pengajuan, date, text),
  app.teks_setor(jsonb) from public, anon, authenticated;
revoke all on function public.tandai_dokumen_setor(text[], date, text), public.validasi_dokumen(jsonb, date, text) from public, anon;
grant execute on function public.tandai_dokumen_setor(text[], date, text), public.validasi_dokumen(jsonb, date, text) to authenticated;

commit;

-- Hasilnya: semuanya harus true
select exists (select 1 from public.izin_peran where peran = 'Validator Dokumen' and izin = 'dokumen.validasi') as peran_validator,
       has_function_privilege('authenticated', 'public.validasi_dokumen(jsonb, date, text)', 'execute') as bisa_memvalidasi,
       position('Validasi Dokumen' in pg_get_functiondef('public.buka_perubahan(text, text)'::regprocedure)) > 0 as perubahan_terpasang;
