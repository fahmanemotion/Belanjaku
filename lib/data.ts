/**
 * Konstanta aplikasi + DATA CONTOH untuk panel Dashboard yang belum punya sumber data asli
 * (grafik Target vs Realisasi, target per jenis belanja, kartu BLU & RM).
 * Data transaksi (pengajuan, pencairan, pengesahan, pengguna, referensi, aktivitas, POK Detail)
 * sudah diambil dari database Supabase — lihat components/StoreProvider.tsx dan lib/db.ts.
 */
import type { JenisAktivitas, JenisDokumen, JenisPencairan, Kegiatan, ModulAktivitas, Peran, Rekap, StatusBelanja } from "./types";

export const TAHUN_ANGGARAN = 2026;
export const KODE_DIPA = "DIPA 022.12.4.287494";
export const INSTANSI = "Politeknik Ilmu Pelayaran Makassar";

/* ---------- Sumber dana & jenis belanja ---------- */

export type Dana = "RM" | "BLU";
export type FilterDana = "Gabung" | Dana;
export type JenisBelanja = "Pegawai" | "Barang" | "Modal";

export const FILTER_DANA: FilterDana[] = ["Gabung", "RM", "BLU"];

/** Sumber dana yang tabelnya dipisah di Pengadaan, Belanja, Pencairan, dan Pengesahan (tombol RM | BLU) */
export const DAFTAR_DANA: Dana[] = ["RM", "BLU"];
export const NAMA_DANA: Record<Dana, string> = { RM: "Rupiah Murni", BLU: "PNBP BLU" };

/**
 * Jenis belanja ditentukan dari 2 digit depan kode akun:
 * 51 = Belanja Pegawai, 52 = Belanja Barang, 53 = Belanja Modal.
 */
/**
 * Akun yang boleh dipakai sesuai sumber dana.
 * - BLU : 525… (Belanja Barang BLU) dan 537… (Belanja Modal BLU)
 * - RM  : 51… (Pegawai), 52… selain 525, dan 53… selain 537
 */
export function akunSesuaiDana(akun: string, dana: string): boolean {
  if (dana === "BLU") return akun.startsWith("525") || akun.startsWith("537");
  return (
    akun.startsWith("51") ||
    (akun.startsWith("52") && !akun.startsWith("525")) ||
    (akun.startsWith("53") && !akun.startsWith("537"))
  );
}

/** Pilihan filter Jenis belanja mengikuti sumber dana yang dipilih: BLU hanya punya akun 525 (Barang) dan 537 (Modal) */
export function opsiJenisBelanja(dana: "Semua" | Dana): { value: "Semua" | JenisBelanja; label: string }[] {
  const semua = { value: "Semua" as const, label: "Semua belanja" };
  if (dana === "BLU") return [semua, { value: "Barang", label: "Barang (525)" }, { value: "Modal", label: "Modal (537)" }];
  return [semua, { value: "Pegawai", label: "Pegawai (51)" }, { value: "Barang", label: "Barang (52)" }, { value: "Modal", label: "Modal (53)" }];
}

export const ATURAN_AKUN: Record<string, string> = {
  RM: "Akun RM: 51 (Pegawai), 52 selain 525 (Barang), 53 selain 537 (Modal)",
  BLU: "Akun BLU: 525 (Barang BLU) dan 537 (Modal BLU)",
};

export function jenisBelanjaDariAkun(akun: string): "Pegawai" | "Barang" | "Modal" | null {
  const awal = akun.slice(0, 2);
  if (awal === "51") return "Pegawai";
  if (awal === "52") return "Barang";
  if (awal === "53") return "Modal";
  return null;
}
export const JENIS_BELANJA: { kode: JenisBelanja; nama: string; akun: string; warna: string }[] = [
  { kode: "Pegawai", nama: "Belanja Pegawai", akun: "51 / 5251", warna: "var(--info)" },
  { kode: "Barang", nama: "Belanja Barang", akun: "52 / 5251", warna: "var(--accent)" },
  { kode: "Modal", nama: "Belanja Modal", akun: "53 / 537", warna: "var(--good)" },
];

export const jumlah = (a: number[]) => a.reduce((s, x) => s + x, 0);

/* =========================================================
   Bulan & periode berjalan (target penarikan: lib/target.ts)
   ========================================================= */

