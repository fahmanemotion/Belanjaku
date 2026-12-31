/**
 * Aturan & format modul Pengadaan (alur dokumen Kwitansi).
 * Perhitungan jumlah dan PPN di sini SAMA dengan fungsi database
 * (app.jumlah_item, app.total_ppn di supabase/migrations/20261020090000_pengadaan_kwitansi.sql).
 */
import { statusBelanja, type Dana } from "./data";
import { npwpLengkap, rapikanNpwp, rupiah, terbilang } from "./format";
import type { AlurPaket, BagianValidasi, DataPejabat, DataPenyedia, ItemPaket, JnsPkr, Kegiatan, Paket, Pengguna, Rekap, RefPenyedia, StatusBelanja, TahapKontrak, TahapPaket } from "./types";

/* ---------- Tahap ---------- */
export const TAHAP: { tahap: TahapPaket; nama: string; singkat: string; pelaku: "PPK" | "Pejabat Pengadaan"; dokumen: string }[] = [
  { tahap: 1, nama: "Nota Dinas & HPS", singkat: "Nota Dinas", pelaku: "PPK", dokumen: "Nota Dinas Perintah Pengadaan Barang/Jasa dan HPS" },
  { tahap: 2, nama: "Surat Pesanan", singkat: "Surat Pesanan", pelaku: "Pejabat Pengadaan", dokumen: "Surat Pesanan kepada penyedia" },
  { tahap: 3, nama: "Nota Pembelian", singkat: "Nota Pembelian", pelaku: "Pejabat Pengadaan", dokumen: "Nota / Bukti Pembelian dari penyedia" },
  { tahap: 4, nama: "Kwitansi, BAP & BAST", singkat: "Kwitansi", pelaku: "PPK", dokumen: "Kwitansi, BAP, BAST beserta lampirannya" },
];

/* ---------- Dokumen cetak (urutan sesuai sheet Excel) ---------- */
export type KodeDokumen = "nd" | "hps" | "sp" | "nota" | "kw" | "lampKw" | "bap" | "lampBap" | "bast" | "lampBast" | "tt" | "cekKw";

export const DOKUMEN: { kode: KodeDokumen; nama: string; tahap: TahapPaket }[] = [
  { kode: "nd", nama: "Nota Dinas", tahap: 1 },
  { kode: "hps", nama: "HPS", tahap: 1 },
  { kode: "sp", nama: "Surat Pesanan", tahap: 2 },
  { kode: "nota", nama: "Nota Pembelian", tahap: 3 },
  { kode: "kw", nama: "Kwitansi", tahap: 4 },
  { kode: "lampKw", nama: "Lampiran Kwitansi", tahap: 4 },
  { kode: "bap", nama: "BAP", tahap: 4 },
  { kode: "lampBap", nama: "Lampiran BAP", tahap: 4 },
  { kode: "bast", nama: "BAST", tahap: 4 },
  { kode: "lampBast", nama: "Lampiran BAST", tahap: 4 },
  { kode: "tt", nama: "Tanda Terima", tahap: 4 },
  { kode: "cekKw", nama: "Daftar Kelengkapan", tahap: 4 },
];

/** Dokumen yang terbit pada satu tahap */
export const dokumenTahap = (t: TahapPaket) => DOKUMEN.filter((d) => d.tahap === t).map((d) => d.kode);

/* ---------- Jumlah & PPN ---------- */
export const PERSEN_PPN = 11;

/** PPN 11% dibulatkan ke rupiah terdekat — sama dengan (jumlah × 11 + 50) / 100 di database */
export const hitungPpn = (jumlah: number) => Math.floor((jumlah * PERSEN_PPN + 50) / 100);

export interface Total {
  jumlah: number;
  ppn: number;
  total: number;
}

/* Volume & harga satuan boleh pecahan; nilai tiap baris dibulatkan ke rupiah sehingga JUMLAH, PPN, dan TOTAL selalu bulat. */
export const DESIMAL_VOLUME = 4;
export const DESIMAL_HARGA = 2;
/** Bulatkan ke `digit` angka di belakang koma (setengah ke atas, bebas dari galat 1,005 → 1) */
export const bulatkan = (n: number, digit: number) => {
  const h = Number(`${Math.round(Number(`${Math.abs(n).toFixed(10)}e${digit}`))}e-${digit}`);
  return n < 0 ? -h : h;
};
/** Volume × harga satuan, dibulatkan ke rupiah terdekat — sama dengan round(jumlah × harga) di database */
export function nilaiBaris(jumlah: number, harga: number): number {
  if (Number.isInteger(jumlah) && Number.isInteger(harga)) return jumlah * harga;
  const v = BigInt(Math.round(jumlah * 10 ** DESIMAL_VOLUME));
  const h = BigInt(Math.round(harga * 10 ** DESIMAL_HARGA));
  return Number((v * h * 2n + 1_000_000n) / 2_000_000n);
}

