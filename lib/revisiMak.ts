/**
 * Outstanding Revisi MAK (menu Perencanaan & lonceng): kegiatan yang memakai MAK di luar FA Detail. Kegiatannya tetap bisa berjalan sampai
 * dicairkan, tetapi pengesahannya ditolak sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK itu; setelah itu hilang sendiri dari sini.
 */
import { tahunTanggal, type Dana } from "@/lib/data";
import { NAMA_POSISI, nilaiPaket, posisiPaket } from "@/lib/pengadaan";
import type { BarisBelanja } from "@/lib/satuBaris";
import type { Kegiatan, Paket, StatusBelanja } from "@/lib/types";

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
}

const sebutJenis = (j: string) => (j === "Kontrak" ? "SPK" : j);

/** Kegiatan yang belum disahkan, paket yang belum menjadi belanja, dan baris yang menunggu HPS; urut menurut MAK lalu tanggal */
export function kegiatanRevisi(
  { kegiatan, paket, baris }: { kegiatan: Kegiatan[]; paket: Paket[]; baris: BarisBelanja[] },
  tahun: number,
  belumAda: (mak: string) => boolean,
): KegiatanRevisi[] {
  const perlu = (mak: string) => mak !== "" && belumAda(mak);
  return [
    ...kegiatan
      .filter((k) => !k.pengesahan && tahunTanggal(k.tanggal) === tahun && perlu(k.mak))
      .map((k): KegiatanRevisi => ({ id: k.id, nomor: k.id, uraian: k.uraian, jenis: sebutJenis(k.jenisDokumen), mak: k.mak, dana: k.dana as Dana, tanggal: k.tanggal, nilai: k.nilai, posisi: NAMA_POSISI[k.status], status: k.status, oleh: k.dibuatOleh })),
    ...paket
      .filter((p) => !p.pengajuanId && p.tahun === tahun && perlu(p.mak))
      .map((p): KegiatanRevisi => ({ id: p.id, nomor: p.id, uraian: p.pekerjaan, jenis: sebutJenis(p.alur), mak: p.mak, dana: p.dana as Dana, tanggal: p.nd.tanggal, nilai: nilaiPaket(p), posisi: NAMA_POSISI[posisiPaket(p)], oleh: p.dibuatOleh })),
    ...baris
      .filter((b) => b.tahun === tahun && perlu(b.isian.mak))
      .map((b): KegiatanRevisi => ({ id: b.id, uraian: b.pekerjaan, jenis: sebutJenis(b.alur), mak: b.isian.mak, dana: b.dana, tanggal: b.isian.tanggal, posisi: "Menunggu HPS", oleh: b.dibuatOleh })),
  ].sort((a, b) => a.mak.localeCompare(b.mak) || a.tanggal.localeCompare(b.tanggal) || a.id.localeCompare(b.id));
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