export const BULAN_12 = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
/** Tahun anggaran berjalan = tahun kalender hari ini (jam perangkat pengguna) */
export function tahunBerjalan(): number {
  return new Date().getFullYear();
}
/** Tahun dari tanggal ISO: "2027-01-05" → 2027 */
export const tahunTanggal = (tanggal: string) => Number(tanggal.slice(0, 4));
/** Dokumen termasuk tahun anggaran `tahun` (menurut tanggal dokumennya) */
export const diTahun = (tanggal: string, tahun: number) => tanggal.startsWith(`${tahun}-`);
/** Bulan berjalan (1–12) = bulan hari ini. Ikut dihitung dalam deviasi (v142), angkanya masih bisa berubah sampai bulannya berakhir. */
export function bulanBerjalan(): number {
  return new Date().getMonth() + 1;
}

/** "Oktober 2026" (periode FA Detail) → { tahun, bulan }; null bila formatnya lain */
export function bacaPeriode(teks: string | undefined | null): { tahun: number; bulan: number } | null {
  const m = /^\s*([A-Za-z]+)\s+(\d{4})\s*$/.exec(teks ?? "");
  if (!m) return null;
  const bulan = NAMA_BULAN.findIndex((b) => b.toLowerCase() === m[1].toLowerCase()) + 1;
  return bulan ? { tahun: Number(m[2]), bulan } : null;
}

/** Hari terakhir periode FA Detail (ISO): "Oktober 2026" → "2026-10-31"; null bila formatnya lain. Sama dengan app.akhir_periode di database */
export function akhirPeriode(teks: string | undefined | null): string | null {
  const p = bacaPeriode(teks);
  return p && new Date(Date.UTC(p.tahun, p.bulan, 0)).toISOString().slice(0, 10);
}

/** FA Detail tahun anggaran `tahun` lebih lama dari bulan berjalan (tahun lalu: belum periode Desember) → angkanya belum per hari ini */
export function faDetailUsang(periode: string | undefined | null, tahun: number): boolean {
  const p = bacaPeriode(periode);
  const tahunIni = tahunBerjalan();
  if (!p || tahun > tahunIni) return false;
  return tahun === tahunIni ? p.tahun < tahunIni || (p.tahun === tahunIni && p.bulan < bulanBerjalan()) : p.bulan < 12;
}

/** Pola penarikan dana tahunan (bobot per bulan) — khas satker: menumpuk di akhir tahun */
/** "Barang (BLU)", "Pegawai (RM)", … dari kode akun */
export function labelJenisAkun(akun: string): string {
  const jenis = jenisBelanjaDariAkun(akun) ?? "Lainnya";
  return `${jenis} (${akun.startsWith("525") || akun.startsWith("537") ? "BLU" : "RM"})`;
}

/** Jenis dokumen belanja beserta warna badge, ikon, dan contoh nomornya */
export const JENIS_DOKUMEN: {
  value: JenisDokumen;
  info: string;
  tone: "g" | "w" | "b" | "i" | "p" | "";
  ikon: "receipt" | "contract" | "cap" | "wallet" | "plane" | "file";
  /** contoh isian nomor; kosong = jenis ini dicatat tanpa nomor dokumen */
  contohNo?: string;
}[] = [
  { value: "Kwitansi", info: "belanja langsung", tone: "w", ikon: "receipt", contohNo: "0420/KWT/BLU/X/2026" },
  { value: "Kontrak", info: "SPK / kontrak", tone: "i", ikon: "contract", contohNo: "014/KTR/PPK-BLU/X/2026" },
  { value: "Honorarium", info: "honor pegawai: mengajar, panitia, pengelola anggaran", tone: "g", ikon: "cap" },
  { value: "Honor Narsum", info: "honor narasumber", tone: "g", ikon: "cap" },
  { value: "Gaji", info: "gaji, tunjangan, uang makan, lembur", tone: "", ikon: "wallet" },
  { value: "Remunerasi", info: "remunerasi pegawai BLU", tone: "", ikon: "wallet" },
  { value: "Perjadin", info: "perjalanan dinas (SPD)", tone: "p", ikon: "plane" },
  { value: "Invoice", info: "tagihan listrik, air, internet", tone: "i", ikon: "file", contohNo: "nomor tagihan / invoice" },
];

/** Dicatat langsung oleh bendahara / Operator Pencairan di menu Belanja, tanpa paket pengadaan (izin belanja.langsung).
    Database memeriksa daftar yang sama di app.wajib_catat. */
export const JENIS_LANGSUNG: JenisDokumen[] = ["Honorarium", "Honor Narsum", "Gaji", "Remunerasi", "Perjadin", "Invoice"];
export const adalahLangsung = (j: string | null | undefined): boolean => (JENIS_LANGSUNG as string[]).includes(j ?? "");

