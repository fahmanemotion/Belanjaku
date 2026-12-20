/**
 * Supabase untuk API server (app/api/**) — memakai kunci RAHASIA (secret / service_role).
 * JANGAN diimpor dari komponen browser. Kunci rahasia hanya diisi di Environment Variables Vercel
 * (tanpa awalan NEXT_PUBLIC_) dan di .env.local komputer pengembang.
 */
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { PERAN, PERAN_SATU_AKUN } from "./data";
import { cekSandi, wajibGantiSandi } from "./sandi";
import type { Peran } from "./types";

export class GalatApi extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let klien: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient {
  if (!klien) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const kunci = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !kunci) throw new GalatApi(500, "Server belum dikonfigurasi: isi SUPABASE_SECRET_KEY di Environment Variables");
    klien = createClient(url, kunci, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  }
  return klien;
}

export interface ProfilAktor {
  id: string;
  nama: string;
  peran: Peran;
}

/** Pastikan permintaan berasal dari pengguna aktif (token Bearer dari sesi login). `user` dibaca langsung dari server Auth. */
export async function wajibPengguna(req: Request): Promise<{ profil: ProfilAktor; user: User }> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new GalatApi(401, "Sesi tidak ditemukan. Silakan masuk kembali.");
  const sb = supabaseAdmin();
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new GalatApi(401, "Sesi berakhir. Silakan masuk kembali.");
  const { data: profil, error: e2 } = await sb
    .from("pengguna")
    .select("id, nama, peran, aktif, deleted_at")
    .eq("auth_id", data.user.id)
    .maybeSingle();
  if (e2) throw new GalatApi(500, "Profil pengguna tidak dapat dibaca");
  if (!profil || !profil.aktif || profil.deleted_at) throw new GalatApi(403, "Akun Anda nonaktif atau belum terdaftar");
  return { profil: { id: profil.id, nama: profil.nama, peran: profil.peran }, user: data.user };
}

/** Pastikan permintaan berasal dari Administrator aktif yang tidak sedang wajib mengganti kata sandi */
export async function wajibAdministrator(req: Request): Promise<ProfilAktor> {
  const { profil, user } = await wajibPengguna(req);
  if (profil.peran !== "Administrator") throw new GalatApi(403, "Hanya Administrator yang dapat mengelola pengguna");
  if (wajibGantiSandi(user)) throw new GalatApi(403, "Buat kata sandi baru lebih dulu sebelum mengelola pengguna");
  return profil;
}

/** Klien sekali pakai berkunci publik, tanpa sesi tersimpan — untuk memeriksa kata sandi lama */
export function supabaseVerifikasi(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const kunci = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !kunci) throw new GalatApi(500, "Server belum dikonfigurasi: isi NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY di Environment Variables");
  return createClient(url, kunci, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** Bungkus handler agar galat selalu dikembalikan sebagai JSON { pesan } dengan status yang sesuai */
export async function tangani(fn: () => Promise<unknown>): Promise<Response> {
  try {
    const hasil = await fn();
    return Response.json(hasil ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof GalatApi) return Response.json({ pesan: e.message }, { status: e.status });
    console.error("[api/pengguna]", e);
    return Response.json({ pesan: "Terjadi kesalahan di server. Coba lagi beberapa saat." }, { status: 500 });
  }
}

/** Ambil & validasi body JSON */
export async function bacaJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
    return b as Record<string, unknown>;
  } catch {
    throw new GalatApi(400, "Format permintaan tidak valid");
  }
}

export const PERAN_VALID: Peran[] = PERAN;

/**
 * Operator Pencairan & Operator Pengesahan hanya boleh satu akun aktif.
 * Diperiksa sebelum akun login dibuat/diubah agar pesannya jelas (database juga menolak).
 */
export async function periksaSatuAkun(sb: SupabaseClient, peran: Peran, kecualiId?: string) {
  if (!PERAN_SATU_AKUN.includes(peran)) return;
  let q = sb.from("pengguna").select("id, nama").eq("peran", peran).eq("aktif", true).is("deleted_at", null).limit(1);
  if (kecualiId) q = q.neq("id", kecualiId);
  const { data, error } = await q;
  if (error) throw new GalatApi(400, error.message);
  if (data && data.length > 0)
    throw new GalatApi(409, `Peran ${peran} hanya boleh satu akun aktif dan saat ini dipakai ${data[0].nama}. Nonaktifkan atau ubah peran akun tersebut lebih dulu.`);
}
export const EMAIL_VALID = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function teks(v: unknown, nama: string, min = 1, maks = 200): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min || s.length > maks) throw new GalatApi(400, `${nama} wajib diisi (${min}–${maks} karakter)`);
  return s;
}

/** Kata sandi harus memenuhi aturan di lib/sandi.ts */
export function sandiValid(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  const salah = cekSandi(s);
  if (salah) throw new GalatApi(400, salah);
  return s;
}

/** Ubah pesan galat Postgres/RPC menjadi GalatApi 400 */
export function galatRpc(error: { message: string; code?: string } | null): never | void {
  if (!error) return;
  throw new GalatApi(error.code === "42501" ? 403 : 400, error.message);
}
