-- =====================================================================
-- BELANJAKU v96 — Invoice dan daftar Penerima
--
-- 1. Jenis dokumen baru: Invoice (tagihan listrik, air, internet, dan sejenisnya). Dicatat bendahara / Operator Pencairan langsung
--    dari menu Pencairan seperti honorarium & perjadin (izin belanja.langsung): tanpa paket, tanpa validasi PPK & Pejabat Pengadaan.
--    MAK-nya tetap harus ada di FA Detail. Penyedianya dari Referensi, tab Penyedia.
-- 2. Referensi, tab Penerima: penerima honorarium, gaji, remunerasi & perjadin dipisah dari Penyedia (kolom penyedia.kelompok).
--    "Daftar nominatif pegawai" dan "Narasumber perorangan" dipindahkan ke sana; dokumen lama tetap menunjuk data yang sama.
-- 3. Izin baru referensi.penerima: Administrator, kedua bendahara, dan Operator Pencairan menambah / mengubah / menghapus Penerima.
--    Referensi lain (akun, unit kerja, penyedia, sumber dana, KPA & DIPA) tetap hanya Administrator.
--
-- Dokumen belanja, paket, pencairan, dan pengesahan tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230180000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- 1. Kelompok: penyedia (badan usaha) atau penerima (orang / daftar nominatif). Nama tetap tidak boleh kembar di kedua kelompok.
alter table public.penyedia add column if not exists kelompok text not null default 'penyedia';
alter table public.penyedia drop constraint if exists penyedia_kelompok_check;
alter table public.penyedia add constraint penyedia_kelompok_check check (kelompok in ('penyedia', 'penerima'));
comment on column public.penyedia.kelompok is 'penyedia = badan usaha (Kwitansi, SPK, Invoice); penerima = orang / daftar nominatif (honorarium, gaji, remunerasi, perjadin)';
update public.penyedia set kelompok = 'penerima'
where kelompok = 'penyedia' and lower(btrim(nama)) in ('daftar nominatif pegawai', 'narasumber perorangan')
  and not exists (select 1 from public.paket_pengadaan k where k.penyedia_id = penyedia.id);

-- 2. Jenis dokumen Invoice
alter table public.pengajuan drop constraint if exists pengajuan_jenis_dokumen_check;
alter table public.pengajuan add constraint pengajuan_jenis_dokumen_check
  check (jenis_dokumen = any (array['Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice']));

-- 3. Izin mengelola daftar Penerima
insert into public.izin_peran (peran, izin) values
  ('Administrator', 'referensi.penerima'),
  ('Bendahara Pengeluaran', 'referensi.penerima'),
  ('Bendahara Pengeluaran Pembantu', 'referensi.penerima'),
  ('Operator Pencairan', 'referensi.penerima')
on conflict do nothing;

-- 4. Siapa boleh mencatat: Invoice masuk jenis yang dicatat langsung
create or replace function app.wajib_catat(p_jenis text, p_aksi text)
returns public.pengguna language plpgsql stable security definer set search_path = ''
as $function$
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
    raise exception 'Kwitansi dan SPK dibuat lewat tahapannya (menu Belanja: Buat Kwitansi, Buat SPK, atau Isian Cepat) supaya divalidasi PPK dan Pejabat Pengadaan. Muat ulang halaman bila tombol itu belum tampil.'
      using errcode = '42501';
  end if;
  if (v_jenis_langsung and v_langsung) or (not v_jenis_langsung and v_buat) then
    return v;
  end if;
  if v_buat then
    raise exception 'Peran % tidak mencatat honorarium, gaji, remunerasi, perjadin, dan invoice; semuanya dicatat bendahara atau Operator Pencairan dari menu Pencairan', v.peran
      using errcode = '42501';
  end if;
  if v_langsung then
    raise exception 'Peran % hanya dapat mencatat honorarium, gaji, remunerasi, perjadin, dan invoice; belanja lain lewat Pengadaan, Kontrak, atau Operator Pengadaan', v.peran
      using errcode = '42501';
  end if;
  raise exception 'Peran % tidak berwenang %', v.peran, p_aksi using errcode = '42501';
end;
$function$;

-- 5. Pemeriksaan isi: Invoice dikenal; penerima & penyedia dari daftar yang benar
create or replace function app.periksa_isi_pengajuan(p jsonb, v_profil public.pengguna, p_mak_bebas boolean)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mak text := btrim(coalesce(p->>'mak', ''));
  v_dana text := p->>'dana';
  v_nilai numeric;
  v_kelompok text;
begin
  if length(btrim(coalesce(p->>'uraian', ''))) < 3 then raise exception 'Uraian kegiatan minimal 3 karakter'; end if;
  if coalesce(p->>'jenisDokumen', '') not in ('Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Remunerasi', 'Perjadin', 'Invoice') then raise exception 'Jenis dokumen tidak dikenal'; end if;
  if length(btrim(coalesce(p->>'noDokumen', ''))) = 0 then raise exception 'Nomor dokumen wajib diisi'; end if;
  select x.kelompok into v_kelompok from public.penyedia x where x.id = (p->>'penyediaId')::uuid and x.aktif and x.deleted_at is null;
  if v_kelompok is null then
    raise exception '% tidak ditemukan atau tidak aktif', case when p->>'jenisDokumen' in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') then 'Penerima' else 'Penyedia' end;
  end if;
  -- v96: penerima honorarium, gaji, remunerasi & perjadin dan penyedia invoice diambil dari daftarnya masing-masing
  if p->>'jenisDokumen' in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') and v_kelompok <> 'penerima' then
    raise exception 'Penerima % dipilih dari Referensi, tab Penerima', lower(p->>'jenisDokumen');
  end if;
  if p->>'jenisDokumen' = 'Invoice' and v_kelompok <> 'penyedia' then
    raise exception 'Penyedia invoice dipilih dari Referensi, tab Penyedia';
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