/** Jenis langsung yang dibayarkan kepada orang (Referensi → Nominatif Pegawai & Narasumber); Invoice memakai Referensi → Penyedia */
export const memakaiPenerima = (j: string | null | undefined): boolean => adalahLangsung(j) && j !== "Invoice";
/**
 * Akun yang dipakai jenis dokumen ini, supaya pilihan MAK-nya pendek (keputusan PIP, v124–v125). Yang tidak disebut: semua akun
 * sumber dananya. Hanya menyaring pilihan; akun lain tetap bisa dipakai lewat Tulis manual.
 */
const AKUN_JENIS: Partial<Record<JenisDokumen, Partial<Record<Dana, string[]>>>> = {
  Honorarium: { BLU: ["525111"], RM: ["522151", "521213", "521115"] },
  "Honor Narsum": { BLU: ["525111"], RM: ["522151", "521213", "521115"] },
  Gaji: { BLU: ["525111"] },
  Remunerasi: { BLU: ["525111"] },
};
export const akunJenis = (j: string | null | undefined, dana: string): string[] | undefined => AKUN_JENIS[j as JenisDokumen]?.[dana as Dana];
/** Kegunaan akun honor RM menurut PIP; dipakai sebagai judul kelompok di pilihan MAK (yang tidak ada di sini memakai nama di Referensi) */
export const KEGUNAAN_AKUN: Record<string, string> = {
  "522151": "Jasa profesi",
  "521213": "Honor output kegiatan",
  "521115": "Honor pengelola anggaran",
};
/** Daftar penerimanya (v135, sama dengan app.periksa_penerima): Honor Narsum hanya narasumber, Perjadin keduanya, yang lain hanya pegawai */
export const bolehNarasumber = (j: string | null | undefined): boolean => j === "Honor Narsum" || j === "Perjadin";
export const bolehPegawai = (j: string | null | undefined): boolean => j !== "Honor Narsum";
/** Honor yang PPh 21-nya dihitung database menurut golongan tiap penerima (public.pph21_honorarium) */
export const adalahHonor = (j: string | null | undefined): boolean => j === "Honorarium" || j === "Honor Narsum";
/** Dicatat per unit kerja; Honor Narsum & Invoice tidak (sama dengan app.memakai_unit) */
export const memakaiUnit = (j: string | null | undefined): boolean => j !== "Honor Narsum" && j !== "Invoice";
/** Bentuk kode unit kerja yang diterima database */
export const POLA_KODE_UNIT = /^[A-Z0-9][A-Z0-9-]{1,11}$/;
/**
 * Kode unit kerja berikutnya (v158): melanjutkan nomor UKnn terbesar, mis. UK10 → UK11. Kode yang ditulis manual dengan pola
 * lain (mis. PRODI-NKA) tidak memengaruhi urutannya; kode di `hindari` hanya dilewati.
 */
export function kodeUnitBerikut(terpakai: Iterable<string>, hindari?: ReadonlySet<string>): string {
  const ada = new Set(terpakai);
  let n = Math.max(0, ...[...ada].map((k) => Number(/^UK(\d{1,3})$/.exec(k)?.[1] ?? 0)));
  let kode: string;
  do kode = `UK${String(++n).padStart(2, "0")}`;
  while (ada.has(kode) || hindari?.has(kode));
  return kode;
}
/** Status di daftar nominatif pegawai (sama dengan tabel penerima) */
export const STATUS_PEGAWAI = ["PNS", "PPPK", "Pegawai BLU", "Lainnya"];
/** Golongan narasumber, penentu PPh 21 honornya (dibaca app.golongan_pph21) */
export const GOLONGAN_NARASUMBER = [
  { value: "Non PNS", label: "Non PNS", keterangan: "PPh 21 5% · swasta, praktisi, PPPK" },
  { value: "PNS Golongan I/II", label: "PNS Golongan I/II", keterangan: "PPh 21 0% · juga tamtama & bintara TNI/Polri" },
  { value: "PNS Golongan III", label: "PNS Golongan III", keterangan: "PPh 21 5% · juga perwira pertama TNI/Polri" },
  { value: "PNS Golongan IV", label: "PNS Golongan IV", keterangan: "PPh 21 15% · juga pejabat negara, perwira menengah & tinggi" },
  { value: "Luar Negeri", label: "Luar Negeri", keterangan: "PPh 21 20% · narasumber yang tinggal di luar negeri" },
];

