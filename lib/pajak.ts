/**
 * Pajak belanja yang sudah dicairkan (menu Pajak). Perjadin tidak masuk.
 *
 * Pajak yang dipungut PIP Makassar (sejak v117, lihat DASAR_PAJAK):
 *  - PPh 21    honor narasumber      menurut golongan penerimanya (dihitung database: pph21_honorarium)
 *  - PPh 22    pengadaan barang      1,5% di atas Rp2 juta
 *  - PPh 23    pemeliharaan & jasa   2%
 *  - PPh Final pekerjaan konstruksi  1,75% (atau 2,65% / 4% menurut sertifikat penyedianya)
 *
 * Potongan tiap kegiatan ditentukan salah satu dari:
 *  - Aturan : tarif kelompok belanjanya, diatur per tahun lewat tombol Aturan pajak;
 *  - Manual : persen (atau rupiah untuk PPh) yang ditulis khusus kegiatan itu; mengalahkan aturan.
 * Kelompok dengan cara "manual" (bawaan: gaji, remunerasi) selalu menunggu diisi per kegiatan.
 *
 * Dasar pengenaan = nilai kegiatan sebelum PPN. Kwitansi & Kontrak membawa keterangan PPN dari paketnya; yang tanpa PPN tidak dipotong PPN.
 * Batas nilai juga dibandingkan dengan nilai sebelum PPN. PPN 12% × 11/12 = 11% dari nilai sebelum PPN.
 */
import { sudahDicairkan } from "./data";
import { desimal, rupiah } from "./format";
import { PERSEN_PPN } from "./pengadaan";
import type { JnsPkr, Kegiatan, Paket } from "./types";

export type JenisPph = "PPh 21" | "PPh 22" | "PPh 23" | "PPh 4(2)";
export const JENIS_PPH: JenisPph[] = ["PPh 21", "PPh 22", "PPh 23", "PPh 4(2)"];
/** Sebutan di layar: PPh Pasal 4 ayat (2) dikenal sebagai PPh Final */
export const namaPph = (j: JenisPph | "") => (j === "PPh 4(2)" ? "PPh Final" : j);

/** Kegunaan, pilihan tarif, dan catatan tiap jenis PPh untuk isian manual; tarif pertama = yang lazim */
export const INFO_PPH: Record<JenisPph, { untuk: string; tarif: { persen: number; ket: string }[]; catatan: string }> = {
  "PPh 21": {
    untuk: "honor narasumber",
    tarif: [
      { persen: 2.5, ket: "bukan PNS, honor s.d. Rp120 juta" },
      { persen: 0, ket: "PNS golongan I & II" },
      { persen: 5, ket: "PNS golongan III" },
      { persen: 15, ket: "PNS golongan IV" },
    ],
    catatan: "Penerimanya berbeda golongan? Tulis jumlah pajaknya dalam rupiah.",
  },
  "PPh 22": {
    untuk: "pengadaan barang",
    tarif: [
      { persen: 1.5, ket: "pembelian barang" },
      { persen: 3, ket: "penyedia tanpa NPWP" },
    ],
    catatan: "Tidak dipungut untuk BBM, gas, pelumas, benda pos, air, listrik, dan belanja dengan kartu kredit pemerintah: pilih Tanpa PPh.",
  },
  "PPh 23": {
    untuk: "pemeliharaan & jasa",
    tarif: [
      { persen: 2, ket: "pemeliharaan & jasa lain" },
      { persen: 4, ket: "penyedia tanpa NPWP" },
    ],
    catatan: "Dihitung dari nilai jasanya. Bahan dengan faktur sendiri boleh dikeluarkan (tulis dalam rupiah). Penyedia orang pribadi memakai PPh 21.",
  },
  "PPh 4(2)": {
    untuk: "pekerjaan konstruksi",
    tarif: [
      { persen: 1.75, ket: "sertifikat kualifikasi kecil atau perorangan" },
      { persen: 2.65, ket: "sertifikat menengah, besar, atau spesialis" },
      { persen: 4, ket: "tanpa sertifikat" },
      { persen: 3.5, ket: "konsultan konstruksi bersertifikat" },
      { persen: 6, ket: "konsultan konstruksi tanpa sertifikat" },
    ],
    catatan: "Tarifnya menurut sertifikat badan usaha atau sertifikat kompetensi penyedianya.",
  },
};

