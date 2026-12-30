-- =====================================================================
-- BELANJAKU v113 — Daftar Nominatif Pegawai dan Narasumber
--
-- 1. Referensi, tab Penerima dipecah menjadi dua daftar: Nominatif Pegawai (Tambah atau unggah Excel) dan Narasumber (Tambah).
--    Datanya di tabel baru public.penerima, terpisah dari Penyedia. NIP, NPWP & rekening hanya terbaca oleh peran yang mengelola
--    daftar ini atau mencatat honor (Administrator, kedua bendahara, Operator Pencairan).
-- 2. Honorarium, gaji, remunerasi & perjadin memilih penerimanya per nama (tabel public.pengajuan_penerima), dengan jumlah per
--    orang bila diisi. Gaji & remunerasi hanya untuk pegawai. Di daftar belanja tampil ringkasannya: nama, atau "25 pegawai".
-- 3. Pilihan umum lama "Daftar nominatif pegawai" dan "Narasumber perorangan" dinonaktifkan (tidak dihapus dari database).
--    Nama lain yang sudah ditulis di tab Penerima dipindahkan ke Narasumber.
--
-- Kwitansi, Kontrak, Invoice, pencairan, dan pengesahan tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230260000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- 1. Orang yang menerima pembayaran
create table if not exists public.penerima (
  id uuid primary key default gen_random_uuid(),
  kelompok text not null check (kelompok in ('pegawai', 'narasumber')),
  nama text not null check (length(btrim(nama)) between 2 and 150),
  nip text not null default '' check (length(nip) <= 40),
  status text not null default '' check (status in ('', 'PNS', 'PPPK', 'Pegawai BLU', 'Lainnya')),
  golongan text not null default '' check (length(golongan) <= 60),
  jabatan text not null default '' check (length(jabatan) <= 150),
  instansi text not null default '' check (length(instansi) <= 150),
  npwp text not null default '' check (length(npwp) <= 40),
  bank text not null default '' check (length(bank) <= 80),
  rekening text not null default '' check (length(rekening) <= 40),
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.penerima is 'Referensi: daftar nominatif pegawai dan narasumber, penerima honorarium, gaji, remunerasi & perjadin';
create unique index if not exists penerima_nip_unik on public.penerima (nip) where kelompok = 'pegawai' and nip <> '';
create unique index if not exists penerima_nama_unik on public.penerima (kelompok, lower(nama)) where kelompok = 'narasumber' or nip = '';
create index if not exists penerima_nama on public.penerima (lower(nama));

alter table public.penerima enable row level security;
revoke all on public.penerima from anon, authenticated;
grant select on public.penerima to authenticated;
drop policy if exists "pencatat honor membaca penerima" on public.penerima;
create policy "pencatat honor membaca penerima" on public.penerima for select to authenticated
  using ((select app.punya_izin('referensi.penerima')) or (select app.punya_izin('belanja.langsung')));
drop trigger if exists set_updated_at on public.penerima;
create trigger set_updated_at before update on public.penerima for each row execute function app.set_updated_at();
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'penerima') then
    alter publication supabase_realtime add table public.penerima;
  end if;
end $$;

-- 2. Penerima tiap dokumen. Tidak bisa dibaca langsung; isinya lewat public.penerima_dokumen
create table if not exists public.pengajuan_penerima (
  pengajuan_id text not null references public.pengajuan (id) on delete cascade,
  penerima_id uuid not null references public.penerima (id),
  urut integer not null,
  nilai bigint check (nilai > 0),
  primary key (pengajuan_id, penerima_id)
);
comment on table public.pengajuan_penerima is 'Penerima honorarium, gaji, remunerasi & perjadin per dokumen; nilai kosong = jumlah per orang tidak dirinci';
create index if not exists pengajuan_penerima_orang on public.pengajuan_penerima (penerima_id);
alter table public.pengajuan_penerima enable row level security;
revoke all on public.pengajuan_penerima from anon, authenticated;

-- 3. Fungsi bantu
create or replace function app.jenis_penerima(p_jenis text)
returns boolean language sql immutable set search_path = ''
as $$ select coalesce(p_jenis, '') in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') $$;

/* NIP yang ditulis dengan spasi atau titik disamakan menjadi angka saja */
create or replace function app.rapikan_nip(p_nip text)
returns text language sql immutable set search_path = ''
as $$ select case when btrim(coalesce(p_nip, '')) ~ '^[0-9][0-9 .-]*$' then regexp_replace(p_nip, '[^0-9]', '', 'g') else btrim(coalesce(p_nip, '')) end $$;

/* Nomor pribadi di riwayat aktivitas cukup empat angka terakhirnya */
create or replace function app.samarkan(p text)
returns text language sql immutable set search_path = ''
as $$ select case when coalesce(p, '') = '' then null else '•••• ' || right(p, 4) end $$;

/* Alasan bila orang itu sudah ada di daftar; null = boleh ditambahkan */
create or replace function app.orang_kembar(p_kelompok text, p_nama text, p_nip text, p_kecuali uuid)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v_nip text := case when p_kelompok = 'pegawai' then app.rapikan_nip(p_nip) else '' end;
  v_lain text;