-- 6. Referensi: tab Penerima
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
  v_saya := app.wajib_izin(case when p_jenis = 'penerima' then 'referensi.penerima' else 'referensi.kelola' end, 'mengubah referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' when 'penerima' then 'penerima' when 'dana' then 'sumber dana' end;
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
      when 'penerima' then
        insert into public.penyedia (kelompok, nama, bidang, npwp, bank, rekening)
        values ('penerima', btrim(p_data->>'nama'), v_bidang, v_npwp, v_bank, v_rekening)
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
      when 'penerima' then
        select * into pv from public.penyedia where id = p_kode::uuid and kelompok = 'penerima' and deleted_at is null for update;
        if pv.id is null then raise exception 'Penerima tidak ditemukan'; end if;
        if pv.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', pv.nama, btrim(p_data->>'nama')); end if;
        if pv.bidang <> v_bidang then v_ubah := v_ubah || app.ubah('Keterangan', nullif(pv.bidang, ''), nullif(v_bidang, '')); end if;
        if pv.npwp <> v_npwp then v_ubah := v_ubah || app.ubah('NPWP', nullif(pv.npwp, ''), nullif(v_npwp, '')); end if;
        if pv.bank <> v_bank then v_ubah := v_ubah || app.ubah('Bank', nullif(pv.bank, ''), nullif(v_bank, '')); end if;
        if pv.rekening <> v_rekening then v_ubah := v_ubah || app.ubah('No. rekening', nullif(pv.rekening, ''), nullif(v_rekening, '')); end if;
        if pv.aktif <> coalesce((p_data->>'aktif')::boolean, pv.aktif) then
          v_ubah := v_ubah || app.ubah('Status', case when pv.aktif then 'Aktif' else 'Tidak aktif' end, case when (p_data->>'aktif')::boolean then 'Aktif' else 'Tidak aktif' end);
        end if;
        update public.penyedia set nama = btrim(p_data->>'nama'), bidang = v_bidang, npwp = v_npwp, bank = v_bank, rekening = v_rekening,
          aktif = coalesce((p_data->>'aktif')::boolean, aktif)
        where id = pv.id;
        v_obj_id := pv.id::text; v_obj_label := btrim(p_data->>'nama');
    end case;
    if jsonb_array_length(v_ubah) = 0 then return jsonb_build_object('berubah', 0, 'aktivitas', '[]'::jsonb); end if;
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengubah ' || v_label, v_obj_id, v_obj_label, v_ubah);
  end if;
  return jsonb_build_object('berubah', greatest(jsonb_array_length(v_ubah), 1), 'aktivitas', jsonb_build_array(v_akt));
exception
  when unique_violation then
    if p_jenis in ('penyedia', 'penerima') then
      raise exception 'Nama "%" sudah ada di Referensi (tab Penyedia atau Penerima)', btrim(p_data->>'nama');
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
  v_saya := app.wajib_izin(case when p_jenis = 'penerima' then 'referensi.penerima' else 'referensi.kelola' end, 'mengimpor referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' when 'penerima' then 'penerima' end;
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
        when 'penerima' then
          insert into public.penyedia (kelompok, nama, bidang, npwp, bank, rekening)
          values ('penerima', btrim(r->>'nama'), btrim(coalesce(r->>'bidang', '')), btrim(coalesce(r->>'npwp', '')),
                  btrim(coalesce(r->>'bank', '')), btrim(coalesce(r->>'rekening', '')))
          on conflict do nothing returning nama into v_kunci;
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
  v_saya := app.wajib_izin(case when p_jenis = 'penerima' then 'referensi.penerima' else 'referensi.kelola' end, 'menghapus referensi');
  v_label := case p_jenis when 'akun' then 'Akun belanja' when 'unit' then 'Unit kerja' when 'penyedia' then 'Penyedia' when 'penerima' then 'Penerima' when 'dana' then 'Sumber dana' end;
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

    when 'penyedia', 'penerima' then
      if p_kode !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception '% tidak ditemukan', v_label;
      end if;
      select nama into v_nama from public.penyedia where id = p_kode::uuid and kelompok = p_jenis and deleted_at is null for update;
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
    when 'penyedia', 'penerima' then delete from public.penyedia where id = p_kode::uuid and kelompok = p_jenis;
    when 'dana' then delete from public.sumber_dana where kode = p_kode;
  end case;

  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'menghapus ' || lower(v_label), p_kode, v_nama);
  return jsonb_build_object('aktivitas', jsonb_build_array(v_akt));
exception
  when foreign_key_violation then
    raise exception '% "%" tidak bisa dihapus karena masih dipakai data lain.%', v_label, v_nama, v_saran;
end;
$$;

-- 7. Hak panggil tetap seperti semula
revoke all on function app.wajib_catat(text, text) from public, anon, authenticated;
revoke all on function app.periksa_isi_pengajuan(jsonb, public.pengguna, boolean) from public, anon, authenticated;
revoke all on function public.simpan_referensi(text, jsonb, text), public.impor_referensi(text, jsonb), public.hapus_referensi(text, text) from public, anon;
grant execute on function public.simpan_referensi(text, jsonb, text), public.impor_referensi(text, jsonb), public.hapus_referensi(text, text) to authenticated;

commit;
