/**
 * TARGET PENARIKAN DANA (HALAMAN III DIPA) & REALISASI PER JENIS BELANJA
 * ---------------------------------------------------------------------
 * Target diisi bagian Perencanaan / Administrator di menu Perencanaan (tabel target_penarikan):
 * per tahun anggaran × sumber dana × jenis belanja × bulan.
 * Realisasi per bulan (components/useRealisasi.tsx): dari FA Detail SP2D yang diunggah (bawaan, v140), atau dari kegiatan di
 * Belanjaku menurut tanggal pencairan / tanggal pengesahan.
 * Jenis belanja kegiatan ditentukan kode akunnya (51 Pegawai, 52 Barang, 53 Modal; 525/537 = BLU).
 */
import { BULAN_12, NAMA_BULAN, bacaPeriode, jumlah, type Dana, type FilterDana, type JenisBelanja } from "./data";
import type { Kegiatan, TargetPenarikan } from "./types";
import { bacaXlsxBernomor, buatXlsx } from "./xlsx";

/** Lima baris target yang berlaku (BLU tidak punya Belanja Pegawai — akun 525 dihitung Barang) */
export const BARIS_TARGET: { kode: string; dana: Dana; jenis: JenisBelanja; nama: string; label: string }[] = [
  { kode: "pegawai-rm", dana: "RM", jenis: "Pegawai", nama: "Belanja Pegawai", label: "Belanja Pegawai (RM)" },
  { kode: "barang-rm", dana: "RM", jenis: "Barang", nama: "Belanja Barang", label: "Belanja Barang (RM)" },
  { kode: "modal-rm", dana: "RM", jenis: "Modal", nama: "Belanja Modal", label: "Belanja Modal (RM)" },
  { kode: "barang-blu", dana: "BLU", jenis: "Barang", nama: "Belanja Barang", label: "Belanja Barang (BLU)" },
  { kode: "modal-blu", dana: "BLU", jenis: "Modal", nama: "Belanja Modal", label: "Belanja Modal (BLU)" },
];
export type BarisTarget = (typeof BARIS_TARGET)[number];

/** Dasar realisasi: FA Detail SAKTI (SP2D), atau kegiatan Belanjaku menurut tanggal pencairan (uang keluar) / tanggal pengesahan */
export type DasarRealisasi = "fa" | "pencairan" | "pengesahan";

/** Realisasi kumulatif s.d. satu periode FA Detail (RPC realisasi_fa_detail) */
export interface RealisasiFa {
  tahun: number;
  /** mis. "Januari 2027" */
  periode: string;
  aktif: boolean;
  rincian: { dana: Dana; jenis: JenisBelanja; nilai: number }[];
}

export interface HasilRealisasi {
  /** 12 bulan */
  nilai: number[];
  /** bulan terakhir yang datanya ada (0 = belum ada sama sekali); bulan sesudahnya "belum ada", bukan nol */
  sampai: number;
  /** rentang bulan yang realisasinya hanya diketahui sebagai satu jumlah, tercatat di bulan `sampai` (FA Detail bulan di antaranya tidak diunggah) */
  gabung: { dari: number; sampai: number }[];
}

/**
 * Realisasi per bulan dari FA Detail: selisih angka kumulatif antarperiode yang diunggah pada tahun itu.
 * Periode sesudah FA Detail yang aktif diabaikan, supaya jumlahnya selalu sama dengan realisasi di kartu Pagu Belanja.
 */
export function realisasiFaBulanan(daftar: RealisasiFa[], tahun: number, cocok: (dana: Dana, jenis: JenisBelanja) => boolean): HasilRealisasi {
  const urut = daftar
    .flatMap((x) => {
      const p = x.tahun === tahun ? bacaPeriode(x.periode) : null;
      return p ? [{ x, bulan: p.bulan }] : [];
    })
    .sort((a, b) => a.bulan - b.bulan);
  const aktif = urut.find((u) => u.x.aktif)?.bulan ?? 0;
  const hasil: HasilRealisasi = { nilai: Array(12).fill(0) as number[], sampai: 0, gabung: [] };
  let sebelum = 0;
  for (const { x, bulan } of urut) {
    if (bulan > aktif) break;
    const kumulatif = jumlah(x.rincian.filter((r) => cocok(r.dana, r.jenis)).map((r) => Number(r.nilai) || 0));
    hasil.nilai[bulan - 1] = kumulatif - sebelum;
    if (bulan - hasil.sampai > 1) hasil.gabung.push({ dari: hasil.sampai + 1, sampai: bulan });
    hasil.sampai = bulan;
    sebelum = kumulatif;
  }
  return hasil;
}

