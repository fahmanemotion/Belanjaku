-- =====================================================================
-- BELANJAKU v67 — honorarium, gaji & remunerasi dicatat langsung oleh bendahara
--
-- Honorarium mengajar dan honor lain, gaji tenaga BLU, serta remunerasi tidak melewati pengadaan. Bendahara Pengeluaran,
-- Bendahara Pengeluaran Pembantu, dan Operator Pencairan mencatatnya langsung dari menu Pencairan (izin belanja.langsung).
-- Izin ini hanya berlaku untuk ketiga jenis itu; dokumen lain tetap memerlukan izin belanja.buat atau paket pengadaan.
-- Jenis dokumen baru: Remunerasi. Data yang sudah ada tidak berubah.
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor SEBELUM menerbitkan versinya.
-- =====================================================================

-- 1. Jenis dokumen Remunerasi
alter table public.pengajuan drop constraint if exists pengajuan_jenis_dokumen_check;
alter table public.pengajuan add constraint pengajuan_jenis_dokumen_check
  check (jenis_dokumen = any (array['Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Remunerasi', 'Perjadin']));

-- 2. Izin mencatat langsung
insert into public.izin_peran (peran, izin) values
  ('Administrator', 'belanja.langsung'),
  ('Bendahara Pengeluaran', 'belanja.langsung'),
  ('Bendahara Pengeluaran Pembantu', 'belanja.langsung'),
  ('Operator Pencairan', 'belanja.langsung')
on conflict do nothing;

-- 3. Penjaga: belanja.buat untuk semua jenis, belanja.langsung hanya untuk honorarium, gaji & remunerasi
create or replace function app.wajib_catat(p_jenis text, p_aksi text)
returns public.pengguna language plpgsql stable security definer set search_path = ''
as $function$
declare v public.pengguna;
begin
  v := app.wajib_profil();
  if exists (select 1 from public.izin_peran i where i.peran = v.peran and i.izin = 'belanja.buat') then
    return v;
  end if;
  if not exists (select 1 from public.izin_peran i where i.peran = v.peran and i.izin = 'belanja.langsung') then
    raise exception 'Peran % tidak berwenang %', v.peran, p_aksi using errcode = '42501';
  end if;
  if coalesce(p_jenis, '') not in ('Honorarium', 'Gaji', 'Remunerasi') then
    raise exception 'Peran % hanya dapat mencatat honorarium, gaji, dan remunerasi; belanja lain lewat Pengadaan, Kontrak, atau Operator Pengadaan', v.peran
      using errcode = '42501';
  end if;
  return v;
end;
$function$;
revoke all on function app.wajib_catat(text, text) from public, anon, authenticated;

-- 4. Pemeriksaan isi: jenis Remunerasi dikenal (selebihnya sama dengan v62)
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
  if coalesce(p->>'jenisDokumen', '') not in ('Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') then raise exception 'Jenis dokumen tidak dikenal'; end if;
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

-- 5. Catat, ubah, hapus: memakai penjaga di atas (selebihnya sama)
create or replace function public.buat_pengajuan(p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_tahun smallint := app.tahun_ini();
  v_id text;
  v_akt jsonb;
begin
  v_saya := app.wajib_catat(p_data->>'jenisDokumen', 'mencatat dokumen belanja');
  perform app.periksa_isi_pengajuan(p_data, v_saya);
  v_id := 'BLJ-' || v_tahun || '-' || lpad(app.nomor_berikut('pengajuan', v_tahun)::text, 4, '0');
  insert into public.pengajuan (id, uraian, jenis_dokumen, no_dokumen, penyedia_id, unit, dana, mak, nilai, tanggal, dibuat_oleh)
  values (v_id, btrim(p_data->>'uraian'), p_data->>'jenisDokumen', btrim(p_data->>'noDokumen'), (p_data->>'penyediaId')::uuid,
          p_data->>'unit', p_data->>'dana', btrim(p_data->>'mak'), (p_data->>'nilai')::bigint, (p_data->>'tanggal')::date, v_saya.id);
  v_akt := app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja', v_id, btrim(p_data->>'uraian'), null,
                     (p_data->>'jenisDokumen') || ' · ' || app.rupiah((p_data->>'nilai')::bigint) || ' · MAK ' || btrim(p_data->>'mak'),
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
  v_peny_lama text; v_peny_baru text;
  v_unit_lama text; v_unit_baru text;
  v_akun_baru text := right(btrim(p_data->>'mak'), 6);
begin
  -- jenis lama maupun jenis barunya harus boleh dicatat peran ini
  v_saya := app.wajib_catat((select x.jenis_dokumen from public.pengajuan x where x.id = p_id), 'mengubah dokumen belanja');
  v_saya := app.wajib_catat(p_data->>'jenisDokumen', 'mengubah dokumen belanja');
  k := app.wajib_pemilik(p_id, v_saya, 'mengubah atau menghapus');
  perform app.periksa_isi_pengajuan(p_data, v_saya);

  select nama into v_peny_lama from public.penyedia where id = k.penyedia_id;
  select nama into v_peny_baru from public.penyedia where id = (p_data->>'penyediaId')::uuid;
  select nama into v_unit_lama from public.unit_kerja where kode = k.unit;
  select nama into v_unit_baru from public.unit_kerja where kode = p_data->>'unit';

  if k.uraian <> btrim(p_data->>'uraian') then v_ubah := v_ubah || app.ubah('Uraian', k.uraian, btrim(p_data->>'uraian')); end if;
  if k.jenis_dokumen <> p_data->>'jenisDokumen' then v_ubah := v_ubah || app.ubah('Jenis dokumen', k.jenis_dokumen, p_data->>'jenisDokumen'); end if;
  if k.no_dokumen <> btrim(p_data->>'noDokumen') then v_ubah := v_ubah || app.ubah('No. dokumen', k.no_dokumen, btrim(p_data->>'noDokumen')); end if;
  if k.penyedia_id <> (p_data->>'penyediaId')::uuid then v_ubah := v_ubah || app.ubah('Penyedia', v_peny_lama, v_peny_baru); end if;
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
    penyedia_id = (p_data->>'penyediaId')::uuid, unit = p_data->>'unit', dana = p_data->>'dana', mak = btrim(p_data->>'mak'),
    nilai = (p_data->>'nilai')::bigint, tanggal = (p_data->>'tanggal')::date
  where id = p_id;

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
      app.ubah('Penyedia', (select nama from public.penyedia where id = k.penyedia_id), 'dihapus'),
      app.ubah('MAK', k.mak, 'dihapus'),
      app.ubah('Akun', k.akun || ' ' || coalesce((select uraian from public.akun where kode = k.akun), '-'), 'dihapus'),
      app.ubah('Nilai', app.rupiah(k.nilai), 'dihapus')
    ),
    p_alasan, k.unit);
  return jsonb_build_object('aktivitas', jsonb_build_array(v_akt));
end;
$$;
