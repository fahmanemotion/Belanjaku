/**
 * Pajak belanja sebelum dicairkan (menu Pajak). Perjadin tidak masuk.
 *
 * Pajak yang dipungut PIP Makassar (sejak v117) dan dasar hukumnya:
 *  - PPh 21    honor narasumber      tiga kategori (sejak v119), honorarium dihitung database per penerima (pph21_honorarium):
 *                                    PNS golongan I–II 0%, III 5%, IV 15%: PP 80/2010 Pasal 4;
 *                                    Non PNS 5% dari honor: ketetapan PIP (PMK 168/2023 Pasal 12 & 16 menghitung 5% dari 50% honor);
 *                                    Luar Negeri 20% dari honor: UU PPh Pasal 26
 *  - PPh 22    pengadaan barang      1,5% di atas Rp2 juta: PMK 51/2025 Pasal 3
 *  - PPh 23    pemeliharaan & jasa   2%: PMK 141/PMK.03/2015 Pasal 1
 *  - PPh Final pekerjaan konstruksi  1,75% (atau 2,65% / 4% menurut sertifikat penyedianya): PP 51/2008 yang diubah PP 9/2022, Pasal 3
 *  - PPN       barang & jasa         11% (12% × 11/12) di atas Rp2 juta: PMK 59/PMK.03/2022 Pasal 18; PMK 131/2024
 *
 * Potongan tiap kegiatan ditentukan salah satu dari:
 *  - Aturan : tarif kelompok belanjanya (ATURAN_BAWAAN, atau isi tabel aturan_pajak bila ada); mengisi jendela Atur pajak kegiatan sebelum dicatat;
 *  - Manual : persen (atau rupiah untuk PPh) yang dicatat untuk kegiatan itu; mengalahkan aturan.
 * Kelompok dengan cara "manual" (bawaan: gaji, remunerasi) selalu menunggu diisi per kegiatan.
 *
 * Dasar pengenaan = nilai kegiatan sebelum PPN. Kwitansi & Kontrak membawa keterangan PPN dari paketnya; yang tanpa PPN tidak dipotong PPN.
 * Batas nilai juga dibandingkan dengan nilai sebelum PPN. PPN 12% × 11/12 = 11% dari nilai sebelum PPN.
 */
import { desimal, rupiah } from "./format";
import { PERSEN_PPN } from "./pengadaan";
import type { JnsPkr, Kegiatan, Paket } from "./types";

/** "PPh 21" tanpa kategori = satu dokumen yang penerimanya beda kategori, ditulis dalam rupiah */
export type JenisPph = "PPh 21 PNS" | "PPh 21 Non PNS" | "PPh 21 Luar Negeri" | "PPh 21" | "PPh 22" | "PPh 23" | "PPh 4(2)";
export const JENIS_PPH: JenisPph[] = ["PPh 21 PNS", "PPh 21 Non PNS", "PPh 21 Luar Negeri", "PPh 21", "PPh 22", "PPh 23", "PPh 4(2)"];
/** Sebutan di layar: PPh Pasal 4 ayat (2) dikenal sebagai PPh Final */
export const namaPph = (j: JenisPph | "") => (j === "PPh 4(2)" ? "PPh Final" : j);

