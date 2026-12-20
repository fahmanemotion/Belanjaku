/**
 * Enkripsi kata sandi pengguna agar bisa dilihat lagi oleh Administrator — baik yang diatur Administrator
 * maupun yang dibuat pengguna sendiri lewat menu akun (keputusan pemilik aplikasi: otoritas penuh di Administrator).
 * HANYA untuk server (app/api/**): memakai node:crypto dan kunci rahasia dari Environment Variables.
 *
 * AES-256-GCM. Kunci diturunkan (HKDF) dari SANDI_ENKRIPSI_KEY bila diisi, atau dari SUPABASE_SECRET_KEY.
 * Kunci tidak pernah tersimpan di database, jadi salinan database saja tidak cukup untuk membuka sandi.
 * Bila kunci diganti, sandi lama tidak bisa dibuka lagi: Administrator cukup mengatur ulang sandinya.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const VERSI = "v1";

function kunci(): Buffer {
  const bahan = process.env.SANDI_ENKRIPSI_KEY || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!bahan) throw new Error("Kunci enkripsi sandi belum dikonfigurasi");
  return Buffer.from(hkdfSync("sha256", bahan, "belanjaku", "sandi-pengguna-v1", 32));
}

export function enkripsiSandi(sandi: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", kunci(), iv);
  const isi = Buffer.concat([c.update(sandi, "utf8"), c.final()]);
  return [VERSI, iv.toString("base64"), c.getAuthTag().toString("base64"), isi.toString("base64")].join(":");
}

/** null bila data rusak atau kunci sudah berganti */
export function dekripsiSandi(teks: string): string | null {
  try {
    const [versi, iv, tag, isi] = teks.split(":");
    if (versi !== VERSI || !iv || !tag || !isi) return null;
    const d = createDecipheriv("aes-256-gcm", kunci(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(isi, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Simpan salinan terenkripsi kata sandi terbaru seorang pengguna.
 * `olehId` = Administrator yang mengatur, atau pengguna itu sendiri bila `sendiri` (ganti lewat menu akun).
 * Mengembalikan false bila gagal (kata sandi login tetap berlaku, hanya tidak bisa dilihat).
 */
export async function simpanSandi(
  sb: SupabaseClient,
  p: { penggunaId: string; sandi: string; olehId: string; sendiri: boolean },
): Promise<boolean> {
  try {
    const sekarang = new Date().toISOString();
    const { error } = await sb.from("sandi_pengguna").upsert({
      pengguna_id: p.penggunaId,
      sandi_terenkripsi: enkripsiSandi(p.sandi),
      diatur_oleh: p.olehId,
      diatur_pada: sekarang,
      diganti_pengguna_pada: p.sendiri ? sekarang : null,
    });
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("[sandi] gagal menyimpan sandi terenkripsi", (e as Error).message);
    return false;
  }
}
