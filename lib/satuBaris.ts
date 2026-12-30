/**
 * SATU BARIS, SATU KEGIATAN (menu Belanja)
 * ----------------------------------------
 * Pengguna mengisi satu baris; dari baris itu disusun isian semua tahap Kwitansi (4) atau SPK (7):
 *  - Nomor : disusun otomatis dari tanggal dokumennya (bulan, tanggal, nomor urut; lihat nomorOtomatis di
 *            lib/pengadaan.ts) atau ditulis manual, dipilih per dokumen. Bila nomor Nota Dinas ditulis manual, dokumen
 *            otomatis yang bertanggal sama ikut memakainya. Selama tanggal dokumennya belum diisi, nomornya memakai tanggal
 *            Nota Dinas. Nomor surat milik penyedia selalu diketik.
 *  - Tanggal: Kwitansi: Surat Pesanan = Nota Dinas; BA Pemeriksaan & BAST = Nota Pembelian; Kwitansi = BAST.
 *            Tanggal tiap dokumen tetap bisa diubah sendiri. SPK: tiap dokumen diisi masing-masing, tidak ada yang mengikuti.
 *  - Harga : sama dengan HPS kecuali diubah di jendela HPS.
 *  - SPK disimpan dalam tiga tahap (KELOMPOK_SPK): Persiapan, Pelaksanaan, Pembayaran; boleh juga sekaligus. SPK yang baru
 *    tersimpan sebagian dilanjutkan dari menu Belanja (isianPaket, public.lanjutkan_belanja).
 * Bentuk isian tiap tahap sama dengan form per tahap di menu Kwitansi & Kontrak; database memeriksa ulang semuanya
 * (public.terbitkan_belanja).
 */
import type { Dana } from "@/lib/data";
import { akunSesuaiDana } from "@/lib/data";
import { rupiah, tanggal as tglIndo } from "@/lib/format";
import { akunDariMak, salahMak } from "@/lib/mak";
import { ADA_BAWAAN, BATAS_KWITANSI, bulanTanggal, hitungTotal, kurangPenyedia, lebihBatasKwitansi, nomorDokumen, nomorGanda, polaNomor, salahPenyedia, tanggalEvaluasi, tengahNomor, type JenisNomor, type NomorDipakai } from "@/lib/pengadaan";
import type { DataPenyedia, ItemPaket, Paket, PengaturanDokumen } from "@/lib/types";

/** Isi satu baris; bentuk ini juga yang disimpan bila HPS-nya menyusul */
export interface IsianBaris {
  alur: Paket["alur"];
  dana: Dana;
  pekerjaan: string;
  unit: string;
  mak: string;
  makManual?: boolean;
  akunUraian?: string;
  /** penyedia dari Referensi */
  penyediaId?: string;
  /** hanya bila penyedianya baru, atau datanya dilengkapi di baris ini */
  penyedia?: DataPenyedia;
  /** tanggal & nomor Nota Dinas: awal bagi dokumen lain */
  tanggal: string;
  nomor: string;
  /** kunci dokumen yang nomornya ditulis manual; dokumen lain otomatis */
  manual?: string[];
  /** hanya di baris yang disimpan sebelum pilihannya per dokumen: nomor diketik sendiri */
  nomorManual?: boolean;
  /** nomor & tanggal dokumen lain yang diketik pengguna */
  nomorLain: Record<string, string>;
  tanggalLain: Record<string, string>;
  ppkId: string;
  ppId: string;
  /** Kwitansi: batas pelaksanaan Surat Pesanan (hari) */
  batas: string;
  /* khusus SPK */
  jenis: string;
  /** kosong = sama dengan total HPS */
  pagu: string;
  jangka: string;
  syarat: string;
  berlaku: string;
  masukJam: string;
  bukaJam: string;
  memenuhi: boolean;
  /** rencana tanggal SPK yang dicetak di Undangan; kosong = tanggal SPK, atau tanggal BAHPL selama SPK-nya belum bertanggal */
  rencanaSpk?: string;
  /** diterbitkan sampai tahap ini (lihat KELOMPOK_SPK); kosong = semua */
  sampai?: number;
}

/** Baris yang tersimpan dan menunggu HPS */
export interface BarisBelanja {
  id: string;
  tahun: number;
  dana: Dana;
  alur: Paket["alur"];
  pekerjaan: string;
  isian: IsianBaris;
  dibuatOleh: string;
  diubahPada: string;
}

