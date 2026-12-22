-- =====================================================================
-- BELANJAKU — Alur Kontrak (SPK) di modul Pengadaan + data KPA & DIPA
--
-- CATATAN: skema ini SUDAH diterapkan langsung di database produksi sebelum file ini dibuat; file ini
-- salinannya (diverifikasi md5 terhadap definisi fungsi di database, 22 Des 2026) agar repo sinkron.
-- Aman dijalankan ulang (if not exists / create or replace / penyisipan baris hanya bila belum ada).
--
-- Alur Kontrak (paket_pengadaan.alur = 'Kontrak', isian per tahap di kolom jsonb kontrak):
--   1 PPK : Nota Dinas & HPS (+ nama kegiatan, jenis pengadaan, pagu, jangka waktu, bidang penyedia)
--   2 PP  : Dokumen pengadaan & undangan (+ data penyedia)           kontrak.undangan
--   3 PP  : Penawaran penyedia (harga satuan penawaran ≤ HPS)        kontrak.penawaran, item[].hargaTawar
--   4 PP  : BA pembukaan, evaluasi, klarifikasi & negosiasi, BAHPL   kontrak.evaluasi,  item[].harga
--   5 PPK : SPK & surat pesanan (selesai = tgl SP + jangka − 1)      kontrak.spk
--   6 PPK : BA pemeriksaan, BAST, BA serah terima ke KPA             kontrak.terima
--   7 PPK : Dokumen pembayaran → dokumen belanja jenis Kontrak       kontrak.bayar, pengajuan_id, arsip
-- Tahap terakhir bisa dibatalkan (batal_tahap_paket → app.batal_tahap_kontrak); tahap 7 menghapus dokumen
-- belanjanya selama belum dicairkan. Fungsi alur Kwitansi menolak paket Kontrak dan sebaliknya.
-- Data KPA & DIPA per tahun anggaran (pengaturan_dokumen) wajib ada sebelum tahap 7.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Kolom alur & isian kontrak di paket_pengadaan
-- ---------------------------------------------------------------------
alter table public.paket_pengadaan
  add column if not exists alur text not null default 'Kwitansi',
  add column if not exists kontrak jsonb;
comment on column public.paket_pengadaan.kontrak is 'Isian alur Kontrak per tahap: nd, undangan, penawaran, evaluasi, spk, terima, bayar';

alter table public.paket_pengadaan drop constraint if exists paket_alur_check;
alter table public.paket_pengadaan add constraint paket_alur_check
  check (alur in ('Kwitansi', 'Kontrak') and (kontrak is null or jsonb_typeof(kontrak) = 'object'));

alter table public.paket_pengadaan drop constraint if exists paket_pengadaan_tahap_check;
alter table public.paket_pengadaan add constraint paket_pengadaan_tahap_check
  check (tahap >= 1 and tahap <= case when alur = 'Kontrak' then 7 else 4 end);

alter table public.paket_pengadaan drop constraint if exists paket_tahap_lengkap;
alter table public.paket_pengadaan add constraint paket_tahap_lengkap check (
  case when alur = 'Kontrak' then
    (kontrak ? 'nd')
    and (tahap < 2 or (kontrak ? 'undangan' and pp_id is not null and penyedia_id is not null))
    and (tahap < 3 or kontrak ? 'penawaran')
    and (tahap < 4 or kontrak ? 'evaluasi')
    and (tahap < 5 or kontrak ? 'spk')
    and (tahap < 6 or kontrak ? 'terima')
    and ((tahap = 7) = (pengajuan_id is not null))
    and (tahap < 7 or (kontrak ? 'bayar' and arsip is not null))
  else
    (tahap < 2 or (pp_id is not null and penyedia_id is not null and sp_nomor is not null and sp_tanggal is not null and sp_batas_hari is not null))
    and (tahap < 3 or (nota_tanggal is not null and ppn_beli is not null))
    and ((tahap = 4) = (pengajuan_id is not null))
    and (tahap < 4 or (kw_nomor is not null and kw_tanggal is not null and bap_nomor is not null and bap_tanggal is not null
                       and bast_nomor is not null and bast_tanggal is not null and arsip is not null))
  end
);

