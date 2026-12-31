-- =====================================================================
-- v126 — Rekap Pajak: membayar pajak beberapa kegiatan dalam satu rekap
-- ---------------------------------------------------------------------
--   * Operator Pajak mencentang kegiatan yang pajaknya sudah divalidasi, lalu membentuk satu rekap (PJK-2026-0001) per sumber dana
--   * PPN dan PPh tiap kegiatan dihitung database dengan rumus yang sama dengan layar; bila totalnya berbeda, rekapnya ditolak
--   * tanggal bayar, kode billing / NTPN, dan catatan rekap bisa dilengkapi kemudian (buktinya terbit setelah dibayar)
--   * membuka tahap Pajak lewat pengajuan perubahan mengeluarkan kegiatannya dari rekap; tidak ada jalan mundur lain
-- Aman dijalankan ulang. Tidak mengubah data yang sudah ada. Jalankan sebelum menerbitkan v126.
-- =====================================================================
begin;

-- ---------- 1. Tabel & kolom ----------
create table if not exists public.rekap_pajak (
  nomor        text primary key check (nomor ~ '^PJK-[0-9]{4}-[0-9]{4,}$'),
  tanggal      date not null,
  dana         text not null references public.sumber_dana (kode) check (dana in ('RM', 'BLU')),
  -- kode billing atau NTPN; boleh beberapa karena tiap jenis pajak bisa berbeda
  referensi    text check (length(referensi) <= 200),
  catatan      text check (length(catatan) <= 500),
  jumlah       integer not null check (jumlah > 0),
  ppn          bigint not null check (ppn >= 0),
  pph          bigint not null check (pph >= 0),
  dibuat_oleh  uuid not null references public.pengguna (id),
  created_at   timestamptz not null default now(),
  check (ppn + pph > 0)
);
comment on table public.rekap_pajak is 'Rekap pajak belanja yang dibayar sekaligus ke negara (satu sumber dana per rekap).';
create index if not exists rekap_pajak_dana_idx on public.rekap_pajak (dana);
create index if not exists rekap_pajak_oleh_idx on public.rekap_pajak (dibuat_oleh);

alter table public.pengajuan add column if not exists pajak_nomor text references public.rekap_pajak (nomor);
create index if not exists pengajuan_pajak_nomor_idx on public.pengajuan (pajak_nomor);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'bayar_pajak_setelah_validasi') then
    alter table public.pengajuan add constraint bayar_pajak_setelah_validasi check (pajak_nomor is null or pajak_validasi is not null);
  end if;
end $$;

alter table app.nomor_urut drop constraint if exists nomor_urut_jenis_check;
alter table app.nomor_urut add constraint nomor_urut_jenis_check check (jenis in ('pengajuan', 'pencairan', 'pengesahan', 'paket', 'pajak'));

alter table public.rekap_pajak enable row level security;
revoke all on public.rekap_pajak from anon, authenticated;
grant select on public.rekap_pajak to authenticated;
grant all on public.rekap_pajak to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rekap_pajak') then
    create policy "pengguna aktif membaca rekap pajak" on public.rekap_pajak for select to authenticated using ((select app.aktif_saya()));
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rekap_pajak') then
    alter publication supabase_realtime add table public.rekap_pajak;
  end if;
end $$;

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
    rj.tanggal AS pajak_tanggal
   FROM pengajuan k
     LEFT JOIN penyedia pv ON pv.id = k.penyedia_id
     LEFT JOIN rekap_pencairan rp ON rp.nomor = k.pencairan_nomor
     LEFT JOIN rekap_pengesahan rs ON rs.nomor = k.pengesahan_nomor
     LEFT JOIN rekap_pajak rj ON rj.nomor = k.pajak_nomor
  WHERE k.deleted_at IS NULL;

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
    'pajak', k.pajak_validasi, 'perubahan', k.perubahan,
    'bayarPajak', case when rj.nomor is null then null else jsonb_build_object('nomor', rj.nomor, 'tanggal', to_char(rj.tanggal, 'YYYY-MM-DD')) end
  ))
  from public.pengajuan k
  left join public.penyedia pv on pv.id = k.penyedia_id
  left join public.rekap_pencairan rp on rp.nomor = k.pencairan_nomor
  left join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
  left join public.rekap_pajak rj on rj.nomor = k.pajak_nomor
  where k.id = p_id
$function$;

