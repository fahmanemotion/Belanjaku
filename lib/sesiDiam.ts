/**
 * Keluar otomatis bila aplikasi didiamkan (v106).
 *
 * Waktu aktivitas terakhir disimpan di localStorage supaya berlaku bersama untuk semua tab Belanjaku di browser yang sama
 * dan tetap terbaca setelah halaman dimuat ulang, browser ditutup, atau komputer tidur.
 * Dipakai components/KeluarOtomatis.tsx (hitungan & peringatan) dan components/StoreProvider.tsx (sesi).
 */
export const MENIT_DIAM = 15;
/** lama tanpa aktivitas sampai keluar otomatis (ms) */
export const BATAS_DIAM = MENIT_DIAM * 60_000;
/** peringatan hitung mundur muncul selama ini sebelum batas (ms) */
export const PERINGATAN_DIAM = 60_000;

const KUNCI_AKTIF = "belanjaku-aktif";
const KUNCI_KELUAR = "belanjaku-keluar-otomatis";

/** cadangan bila penyimpanan browser diblokir: hanya berlaku di tab ini */
let diTabIni: number | null = null;

const baca = (kunci: string): number | null => {
  try {
    const n = Number(window.localStorage.getItem(kunci));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
};
const tulis = (kunci: string, n: number) => {
  try {
    window.localStorage.setItem(kunci, String(n));
  } catch {
    /* penyimpanan browser diblokir: abaikan */
  }
};

/** Catat bahwa pengguna baru saja melakukan sesuatu */
export function tandaiAktif() {
  diTabIni = Date.now();
  tulis(KUNCI_AKTIF, diTabIni);
}

/** Lama (ms) sejak aktivitas terakhir di tab mana pun; null bila belum pernah tercatat */
export function lamaDiam(): number | null {
  const kini = Date.now();
  const catatan = [baca(KUNCI_AKTIF), diTabIni].filter((t): t is number => t !== null);
  if (!catatan.length) return null;
  // jam komputer pernah dimundurkan: catatan dari "masa depan" tidak boleh membuat sesi bertahan lebih lama
  if (Math.max(...catatan) > kini) {
    tandaiAktif();
    return 0;
  }
  return kini - Math.max(...catatan);
}

export const sudahHabis = () => (lamaDiam() ?? Infinity) >= BATAS_DIAM;

/** Beberapa tab bisa habis waktu bersamaan: hanya yang pertama mencatatnya di Aktivitas */
export function pencatatKeluar(): boolean {
  const kini = Date.now();
  const t = baca(KUNCI_KELUAR);
  if (t !== null && Math.abs(kini - t) < 20_000) return false;
  tulis(KUNCI_KELUAR, kini);
  return true;
}
