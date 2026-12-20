/**
 * Aturan kata sandi Belanjaku — dipakai di browser (validasi form) dan di server (API).
 */

export const SANDI_MIN = 10;
export const ATURAN_SANDI = `Minimal ${SANDI_MIN} karakter, berisi huruf besar, huruf kecil, dan angka, tanpa spasi.`;

/**
 * Penanda di app_metadata Supabase Auth: akun wajib membuat kata sandi baru saat masuk
 * (dipasang saat Administrator mengatur ulang kata sandi atau lewat jalur darurat).
 * app_metadata hanya bisa diubah server, jadi pengguna tidak bisa menghapus tanda ini sendiri.
 */
export const TANDA_WAJIB_GANTI = "wajib_ganti_password";

/** Status kata sandi satu pengguna untuk kartu di modul Pengguna (tanpa isi sandinya) */
export interface StatusSandi {
  id: string;
  /** ada salinan kata sandi terbaru yang bisa dilihat Administrator */
  bisaDilihat: boolean;
  diaturPada: string | null;
  /** nama yang terakhir mengatur sandi (Administrator, atau pengguna itu sendiri) */
  diaturOleh: string | null;
  /** terisi bila kata sandi terbaru dibuat pengguna sendiri lewat menu akun */
  digantiPenggunaPada: string | null;
  /** masih harus membuat sandi baru saat masuk berikutnya */
  menungguGanti: boolean;
}

export function wajibGantiSandi(user: { app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.app_metadata?.[TANDA_WAJIB_GANTI] === true;
}

/** Pesan kesalahan, atau null bila kata sandi memenuhi aturan */
export function cekSandi(s: string): string | null {
  if (s.length < SANDI_MIN) return `Kata sandi minimal ${SANDI_MIN} karakter.`;
  if (s.length > 72) return "Kata sandi maksimal 72 karakter.";
  if (!/[a-z]/.test(s) || !/[A-Z]/.test(s)) return "Kata sandi harus berisi huruf besar dan huruf kecil.";
  if (!/[0-9]/.test(s)) return "Kata sandi harus berisi angka.";
  if (/\s/.test(s)) return "Kata sandi tidak boleh berisi spasi.";
  return null;
}

/**
 * Kata sandi sementara acak yang mudah dibacakan: format XXXX-XXXX-XXXX, tanpa karakter
 * yang mirip (0/O, 1/l/I), selalu berisi huruf besar, huruf kecil, dan angka.
 */
export function buatSandiSementara(): string {
  const besar = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const kecil = "abcdefghijkmnopqrstuvwxyz";
  const angka = "23456789";
  const semua = besar + kecil + angka;
  const acak = (n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)));

  const c = acak(12).map((x) => semua[x % semua.length]);
  const r = acak(6);
  c[r[0] % 4] = besar[r[1] % besar.length];
  c[4 + (r[2] % 4)] = kecil[r[3] % kecil.length];
  c[8 + (r[4] % 4)] = angka[r[5] % angka.length];
  const s = c.join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
