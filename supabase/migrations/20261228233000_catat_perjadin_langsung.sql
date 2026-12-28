-- =====================================================================
-- BELANJAKU v68 — perjalanan dinas (Perjadin) dicatat langsung oleh bendahara
--
-- Izin belanja.langsung (v67) kini mencakup Perjadin selain honorarium, gaji & remunerasi, untuk Bendahara Pengeluaran,
-- Bendahara Pengeluaran Pembantu, dan Operator Pencairan. Kwitansi & Kontrak tetap ditolak. Data tidak berubah.
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor SEBELUM menerbitkan versinya (setelah skrip v67).
-- =====================================================================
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
  if coalesce(p_jenis, '') not in ('Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') then
    raise exception 'Peran % hanya dapat mencatat honorarium, gaji, remunerasi, dan perjadin; belanja lain lewat Pengadaan, Kontrak, atau Operator Pengadaan', v.peran
      using errcode = '42501';
  end if;
  return v;
end;
$function$;
revoke all on function app.wajib_catat(text, text) from public, anon, authenticated;