begin
  if v_nip <> '' then
    select x.nama into v_lain from public.penerima x where x.kelompok = p_kelompok and x.nip = v_nip and x.id is distinct from p_kecuali;
    if v_lain is not null then return format('NIP itu sudah dipakai "%s"', v_lain); end if;
  end if;
  if exists (select 1 from public.penerima x where x.kelompok = p_kelompok and lower(x.nama) = lower(btrim(p_nama)) and (v_nip = '' or x.nip = '')
             and x.id is distinct from p_kecuali) then
    return format('Nama "%s" sudah ada.', btrim(p_nama)) || case when p_kelompok = 'pegawai' then ' Bila orangnya berbeda, isi NIP keduanya.' else '' end;
  end if;
  return null;
end;
$$;

/* Teks di daftar belanja: nama bila satu orang, selebihnya jumlah orangnya */
create or replace function app.ringkas_penerima(p_id uuid[])
returns text language sql stable security definer set search_path = ''
as $$
  select case when count(*) = 1 then min(x.nama)
              else concat_ws(' & ', nullif(count(*) filter (where x.kelompok = 'pegawai'), 0) || ' pegawai', nullif(count(*) filter (where x.kelompok = 'narasumber'), 0) || ' narasumber') end
  from public.penerima x where x.id = any (p_id)
$$;

-- 4. Dokumen honorarium, gaji, remunerasi & perjadin tidak lagi menunjuk Penyedia
alter table public.pengajuan add column if not exists penerima text;
comment on column public.pengajuan.penerima is 'Honorarium, gaji, remunerasi & perjadin: ringkasan penerimanya (app.ringkas_penerima); jenis lain memakai penyedia_id';
alter table public.pengajuan alter column penyedia_id drop not null;
update public.pengajuan k set penerima = p.nama, penyedia_id = null
from public.penyedia p where p.id = k.penyedia_id and app.jenis_penerima(k.jenis_dokumen);
alter table public.pengajuan drop constraint if exists pihak_sesuai_jenis;
alter table public.pengajuan add constraint pihak_sesuai_jenis check (
  case when jenis_dokumen in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') then penyedia_id is null and coalesce(length(btrim(penerima)), 0) > 0
       else penyedia_id is not null and penerima is null end);

insert into public.penerima (kelompok, nama, jabatan, npwp, bank, rekening, aktif)
select 'narasumber', btrim(p.nama), p.bidang, p.npwp, p.bank, p.rekening, p.aktif from public.penyedia p
where p.kelompok = 'penerima' and p.deleted_at is null and lower(btrim(p.nama)) not in ('daftar nominatif pegawai', 'narasumber perorangan')
on conflict do nothing;
update public.penyedia set aktif = false, deleted_at = now() where kelompok = 'penerima' and deleted_at is null;

create or replace view public.v_pengajuan with (security_invoker = true) as
select k.id, k.uraian, k.no_dokumen, k.jenis_dokumen, k.penyedia_id, coalesce(pv.nama, k.penerima) as penyedia, k.dana, k.mak, k.akun, k.unit, k.nilai,
  k.tanggal, k.dibuat_oleh,
  case when k.pengesahan_nomor is not null then 'Disahkan' when k.pencairan_nomor is not null then 'Dicairkan' else 'Belum dicairkan' end as status,
  k.pencairan_nomor, rp.tanggal as pencairan_tanggal, rp.jenis as pencairan_jenis, k.pengesahan_nomor, rs.tanggal as pengesahan_tanggal,
  k.created_at, k.updated_at,
  (select x.id from public.paket_pengadaan x where x.pengajuan_id = k.id) as paket_id
from public.pengajuan k
left join public.penyedia pv on pv.id = k.penyedia_id
left join public.rekap_pencairan rp on rp.nomor = k.pencairan_nomor
left join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
where k.deleted_at is null;

create or replace function app.json_pengajuan(p_id text)
returns jsonb language sql stable security definer set search_path = ''
as $$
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
    'paketId', (select x.id from public.paket_pengadaan x where x.pengajuan_id = k.id)
  ))
  from public.pengajuan k
  left join public.penyedia pv on pv.id = k.penyedia_id
  left join public.rekap_pencairan rp on rp.nomor = k.pencairan_nomor
  left join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
  where k.id = p_id
$$;

-- 5. Pemeriksaan & penyimpanan penerima dokumen
/* p_data.penerima = [{ id, nilai? }]; hasilnya ringkasan untuk daftar belanja. p_id: dokumen yang sedang diubah */
create or replace function app.periksa_penerima(p_data jsonb, p_id text default null)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v_jenis text := lower(p_data->>'jenisDokumen');
  v_isi jsonb := p_data->'penerima';
  v_orang uuid[];
  v_banyak int; v_terisi int; v_jumlah numeric; v_dikenal int; v_luar text;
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
  select count(*), min(o.nama) filter (where o.kelompok <> 'pegawai') into v_dikenal, v_luar from public.penerima o
  where o.id = any (v_orang)
    and (o.aktif or exists (select 1 from public.pengajuan_penerima z where z.pengajuan_id = p_id and z.penerima_id = o.id));
  if v_dikenal <> v_banyak then raise exception 'Ada penerima yang tidak ditemukan atau tidak aktif'; end if;
  if v_luar is not null and p_data->>'jenisDokumen' in ('Gaji', 'Remunerasi') then
    raise exception 'Penerima % dipilih dari daftar nominatif pegawai; "%" ada di daftar narasumber', v_jenis, v_luar;
  end if;
  if v_terisi not in (0, v_banyak) then raise exception '% penerima belum diisi jumlahnya', v_banyak - v_terisi; end if;
  if v_terisi > 0 and v_jumlah <> (p_data->>'nilai')::numeric then
    raise exception 'Jumlah semua penerima (%) tidak sama dengan nilai dokumen (%)', app.rupiah(v_jumlah::bigint), app.rupiah((p_data->>'nilai')::bigint);
  end if;
  return app.ringkas_penerima(v_orang);
