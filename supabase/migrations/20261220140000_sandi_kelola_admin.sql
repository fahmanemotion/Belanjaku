-- =====================================================================
-- Kata sandi terbaru setiap pengguna bisa dilihat oleh Administrator (otoritas penuh di Administrator).
--
-- - Disimpan TERENKRIPSI (AES-256-GCM) oleh API server; kuncinya tidak ada di database
--   (diturunkan dari SANDI_ENKRIPSI_KEY / SUPABASE_SECRET_KEY di Environment Variables Vercel).
-- - Hanya service_role (API server, setelah memeriksa Administrator) yang bisa membaca tabel ini.
--   Browser (anon / authenticated) tidak punya akses sama sekali.
-- - Diisi saat Administrator mengatur sandi (diganti_pengguna_pada = null) dan saat pengguna
--   mengganti sandinya sendiri lewat menu akun (diganti_pengguna_pada = waktu ganti).
-- =====================================================================

create table if not exists public.sandi_pengguna (
  pengguna_id           uuid primary key references public.pengguna(id) on delete cascade,
  sandi_terenkripsi     text,
  diatur_oleh           uuid references public.pengguna(id),
  diatur_pada           timestamptz,
  diganti_pengguna_pada timestamptz
);

alter table public.sandi_pengguna enable row level security;
revoke all on table public.sandi_pengguna from public, anon, authenticated;
grant all on table public.sandi_pengguna to service_role;

comment on table public.sandi_pengguna is
  'Sandi yang diatur Administrator (terenkripsi, kunci di server). Hanya API server (service_role).';

-- Catat di Riwayat Aktivitas setiap kali Administrator melihat kata sandi pengguna
create or replace function public.admin_catat_lihat_sandi(p_aktor uuid, p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin public.pengguna;
  l public.pengguna;
begin
  v_admin := app.wajib_admin(p_aktor);
  select * into l from public.pengguna where id = p_id and deleted_at is null;
  if l.id is null then raise exception 'Pengguna tidak ditemukan'; end if;
  return app.catat(v_admin.id, 'Pengguna', 'Pengguna', 'melihat kata sandi', l.id::text, l.nama);
end;
$$;

revoke all on function public.admin_catat_lihat_sandi(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_catat_lihat_sandi(uuid, uuid) to service_role;