export const infoJenisDokumen = (j: JenisDokumen) => JENIS_DOKUMEN.find((x) => x.value === j) ?? JENIS_DOKUMEN[0];
/** Honorarium, honor narsum, gaji, remunerasi & perjadin dicatat tanpa nomor dokumen (v147); yang dicatat sebelumnya mungkin masih punya */
export const memakaiNomor = (j: JenisDokumen | ""): boolean => !j || !!infoJenisDokumen(j).contohNo;
/** isi no_dokumen untuk dokumen tanpa nomor: kolomnya wajib terisi di database, dan isian tanpa angka tidak dihitung sebagai nomor ganda */
export const TANPA_NOMOR = "-";
/** Nomor dokumen untuk ditampilkan; kosong bila tanpa nomor */
export const nomorDokumen = (k: { noDokumen: string }): string => (k.noDokumen === TANPA_NOMOR ? "" : k.noDokumen);

export const PERAN: Peran[] = [
  "Administrator",
  "PPK RM",
  "PPK BLU",
  "Pejabat Pengadaan RM",
  "Pejabat Pengadaan BLU",
  "Bendahara Pengeluaran",
  "Bendahara Pengeluaran Pembantu",
  "Perencanaan",
  "Operator Pengadaan",
  "Operator Pencairan",
  "Operator Pengesahan",
  "Operator Pajak",
  "Manajemen",
];

/** Peran PPK untuk tiap sumber dana: paket RM ditangani PPK RM, paket BLU ditangani PPK BLU (database memeriksa ulang) */
export const PERAN_PPK: Record<Dana, Peran> = { RM: "PPK RM", BLU: "PPK BLU" };
/** true untuk PPK RM maupun PPK BLU */
export const adalahPpk = (p: string | null | undefined): boolean => p === "PPK RM" || p === "PPK BLU";
/** Sumber dana yang ditangani seorang PPK; null bila bukan PPK */
export const danaPpk = (p: string | null | undefined): Dana | null => (p === "PPK RM" ? "RM" : p === "PPK BLU" ? "BLU" : null);

/** Peran Pejabat Pengadaan untuk sumber dana paket (database memeriksa ulang) */
export const peranPp = (dana: string): Peran => (dana === "BLU" ? "Pejabat Pengadaan BLU" : "Pejabat Pengadaan RM");
/** true untuk Pejabat Pengadaan RM maupun BLU */
export const adalahPp = (p: string | null | undefined): boolean => p === "Pejabat Pengadaan RM" || p === "Pejabat Pengadaan BLU";
/** Sumber dana yang boleh ditulis PPK / Pejabat Pengadaan (tabel dana lain hanya dilihat); null = tidak dibatasi sumber dana */
export const danaPeran = (p: string | null | undefined): Dana | null => danaPpk(p) ?? (adalahPp(p) ? (p === peranPp("BLU") ? "BLU" : "RM") : null);
/** Operator Pengadaan mengerjakan dokumen PPK maupun Pejabat Pengadaan, RM maupun BLU; sumber dana paketnya mengikuti tabel yang dibuka */
export const adalahOperator = (p: string | null | undefined): boolean => p === "Operator Pengadaan";
/** Bendahara: datanya memuat NIP & pangkat (tidak menandatangani dokumen pengadaan) */
export const adalahPengelola = (p: string | null | undefined): boolean =>
  p === "Bendahara Pengeluaran" || p === "Bendahara Pengeluaran Pembantu";

/** Peran yang hanya boleh dipegang SATU akun aktif (database juga menolak akun aktif kedua) */
export const PERAN_SATU_AKUN: Peran[] = ["Operator Pencairan", "Operator Pengesahan"];

/** Urutan status dokumen belanja */
export const STATUS_BELANJA: StatusBelanja[] = ["Diperbaiki", "Menunggu dokumen", "Menunggu pajak", "Belum dicairkan", "Dicairkan", "Disahkan"];

/**
 * Belanja RM tidak dicentang di Daftar Pencairan: begitu pajaknya divalidasi (Perjadin: begitu dokumennya divalidasi) dianggap sudah dicairkan, langsung
 * tampil di Riwayat Pencairan RM dan siap disahkan. Rekap pencairannya (tanggal, No. dokumen) dibuat otomatis oleh database mengikuti
 * pengesahan. Belanja BLU dicairkan lewat Daftar Pencairan.
 */
export const cairOtomatis = (dana: string) => dana === "RM";
/** Boleh maju ke Pencairan: pajaknya sudah divalidasi; Perjadin (tidak kena pajak) cukup dokumennya (sama dengan app.lolos_pajak) */
export const lolosPajak = (k: Pick<Kegiatan, "jenisDokumen" | "pajak" | "dokumen">) => Boolean(k.jenisDokumen === "Perjadin" ? k.dokumen : k.pajak);