/** Dasar hukum yang ditampilkan di jendela Aturan pajak */
export const DASAR_PAJAK: { pajak: string; untuk: string; tarif: string; dasar: string }[] = [
  {
    pajak: "PPh 21",
    untuk: "Honor narasumber",
    tarif: "PNS golongan I–II 0%, III 5%, IV 15% dari honor, final. Bukan PNS 5% × 50% honor = 2,5% (naik bertahap bila honornya di atas Rp120 juta).",
    dasar: "PP 80/2010 Pasal 4; PMK 168/2023 Pasal 12 & 16",
  },
  { pajak: "PPh 22", untuk: "Pengadaan barang", tarif: "1,5% bila di atas Rp2 juta.", dasar: "PMK 51/2025 Pasal 3" },
  { pajak: "PPh 23", untuk: "Pemeliharaan & jasa", tarif: "2%, berapa pun nilainya.", dasar: "PMK 141/PMK.03/2015 Pasal 1" },
  {
    pajak: "PPh Final",
    untuk: "Pekerjaan konstruksi",
    tarif: "1,75% bersertifikat kualifikasi kecil, 2,65% menengah/besar/spesialis, 4% tanpa sertifikat.",
    dasar: "PP 51/2008 yang diubah PP 9/2022, Pasal 3",
  },
  { pajak: "PPN", untuk: "Barang & jasa ber-PPN", tarif: "11% (12% × 11/12) bila di atas Rp2 juta.", dasar: "PMK 59/PMK.03/2022 Pasal 18; PMK 131/2024" },
];

export type KelompokPajak = "barang" | "jasa" | "konstruksi" | "honorarium" | "gaji" | "remunerasi" | "invoice";
export const KELOMPOK_PAJAK: { kode: KelompokPajak; nama: string; isi: string }[] = [
  { kode: "barang", nama: "Barang & modal", isi: "Kwitansi & Kontrak akun barang, persediaan, peralatan" },
  { kode: "jasa", nama: "Pemeliharaan & jasa", isi: "Kwitansi & Kontrak akun pemeliharaan, jasa, sewa" },
  { kode: "konstruksi", nama: "Konstruksi", isi: "SPK ber-JNS PKR KONST, atau akun gedung, jalan, jaringan" },
  { kode: "honorarium", nama: "Honorarium", isi: "narasumber, mengajar, panitia" },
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
  // 1,75% = penyedia bersertifikat kualifikasi kecil; yang lain dipilih di Atur pajak kegiatannya
  konstruksi: { cara: "aturan", ppn: PERSEN_PPN, ppnBatas: BATAS, pphJenis: "PPh 4(2)", pph: 1.75, pphBatas: 0 },
  // tarifnya menurut golongan tiap penerima, bukan satu persen (lihat RincianPph21)
  honorarium: { cara: "aturan", ppn: 0, ppnBatas: 0, pphJenis: "PPh 21", pph: 0, pphBatas: 0 },
  gaji: { cara: "manual", ppn: 0, ppnBatas: 0, pphJenis: "PPh 21", pph: 0, pphBatas: 0 },
  remunerasi: { cara: "manual", ppn: 0, ppnBatas: 0, pphJenis: "PPh 21", pph: 0, pphBatas: 0 },
  invoice: { cara: "aturan", ppn: 0, ppnBatas: 0, pphJenis: "", pph: 0, pphBatas: 0 },
};

/** Aturan yang berlaku pada satu tahun: miliknya sendiri, atau tahun terakhir sebelumnya, atau bawaan */
export function aturanTahun(semua: AturanPajakTahun[], tahun: number): AturanPajak {
  const pakai = semua.filter((a) => a.tahun <= tahun).sort((a, b) => b.tahun - a.tahun)[0];
  return { ...ATURAN_BAWAAN, ...pakai?.isi };
}