const danaDari = (f: FilterDana): Dana[] => (f === "Gabung" ? ["RM", "BLU"] : [f]);

/** Target 12 bulan satu baris (dana × jenis) pada satu tahun */
export function targetBaris(target: TargetPenarikan[], tahun: number, dana: Dana, jenis: JenisBelanja): number[] {
  const hasil = Array(12).fill(0) as number[];
  for (const t of target) if (t.tahun === tahun && t.dana === dana && t.jenis === jenis && t.bulan >= 1 && t.bulan <= 12) hasil[t.bulan - 1] = t.nilai;
  return hasil;
}

/** Target 12 bulan untuk filter sumber dana (semua jenis belanja) */
export function targetBulanan(target: TargetPenarikan[], tahun: number, f: FilterDana): number[] {
  const ds = danaDari(f);
  const hasil = Array(12).fill(0) as number[];
  for (const t of target) if (t.tahun === tahun && ds.includes(t.dana)) hasil[t.bulan - 1] += t.nilai;
  return hasil;
}

const tanggalRealisasi = (k: Kegiatan, dasar: DasarRealisasi) => (dasar === "pencairan" ? k.pencairan?.tanggal : k.pengesahan?.tanggal);

/** Realisasi 12 bulan dari kegiatan Belanjaku (tanggal pencairan / pengesahan), dengan saringan kegiatan */
export function realisasiBulanan(kegiatan: Kegiatan[], tahun: number, dasar: DasarRealisasi, cocok: (k: Kegiatan) => boolean): number[] {
  const hasil = Array(12).fill(0) as number[];
  for (const k of kegiatan) {
    const tgl = tanggalRealisasi(k, dasar);
    if (!tgl || Number(tgl.slice(0, 4)) !== tahun || !cocok(k)) continue;
    const b = Number(tgl.slice(5, 7));
    if (b >= 1 && b <= 12) hasil[b - 1] += k.nilai;
  }
  return hasil;
}
export const cocokDana = (f: FilterDana) => (dana: Dana) => danaDari(f).includes(dana);
export const cocokBaris = (b: BarisTarget) => (dana: Dana, jenis: JenisBelanja | null) => dana === b.dana && jenis === b.jenis;

/** Tahun yang punya target atau realisasi, ditambah tahun berjalan (urut naik) */
export function tahunTersedia(target: TargetPenarikan[], kegiatan: Kegiatan[], tahunIni: number, tahunFa: number[] = []): number[] {
  const s = new Set<number>([tahunIni, ...tahunFa, ...target.filter((t) => t.nilai > 0).map((t) => t.tahun)]);
  for (const k of kegiatan) {
    for (const tgl of [k.pencairan?.tanggal, k.pengesahan?.tanggal]) if (tgl) s.add(Number(tgl.slice(0, 4)));
  }
  return [...s].filter((t) => t >= 2020 && t <= 2100).sort((a, b) => a - b);
}

/** Pilihan tahun anggaran: tahun lalu, berjalan, depan, dan setiap tahun yang punya data (terbaru di atas) */
export function pilihanTahun(tahunIni: number, adaData: number[]): number[] {
  return [...new Set([tahunIni - 1, tahunIni, tahunIni + 1, ...adaData])].filter((t) => t >= 2020 && t <= 2100).sort((a, b) => b - a);
}