/** Jumlah (Σ volume × harga satuan, tiap baris bulat), PPN, dan total untuk harga HPS, penawaran (Kontrak), atau pembelian/negosiasi */
export function hitungTotal(item: Pick<ItemPaket, "jumlah" | "hargaHps" | "harga" | "hargaTawar">[], kolom: "hargaHps" | "harga" | "hargaTawar", ppn: boolean): Total {
  const jumlah = item.reduce((s, x) => s + nilaiBaris(Number(x.jumlah) || 0, Number(x[kolom]) || 0), 0);
  const p = ppn ? hitungPpn(jumlah) : 0;
  return { jumlah, ppn: p, total: jumlah + p };
}

export const totalHps = (p: Paket) => hitungTotal(p.item, "hargaHps", p.ppn);
export const totalBeli = (p: Paket) => hitungTotal(p.item, "harga", p.nota?.ppn ?? p.ppn);
/** Nilai paket yang paling mutakhir: total pembelian bila nota sudah dicatat, selain itu total HPS */
export const nilaiPaket = (p: Paket) => (p.alur === "Kontrak" ? nilaiKontrak(p) : p.tahap >= 3 ? totalBeli(p).total : totalHps(p).total);

/* ---------- Alur Kontrak (SPK) — sama dengan public.simpan_tahap_kontrak di database ---------- */
export const TAHAP_KONTRAK: { tahap: TahapKontrak; nama: string; singkat: string; pelaku: "PPK" | "Pejabat Pengadaan"; menunggu: string }[] = [
  { tahap: 1, nama: "Nota Dinas & HPS", singkat: "Nota Dinas", pelaku: "PPK", menunggu: "Menunggu undangan" },
  { tahap: 2, nama: "Dokumen Pengadaan & Undangan", singkat: "Undangan", pelaku: "Pejabat Pengadaan", menunggu: "Menunggu penawaran penyedia" },
  { tahap: 3, nama: "Penawaran Penyedia", singkat: "Penawaran", pelaku: "Pejabat Pengadaan", menunggu: "Menunggu evaluasi & negosiasi" },
  { tahap: 4, nama: "Evaluasi, Negosiasi & BAHPL", singkat: "BAHPL", pelaku: "Pejabat Pengadaan", menunggu: "Menunggu SPK" },
  { tahap: 5, nama: "SPK & Surat Pesanan", singkat: "SPK", pelaku: "PPK", menunggu: "Pekerjaan berjalan · menunggu serah terima" },
  { tahap: 6, nama: "Pemeriksaan & Serah Terima", singkat: "Serah terima", pelaku: "PPK", menunggu: "Menunggu dokumen pembayaran" },
  { tahap: 7, nama: "Dokumen Pembayaran", singkat: "Pembayaran", pelaku: "PPK", menunggu: "Menunggu validasi" },
];

/** Nama tahap paket sesuai alurnya */
export const namaTahap = (p: Pick<Paket, "alur" | "tahap">) =>
  (p.alur === "Kontrak" ? TAHAP_KONTRAK[p.tahap - 1]?.nama : TAHAP[p.tahap - 1]?.nama) ?? `Tahap ${p.tahap}`;

/* ---------- Validasi tahap akhir (sama dengan public.validasi_paket di database) ----------
   Kwitansi (tahap 4) dan dokumen pembayaran Kontrak (tahap 7) baru menjadi dokumen belanja di menu Validasi setelah
   Pejabat Pengadaan dan PPK paket itu memvalidasinya (urutannya bebas), siapa pun yang mengerjakan dokumennya. */
export const NAMA_BAGIAN: Record<BagianValidasi, string> = { pp: "Pejabat Pengadaan", ppk: "PPK" };
const BAGIAN: BagianValidasi[] = ["pp", "ppk"];
/** Dokumennya lengkap tetapi belum masuk menu Validasi: menunggu validasi atau dikembalikan */
export const belumTervalidasi = (p: Paket) => p.tahap === (p.alur === "Kontrak" ? 7 : 4) && !p.pengajuanId;
/** Posisi paket di alur: dokumen dikerjakan → divalidasi → menjadi dokumen belanja (status belanjanya) */
export type Posisi = "Dikerjakan" | "Validasi" | StatusBelanja;
export const NAMA_POSISI: Record<Posisi, string> = {
  Dikerjakan: "Dokumen dikerjakan",
  Validasi: "Menunggu validasi PPK & PP",
  Diperbaiki: "Dibuka untuk diperbaiki",
  "Menunggu dokumen": "Menunggu validasi dokumen",
  "Menunggu pajak": "Menunggu pajak",
  "Belum dicairkan": "Menunggu pencairan",
  Dicairkan: "Dicairkan",
  Disahkan: "Disahkan",
};
/** `k` = dokumen belanja paket itu, bila sudah terbit */
export function posisiPaket(p: Paket, k?: Kegiatan): Posisi {
  if (belumTervalidasi(p)) return "Validasi";
  if (!p.pengajuanId) return "Dikerjakan";
  return k ? statusBelanja(k) : "Menunggu dokumen";
}
/** Dikembalikan validator dan belum disimpan ulang */
export const dikembalikan = (p: Paket) => belumTervalidasi(p) && Boolean(p.validasi?.kembali);
/** Validasi yang masih ditunggu; kosong bila paket belum lengkap, dikembalikan, atau sudah masuk menu Validasi */
export const sisaValidasi = (p: Paket): BagianValidasi[] => (belumTervalidasi(p) && !p.validasi?.kembali ? BAGIAN.filter((b) => !p.validasi?.[b]) : []);
/** Bagian yang bisa divalidasi pengguna ini: pejabat paket itu sendiri, atau Administrator (semua yang tersisa) */
export const validasiSaya = (p: Paket, u: Pick<Pengguna, "id" | "peran">): BagianValidasi[] =>
  sisaValidasi(p).filter((b) => u.peran === "Administrator" || (b === "ppk" ? p.ppkId : p.ppId) === u.id);