/** Golongan pajak penerima honor (sama dengan app.golongan_pph21) */
export type GolonganPph21 = "I/II" | "III" | "IV" | "bukan" | "pegawai" | "belum";
/** Penerima satu dokumen Honorarium per golongan; bruto & pph kosong = belum bisa dihitung */
export interface RincianPph21 {
  gol: GolonganPph21;
  orang: number;
  bruto?: number;
  pph?: number;
}
export interface Pph21Dokumen {
  /** id dokumen belanja */
  id: string;
  rincian: RincianPph21[];
}
export const GOLONGAN_PPH21: Record<GolonganPph21, { nama: string; persen?: number }> = {
  "I/II": { nama: "PNS golongan I–II", persen: 0 },
  III: { nama: "PNS golongan III", persen: 5 },
  IV: { nama: "PNS golongan IV", persen: 15 },
  bukan: { nama: "Bukan PNS", persen: 2.5 },
  pegawai: { nama: "Pegawai bukan PNS" },
  belum: { nama: "Golongan belum diisi" },
};
/** Persen satu golongan; undefined = tidak rata (honor bukan PNS di atas Rp120 juta) atau belum bisa dihitung */
export const persenPph21 = (r: RincianPph21): number | undefined => {
  const p = GOLONGAN_PPH21[r.gol].persen;
  return p !== undefined && r.pph !== undefined && r.pph <= ((r.bruto ?? 0) * p) / 100 ? p : undefined;
};
/** Alasan PPh 21 satu dokumen belum bisa dihitung; kosong = sudah terhitung semua */
function kurangPph21(rincian: RincianPph21[] | undefined): string {
  if (!rincian?.length) return "penerimanya belum dipilih dari daftar pegawai atau narasumber";
  const orang = (g: GolonganPph21) => rincian.find((r) => r.gol === g)?.orang ?? 0;
  return [
    orang("belum") && `golongan ${orang("belum")} penerima belum diisi di Referensi`,
    orang("pegawai") && `ada ${orang("pegawai")} pegawai bukan PNS (PPh 21 ikut gajinya)`,
    rincian.some((r) => GOLONGAN_PPH21[r.gol].persen !== undefined && r.pph === undefined) && "jumlah honor per orang belum dirinci",
  ]
    .filter(Boolean)
    .join(" · ");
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

/** Keterangan di luar kegiatannya sendiri yang ikut menentukan pajaknya */
export interface KeteranganPajak {
  paket?: Paket;
  /** JNS PKR penyedianya di Referensi */
  jnsPenyedia?: JnsPkr | "";
  /** Honorarium: penerima per golongan */
  rincian?: RincianPph21[];
}

/**
 * Kelompok aturan: honor dkk. menurut jenis dokumennya, Kwitansi & Kontrak menurut akunnya.
 * Konstruksi: SPK ber-JNS PKR KONST, atau akun gedung, jalan & jaringan. Pemeliharaan (PPh 23) menjadi konstruksi (PPh Final) bila penyedianya
 * pelaksana konstruksi (JNS PKR KONST di Referensi), karena PMK 141/PMK.03/2015 mengecualikannya dari PPh 23.
 */
export function kelompokPajak(k: Pick<Kegiatan, "jenisDokumen" | "akun">, { paket, jnsPenyedia }: KeteranganPajak = {}): KelompokPajak {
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
  const jnsSpk = k.jenisDokumen === "Kontrak" ? paket?.kontrak?.nd?.jnsPkr : undefined;
  if (jnsSpk === "KONST") return "konstruksi";
  if (/^523(112|123|136)/.test(k.akun)) return "barang"; // persediaan bahan pemeliharaan
  if (/^(533|534|53711[34])/.test(k.akun)) return "konstruksi";
  if (/^(523|525114)/.test(k.akun)) return (jnsSpk ?? jnsPenyedia) === "KONST" ? "konstruksi" : "jasa";
  if (/^(522|525113)/.test(k.akun)) return "jasa";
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
  /** alasan tidak dipotong menurut aturan; pada "belum": alasan belum bisa dihitung */
  catatan?: string;
  /** nilai kegiatan berubah setelah PPh-nya ditulis dalam rupiah */
  periksa: boolean;
  /** Honorarium yang mengikuti aturan: hitungan per golongan penerimanya */
  rincian?: RincianPph21[];
}

export function hitungPajak(k: Kegiatan, aturan: AturanPajak, simpan?: IsianPajak & { nilaiDasar?: number }, ket: KeteranganPajak = {}): HasilPajak {
  const kelompok = kelompokPajak(k, ket);
  const a = aturan[kelompok];
  const adaPpn = ppnPaket(ket.paket);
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
  if (kelompok === "honorarium") {
    const rincian = ket.rincian;
    const kurang = kurangPph21(rincian);
    if (kurang) return { ...susun({ cara: "belum", dpp, ppnPersen: 0, pphJenis: "PPh 21", pphPersen: 0, catatan: kurang }, dalam), rincian };
    const pph = rincian!.reduce((s, r) => s + r.pph!, 0);
    return { ...susun({ cara: "aturan", dpp, ppnPersen: 0, pphJenis: "PPh 21", pphPersen: rincian!.length === 1 ? persenPph21(rincian![0]) : undefined }, dalam, pph), rincian };
  }

  const kenaPpn = dalam > 0 && a.ppn > 0 && dpp > a.ppnBatas;
  const kenaPph = a.pphJenis !== "" && a.pph > 0 && dpp > a.pphBatas;
  const catatan = [
    a.ppn > 0 && !kenaPpn && (dalam === 0 ? "PPN: dokumennya tanpa PPN" : `PPN: tidak lebih dari ${rupiah(a.ppnBatas)}`),
    a.pphJenis !== "" && a.pph > 0 && !kenaPph && `${namaPph(a.pphJenis)}: tidak lebih dari ${rupiah(a.pphBatas)}`,
  ].filter(Boolean);
  return susun(
    { cara: "aturan", dpp, ppnPersen: kenaPpn ? a.ppn : 0, pphJenis: kenaPph ? a.pphJenis : "", pphPersen: kenaPph ? a.pph : 0, catatan: catatan.join(" · ") || undefined },
    dalam,
  );
}

/** 1.5 → "1,5%" */
export const persen = (n: number) => `${desimal(n, 2)}%`;
/** "PPN 11%" · "PPh 22 1,5%" · "PPh 21" (ditulis dalam rupiah) */
export const labelPph = (h: Pick<HasilPajak, "pphJenis" | "pphPersen">) => (h.pphPersen === undefined ? namaPph(h.pphJenis) : `${namaPph(h.pphJenis)} ${persen(h.pphPersen)}`);