/** Isian lembar kerja: kode baris → 12 nilai */
export type IsianTarget = Record<string, number[]>;
export function isianDariTarget(target: TargetPenarikan[], tahun: number): IsianTarget {
  return Object.fromEntries(BARIS_TARGET.map((b) => [b.kode, targetBaris(target, tahun, b.dana, b.jenis)]));
}
export const totalIsian = (isian: IsianTarget) => jumlah(BARIS_TARGET.map((b) => jumlah(isian[b.kode] ?? [])));

/* =========================================================
   Pagu FA Detail per baris target (aturan RPD)
   RPD baru bisa diisi bila FA Detail tahun yang sama sudah diunggah;
   total target per jenis belanja tidak boleh melebihi pagunya (diperiksa juga di server).
   ========================================================= */
export interface PaguTarget {
  tahun: number;
  periode: string;
  /** kode baris target → pagu FA Detail */
  pagu: Record<string, number>;
}

/** Hasil RPC pagu_per_jenis → pagu per kode baris (jenis tanpa pagu = 0) */
export function paguDariRpc(d: { tahun: number; periode?: string; pagu: { dana: string; jenis: string; pagu: number | string }[] }): PaguTarget {
  const pagu = Object.fromEntries(BARIS_TARGET.map((b) => [b.kode, 0]));
  for (const p of d.pagu) {
    const b = BARIS_TARGET.find((x) => x.dana === p.dana && x.jenis === p.jenis);
    if (b) pagu[b.kode] += Number(p.pagu) || 0;
  }
  return { tahun: Number(d.tahun), periode: d.periode ?? "", pagu };
}

/** Baris yang total targetnya melebihi pagu, dengan kelebihannya */
export function barisMelebihiPagu(isian: IsianTarget, pagu: PaguTarget): { baris: BarisTarget; lebih: number }[] {
  return BARIS_TARGET.map((b) => ({ baris: b, lebih: jumlah(isian[b.kode] ?? []) - (pagu.pagu[b.kode] ?? 0) })).filter((x) => x.lebih > 0);
}

/** Baris yang total targetnya masih kurang dari pagu, dengan kekurangannya (boleh disimpan, hanya diberi notifikasi) */
export function barisKurangPagu(isian: IsianTarget, pagu: PaguTarget): { baris: BarisTarget; kurang: number }[] {
  return BARIS_TARGET.map((b) => ({ baris: b, kurang: (pagu.pagu[b.kode] ?? 0) - jumlah(isian[b.kode] ?? []) })).filter((x) => x.kurang > 0);
}

/* =========================================================
   Draft & Upload Excel Halaman III DIPA
   ========================================================= */
export function buatDraftTarget(tahun: number, isian: IsianTarget, pagu?: PaguTarget | null): Blob {
  const kepala = ["Jenis Belanja", ...NAMA_BULAN, "Total", ...(pagu ? ["Pagu FA Detail"] : [])];
  const baris = BARIS_TARGET.map((b) => {
    const v = isian[b.kode] ?? Array(12).fill(0);
    return [b.label, ...v, jumlah(v), ...(pagu ? [pagu.pagu[b.kode] ?? 0] : [])];
  });
  return buatXlsx([
    {
      nama: `Hal III DIPA ${tahun}`,
      lebar: [24, ...Array(12).fill(15), 17, ...(pagu ? [17] : [])],
      baris: [kepala, ...baris],
      judul: true,
    },
    {
      nama: "Petunjuk",
      lebar: [4, 100],
      baris: [
        [`Draft Rencana Penarikan Dana (Halaman III DIPA) TA ${tahun} — Belanjaku PIP Makassar`],
        [],
        ["1.", "Isi nilai rupiah target penarikan per bulan pada lembar pertama (tanpa titik/koma desimal; boleh dikosongkan = 0)."],
        ["2.", "Jangan mengubah kolom Jenis Belanja dan judul bulan. Kolom Total dan Pagu FA Detail tidak dibaca (hanya acuan)."],
        ["3.", "Baris: Belanja Pegawai (RM), Belanja Barang (RM), Belanja Modal (RM), Belanja Barang (BLU), Belanja Modal (BLU)."],
        ["4.", "Total target tiap jenis belanja tidak boleh melebihi pagu FA Detail; baris yang melebihi pagu ditandai merah dan tidak bisa disimpan; kurang dari pagu ditandai kuning (boleh disimpan)."],
        ["5.", `Upload di Belanjaku: menu Perencanaan → TA ${tahun} → Upload Excel, periksa, lalu klik Simpan Target.`],
      ],
      tebal: [0],
    },
  ]);
}

