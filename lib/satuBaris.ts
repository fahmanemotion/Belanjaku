/**
 * SATU BARIS, SATU KEGIATAN (menu Belanja)
 * ----------------------------------------
 * Pengguna mengisi satu baris; dari baris itu disusun isian semua tahap Kwitansi (4) atau SPK (7):
 *  - Nomor Kwitansi: disusun otomatis dari tanggal dokumennya (bulan, tanggal, nomor urut; lihat nomorOtomatis di
 *            lib/pengadaan.ts). "Tulis manual": nomor Nota Dinas diketik, dokumen lain memakai nomor urut yang sama
 *            sampai nomornya ikut diketik.
 *  - Nomor SPK: satu nomor agenda untuk Nota Dinas, dokumen berikutnya melanjutkan (+1). Nomor yang diubah menjadi awal
 *            baru bagi dokumen sesudahnya. "Tulis manual" (nomorManual): tiap nomor diketik sendiri.
 *  - Tanggal: Kwitansi: Surat Pesanan = Nota Dinas; BA Pemeriksaan & BAST = Nota Pembelian; Kwitansi = BAST.
 *            SPK: mengikuti dokumen sebelumnya. Tanggal tiap dokumen tetap bisa diubah sendiri.
 *  - Harga : sama dengan HPS kecuali diubah di jendela HPS.
 * Bentuk isian tiap tahap sama dengan form per tahap di menu Kwitansi & Kontrak; database memeriksa ulang semuanya
 * (public.terbitkan_belanja).
 */
import type { Dana } from "@/lib/data";
import { akunSesuaiDana } from "@/lib/data";
import { rupiah, tanggal as tglIndo } from "@/lib/format";
import { akunDariMak, salahMak } from "@/lib/mak";
import { ADA_BAWAAN, BATAS_KWITANSI, bulanTanggal, hitungTotal, kurangPenyedia, lebihBatasKwitansi, nomorGanda, polaNomor, salahPenyedia, tahunDari, tanggalSelesai, tengahNomor, type JenisNomor, type NomorDipakai, type NomorDokumen } from "@/lib/pengadaan";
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
  /** true = nomor diketik sendiri; kosong/false = otomatis (Kwitansi) atau melanjutkan nomor Nota Dinas (SPK) */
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

/** tanggal bawaan BA Pemeriksaan SPK: batas selesai pekerjaan (Surat Pesanan + jangka waktu) */
const SELESAI = "@selesai";

export interface DokumenBaris {
  kunci: string;
  tahap: number;
  nama: string;
  singkat: string;
  /** pola nomor: [awal, akhir]; "penyedia" = nomor surat milik penyedia; "opsional" = boleh kosong; tanpa pola = tidak bernomor */
  pola?: ((dana: string, tanggal: string) => [string, string]) | "penyedia" | "opsional";
  /** tanggalnya selalu sama dengan dokumen ini */
  sama?: string;
  /** tanggal bawaan mengikuti dokumen ini */
  ikut?: string;
  /** tidak boleh sebelum / setelah dokumen ini */
  min?: string;
  maks?: string;
}

const polaKw = (jenis: JenisNomor) => (dana: string, t: string): [string, string] => {
  const p = polaNomor(jenis, dana, t);
  return [p.awal, p.akhir];
};
const polaSpk = (awal: string) => (_: string, t: string): [string, string] => [`PL.102/${awal}/`, `/PIP.MKS-${tahunDari(t)}`];

const DOKUMEN_KWITANSI: DokumenBaris[] = [
  { kunci: "nd", tahap: 1, nama: "Nota Dinas", singkat: "ND", pola: polaKw("nd") },
  { kunci: "sp", tahap: 2, nama: "Surat Pesanan", singkat: "SP", pola: polaKw("sp"), ikut: "nd", min: "nd" },
  { kunci: "nota", tahap: 3, nama: "Nota Pembelian", singkat: "Nota", pola: polaKw("nota"), ikut: "sp", min: "sp" },
  { kunci: "bap", tahap: 4, nama: "BA Pemeriksaan", singkat: "BAPP", pola: polaKw("bap"), ikut: "nota", min: "nota" },
  { kunci: "bast", tahap: 4, nama: "BAST", singkat: "BAST", pola: polaKw("bast"), ikut: "nota", min: "nota" },
  { kunci: "kw", tahap: 4, nama: "Kwitansi", singkat: "KW", pola: polaKw("kw"), ikut: "bast", min: "nota" },
];

