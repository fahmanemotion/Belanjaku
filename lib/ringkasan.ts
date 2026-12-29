/**
 * Angka kartu "Belanja BLU / RM" di Dashboard, dihitung dengan aturan yang sama seperti kartu di menunya:
 *   Total Belanja    = semua paket Kwitansi & SPK di menu Belanja (sejak Nota Dinas) + honorarium, gaji, remunerasi, perjadin & invoice
 *                      yang dicatat langsung di menu Pencairan
 *   Nilai Pencairan  = "Sudah dicairkan" di menu Pencairan (tetap dihitung setelah disahkan)
 *   Nilai Pengesahan = "Sudah disahkan" di menu Pengesahan
 */
import { diTahun, jumlah, sudahDicairkan, type Dana } from "@/lib/data";
import { nilaiPaket } from "@/lib/pengadaan";
import type { Kegiatan, Paket } from "@/lib/types";

export interface Ringkas {
  nilai: number;
  banyak: number;
}
const ringkas = (nilai: number[]): Ringkas => ({ nilai: jumlah(nilai), banyak: nilai.length });

export function ringkasanDana(dana: Dana, tahun: number, kegiatan: Kegiatan[], paket: Paket[]) {
  const dariPaket = paket.filter((p) => p.dana === dana && p.tahun === tahun);
  const dok = kegiatan.filter((k) => k.dana === dana && diTahun(k.tanggal, tahun));
  // dokumen belanja yang terbit dari paket sudah terhitung lewat paketnya
  const langsung = dok.filter((k) => !k.paketId);
  return {
    total: ringkas([...dariPaket.map(nilaiPaket), ...langsung.map((k) => k.nilai)]),
    pencairan: ringkas(dok.filter(sudahDicairkan).map((k) => k.nilai)),
    pengesahan: ringkas(dok.filter((k) => k.pengesahan).map((k) => k.nilai)),
  };
}
