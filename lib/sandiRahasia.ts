/**
 * Enkripsi kata sandi yang diatur Administrator agar bisa dilihat lagi oleh Administrator.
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

/** Simpan sandi yang diatur Administrator. Mengembalikan false bila gagal (sandi tetap berlaku, hanya tidak bisa dilihat lagi). */
export async function simpanSandiAdmin(sb: SupabaseClient, penggunaId: string, sandi: string, olehId: string): Promise<boolean> {
  try {
    const { error } = await sb.from("sandi_pengguna").upsert({
      pengguna_id: penggunaId,
      sandi_terenkripsi: enkripsiSandi(sandi),
      diatur_oleh: olehId,
      diatur_pada: new Date().toISOString(),
      diganti_pengguna_pada: null,
    });
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("[sandi] gagal menyimpan sandi terenkripsi", (e as Error).message);
    return false;
  }
}

/** Pengguna mengganti sandinya sendiri: salinan sandi buatan Administrator dihapus (sandi pribadi tidak disimpan) */
export async function tandaiDigantiPengguna(sb: SupabaseClient, penggunaId: string): Promise<void> {
  const { error } = await sb.from("sandi_pengguna").upsert({
    pengguna_id: penggunaId,
    sandi_terenkripsi: null,
    diganti_pengguna_pada: new Date().toISOString(),
  });
  if (error) console.error("[sandi] gagal menandai sandi diganti pengguna", error.message);
}