/** "Pejabat Pengadaan & PPK" */
export const sebutBagian = (xs: BagianValidasi[]) => xs.map((b) => NAMA_BAGIAN[b]).join(" & ");

/** Kelengkapan dokumen penawaran yang dicentang di BA Pembukaan Penawaran (urutan = isian ada[] di database) */
export const KELENGKAPAN_PENAWARAN = [
  "Surat Penawaran",
  "Surat Kuasa (apabila dikuasakan)",
  "Dokumen Penawaran Teknis",
  "Dokumen Penawaran Harga",
  "Pakta Integritas",
  "Formulir Isian Kualifikasi",
];
/** Bawaan centang kelengkapan: surat kuasa tidak ada (penawaran ditandatangani direktur sendiri) */
export const ADA_BAWAAN = [true, false, true, true, true, true];

export const totalTawar = (p: Paket) => hitungTotal(p.item, "hargaTawar", p.ppn);
export const totalNego = (p: Paket) => hitungTotal(p.item, "harga", p.ppn);
/** Nilai kontrak terkini: hasil negosiasi (≥ tahap 4), penawaran (tahap 3), atau HPS */
export function nilaiKontrak(p: Paket): number {
  return p.tahap >= 4 ? totalNego(p).total : p.tahap >= 3 ? totalTawar(p).total : totalHps(p).total;
}

/** Batas nilai bentuk kontrak kuitansi (Perpres 16/2018 jo. 12/2021 Pasal 28): di atasnya memakai SPK */
export const BATAS_KWITANSI = 50_000_000;
/** Pesan penolakan bila total HPS (termasuk PPN) melewati batas itu; aturan yang sama ada di database (simpan_nota_dinas) */
export const lebihBatasKwitansi = (total: number): string | null =>
  total > BATAS_KWITANSI ? `Total HPS ${rupiah(total)} di atas Rp50 juta. Kwitansi paling banyak Rp50 juta; buat paket ini sebagai SPK.` : null;
/** Batas total HPS (termasuk PPN) untuk SPK per sumber dana, keputusan PIP Makassar (v133) */
export const BATAS_SPK: Record<Dana, number> = { RM: 200_000_000, BLU: 500_000_000 };
const adalahDana = (d: string): d is Dana => d in BATAS_SPK;
/** "Rp500 juta" */
export const sebutBatasSpk = (dana: Dana) => `Rp${BATAS_SPK[dana] / 1_000_000} juta`;
/** Pesan penolakan bila total HPS melewati batas SPK; aturan yang sama ada di database (simpan_nota_dinas_kontrak) */
export const lebihBatasSpk = (dana: string, total: number): string | null =>
  adalahDana(dana) && total > BATAS_SPK[dana]
    ? `Total HPS ${rupiah(total)} di atas ${sebutBatasSpk(dana)}. SPK ${dana} paling banyak ${sebutBatasSpk(dana)}, jadi tidak bisa disimpan sebagai SPK.`
    : null;

/** 2026-10-13 + 7 → 2026-10-20 */
export function tambahHari(iso: string, n: number): string {
  const b = bagian(iso);
  if (!b) return "";
  const d = new Date(Date.UTC(b.y, b.m - 1, b.d + n));
  return d.toISOString().slice(0, 10);
}
/** Selisih hari kalender b − a */
export function selisihHari(a: string, b: string): number {
  const x = bagian(a);
  const y = bagian(b);
  if (!x || !y) return 0;
  return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86_400_000);
}
/** Jenis pekerjaan SPK beserta naskah syarat umumnya (SSUK) */
export const JNS_PKR: Record<JnsPkr, string> = { BRG: "SSUK Barang", KONST: "SSUK Konstruksi" };
export const OPSI_JNS_PKR = (Object.keys(JNS_PKR) as JnsPkr[]).map((j) => ({ value: j, label: j, keterangan: JNS_PKR[j] }));
export const jnsPkrPaket = (p: Paket): JnsPkr => p.kontrak?.nd?.jnsPkr ?? "BRG";

/** Hari pertama = tanggal surat pesanan: 13 Okt + 8 hari kalender → selesai 20 Okt */
export const tanggalSelesai = (mulai: string, jangkaHari: number) => (mulai && jangkaHari > 0 ? tambahHari(mulai, jangkaHari - 1) : "");

