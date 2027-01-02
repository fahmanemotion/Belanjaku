/**
 * Pengajuan perubahan: satu-satunya jalan mundur di alur Belanja → Validasi → Pajak → Pencairan → Pengesahan.
 * Tahapnya dibuka satu per satu dari yang terakhir oleh pemegang tugas tahap itu, sampai kembali ke Belanja; setelah diperbaiki, kegiatannya
 * maju lagi lewat semua tahap. Database memeriksa aturan yang sama (ajukan_perubahan, buka_perubahan, tutup_perubahan).
 */
import type { Izin } from "./akses";
import { cairOtomatis } from "./data";
import type { Kegiatan, Paket, Pengguna, TahapAlur } from "./types";

/** Tugas yang membuka tiap tahap */
export const PEMBUKA: Record<Exclude<TahapAlur, "Belanja">, { izin: Izin; oleh: string }> = {
  Pengesahan: { izin: "pengesahan.sahkan", oleh: "Operator Pengesahan atau bendahara" },
  Pencairan: { izin: "pencairan.rekap", oleh: "Operator Pencairan atau bendahara" },
  Pajak: { izin: "pajak.kelola", oleh: "Operator Pajak" },
  "Validasi Dokumen": { izin: "dokumen.validasi", oleh: "Operator Pengesahan atau bendahara" },
  Validasi: { izin: "pengadaan.validasi", oleh: "PPK atau Pejabat Pengadaan paketnya" },
};
/** Sebutan tahap di layar: dibedakan dari Validasi Dokumen (sama dengan app.nama_tahap) */
export const sebutTahap = (t: TahapAlur): string => (t === "Validasi" ? "Validasi PPK & PP" : t);
/** Menu tempat pengajuannya ditangani */
export const MENU_TAHAP: Record<TahapAlur, string> = { Pengesahan: "/pengesahan", Pencairan: "/pencairan", Pajak: "/pajak", "Validasi Dokumen": "/validasi", Validasi: "/belanja", Belanja: "/belanja" };

/** Tahap terakhir yang sudah dilewati = yang harus dibuka lebih dulu (sama dengan app.tahap_terakhir) */
export const tahapTerakhir = (k: Kegiatan): TahapAlur => (k.pengesahan ? "Pengesahan" : k.pencairan ? "Pencairan" : k.pajak ? "Pajak" : k.dokumen ? "Validasi Dokumen" : k.paketId ? "Validasi" : "Belanja");

/** Semua tahap yang harus dilalui mundur, dari tahap terakhirnya sampai Belanja. RM tidak punya tahap Pencairan (otomatis), Perjadin tidak punya Pajak,
    dan kegiatan sebelum v130 belum punya Validasi Dokumen. */
export function jalurMundur(k: Kegiatan, dari: TahapAlur = tahapTerakhir(k)): TahapAlur[] {
  const semua: TahapAlur[] = ["Pengesahan", "Pencairan", "Pajak", "Validasi Dokumen", "Validasi", "Belanja"];
  return semua
    .slice(semua.indexOf(dari))
    .filter((t) => t !== "Validasi Dokumen" || k.dokumen || t === dari || k.perubahan?.langkah.some((x) => x.tahap === t))
    .filter((t) => (t !== "Pencairan" || !cairOtomatis(k.dana)) && (t !== "Pajak" || k.jenisDokumen !== "Perjadin") && (t !== "Validasi" || Boolean(k.paketId)));
}

type Boleh = (izin: Izin) => boolean;
type Saya = Pick<Pengguna, "id" | "peran">;
const pejabatPaket = (u: Saya, p?: Paket) => Boolean(p) && (p!.ppkId === u.id || p!.ppId === u.id);

export function pemegangTahap(k: Kegiatan, tahap: TahapAlur, u: Saya, boleh: Boleh, p?: Paket): boolean {
  if (tahap === "Belanja" || !boleh(PEMBUKA[tahap].izin)) return false;
  return tahap !== "Validasi" || u.peran === "Administrator" || pejabatPaket(u, p);
}

const BERTUGAS: Izin[] = ["belanja.buat", "belanja.langsung", "pengadaan.ppk", "pengadaan.pp", "dokumen.validasi", "pajak.kelola", "pencairan.rekap", "pengesahan.sahkan"];
/** Boleh mengajukan perubahan kegiatan ini sekarang */
export function bisaAjukan(k: Kegiatan, u: Saya, boleh: Boleh, p?: Paket): boolean {
  if (k.perubahan || !BERTUGAS.some(boleh)) return false;
  if (/^(PPK|Pejabat Pengadaan) /.test(u.peran) && !pejabatPaket(u, p)) return false;
  // yang belum lewat tahap apa pun masih diubah langsung oleh pencatatnya
  return tahapTerakhir(k) !== "Belanja" || k.dibuatOleh !== u.id;
}

/** Tindakan menutup pengajuan yang boleh dilakukan pengguna ini; null = tidak ada */
export function caraTutup(k: Kegiatan, u: Saya, boleh: Boleh, p?: Paket): "Hentikan" | "Selesai" | "Tolak" | null {
  if (!k.perubahan) return null;
  if (k.perubahan.status === "Diperbaiki" && k.dibuatOleh === u.id) return "Selesai";
  if (k.perubahan.oleh === u.id) return "Hentikan";
  if (k.perubahan.status === "Berjalan" && pemegangTahap(k, tahapTerakhir(k), u, boleh, p)) return "Tolak";
  return u.peran === "Administrator" ? "Hentikan" : null;
}