export interface HargaBaris {
  item: ItemPaket[];
  ppn: boolean;
  /** Kwitansi: PPN pada nota pembelian */
  ppnBeli: boolean;
  /** harga satuan pembelian (Kwitansi) atau penawaran (SPK), urut sesuai item */
  tawar: number[];
  /** SPK: harga satuan hasil negosiasi */
  nego: number[];
}

export interface DokumenBaris {
  kunci: string;
  tahap: number;
  nama: string;
  /** nama pendek untuk judul kolomnya */
  kolom?: string;
  /** pola nomor: [awal, akhir]; "penyedia" = nomor surat milik penyedia; tanpa pola = tidak bernomor */
  pola?: ((dana: string, tanggal: string) => [string, string]) | "penyedia";
  /** tanggal bawaan mengikuti dokumen ini; kosong = diisi sendiri */
  ikut?: string;
  /** tidak boleh sebelum / setelah dokumen ini */
  min?: string;
  maks?: string;
  /** tanggal & nomornya boleh dikosongkan */
  opsional?: boolean;
}

const pola = (jenis: JenisNomor, alur: Paket["alur"]) => (dana: string, t: string): [string, string] => {
  const p = polaNomor(jenis, dana, t, alur);
  return [p.awal, p.akhir];
};
const kw = (jenis: JenisNomor) => pola(jenis, "Kwitansi");
const ko = (jenis: JenisNomor) => pola(jenis, "Kontrak");

const DOKUMEN_KWITANSI: DokumenBaris[] = [
  { kunci: "nd", tahap: 1, nama: "Nota Dinas", pola: kw("nd") },
  { kunci: "sp", tahap: 2, nama: "Surat Pesanan", pola: kw("sp"), ikut: "nd", min: "nd" },
  { kunci: "nota", tahap: 3, nama: "Nota Pembelian", pola: kw("nota"), ikut: "sp", min: "sp" },
  { kunci: "bap", tahap: 4, nama: "BA Pemeriksaan", pola: kw("bap"), ikut: "nota", min: "nota" },
  { kunci: "bast", tahap: 4, nama: "BAST", pola: kw("bast"), ikut: "nota", min: "nota" },
  { kunci: "kw", tahap: 4, nama: "Kwitansi", pola: kw("kw"), ikut: "bast", min: "nota" },
];

/** Tanggal tiap dokumen SPK diisi masing-masing; yang diperiksa hanya urutannya (min & maks) */
const DOKUMEN_SPK: DokumenBaris[] = [
  { kunci: "nd", tahap: 1, nama: "Nota Dinas", pola: ko("nd") },
  { kunci: "dok", tahap: 2, nama: "Dokumen Pengadaan", kolom: "Dok. Pengadaan", pola: ko("dok"), min: "nd" },
  { kunci: "undangan", tahap: 2, nama: "Undangan", pola: ko("undangan"), min: "dok" },
  { kunci: "masuk", tahap: 2, nama: "batas pemasukan penawaran", kolom: "batas penawaran", min: "undangan" },
  { kunci: "penawaran", tahap: 3, nama: "Surat Penawaran", kolom: "Penawaran", pola: "penyedia", min: "undangan", maks: "masuk" },
  { kunci: "bapp", tahap: 4, nama: "BA Pembukaan", pola: ko("bapp"), min: "masuk" },
  { kunci: "baep", tahap: 4, nama: "BA Evaluasi", pola: ko("baep"), min: "bapp" },
  { kunci: "baktn", tahap: 4, nama: "BA Klarifikasi & Negosiasi", kolom: "BA Negosiasi", pola: ko("baktn"), min: "baep" },
  { kunci: "bahpl", tahap: 4, nama: "BAHPL", pola: ko("bahpl"), min: "baktn" },
  { kunci: "spk", tahap: 5, nama: "SPK", pola: ko("spk"), min: "bahpl" },
  { kunci: "sp", tahap: 5, nama: "Surat Pesanan", pola: ko("sp"), min: "spk" },
  { kunci: "bap", tahap: 6, nama: "BA Pemeriksaan", pola: ko("bap"), min: "sp" },
  { kunci: "bast", tahap: 6, nama: "BAST", pola: ko("bast"), min: "bap" },
  { kunci: "bsthp", tahap: 6, nama: "BAPHP", pola: ko("bsthp"), min: "bast" },
  { kunci: "mohon", tahap: 7, nama: "Permohonan Pembayaran", kolom: "Permohonan Bayar", pola: "penyedia", min: "bast", maks: "bayar", opsional: true },
  { kunci: "bayar", tahap: 7, nama: "BA Pembayaran", pola: ko("bayar"), min: "bast" },
  { kunci: "kw", tahap: 7, nama: "Kuitansi", pola: ko("kw"), min: "bast" },
];
export const dokumenBaris = (alur: Paket["alur"], sampai = 7) => (alur === "Kontrak" ? DOKUMEN_SPK : DOKUMEN_KWITANSI).filter((d) => d.tahap <= sampai);

