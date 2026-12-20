-- =====================================================================
-- DARURAT — atur ulang kata sandi akun Belanjaku langsung dari Supabase.
-- Pakai ini bila Administrator lupa kata sandi dan tidak ada Administrator lain.
-- (Cara lain tanpa menulis kata sandi sendiri: scripts/reset-password-admin.mjs)
--
-- Langkah:
--   1. Supabase Dashboard → project Belanjaku → SQL Editor → New query.
--   2. Tempel query di bawah. Ganti:
--        - email-admin@contoh.ac.id   → email login Administrator
--        - Isi-Sandi-Sementara-1      → kata sandi sementara pilihan Anda
--          (min. 10 karakter, ada huruf besar, huruf kecil, dan angka)
--   3. Klik Run. Harus muncul 1 baris berisi email tersebut.
--   4. Masuk ke Belanjaku dengan email + kata sandi sementara itu.
--      Aplikasi langsung meminta Anda membuat kata sandi baru.
--   5. Hapus query ini dari riwayat SQL Editor (karena memuat kata sandi sementara).
--
-- Tidak bisa masuk sama sekali walau kata sandi benar? Project Supabase gratis otomatis
-- dijeda setelah ±7 hari tidak dipakai: Dashboard → project → Restore project.
-- =====================================================================

update auth.users
set encrypted_password = extensions.crypt('Isi-Sandi-Sementara-1', extensions.gen_salt('bf', 10)),
    raw_app_meta_data  = coalesce(raw_app_meta_data, '{}'::jsonb)
                         || jsonb_build_object(
                              'wajib_ganti_password', true,
                              'password_direset_oleh', 'SQL Editor',
                              'password_direset_pada', now()
                            ),
    updated_at         = now()
where email = 'email-admin@contoh.ac.id'
returning email, updated_at;
