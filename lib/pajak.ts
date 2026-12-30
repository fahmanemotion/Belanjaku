/**
 * Pajak belanja yang sudah dicairkan (menu Pajak). Perjadin tidak masuk.
 *
 * Potongan tiap kegiatan ditentukan salah satu dari:
 *  - Aturan : tarif kelompok belanjanya (barang, jasa, konstruksi, …), diatur per tahun lewat tombol Aturan pajak;
 *  - Manual : persen (atau rupiah untuk PPh) yang ditulis khusus kegiatan itu; mengalahkan aturan.
 * Kelompok dengan cara "manual" (bawaan: honorarium, gaji, remunerasi) selalu menunggu diisi per kegiatan.
 *
 * Dasar pengenaan = nilai kegiatan sebelum PPN. Kwitansi & Kontrak membawa keterangan PPN dari paketnya; yang tanpa PPN tidak dipotong PPN.
 * Batas nilai juga dibandingkan dengan nilai sebelum PPN.
 *
 * Tarif bawaan: Ringkasan Kewajiban Perpajakan Instansi Pemerintah (DJP, 2025). PPN 12% × 11/12 = 11% dari nilai sebelum PPN.
 */
import { sudahDicairkan } from "./data";
import { desimal, rupiah } from "./format";
import { PERSEN_PPN } from "./pengadaan";
import type { Kegiatan, Paket } from "./types";

export type JenisPph = "PPh 21" | "PPh 22" | "PPh 23" | "PPh 4(2)";
export const JENIS_PPH: JenisPph[] = ["PPh 21", "PPh 22", "PPh 23", "PPh 4(2)"];

export type KelompokPajak = "barang" | "jasa" | "konstruksi" | "honorarium" | "gaji" | "remunerasi" | "invoice";
export const KELOMPOK_PAJAK: { kode: KelompokPajak; nama: string; isi: string }[] = [
  { kode: "barang", nama: "Barang & modal", isi: "Kwitansi & Kontrak akun barang, persediaan, peralatan" },
  { kode: "jasa", nama: "Jasa & pemeliharaan", isi: "Kwitansi & Kontrak akun jasa, sewa, pemeliharaan" },
  { kode: "konstruksi", nama: "Konstruksi", isi: "Kwitansi & Kontrak akun gedung, jalan, jaringan" },
  { kode: "honorarium", nama: "Honorarium", isi: "tarif menurut golongan penerimanya" },
  { kode: "gaji", nama: "Gaji", isi: "potongan berbeda tiap pegawai" },
  { kode: "remunerasi", nama: "Remunerasi", isi: "potongan berbeda tiap pegawai" },
  { kode: "invoice", nama: "Invoice", isi: "listrik, air, internet" },
];
export const namaKelompok = (k: KelompokPajak) => KELOMPOK_PAJAK.find((x) => x.kode === k)!.nama;

export interface AturanKelompok {
  /** "manual" = selalu ditulis per kegiatan */
  cara: "aturan" | "manual";
  ppn: number;
  /** PPN dipotong hanya bila nilai sebelum PPN di atas batas ini */
  ppnBatas: number;
  pphJenis: JenisPph | "";
  pph: number;
  pphBatas: number;
}
export type AturanPajak = Record<KelompokPajak, AturanKelompok>;
export interface AturanPajakTahun {
  tahun: number;
  isi: AturanPajak;
}

