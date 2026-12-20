#!/usr/bin/env node
/**
 * DARURAT — reset password akun Belanjaku tanpa harus login ke aplikasi.
 * Dipakai saat password admin lupa (atau semua admin terkunci).
 *
 * Jalankan dari folder project (butuh Node 20.6+):
 *
 *   # 1) lihat daftar akun yang terdaftar (kalau lupa email/user-nya)
 *   node --env-file=.env.local scripts/reset-password-admin.mjs
 *
 *   # 2) reset password satu akun → muncul password sementara di terminal
 *   node --env-file=.env.local scripts/reset-password-admin.mjs admin@pipmakassar.ac.id
 *
 * .env.local harus berisi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY
 * (atau SUPABASE_SERVICE_ROLE_KEY). Kunci rahasia ini JANGAN dibagikan / di-commit.
 *
 * Setelah login dengan password sementara, aplikasi akan memaksa ganti password.
 */
import { createClient } from "@supabase/supabase-js";
import { webcrypto } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const kunci = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !kunci) {
  console.error(
    "\n✗ NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) belum ada di .env.local.\n" +
      "  Ambil dari Supabase Dashboard → Project Settings → API Keys.\n",
  );
  process.exit(1);
}

const supabase = createClient(url, kunci, { auth: { persistSession: false, autoRefreshToken: false } });

async function semuaUser() {
  const hasil = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    hasil.push(...data.users);
    if (data.users.length < 200) break;
  }
  return hasil;
}

function passwordSementara() {
  const besar = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const kecil = "abcdefghijkmnopqrstuvwxyz";
  const angka = "23456789";
  const semua = besar + kecil + angka;
  const acak = (n) => Array.from(webcrypto.getRandomValues(new Uint32Array(n)));
  const c = acak(12).map((x) => semua[x % semua.length]);
  const r = acak(6);
  c[r[0] % 4] = besar[r[1] % besar.length];
  c[4 + (r[2] % 4)] = kecil[r[3] % kecil.length];
  c[8 + (r[4] % 4)] = angka[r[5] % angka.length];
  const s = c.join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

const tgl = (s) => (s ? new Date(s).toLocaleString("id-ID", { timeZone: "Asia/Makassar" }) : "belum pernah");

const email = process.argv[2]?.trim().toLowerCase();
const users = await semuaUser();

if (!email) {
  // Nama & peran diambil dari tabel public.pengguna (kolom auth_id → auth.users.id).
  const { data: profil } = await supabase
    .from("pengguna")
    .select("auth_id,nama,peran,aktif")
    .is("deleted_at", null);
  const peta = new Map((profil ?? []).map((p) => [p.auth_id, p]));

  console.log(`\nAkun terdaftar di Supabase Auth (${users.length}):\n`);
  for (const u of users) {
    const p = peta.get(u.id);
    const label = p ? `${p.nama} — ${p.peran}${p.aktif ? "" : " [NONAKTIF]"}` : "(tanpa profil pengguna)";
    console.log(`  • ${u.email ?? u.phone ?? u.id}   ${label}   login terakhir: ${tgl(u.last_sign_in_at)}`);
  }
  console.log("\nReset salah satu: node --env-file=.env.local scripts/reset-password-admin.mjs <email>\n");
  process.exit(0);
}

const target = users.find((u) => u.email?.toLowerCase() === email);
if (!target) {
  console.error(`\n✗ Email ${email} tidak ditemukan. Jalankan tanpa argumen untuk melihat daftar akun.\n`);
  process.exit(1);
}

const pw = passwordSementara();
const { error } = await supabase.auth.admin.updateUserById(target.id, {
  password: pw,
  email_confirm: true,
  ban_duration: "none",
  app_metadata: {
    ...target.app_metadata,
    wajib_ganti_password: true,
    password_direset_oleh: "script darurat",
    password_direset_pada: new Date().toISOString(),
  },
});
if (error) {
  console.error(`\n✗ Gagal reset: ${error.message}\n`);
  process.exit(1);
}

console.log(`\n✓ Password ${target.email} sudah direset.\n`);
console.log(`  Password sementara:  ${pw}\n`);
console.log("  Login dengan password ini, lalu aplikasi akan meminta Anda membuat password baru.");
console.log("  Jangan simpan password sementara ini di chat atau file.\n");