/** Denda 1‰ per hari dari nilai SPK tanpa PPN */
export const dendaHari = (nilaiTanpaPpn: number, hari: number) => Math.floor((nilaiTanpaPpn * hari) / 1000);
/** Keterlambatan & dendanya: serah terima (BAST) setelah hari terakhir kontrak */
export function dendaTerlambat(p: Paket, serahTerima: string): { hari: number; denda: number } {
  const selesai = p.kontrak?.spk?.selesai;
  if (!selesai || !serahTerima) return { hari: 0, denda: 0 };
  const hari = Math.max(0, selisihHari(selesai, serahTerima));
  return { hari, denda: dendaHari(totalNego(p).jumlah, hari) };
}

/** "Kamis" dari tanggal ISO */
export function namaHari(iso?: string): string {
  const b = iso ? bagian(iso) : null;
  return b ? HARI[new Date(Date.UTC(b.y, b.m - 1, b.d)).getUTCDay()] : "…………";
}

/** 8 → "8 (Delapan)" */
export const angkaKata = (n: number) => `${n} (${kataBilangan(n)})`;

/* ---------- Teks dokumen ---------- */
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

const bagian = (iso: string) => {
  const [y, m, d] = (iso ?? "").slice(0, 10).split("-").map(Number);
  return y && m && d ? { y, m, d } : null;
};

/** 43168500 → 43.168.500 */
export const angka = (n: number) => (n < 0 ? "-" : "") + Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Volume: 143.255 → "143,255" · 3 → "3" (sampai 4 angka di belakang koma, tanpa nol di ujung) */
export const angkaVolume = (n: number) => {
  const [b, p] = String(bulatkan(n, DESIMAL_VOLUME)).split(".");
  return angka(Number(b)) + (p ? `,${p}` : "");
};
/** Harga satuan: 208450 → "208.450" · 208449.7 → "208.449,70" */
export const angkaHarga = (n: number) => {
  const [b, p] = String(bulatkan(n, DESIMAL_HARGA)).split(".");
  return angka(Number(b)) + (p ? `,${p.padEnd(2, "0")}` : "");
};
/** "Rp208.449,70" — untuk harga satuan (nilai & total selalu bulat, pakai rupiah()) */
export const rupiahHarga = (n: number) => `Rp${angkaHarga(n)}`;

/* ---------- Baris judul kelompok & nomor urut ---------- */
/** "B. PEKERJAAN SIPIL" → nomor "B" di kolom No. dan teks "PEKERJAAN SIPIL"; tanpa nomor → kolom No. kosong */
export function pisahJudul(uraian: string): { no: string; teks: string } {
  const m = /^([A-Za-z]|[IVXL]{1,6}|\d{1,3}(?:\.\d{1,3})*)\s*[.)]\s+(\S[\s\S]*)$/.exec(uraian.trim());
  return m ? { no: m[1], teks: m[2] } : { no: "", teks: uraian.trim() };
}
/** Isi kolom No.: barang/jasa berurut 1, 2, 3 … dan mulai lagi dari 1 sesudah baris judul; judul memakai nomornya sendiri */
export function nomorItem(item: Pick<ItemPaket, "judul" | "uraian">[]): string[] {
  let n = 0;
  return item.map((x) => {
    if (!x.judul) return String(++n);
    n = 0;
    return pisahJudul(x.uraian).no;
  });
}
/** Banyaknya barang/jasa (baris judul tidak dihitung) */
export const banyakBarang = (item: Pick<ItemPaket, "judul">[]) => item.filter((x) => !x.judul).length;

/** Huruf besar di awal setiap kata: "empat puluh" → "Empat Puluh" */
export const kapitalKata = (s: string) => s.replace(/(^|\s)(\S)/g, (_, a: string, b: string) => a + b.toUpperCase());

/** 47917035 → "Empat Puluh Tujuh Juta Sembilan Ratus Tujuh Belas Ribu Tiga Puluh Lima Rupiah." */
export const terbilangRupiah = (n: number) => `${kapitalKata(terbilang(n).replace(/ rupiah$/, ""))} Rupiah.`;

/** 2026 → "Dua Ribu Dua Puluh Enam" */
export const kataBilangan = (n: number) => kapitalKata(terbilang(n).replace(/ rupiah$/, ""));

/** 2026-10-01 → 01 Oktober 2026 (format tanggal di dokumen Excel) */
export function tanggalSurat(iso?: string): string {
  const b = iso ? bagian(iso) : null;
  return b ? `${String(b.d).padStart(2, "0")} ${BULAN[b.m - 1]} ${b.y}` : "…………………";
}

/** 2025-12-01 → 1 Desember 2025 (tanggal SK di BAP) */
export function tanggalSk(iso?: string): string {
  const b = iso ? bagian(iso) : null;
  return b ? `${b.d} ${BULAN[b.m - 1]} ${b.y}` : "…………………";
}

/** 2026-10-08 → { hari: "Kamis", tanggal: "Delapan Bulan Oktober Tahun Dua Ribu Dua Puluh Enam" } (BAP & BAST) */
export function hariTanggalKata(iso?: string): { hari: string; tanggal: string } {
  const b = iso ? bagian(iso) : null;
  if (!b) return { hari: "…………", tanggal: "…………………………" };
  const hari = HARI[new Date(Date.UTC(b.y, b.m - 1, b.d)).getUTCDay()];
  return { hari, tanggal: `${kataBilangan(b.d)} Bulan ${BULAN[b.m - 1]} Tahun ${kataBilangan(b.y)}` };
}

