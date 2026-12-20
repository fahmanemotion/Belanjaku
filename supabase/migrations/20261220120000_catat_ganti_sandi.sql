-- OPSIONAL — mencatat "mengganti kata sandi sendiri" di log Aktivitas Belanjaku.
-- Fitur ganti password tetap jalan walau migrasi ini belum dijalankan.
-- Jalankan sekali di Supabase → SQL Editor (atau `supabase db push`).

create or replace function public.catat_ganti_sandi()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saya public.pengguna;
begin
  v_saya := app.wajib_profil();
  return app.catat(v_saya.id, 'Pengguna', 'Pengguna', 'mengganti kata sandi sendiri', v_saya.id::text, v_saya.nama);
end;
$$;

revoke all on function public.catat_ganti_sandi() from public, anon;
grant execute on function public.catat_ganti_sandi() to authenticated;
