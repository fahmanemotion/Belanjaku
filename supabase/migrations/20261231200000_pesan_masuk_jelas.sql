-- =====================================================================
-- BELANJAKU v134 — pesan salah di halaman masuk menyebut yang keliru: email atau kata sandi
--
-- Supabase Auth sengaja menjawab sama untuk email maupun kata sandi yang salah. Setelah masuk ditolak, halaman masuk bertanya ke fungsi
-- ini apakah emailnya terdaftar. Inilah satu-satunya fungsi yang boleh dipanggil sebelum masuk, karena itu:
--   * jawabannya hanya ya / tidak; tidak ada nama, peran, atau status akun;
--   * paling banyak 20 pertanyaan per 15 menit dan 100 per 24 jam untuk seluruh aplikasi, supaya tidak dipakai menebak daftar email.
--     Lewat dari itu jawabannya null dan halaman masuk kembali menulis "Email atau kata sandi salah";
--   * yang dicatat hanya waktunya, bukan email yang ditanyakan.
-- Data lama tidak diubah. Aman dijalankan ulang. Jalankan sebelum menerbitkan v134.
-- =====================================================================
begin;

create table if not exists app.cek_email_masuk (
  pada timestamptz not null default clock_timestamp()
);
create index if not exists cek_email_masuk_pada on app.cek_email_masuk (pada);
alter table app.cek_email_masuk enable row level security;
revoke all on table app.cek_email_masuk from public, anon, authenticated;

create or replace function public.periksa_email_masuk(p_email text)
returns boolean language plpgsql volatile security definer set search_path = ''
as $function$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email = '' or length(v_email) > 254 then
    return null;
  end if;
  -- satu per satu, supaya batasnya tidak bisa dilewati dengan banyak panggilan bersamaan
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('belanjaku.periksa_email_masuk'));
  delete from app.cek_email_masuk where pada < clock_timestamp() - interval '24 hours';
  if (select count(*) from app.cek_email_masuk) >= 100
     or (select count(*) from app.cek_email_masuk where pada > clock_timestamp() - interval '15 minutes') >= 20 then
    return null;
  end if;
  insert into app.cek_email_masuk default values;
  return exists (select 1 from public.pengguna where lower(email) = v_email and deleted_at is null);
end;
$function$;

revoke all on function public.periksa_email_masuk(text) from public, anon, authenticated;
grant execute on function public.periksa_email_masuk(text) to anon, authenticated;

commit;

-- Hasilnya harus true
select has_function_privilege('anon', 'public.periksa_email_masuk(text)', 'execute')
   and not has_table_privilege('anon', 'app.cek_email_masuk', 'select') as pesan_masuk_siap;
