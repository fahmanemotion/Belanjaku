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
 * Bentuk isian tiap tahap sama dengan form per tahap di menu Kwitansi & Kontrak; database memeriksa ulang semuanya
 * (public.terbitkan_belanja).
 */
import type { Dana } from "@/lib/data";
import { akunSesuaiDana } from "@/lib/data";
import { rupiah, tanggal as tglIndo } from "@/lib/format";
import { akunDariMak, salahMak } from "@/lib/mak";
import { ADA_BAWAAN, BATAS_KWITANSI, bulanTanggal, hitungTotal, kurangPenyedia, lebihBatasKwitansi, nomorGanda, polaNomor, salahPenyedia, tengahNomor, type JenisNomor, type NomorDipakai, type NomorDokumen } from "@/lib/pengadaan";
import type { DataPenyedia, ItemPaket, Paket } from "@/lib/types";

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
  { kunci: "mohon", tahap: 7, nama: "Permohonan Pembayaran", kolom: "Permohonan", pola: "penyedia", min: "bast" },
  { kunci: "bayar", tahap: 7, nama: "BA Pembayaran", pola: ko("bayar"), min: "mohon" },
  { kunci: "kw", tahap: 7, nama: "Kuitansi", pola: ko("kw"), min: "mohon" },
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
      hasil[d.kunci] = { ketik: isi, lengkap: isi || TANPA_NOMOR };
      continue;
    }
    const t = tanggalDokumen(x, d.kunci) || x.tanggal;
    const ketik = manual.includes(d.kunci) ? isi : nomorNd && t === x.tanggal ? nomorNd : otomatis(t);
    hasil[d.kunci] = { ketik, lengkap: t || ketik.includes("/") ? lengkapi(ketik, d.pola(x.dana, t)) : "" };
  }
  return hasil;
}

/** Nomor yang tidak boleh kembar: semua kecuali surat milik penyedia */
export const nomorTercatat = (alur: Paket["alur"], nomor: Record<string, NomorBaris>, sampai = 7): NomorDokumen =>
  Object.fromEntries(dokumenBaris(alur, sampai).filter((d) => typeof d.pola === "function").map((d) => [d.kunci, nomor[d.kunci].lengkap]));

/** Nomor yang sudah ditulis manual di baris Menunggu HPS; dokumennya belum terbit, tetapi nomornya sudah terpakai */
export const nomorMenunggu = (baris: BarisBelanja[]): NomorDipakai[] =>
  baris
    .filter((b) => kolomManual(b.isian).length > 0)
    .map((b) => ({
      id: b.id,
      sebutan: `baris Menunggu HPS "${b.pekerjaan}"`,
      dana: b.dana,
      tahun: b.tahun,
      nomor: Object.values(nomorTercatat(b.alur, nomorBaris(b.isian, () => ""))).filter(Boolean),
    }));

/** Tahap terakhir yang diterbitkan; SPK berhenti sebelum dokumen pembayaran bila data KPA & DIPA belum diisi */
export const sampaiTahap = (alur: Paket["alur"], dipaAda: boolean) => (alur === "Kontrak" ? (dipaAda ? 7 : 6) : 4);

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

  const semua = dokumenBaris(x.alur, sampai);
  const nomor = nomorBaris(x, otomatis);
  const tahun = x.tanggal.slice(0, 4);
  // semua yang masih kosong ditandai sekaligus; pesannya menyebut empat yang pertama
  const isiDulu = (apa: "tanggal" | "nomor", di: "tgl" | "no", xs: DokumenBaris[]): Salah => ({
    pesan: `Isi ${apa} ${xs.slice(0, 4).map((d) => d.nama).join(", ")}${xs.length > 4 ? `, dan ${xs.length - 4} dokumen lain` : ""}`,
    di: xs.map((d) => `${di}-${d.kunci}`),
  });
  const tanpaTanggal = semua.filter((d) => !tanggalDokumen(x, d.kunci));
  if (tanpaTanggal.length) return isiDulu("tanggal", "tgl", tanpaTanggal);
  const tanpaNomor = semua.filter((d) => typeof d.pola === "function" && !nomor[d.kunci].ketik);
  if (tanpaNomor.length) return isiDulu("nomor", "no", tanpaNomor);
  for (const d of semua) {
    const di = d.kunci === "nd" ? "nomor" : `no-${d.kunci}`;
    const n = nomor[d.kunci];
    if (n && n.lengkap.length < 3) return satu(`Isi nomor ${d.nama}`, di);
    if (n && n.lengkap.length > (spk && d.kunci === "kw" ? 60 : 100)) return satu(`Nomor ${d.nama} terlalu panjang`, di);
    const t = tanggalDokumen(x, d.kunci);
    const diTgl = d.kunci === "nd" ? "tanggal" : `tgl-${d.kunci}`;
    const acuan = (k: string) => semua.find((y) => y.kunci === k)?.nama ?? "";
    if (t.slice(0, 4) !== tahun) return satu(`Tanggal ${d.nama} harus pada tahun anggaran ${tahun}`, diTgl);
    if (d.min && t < tanggalDokumen(x, d.min)) return satu(`Tanggal ${d.nama} tidak boleh sebelum ${acuan(d.min)} (${tglIndo(tanggalDokumen(x, d.min))})`, diTgl);
    if (d.maks && t > tanggalDokumen(x, d.maks)) return satu(`Tanggal ${d.nama} melewati ${acuan(d.maks)} (${tglIndo(tanggalDokumen(x, d.maks))})`, diTgl);
  }
  const ganda = kolomManual(x).length ? nomorGanda(nomorTercatat(x.alur, nomor, sampai), dipakai, Number(tahun), undefined, x.alur) : null;
  if (ganda) return satu(ganda.pesan, ganda.jenis === "nd" ? "nomor" : `no-${ganda.jenis}`);
  return null;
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
      spkTanggal: tgl("spk"),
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
    { nomor: no("spk"), tanggal: tgl("spk"), spNomor: no("sp"), spTanggal: tgl("sp") },
    { bapNomor: no("bap"), bapTanggal: tgl("bap"), centang: true, bastNomor: no("bast"), bastTanggal: tgl("bast"), bsthpNomor: no("bsthp"), bsthpTanggal: tgl("bsthp") },
    { mohonNomor: no("mohon"), mohonTanggal: tgl("mohon"), kwNomor: no("kw"), kwTanggal: tgl("kw"), bapNomor: no("bayar"), bapTanggal: tgl("bayar") },
  ].slice(0, sampai);
}
