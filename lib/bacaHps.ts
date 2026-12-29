/**
 * Upload HPS: berkas Excel (.xlsx) atau PDF cetakan Excel → tabel teks yang dibaca pengenal kolom lib/tempelExcel.ts.
 * Berkas dibaca di browser dan tidak disimpan di server. Jumlah, PPN, dan total di berkas tidak dipakai (dihitung aplikasi).
 */
import { bacaHalamanPdf, susunTabel } from "./pdfTabel";
import { golongkan, seragamkanAngka, tafsirTabel, teksAngka } from "./tempelExcel";
import { bacaSemuaLembar } from "./xlsx";

export interface LembarHps {
  nama: string;
  data: string[][];
}
export interface BerkasHps {
  nama: string;
  jenis: "excel" | "pdf";
  lembar: LembarHps[];
  /** lembar yang paling mirip tabel HPS */
  pilih: number;
}

export const TERIMA_HPS = ".xlsx,.xlsm,.pdf";
const MAKS_BERKAS = 15 * 1024 * 1024;
const MAKS_BARIS = 3000;

/** Seberapa mirip tabel HPS: kolom yang dikenali, banyaknya barang, dan nama lembar */
function nilaiLembar(l: LembarHps): number {
  if (l.data.length < 2) return -1;
  const t = tafsirTabel(l.data);
  const kolom = (["uraian", "jumlah", "satuan", "harga", "total"] as const).filter((p) => t.peran.includes(p)).length;
  const barang = golongkan(l.data, t, {}, { tanpaSpek: true, judul: true }).jenis.filter((j) => j === "barang").length;
  return (barang ? kolom * 10 : 0) + (t.sumber === "judul" ? 15 : 0) + (/\bhps\b|perkiraan sendiri/i.test(l.nama) ? 40 : 0) + Math.min(barang, 50) / 10;
}

export async function bacaBerkasHps(file: File): Promise<BerkasHps> {
  const akhiran = file.name.toLowerCase().split(".").pop() ?? "";
  if (file.size > MAKS_BERKAS) throw new Error("Berkas lebih dari 15 MB");
  if (akhiran === "xls") throw new Error("Format .xls lama belum bisa dibaca. Buka di Excel, simpan sebagai .xlsx, lalu upload lagi.");
  if (akhiran === "pdf") {
    const data = seragamkanAngka(susunTabel(await bacaHalamanPdf(file)));
    if (!data.length) throw new Error("PDF ini berupa gambar (hasil pindai) sehingga teksnya tidak bisa dibaca. Upload berkas Excel-nya.");
    return { nama: file.name, jenis: "pdf", lembar: [{ nama: "PDF", data }], pilih: 0 };
  }
  if (akhiran !== "xlsx" && akhiran !== "xlsm") throw new Error("Pilih berkas Excel (.xlsx) atau PDF");
  const lembar = (await bacaSemuaLembar(file))
    .map((l) => ({
      nama: l.nama,
      data: l.baris.slice(0, MAKS_BARIS).map((r) => Array.from(r, (s) => (s === undefined ? "" : typeof s === "number" ? teksAngka(s) : s))),
    }))
    .filter((l) => l.data.some((r) => r.some(Boolean)));
  if (!lembar.length) throw new Error("Berkas Excel ini kosong");
  const nilai = lembar.map(nilaiLembar);
  return { nama: file.name, jenis: "excel", lembar, pilih: nilai.indexOf(Math.max(...nilai)) };
}