/** Surat penyedia yang tidak bernomor (database mewajibkan isian nomornya) */
export const TANPA_NOMOR = "Tanpa nomor";

/** Tanggal satu dokumen (ISO); "" = belum diisi */
export function tanggalDokumen(x: IsianBaris, kunci: string): string {
  if (kunci === "nd") return x.tanggal;
  const ikut = dokumenBaris(x.alur).find((d) => d.kunci === kunci)?.ikut;
  return x.tanggalLain[kunci] || (ikut ? tanggalDokumen(x, ikut) : "");
}

export interface NomorBaris {
  /** isi kotak isian: bagian tengah, atau nomor lengkap bila ditulis lengkap */
  ketik: string;
  /** nomor yang tercetak & tersimpan */
  lengkap: string;
}

/** Nomor tengah otomatis untuk satu tanggal dokumen (nomorOtomatis dengan daftar paket yang ada) */
export type Otomatis = (tanggal: string) => string;

const lengkapi = (ketik: string, [awal, akhir]: [string, string]) => (!ketik ? "" : ketik.includes("/") ? ketik : awal + ketik + akhir);

/** Dokumen yang nomornya ditulis manual, termasuk nomor yang terketik di baris yang disimpan sebelum pilihannya per dokumen */
export function kolomManual(x: IsianBaris): string[] {
  const terketik = dokumenBaris(x.alur).filter((d) => typeof d.pola === "function" && x.nomorLain[d.kunci]?.trim()).map((d) => d.kunci);
  if (x.manual) return [...new Set([...x.manual, ...terketik])];
  return x.nomorManual || x.nomor.trim() ? ["nd", ...terketik] : [];
}

/** Nomor semua dokumen satu baris: otomatis per tanggal, atau yang diketik. Tanpa tanggal: sementara memakai tanggal Nota Dinas. */
export function nomorBaris(x: IsianBaris, otomatis: Otomatis): Record<string, NomorBaris> {
  const nd = x.nomor.trim();
  const manual = kolomManual(x);
  // nomor Nota Dinas yang ditulis manual dipakai juga oleh dokumen otomatis bertanggal sama: satu kegiatan, satu nomor urut
  const tengahNd = manual.includes("nd") ? (nd.includes("/") ? (tengahNomor("nd", nd, x.alur) ?? "") : nd) : "";
  const nomorNd = /^\d{6}$/.test(tengahNd) && tengahNd.startsWith(bulanTanggal(x.tanggal)) ? tengahNd : "";
  const hasil: Record<string, NomorBaris> = {};
  for (const d of dokumenBaris(x.alur)) {
    if (!d.pola) continue;
    const isi = d.kunci === "nd" ? nd : (x.nomorLain[d.kunci] ?? "").trim();
    if (typeof d.pola !== "function") {
      hasil[d.kunci] = { ketik: isi, lengkap: isi || (d.opsional ? "" : TANPA_NOMOR) };
      continue;
    }
    const t = tanggalDokumen(x, d.kunci) || x.tanggal;
    const ketik = manual.includes(d.kunci) ? isi : nomorNd && t === x.tanggal ? nomorNd : otomatis(t);
    hasil[d.kunci] = { ketik, lengkap: t || ketik.includes("/") ? lengkapi(ketik, d.pola(x.dana, t)) : "" };
  }
  return hasil;
}

const adalahSurat = (d: DokumenBaris) => d.pola === "penyedia";
/** Nomor yang diperiksa agar tidak ganda: semua dokumen bernomor, termasuk surat dari penyedia */
export const nomorTercatat = (alur: Paket["alur"], nomor: Record<string, NomorBaris>, sampai = 7, dari = 0): Parameters<typeof nomorGanda>[0] =>
  Object.fromEntries(dokumenBaris(alur, sampai).filter((d) => d.tahap > dari && d.pola).map((d) => [d.kunci, nomor[d.kunci].lengkap]));
/** Penyedia satu baris; undefined = penyedia baru, jadi belum punya surat lain */
export const idPenyediaBaris = (x: IsianBaris) => (x.penyedia ? x.penyedia.id : x.penyediaId) || undefined;