-- View baca: kolom alur & kontrak di akhir (bentuk baris = tipe Paket di lib/types.ts)
create or replace view public.v_paket with (security_invoker = true) as
select
  p.id, p.tahun, p.tahap, p.pekerjaan, p.unit, p.dana, p.mak, p.item, p.ppn,
  jsonb_build_object('nomor', p.nd_nomor, 'tanggal', p.nd_tanggal) as nd,
  p.ppk_id as "ppkId",
  p.pp_id as "ppId",
  p.penyedia_id as "penyediaId",
  case when p.sp_nomor is null then null
       else jsonb_build_object('nomor', p.sp_nomor, 'tanggal', p.sp_tanggal, 'batasHari', p.sp_batas_hari) end as sp,
  case when p.nota_tanggal is null then null
       else jsonb_build_object('tanggal', p.nota_tanggal, 'ppn', p.ppn_beli) end as nota,
  case when p.kw_nomor is null then null
       else jsonb_build_object('nomor', p.kw_nomor, 'tanggal', p.kw_tanggal) end as kwitansi,
  case when p.bap_nomor is null then null
       else jsonb_build_object('nomor', p.bap_nomor, 'tanggal', p.bap_tanggal, 'centang', p.bap_centang) end as bap,
  case when p.bast_nomor is null then null
       else jsonb_build_object('nomor', p.bast_nomor, 'tanggal', p.bast_tanggal) end as bast,
  p.pengajuan_id as "pengajuanId",
  p.arsip,
  p.dibuat_oleh as "dibuatOleh",
  to_char(p.created_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS') as "dibuatPada",
  to_char(p.updated_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS') as "diubahPada",
  p.alur,
  p.kontrak
from public.paket_pengadaan p
where p.deleted_at is null;

-- ---------------------------------------------------------------------
-- 2. Data KPA & DIPA per tahun anggaran
-- ---------------------------------------------------------------------
create table if not exists public.pengaturan_dokumen (
  tahun        smallint primary key check (tahun between 2000 and 2100),
  dipa_nomor   text not null default '' check (length(dipa_nomor) <= 120),
  dipa_tanggal date,
  kpa_nama     text not null default '' check (length(kpa_nama) <= 120),
  kpa_pangkat  text not null default '' check (length(kpa_pangkat) <= 80),
  kpa_nip      text not null default '' check (kpa_nip = '' or (kpa_nip ~ '^[0-9 ]+$' and length(replace(kpa_nip, ' ', '')) = 18)),
  pembuat_nama text not null default '' check (length(pembuat_nama) <= 120),
  diubah_oleh  uuid references public.pengguna (id),
  updated_at   timestamptz not null default now()
);
comment on table public.pengaturan_dokumen is 'DIPA, KPA, dan pembuat dokumen per tahun anggaran — dicetak di dokumen pengadaan alur Kontrak (SPK).';

drop trigger if exists set_updated_at on public.pengaturan_dokumen;
create trigger set_updated_at before update on public.pengaturan_dokumen for each row execute function app.set_updated_at();

alter table public.pengaturan_dokumen enable row level security;
drop policy if exists "pengguna aktif membaca pengaturan dokumen" on public.pengaturan_dokumen;
create policy "pengguna aktif membaca pengaturan dokumen" on public.pengaturan_dokumen
  for select to authenticated using ((select app.aktif_saya()));

revoke all on table public.pengaturan_dokumen from public, anon, authenticated;
grant select on table public.pengaturan_dokumen to authenticated;
grant all on table public.pengaturan_dokumen to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pengaturan_dokumen') then
    alter publication supabase_realtime add table public.pengaturan_dokumen;
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 3. Fungsi bantu
-- ---------------------------------------------------------------------
create or replace function app.json_pengaturan(p_tahun integer)
returns jsonb language sql stable security definer set search_path = ''
as $function$
  select jsonb_build_object('tahun', d.tahun, 'dipaNomor', d.dipa_nomor, 'dipaTanggal', to_char(d.dipa_tanggal, 'YYYY-MM-DD'),
    'kpaNama', d.kpa_nama, 'kpaPangkat', d.kpa_pangkat, 'kpaNip', d.kpa_nip, 'pembuatNama', d.pembuat_nama)
  from public.pengaturan_dokumen d where d.tahun = p_tahun
$function$;

-- Nilai isian untuk riwayat aktivitas: tanggal → "12 Okt 2026", boolean → Ya/Tidak
create or replace function app.tampil_isian(p jsonb)
returns text language sql stable set search_path = ''
as $function$
  select case
    when p is null or jsonb_typeof(p) = 'null' then null
    when jsonb_typeof(p) = 'boolean' then case when p::text = 'true' then 'Ya' else 'Tidak' end
    when jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^\d{4}-\d{2}-\d{2}$' then app.tgl((p #>> '{}')::date)
    when jsonb_typeof(p) in ('array', 'object') then 'diperbarui'
    else p #>> '{}' end
$function$;

create or replace function app.teks_isian(p_teks text, p_label text, p_min integer, p_maks integer)
returns text language plpgsql immutable set search_path = ''
as $function$
declare v text := btrim(coalesce(p_teks, ''));
begin
  if length(v) < p_min or length(v) > p_maks then
    if p_min = 0 then raise exception '% maksimal % karakter', p_label, p_maks; end if;
    raise exception '% wajib diisi (%–% karakter)', p_label, p_min, p_maks;
  end if;
  return v;
end;
$function$;

create or replace function app.bulat_isian(p_teks text, p_label text, p_min bigint, p_maks bigint)
returns bigint language plpgsql immutable set search_path = ''
as $function$
declare v numeric;
begin
  begin
    v := nullif(btrim(coalesce(p_teks, '')), '')::numeric;
  exception when others then
    v := null;
  end;
  if v is null or v <> trunc(v) or v < p_min or v > p_maks then
    raise exception '% harus bilangan bulat %–%', p_label, p_min, p_maks;
  end if;
  return v::bigint;
end;
$function$;

-- Tanggal wajib, di tahun anggaran paket, dan tidak sebelum tanggal tahap sebelumnya
create or replace function app.tanggal_urut(p_teks text, p_label text, p_tahun integer, p_min date, p_label_min text)
returns date language plpgsql stable set search_path = ''
as $function$
declare v date := app.tanggal_isian(p_teks, p_label);
begin
  if extract(year from v) <> p_tahun then raise exception '% harus pada tahun anggaran %', p_label, p_tahun; end if;
  if v < p_min then raise exception '% tidak boleh sebelum % (%)', p_label, p_label_min, app.tgl(p_min); end if;
  return v;
end;
$function$;

-- Daftar perubahan isian satu tahap (kunci yang diberi label) untuk riwayat aktivitas
create or replace function app.beda_tahap(p_lama jsonb, p_baru jsonb, p_label jsonb)
returns jsonb language sql stable set search_path = ''
as $function$
  select coalesce(jsonb_agg(app.ubah(p_label->>k.key, app.tampil_isian(p_lama->k.key), app.tampil_isian(p_baru->k.key)) order by k.key), '[]'::jsonb)
  from jsonb_object_keys(p_label) as k(key)
  where (p_lama->k.key) is distinct from (p_baru->k.key)
$function$;

-- Pasang harga satuan (penawaran / negosiasi) ke daftar barang, urut sesuai HPS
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
    begin
      h := (p_harga->>i)::numeric;
    exception when others then
      h := null;
    end;
    i := i + 1;
    if h is null or h < 1 or h <> trunc(h) or h > 10000000000 then
      raise exception '% barang/jasa ke-% harus bilangan bulat lebih dari 0', initcap(left(p_label, 1)) || substr(p_label, 2), i;
    end if;
    v := v || jsonb_build_array(x || jsonb_build_object(p_kolom, h::bigint));
  end loop;
  return v;
end;
$function$;

-- Data penyedia (pilih yang ada / tambah baru) pada undangan pengadaan; perubahan tercatat di Referensi
create or replace function app.simpan_penyedia_paket(v_saya public.pengguna, d jsonb, p_id text, inout o_akt jsonb, out o_id uuid, out o_nama text, out o_berubah boolean)
returns record language plpgsql security definer set search_path = ''
as $function$
declare
  pv public.penyedia;
  v_ubah jsonb := '[]'::jsonb;
  v_nama text := btrim(coalesce(d->>'nama', ''));
  v_pimpinan text := btrim(coalesce(d->>'pimpinan', ''));
  v_jabatan text := btrim(coalesce(d->>'jabatan', ''));
  v_alamat text := btrim(coalesce(d->>'alamat', ''));
  v_kota text := btrim(coalesce(d->>'kota', ''));
  v_npwp text := btrim(coalesce(d->>'npwp', ''));
  v_bank text := btrim(coalesce(d->>'bank', ''));
  v_rekening text := btrim(coalesce(d->>'rekening', ''));
begin
  o_berubah := false;
  if d is null or jsonb_typeof(d) <> 'object' then raise exception 'Pilih penyedia'; end if;
  if length(v_pimpinan) < 2 or length(v_pimpinan) > 120 then raise exception 'Nama pimpinan penyedia wajib diisi'; end if;
  if length(v_jabatan) < 2 or length(v_jabatan) > 80 then raise exception 'Jabatan pimpinan penyedia wajib diisi (mis. Direktur)'; end if;
  if length(v_alamat) < 5 or length(v_alamat) > 300 then raise exception 'Alamat penyedia wajib diisi'; end if;
  if length(v_kota) > 100 then raise exception 'Kota penyedia maksimal 100 karakter'; end if;
  if v_npwp !~ '^[0-9 .-]+$' or length(regexp_replace(v_npwp, '[^0-9]', '', 'g')) not between 15 and 16 or length(v_npwp) > 40 then
    raise exception 'NPWP penyedia harus 15 atau 16 digit (boleh memakai titik dan tanda hubung)';
  end if;
  if length(v_bank) < 2 or length(v_bank) > 80 then raise exception 'Nama bank penyedia wajib diisi'; end if;
  if v_rekening !~ '^[0-9][0-9 .-]{4,39}$' then raise exception 'Nomor rekening penyedia wajib diisi (angka, minimal 5 digit)'; end if;

  if nullif(btrim(coalesce(d->>'id', '')), '') is not null then
    begin
      o_id := (d->>'id')::uuid;
    exception when others then
      raise exception 'Penyedia tidak valid';
    end;
    select * into pv from public.penyedia where id = o_id and deleted_at is null for update;
    if pv.id is null then raise exception 'Penyedia tidak ditemukan'; end if;
    if not pv.aktif then raise exception 'Penyedia % tidak aktif. Aktifkan di Referensi atau pilih penyedia lain.', pv.nama; end if;
    if pv.pimpinan <> v_pimpinan then v_ubah := v_ubah || app.ubah('Pimpinan', nullif(pv.pimpinan, ''), v_pimpinan); end if;
    if pv.jabatan <> v_jabatan then v_ubah := v_ubah || app.ubah('Jabatan pimpinan', nullif(pv.jabatan, ''), v_jabatan); end if;
    if pv.alamat <> v_alamat then v_ubah := v_ubah || app.ubah('Alamat', nullif(pv.alamat, ''), v_alamat); end if;
    if pv.kota <> v_kota then v_ubah := v_ubah || app.ubah('Kota', nullif(pv.kota, ''), nullif(v_kota, '')); end if;
    if pv.npwp <> v_npwp then v_ubah := v_ubah || app.ubah('NPWP', nullif(pv.npwp, ''), v_npwp); end if;
    if pv.bank <> v_bank then v_ubah := v_ubah || app.ubah('Bank', nullif(pv.bank, ''), v_bank); end if;
    if pv.rekening <> v_rekening then v_ubah := v_ubah || app.ubah('No. rekening', nullif(pv.rekening, ''), v_rekening); end if;
    if jsonb_array_length(v_ubah) > 0 then
      update public.penyedia set pimpinan = v_pimpinan, jabatan = v_jabatan, alamat = v_alamat, kota = v_kota,
        npwp = v_npwp, bank = v_bank, rekening = v_rekening
      where id = pv.id;
      o_akt := o_akt || app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengubah penyedia', pv.id::text, pv.nama, v_ubah,
                                  'Diperbarui saat undangan pengadaan ' || p_id);
      o_berubah := true;
    end if;
  else
    if length(v_nama) < 2 or length(v_nama) > 150 then raise exception 'Nama penyedia baru wajib diisi'; end if;
    if exists (select 1 from public.penyedia x where lower(x.nama) = lower(v_nama) and x.deleted_at is null) then
      raise exception 'Penyedia % sudah ada di Referensi. Pilih dari daftar penyedia.', v_nama;
    end if;
    insert into public.penyedia (nama, kota, alamat, pimpinan, jabatan, npwp, bank, rekening)
    values (v_nama, v_kota, v_alamat, v_pimpinan, v_jabatan, v_npwp, v_bank, v_rekening)
    returning * into pv;
    o_akt := o_akt || app.catat(v_saya.id, 'Referensi', 'Referensi', 'menambah penyedia', pv.id::text, pv.nama, null,
                                'Ditambahkan saat undangan pengadaan ' || p_id);
    o_berubah := true;
  end if;
  o_id := pv.id;
  o_nama := pv.nama;
end;
$function$;

create or replace function app.nama_tahap_kontrak(p_tahap integer)
returns text language sql immutable set search_path = ''
as $function$
  select (array['nota dinas & HPS', 'dokumen pengadaan & undangan', 'penawaran penyedia', 'evaluasi & negosiasi (BAHPL)',
                'SPK & surat pesanan', 'pemeriksaan & serah terima', 'dokumen pembayaran'])[p_tahap]
$function$;

-- ---------------------------------------------------------------------
-- 4. RPC alur Kontrak
-- ---------------------------------------------------------------------
-- Tahap 1 (PPK): isian Nota Dinas biasa + kontrak {kegiatan, jenis, pagu, jangkaHari, syarat}; HPS ≤ pagu
create or replace function public.simpan_nota_dinas_kontrak(p_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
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

  r := public.simpan_nota_dinas(p_id, p_data);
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

-- Tahap 2–7: terbitkan tahap berikutnya atau ubah tahap terakhir (2–4 Pejabat Pengadaan, 5–7 PPK)
create or replace function public.simpan_tahap_kontrak(p_id text, p_tahap integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  kj public.pengajuan;
  pv public.penyedia;
  v_ppk boolean := p_tahap >= 5;
  v_baru boolean;
  v_kunci text := (array['nd', 'undangan', 'penawaran', 'evaluasi', 'spk', 'terima', 'bayar'])[p_tahap];
  v_nama text := app.nama_tahap_kontrak(p_tahap);
  v_isi jsonb;
  v_lama jsonb;
  v_label jsonb;
  v_item jsonb;
  v_pp uuid;
  v_peny uuid;
  v_peny_nama text;
  v_peny_ubah boolean := false;
  v_akt jsonb := '[]'::jsonb;
  v_ubah jsonb := '[]'::jsonb;
  v_ubah_blj jsonb := '[]'::jsonb;
  v_ringkas text;
  v_total bigint;
  v_hps bigint;
  v_tawar bigint;
  v_arsip jsonb;
  v_tahun smallint := app.tahun_ini();
  v_blj text;
  d1 date; d2 date; d3 date; d4 date; d5 date;
begin
  if p_tahap is null or p_tahap not between 2 and 7 then raise exception 'Tahap kontrak tidak dikenal'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Isian % tidak valid', v_nama; end if;
  v_saya := app.wajib_izin(case when v_ppk then 'pengadaan.ppk' else 'pengadaan.pp' end, 'menerbitkan ' || v_nama);
  select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  if p.alur <> 'Kontrak' then raise exception 'Paket % memakai alur Kwitansi', p_id; end if;
  if p.tahap < p_tahap - 1 then
    raise exception 'Selesaikan % paket % lebih dulu', app.nama_tahap_kontrak(p.tahap + 1), p_id;
  elsif p.tahap > p_tahap then
    raise exception '% paket % tidak bisa diubah karena % sudah terbit. Batalkan tahap itu lebih dulu.',
      upper(left(v_nama, 1)) || substr(v_nama, 2), p_id, app.nama_tahap_kontrak(p.tahap);
  end if;
  v_baru := p.tahap = p_tahap - 1;
  if v_ppk then
    perform app.wajib_pejabat_paket(v_saya, p.ppk_id, 'PPK', case when v_baru then 'menerbitkan ' else 'mengubah ' end || v_nama, p_id);
  elsif not (p_tahap = 2 and v_baru) then
    perform app.wajib_pejabat_paket(v_saya, p.pp_id, 'Pejabat Pengadaan', case when v_baru then 'menerbitkan ' else 'mengubah ' end || v_nama, p_id);
  end if;
  v_item := p.item;
  v_hps := app.total_ppn(app.jumlah_item(p.item, 'hargaHps'), p.ppn);
  v_lama := p.kontrak->v_kunci;
  v_pp := p.pp_id;
  v_peny := p.penyedia_id;

  if p_tahap = 2 then
    v_pp := app.pilih_pejabat(v_saya, 'Pejabat Pengadaan', p_data->>'ppId');
    d1 := app.tanggal_urut(p_data->>'dokTanggal', 'Tanggal dokumen pengadaan', p.tahun, p.nd_tanggal, 'tanggal nota dinas');
    d2 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal undangan', p.tahun, d1, 'tanggal dokumen pengadaan');
    d3 := app.tanggal_urut(p_data->>'masukTanggal', 'Tanggal pemasukan penawaran', p.tahun, d2, 'tanggal undangan');
    d4 := app.tanggal_urut(p_data->>'bukaTanggal', 'Tanggal pembukaan penawaran', p.tahun, d3, 'tanggal pemasukan penawaran');
    d5 := app.tanggal_urut(p_data->>'spkTanggal', 'Rencana tanggal SPK', p.tahun, d4, 'tanggal pembukaan penawaran');
    v_isi := jsonb_build_object(
      'dokNomor', app.nomor_isian(p_data->>'dokNomor', 'Nomor dokumen pengadaan'), 'dokTanggal', d1,
      'nomor', app.nomor_isian(p_data->>'nomor', 'Nomor undangan'), 'tanggal', d2,
      'masukTanggal', d3, 'masukJam', app.teks_isian(p_data->>'masukJam', 'Jam pemasukan penawaran', 3, 40),
      'bukaTanggal', d4, 'spkTanggal', d5,
      'berlakuHari', app.bulat_isian(p_data->>'berlakuHari', 'Masa berlaku penawaran', 1, 365));
    v_label := '{"dokNomor":"No. dokumen pengadaan","dokTanggal":"Tanggal dokumen pengadaan","nomor":"No. undangan","tanggal":"Tanggal undangan","masukTanggal":"Tanggal pemasukan penawaran","masukJam":"Jam pemasukan","bukaTanggal":"Tanggal pembukaan","spkTanggal":"Rencana tanggal SPK","berlakuHari":"Masa berlaku penawaran (hari)"}';
    select s.o_akt, s.o_id, s.o_nama, s.o_berubah into v_akt, v_peny, v_peny_nama, v_peny_ubah
    from app.simpan_penyedia_paket(v_saya, p_data->'penyedia', p_id, v_akt) s;
    if p.pp_id is distinct from v_pp and not v_baru then
      v_ubah := v_ubah || app.ubah('Pejabat Pengadaan', (select nama from public.pengguna where id = p.pp_id), (select nama from public.pengguna where id = v_pp));
    end if;
    if p.penyedia_id is distinct from v_peny and not v_baru then
      v_ubah := v_ubah || app.ubah('Penyedia', (select nama from public.penyedia where id = p.penyedia_id), v_peny_nama);
    end if;
    v_ringkas := 'Undangan ' || (v_isi->>'nomor') || ' · ' || v_peny_nama;

  elsif p_tahap = 3 then
    d1 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal surat penawaran', p.tahun, (p.kontrak->'undangan'->>'tanggal')::date, 'tanggal undangan');
    if d1 > (p.kontrak->'undangan'->>'masukTanggal')::date then
      raise exception 'Tanggal surat penawaran melewati batas pemasukan penawaran (%)', app.tgl((p.kontrak->'undangan'->>'masukTanggal')::date);
    end if;
    v_isi := jsonb_build_object(
      'nomor', app.nomor_isian(p_data->>'nomor', 'Nomor surat penawaran'), 'tanggal', d1,
      'hari', app.bulat_isian(p_data->>'hari', 'Waktu pelaksanaan yang ditawarkan', 1, 365));
    if (v_isi->>'hari')::int > (p.kontrak->'nd'->>'jangkaHari')::int then
      raise exception 'Waktu pelaksanaan yang ditawarkan (% hari) melebihi jangka waktu paket (% hari)', v_isi->>'hari', p.kontrak->'nd'->>'jangkaHari';
    end if;
    v_item := app.pasang_harga(p.item, p_data->'harga', 'hargaTawar', 'harga satuan penawaran');
    v_total := app.total_ppn(app.jumlah_item(v_item, 'hargaTawar'), p.ppn);
    if v_total > v_hps then raise exception 'Total penawaran % melebihi HPS %', app.rupiah(v_total), app.rupiah(v_hps); end if;
    v_label := '{"nomor":"No. surat penawaran","tanggal":"Tanggal penawaran","hari":"Waktu pelaksanaan (hari)"}';
    if not v_baru and p.item <> v_item then
      v_ubah := v_ubah || app.ubah('Total penawaran', app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn)), app.rupiah(v_total));
    end if;
    v_ringkas := 'Penawaran ' || (v_isi->>'nomor') || ' · ' || app.rupiah(v_total);

  elsif p_tahap = 4 then
    d1 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal evaluasi', p.tahun, (p.kontrak->'penawaran'->>'tanggal')::date, 'tanggal surat penawaran');
    if coalesce((p_data->>'memenuhi')::boolean, false) is not true then
      raise exception 'Nyatakan dulu bahwa penawaran memenuhi persyaratan administrasi, teknis, harga, dan kualifikasi. Bila tidak memenuhi, batalkan undangannya dan undang penyedia lain.';
    end if;
    if jsonb_typeof(p_data->'ada') is distinct from 'array' or jsonb_array_length(p_data->'ada') <> 6
       or exists (select 1 from jsonb_array_elements(p_data->'ada') a where jsonb_typeof(a) <> 'boolean') then
      raise exception 'Kelengkapan dokumen penawaran tidak valid';
    end if;
    v_isi := jsonb_build_object(
      'tanggal', d1, 'jam', app.teks_isian(p_data->>'jam', 'Jam pembukaan penawaran', 3, 20),
      'bappNomor', app.nomor_isian(p_data->>'bappNomor', 'Nomor BA pembukaan penawaran'),
      'baepNomor', app.nomor_isian(p_data->>'baepNomor', 'Nomor BA evaluasi'),
      'baktnNomor', app.nomor_isian(p_data->>'baktnNomor', 'Nomor BA klarifikasi & negosiasi'),
      'bahplNomor', app.nomor_isian(p_data->>'bahplNomor', 'Nomor BAHPL'),
      'ada', p_data->'ada', 'memenuhi', true);
    v_item := app.pasang_harga(p.item, p_data->'harga', 'harga', 'harga satuan hasil negosiasi');
    v_total := app.total_ppn(app.jumlah_item(v_item, 'harga'), p.ppn);
    v_tawar := app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn);
    if v_total > v_tawar then raise exception 'Total hasil negosiasi % melebihi penawaran %', app.rupiah(v_total), app.rupiah(v_tawar); end if;
    v_label := '{"tanggal":"Tanggal berita acara","jam":"Jam pembukaan","bappNomor":"No. BA pembukaan","baepNomor":"No. BA evaluasi","baktnNomor":"No. BA negosiasi","bahplNomor":"No. BAHPL","ada":"Kelengkapan penawaran"}';
    if not v_baru and p.item <> v_item then
      v_ubah := v_ubah || app.ubah('Total hasil negosiasi', app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn)), app.rupiah(v_total));
    end if;
    v_ringkas := 'BAHPL ' || (v_isi->>'bahplNomor') || ' · hasil negosiasi ' || app.rupiah(v_total);

  elsif p_tahap = 5 then
    d1 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal SPK', p.tahun, (p.kontrak->'evaluasi'->>'tanggal')::date, 'tanggal BAHPL');
    d2 := app.tanggal_urut(p_data->>'spTanggal', 'Tanggal surat pesanan', p.tahun, d1, 'tanggal SPK');
    -- hari pertama = tanggal surat pesanan: 13 Okt + 8 hari kalender → selesai 20 Okt
    d3 := d2 + (p.kontrak->'nd'->>'jangkaHari')::int - 1;
    v_isi := jsonb_build_object(
      'nomor', app.nomor_isian(p_data->>'nomor', 'Nomor SPK'), 'tanggal', d1,
      'spNomor', app.nomor_isian(p_data->>'spNomor', 'Nomor surat pesanan'), 'spTanggal', d2, 'selesai', d3);
    v_label := '{"nomor":"No. SPK","tanggal":"Tanggal SPK","spNomor":"No. surat pesanan","spTanggal":"Tanggal surat pesanan","selesai":"Batas penyelesaian"}';
    v_total := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn);
    v_ringkas := 'SPK ' || (v_isi->>'nomor') || ' · ' || app.rupiah(v_total) || ' · selesai ' || app.tgl(d3);

  elsif p_tahap = 6 then
    d1 := app.tanggal_urut(p_data->>'bapTanggal', 'Tanggal BA pemeriksaan', p.tahun, (p.kontrak->'spk'->>'spTanggal')::date, 'tanggal surat pesanan');
    d2 := app.tanggal_urut(p_data->>'bastTanggal', 'Tanggal BAST', p.tahun, d1, 'tanggal BA pemeriksaan');
    d3 := app.tanggal_urut(p_data->>'bsthpTanggal', 'Tanggal serah terima ke KPA', p.tahun, d2, 'tanggal BAST');
    v_isi := jsonb_build_object(
      'bapNomor', app.nomor_isian(p_data->>'bapNomor', 'Nomor BA pemeriksaan'), 'bapTanggal', d1,
      'centang', coalesce((p_data->>'centang')::boolean, true),
      'bastNomor', app.nomor_isian(p_data->>'bastNomor', 'Nomor BAST'), 'bastTanggal', d2,
      'bsthpNomor', app.nomor_isian(p_data->>'bsthpNomor', 'Nomor BA serah terima ke KPA'), 'bsthpTanggal', d3);
    v_label := '{"bapNomor":"No. BA pemeriksaan","bapTanggal":"Tanggal BA pemeriksaan","centang":"Tanda √ lampiran pemeriksaan","bastNomor":"No. BAST","bastTanggal":"Tanggal BAST","bsthpNomor":"No. BA serah terima ke KPA","bsthpTanggal":"Tanggal serah terima ke KPA"}';
    v_ringkas := 'BAST ' || (v_isi->>'bastNomor') || ' · ' || app.tgl(d2);

  else
    if not v_baru then
      select * into kj from public.pengajuan where id = p.pengajuan_id for update;
      if kj.pencairan_nomor is not null then
        raise exception 'Kontrak % sudah dicairkan pada % sehingga tidak bisa diubah', p_id, kj.pencairan_nomor;
      end if;
    end if;
    d1 := app.tanggal_urut(p_data->>'mohonTanggal', 'Tanggal permohonan pembayaran', p.tahun, (p.kontrak->'terima'->>'bastTanggal')::date, 'tanggal BAST');
    d2 := app.tanggal_urut(p_data->>'kwTanggal', 'Tanggal kuitansi', p.tahun, d1, 'tanggal permohonan pembayaran');
    d3 := app.tanggal_urut(p_data->>'bapTanggal', 'Tanggal BA pembayaran', p.tahun, d1, 'tanggal permohonan pembayaran');
    v_isi := jsonb_build_object(
      'mohonNomor', app.nomor_isian(p_data->>'mohonNomor', 'Nomor permohonan pembayaran'), 'mohonTanggal', d1,
      'kwNomor', app.teks_isian(p_data->>'kwNomor', 'Nomor SPTJB/kuitansi', 0, 60), 'kwTanggal', d2,
      'bapNomor', app.nomor_isian(p_data->>'bapNomor', 'Nomor BA pembayaran'), 'bapTanggal', d3);
    v_label := '{"mohonNomor":"No. permohonan pembayaran","mohonTanggal":"Tanggal permohonan","kwNomor":"No. SPTJB/kuitansi","kwTanggal":"Tanggal kuitansi","bapNomor":"No. BA pembayaran","bapTanggal":"Tanggal BA pembayaran"}';
    select * into pv from public.penyedia where id = p.penyedia_id;
    if not pv.aktif or pv.deleted_at is not null then raise exception 'Penyedia % tidak aktif. Aktifkan kembali di Referensi.', pv.nama; end if;
    if pv.pimpinan = '' or pv.alamat = '' or pv.npwp = '' or pv.bank = '' or pv.rekening = '' then
      raise exception 'Data penyedia % belum lengkap (pimpinan, alamat, NPWP, bank, rekening). Lengkapi di Referensi.', pv.nama;
    end if;
    if not exists (select 1 from public.pengaturan_dokumen x where x.tahun = p.tahun and x.dipa_nomor <> '' and x.kpa_nama <> '') then
      raise exception 'Data KPA & DIPA tahun % belum diisi. Minta Administrator mengisinya di Referensi → KPA & DIPA.', p.tahun;
    end if;
    v_total := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn);
    v_arsip := app.arsip_paket(p);
    v_ringkas := 'BA Pembayaran ' || (v_isi->>'bapNomor') || ' · ' || app.rupiah(v_total);
  end if;

  -- Tahap baru
  if v_baru then
    if p_tahap = 7 then
      -- dokumen belanja jenis Kontrak (nomor SPK) → langsung masuk Daftar Pencairan
      perform app.periksa_isi_pengajuan(jsonb_build_object('uraian', p.pekerjaan, 'jenisDokumen', 'Kontrak', 'noDokumen', p.kontrak->'spk'->>'nomor',
        'penyediaId', p.penyedia_id, 'unit', p.unit, 'dana', p.dana, 'mak', p.mak, 'nilai', v_total, 'tanggal', d3), v_saya);
      v_blj := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
      insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, unit, dana, mak, nilai, tanggal, dibuat_oleh)
      values (v_blj, p.pekerjaan, 'Kontrak', p.kontrak->'spk'->>'nomor', p.penyedia_id, p.unit, p.dana, p.mak, v_total, d3, v_saya.id);
    end if;
    update public.paket_pengadaan set tahap = p_tahap, pp_id = v_pp, penyedia_id = v_peny, item = v_item,
      kontrak = kontrak || jsonb_build_object(v_kunci, v_isi), pengajuan_id = v_blj, arsip = v_arsip
    where id = p_id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'menerbitkan ' || v_nama, p_id, p.pekerjaan, null,
      v_ringkas || case when v_blj is null then '' else ' · masuk Daftar Pencairan sebagai ' || v_blj end, p.unit);
    if v_blj is not null then
      v_akt := v_akt || app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja dari paket ' || p_id, v_blj, p.pekerjaan, null,
        'Kontrak · ' || app.rupiah(v_total) || ' · MAK ' || p.mak, p.unit);
    end if;
    return jsonb_strip_nulls(jsonb_build_object('berubah', 1, 'paket', app.json_paket(p_id), 'aktivitas', v_akt, 'penyedia', v_peny_ubah,
      'pengajuan', case when v_blj is null then null else app.json_pengajuan(v_blj) end));
  end if;

  -- Ubah tahap yang sudah terbit
  v_ubah := v_ubah || app.beda_tahap(v_lama, v_isi, v_label);
  if p_tahap = 7 and p.arsip is distinct from v_arsip then v_ubah := v_ubah || app.ubah('Data penyedia & pejabat', 'versi sebelumnya', 'diperbarui'); end if;
  if jsonb_array_length(v_ubah) > 0 then
    update public.paket_pengadaan set pp_id = v_pp, penyedia_id = v_peny, item = v_item,
      kontrak = kontrak || jsonb_build_object(v_kunci, v_isi), arsip = v_arsip
    where id = p_id;
    v_akt := v_akt || app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengubah ' || v_nama, p_id, p.pekerjaan, v_ubah, null, p.unit);
    if p_tahap = 7 and kj.tanggal <> d3 then
      v_ubah_blj := v_ubah_blj || app.ubah('Tanggal dokumen', app.tgl(kj.tanggal), app.tgl(d3));
      update public.pengajuan set tanggal = d3 where id = kj.id;
      v_akt := v_akt || app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengubah dokumen belanja dari paket ' || p_id, kj.id, kj.uraian, v_ubah_blj, null, kj.unit);
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('berubah', jsonb_array_length(v_ubah) + case when v_peny_ubah then 1 else 0 end,
    'paket', app.json_paket(p_id), 'aktivitas', v_akt, 'penyedia', v_peny_ubah,
    'pengajuan', case when p_tahap = 7 then app.json_pengajuan(kj.id) else null end));