export const tahunDari = (iso?: string, cadangan = new Date().getFullYear()) => (iso ? bagian(iso)?.y ?? cadangan : cadangan);

/** Baris spesifikasi dicetak dengan tanda "- " seperti di Excel */
export const barisSpesifikasi = (s: string) => (/^[-–•*]/.test(s.trim()) ? s.trim() : `- ${s.trim()}`);

/* ---------- Nomor dokumen Kwitansi & SPK ---------- */
export type JenisNomor = "nd" | "sp" | "nota" | "bap" | "bast" | "kw" | "dok" | "undangan" | "bapp" | "baep" | "baktn" | "bahpl" | "spk" | "bsthp" | "bayar";
/** Nama dokumen dan bagian awal nomornya (di antara "PL.102/" dan "-BLU"), sesuai aturan nomor PIP Makassar */
export const DOKUMEN_BERNOMOR: Record<AlurPaket, Partial<Record<JenisNomor, { nama: string; kode: string }>>> = {
  Kwitansi: {
    nd: { nama: "Nota Dinas", kode: "HPS/PPK" },
    sp: { nama: "Surat Pesanan", kode: "SP/PPK" },
    nota: { nama: "Nota Pembelian", kode: "NT/PPK" },
    bap: { nama: "BA Pemeriksaan", kode: "BAPP/PPK" },
    bast: { nama: "BAST", kode: "BAST/PPK" },
    kw: { nama: "Kwitansi", kode: "KW/PPK" },
  },
  Kontrak: {
    nd: { nama: "Nota Dinas", kode: "HPS/PPK" },
    dok: { nama: "Dokumen Pengadaan", kode: "PP" },
    undangan: { nama: "Undangan", kode: "PNW/PP" },
    bapp: { nama: "BA Pembukaan", kode: "PBK/PP" },
    baep: { nama: "BA Evaluasi", kode: "BA.EV/PP" },
    baktn: { nama: "BA Klarifikasi & Negosiasi", kode: "BA.KTN/PP" },
    bahpl: { nama: "BAHPL", kode: "BAHPL/PP" },
    spk: { nama: "SPK", kode: "SPK/PPK" },
    sp: { nama: "Surat Pesanan", kode: "SP/PPK" },
    bap: { nama: "BA Pemeriksaan", kode: "BAPP/PPK" },
    bast: { nama: "BAST", kode: "BAST/PPK" },
    bsthp: { nama: "BAPHP", kode: "BAPHP/PPK" },
    bayar: { nama: "BA Pembayaran", kode: "BAP/PPK" },
    kw: { nama: "Kuitansi", kode: "KW/PPK" },
  },
};
const JALUR: Record<AlurPaket, string> = { Kwitansi: "KW", Kontrak: "KO" };

/** 2026-12-29 → "1229": empat angka pertama nomor tengah (bulan lalu tanggal dokumen) */
export function bulanTanggal(iso: string): string {
  const b = bagian(iso);
  return b ? String(b.m).padStart(2, "0") + String(b.d).padStart(2, "0") : "";
}

/**
 * Nomor dokumen: PL.102/HPS/PPK-BLU/KW/[122902]/PIP.MKS-2026 (Kwitansi) atau PL.102/SPK/PPK-BLU/KO/[122902]/PIP.MKS-2026 (SPK).
 * Bagian tengah 6 angka: bulan, tanggal, dan nomor urut kegiatan pada tanggal itu. Nomor yang terbit dengan pola lama dibiarkan
 * apa adanya.
 */
export function polaNomor(jenis: JenisNomor, dana: string, tanggalIso: string, alur: AlurPaket = "Kwitansi"): { awal: string; akhir: string } {
  return { awal: `PL.102/${DOKUMEN_BERNOMOR[alur][jenis]?.kode ?? "PPK"}-${dana || "RM"}/${JALUR[alur]}/`, akhir: `/PIP.MKS-${tahunDari(tanggalIso)}` };
}

const polaRegex = (awal: string, tengah: string, akhir = "\\d{4}") => new RegExp(`^PL\\.102/${awal}/${tengah}/PIP\\.MKS-${akhir}$`);

/** Bagian tengah nomor bila nomornya mengikuti pola; null bila tidak */
export function tengahNomor(jenis: JenisNomor, nomor: string, alur: AlurPaket = "Kwitansi"): string | null {
  const kode = DOKUMEN_BERNOMOR[alur][jenis]?.kode.replace(/\./g, "\\.");
  return kode ? (polaRegex(`${kode}-(?:RM|BLU)/${JALUR[alur]}`, "([^/]+)").exec(nomor.trim())?.[1] ?? null) : null;
}