/** Nomor yang sudah ditulis manual di baris Menunggu HPS; dokumennya belum terbit, tetapi nomornya sudah terpakai */
export const nomorMenunggu = (baris: BarisBelanja[]): NomorDipakai[] =>
  baris.map((b) => {
    const nomor = nomorBaris(b.isian, () => "");
    const pilih = (surat: boolean) => dokumenBaris(b.alur).filter((d) => d.pola && adalahSurat(d) === surat && nomor[d.kunci].ketik).map((d) => nomor[d.kunci].lengkap);
    const penyediaId = idPenyediaBaris(b.isian);
    return {
      id: b.id,
      sebutan: `baris Menunggu HPS "${b.pekerjaan}"`,
      dana: b.dana,
      tahun: b.tahun,
      nomor: pilih(false),
      penyedia: penyediaId ? { id: penyediaId, nomor: pilih(true) } : undefined,
    };
  });

/** Tiga tahap simpan SPK di menu Belanja beserta tahap alurnya */
export const KELOMPOK_SPK = [
  { kunci: "persiapan", nama: "Persiapan", ket: "Dokumen Pengadaan s.d. BAHPL", dari: 1, sampai: 4 },
  { kunci: "pelaksanaan", nama: "Pelaksanaan", ket: "SPK & SP", dari: 5, sampai: 5 },
  { kunci: "pembayaran", nama: "Pembayaran", ket: "BA Pemeriksaan s.d. Kuitansi", dari: 6, sampai: 7 },
] as const;
export const kelompokSpk = (tahap: number) => KELOMPOK_SPK.find((g) => tahap <= g.sampai) ?? KELOMPOK_SPK[2];

/** Tahap terakhir yang bisa diterbitkan; SPK berhenti sebelum dokumen pembayaran bila data KPA & DIPA tahun itu belum diisi */
export const sampaiTahap = (alur: Paket["alur"], tahun: number, pengaturan: PengaturanDokumen[]) =>
  alur === "Kwitansi" ? 4 : pengaturan.some((p) => p.tahun === tahun && p.dipaNomor && p.kpaNama) ? 7 : 6;

export const rencanaSpk = (x: IsianBaris) => x.rencanaSpk || tanggalDokumen(x, "spk") || tanggalDokumen(x, "bahpl");

export interface Salah {
  pesan: string;
  /** kunci isian yang ditandai merah; "rincian" = ada di bagian Rincian lain; "no-/tgl-<kunci>" = kotak nomor / tanggal dokumen */
  di: string[];
}

const hari = (v: string) => Number(v) >= 1 && Number(v) <= 365;

/** Isian baris selain HPS. `penyedia`: data penyedia yang akan dicetak. null = siap */
export function periksaBaris(x: IsianBaris, penyedia: DataPenyedia | undefined, sampai: number, otomatis: Otomatis, dipakai: NomorDipakai[] = []): Salah | null {
  const spk = x.alur === "Kontrak";
  const kurang: [boolean, string, string][] = [
    [x.pekerjaan.trim().length < 3, "nama kegiatan", "pekerjaan"],
    [!x.unit, "unit kerja", "unit"],
    [!x.mak, "MAK", "mak"],
    [!penyedia, "penyedia", "penyedia"],
    [!x.tanggal, "tanggal", "tanggal"],
    [!x.nomor.trim() && kolomManual(x).includes("nd"), "nomor Nota Dinas", "nomor"],
    [spk && x.syarat.trim().length < 3, "bidang/sub bidang penyedia", "syarat"],
    [!x.ppkId, "PPK penanda tangan", "rincian"],
    [!x.ppId, "Pejabat Pengadaan", "rincian"],
    [spk && x.jenis.trim().length < 3, "jenis pengadaan", "rincian"],
    [spk && x.masukJam.trim().length < 3, "jam pemasukan penawaran", "jam"],
    [spk && x.bukaJam.trim().length < 3, "jam pembukaan", "rincian"],
  ];
  const belum = kurang.filter(([k]) => k);
  if (belum.length) return { pesan: `Lengkapi ${belum.map(([, nama]) => nama).join(", ")}`, di: belum.map(([, , di]) => di) };
  const satu = (pesan: string, di: string): Salah => ({ pesan, di: [di] });
  if (x.pekerjaan.trim().length > 300) return satu("Nama kegiatan maksimal 300 karakter", "pekerjaan");
  const makSalah = x.makManual ? salahMak(x.mak, x.dana) : akunSesuaiDana(akunDariMak(x.mak), x.dana) ? null : `MAK ${x.mak} tidak sesuai untuk sumber dana ${x.dana}`;
  if (makSalah) return satu(makSalah, "mak");
  const p = penyedia as DataPenyedia;
  const dataKurang = kurangPenyedia(p);
  if (dataKurang.length) return satu(`Lengkapi data penyedia: ${dataKurang.join(", ")}`, "penyedia");
  const dataSalah = salahPenyedia(p);
  if (dataSalah) return satu(dataSalah, "penyedia");
  if (spk && !hari(x.jangka)) return satu("Jangka waktu pelaksanaan harus 1–365 hari", "jangka");
  if (spk && !hari(x.berlaku)) return satu("Masa berlaku penawaran harus 1–365 hari", "rincian");
  if (!spk && !hari(x.batas)) return satu("Batas waktu pelaksanaan harus 1–365 hari", "rincian");
  if (spk && !x.memenuhi) return satu("Centang pernyataan bahwa penawaran memenuhi persyaratan", "memenuhi");
  const dokumenSalah = periksaDokumen(x, 0, sampai, otomatis, dipakai);
  if (dokumenSalah) return dokumenSalah;
  const rencana = rencanaSpk(x);
  if (spk && rencana < tanggalDokumen(x, "bahpl")) return satu(`Rencana SPK (${tglIndo(rencana)}) tidak boleh sebelum BAHPL (${tglIndo(tanggalDokumen(x, "bahpl"))})`, "rencana");
  if (spk && rencana.slice(0, 4) !== x.tanggal.slice(0, 4)) return satu(`Rencana SPK harus pada tahun anggaran ${x.tanggal.slice(0, 4)}`, "rencana");
  return null;
}