end;
$function$;

-- Batalkan tahap terakhir alur Kontrak (dipanggil dari public.batal_tahap_paket)
create or replace function app.batal_tahap_kontrak(v_saya public.pengguna, p public.paket_pengadaan, v_alasan text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  k public.pengajuan;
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

  select * into k from public.pengajuan where id = p.pengajuan_id for update;
  if k.pencairan_nomor is not null then
    raise exception 'Kontrak % sudah dicairkan pada % sehingga tidak bisa dibatalkan', p.id, k.pencairan_nomor;
  end if;
  update public.paket_pengadaan set tahap = 6, pengajuan_id = null, arsip = null where id = p.id;
  update public.pengajuan set deleted_at = now(), dihapus_oleh = v_saya.id,
    alasan_hapus = left('Dokumen pembayaran paket ' || p.id || ' dibatalkan: ' || v_alasan, 1000)
  where id = k.id;
  v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membatalkan ' || v_nama, p.id, p.pekerjaan, null,
    v_alasan || ' · ' || k.id || ' dikeluarkan dari Daftar Pencairan', p.unit);
  v_akt := v_akt || app.catat(v_saya.id, 'Hapus', 'Belanja', 'menghapus dokumen belanja (dokumen pembayaran paket ' || p.id || ' dibatalkan)', k.id, k.uraian,
    jsonb_build_array(
      app.ubah('No. dokumen', k.jenis_dokumen || ' ' || k.no_dokumen, 'dihapus'),
      app.ubah('Penyedia', (select nama from public.penyedia where id = k.penyedia_id), 'dihapus'),
      app.ubah('MAK', k.mak, 'dihapus'),
      app.ubah('Nilai', app.rupiah(k.nilai), 'dihapus')),
    v_alasan, k.unit);
  return jsonb_build_object('paket', app.json_paket(p.id), 'pengajuanDihapus', k.id, 'aktivitas', v_akt);