const DOKUMEN_SPK: DokumenBaris[] = [
  { kunci: "nd", tahap: 1, nama: "Nota Dinas", singkat: "ND", pola: polaSpk("PPK/SPK") },
  { kunci: "dok", tahap: 2, nama: "Dokumen Pengadaan", singkat: "Dok", pola: polaSpk("PP"), ikut: "nd", min: "nd" },
  { kunci: "undangan", tahap: 2, nama: "Undangan", singkat: "Und", pola: polaSpk("PP"), ikut: "dok", min: "dok" },
  { kunci: "masuk", tahap: 2, nama: "Batas pemasukan penawaran", singkat: "Batas", ikut: "undangan", min: "undangan" },
  { kunci: "penawaran", tahap: 3, nama: "Surat Penawaran penyedia", singkat: "Penawaran", pola: "penyedia", ikut: "undangan", min: "undangan", maks: "masuk" },
  { kunci: "bapp", tahap: 4, nama: "BA Pembukaan Penawaran", singkat: "BAPP", pola: polaSpk("PP/BAPP"), ikut: "masuk", min: "masuk" },
  { kunci: "baep", tahap: 4, nama: "BA Evaluasi Penawaran", singkat: "BAEP", pola: polaSpk("PP/BAEP"), sama: "bapp" },
  { kunci: "baktn", tahap: 4, nama: "BA Klarifikasi & Negosiasi", singkat: "BAKTN", pola: polaSpk("PP/BAKTN"), sama: "bapp" },
  { kunci: "bahpl", tahap: 4, nama: "BAHPL", singkat: "BAHPL", pola: polaSpk("PP/BAHPL"), sama: "bapp" },
  { kunci: "spk", tahap: 5, nama: "SPK", singkat: "SPK", pola: polaSpk("PPK/SPK"), ikut: "bapp", min: "bapp" },
  { kunci: "sp", tahap: 5, nama: "Surat Pesanan (mulai kerja)", singkat: "SP", pola: polaSpk("PPK/SPK"), ikut: "spk", min: "spk" },
  { kunci: "bap", tahap: 6, nama: "BA Pemeriksaan Barang", singkat: "BAP", pola: polaSpk("BAPP"), ikut: SELESAI, min: "sp" },
  { kunci: "bast", tahap: 6, nama: "BAST Barang/Pekerjaan", singkat: "BAST", pola: polaSpk("BAST"), ikut: "bap", min: "bap" },
  { kunci: "bsthp", tahap: 6, nama: "BA Serah Terima ke KPA", singkat: "BSTHP", pola: polaSpk("PPK/BAST"), ikut: "bast", min: "bast" },
  { kunci: "mohon", tahap: 7, nama: "Permohonan Pembayaran penyedia", singkat: "Permohonan", pola: "penyedia", ikut: "bast", min: "bast" },
  { kunci: "bayar", tahap: 7, nama: "BA Pembayaran", singkat: "BA Bayar", pola: polaSpk("PPK/BAP"), ikut: "mohon", min: "mohon" },
  { kunci: "kw", tahap: 7, nama: "SPTJB/Kuitansi (nomor boleh kosong)", singkat: "Kuitansi", pola: "opsional", ikut: "mohon", min: "mohon" },
];
export const dokumenBaris = (alur: Paket["alur"], sampai = 7) => (alur === "Kontrak" ? DOKUMEN_SPK : DOKUMEN_KWITANSI).filter((d) => d.tahap <= sampai);

/** Surat penyedia yang tidak bernomor (database mewajibkan isian nomornya) */
export const TANPA_NOMOR = "Tanpa nomor";

/** "100142" + 1 → "100143" · "SIM009" + 1 → "SIM010"; nol di depan dipertahankan. Tanpa angka: tidak bisa dilanjutkan. */
export function nomorUrut(awal: string, langkah: number): string {
  const m = /^(.*?)(\d+)(\D*)$/.exec(awal.trim());
  if (!m) return langkah === 0 ? awal.trim() : "";
  return m[1] + String(BigInt(m[2]) + BigInt(langkah)).padStart(m[2].length, "0") + m[3];
}

/** Bagian yang diketik (nomor agenda) dari nomor lengkap; "" bila polanya tidak dikenali */
function tengah(d: DokumenBaris, v: string): string {
  if (!v.includes("/")) return v.trim();
  if (typeof d.pola !== "function") return "";
  const m = /^(.*\/)([^/]+)(\/PIP[.-]MKS[.-]\d{4})$/.exec(v.trim());
  return m && m[1] === d.pola("", "")[0] ? m[2] : "";
}