/** Tanggal & nomor dokumen setelah tahap `dari` s.d. tahap `sampai`; `sendiri`: paket yang sedang dilanjutkan. null = siap */
export function periksaDokumen(x: IsianBaris, dari: number, sampai: number, otomatis: Otomatis, dipakai: NomorDipakai[], sendiri?: Paket): Salah | null {
  const spk = x.alur === "Kontrak";
  const satu = (pesan: string, di: string): Salah => ({ pesan, di: [di] });
  const semua = dokumenBaris(x.alur, sampai).filter((d) => d.tahap > dari);
  const acuan = (k: string) => dokumenBaris(x.alur).find((y) => y.kunci === k)?.nama ?? "";
  const nomor = nomorBaris(x, otomatis);
  const tahun = x.tanggal.slice(0, 4);
  // semua yang masih kosong ditandai sekaligus; pesannya menyebut empat yang pertama
  const isiDulu = (apa: "tanggal" | "nomor", di: "tgl" | "no", xs: DokumenBaris[]): Salah => ({
    pesan: `Isi ${apa} ${xs.slice(0, 4).map((d) => d.nama).join(", ")}${xs.length > 4 ? `, dan ${xs.length - 4} dokumen lain` : ""}`,
    di: xs.map((d) => `${di}-${d.kunci}`),
  });
  const tanpaTanggal = semua.filter((d) => !d.opsional && !tanggalDokumen(x, d.kunci));
  if (tanpaTanggal.length) return isiDulu("tanggal", "tgl", tanpaTanggal);
  const tanpaNomor = semua.filter((d) => typeof d.pola === "function" && !nomor[d.kunci].ketik);
  if (tanpaNomor.length) return isiDulu("nomor", "no", tanpaNomor);
  for (const d of semua) {
    const di = d.kunci === "nd" ? "nomor" : `no-${d.kunci}`;
    const n = nomor[d.kunci];
    if (n && n.lengkap.length < 3 && !(d.opsional && !n.lengkap)) return satu(`Isi nomor ${d.nama}${d.opsional ? " minimal 3 karakter, atau kosongkan" : ""}`, di);
    if (n && n.lengkap.length > (spk && d.kunci === "kw" ? 60 : 100)) return satu(`Nomor ${d.nama} terlalu panjang`, di);
    const t = tanggalDokumen(x, d.kunci);
    if (d.opsional && !t) continue;
    const diTgl = d.kunci === "nd" ? "tanggal" : `tgl-${d.kunci}`;
    if (t.slice(0, 4) !== tahun) return satu(`Tanggal ${d.nama} harus pada tahun anggaran ${tahun}`, diTgl);
    if (d.min && t < tanggalDokumen(x, d.min)) return satu(`Tanggal ${d.nama} tidak boleh sebelum ${acuan(d.min)} (${tglIndo(tanggalDokumen(x, d.min))})`, diTgl);
    if (d.maks && t > tanggalDokumen(x, d.maks)) return satu(`Tanggal ${d.nama} melewati ${acuan(d.maks)} (${tglIndo(tanggalDokumen(x, d.maks))})`, diTgl);
  }
  const ganda = nomorGanda(nomorTercatat(x.alur, nomor, sampai, dari), dipakai, Number(tahun), sendiri, x.alur, idPenyediaBaris(x));
  return ganda.length ? { pesan: ganda[0].pesan, di: ganda.map((g) => (g.jenis === "nd" ? "nomor" : `no-${g.jenis}`)) } : null;
}