const BATAS = 2_000_000;
export const ATURAN_BAWAAN: AturanPajak = {
  barang: { cara: "aturan", ppn: PERSEN_PPN, ppnBatas: BATAS, pphJenis: "PPh 22", pph: 1.5, pphBatas: BATAS },
  jasa: { cara: "aturan", ppn: PERSEN_PPN, ppnBatas: BATAS, pphJenis: "PPh 23", pph: 2, pphBatas: 0 },
  // 1,75% = pelaksana bersertifikat kualifikasi kecil
  konstruksi: { cara: "aturan", ppn: PERSEN_PPN, ppnBatas: BATAS, pphJenis: "PPh 4(2)", pph: 1.75, pphBatas: 0 },
  honorarium: { cara: "manual", ppn: 0, ppnBatas: 0, pphJenis: "PPh 21", pph: 0, pphBatas: 0 },
  gaji: { cara: "manual", ppn: 0, ppnBatas: 0, pphJenis: "PPh 21", pph: 0, pphBatas: 0 },
  remunerasi: { cara: "manual", ppn: 0, ppnBatas: 0, pphJenis: "PPh 21", pph: 0, pphBatas: 0 },
  invoice: { cara: "aturan", ppn: 0, ppnBatas: 0, pphJenis: "", pph: 0, pphBatas: 0 },
};

/** Aturan yang berlaku pada satu tahun: miliknya sendiri, atau tahun terakhir sebelumnya, atau bawaan */
export function aturanTahun(semua: AturanPajakTahun[], tahun: number): AturanPajak {
  const pakai = semua.filter((a) => a.tahun <= tahun).sort((a, b) => b.tahun - a.tahun)[0];
  return { ...ATURAN_BAWAAN, ...pakai?.isi };
}

/** Potongan yang ditulis khusus satu kegiatan */
export interface PajakBelanja {
  /** id dokumen belanja */
  id: string;
  ppnPersen: number;
  pphJenis: JenisPph | "";
  /** persen dari nilai sebelum PPN; undefined = ditulis dalam rupiah */
  pphPersen?: number;
  pphNilai?: number;
  /** nilai kegiatan saat pajaknya disimpan */
  nilaiDasar: number;
}
export type IsianPajak = Pick<PajakBelanja, "ppnPersen" | "pphJenis" | "pphPersen" | "pphNilai">;

/** Masuk rekap pajak: sudah dicairkan (belanja RM dicairkan otomatis) dan bukan Perjadin */
export const masukRekapPajak = (k: Pick<Kegiatan, "dana" | "pencairan" | "jenisDokumen">) => sudahDicairkan(k) && k.jenisDokumen !== "Perjadin";

/** Kelompok aturan: honor dkk. menurut jenis dokumennya, Kwitansi & Kontrak menurut akunnya */
export function kelompokPajak(k: Pick<Kegiatan, "jenisDokumen" | "akun">): KelompokPajak {
  switch (k.jenisDokumen) {
    case "Honorarium":
      return "honorarium";
    case "Gaji":
      return "gaji";
    case "Remunerasi":
      return "remunerasi";
    case "Invoice":
      return "invoice";
  }
  if (/^523(112|123|136)/.test(k.akun)) return "barang"; // persediaan bahan pemeliharaan
  if (/^(533|534|53711[34]|52311|52313)/.test(k.akun)) return "konstruksi";
  if (/^(522|523|525113|525114)/.test(k.akun)) return "jasa";
  return "barang";
}

/** Nilai kegiatan memuat PPN atau tidak menurut paketnya; null = tidak diketahui (tanpa paket) */
const ppnPaket = (p?: Paket): boolean | null => (p ? (p.alur === "Kontrak" ? p.ppn : (p.nota?.ppn ?? p.ppn)) : null);

/** Persen → bilangan bulat per sepuluh ribu, supaya 1,5% dan 1,75% dihitung tanpa galat pecahan */
const per10rb = (persen: number) => Math.round(persen * 100);
/** Nilai sebelum PPN dari nilai yang sudah memuat PPN */
const sebelumPpn = (nilai: number, persen: number) => Math.round((nilai * 10_000) / (10_000 + per10rb(persen)));