-- ---------- 2. Jumlah pajak satu kegiatan (sama dengan hitungPajak di lib/pajak.ts) ----------
create or replace function app.potongan_pajak(p_id text, out ppn bigint, out pph bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_nilai bigint;
  b public.pajak_belanja;
  v_dalam numeric;
  v_dpp numeric;
begin
  select k.nilai into v_nilai from public.pengajuan k where k.id = p_id;
  select * into b from public.pajak_belanja x where x.pengajuan_id = p_id;
  if b.pengajuan_id is null then ppn := 0; pph := 0; return; end if;
  -- PPN yang termuat di nilainya: persen yang dipotong, atau 11% bila tidak dipotong tetapi dokumennya memakai PPN
  v_dalam := b.ppn_persen;
  if v_dalam = 0 and exists (
    select 1 from public.paket_pengadaan p where p.pengajuan_id = p_id
      and case when p.alur = 'Kontrak' then p.ppn else coalesce(case when p.nota_tanggal is not null then p.ppn_beli end, p.ppn) end
  ) then v_dalam := 11; end if;
  v_dpp := round(v_nilai * 100 / (100 + v_dalam));
  ppn := case when b.ppn_persen = 0 then 0 else v_nilai - v_dpp end;
  pph := coalesce(b.pph_nilai, floor(v_dpp * b.pph_persen / 100));
end;
$$;

create or replace function app.json_rekap_pajak(p_nomor text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'nomor', r.nomor, 'tanggal', to_char(r.tanggal, 'YYYY-MM-DD'), 'dana', r.dana, 'referensi', r.referensi, 'catatan', r.catatan,
    'jumlah', r.jumlah, 'ppn', r.ppn, 'pph', r.pph,
    'dibuatOleh', r.dibuat_oleh, 'dibuatPada', to_char(r.created_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS')))
  from public.rekap_pajak r where r.nomor = p_nomor
$$;

-- Kode billing / NTPN yang sama tidak boleh dipakai dua rekap
create or replace function app.cegah_billing_ganda() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kunci text := app.kunci_nomor(new.referensi);
  v_lain text;
begin
  if new.referensi is null or new.referensi !~ '[0-9]' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
  select r.nomor into v_lain from public.rekap_pajak r
  where r.nomor <> new.nomor and app.kunci_nomor(r.referensi) = v_kunci and extract(year from r.tanggal) = extract(year from new.tanggal) limit 1;
  if found then raise exception 'No. billing / NTPN % sudah dipakai rekap %. Tulis nomor lain, atau kosongkan.', btrim(new.referensi), v_lain; end if;
  return new;
end;
$$;
create or replace trigger cegah_billing_ganda before insert or update of referensi, tanggal on public.rekap_pajak
for each row execute function app.cegah_billing_ganda();

-- Isian tanggal, nomor & catatan rekap pajak; dipakai saat membuat dan melengkapi
create or replace function app.periksa_isian_rekap_pajak(p_nomor text, p_ids text[], p_tanggal date, p_referensi text, p_catatan text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_awal date;
begin
  if p_tanggal is null then raise exception 'Tanggal bayar wajib diisi'; end if;
  if length(coalesce(btrim(p_referensi), '')) > 200 then raise exception 'No. billing / NTPN maksimal 200 karakter'; end if;
  if length(coalesce(p_catatan, '')) > 500 then raise exception 'Catatan maksimal 500 karakter'; end if;
  select max(k.tanggal) into v_awal from public.pengajuan k where k.id = any (p_ids) or k.pajak_nomor = p_nomor;
  if p_tanggal < v_awal then raise exception 'Tanggal bayar tidak boleh sebelum tanggal dokumen kegiatannya (%)', app.tgl(v_awal); end if;
end;
$$;

-- ---------- 3. Membayar pajak beberapa kegiatan dalam satu rekap ----------
-- p_total = jumlah pajak yang dilihat Operator Pajak; bila berbeda dengan hitungan database, tidak ada yang disimpan
create or replace function public.buat_rekap_pajak(p_ids text[], p_total bigint, p_tanggal date, p_referensi text default null, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  v_ids text[];
  v_dana text[];
  v_salah text;
  v_ppn bigint;
  v_pph bigint;
  v_tahun smallint;
  v_nomor text;
  v_ref text := nullif(btrim(coalesce(p_referensi, '')), '');
  k public.pengajuan;
  x record;
  v_akt jsonb := '[]'::jsonb;
  v_hasil jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'membayar pajak belanja');
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'Centang minimal satu kegiatan yang pajaknya akan dibayar'; end if;
  if cardinality(p_ids) > 200 then raise exception 'Paling banyak 200 kegiatan dalam satu rekap'; end if;
  select array_agg(distinct t) into v_ids from unnest(p_ids) t;
  perform 1 from public.pengajuan g where g.id = any (v_ids) and g.deleted_at is null order by g.id for update;
  if (select count(*) from public.pengajuan g where g.id = any (v_ids) and g.deleted_at is null) <> cardinality(v_ids) then
    raise exception 'Sebagian kegiatan tidak ditemukan atau sudah dihapus. Muat ulang halaman lalu coba lagi.';
  end if;
  select string_agg(g.id || ' (' || g.pajak_nomor || ')', ', ' order by g.id) into v_salah from public.pengajuan g where g.id = any (v_ids) and g.pajak_nomor is not null;
  if v_salah is not null then raise exception 'Pajak kegiatan berikut sudah dibayar: %', v_salah; end if;
  select string_agg(g.id, ', ' order by g.id) into v_salah from public.pengajuan g where g.id = any (v_ids) and g.pajak_validasi is null;
  if v_salah is not null then raise exception 'Pajak kegiatan berikut belum divalidasi: %', v_salah; end if;
  select string_agg(g.id, ', ' order by g.id) into v_salah from public.pengajuan g where g.id = any (v_ids) and g.perubahan is not null;
  if v_salah is not null then raise exception 'Kegiatan berikut sedang dalam pengajuan perubahan, jadi pajaknya belum bisa dibayar: %', v_salah; end if;
  select string_agg(g.id, ', ' order by g.id) into v_salah from public.pengajuan g, app.potongan_pajak(g.id) p where g.id = any (v_ids) and p.ppn + p.pph = 0;
  if v_salah is not null then raise exception 'Kegiatan berikut tidak dipotong pajak: %', v_salah; end if;
  select array_agg(distinct g.dana), sum(p.ppn), sum(p.pph) into v_dana, v_ppn, v_pph from public.pengajuan g, app.potongan_pajak(g.id) p where g.id = any (v_ids);
  if cardinality(v_dana) > 1 then raise exception 'Satu rekap pajak hanya untuk satu sumber dana. Pilih kegiatan RM saja atau BLU saja.'; end if;
  if v_ppn + v_pph is distinct from p_total then
    raise exception 'Jumlah pajaknya baru saja berubah menjadi %. Muat ulang halaman lalu periksa lagi.', app.rupiah(v_ppn + v_pph);
  end if;
  perform app.periksa_isian_rekap_pajak(null, v_ids, p_tanggal, v_ref, p_catatan);

  v_tahun := extract(year from p_tanggal)::smallint;
  v_nomor := 'PJK-' || v_tahun || '-' || lpad(app.nomor_berikut('pajak', v_tahun)::text, 4, '0');
  insert into public.rekap_pajak (nomor, tanggal, dana, referensi, catatan, jumlah, ppn, pph, dibuat_oleh)
  values (v_nomor, p_tanggal, v_dana[1], v_ref, nullif(btrim(coalesce(p_catatan, '')), ''), cardinality(v_ids), v_ppn, v_pph, v_saya.id);
  update public.pengajuan set pajak_nomor = v_nomor where id = any (v_ids);

  v_akt := v_akt || app.catat(v_saya.id, 'Buat', 'Pajak', 'membuat rekap pajak', v_nomor, 'Rekap pajak ' || v_dana[1] || ' · ' || cardinality(v_ids) || ' kegiatan', null,
    app.tgl(p_tanggal) || ' · ' || app.rupiah(v_ppn + v_pph) || ' (PPN ' || app.rupiah(v_ppn) || ', PPh ' || app.rupiah(v_pph) || ')' || coalesce(' · No. ' || v_ref, ''), null);
  for k in select * from public.pengajuan g where g.id = any (v_ids) order by g.id loop
    select * into x from app.potongan_pajak(k.id);
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pajak', 'membayar pajak pada ' || v_nomor, k.id, left(k.uraian, 200), null, app.rupiah(x.ppn + x.pph), k.unit);
    v_hasil := v_hasil || app.json_pengajuan(k.id);
  end loop;
  return jsonb_build_object('rekap', app.json_rekap_pajak(v_nomor), 'pengajuan', v_hasil, 'aktivitas', v_akt);
end;
$$;

-- Melengkapi tanggal bayar, kode billing / NTPN, dan catatan; isi rekapnya tidak bisa diubah di sini
create or replace function public.ubah_rekap_pajak(p_nomor text, p_tanggal date, p_referensi text default null, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  r public.rekap_pajak;
  v_ref text := nullif(btrim(coalesce(p_referensi, '')), '');
  v_cat text := nullif(btrim(coalesce(p_catatan, '')), '');
  v_ubah jsonb := '[]'::jsonb;
  v_akt jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'mengubah rekap pajak');
  select * into r from public.rekap_pajak x where x.nomor = p_nomor for update;
  if r.nomor is null then raise exception 'Rekap pajak % tidak ditemukan. Muat ulang halaman.', coalesce(p_nomor, '-'); end if;
  perform app.periksa_isian_rekap_pajak(p_nomor, null, p_tanggal, v_ref, p_catatan);
  if extract(year from p_tanggal) <> extract(year from r.tanggal) then raise exception 'Tanggal bayar harus di tahun yang sama dengan nomor rekapnya (%)', p_nomor; end if;
  if r.tanggal <> p_tanggal then v_ubah := v_ubah || app.ubah('Tanggal bayar', app.tgl(r.tanggal), app.tgl(p_tanggal)); end if;
  if r.referensi is distinct from v_ref then v_ubah := v_ubah || app.ubah('No. billing / NTPN', coalesce(r.referensi, '-'), coalesce(v_ref, '-')); end if;
  if r.catatan is distinct from v_cat then v_ubah := v_ubah || app.ubah('Catatan', coalesce(r.catatan, '-'), coalesce(v_cat, '-')); end if;
  if jsonb_array_length(v_ubah) > 0 then
    update public.rekap_pajak set tanggal = p_tanggal, referensi = v_ref, catatan = v_cat where nomor = p_nomor;
    v_akt := v_akt || app.catat(v_saya.id, 'Ubah', 'Pajak', 'melengkapi rekap pajak', p_nomor, 'Rekap pajak ' || r.dana || ' · ' || r.jumlah || ' kegiatan', v_ubah, null, null);
  end if;
  return jsonb_build_object('rekap', app.json_rekap_pajak(p_nomor), 'aktivitas', v_akt);
end;
$$;

-- ---------- 4. Pengajuan perubahan: tahap Pajak yang dibuka mengeluarkan kegiatannya dari rekap ----------
-- Dipanggil setelah pajak_nomor kegiatannya dikosongkan; rekap yang menjadi kosong dihapus (nomornya tidak dipakai lagi)
create or replace function app.hitung_ulang_rekap_pajak(p_nomor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  v_ppn bigint;
  v_pph bigint;
begin
  perform 1 from public.rekap_pajak where nomor = p_nomor for update;
  select count(*), sum(p.ppn), sum(p.pph) into n, v_ppn, v_pph from public.pengajuan k, app.potongan_pajak(k.id) p where k.pajak_nomor = p_nomor;
  if n = 0 then delete from public.rekap_pajak where nomor = p_nomor; else update public.rekap_pajak set jumlah = n, ppn = v_ppn, pph = v_pph where nomor = p_nomor; end if;
  return jsonb_build_object('jenis', 'pajak', 'nomor', p_nomor, 'rekap', case when n > 0 then app.json_rekap_pajak(p_nomor) end);
end;
$$;

-- Dua tempat di buka_perubahan yang diganti; bila salah satunya tidak ditemukan tepat satu kali, seluruh skrip dibatalkan
do $pasang$
declare
  d text := pg_get_functiondef('public.buka_perubahan(text, text)'::regprocedure);
  a1 constant text := 'update public.pengajuan set pajak_validasi = null where id = p_id;';
  b1 constant text := 'update public.pengajuan set pajak_validasi = null, pajak_nomor = null where id = p_id;' || chr(10) ||
    '    if k.pajak_nomor is not null then v_rekap := v_rekap || app.hitung_ulang_rekap_pajak(k.pajak_nomor); end if;';
  a2 constant text := 'when ''Pencairan'' then jsonb_build_array(app.ubah(''Rekap pencairan'', k.pencairan_nomor, ''dikeluarkan'')) end,';
  b2 constant text := 'when ''Pencairan'' then jsonb_build_array(app.ubah(''Rekap pencairan'', k.pencairan_nomor, ''dikeluarkan''))' || chr(10) ||
    '                 when ''Pajak'' then case when k.pajak_nomor is not null then jsonb_build_array(app.ubah(''Rekap pajak'', k.pajak_nomor, ''dikeluarkan'')) end end,';
begin
  if position('app.hitung_ulang_rekap_pajak' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 or (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 then
    raise exception 'buka_perubahan: baris yang akan diganti tidak ditemukan tepat satu kali. Tidak ada yang diubah.';
  end if;
  execute replace(replace(d, a1, b1), a2, b2);
end
$pasang$;

-- ---------- 5. Hak panggil ----------
revoke all on function app.potongan_pajak(text), app.json_rekap_pajak(text), app.cegah_billing_ganda(),
  app.periksa_isian_rekap_pajak(text, text[], date, text, text), app.hitung_ulang_rekap_pajak(text) from public, anon, authenticated;
revoke all on function public.buat_rekap_pajak(text[], bigint, date, text, text), public.ubah_rekap_pajak(text, date, text, text) from public, anon;
grant execute on function public.buat_rekap_pajak(text[], bigint, date, text, text), public.ubah_rekap_pajak(text, date, text, text) to authenticated;

commit;

-- Hasilnya: semuanya harus true
select to_regclass('public.rekap_pajak') is not null as tabel_rekap_pajak,
       has_function_privilege('authenticated', 'public.buat_rekap_pajak(text[], bigint, date, text, text)', 'execute') as bisa_membayar,
       position('app.hitung_ulang_rekap_pajak' in pg_get_functiondef('public.buka_perubahan(text, text)'::regprocedure)) > 0 as perubahan_terpasang;