/** Total HPS, pembelian/penawaran, dan nilai akhir (kwitansi atau hasil negosiasi) */
export function totalBaris(alur: Paket["alur"], h: HargaBaris) {
  const spk = alur === "Kontrak";
  const jumlah = (harga: number[], ppn: boolean) => hitungTotal(h.item.map((b, i) => ({ jumlah: b.jumlah, hargaHps: b.hargaHps, harga: harga[i] || 0 })), "harga", ppn).total;
  const hps = hitungTotal(h.item, "hargaHps", h.ppn).total;
  const tawar = jumlah(h.tawar, spk ? h.ppn : h.ppnBeli);
  return { hps, tawar, akhir: spk ? jumlah(h.nego, h.ppn) : tawar };
}

/** HPS & harga terhadap batas yang berlaku; null = siap */
export function periksaHarga(x: Pick<IsianBaris, "alur" | "pagu">, h: HargaBaris): string | null {
  const spk = x.alur === "Kontrak";
  const n = totalBaris(x.alur, h);
  const lebih = spk ? null : lebihBatasKwitansi(n.hps);
  if (lebih) return lebih;
  const pagu = Number(x.pagu) || 0;
  if (spk && pagu > 0 && n.hps > pagu) return `Total HPS ${rupiah(n.hps)} melebihi pagu anggaran ${rupiah(pagu)}`;
  const kosong = (harga: number[]) => h.item.find((b, i) => !b.judul && !(harga[i] > 0));
  const tanpaHarga = kosong(h.tawar) ?? (spk ? kosong(h.nego) : undefined);
  if (tanpaHarga) return `Isi harga satuan ${tanpaHarga.uraian}`;
  if (n.tawar > n.hps) return `Total ${spk ? "penawaran" : "pembelian"} ${rupiah(n.tawar)} melebihi HPS ${rupiah(n.hps)}`;
  if (spk && n.akhir > n.tawar) return `Total negosiasi ${rupiah(n.akhir)} melebihi penawaran ${rupiah(n.tawar)}`;
  return null;
}
export const perluSpk = (alur: Paket["alur"], h: HargaBaris) => alur === "Kwitansi" && totalBaris(alur, h).hps > BATAS_KWITANSI;

type AmbilIsian = (kunci: string) => string;
/** Isian tahap 5–7 SPK */
const tahapAkhirSpk = (no: AmbilIsian, tgl: AmbilIsian): Record<string, unknown>[] => [
  { nomor: no("spk"), tanggal: tgl("spk"), spNomor: no("sp"), spTanggal: tgl("sp") },
  { bapNomor: no("bap"), bapTanggal: tgl("bap"), centang: true, bastNomor: no("bast"), bastTanggal: tgl("bast"), bsthpNomor: no("bsthp"), bsthpTanggal: tgl("bsthp") },
  { mohonNomor: no("mohon"), mohonTanggal: tgl("mohon"), kwNomor: no("kw"), kwTanggal: tgl("kw"), bapNomor: no("bayar"), bapTanggal: tgl("bayar") },
];

