/**
 * Outstanding Revisi MAK (menu Perencanaan & lonceng): kegiatan yang MAK-nya belum ada di FA Detail, atau yang pagu MAK-nya tidak cukup (v141).
 * Kegiatannya tetap bisa berjalan sampai dicairkan, tetapi pengesahannya ditolak. Hilang sendiri dari sini setelah FA Detail terbaru memuat
 * MAK itu DAN sisa pagunya cukup untuk semua kegiatan MAK itu yang belum disahkan; muncul lagi bila salah satunya tidak terpenuhi.
 */
import { akhirPeriode, jumlah, tahunTanggal, type Dana } from "@/lib/data";
import type { DataPok } from "@/lib/mak";
import { NAMA_POSISI, nilaiPaket, posisiPaket } from "@/lib/pengadaan";
import type { BarisBelanja } from "@/lib/satuBaris";
import type { Kegiatan, Paket, Rekap, StatusBelanja } from "@/lib/types";

/** Pagu satu MAK dibandingkan dengan semua kegiatannya yang belum disahkan */
export interface PaguKurang {
  sisa: number;
  kebutuhan: number;
  /** 0 = pagunya habis, sedangkan nilai kegiatannya belum ada (menunggu HPS) */
  kurang: number;
  /** banyak kegiatan yang memakai MAK itu */
  banyak: number;
}

export interface KegiatanRevisi {
  id: string;
  /** nomor paket / belanja; kosong untuk baris Belanja yang masih menunggu HPS */
  nomor?: string;
  uraian: string;
  /** Kwitansi, SPK, Honorarium, … */
  jenis: string;
  mak: string;
  dana: Dana;
  tanggal: string;
  /** undefined = nilainya belum ada (menunggu HPS) */
  nilai?: number;
  posisi: string;
  /** sudah menjadi dokumen belanja */
  status?: StatusBelanja;
  oleh: string;
  /** MAK-nya sudah ada, tetapi pagunya kurang; kosong = MAK-nya belum ada di FA Detail */
  pagu?: PaguKurang;
}

export interface DataRevisi {
  kegiatan: Kegiatan[];
  paket: Paket[];
  baris: BarisBelanja[];
}

/**
 * Sisa pagu tiap MAK di FA Detail (blokir manual sudah diterapkan), sama dengan app.anggaran_pengesahan di database:
 * pagu − blokir − realisasi − yang sudah disahkan tetapi belum termasuk realisasi FA Detail itu (rekapnya dibuat setelah FA Detail diunggah,
 * atau bertanggal setelah periodenya). MAK yang tidak ada di FA Detail tidak ada di peta ini.
 */
export function sisaPaguMak(pok: DataPok, tahun: number, kegiatan: Kegiatan[], rekap: Rekap[]): Map<string, number> {
  const sisa = new Map(pok.mak.map(([kode, pagu, lock, realisasi]) => [kode, pagu - lock - realisasi]));
  const sejak = pok.sumber.diunggah ?? "";
  const akhir = akhirPeriode(pok.sumber.periode);
  const belumTermasuk = new Set(rekap.filter((r) => r.jenisRekap === "pengesahan" && (r.dibuatPada >= sejak || (!!akhir && r.tanggal > akhir))).map((r) => r.nomor));
  for (const k of kegiatan) {
    const s = sisa.get(k.mak);
    if (s !== undefined && k.pengesahan && belumTermasuk.has(k.pengesahan.nomor) && tahunTanggal(k.tanggal) === tahun) sisa.set(k.mak, s - k.nilai);
  }
  return sisa;
}

const sebutJenis = (j: string) => (j === "Kontrak" ? "SPK" : j);

/** Tahun anggaran yang masih punya kegiatan belum disahkan */
export const tahunBelumSah = ({ kegiatan, paket, baris }: DataRevisi): number[] =>
  [...new Set([...kegiatan.filter((k) => !k.pengesahan).map((k) => tahunTanggal(k.tanggal)), ...paket.filter((p) => !p.pengajuanId).map((p) => p.tahun), ...baris.map((b) => b.tahun)])].sort((a, b) => b - a);

/** Kegiatan yang belum disahkan, paket yang belum menjadi belanja, dan baris yang menunggu HPS, yang MAK-nya belum ada atau pagunya kurang; urut menurut MAK lalu tanggal */
export function kegiatanRevisi({ kegiatan, paket, baris }: DataRevisi, tahun: number, sisaPagu: Map<string, number>): KegiatanRevisi[] {
  const semua = [
    ...kegiatan
      .filter((k) => !k.pengesahan && tahunTanggal(k.tanggal) === tahun && k.mak)
      .map((k): KegiatanRevisi => ({ id: k.id, nomor: k.id, uraian: k.uraian, jenis: sebutJenis(k.jenisDokumen), mak: k.mak, dana: k.dana as Dana, tanggal: k.tanggal, nilai: k.nilai, posisi: NAMA_POSISI[k.status], status: k.status, oleh: k.dibuatOleh })),
    ...paket
      .filter((p) => !p.pengajuanId && p.tahun === tahun && p.mak)
      .map((p): KegiatanRevisi => ({ id: p.id, nomor: p.id, uraian: p.pekerjaan, jenis: sebutJenis(p.alur), mak: p.mak, dana: p.dana as Dana, tanggal: p.nd.tanggal, nilai: nilaiPaket(p), posisi: NAMA_POSISI[posisiPaket(p)], oleh: p.dibuatOleh })),
    ...baris
      .filter((b) => b.tahun === tahun && b.isian.mak)
      .map((b): KegiatanRevisi => ({ id: b.id, uraian: b.pekerjaan, jenis: sebutJenis(b.alur), mak: b.isian.mak, dana: b.dana, tanggal: b.isian.tanggal, posisi: "Menunggu HPS", oleh: b.dibuatOleh })),
  ];
  const perMak = new Map<string, KegiatanRevisi[]>();
  for (const x of semua) perMak.set(x.mak, [...(perMak.get(x.mak) ?? []), x]);
  return [...perMak]
    .flatMap(([mak, xs]) => {
      const sisa = sisaPagu.get(mak);
      if (sisa === undefined) return xs;
      const kebutuhan = jumlah(xs.map((x) => x.nilai ?? 0));
      if (kebutuhan <= sisa && sisa > 0) return [];
      const pagu: PaguKurang = { sisa, kebutuhan, kurang: Math.max(0, kebutuhan - sisa), banyak: xs.length };
      return xs.map((x) => ({ ...x, pagu }));
    })
    .sort((a, b) => a.mak.localeCompare(b.mak) || a.tanggal.localeCompare(b.tanggal) || a.id.localeCompare(b.id));
}

const TINGKAT = ["Kegiatan", "KRO", "RO", "Komponen", "Sub Komponen", "Akun"];
/** Bagian MAK teratas yang belum ada di FA Detail, mis. "Akun 522151" atau "Sub Komponen Z" (akun di bawahnya ikut belum ada) */
export function bagianBelumAda(mak: string, kodeFa: string[]): string {
  const s = mak.split(".");
  for (let n = 1; n < s.length; n++) {
    const awal = s.slice(0, n).join(".") + ".";
    if (!kodeFa.some((k) => k.startsWith(awal))) return `${TINGKAT[n - 1]} ${s[n - 1]}`;
  }
  return `Akun ${s[s.length - 1]}`;
}