/** Tanggal satu dokumen (ISO) */
export function tanggalDokumen(x: IsianBaris, kunci: string): string {
  if (kunci === "nd") return x.tanggal;
  if (kunci === SELESAI) {
    const mulai = tanggalDokumen(x, "sp");
    if (!mulai) return "";
    const selesai = tanggalSelesai(mulai, Number(x.jangka)) || mulai;
    const akhirTahun = `${mulai.slice(0, 4)}-12-31`; // semua dokumen paket harus di tahun anggaran yang sama
    return selesai > akhirTahun ? akhirTahun : selesai;
  }
  const d = dokumenBaris(x.alur).find((y) => y.kunci === kunci);
  if (d?.sama) return tanggalDokumen(x, d.sama);
  return x.tanggalLain[kunci] || (d?.ikut ? tanggalDokumen(x, d.ikut) : x.tanggal);
}

export interface NomorBaris {
  /** isi kotak isian: nomor agenda, atau nomor lengkap bila ditulis lengkap */
  ketik: string;
  /** nomor yang tercetak & tersimpan */
  lengkap: string;
  /** diubah pengguna (bukan hasil melanjutkan nomor sebelumnya) */
  diubah: boolean;
}

/** Nomor tengah otomatis untuk satu tanggal dokumen Kwitansi (nomorOtomatis dengan daftar paket yang ada) */
export type Otomatis = (tanggal: string) => string;

const lengkapi = (ketik: string, [awal, akhir]: [string, string]) => (!ketik ? "" : ketik.includes("/") ? ketik : awal + ketik + akhir);

/** Kwitansi: nomor otomatis per tanggal, atau yang diketik; yang belum diketik memakai nomor urut Nota Dinas */
function nomorKwitansi(x: IsianBaris, otomatis: Otomatis): Record<string, NomorBaris> {
  const nd = x.nomor.trim();
  const manual = !!x.nomorManual || !!nd;
  const dasar = nd.includes("/") ? (tengahNomor("nd", nd) ?? "") : nd;
  const depan = bulanTanggal(x.tanggal);
  const urut = /^\d{6}$/.test(dasar) && dasar.startsWith(depan) ? dasar.slice(4) : "";
  const hasil: Record<string, NomorBaris> = {};
  for (const d of DOKUMEN_KWITANSI) {
    if (typeof d.pola !== "function") continue;
    const t = tanggalDokumen(x, d.kunci);
    const isi = d.kunci === "nd" ? nd : (x.nomorLain[d.kunci] ?? "").trim();
    const ketik = !manual ? otomatis(t) : isi || (d.kunci === "nd" ? "" : urut ? bulanTanggal(t) + urut : dasar);
    hasil[d.kunci] = { ketik, lengkap: lengkapi(ketik, d.pola(x.dana, t)), diubah: manual && !!isi && d.kunci !== "nd" };
  }
  return hasil;
}

const isiNomor = (nomor: Record<string, NomorBaris>): NomorDokumen => Object.fromEntries(Object.entries(nomor).map(([kunci, n]) => [kunci, n.lengkap]));

/** Nomor yang sudah ditulis manual di baris Menunggu HPS; dokumennya belum terbit, tetapi nomornya sudah terpakai */
export const nomorMenunggu = (baris: BarisBelanja[]): NomorDipakai[] =>
  baris
    .filter((b) => b.alur === "Kwitansi" && (b.isian.nomorManual || b.isian.nomor.trim()))
    .map((b) => ({
      id: b.id,
      sebutan: `baris Menunggu HPS "${b.pekerjaan}"`,
      dana: b.dana,
      tahun: b.tahun,
      nomor: Object.values(isiNomor(nomorBaris(b.isian, () => ""))).filter(Boolean),
    }));

/** Nomor semua dokumen satu baris */
export function nomorBaris(x: IsianBaris, otomatis: Otomatis): Record<string, NomorBaris> {
  if (x.alur !== "Kontrak") return nomorKwitansi(x, otomatis);
  const hasil: Record<string, NomorBaris> = {};
  let dasar = "";
  let langkah = 0;
  for (const d of dokumenBaris(x.alur)) {
    if (!d.pola) continue;
    const isi = (d.kunci === "nd" ? x.nomor : (x.nomorLain[d.kunci] ?? "")).trim();
    if (d.pola === "penyedia" || d.pola === "opsional") {
      hasil[d.kunci] = { ketik: isi, lengkap: isi || (d.pola === "penyedia" ? TANPA_NOMOR : ""), diubah: !!isi };
      continue;
    }
    if (isi) {
      dasar = tengah(d, isi);
      langkah = 0;
    } else if (dasar) langkah++;
    const ketik = isi || (dasar && !x.nomorManual ? nomorUrut(dasar, langkah) : "");
    hasil[d.kunci] = { ketik, lengkap: lengkapi(ketik, d.pola(x.dana, tanggalDokumen(x, d.kunci))), diubah: !!isi && d.kunci !== "nd" };
  }
  return hasil;
}