/** Isian tiap tahap untuk public.terbitkan_belanja, urut mulai tahap 1 */
export function tahapBaris(x: IsianBaris, h: HargaBaris, penyedia: DataPenyedia, sampai: number, otomatis: Otomatis): Record<string, unknown>[] {
  const spk = x.alur === "Kontrak";
  const n = nomorBaris(x, otomatis);
  const no = (k: string) => n[k]?.lengkap ?? "";
  const tgl = (k: string) => tanggalDokumen(x, k);
  const nd = {
    pekerjaan: x.pekerjaan.trim(),
    unit: x.unit,
    dana: x.dana,
    mak: x.mak,
    ...(x.makManual ? { makManual: true, akunUraian: x.akunUraian?.trim() || undefined } : {}),
    ndNomor: no("nd"),
    ndTanggal: tgl("nd"),
    ppn: h.ppn,
    item: h.item,
    ppkId: x.ppkId,
  };
  if (!spk)
    return [
      nd,
      { spNomor: no("sp"), spTanggal: tgl("sp"), batasHari: Number(x.batas), penyedia, ppId: x.ppId },
      { notaNomor: no("nota"), notaTanggal: tgl("nota"), ppn: h.ppnBeli, harga: h.tawar },
      { kwNomor: no("kw"), kwTanggal: tgl("kw"), bapNomor: no("bap"), bapTanggal: tgl("bap"), bastNomor: no("bast"), bastTanggal: tgl("bast"), centang: true },
    ];
  return [
    {
      ...nd,
      kontrak: {
        // sementara sama dengan nama kegiatannya (lihat menu Kontrak); keduanya dicetak di Nota Dinas
        kegiatan: x.pekerjaan.trim(),
        jenis: x.jenis.trim(),
        pagu: Number(x.pagu) || totalBaris(x.alur, h).hps,
        jangkaHari: Number(x.jangka),
        syarat: x.syarat.trim(),
      },
    },
    {
      dokNomor: no("dok"),
      dokTanggal: tgl("dok"),
      nomor: no("undangan"),
      tanggal: tgl("undangan"),
      masukTanggal: tgl("masuk"),
      masukJam: x.masukJam.trim(),
      bukaTanggal: tgl("bapp"),
      spkTanggal: rencanaSpk(x),
      berlakuHari: Number(x.berlaku),
      penyedia,
      ppId: x.ppId,
    },
    { nomor: no("penawaran"), tanggal: tgl("penawaran"), hari: Number(x.jangka), harga: h.tawar },
    {
      tanggal: tgl("bapp"),
      jam: x.bukaJam.trim(),
      bappNomor: no("bapp"),
      baepNomor: no("baep"),
      baktnNomor: no("baktn"),
      bahplNomor: no("bahpl"),
      baepTanggal: tgl("baep"),
      baktnTanggal: tgl("baktn"),
      bahplTanggal: tgl("bahpl"),
      ada: ADA_BAWAAN,
      memenuhi: x.memenuhi,
      harga: h.nego,
    },
    ...tahapAkhirSpk(no, tgl),
  ].slice(0, sampai);
}

/* ---------- Melanjutkan SPK yang sudah tersimpan sebagian ---------- */
/** Yang diketik untuk dokumen yang belum tersimpan; kunci tanpa isi di `nomorLain` = kolomnya dibuka tetapi belum diketik */
export type KetikanDokumen = Pick<IsianBaris, "nomorLain" | "tanggalLain"> & { manual: string[] };

/** Ketikan untuk dokumen setelah tahap tertentu, dibawa saat barisnya baru disimpan sebagian */
export function ketikanSetelah(k: Pick<IsianBaris, "manual" | "nomorLain" | "tanggalLain">, tahap: number): KetikanDokumen {
  const nanti = new Set(dokumenBaris("Kontrak").filter((d) => d.tahap > tahap).map((d) => d.kunci));
  const saring = (x: Record<string, string>) => Object.fromEntries(Object.entries(x).filter(([kunci, isi]) => nanti.has(kunci) && isi));
  return { manual: (k.manual ?? []).filter((kunci) => nanti.has(kunci)), nomorLain: saring(k.nomorLain), tanggalLain: saring(k.tanggalLain) };
}

/** Nomor & tanggal yang pernah disimpan di paket SPK, termasuk tahap yang dibatalkan (isiannya tetap tersimpan) */
function dokumenPaket(p: Paket): { nomor: Record<string, string | undefined>; tanggal: Record<string, string | undefined> } {
  const { undangan: u, penawaran, evaluasi, spk, terima, bayar } = p.kontrak ?? {};
  const e = tanggalEvaluasi(evaluasi);
  return {
    nomor: { ...nomorDokumen(p), penawaran: penawaran?.nomor, mohon: bayar?.mohonNomor },
    tanggal: {
      nd: p.nd.tanggal,
      dok: u?.dokTanggal,
      undangan: u?.tanggal,
      masuk: u?.masukTanggal,
      penawaran: penawaran?.tanggal,
      bapp: e.bapp,
      baep: e.baep,
      baktn: e.baktn,
      bahpl: e.bahpl,
      // rencana di Undangan, kecuali bila cuma bawaannya (tanggal BAHPL): tanggal SPK diisi sendiri
      spk: spk?.tanggal ?? (u?.spkTanggal !== e.bahpl ? u?.spkTanggal : undefined),
      sp: spk?.spTanggal,
      bap: terima?.bapTanggal,
      bast: terima?.bastTanggal,
      bsthp: terima?.bsthpTanggal,
      mohon: bayar?.mohonTanggal,
      bayar: bayar?.bapTanggal,
      kw: bayar?.kwTanggal,
    },
  };
}