export type NomorDokumen = Partial<Record<JenisNomor, string>>;
/** Nomor semua dokumen satu paket yang sudah pernah disimpan */
export const nomorDokumen = (p: Paket): NomorDokumen => {
  if (p.alur !== "Kontrak") return { nd: p.nd.nomor, sp: p.sp?.nomor, nota: p.nota?.nomor, bap: p.bap?.nomor, bast: p.bast?.nomor, kw: p.kwitansi?.nomor };
  const { undangan, evaluasi, spk, terima, bayar } = p.kontrak ?? {};
  return {
    nd: p.nd.nomor,
    dok: undangan?.dokNomor,
    undangan: undangan?.nomor,
    bapp: evaluasi?.bappNomor,
    baep: evaluasi?.baepNomor,
    baktn: evaluasi?.baktnNomor,
    bahpl: evaluasi?.bahplNomor,
    spk: spk?.nomor,
    sp: spk?.spNomor,
    bap: terima?.bapNomor,
    bast: terima?.bastNomor,
    bsthp: terima?.bsthpNomor,
    bayar: bayar?.bapNomor,
    kw: bayar?.kwNomor,
  };
};

/** Surat dari penyedia di satu SPK: nomornya ketikan sesuai suratnya */
export type JenisSurat = "penawaran" | "mohon";
const NAMA_SURAT: Record<JenisSurat, string> = { penawaran: "Surat Penawaran", mohon: "Permohonan Pembayaran" };
const suratPenyedia = (p: Paket): Partial<Record<JenisSurat, string>> => ({ penawaran: p.kontrak?.penawaran?.nomor, mohon: p.kontrak?.bayar?.mohonNomor });

/** Nomor yang sudah dipakai satu kegiatan: paket, dokumen tanpa paket, atau baris Menunggu HPS yang nomornya ditulis manual */
export interface NomorDipakai {
  id: string;
  /** untuk pesan, mis. "paket PKT-2026-0001" */
  sebutan: string;
  dana: string;
  tahun: number;
  nomor: string[];
  /** surat & invoice bernomor dari penyedia: hanya tidak boleh sama dengan nomor lain dari penyedia yang sama */
  penyedia?: { id: string; nomor: string[] };
}
const terisi = (xs: (string | undefined)[]) => xs.filter((n): n is string => !!n);
export const nomorPaket = (paket: Paket[]): NomorDipakai[] =>
  paket.map((p) => ({
    id: p.id,
    sebutan: `paket ${p.id}`,
    dana: p.dana,
    tahun: p.tahun,
    nomor: terisi(Object.values(nomorDokumen(p))),
    penyedia: p.penyediaId ? { id: p.penyediaId, nomor: terisi(Object.values(suratPenyedia(p))) } : undefined,
  }));
/** Honorarium, gaji, remunerasi, perjadin & invoice: dokumen tanpa paket */
export const nomorLangsung = (kegiatan: Kegiatan[]): NomorDipakai[] =>
  kegiatan
    .filter((k) => !k.paketId)
    .map((k) => ({
      id: k.id,
      sebutan: `dokumen ${k.id}`,
      dana: k.dana,
      tahun: tahunDari(k.tanggal),
      ...(k.jenisDokumen === "Invoice" ? { nomor: [], penyedia: { id: k.penyediaId ?? "", nomor: [k.noDokumen] } } : { nomor: [k.noDokumen] }),
    }));

/**
 * Nomor tengah otomatis untuk dokumen bertanggal `iso`: bulan + tanggal + urutan berikutnya pada tanggal itu (RM dan BLU,
 * Kwitansi dan SPK dihitung sendiri-sendiri). Satu kegiatan memakai satu nomor urut per tanggal, jadi dokumen bertanggal sama
 * bernomor sama. `idSendiri`: paket yang sedang dikerjakan; nomor yang sudah dipakainya pada tanggal itu dipertahankan.
 */
export function nomorOtomatis(dipakai: NomorDipakai[], dana: string, iso: string, idSendiri?: string, alur: AlurPaket = "Kwitansi"): string {
  const depan = bulanTanggal(iso);
  if (!depan) return "";
  const pola = polaRegex(`(?:[A-Z.]+/)?PPK?-${dana}/${JALUR[alur]}`, `${depan}(\\d{2})`, String(tahunDari(iso)));
  const terpakai = new Set<number>();
  for (const p of dipakai) {
    if (p.dana !== dana) continue;
    for (const n of p.nomor) {
      const urut = pola.exec(n)?.[1];
      if (!urut) continue;
      if (p.id === idSendiri) return depan + urut;
      terpakai.add(Number(urut));
    }
  }
  let n = Math.max(0, ...terpakai) + 1;
  if (n > 99) for (n = 1; terpakai.has(n); ) n++;
  return depan + String(n).padStart(2, "0");
}

const rapikan = (nomor: string) => nomor.toUpperCase().replace(/\s+/g, "");
/** Bagian yang harus unik antarkegiatan: sumber dana, KW/KO, nomor urut, tahun (tanpa kode dokumen); pola lain = nomornya sendiri */
const kunciNomor = (nomor: string) => rapikan(nomor).replace(/^PL\.102\/(?:[A-Z.]+\/)?PPK?-(RM|BLU)\/(KW|KO)\/([^/]+)\/PIP\.MKS-(\d{4})$/, "$1/$2/$3/$4");