end;
$$;

create or replace function app.pasang_penerima(p_id text, p_data jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.pengajuan_penerima where pengajuan_id = p_id;
  if app.jenis_penerima(p_data->>'jenisDokumen') then
    insert into public.pengajuan_penerima (pengajuan_id, penerima_id, urut, nilai)
    select p_id, (x.isi->>'id')::uuid, x.no::int, (x.isi->>'nilai')::bigint from jsonb_array_elements(p_data->'penerima') with ordinality x(isi, no);
  end if;
end;
$$;

/* Perbedaan penerima lama & baru untuk riwayat aktivitas; null = sama. Jumlah per orang tidak ditulis di riwayat */
create or replace function app.beda_penerima(p_id text, p_data jsonb)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare v_masuk text; v_keluar text; v_jumlah int;
begin
  with lama as (select z.penerima_id id, z.nilai from public.pengajuan_penerima z where z.pengajuan_id = p_id),
       baru as (select (x->>'id')::uuid id, (x->>'nilai')::bigint nilai from jsonb_array_elements(p_data->'penerima') x),
       beda as (select coalesce(l.id, b.id) id, l.id is null masuk, b.id is null keluar, l.id = b.id and l.nilai is distinct from b.nilai jumlah
                from lama l full join baru b on b.id = l.id),
       orang as (select b.*, o.nama, row_number() over (partition by b.masuk, b.keluar order by o.nama) no from beda b join public.penerima o on o.id = b.id)
  select string_agg(nama, ', ' order by nama) filter (where masuk and no <= 5) || case when count(*) filter (where masuk) > 5 then ', dan ' || (count(*) filter (where masuk) - 5) || ' lainnya' else '' end,
         string_agg(nama, ', ' order by nama) filter (where keluar and no <= 5) || case when count(*) filter (where keluar) > 5 then ', dan ' || (count(*) filter (where keluar) - 5) || ' lainnya' else '' end,
         count(*) filter (where jumlah)
    into v_masuk, v_keluar, v_jumlah from orang;
  return nullif(concat_ws('; ', 'ditambah: ' || v_masuk, 'dikeluarkan: ' || v_keluar, case when v_jumlah > 0 then 'jumlah diubah: ' || v_jumlah || ' orang' end), '');
end;
$$;

/* Rincian penerima satu dokumen, untuk mengubah & mencetaknya */
create or replace function public.penerima_dokumen(p_id text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.wajib_profil();
  if not (app.punya_izin('belanja.langsung') or app.punya_izin('pengesahan.sahkan')) then
    raise exception 'Peran Anda tidak dapat melihat rincian penerima' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', o.id, 'kelompok', o.kelompok, 'nama', o.nama, 'nip', o.nip, 'golongan', o.golongan, 'jabatan', o.jabatan,
                     'instansi', o.instansi, 'bank', o.bank, 'rekening', o.rekening, 'nilai', z.nilai)) order by z.urut)
    from public.pengajuan_penerima z
    join public.penerima o on o.id = z.penerima_id
    join public.pengajuan k on k.id = z.pengajuan_id and k.deleted_at is null
    where z.pengajuan_id = p_id), '[]'::jsonb);
end;
$$;