/** Ketikan awal saat SPK dilanjutkan: bawaan dari baris isian, atau isian tahap yang pernah dibatalkan; Tgl SPK menurut Undangan */
export function ketikanLanjutan(p: Paket, otomatis: Otomatis, bawaan?: KetikanDokumen): KetikanDokumen {
  const lama = dokumenPaket(p);
  const k: KetikanDokumen = { manual: [], nomorLain: {}, tanggalLain: {} };
  for (const d of dokumenBaris("Kontrak").filter((y) => y.tahap > p.tahap)) {
    const t = lama.tanggal[d.kunci];
    const n = lama.nomor[d.kunci];
    if (t) k.tanggalLain[d.kunci] = t;
    if (!n) continue;
    const isi = typeof d.pola === "function" ? (tengahNomor(d.kunci as JenisNomor, n, "Kontrak") ?? n) : n;
    if (typeof d.pola === "function" && isi === otomatis(t ?? "")) continue;
    if (typeof d.pola === "function") k.manual.push(d.kunci);
    k.nomorLain[d.kunci] = isi;
  }
  if (!bawaan) return k;
  return { manual: [...new Set([...k.manual, ...bawaan.manual])], nomorLain: { ...k.nomorLain, ...bawaan.nomorLain }, tanggalLain: { ...k.tanggalLain, ...bawaan.tanggalLain } };
}

/** Isian satu baris dari paket SPK: dokumen yang sudah tersimpan memakai nomor & tanggalnya, sisanya dari ketikan */
export function isianPaket(p: Paket, k: KetikanDokumen): IsianBaris {
  const lama = dokumenPaket(p);
  const sudah = dokumenBaris("Kontrak", p.tahap).filter((d) => d.kunci !== "nd");
  // ketikan di kolom yang sudah dikembalikan ke Otomatis tidak dipakai
  const ketik = dokumenBaris("Kontrak").filter((d) => k.nomorLain[d.kunci] !== undefined && (d.pola === "penyedia" || k.manual.includes(d.kunci)));
  const ambil = (x: Record<string, string | undefined>) => Object.fromEntries(sudah.filter((d) => x[d.kunci]).map((d) => [d.kunci, x[d.kunci] as string]));
  return {
    alur: "Kontrak",
    dana: p.dana as Dana,
    pekerjaan: p.pekerjaan,
    unit: p.unit,
    mak: p.mak,
    penyediaId: p.penyediaId,
    tanggal: p.nd.tanggal,
    nomor: p.nd.nomor,
    manual: ["nd", ...sudah.filter((d) => typeof d.pola === "function").map((d) => d.kunci), ...k.manual.filter((kunci) => k.nomorLain[kunci] !== undefined)],
    nomorLain: { ...Object.fromEntries(ketik.map((d) => [d.kunci, k.nomorLain[d.kunci]])), ...ambil(lama.nomor) },
    tanggalLain: { ...k.tanggalLain, ...ambil(lama.tanggal) },
    ppkId: p.ppkId,
    ppId: p.ppId ?? "",
    batas: "",
    jenis: p.kontrak?.nd?.jenis ?? "",
    pagu: "",
    jangka: String(p.kontrak?.nd?.jangkaHari ?? ""),
    syarat: p.kontrak?.nd?.syarat ?? "",
    berlaku: String(p.kontrak?.undangan?.berlakuHari ?? ""),
    masukJam: p.kontrak?.undangan?.masukJam ?? "",
    bukaJam: p.kontrak?.evaluasi?.jam ?? "",
    memenuhi: true,
  };
}

/** Nomor dokumen yang sudah tersimpan untuk ditampilkan: bagian tengahnya bila mengikuti pola, nomor lengkapnya apa adanya */
export function nomorTersimpan(p: Paket): Record<string, NomorBaris> {
  const { nomor } = dokumenPaket(p);
  return Object.fromEntries(
    dokumenBaris("Kontrak", p.tahap)
      .filter((d) => d.pola)
      .map((d) => {
        const lengkap = nomor[d.kunci] ?? "";
        return [d.kunci, { lengkap, ketik: tengahNomor(d.kunci as JenisNomor, lengkap, "Kontrak") ?? lengkap }];
      }),
  );
}

/** Isian tahap berikutnya untuk public.lanjutkan_belanja; `dari` = tahap terakhir yang sudah tersimpan (minimal 4) */
export function tahapLanjutan(x: IsianBaris, dari: number, sampai: number, otomatis: Otomatis): Record<string, unknown>[] {
  const n = nomorBaris(x, otomatis);
  return tahapAkhirSpk((k) => n[k]?.lengkap ?? "", (k) => tanggalDokumen(x, k)).slice(dari - 4, sampai - 4);
}