/** Isian tanpa angka (mis. "Tanpa nomor") bukan nomor, jadi boleh berulang */
const bernomor = (nomor?: string) => /\d/.test(nomor ?? "");

/** Nomor satu kegiatan yang dibandingkan: surat dari penyedia tertentu, atau (null) nomor dokumen sendiri */
const nomorDi = (d: NomorDipakai, penyediaId: string | null | undefined): string[] =>
  penyediaId === null ? d.nomor : penyediaId && d.penyedia?.id === penyediaId ? d.penyedia.nomor : [];

export interface NomorGanda {
  /** kolom yang nomornya ganda */
  jenis: JenisNomor | JenisSurat;
  pesan: string;
  /** untuk di dalam kolomnya, mis. "Dipakai PKT-2026-0001" */
  singkat: string;
}

/**
 * Nomor dokumen tidak boleh ganda, otomatis maupun manual; aturan yang sama ada di database (app.cegah_nomor_kwitansi_ganda).
 * `sendiri`: paket yang sedang diubah; nomornya yang tidak berubah tidak diperiksa. Hasilnya semua kolom yang ganda.
 */
export function nomorGanda(
  baru: NomorDokumen & Partial<Record<JenisSurat, string>>,
  dipakai: NomorDipakai[],
  tahun: number,
  sendiri?: Paket,
  alur: AlurPaket = sendiri?.alur ?? "Kwitansi",
  penyediaId = sendiri?.penyediaId,
): NomorGanda[] {
  type Kolom = NomorGanda["jenis"];
  const lama: Partial<Record<Kolom, string>> = sendiri ? { ...nomorDokumen(sendiri), ...suratPenyedia(sendiri) } : {};
  const semua = { ...lama, ...baru };
  const surat = (j: Kolom): j is JenisSurat => j in NAMA_SURAT;
  const nama = (j: Kolom) => (surat(j) ? NAMA_SURAT[j] : (DOKUMEN_BERNOMOR[alur][j]?.nama ?? j));
  const lainnya = dipakai.filter((d) => d.tahun === tahun && d.id !== sendiri?.id);
  const hasil: NomorGanda[] = [];
  for (const jenis of Object.keys(baru) as Kolom[]) {
    const nomor = baru[jenis];
    if (!nomor || nomor === lama[jenis] || (surat(jenis) && !bernomor(nomor))) continue;
    const kembar = (Object.keys(semua) as Kolom[]).find((j) => j !== jenis && surat(j) === surat(jenis) && rapikan(semua[j] ?? "") === rapikan(nomor));
    if (kembar) {
      // urutannya tetap, supaya kedua kolom menghasilkan kalimat yang sama dan ditulis sekali saja
      const urut = Object.keys(semua) as Kolom[];
      const [satu, dua] = [jenis, kembar].sort((x, y) => urut.indexOf(x) - urut.indexOf(y));
      hasil.push({ jenis, pesan: `Nomor ${semua[satu]} dipakai untuk ${nama(satu)} dan ${nama(dua)}. Tulis nomor yang berbeda.`, singkat: `Sama dengan ${nama(kembar)}` });
      continue;
    }
    const kunci = kunciNomor(nomor);
    const lain = lainnya.find((d) => nomorDi(d, surat(jenis) ? penyediaId : null).some((n) => kunciNomor(n) === kunci));
    if (!lain) continue;
    const singkat = `Dipakai ${/^[A-Z]{3}-/.test(lain.id) ? lain.id : "baris Menunggu HPS"}`;
    if (surat(jenis)) {
      hasil.push({ jenis, pesan: `Nomor ${nama(jenis)} ${nomor} dari penyedia ini sudah dipakai ${lain.sebutan}. Tulis nomor yang sesuai suratnya.`, singkat });
      continue;
    }
    const [, dana, jalur, tengah] = /^(RM|BLU)\/(KW|KO)\/([^/]+)\//.exec(kunci) ?? [];
    const [, bulan, hari] = /^(\d{2})(\d{2})\d{2}$/.exec(tengah ?? "") ?? [];
    const kosong = bulan && nomorOtomatis(dipakai, dana, `${tahun}-${bulan}-${hari}`, sendiri?.id, jalur === "KO" ? "Kontrak" : "Kwitansi");
    hasil.push({
      jenis,
      pesan: `Nomor ${tengah ? `${tengah} (${jalur === "KO" ? "SPK " : ""}${dana})` : nomor} sudah dipakai ${lain.sebutan}. ${kosong ? `Yang masih kosong: ${kosong}.` : "Tulis nomor lain."}`,
      singkat,
    });
  }
  return hasil;
}