type DataPosisi = Pick<Kegiatan, "dana" | "jenisDokumen" | "dokumen" | "pajak" | "perubahan" | "pencairan" | "pengesahan">;
/** Menu tempat kegiatan ini menunggu sekarang; "Selesai" = sudah disahkan */
export function menungguDi(k: DataPosisi): "Belanja" | "Validasi" | "Pajak" | "Pencairan" | "Pengesahan" | "Selesai" {
  if (k.pengesahan) return "Selesai";
  if (k.pencairan) return "Pengesahan";
  if (k.perubahan?.status === "Diperbaiki") return "Belanja";
  if (!k.dokumen && !k.pajak) return "Validasi";
  if (!lolosPajak(k)) return "Pajak";
  return cairOtomatis(k.dana) ? "Pengesahan" : "Pencairan";
}
/** Sudah dicairkan: punya rekap pencairan, atau belanja RM yang pajaknya sudah divalidasi (dicairkan otomatis) */
export const sudahDicairkan = (k: DataPosisi) => ["Pengesahan", "Selesai"].includes(menungguDi(k));
/** Keterangan selama menunggu validasi dokumen */
export const sebutSetor = (k: Pick<Kegiatan, "setor">) => (k.setor ? "dokumen asli sudah disetor" : "dokumen asli belum disetor");
/** Paket yang selesai divalidasi PPK & Pejabat Pengadaan masuk ke sini */
export const TUJUAN_VALIDASI = "menu Validasi";
export const statusBelanja = (k: DataPosisi): StatusBelanja =>
  ({ Belanja: "Diperbaiki", Validasi: "Menunggu dokumen", Pajak: "Menunggu pajak", Pencairan: "Belum dicairkan", Pengesahan: "Dicairkan", Selesai: "Disahkan" } as const)[menungguDi(k)];

/** Nomor semu baris "Pencairan otomatis" di Riwayat Pencairan RM: belanja RM yang belum disahkan (belum punya rekap) */
export const NOMOR_OTOMATIS = "OTOMATIS";
/** Uraian rekap untuk tabel riwayat: CAIR-2026-0001 → "Pencairan 01", SAH-2026-0012 → "Pengesahan 12" */
export function labelRekap(r: Pick<Rekap, "nomor" | "jenisRekap">): string {
  if (r.nomor === NOMOR_OTOMATIS) return "Pencairan otomatis";
  const urut = Number(r.nomor.split("-").pop());
  return `${r.jenisRekap === "pencairan" ? "Pencairan" : "Pengesahan"} ${Number.isFinite(urut) ? String(urut).padStart(2, "0") : r.nomor}`;
}

/** Mekanisme pembayaran pada rekap pencairan */
export const JENIS_PENCAIRAN: { value: JenisPencairan; label: string }[] = [
  { value: "LS", label: "LS — Langsung ke penyedia" },
  { value: "GU", label: "GU — Ganti Uang" },
  { value: "TUP", label: "TUP — Tambahan UP" },
];

/* ---------- Riwayat aktivitas (jejak audit) ---------- */

export const JENIS_AKTIVITAS: { value: JenisAktivitas; label: string; tone: "g" | "w" | "b" | "i" | "m" | "" }[] = [
  { value: "Buat", label: "Buat", tone: "g" },
  { value: "Ubah", label: "Ubah", tone: "w" },
  { value: "Hapus", label: "Hapus", tone: "b" },
  { value: "Cetak", label: "Cetak", tone: "m" },
  { value: "Status", label: "Status dokumen", tone: "i" },
  { value: "Pencairan", label: "Pencairan", tone: "i" },
  { value: "Pengesahan", label: "Pengesahan", tone: "g" },
  { value: "Pengguna", label: "Pengguna", tone: "" },
  { value: "Referensi", label: "Referensi", tone: "" },
  { value: "Sesi", label: "Masuk / keluar", tone: "m" },
];

export const MODUL_AKTIVITAS: ModulAktivitas[] = ["Pengadaan", "Belanja", "Validasi", "Pencairan", "Pengesahan", "Pajak", "Pengguna", "Referensi", "Sistem"];
/** Nama modul di Riwayat Aktivitas: catatan paket dari menu Kwitansi maupun Kontrak tersimpan sebagai "Pengadaan" */
export const labelModul = (m: ModulAktivitas): string => (m === "Pengadaan" ? "Kwitansi & Kontrak" : m);

