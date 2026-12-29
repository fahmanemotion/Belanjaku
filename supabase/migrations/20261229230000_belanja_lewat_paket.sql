-- =====================================================================
-- BELANJAKU v83 — Kwitansi & SPK baru selalu lewat paket dan validasi
--
-- Sebelumnya Operator Pengadaan & Administrator bisa mencatat Kwitansi/Kontrak langsung (Catat Belanja), tanpa tahap dan tanpa
-- validasi PPK & Pejabat Pengadaan. Mulai v83 pencatatan langsung hanya untuk honorarium, gaji, remunerasi & perjadin.
--   * Dokumen dari paket (simpan_kwitansi / simpan_tahap_kontrak lalu validasi_paket) tidak terpengaruh.
--   * Kwitansi/Kontrak lama yang dulu dicatat langsung tetap ada dan masih bisa diubah / dihapus pencatatnya selama belum dicairkan.
-- Hanya mengganti satu fungsi pemeriksa; data dan izin tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip v80).
-- =====================================================================
create or replace function app.wajib_catat(p_jenis text, p_aksi text)
returns public.pengguna language plpgsql stable security definer set search_path = ''
as $function$
declare
  v public.pengguna;
  v_buat boolean;
  v_langsung boolean;
  v_jenis_langsung boolean := coalesce(p_jenis, '') in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin');
begin
  v := app.wajib_profil();
  v_buat := exists (select 1 from public.izin_peran i where i.peran = v.peran and i.izin = 'belanja.buat');
  v_langsung := exists (select 1 from public.izin_peran i where i.peran = v.peran and i.izin = 'belanja.langsung');
  -- v83: dokumen baru selain keempat jenis itu hanya terbit dari paket yang sudah divalidasi
  if not v_jenis_langsung and v_buat and p_aksi = 'mencatat dokumen belanja' then
    raise exception 'Kwitansi dan SPK dibuat lewat tahapannya (menu Belanja: Buat Kwitansi, Buat SPK, atau Isian Cepat) supaya divalidasi PPK dan Pejabat Pengadaan. Muat ulang halaman bila tombol itu belum tampil.'
      using errcode = '42501';
  end if;
  if (v_jenis_langsung and v_langsung) or (not v_jenis_langsung and v_buat) then
    return v;
  end if;
  if v_buat then
    raise exception 'Peran % tidak mencatat honorarium, gaji, remunerasi, dan perjadin; keempatnya dicatat bendahara atau Operator Pencairan dari menu Pencairan', v.peran
      using errcode = '42501';
  end if;
  if v_langsung then
    raise exception 'Peran % hanya dapat mencatat honorarium, gaji, remunerasi, dan perjadin; belanja lain lewat Pengadaan, Kontrak, atau Operator Pengadaan', v.peran
      using errcode = '42501';
  end if;
  raise exception 'Peran % tidak berwenang %', v.peran, p_aksi using errcode = '42501';
end;
$function$;
revoke all on function app.wajib_catat(text, text) from public, anon, authenticated;