/** Nomor honorarium, gaji, remunerasi, perjadin, atau invoice yang ganda (app.cegah_nomor_belanja_ganda); null = boleh dipakai */
export function nomorBelanjaGanda(isi: Pick<Kegiatan, "noDokumen" | "tanggal" | "penyediaId"> & { jenisDokumen: string }, dipakai: NomorDipakai[], awal?: Kegiatan): string | null {
  const kunci = kunciNomor(isi.noDokumen);
  const invoice = isi.jenisDokumen === "Invoice";
  if (!bernomor(kunci)) return null;
  const tetap = awal && kunci === kunciNomor(awal.noDokumen) && invoice === (awal.jenisDokumen === "Invoice") && (!invoice || isi.penyediaId === awal.penyediaId) && tahunDari(isi.tanggal) === tahunDari(awal.tanggal);
  if (tetap) return null;
  const lain = dipakai.find(
    (d) => d.id !== awal?.id && d.tahun === tahunDari(isi.tanggal) && nomorDi(d, invoice ? isi.penyediaId : null).some((n) => kunciNomor(n) === kunci),
  );
  return lain ? `Nomor ${isi.noDokumen.trim()}${invoice ? " dari penyedia ini" : ""} sudah dipakai ${lain.sebutan}. Tulis nomor lain.` : null;
}

/** No. dokumen pencairan / pengesahan yang sudah dipakai rekap lain (app.cegah_referensi_ganda); null = boleh dipakai */
export function referensiGanda(referensi: string, tanggalIso: string, rekap: Pick<Rekap, "nomor" | "referensi" | "tanggal">[]): string | null {
  if (!bernomor(referensi)) return null;
  const lain = rekap.find((r) => r.referensi && kunciNomor(r.referensi) === kunciNomor(referensi) && tahunDari(r.tanggal) === tahunDari(tanggalIso));
  return lain ? `No. dokumen ini sudah dipakai rekap ${lain.nomor}. Tulis nomor lain, atau kosongkan.` : null;
}

/** Tanggal keempat berita acara evaluasi SPK; paket sebelum v91 memakai satu tanggal untuk semuanya */
export function tanggalEvaluasi(e?: { tanggal: string; baepTanggal?: string; baktnTanggal?: string; bahplTanggal?: string }) {
  const bapp = e?.tanggal ?? "";
  return { bapp, baep: e?.baepTanggal ?? bapp, baktn: e?.baktnTanggal ?? bapp, bahpl: e?.bahplTanggal ?? bapp };
}

/** Peringatan untuk nomor tengah yang ditulis sendiri tetapi tidak berbentuk bulan-tanggal-urut; null = sesuai atau nomor lengkap */
export function bentukNomor(tengah: string, iso: string): string | null {
  const depan = bulanTanggal(iso);
  if (!tengah || !depan || tengah.includes("/") || (/^\d{6}$/.test(tengah) && tengah.startsWith(depan))) return null;
  return `Nomor ${tengah} tidak sesuai bentuk 6 angka (bulan, tanggal, urut) untuk tanggal ${tanggalSurat(iso)}, mis. ${depan}01.`;
}

/* ---------- Data cetak: arsip paket (setelah kwitansi terbit) atau data terkini ---------- */
export function dataPejabat(u?: Pengguna): DataPejabat | undefined {
  if (!u) return undefined;
  return { id: u.id, nama: u.nama, nip: u.nip, pangkat: u.pangkat, skNomor: u.skNomor, skTanggal: u.skTanggal };
}

export function dataPenyedia(p?: RefPenyedia): DataPenyedia | undefined {
  if (!p) return undefined;
  return { id: p.id, nama: p.nama, pimpinan: p.pimpinan, jabatan: p.jabatan, alamat: p.alamat, kota: p.kota, npwp: rapikanNpwp(p.npwp), bank: p.bank, rekening: p.rekening };
}

/** Data penyedia yang lengkap tetapi keliru; batasnya sama dengan pemeriksaan database */
export function salahPenyedia(d: DataPenyedia): string | null {
  return d.alamat.trim().length < 5
    ? "Alamat penyedia minimal 5 karakter"
    : !npwpLengkap(d.npwp)
      ? "NPWP penyedia harus 15 atau 16 digit"
      : !/^[0-9][0-9 .-]{4,39}$/.test(d.rekening.trim())
        ? "Nomor rekening penyedia hanya angka, minimal 5 digit"
        : null;
}

/** Data penyedia yang wajib ada untuk dokumen (Surat Pesanan s.d. Kwitansi) */
export function kurangPenyedia(p?: Partial<DataPenyedia>): string[] {
  if (!p) return ["penyedia"];
  return [
    !p.pimpinan?.trim() && "nama pimpinan",
    !p.jabatan?.trim() && "jabatan pimpinan",
    !p.alamat?.trim() && "alamat",
    !p.npwp?.trim() && "NPWP",
    !p.bank?.trim() && "bank",
    !p.rekening?.trim() && "nomor rekening",
  ].filter(Boolean) as string[];
}

/** Data penanda tangan yang belum diisi (NIP & pangkat; SK untuk PPK karena dicetak di BAP) */
export function kurangPejabat(p: DataPejabat | undefined, ppk: boolean): string[] {
  if (!p) return [];
  return [!p.nip && "NIP", !p.pangkat && "pangkat/golongan", ppk && !p.skNomor && "nomor SK", ppk && !p.skTanggal && "tanggal SK"].filter(Boolean) as string[];
}

/** NIP dicetak apa adanya; kosong → titik-titik */
export const nipCetak = (nip?: string) => nip?.trim() || "……………………………";