end;
$function$;

-- Data KPA & DIPA per tahun anggaran (izin referensi.kelola)
create or replace function public.simpan_pengaturan_dokumen(p_tahun integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  l public.pengaturan_dokumen;
  v_dipa text := btrim(coalesce(p_data->>'dipaNomor', ''));
  v_dipa_tgl date;
  v_nama text := btrim(coalesce(p_data->>'kpaNama', ''));
  v_pangkat text := btrim(coalesce(p_data->>'kpaPangkat', ''));
  v_nip text := btrim(regexp_replace(coalesce(p_data->>'kpaNip', ''), '\s+', ' ', 'g'));
  v_pembuat text := btrim(coalesce(p_data->>'pembuatNama', ''));
  v_ubah jsonb := '[]'::jsonb;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('referensi.kelola', 'mengubah data KPA & DIPA');
  if p_tahun is null or p_tahun < 2000 or p_tahun > 2100 then raise exception 'Tahun anggaran tidak valid'; end if;
  if length(v_dipa) < 5 or length(v_dipa) > 120 then raise exception 'Nomor DIPA wajib diisi'; end if;
  v_dipa_tgl := app.tanggal_isian(p_data->>'dipaTanggal', 'Tanggal DIPA');
  if length(v_nama) < 3 or length(v_nama) > 120 then raise exception 'Nama KPA wajib diisi'; end if;
  if length(v_pangkat) > 80 then raise exception 'Pangkat/golongan KPA maksimal 80 karakter'; end if;
  if v_nip <> '' and (v_nip !~ '^[0-9 ]+$' or length(replace(v_nip, ' ', '')) <> 18) then
    raise exception 'NIP KPA harus 18 digit angka (boleh berspasi)';
  end if;
  if length(v_pembuat) > 120 then raise exception 'Nama pembuat dokumen maksimal 120 karakter'; end if;

  select * into l from public.pengaturan_dokumen where tahun = p_tahun for update;
  if coalesce(l.dipa_nomor, '') <> v_dipa then v_ubah := v_ubah || app.ubah('Nomor DIPA', nullif(l.dipa_nomor, ''), v_dipa); end if;
  if l.dipa_tanggal is distinct from v_dipa_tgl then v_ubah := v_ubah || app.ubah('Tanggal DIPA', app.tgl(l.dipa_tanggal), app.tgl(v_dipa_tgl)); end if;
  if coalesce(l.kpa_nama, '') <> v_nama then v_ubah := v_ubah || app.ubah('KPA', nullif(l.kpa_nama, ''), v_nama); end if;
  if coalesce(l.kpa_pangkat, '') <> v_pangkat then v_ubah := v_ubah || app.ubah('Pangkat KPA', nullif(l.kpa_pangkat, ''), nullif(v_pangkat, '')); end if;
  if coalesce(l.kpa_nip, '') <> v_nip then v_ubah := v_ubah || app.ubah('NIP KPA', nullif(l.kpa_nip, ''), nullif(v_nip, '')); end if;
  if coalesce(l.pembuat_nama, '') <> v_pembuat then v_ubah := v_ubah || app.ubah('Pembuat dokumen', nullif(l.pembuat_nama, ''), nullif(v_pembuat, '')); end if;
  if jsonb_array_length(v_ubah) = 0 then
    return jsonb_build_object('berubah', 0, 'pengaturan', app.json_pengaturan(p_tahun), 'aktivitas', '[]'::jsonb);
  end if;
  insert into public.pengaturan_dokumen (tahun, dipa_nomor, dipa_tanggal, kpa_nama, kpa_pangkat, kpa_nip, pembuat_nama, diubah_oleh)
  values (p_tahun, v_dipa, v_dipa_tgl, v_nama, v_pangkat, v_nip, v_pembuat, v_saya.id)
  on conflict (tahun) do update set dipa_nomor = excluded.dipa_nomor, dipa_tanggal = excluded.dipa_tanggal, kpa_nama = excluded.kpa_nama,
    kpa_pangkat = excluded.kpa_pangkat, kpa_nip = excluded.kpa_nip, pembuat_nama = excluded.pembuat_nama, diubah_oleh = excluded.diubah_oleh;
  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengubah data KPA & DIPA', p_tahun::text, 'TA ' || p_tahun, v_ubah);
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'pengaturan', app.json_pengaturan(p_tahun), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

-- ---------------------------------------------------------------------
-- 5. Alur Kwitansi menolak paket Kontrak; pembatalan paket Kontrak dialihkan ke app.batal_tahap_kontrak.
--    Satu baris disisipkan setelah pemeriksaan "Paket tidak ditemukan" (hanya bila belum ada); bila pola
--    tidak ditemukan, migrasi gagal.
-- ---------------------------------------------------------------------
do $migrasi$
declare
  d text;
  f text;
  anchor constant text := 'if p.id is null then raise exception ''Paket % tidak ditemukan'', p_id; end if;';
  jaga_kw constant text := 'if p.alur <> ''Kwitansi'' then raise exception ''Paket % memakai alur Kontrak (SPK)'', p_id; end if;';
  jaga_batal constant text := 'if p.alur = ''Kontrak'' then return app.batal_tahap_kontrak(v_saya, p, v_alasan); end if;';
begin
  foreach f in array array['public.simpan_pesanan(text, jsonb)', 'public.simpan_pembelian(text, jsonb)', 'public.simpan_kwitansi(text, jsonb)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position(jaga_kw in d) = 0 then
      if position(anchor in d) = 0 then raise exception '%: baris pemeriksaan paket tidak ditemukan — migrasi dibatalkan', f; end if;
      execute replace(d, anchor, anchor || chr(10) || '  ' || jaga_kw);
    end if;
  end loop;
  d := pg_get_functiondef('public.batal_tahap_paket(text, text)'::regprocedure);
  if position(jaga_batal in d) = 0 then
    if position(anchor in d) = 0 then raise exception 'batal_tahap_paket: baris pemeriksaan paket tidak ditemukan — migrasi dibatalkan'; end if;
    execute replace(d, anchor, anchor || chr(10) || '  ' || jaga_batal);
  end if;
end
$migrasi$;

-- ---------------------------------------------------------------------
-- 6. Hak akses fungsi
-- ---------------------------------------------------------------------
revoke all on function
  app.json_pengaturan(integer), app.tampil_isian(jsonb), app.teks_isian(text, text, integer, integer),
  app.bulat_isian(text, text, bigint, bigint), app.tanggal_urut(text, text, integer, date, text),
  app.beda_tahap(jsonb, jsonb, jsonb), app.pasang_harga(jsonb, jsonb, text, text),
  app.simpan_penyedia_paket(public.pengguna, jsonb, text, jsonb), app.nama_tahap_kontrak(integer),
  app.batal_tahap_kontrak(public.pengguna, public.paket_pengadaan, text)
from public, anon, authenticated;

revoke all on function
  public.simpan_nota_dinas_kontrak(text, jsonb), public.simpan_tahap_kontrak(text, integer, jsonb), public.simpan_pengaturan_dokumen(integer, jsonb)
from public, anon;
grant execute on function
  public.simpan_nota_dinas_kontrak(text, jsonb), public.simpan_tahap_kontrak(text, integer, jsonb), public.simpan_pengaturan_dokumen(integer, jsonb)
to authenticated;