create or replace function public.buat_pengajuan(p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_tahun smallint := app.tahun_ini();
  v_orang boolean := app.jenis_penerima(p_data->>'jenisDokumen');
  v_penerima text;
  v_id text;
  v_akt jsonb;
begin
  v_saya := app.wajib_catat(p_data->>'jenisDokumen', 'mencatat dokumen belanja');
  perform app.periksa_isi_pengajuan(p_data, v_saya);
  if v_orang then v_penerima := app.periksa_penerima(p_data); end if;
  v_id := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
  insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, penerima, unit, dana, mak, nilai, tanggal, dibuat_oleh)
  values (v_id, btrim(p_data->>'uraian'), p_data->>'jenisDokumen', btrim(p_data->>'noDokumen'), case when not v_orang then (p_data->>'penyediaId')::uuid end, v_penerima,
          p_data->>'unit', p_data->>'dana', btrim(p_data->>'mak'), (p_data->>'nilai')::bigint, (p_data->>'tanggal')::date, v_saya.id);
  perform app.pasang_penerima(v_id, p_data);
  v_akt := app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja', v_id, btrim(p_data->>'uraian'), null,
                     concat_ws(' · ', p_data->>'jenisDokumen', v_penerima, app.rupiah((p_data->>'nilai')::bigint), 'MAK ' || btrim(p_data->>'mak')),
                     p_data->>'unit');
  return jsonb_build_object('pengajuan', app.json_pengajuan(v_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

create or replace function public.ubah_pengajuan(p_id text, p_data jsonb, p_catatan text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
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
    nilai = (p_data->>'nilai')::bigint, tanggal = (p_data->>'tanggal')::date
  where id = p_id;
  perform app.pasang_penerima(p_id, p_data);

  v_akt := app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengubah dokumen belanja', p_id, btrim(p_data->>'uraian'), v_ubah, p_catatan, p_data->>'unit');
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

create or replace function public.hapus_pengajuan(p_id text, p_alasan text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_akt jsonb;
begin
  v_saya := app.wajib_catat((select x.jenis_dokumen from public.pengajuan x where x.id = p_id), 'menghapus dokumen belanja');
  if length(btrim(coalesce(p_alasan, ''))) < 5 then raise exception 'Tuliskan alasan penghapusan (minimal 5 karakter)'; end if;
  k := app.wajib_pemilik(p_id, v_saya, 'mengubah atau menghapus');
  update public.pengajuan set deleted_at = now(), dihapus_oleh = v_saya.id, alasan_hapus = btrim(p_alasan) where id = p_id;
  -- isi dokumen disimpan di log agar tetap bisa ditelusuri setelah dihapus
  v_akt := app.catat(v_saya.id, 'Hapus', 'Belanja', 'menghapus dokumen belanja', p_id, k.uraian,
    jsonb_build_array(
      app.ubah('No. dokumen', k.jenis_dokumen || ' ' || k.no_dokumen, 'dihapus'),
      app.ubah(case when k.penyedia_id is null then 'Penerima' else 'Penyedia' end, coalesce((select nama from public.penyedia where id = k.penyedia_id), k.penerima), 'dihapus'),
      app.ubah('MAK', k.mak, 'dihapus'),
      app.ubah('Akun', k.akun || ' ' || coalesce((select uraian from public.akun where kode = k.akun), '-'), 'dihapus'),
      app.ubah('Nilai', app.rupiah(k.nilai), 'dihapus')
    ),
    p_alasan, k.unit);
  return jsonb_build_object('aktivitas', jsonb_build_array(v_akt));
end;
$$;

create or replace function app.periksa_isi_pengajuan(p jsonb, v_profil public.pengguna, p_mak_bebas boolean)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mak text := btrim(coalesce(p->>'mak', ''));
  v_dana text := p->>'dana';
  v_nilai numeric;
begin
  if length(btrim(coalesce(p->>'uraian', ''))) < 3 then raise exception 'Uraian kegiatan minimal 3 karakter'; end if;
  if coalesce(p->>'jenisDokumen', '') not in ('Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice') then raise exception 'Jenis dokumen tidak dikenal'; end if;
  if length(btrim(coalesce(p->>'noDokumen', ''))) = 0 then raise exception 'Nomor dokumen wajib diisi'; end if;
  -- v113: penerima honorarium, gaji, remunerasi & perjadin diperiksa app.periksa_penerima
  if not app.jenis_penerima(p->>'jenisDokumen')
     and not exists (select 1 from public.penyedia x where x.id = (p->>'penyediaId')::uuid and x.kelompok = 'penyedia' and x.aktif and x.deleted_at is null) then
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
  if not coalesce(p_mak_bebas, false) and app.sisa_mak(v_mak, extract(year from (p->>'tanggal')::date)::integer) is null then
    raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak;
  end if;
end;
$$;

-- 6. Referensi: Nominatif Pegawai & Narasumber
create or replace function app.simpan_orang(p_jenis text, p_data jsonb, p_kode text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_pegawai boolean := p_jenis = 'pegawai';
  v_label text := case when p_jenis = 'pegawai' then 'pegawai' else 'narasumber' end;
  v_ubah jsonb := '[]'::jsonb;
  v_akt jsonb;
  v_kembar text;
  o public.penerima;
  b public.penerima;
begin
  v_saya := app.wajib_izin('referensi.penerima', 'mengubah daftar pegawai dan narasumber');
  if p_kode is not null then
    select * into o from public.penerima where id::text = p_kode and kelompok = p_jenis for update;
    if o.id is null then raise exception '% tidak ditemukan', initcap(v_label); end if;
  end if;
  b.nama := btrim(coalesce(p_data->>'nama', ''));
  b.nip := case when v_pegawai then app.rapikan_nip(p_data->>'nip') else '' end;
  b.status := case when v_pegawai then btrim(coalesce(p_data->>'status', '')) else '' end;
  b.golongan := btrim(coalesce(p_data->>'golongan', ''));
  b.jabatan := btrim(coalesce(p_data->>'jabatan', ''));
  b.instansi := case when v_pegawai then '' else btrim(coalesce(p_data->>'instansi', '')) end;
  b.npwp := btrim(coalesce(p_data->>'npwp', ''));
  b.bank := btrim(coalesce(p_data->>'bank', ''));
  b.rekening := btrim(coalesce(p_data->>'rekening', ''));
  b.aktif := coalesce((p_data->>'aktif')::boolean, o.aktif, true);
  v_kembar := app.orang_kembar(p_jenis, b.nama, b.nip, o.id);
  if v_kembar is not null then raise exception '%', v_kembar; end if;

  if p_kode is null then
    insert into public.penerima (kelompok, nama, nip, status, golongan, jabatan, instansi, npwp, bank, rekening, aktif)
    values (p_jenis, b.nama, b.nip, b.status, b.golongan, b.jabatan, b.instansi, b.npwp, b.bank, b.rekening, b.aktif) returning * into o;
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'menambah ' || v_label, o.id::text, o.nama);
    return jsonb_build_object('berubah', 1, 'aktivitas', jsonb_build_array(v_akt));
  end if;

  if o.nama <> b.nama then v_ubah := v_ubah || app.ubah('Nama', o.nama, b.nama); end if;
  if o.nip <> b.nip then v_ubah := v_ubah || app.ubah('NIP', app.samarkan(o.nip), app.samarkan(b.nip)); end if;
  if o.status <> b.status then v_ubah := v_ubah || app.ubah('Status pegawai', nullif(o.status, ''), nullif(b.status, '')); end if;
  if o.golongan <> b.golongan then v_ubah := v_ubah || app.ubah('Golongan', nullif(o.golongan, ''), nullif(b.golongan, '')); end if;
  if o.jabatan <> b.jabatan then v_ubah := v_ubah || app.ubah('Jabatan', nullif(o.jabatan, ''), nullif(b.jabatan, '')); end if;
  if o.instansi <> b.instansi then v_ubah := v_ubah || app.ubah('Instansi', nullif(o.instansi, ''), nullif(b.instansi, '')); end if;
  if o.npwp <> b.npwp then v_ubah := v_ubah || app.ubah('NPWP', app.samarkan(o.npwp), app.samarkan(b.npwp)); end if;
  if o.bank <> b.bank then v_ubah := v_ubah || app.ubah('Bank', nullif(o.bank, ''), nullif(b.bank, '')); end if;
  if o.rekening <> b.rekening then v_ubah := v_ubah || app.ubah('No. rekening', app.samarkan(o.rekening), app.samarkan(b.rekening)); end if;
  if o.aktif <> b.aktif then
    v_ubah := v_ubah || app.ubah('Status', case when o.aktif then 'Aktif' else 'Tidak aktif' end, case when b.aktif then 'Aktif' else 'Tidak aktif' end);
  end if;
  if jsonb_array_length(v_ubah) = 0 then return jsonb_build_object('berubah', 0, 'aktivitas', '[]'::jsonb); end if;
  update public.penerima set nama = b.nama, nip = b.nip, status = b.status, golongan = b.golongan, jabatan = b.jabatan, instansi = b.instansi,
    npwp = b.npwp, bank = b.bank, rekening = b.rekening, aktif = b.aktif where id = o.id;
  -- dokumen dengan satu penerima menampilkan namanya
  if o.nama <> b.nama then
    update public.pengajuan k set penerima = b.nama
    where k.penerima = o.nama and k.id in (select z.pengajuan_id from public.pengajuan_penerima z where z.penerima_id = o.id)
      and (select count(*) from public.pengajuan_penerima z where z.pengajuan_id = k.id) = 1;
  end if;
  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengubah ' || v_label, o.id::text, b.nama, v_ubah);
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'aktivitas', jsonb_build_array(v_akt));
exception
  when unique_violation then raise exception 'Nama atau NIP itu sudah ada di daftar %', v_label;
  when check_violation or not_null_violation then raise exception 'Isian % tidak valid (nama 2–150 karakter; periksa panjang isian lainnya)', v_label;
end;
$$;

create or replace function public.simpan_referensi(p_jenis text, p_data jsonb, p_kode text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_label text;
  v_ubah jsonb := '[]'::jsonb;
  v_obj_id text;
  v_obj_label text;
  u public.unit_kerja; a public.akun; d public.sumber_dana; pv public.penyedia;
  v_akt jsonb;
  -- isian penyedia
  v_bidang text := btrim(coalesce(p_data->>'bidang', ''));
  v_kota text := btrim(coalesce(p_data->>'kota', ''));
  v_alamat text := btrim(coalesce(p_data->>'alamat', ''));
  v_pimpinan text := btrim(coalesce(p_data->>'pimpinan', ''));
  v_jabatan text := btrim(coalesce(p_data->>'jabatan', ''));
  v_npwp text := btrim(coalesce(p_data->>'npwp', ''));
  v_bank text := btrim(coalesce(p_data->>'bank', ''));
  v_rekening text := btrim(coalesce(p_data->>'rekening', ''));
begin
  -- v113: orang (pegawai & narasumber) punya tabel sendiri
  if p_jenis in ('pegawai', 'narasumber') then return app.simpan_orang(p_jenis, p_data, p_kode); end if;
  v_saya := app.wajib_izin('referensi.kelola', 'mengubah referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' when 'dana' then 'sumber dana' end;
  if v_label is null then raise exception 'Jenis referensi % tidak dikenal', p_jenis; end if;

  if p_kode is null then
    -- tambah baru
    case p_jenis
      when 'unit' then
        insert into public.unit_kerja (kode, nama, penanggung_jawab) values (upper(btrim(p_data->>'kode')), btrim(p_data->>'nama'), btrim(coalesce(p_data->>'penanggungJawab', '')))
        returning kode, nama into v_obj_id, v_obj_label;
      when 'akun' then
        insert into public.akun (kode, uraian) values (btrim(p_data->>'kode'), btrim(p_data->>'uraian')) returning kode, uraian into v_obj_id, v_obj_label;
      when 'dana' then
        insert into public.sumber_dana (kode, nama, warna) values (upper(btrim(p_data->>'kode')), btrim(p_data->>'nama'), btrim(p_data->>'warna')) returning kode, nama into v_obj_id, v_obj_label;
      when 'penyedia' then
        insert into public.penyedia (nama, bidang, kota, alamat, pimpinan, jabatan, npwp, bank, rekening)
        values (btrim(p_data->>'nama'), v_bidang, v_kota, v_alamat, v_pimpinan, v_jabatan, v_npwp, v_bank, v_rekening)
        returning id::text, nama into v_obj_id, v_obj_label;
    end case;
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'menambah ' || v_label, v_obj_id, v_obj_label);
  else
    -- ubah yang sudah ada
    case p_jenis
      when 'unit' then
        select * into u from public.unit_kerja where kode = p_kode and deleted_at is null for update;
        if u.kode is null then raise exception 'Unit % tidak ditemukan', p_kode; end if;
        if u.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', u.nama, btrim(p_data->>'nama')); end if;
        if u.penanggung_jawab <> btrim(coalesce(p_data->>'penanggungJawab', '')) then v_ubah := v_ubah || app.ubah('Penanggung jawab', u.penanggung_jawab, btrim(p_data->>'penanggungJawab')); end if;
        update public.unit_kerja set nama = btrim(p_data->>'nama'), penanggung_jawab = btrim(coalesce(p_data->>'penanggungJawab', '')) where kode = p_kode;
        v_obj_id := p_kode; v_obj_label := btrim(p_data->>'nama');
      when 'akun' then
        select * into a from public.akun where kode = p_kode and deleted_at is null for update;
        if a.kode is null then raise exception 'Akun % tidak ditemukan', p_kode; end if;
        if a.uraian <> btrim(p_data->>'uraian') then v_ubah := v_ubah || app.ubah('Uraian', a.uraian, btrim(p_data->>'uraian')); end if;
        update public.akun set uraian = btrim(p_data->>'uraian') where kode = p_kode;
        v_obj_id := p_kode; v_obj_label := btrim(p_data->>'uraian');
      when 'dana' then
        select * into d from public.sumber_dana where kode = p_kode and deleted_at is null for update;
        if d.kode is null then raise exception 'Sumber dana % tidak ditemukan', p_kode; end if;
        if d.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', d.nama, btrim(p_data->>'nama')); end if;
        if d.warna <> btrim(p_data->>'warna') then v_ubah := v_ubah || app.ubah('Warna', d.warna, btrim(p_data->>'warna')); end if;
        update public.sumber_dana set nama = btrim(p_data->>'nama'), warna = btrim(p_data->>'warna') where kode = p_kode;
        v_obj_id := p_kode; v_obj_label := btrim(p_data->>'nama');
      when 'penyedia' then
        select * into pv from public.penyedia where id = p_kode::uuid and kelompok = 'penyedia' and deleted_at is null for update;
        if pv.id is null then raise exception 'Penyedia tidak ditemukan'; end if;
        if pv.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', pv.nama, btrim(p_data->>'nama')); end if;
        if pv.bidang <> v_bidang then v_ubah := v_ubah || app.ubah('Bidang', nullif(pv.bidang, ''), nullif(v_bidang, '')); end if;
        if pv.kota <> v_kota then v_ubah := v_ubah || app.ubah('Kota', nullif(pv.kota, ''), nullif(v_kota, '')); end if;
        if pv.alamat <> v_alamat then v_ubah := v_ubah || app.ubah('Alamat', nullif(pv.alamat, ''), nullif(v_alamat, '')); end if;
        if pv.pimpinan <> v_pimpinan then v_ubah := v_ubah || app.ubah('Pimpinan', nullif(pv.pimpinan, ''), nullif(v_pimpinan, '')); end if;
        if pv.jabatan <> v_jabatan then v_ubah := v_ubah || app.ubah('Jabatan pimpinan', nullif(pv.jabatan, ''), nullif(v_jabatan, '')); end if;
        if pv.npwp <> v_npwp then v_ubah := v_ubah || app.ubah('NPWP', nullif(pv.npwp, ''), nullif(v_npwp, '')); end if;
        if pv.bank <> v_bank then v_ubah := v_ubah || app.ubah('Bank', nullif(pv.bank, ''), nullif(v_bank, '')); end if;
        if pv.rekening <> v_rekening then v_ubah := v_ubah || app.ubah('No. rekening', nullif(pv.rekening, ''), nullif(v_rekening, '')); end if;
        if pv.aktif <> coalesce((p_data->>'aktif')::boolean, pv.aktif) then
          v_ubah := v_ubah || app.ubah('Status', case when pv.aktif then 'Aktif' else 'Tidak aktif' end, case when (p_data->>'aktif')::boolean then 'Aktif' else 'Tidak aktif' end);
        end if;
        update public.penyedia set nama = btrim(p_data->>'nama'), bidang = v_bidang, kota = v_kota, alamat = v_alamat, pimpinan = v_pimpinan,
          jabatan = v_jabatan, npwp = v_npwp, bank = v_bank, rekening = v_rekening, aktif = coalesce((p_data->>'aktif')::boolean, aktif)
        where id = pv.id;
        v_obj_id := pv.id::text; v_obj_label := btrim(p_data->>'nama');
    end case;
    if jsonb_array_length(v_ubah) = 0 then return jsonb_build_object('berubah', 0, 'aktivitas', '[]'::jsonb); end if;
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengubah ' || v_label, v_obj_id, v_obj_label, v_ubah);
  end if;
  return jsonb_build_object('berubah', greatest(jsonb_array_length(v_ubah), 1), 'aktivitas', jsonb_build_array(v_akt));
exception
  when unique_violation then
    if p_jenis = 'penyedia' then
      raise exception 'Penyedia "%" sudah ada', btrim(p_data->>'nama');
    end if;
    raise exception 'Kode atau nama % sudah ada', v_label;
  when check_violation then raise exception 'Isian % tidak valid (periksa format kode, panjang isian, atau warna #RRGGBB)', v_label;
end;
$$;

create or replace function public.impor_referensi(p_jenis text, p_baris jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_label text;
  r jsonb;
  v_no int;
  v_kunci text;
  v_tambah text[] := '{}';
  v_lewat text[] := '{}';
  v_gagal jsonb := '[]'::jsonb;
  v_akt jsonb;
  n int;
begin
  v_saya := app.wajib_izin(case when p_jenis = 'pegawai' then 'referensi.penerima' else 'referensi.kelola' end, 'mengimpor referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' when 'pegawai' then 'pegawai' end;
  if v_label is null then raise exception 'Impor untuk jenis referensi % belum didukung', p_jenis; end if;
  if p_baris is null or jsonb_typeof(p_baris) <> 'array' or jsonb_array_length(p_baris) = 0 then
    raise exception 'Tidak ada baris untuk diimpor';
  end if;
  if jsonb_array_length(p_baris) > 1000 then raise exception 'Maksimal 1.000 baris sekali impor'; end if;

  for r in select value from jsonb_array_elements(p_baris) loop
    v_no := case when r->>'baris' ~ '^\d{1,7}$' then (r->>'baris')::int end;
    v_kunci := null;
    begin
      case p_jenis
        when 'akun' then
          insert into public.akun (kode, uraian) values (btrim(r->>'kode'), btrim(r->>'uraian'))
          on conflict do nothing returning kode into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || btrim(coalesce(r->>'kode', '')); end if;
        when 'unit' then
          insert into public.unit_kerja (kode, nama, penanggung_jawab)
          values (upper(btrim(r->>'kode')), btrim(r->>'nama'), btrim(coalesce(r->>'penanggungJawab', '')))
          on conflict do nothing returning kode into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || upper(btrim(coalesce(r->>'kode', ''))); end if;
        when 'penyedia' then
          insert into public.penyedia (nama, pimpinan, jabatan, alamat, bidang, kota, npwp, bank, rekening)
          values (btrim(r->>'nama'), btrim(coalesce(r->>'pimpinan', '')), btrim(coalesce(r->>'jabatan', '')), btrim(coalesce(r->>'alamat', '')),
                  btrim(coalesce(r->>'bidang', '')), btrim(coalesce(r->>'kota', '')), btrim(coalesce(r->>'npwp', '')),
                  btrim(coalesce(r->>'bank', '')), btrim(coalesce(r->>'rekening', '')))
          on conflict do nothing returning nama into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || btrim(coalesce(r->>'nama', '')); end if;
        when 'pegawai' then
          -- NIP yang sama, atau nama yang sama tanpa NIP pembeda = orang yang sudah ada
          if app.orang_kembar('pegawai', r->>'nama', r->>'nip', null) is null then
            insert into public.penerima (kelompok, nama, nip, status, golongan, jabatan, npwp, bank, rekening)
            values ('pegawai', btrim(r->>'nama'), app.rapikan_nip(r->>'nip'), btrim(coalesce(r->>'status', '')), btrim(coalesce(r->>'golongan', '')),
                    btrim(coalesce(r->>'jabatan', '')), btrim(coalesce(r->>'npwp', '')), btrim(coalesce(r->>'bank', '')), btrim(coalesce(r->>'rekening', '')))
            on conflict do nothing returning nama into v_kunci;
          end if;
          if v_kunci is null then v_lewat := v_lewat || btrim(coalesce(r->>'nama', '')); end if;
      end case;
      if v_kunci is not null then v_tambah := v_tambah || v_kunci; end if;
    exception
      when check_violation or not_null_violation or string_data_right_truncation then
        v_gagal := v_gagal || jsonb_build_object('baris', v_no, 'pesan', 'Isian tidak memenuhi aturan ' || v_label);
    end;
  end loop;

  n := coalesce(array_length(v_tambah, 1), 0);
  if n > 0 then
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengimpor ' || v_label, null, n || ' ' || v_label || ' dari Excel', null,
                       left(array_to_string(v_tambah, ', '), 900));
  end if;
  return jsonb_build_object(
    'ditambah', n,
    'dilewati', to_jsonb(v_lewat),
    'gagal', v_gagal,
    'aktivitas', case when v_akt is null then '[]'::jsonb else jsonb_build_array(v_akt) end
  );
end;
$$;

create or replace function public.hapus_referensi(p_jenis text, p_kode text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_label text;
  v_nama text;
  v_pakai text[] := '{}';
  v_saran text := '';
  n bigint;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin(case when p_jenis in ('pegawai', 'narasumber') then 'referensi.penerima' else 'referensi.kelola' end, 'menghapus referensi');
  v_label := case p_jenis when 'akun' then 'Akun belanja' when 'unit' then 'Unit kerja' when 'penyedia' then 'Penyedia' when 'pegawai' then 'Pegawai' when 'narasumber' then 'Narasumber' when 'dana' then 'Sumber dana' end;
  if v_label is null then raise exception 'Jenis referensi % tidak dikenal', p_jenis; end if;

  case p_jenis
    when 'akun' then
      select uraian into v_nama from public.akun where kode = p_kode and deleted_at is null for update;
      if v_nama is null then raise exception 'Akun % tidak ditemukan', p_kode; end if;
      select count(*) into n from public.pengajuan where akun = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.pok_mak where akun = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' baris Kertas Kerja POK'); end if;

    when 'unit' then
      select nama into v_nama from public.unit_kerja where kode = p_kode and deleted_at is null for update;
      if v_nama is null then raise exception 'Unit % tidak ditemukan', p_kode; end if;
      select count(*) into n from public.pengajuan where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.paket_pengadaan where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' paket pengadaan'); end if;
      select count(*) into n from public.pengguna where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' data pengguna'); end if;
      select count(*) into n from public.aktivitas where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' catatan Riwayat Aktivitas'); end if;

    when 'pegawai', 'narasumber' then
      if p_kode !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception '% tidak ditemukan', v_label;
      end if;
      select nama into v_nama from public.penerima where id = p_kode::uuid and kelompok = p_jenis for update;
      if v_nama is null then raise exception '% tidak ditemukan', v_label; end if;
      select count(*) into n from public.pengajuan_penerima where penerima_id = p_kode::uuid;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      v_saran := ' Ubah statusnya menjadi Tidak aktif agar tidak muncul lagi di formulir.';

    when 'penyedia' then
      if p_kode !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception '% tidak ditemukan', v_label;
      end if;
      select nama into v_nama from public.penyedia where id = p_kode::uuid and kelompok = 'penyedia' and deleted_at is null for update;
      if v_nama is null then raise exception '% tidak ditemukan', v_label; end if;
      select count(*) into n from public.pengajuan where penyedia_id = p_kode::uuid;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.paket_pengadaan where penyedia_id = p_kode::uuid;
      if n > 0 then v_pakai := v_pakai || (n || ' paket pengadaan'); end if;
      v_saran := ' Ubah statusnya menjadi Tidak aktif agar tidak muncul lagi di formulir.';

    when 'dana' then
      if p_kode in ('RM', 'BLU') then
        raise exception 'Sumber dana % dipakai sistem (tabel RM/BLU di seluruh modul) dan tidak bisa dihapus', p_kode;
      end if;
      select nama into v_nama from public.sumber_dana where kode = p_kode and deleted_at is null for update;
      if v_nama is null then raise exception 'Sumber dana % tidak ditemukan', p_kode; end if;
      select count(*) into n from public.pengajuan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.paket_pengadaan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' paket pengadaan'); end if;
      select count(*) into n from public.rekap_pencairan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' rekap pencairan'); end if;
      select count(*) into n from public.rekap_pengesahan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' rekap pengesahan'); end if;
      select count(*) into n from public.akun where dana = p_kode and deleted_at is null;
      if n > 0 then v_pakai := v_pakai || (n || ' akun belanja'); end if;
  end case;

  if coalesce(array_length(v_pakai, 1), 0) > 0 then
    raise exception '% "%" tidak bisa dihapus karena masih dipakai di %.%', v_label, v_nama, array_to_string(v_pakai, ', '), v_saran;
  end if;

  case p_jenis
    when 'akun' then delete from public.akun where kode = p_kode;
    when 'unit' then delete from public.unit_kerja where kode = p_kode;
    when 'penyedia' then delete from public.penyedia where id = p_kode::uuid and kelompok = 'penyedia';
    when 'pegawai', 'narasumber' then delete from public.penerima where id = p_kode::uuid and kelompok = p_jenis;
    when 'dana' then delete from public.sumber_dana where kode = p_kode;
  end case;

  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'menghapus ' || lower(v_label), p_kode, v_nama);
  return jsonb_build_object('aktivitas', jsonb_build_array(v_akt));
