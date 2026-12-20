/**
 * POST /api/akun/sandi — pengguna yang sedang masuk mengganti kata sandinya sendiri.
 * Dipakai juga untuk ganti wajib setelah kata sandi diatur ulang Administrator:
 * tanda "wajib ganti kata sandi" di app_metadata hanya bisa dihapus server, jadi lewat API ini.
 * Body: { lama, baru }. Header Authorization: Bearer <access token>.
 */
import { TANDA_WAJIB_GANTI } from "@/lib/sandi";
import { simpanSandi } from "@/lib/sandiRahasia";
import { GalatApi, bacaJson, sandiValid, supabaseAdmin, supabaseVerifikasi, tangani, wajibPengguna } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return tangani(async () => {
    const { profil, user } = await wajibPengguna(req);
    if (!user.email) throw new GalatApi(400, "Akun ini tidak memakai email untuk masuk");
    const b = await bacaJson(req);
    const lama = typeof b.lama === "string" ? b.lama : "";
    if (!lama) throw new GalatApi(400, "Isi kata sandi lama (atau kata sandi sementara dari Administrator)");
    const baru = sandiValid(b.baru);
    if (baru === lama) throw new GalatApi(400, "Kata sandi baru harus berbeda dari kata sandi lama");

    // Pastikan yang mengganti benar pemilik akun: periksa kata sandi lama dengan klien terpisah
    const verif = supabaseVerifikasi();
    const { error: salah } = await verif.auth.signInWithPassword({ email: user.email, password: lama });
    if (salah) {
      if (salah.status === 429) throw new GalatApi(429, "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.");
      throw new GalatApi(400, "Kata sandi lama salah");
    }
    await verif.auth.signOut({ scope: "local" }); // tutup sesi pemeriksaan saja; sesi pengguna tetap

    const sb = supabaseAdmin();
    const { error } = await sb.auth.admin.updateUserById(user.id, {
      password: baru,
      app_metadata: { [TANDA_WAJIB_GANTI]: false, password_diganti_pada: new Date().toISOString() },
    });
    if (error) throw new GalatApi(400, /password/i.test(error.message) ? "Kata sandi ditolak Supabase (terlalu lemah)" : error.message);
    // salinan terenkripsi agar Administrator bisa melihatnya (otoritas penuh di Administrator)
    await simpanSandi(sb, { penggunaId: profil.id, sandi: baru, olehId: profil.id, sendiri: true });
    return { ok: true };
  });
}