export interface HasilPajak {
  /** "belum" = kelompoknya ditulis manual dan kegiatan ini belum diisi; potongannya sementara Rp0 */
  cara: "aturan" | "manual" | "belum";
  kelompok: KelompokPajak;
  dpp: number;
  ppnPersen: number;
  ppn: number;
  pphJenis: JenisPph | "";
  /** undefined = PPh ditulis dalam rupiah */
  pphPersen?: number;
  pph: number;
  pajak: number;
  netto: number;
  /** alasan tidak dipotong menurut aturan */
  catatan?: string;
  /** nilai kegiatan berubah setelah PPh-nya ditulis dalam rupiah */
  periksa: boolean;
}

export function hitungPajak(k: Kegiatan, aturan: AturanPajak, simpan?: IsianPajak & { nilaiDasar?: number }, paket?: Paket): HasilPajak {
  const kelompok = kelompokPajak(k);
  const a = aturan[kelompok];
  const adaPpn = ppnPaket(paket);
  const susun = (x: Pick<HasilPajak, "cara" | "dpp" | "ppnPersen" | "pphJenis" | "pphPersen" | "catatan">, dalam: number, pphNilai?: number): HasilPajak => {
    // PPN seluruhnya = selisih nilai dengan nilai sebelum PPN, jadi sama persis dengan PPN di dokumennya
    const ppn = x.ppnPersen === 0 ? 0 : x.ppnPersen === dalam ? k.nilai - x.dpp : Math.round((x.dpp * per10rb(x.ppnPersen)) / 10_000);
    const pph = pphNilai ?? Math.floor((x.dpp * per10rb(x.pphPersen ?? 0)) / 10_000);
    return { ...x, kelompok, ppn, pph, pajak: ppn + pph, netto: k.nilai - ppn - pph, periksa: pphNilai !== undefined && simpan?.nilaiDasar !== undefined && simpan.nilaiDasar !== k.nilai };
  };

  if (simpan) {
    const dalam = simpan.ppnPersen > 0 ? simpan.ppnPersen : adaPpn ? PERSEN_PPN : 0;
    return susun({ cara: "manual", dpp: sebelumPpn(k.nilai, dalam), ppnPersen: simpan.ppnPersen, pphJenis: simpan.pphJenis, pphPersen: simpan.pphPersen }, dalam, simpan.pphNilai);
  }
  const dalam = adaPpn === null ? (a.cara === "aturan" ? a.ppn : 0) : adaPpn ? PERSEN_PPN : 0;
  const dpp = sebelumPpn(k.nilai, dalam);
  if (a.cara === "manual") return susun({ cara: "belum", dpp, ppnPersen: 0, pphJenis: a.pphJenis, pphPersen: 0 }, dalam);

  const kenaPpn = dalam > 0 && a.ppn > 0 && dpp > a.ppnBatas;
  const kenaPph = a.pphJenis !== "" && a.pph > 0 && dpp > a.pphBatas;
  const catatan = [
    a.ppn > 0 && !kenaPpn && (dalam === 0 ? "PPN: dokumennya tanpa PPN" : `PPN: tidak lebih dari ${rupiah(a.ppnBatas)}`),
    a.pphJenis !== "" && a.pph > 0 && !kenaPph && `${a.pphJenis}: tidak lebih dari ${rupiah(a.pphBatas)}`,
  ].filter(Boolean);
  return susun(
    { cara: "aturan", dpp, ppnPersen: kenaPpn ? a.ppn : 0, pphJenis: kenaPph ? a.pphJenis : "", pphPersen: kenaPph ? a.pph : 0, catatan: catatan.join(" · ") || undefined },
    dalam,
  );
}

/** 1.5 → "1,5%" */
export const persen = (n: number) => `${desimal(n, 2)}%`;
/** "PPN 11%" · "PPh 22 1,5%" · "PPh 21" (ditulis dalam rupiah) */
export const labelPph = (h: Pick<HasilPajak, "pphJenis" | "pphPersen">) => (h.pphPersen === undefined ? h.pphJenis : `${h.pphJenis} ${persen(h.pphPersen)}`);