/** Kegunaan, pilihan tarif, dan catatan tiap jenis PPh untuk isian manual */
export const INFO_PPH: Record<JenisPph, { untuk: string; tarif: { persen: number; ket?: string }[]; catatan: string }> = {
  "PPh 21 PNS": {
    untuk: "PNS, TNI, Polri",
    tarif: [{ persen: 0, ket: "golongan I & II" }, { persen: 2.5 }, { persen: 5, ket: "golongan III" }, { persen: 15, ket: "golongan IV" }],
    catatan: "Penerimanya berbeda golongan? Tulis jumlah pajaknya dalam rupiah.",
  },
  "PPh 21 Non PNS": {
    untuk: "selain PNS",
    tarif: [{ persen: 5, ket: "dari seluruh nilainya" }],
    catatan: "Persennya dihitung dari seluruh nilai kegiatan.",
  },
  "PPh 21 Luar Negeri": {
    untuk: "narasumber luar negeri",
    tarif: [{ persen: 20, ket: "dari seluruh nilainya" }],
    catatan: "Persennya dihitung dari seluruh nilai kegiatan (PPh Pasal 26).",
  },
  "PPh 21": {
    untuk: "penerimanya beda kategori",
    tarif: [],
    catatan: "Penerimanya beda kategori, jadi jumlah pajaknya ditulis dalam rupiah.",
  },
  "PPh 22": {
    untuk: "pengadaan barang",
    tarif: [{ persen: 1.5, ket: "pembelian barang" }],
    catatan: "Tidak dipungut untuk BBM, gas, pelumas, benda pos, air, listrik, dan belanja dengan kartu kredit pemerintah: pilih Tanpa PPh.",
  },
  "PPh 23": {
    untuk: "pemeliharaan & jasa",
    tarif: [{ persen: 2, ket: "pemeliharaan & jasa lain" }],
    catatan: "Dihitung dari nilai jasanya. Bahan dengan faktur sendiri boleh dikeluarkan (tulis dalam rupiah).",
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

/** Tarif yang langsung terisi saat jenisnya dipilih; PNS memilih sendiri karena bergantung pada golongannya */
export const tarifAwal = (j: JenisPph): string => (j === "PPh 21 PNS" || j === "PPh 21" ? "" : String(INFO_PPH[j].tarif[0].persen));

export type KelompokPajak = "barang" | "jasa" | "konstruksi" | "honorarium" | "gaji" | "remunerasi" | "invoice";
const NAMA_KELOMPOK: Record<KelompokPajak, string> = {
  barang: "Barang & modal",
  jasa: "Pemeliharaan & jasa",
  konstruksi: "Konstruksi",
  honorarium: "Honorarium",
  gaji: "Gaji",
  remunerasi: "Remunerasi",
  invoice: "Invoice",
};
export const namaKelompok = (k: KelompokPajak) => NAMA_KELOMPOK[k];
/** Honorarium, Gaji & Remunerasi: hanya PPh 21, tanpa PPN */
export const kelompokHonor = (k: KelompokPajak) => k === "honorarium" || k === "gaji" || k === "remunerasi";
/** Jenis PPh yang bisa dipilih: honor dkk. hanya PPh 21, belanja penyedia hanya PPh 22, 23 & Final */
export const jenisPphKelompok = (k: KelompokPajak): JenisPph[] => JENIS_PPH.filter((j) => j.startsWith("PPh 21") === kelompokHonor(k));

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
export type GolonganPph21 = "I/II" | "III" | "IV" | "bukan" | "luar" | "pegawai" | "belum";
/** Penerima satu dokumen Honorarium / Honor Narsum per golongan; bruto & pph kosong = belum bisa dihitung */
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
/** Tarifnya sama dengan app.pph21_orang; tanpa persen = tidak bisa dihitung dari honornya saja */
export const GOLONGAN_PPH21: Record<GolonganPph21, { nama: string; jenis?: JenisPph; persen?: number }> = {
  "I/II": { nama: "PNS golongan I–II", jenis: "PPh 21 PNS", persen: 0 },
  III: { nama: "PNS golongan III", jenis: "PPh 21 PNS", persen: 5 },
  IV: { nama: "PNS golongan IV", jenis: "PPh 21 PNS", persen: 15 },
  bukan: { nama: "Non PNS", jenis: "PPh 21 Non PNS", persen: 5 },
  luar: { nama: "Luar negeri", jenis: "PPh 21 Luar Negeri", persen: 20 },
  pegawai: { nama: "Pegawai non PNS", jenis: "PPh 21 Non PNS" },
  belum: { nama: "Golongan belum diisi" },
};
/** Persen satu golongan; undefined = belum bisa dihitung */
export const persenPph21 = (r: RincianPph21): number | undefined => (r.pph === undefined ? undefined : GOLONGAN_PPH21[r.gol].persen);
/** Kategori PPh 21 yang ada di satu dokumen */
export const kategoriPph21 = (rincian: RincianPph21[] = []): JenisPph[] => [...new Set(rincian.flatMap((r) => GOLONGAN_PPH21[r.gol].jenis ?? []))];
/** Satu kategori bila semua penerimanya sama; selain itu "PPh 21" saja */
function jenisPph21(rincian: RincianPph21[] = []): JenisPph {
  const xs = kategoriPph21(rincian);
  return xs.length === 1 && !rincian.some((r) => r.gol === "belum") ? xs[0] : "PPh 21";
}
/** Alasan PPh 21 satu dokumen belum bisa dihitung; kosong = sudah terhitung semua */
function kurangPph21(rincian: RincianPph21[] | undefined): string {
  if (!rincian?.length) return "penerimanya belum dipilih dari daftar pegawai atau narasumber";
  const orang = (g: GolonganPph21) => rincian.find((r) => r.gol === g)?.orang ?? 0;
  return [
    orang("belum") && `golongan ${orang("belum")} penerima belum diisi di Referensi`,
    orang("pegawai") && `ada ${orang("pegawai")} pegawai non PNS (PPh 21 ikut gajinya)`,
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
  /** hasil hitungan aturan yang dikunci saat divalidasi, bukan tulisan Operator Pajak */
  dariAturan?: boolean;
}
export type IsianPajak = Pick<PajakBelanja, "ppnPersen" | "pphJenis" | "pphPersen" | "pphNilai">;
/** Yang dikirim saat validasi: potongan yang sedang tampil beserta nilai kegiatan yang menjadi dasarnya */
export type PajakDivalidasi = IsianPajak & { id: string; nilai: number; aturan: boolean };

/** Keterangan di luar kegiatannya sendiri yang ikut menentukan pajaknya */
export interface KeteranganPajak {
  paket?: Paket;
  /** JNS PKR penyedianya di Referensi */
  jnsPenyedia?: JnsPkr | "";
  /** Honorarium & Honor Narsum: penerima per golongan */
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
    case "Honor Narsum":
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
  /** Honorarium & Honor Narsum yang mengikuti aturan: hitungan per golongan penerimanya */
  rincian?: RincianPph21[];
}

export function hitungPajak(k: Kegiatan, aturan: AturanPajak, simpan?: IsianPajak & Partial<Pick<PajakBelanja, "nilaiDasar" | "dariAturan">>, ket: KeteranganPajak = {}): HasilPajak {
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
    return susun({ cara: simpan.dariAturan ? "aturan" : "manual", dpp: sebelumPpn(k.nilai, dalam), ppnPersen: simpan.ppnPersen, pphJenis: simpan.pphJenis, pphPersen: simpan.pphPersen }, dalam, simpan.pphNilai);
  }
  const dalam = adaPpn === null ? (a.cara === "aturan" ? a.ppn : 0) : adaPpn ? PERSEN_PPN : 0;
  const dpp = sebelumPpn(k.nilai, dalam);
  if (a.cara === "manual") return susun({ cara: "belum", dpp, ppnPersen: 0, pphJenis: a.pphJenis, pphPersen: 0 }, dalam);
  if (kelompok === "honorarium") {
    const rincian = ket.rincian;
    const kurang = kurangPph21(rincian);
    if (kurang) return { ...susun({ cara: "belum", dpp, ppnPersen: 0, pphJenis: jenisPph21(rincian), pphPersen: 0, catatan: kurang }, dalam), rincian };
    const pph = rincian!.reduce((s, r) => s + r.pph!, 0);
    return { ...susun({ cara: "aturan", dpp, ppnPersen: 0, pphJenis: jenisPph21(rincian), pphPersen: rincian!.length === 1 ? persenPph21(rincian![0]) : undefined }, dalam, pph), rincian };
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

/** Potongan satu kegiatan untuk validasi; "belum" tidak bisa divalidasi */
export const isiValidasi = (k: Kegiatan, h: HasilPajak): PajakDivalidasi => ({
  id: k.id,
  nilai: k.nilai,
  aturan: h.cara === "aturan",
  ppnPersen: h.ppnPersen,
  pphJenis: h.pphJenis,
  // beda golongan = tidak ada satu persen, jadi jumlahnya yang dikunci
  ...(h.pphPersen === undefined ? { pphNilai: h.pph } : { pphPersen: h.pphPersen }),
});

/** 1.5 → "1,5%" */
export const persen = (n: number) => `${desimal(n, 2)}%`;
/** "PPN 11%" · "PPh 22 1,5%" · "PPh 21" (ditulis dalam rupiah) */
export const labelPph = (h: Pick<HasilPajak, "pphJenis" | "pphPersen">) => (h.pphPersen === undefined ? namaPph(h.pphJenis) : `${namaPph(h.pphJenis)} ${persen(h.pphPersen)}`);
