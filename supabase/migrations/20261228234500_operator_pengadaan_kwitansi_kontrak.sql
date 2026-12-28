-- =====================================================================
-- BELANJAKU v69 — Operator Pengadaan hanya mencatat Kwitansi & Kontrak
--
-- Izin belanja.buat     : Kwitansi & Kontrak (Operator Pengadaan, Administrator)
-- Izin belanja.langsung : honorarium, gaji, remunerasi & perjadin (Bendahara Pengeluaran, Bendahara Pengeluaran Pembantu,
--                         Operator Pencairan, Administrator)
-- Sebelumnya belanja.buat berlaku untuk semua jenis, sehingga honor yang sama bisa tercatat dua kali. Data tidak berubah.
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor (setelah skrip v68).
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
  if (v_jenis_langsung and v_langsung) or (not v_jenis_langsung and v_buat) then
    return v;
  end if;
  if v_buat then
    raise exception 'Peran % hanya dapat mencatat Kwitansi dan Kontrak; honorarium, gaji, remunerasi, dan perjadin dicatat bendahara atau Operator Pencairan dari menu Pencairan', v.peran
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