/** Tahap terakhir yang diterbitkan; SPK berhenti sebelum dokumen pembayaran bila data KPA & DIPA belum diisi */
export const sampaiTahap = (alur: Paket["alur"], dipaAda: boolean) => (alur === "Kontrak" ? (dipaAda ? 7 : 6) : 4);

export interface Salah {
  pesan: string;
  /** kunci isian yang ditandai merah; "rincian" = ada di bagian Ubah tanggal; "no-/tgl-<kunci>" = kotak nomor / tanggal dokumen */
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
    [!x.nomor.trim() && (spk || !!x.nomorManual), spk ? "nomor surat" : "nomor Nota Dinas", "nomor"],
    [spk && x.syarat.trim().length < 3, "bidang/sub bidang penyedia", "syarat"],
    [!x.ppkId, "PPK penanda tangan", "rincian"],
    [!x.ppId, "Pejabat Pengadaan", "rincian"],
    [spk && x.jenis.trim().length < 3, "jenis pengadaan", "rincian"],
    [spk && x.masukJam.trim().length < 3, "jam pemasukan penawaran", "rincian"],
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
  if (x.nomorManual) {
    // semua yang masih kosong disebut sekaligus
    const kosong = semua.filter((d) => typeof d.pola === "function" && !nomor[d.kunci].ketik);
    if (kosong.length) return { pesan: `Isi nomor ${kosong.map((d) => d.nama).join(", ")}`, di: kosong.map((d) => `no-${d.kunci}`) };
  }
  for (const d of semua) {
    const di = d.kunci === "nd" ? "nomor" : x.nomorManual && typeof d.pola === "function" ? `no-${d.kunci}` : "rincian";
    const n = nomor[d.kunci];
    if (n && d.pola !== "opsional" && n.lengkap.length < 3) return satu(`Isi nomor ${d.nama}`, di);
    if (n && n.lengkap.length > (d.pola === "opsional" ? 60 : 100)) return satu(`Nomor ${d.nama} terlalu panjang`, di);
    if (d.sama) continue;
    const t = tanggalDokumen(x, d.kunci);
    const diTgl = d.kunci === "nd" ? "tanggal" : spk ? "rincian" : `tgl-${d.kunci}`;
    const acuan = (k: string) => semua.find((y) => y.kunci === k)?.nama ?? "";
    if (!t) return satu(`Isi tanggal ${d.nama}`, diTgl);
    if (t.slice(0, 4) !== tahun) return satu(`Tanggal ${d.nama} harus pada tahun anggaran ${tahun}`, diTgl);
    if (d.min && t < tanggalDokumen(x, d.min)) return satu(`Tanggal ${d.nama} tidak boleh sebelum ${acuan(d.min)} (${tglIndo(tanggalDokumen(x, d.min))})`, diTgl);
    if (d.maks && t > tanggalDokumen(x, d.maks)) return satu(`Tanggal ${d.nama} melewati ${acuan(d.maks)} (${tglIndo(tanggalDokumen(x, d.maks))})`, diTgl);
  }
  const ganda = !spk && x.nomorManual ? nomorGanda(isiNomor(nomor), dipakai, Number(tahun)) : null;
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
      ada: ADA_BAWAAN,
      memenuhi: x.memenuhi,
      harga: h.nego,
    },
    { nomor: no("spk"), tanggal: tgl("spk"), spNomor: no("sp"), spTanggal: tgl("sp") },
    { bapNomor: no("bap"), bapTanggal: tgl("bap"), centang: true, bastNomor: no("bast"), bastTanggal: tgl("bast"), bsthpNomor: no("bsthp"), bsthpTanggal: tgl("bsthp") },
    { mohonNomor: no("mohon"), mohonTanggal: tgl("mohon"), kwNomor: no("kw"), kwTanggal: tgl("kw"), bapNomor: no("bayar"), bapTanggal: tgl("bayar") },
  ].slice(0, sampai);
}
