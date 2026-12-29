-- =====================================================================
-- v79 — Operator Pengadaan mengerjakan dokumen, PPK & Pejabat Pengadaan memvalidasi
-- ---------------------------------------------------------------------
--   * Operator Pengadaan mengerjakan semua tahap Kwitansi & Kontrak (bagian PPK maupun Pejabat Pengadaan), sumber dana
--     RM maupun BLU. PPK & Pejabat Pengadaan tetap bisa mengerjakannya sendiri seperti biasa.
--   * Tahap akhir (Kwitansi, BAP & BAST / dokumen pembayaran) TIDAK lagi langsung menjadi dokumen belanja. Paket menunggu
--     divalidasi Pejabat Pengadaan dan PPK paket itu (urutannya bebas); setelah keduanya, dokumen belanjanya terbit dan masuk
--     Daftar Pencairan (RM: Daftar Pengesahan).
--   * Dokumen yang keliru dikembalikan dengan catatan, diperbaiki, lalu divalidasi lagi.
-- Paket yang dokumen belanjanya sudah terbit sebelum skrip ini tidak berubah.
-- Aman dijalankan ulang. Bila ada bagian yang tidak cocok, seluruh skrip dibatalkan.
-- =====================================================================
begin;

-- 1. Izin
insert into public.izin_peran (peran, izin) values
  ('Operator Pengadaan', 'pengadaan.ppk'), ('Operator Pengadaan', 'pengadaan.pp'),
  ('Administrator', 'pengadaan.validasi'), ('PPK RM', 'pengadaan.validasi'), ('PPK BLU', 'pengadaan.validasi'),
  ('Pejabat Pengadaan RM', 'pengadaan.validasi'), ('Pejabat Pengadaan BLU', 'pengadaan.validasi')
on conflict do nothing;

-- 2. Kolom validasi: { ppk: {oleh, pada}, pp: {oleh, pada} } atau { kembali: {peran, oleh, pada, catatan} }
alter table public.paket_pengadaan add column if not exists validasi jsonb;
comment on column public.paket_pengadaan.validasi is 'Validasi tahap akhir oleh PPK & Pejabat Pengadaan, atau catatan pengembalian. Kosong = belum divalidasi (atau belanjanya terbit sebelum v79).';

alter table public.paket_pengadaan drop constraint if exists paket_validasi_check;
alter table public.paket_pengadaan add constraint paket_validasi_check check (
  validasi is null or (jsonb_typeof(validasi) = 'object' and not (validasi ?& array['ppk', 'pp'] and pengajuan_id is null)));

-- Tahap akhir boleh belum punya dokumen belanja (menunggu validasi)
alter table public.paket_pengadaan drop constraint if exists paket_tahap_lengkap;
alter table public.paket_pengadaan add constraint paket_tahap_lengkap check (
  case when alur = 'Kontrak' then
    kontrak ? 'nd'
    and (tahap < 2 or (kontrak ? 'undangan' and pp_id is not null and penyedia_id is not null))
    and (tahap < 3 or kontrak ? 'penawaran')
    and (tahap < 4 or kontrak ? 'evaluasi')
    and (tahap < 5 or kontrak ? 'spk')
    and (tahap < 6 or kontrak ? 'terima')
    and (tahap = 7 or pengajuan_id is null)
    and (tahap < 7 or (kontrak ? 'bayar' and arsip is not null))
  else
    (tahap < 2 or (pp_id is not null and penyedia_id is not null and sp_nomor is not null and sp_tanggal is not null and sp_batas_hari is not null))
    and (tahap < 3 or (nota_tanggal is not null and ppn_beli is not null))
    and (tahap = 4 or pengajuan_id is null)
    and (tahap < 4 or (kw_nomor is not null and kw_tanggal is not null and bap_nomor is not null and bap_tanggal is not null
                       and bast_nomor is not null and bast_tanggal is not null and arsip is not null))
  end);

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
  p.kontrak,
  p.validasi
from public.paket_pengadaan p
where p.deleted_at is null;

-- 3. Fungsi bantu
-- Yang boleh menjalankan tahap: pejabat paket itu sendiri, Operator Pengadaan (mengerjakan dokumennya), atau Administrator
create or replace function app.wajib_pejabat_paket(v_saya public.pengguna, p_pejabat uuid, p_label text, p_aksi text, p_id text)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if v_saya.peran in ('Administrator', 'Operator Pengadaan') or v_saya.id = p_pejabat then return; end if;
  raise exception 'Hanya % (% paket ini) atau Operator Pengadaan yang dapat % %',
    coalesce((select nama from public.pengguna where id = p_pejabat), '-'), p_label, p_aksi, p_id using errcode = '42501';