exception
  when foreign_key_violation then
    raise exception '% "%" tidak bisa dihapus karena masih dipakai data lain.%', v_label, v_nama, v_saran;
end;
$$;

-- 7. Hak panggil
revoke all on function app.jenis_penerima(text), app.rapikan_nip(text), app.samarkan(text), app.orang_kembar(text, text, text, uuid), app.ringkas_penerima(uuid[]),
  app.json_pengajuan(text), app.periksa_penerima(jsonb, text), app.pasang_penerima(text, jsonb), app.beda_penerima(text, jsonb), app.simpan_orang(text, jsonb, text),
  app.periksa_isi_pengajuan(jsonb, public.pengguna, boolean) from public, anon, authenticated;
revoke all on function public.penerima_dokumen(text), public.buat_pengajuan(jsonb), public.ubah_pengajuan(text, jsonb, text), public.hapus_pengajuan(text, text),
  public.simpan_referensi(text, jsonb, text), public.impor_referensi(text, jsonb), public.hapus_referensi(text, text) from public, anon;
grant execute on function public.penerima_dokumen(text), public.buat_pengajuan(jsonb), public.ubah_pengajuan(text, jsonb, text), public.hapus_pengajuan(text, text),
  public.simpan_referensi(text, jsonb, text), public.impor_referensi(text, jsonb), public.hapus_referensi(text, text) to authenticated;

commit;