const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** "Rp 1.250.000" / 1250000 / "1250000,00" → 1250000; null bila bukan angka */
function angka(v: string | number | undefined): number | null {
  if (v === undefined) return 0;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const s = v.replace(/rp/i, "").replace(/\s/g, "");
  if (s === "" || s === "-") return 0;
  if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(s)) return null;
  return Math.round(Number(s.replace(/\./g, "").replace(",", ".")));
}

/** Baca Excel Halaman III DIPA (format draft): kembalikan isian baru atau pesan galat */
export async function bacaExcelTarget(file: File): Promise<{ isian: IsianTarget; terisi: number } | { galat: string }> {
  if (!/\.xlsx$/i.test(file.name)) return { galat: "Pilih berkas Excel .xlsx (unduh Draft Excel lebih dulu)." };
  let rows;
  try {
    rows = await bacaXlsxBernomor(file);
  } catch (e) {
    return { galat: (e as Error).message };
  }
  // Judul kolom: "Jenis Belanja" + 12 bulan (Jan / Januari)
  let kolBulan: number[] | null = null;
  let kolJenis = -1;
  let iJudul = -1;
  for (let i = 0; i < Math.min(15, rows.length) && !kolBulan; i++) {
    const sel = rows[i].sel.map((v) => (typeof v === "string" ? normal(v) : ""));
    const bulan = NAMA_BULAN.map((nb, m) => sel.findIndex((x) => x === normal(nb) || x === normal(BULAN_12[m])));
    if (bulan.every((k) => k >= 0)) {
      kolBulan = bulan;
      kolJenis = sel.findIndex((x) => x.includes("jenis belanja") || x === "jenis" || x === "uraian");
      iJudul = i;
    }
  }
  if (!kolBulan) return { galat: "Judul kolom bulan (Januari–Desember) tidak ditemukan. Pakai Draft Excel dari menu Perencanaan." };

  const isian: IsianTarget = {};
  const salah: string[] = [];
  for (const r of rows.slice(iJudul + 1)) {
    const teksJenis = kolJenis >= 0 ? r.sel[kolJenis] : r.sel.find((v) => typeof v === "string");
    if (typeof teksJenis !== "string") continue;
    const b = BARIS_TARGET.find((x) => normal(x.label) === normal(teksJenis));
    if (!b) continue;
    const nilai = kolBulan.map((k) => angka(r.sel[k]));
    const buruk = nilai.findIndex((x) => x === null);
    if (buruk >= 0) salah.push(`baris ${r.no} (${b.label}) bulan ${NAMA_BULAN[buruk]}`);
    else isian[b.kode] = nilai as number[];
  }
  if (salah.length) return { galat: `Nilai bukan angka rupiah di ${salah.slice(0, 3).join("; ")}${salah.length > 3 ? ` dan ${salah.length - 3} lainnya` : ""}.` };
  const terisi = Object.keys(isian).length;
  if (terisi === 0) return { galat: "Tidak ada baris jenis belanja yang dikenali (mis. \"Belanja Barang (RM)\")." };
  return { isian, terisi };
}

/* ---------- Warna capaian & deviasi (v143) ---------- */
/** batas deviasi Halaman III DIPA (persen dari target) */
export const BATAS_DEVIASI = 5;
/** `p` = (realisasi − target) / target × 100. Merah: kurang dari target lebih dari 5%; hijau: dalam batas 5%; kuning: melebihi target lebih dari 5% */
export function nadaDeviasi(p: number): "good" | "warn" | "bad" {
  const bulat = Math.round(p * 100) / 100;
  return bulat < -BATAS_DEVIASI ? "bad" : bulat > BATAS_DEVIASI ? "warn" : "good";
}