end;
$$;

-- Setelah divalidasi lengkap, Operator Pengadaan tidak bisa lagi mengubah / membatalkan dokumennya
create or replace function app.cegah_operator_tervalidasi(v_saya public.pengguna, p public.paket_pengadaan)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if v_saya.peran = 'Operator Pengadaan' and p.pengajuan_id is not null then
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. Minta PPK membatalkan tahap akhirnya bila ada yang harus diperbaiki.',
      p.id, p.pengajuan_id using errcode = '42501';
  end if;
end;
$$;

-- Validasi setelah dokumen tahap akhir diubah: perubahan oleh PPK paket itu sendiri tidak menghapus validasi yang sudah ada;
-- perubahan oleh Operator / Administrator, atau perbaikan setelah dikembalikan, harus divalidasi ulang.
create or replace function app.validasi_setelah_ubah(v_saya public.pengguna, p public.paket_pengadaan)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case
    when p.pengajuan_id is not null then p.validasi
    when v_saya.id = p.ppk_id and not coalesce(p.validasi ? 'kembali', false) then p.validasi
  end
$$;

-- Catatan pengembalian: siapa, sebagai apa, kapan, dan apa yang harus diperbaiki
create or replace function app.catatan_kembali(v_saya public.pengguna, p public.paket_pengadaan, p_catatan text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('kembali', jsonb_build_object(
    'peran', case v_saya.id when p.ppk_id then 'PPK' when p.pp_id then 'Pejabat Pengadaan' else v_saya.peran end,
    'oleh', v_saya.id, 'pada', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS'), 'catatan', p_catatan))
$$;

-- Validasi setelah tahap akhir dibatalkan: validasinya hilang; alasan dari pejabat menjadi catatan untuk operator,
-- pembatalan oleh operator sendiri mempertahankan catatan yang sedang dikerjakan.
create or replace function app.validasi_setelah_batal(v_saya public.pengguna, p public.paket_pengadaan, p_alasan text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case
    when v_saya.peran <> 'Operator Pengadaan' then app.catatan_kembali(v_saya, p, p_alasan)
    when p.validasi ? 'kembali' then jsonb_build_object('kembali', p.validasi->'kembali')
  end
$$;

-- Dokumen belanja dari paket yang sudah divalidasi lengkap (dulu dibuat saat Kwitansi / dokumen pembayaran terbit)
create or replace function app.terbitkan_belanja_paket(v_saya public.pengguna, p public.paket_pengadaan)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_kontrak boolean := p.alur = 'Kontrak';
  v_nomor text := case when v_kontrak then p.kontrak->'spk'->>'nomor' else p.kw_nomor end;
  v_tanggal date := case when v_kontrak then (p.kontrak->'bayar'->>'bapTanggal')::date else p.kw_tanggal end;
  v_total bigint := app.total_ppn(app.jumlah_item(p.item, 'harga'), case when v_kontrak then p.ppn else p.ppn_beli end);
  v_tahun smallint := app.tahun_ini();
  v_blj text;
begin
  perform app.periksa_isi_pengajuan(jsonb_build_object('uraian', p.pekerjaan, 'jenisDokumen', p.alur, 'noDokumen', v_nomor,
    'penyediaId', p.penyedia_id, 'unit', p.unit, 'dana', p.dana, 'mak', p.mak, 'nilai', v_total, 'tanggal', v_tanggal), v_saya, true);
  v_blj := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
  insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, unit, dana, mak, nilai, tanggal, dibuat_oleh)
  values (v_blj, p.pekerjaan, p.alur, v_nomor, p.penyedia_id, p.unit, p.dana, p.mak, v_total, v_tanggal, p.ppk_id);
  return v_blj;
end;
$$;

-- 4. Validasi: satu paket atau beberapa sekaligus (semua berhasil, atau tidak ada yang berubah)
create or replace function public.validasi_paket(p_ids text[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  v_ids text[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null);
  v_ada int := 0;
  v_bagian text[];
  v_val jsonb;
  v_blj text;
  v_tujuan text;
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
    v_tujuan := case when p.dana = 'RM' then 'Daftar Pengesahan' else 'Daftar Pencairan' end;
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
      case when v_blj is not null then 'Validasi lengkap · masuk ' || v_tujuan || ' sebagai ' || v_blj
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
$$;

-- 5. Kembalikan untuk diperbaiki (belum masuk Pencairan). Setelah masuk, PPK memakai "Batalkan" seperti biasa.
create or replace function public.kembalikan_paket(p_id text, p_catatan text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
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
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. PPK dapat membatalkan tahap akhirnya selama belum dicairkan.', p_id, p.pengajuan_id;
  end if;
  if coalesce(p.validasi ? 'kembali', false) then raise exception 'Paket % sudah dikembalikan dan sedang diperbaiki', p_id; end if;
  update public.paket_pengadaan set validasi = app.catatan_kembali(v_saya, p, v_catatan) where id = p_id;
  v_akt := app.catat(v_saya.id, 'Status', 'Pengadaan', 'mengembalikan dokumen untuk diperbaiki', p_id, p.pekerjaan, null, v_catatan, p.unit);
  return jsonb_build_object('paket', app.json_paket(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

revoke all on function
  app.cegah_operator_tervalidasi(public.pengguna, public.paket_pengadaan), app.validasi_setelah_ubah(public.pengguna, public.paket_pengadaan),
  app.catatan_kembali(public.pengguna, public.paket_pengadaan, text), app.validasi_setelah_batal(public.pengguna, public.paket_pengadaan, text),
  app.terbitkan_belanja_paket(public.pengguna, public.paket_pengadaan)
from public, anon, authenticated;
revoke all on function public.validasi_paket(text[]), public.kembalikan_paket(text, text) from public, anon;
grant execute on function public.validasi_paket(text[]), public.kembalikan_paket(text, text) to authenticated;

-- 6. Pasang di fungsi yang sudah ada: hanya bagian di bawah ini yang diganti;
--    bila satu bagian tidak ditemukan tepat satu kali, seluruh skrip dibatalkan.
do $pasang$
declare
  r record;
  d text;
begin
  for r in
    select * from (values
      -- Nota Dinas: operator boleh mengganti PPK penanda tangan (PPK tetap hanya dirinya sendiri)
      (1, 'app.simpan_nota_dinas_inti(text, jsonb, text)'::regprocedure,
       $l$if v_saya.peran <> 'Administrator' then v_ppk := p.ppk_id; end if;$l$,
       $b$if v_saya.peran in ('PPK RM', 'PPK BLU') then v_ppk := p.ppk_id; end if;$b$),

      -- Kwitansi: dokumen belanja baru dibuat setelah divalidasi
      (2, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$  if not v_baru then
    select * into k from$l$,
       $b$  perform app.cegah_operator_tervalidasi(v_saya, p);
  if not v_baru then
    select * into k from$b$),
      (3, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$    v_blj := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
    insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, unit, dana, mak, nilai, tanggal, dibuat_oleh)
    values (v_blj, p.pekerjaan, 'Kwitansi', v_kw_nomor, p.penyedia_id, p.unit, p.dana, p.mak, v_total, v_kw_tanggal, v_saya.id);
$l$,
       $b$    -- v79: dokumen belanjanya terbit setelah divalidasi PPK & Pejabat Pengadaan (public.validasi_paket)
$b$),
      (4, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$      pengajuan_id = v_blj, arsip = v_arsip$l$,
       $b$      pengajuan_id = null, validasi = null, arsip = v_arsip$b$),
      (5, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$ || ' · masuk Daftar Pencairan sebagai ' || v_blj, p.unit);
    v_akt := v_akt || app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja dari paket ' || p_id, v_blj, p.pekerjaan, null,
      'Kwitansi · ' || app.rupiah(v_total) || ' · MAK ' || p.mak, p.unit);$l$,
       $b$ || ' · menunggu validasi Pejabat Pengadaan & PPK', p.unit);$b$),
      (6, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$'paket', app.json_paket(p_id), 'pengajuan', app.json_pengajuan(v_blj), 'aktivitas', v_akt);$l$,
       $b$'paket', app.json_paket(p_id), /* menunggu validasi */ 'aktivitas', v_akt);$b$),
      (7, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$  if jsonb_array_length(v_ubah) = 0 then$l$,
       $b$  if p.validasi ? 'kembali' then v_ubah := v_ubah || app.ubah('Validasi', 'dikembalikan', 'diajukan ulang'); end if;
  if jsonb_array_length(v_ubah) = 0 then$b$),
      (8, 'public.simpan_kwitansi(text, jsonb)'::regprocedure,
       $l$bap_centang = v_centang, arsip = v_arsip
  where id = p_id;$l$,
       $b$bap_centang = v_centang, arsip = v_arsip,
    validasi = app.validasi_setelah_ubah(v_saya, p)
  where id = p_id;$b$),

      -- Kontrak: sama untuk dokumen pembayaran (tahap 7)
      (9, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       $l$    if not v_baru then
      select * into kj from$l$,
       $b$    perform app.cegah_operator_tervalidasi(v_saya, p);
    if not v_baru then
      select * into kj from$b$),
      (10, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       $l$      v_blj := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
      insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, unit, dana, mak, nilai, tanggal, dibuat_oleh)
      values (v_blj, p.pekerjaan, 'Kontrak', p.kontrak->'spk'->>'nomor', p.penyedia_id, p.unit, p.dana, p.mak, v_total, d3, v_saya.id);
$l$,
       $b$      -- v79: dokumen belanjanya terbit setelah divalidasi PPK & Pejabat Pengadaan (public.validasi_paket)
$b$),
      (11, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       $l$pengajuan_id = v_blj, arsip = v_arsip$l$,
       $b$pengajuan_id = null, validasi = case when p_tahap = 7 then null else validasi end, arsip = v_arsip$b$),
      (12, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       $l$case when v_blj is null then '' else ' · masuk Daftar Pencairan sebagai ' || v_blj end$l$,
       $b$case when p_tahap = 7 then ' · menunggu validasi Pejabat Pengadaan & PPK' else '' end$b$),
      (13, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       $l$  if jsonb_array_length(v_ubah) > 0 then
    update public.paket_pengadaan$l$,
       $b$  if p_tahap = 7 and p.validasi ? 'kembali' then v_ubah := v_ubah || app.ubah('Validasi', 'dikembalikan', 'diajukan ulang'); end if;
  if jsonb_array_length(v_ubah) > 0 then
    update public.paket_pengadaan$b$),
      (14, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       $l$kontrak = kontrak || jsonb_build_object(v_kunci, v_isi), arsip = v_arsip$l$,
       $b$kontrak = kontrak || jsonb_build_object(v_kunci, v_isi), arsip = v_arsip,
      validasi = case when p_tahap = 7 then app.validasi_setelah_ubah(v_saya, p) else validasi end$b$),

      -- Batalkan tahap akhir: bisa sebelum ada dokumen belanja; alasannya menjadi catatan untuk yang memperbaiki
      (15, 'public.batal_tahap_paket(text, text)'::regprocedure,
       $l$  select * into k from public.pengajuan$l$,
       $b$  perform app.cegah_operator_tervalidasi(v_saya, p);
  select * into k from public.pengajuan$b$),
      (16, 'public.batal_tahap_paket(text, text)'::regprocedure,
       $l$  update public.paket_pengadaan set tahap = 3, pengajuan_id = null, arsip = null where id = p_id;$l$,
       $b$  update public.paket_pengadaan set tahap = 3, pengajuan_id = null, arsip = null, validasi = app.validasi_setelah_batal(v_saya, p, v_alasan) where id = p_id;
  if k.id is null then
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membatalkan kwitansi, BAP & BAST', p_id, p.pekerjaan, null, v_alasan, p.unit);
    return jsonb_build_object('paket', app.json_paket(p_id), 'aktivitas', v_akt);
  end if;$b$),
      (17, 'app.batal_tahap_kontrak(public.pengguna, public.paket_pengadaan, text)'::regprocedure,
       $l$  select * into k from public.pengajuan$l$,
       $b$  perform app.cegah_operator_tervalidasi(v_saya, p);
  select * into k from public.pengajuan$b$),
      (18, 'app.batal_tahap_kontrak(public.pengguna, public.paket_pengadaan, text)'::regprocedure,
       $l$  update public.paket_pengadaan set tahap = 6, pengajuan_id = null, arsip = null where id = p.id;$l$,
       $b$  update public.paket_pengadaan set tahap = 6, pengajuan_id = null, arsip = null, validasi = app.validasi_setelah_batal(v_saya, p, v_alasan) where id = p.id;
  if k.id is null then
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'membatalkan ' || v_nama, p.id, p.pekerjaan, null, v_alasan, p.unit);
    return jsonb_build_object('paket', app.json_paket(p.id), 'aktivitas', v_akt);
  end if;$b$)
    ) as t(no, fungsi, lama, baru)
    order by no
  loop
    d := pg_get_functiondef(r.fungsi);
    if position(r.baru in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, r.lama, ''))) / length(r.lama) <> 1 then
      raise exception 'Bagian % (%) tidak ditemukan tepat satu kali — tidak ada yang diubah', r.no, r.fungsi;
    end if;
    execute replace(d, r.lama, r.baru);
  end loop;
end
$pasang$;

commit;
