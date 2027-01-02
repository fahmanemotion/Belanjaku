/**
 * Rentang tanggal di Dashboard.
 *  - Kegiatan disaring di browser dari data yang sudah dimuat (tanpa permintaan baru ke database): tanggal ISO dibandingkan sebagai teks,
 *    dan hasilnya hanya daftar rujukan ke kegiatan yang sama, bukan salinannya.
 *  - Tanggalnya sama dengan rekap Download menu Belanja: tanggal Nota Dinas untuk Kwitansi/SPK, tanggal dokumen untuk honor, gaji, invoice, dst.
 *  - Realisasi FA Detail per rentang dihitung database (realisasi_rentang) dari catatan hariannya.
 * Pilihannya satu teks tanpa tahun, jadi ikut berpindah saat tahun anggaran diganti.
 */
import { BULAN_12, NAMA_BULAN, tahunBerjalan } from "./data";
import { hariIni } from "./format";
import type { Kegiatan, Paket } from "./types";

export interface Rentang {
  dari: string;
  sampai: string;
}

const dua = (n: number) => String(n).padStart(2, "0");
const akhirBulan = (tahun: number, bulan: number) => `${tahun}-${dua(bulan)}-${dua(new Date(Date.UTC(tahun, bulan, 0)).getUTCDate())}`;

/** Semua tanggal, 12 bulan, dan 4 triwulan tahun anggaran itu (juga pilihan Periode di jendela Download) */
export function opsiPeriode(tahun: number): { value: string; label: string; grup?: string; dari: string; sampai: string }[] {
  return [
    { value: "semua", label: "Semua tanggal", dari: "", sampai: "" },
    ...NAMA_BULAN.map((b, i) => ({ value: `b${i + 1}`, label: `${b} ${tahun}`, grup: "Bulan", dari: `${tahun}-${dua(i + 1)}-01`, sampai: akhirBulan(tahun, i + 1) })),
    ...["I", "II", "III", "IV"].map((r, i) => ({ value: `t${i + 1}`, label: `Triwulan ${r} ${tahun}`, grup: "Triwulan", dari: `${tahun}-${dua(i * 3 + 1)}-01`, sampai: akhirBulan(tahun, i * 3 + 3) })),
  ];
}

/** "semua", kode pilihan cepat, atau tanggal sendiri "01-04~01-08" */
export type PilihanRentang = string;
export const SEMUA_TANGGAL: PilihanRentang = "semua";
export const pilihanSendiri = (r: Rentang): PilihanRentang => `${r.dari.slice(5)}~${r.sampai.slice(5)}`;

/** pilihan yang mengikuti hari ini; hanya ada di tahun berjalan */
function opsiTerbaru(tahun: number): ReturnType<typeof opsiPeriode> {
  if (tahun !== tahunBerjalan()) return [];
  const kini = hariIni();
  const [y, b, h] = kini.split("-").map(Number);
  const pekan = new Date(Date.UTC(y, b - 1, h - 6)).toISOString().slice(0, 10);
  const awalTahun = `${tahun}-01-01`;
  return [
    { value: "hari", label: "Hari ini", dari: kini, sampai: kini },
    { value: "pekan", label: "7 hari terakhir", dari: pekan < awalTahun ? awalTahun : pekan, sampai: kini },
  ];
}

/** Semua pilihan cepat selain "Semua tanggal" */
export const opsiRentang = (tahun: number) => [...opsiTerbaru(tahun), ...opsiPeriode(tahun).filter((p) => p.dari)];

/** Tanggal awal & akhir sebuah pilihan pada tahun anggaran itu; null = semua tanggal */
export function rentangPilihan(pilihan: PilihanRentang, tahun: number): Rentang | null {
  const cepat = opsiRentang(tahun).find((o) => o.value === pilihan);
  if (cepat) return { dari: cepat.dari, sampai: cepat.sampai };
  const [dari, sampai] = pilihan.split("~");
  if (!sampai) return null;
  // 29 Februari di tahun yang bukan kabisat menjadi 28 Februari
  const tgl = (bulanHari: string) => {
    const akhir = akhirBulan(tahun, Number(bulanHari.slice(0, 2)));
    const t = `${tahun}-${bulanHari}`;
    return t > akhir ? akhir : t;
  };
  return { dari: tgl(dari), sampai: tgl(sampai) };
}

/** "5 Jan 2027" · "4–8 Jan 2027" · "1 Jan – 31 Mar 2027" */
export function teksRentang({ dari, sampai }: Rentang): string {
  const [tahun, b1, h1] = dari.split("-").map(Number);
  const [, b2, h2] = sampai.split("-").map(Number);
  const akhir = `${h2} ${BULAN_12[b2 - 1]} ${tahun}`;
  if (dari === sampai) return akhir;
  return b1 === b2 ? `${h1}–${akhir}` : `${h1} ${BULAN_12[b1 - 1]} – ${akhir}`;
}

export interface HasilRentang {
  kegiatan: Kegiatan[];
  paket: Paket[];
  /** tanggal yang disaring untuk satu kegiatan, dan namanya */
  tanggal: (k: Kegiatan) => { nama: string; iso: string };
}

/** Kegiatan & paket yang tanggalnya di dalam rentang. Dihitung sekali untuk kartu BLU/RM dan kedua tabel kegiatan. */
export function saringRentang({ dari, sampai }: Rentang, kegiatan: Kegiatan[], paket: Paket[]): HasilRentang {
  const nd = new Map(paket.map((p) => [p.id, p.nd.tanggal]));
  const tanggal: HasilRentang["tanggal"] = (k) => {
    const iso = k.paketId ? nd.get(k.paketId) : undefined;
    return iso ? { nama: "Nota Dinas", iso } : { nama: "Dokumen", iso: k.tanggal };
  };
  const masuk = (t: string) => t >= dari && t <= sampai;
  return { kegiatan: kegiatan.filter((k) => masuk(tanggal(k).iso)), paket: paket.filter((p) => masuk(p.nd.tanggal)), tanggal };
}

/** Realisasi FA Detail (SP2D) satu rentang, dari database */
export interface RealisasiRentang {
  /** unggahan terakhir sebelum rentang; null = belum ada, jadi dihitung sejak awal tahun */
  awal: string | null;
  /** unggahan terakhir di dalam rentang; null = tidak ada unggahan di rentang itu */
  akhir: string | null;
  rincian: { dana: string; jenis: string; nilai: number }[];
}
