"use client";

/**
 * State bersama seluruh modul, tersambung ke database Supabase.
 *
 * - Login: Supabase Auth (email + kata sandi). Profil dan peran dibaca dari tabel `pengguna` (pengguna tidak terikat unit kerja).
 * - Membaca data: tabel/view Supabase yang dilindungi Row Level Security.
 * - Mengubah data: fungsi RPC di database (supabase/migrations) yang memeriksa peran, status dokumen,
 *   dan menulis Riwayat Aktivitas dalam satu transaksi. Pemeriksaan izin di sini hanya untuk tampilan.
 * - Alur: Pengadaan (Nota Dinas & HPS → Surat Pesanan → Nota Pembelian → Kwitansi, BAP & BAST)
 *         atau Belanja (dicatat Operator Pengadaan), atau honorarium, gaji, remunerasi, perjadin & invoice (dicatat bendahara di Pencairan)
 *         → rekap pencairan → rekap pengesahan.
 * - Kelola pengguna: API server app/api/pengguna (butuh kunci rahasia, hanya Administrator).
 * - Realtime: perubahan oleh pengguna lain langsung dimuat ulang; saat tab kembali aktif data disegarkan.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import KeluarOtomatis from "./KeluarOtomatis";
import { IZIN_TAHUNAN, bolehModul, kataTerkunci, tahunDikunci, type Izin, type Modul } from "@/lib/akses";
import { adalahHonor, adalahLangsung, danaPeran, tahunBerjalan, type Dana } from "@/lib/data";
import {
  kePengaturan,
  kePengguna,
  muatIzin,
  muatKegiatan,
  keBarisBelanja,
  muatBarisBelanja,
  muatPaket,
  muatPengaturanDokumen,
  muatPengguna,
  muatPok,
  muatReferensi,
  muatRekap,
  muatRekapPajak,
  muatTarget,
  muatBlokir,
  muatPajak,
  pesanGalat,
  rapikanKegiatan,
  rapikanPaket,
  rapikanRekap,
  rapikanRekapPajak,
} from "@/lib/db";
import { susunBarisPok, susunDaftarMak, type BarisPok, type DataPok, type InfoMak } from "@/lib/mak";
import type { RealisasiRentang, Rentang } from "@/lib/rentang";
import { paguDariRpc, type PaguTarget, type RealisasiFa } from "@/lib/target";
import { terapkanBlokir } from "@/lib/blokir";
import type { AturanPajakTahun, IsianPajak, PajakBelanja, PajakDivalidasi, Pph21Dokumen } from "@/lib/pajak";
import { nomorLangsung, nomorPaket, type NomorDipakai } from "@/lib/pengadaan";
import { nomorMenunggu, type BarisBelanja, type IsianBaris } from "@/lib/satuBaris";
import { wajibGantiSandi as perluGantiSandi, type StatusSandi } from "@/lib/sandi";
import { lamaDiam, pencatatKeluar, sudahHabis, tandaiAktif } from "@/lib/sesiDiam";
import { supabase, supabaseTerkonfigurasi } from "@/lib/supabase";
import type {
  Aktivitas,
  HalamanAktivitas,
  RingkasanAktivitas,
  SaringAktivitas,
  AnggaranMak,
  DataPenyedia,
  ItemPaket,
  JenisPencairan,
  JenisRekap,
  JnsPkr,
  Kegiatan,
  Paket,
  PengaturanDokumen,
  Pengguna,
  Peran,
  PenerimaDokumen,
  Referensi,
  Rekap,
  RekapPajak,
  TargetPenarikan,
  BlokirManual,
  TahapAlur,
} from "@/lib/types";

export type KegiatanBaru = Omit<Kegiatan, "id" | "status" | "pencairan" | "pengesahan" | "dibuatOleh" | "penyedia"> & {
  /** honorarium, gaji, remunerasi & perjadin: penerimanya, dengan jumlah per orang bila dirinci */
  penerima?: { id: string; nilai?: number }[];
  /** MAK ditulis manual karena belum ada di FA Detail (baru bisa disahkan setelah revisi FA Detail diunggah) */
  makManual?: boolean;
  /** nama akun, bila akun MAK manual belum ada di Referensi */
  akunUraian?: string;
};
export type JenisReferensi = keyof Referensi;

/** Isian saat membayar pajak atau melengkapi rekapnya */
export interface IsianBayarPajak {
  tanggal: string;
  /** kode billing / NTPN */
  referensi: string;
  catatan: string;
}

/** Isian saat membuat rekap pencairan / pengesahan */
export interface IsianRekap {
  tanggal: string;
  /** wajib untuk rekap pencairan */
  jenisBayar?: JenisPencairan;
  referensi?: string;
  catatan?: string;
}

/** Hasil pemeriksaan hak ubah/hapus sebuah dokumen oleh pengguna yang sedang masuk */
export interface IzinUbah {
  boleh: boolean;
  alasan?: string;
}

/** isian: kolom halaman masuk yang keliru, bila diketahui */
type Hasil = { ok: true; nama?: string } | { ok: false; pesan: string; isian?: "email" | "sandi" };

/* ---------- Isian tahap pengadaan (dikirim ke RPC simpan_*) ---------- */
export interface IsianNotaDinas {
  pekerjaan: string;
  unit: string;
  dana: string;
  mak: string;
  /** MAK ditulis manual karena belum ada di FA Detail (baru bisa disahkan setelah revisi FA Detail diunggah) */
  makManual?: boolean;
  /** nama akun, bila akun MAK manual belum ada di Referensi */
  akunUraian?: string;
  ndNomor: string;
  ndTanggal: string;
  ppn: boolean;
  item: Omit<ItemPaket, "harga">[];
  /** wajib bila yang menyimpan Administrator */
  ppkId?: string;
}
export interface IsianPesanan {
  spNomor: string;
  spTanggal: string;
  batasHari: number;
  /** id kosong = penyedia baru (langsung ditambahkan ke Referensi) */
  penyedia: DataPenyedia;
  /** wajib bila yang menyimpan Administrator */
  ppId?: string;
}
export interface IsianPembelian {
  notaNomor: string;
  notaTanggal: string;
  ppn: boolean;
  /** harga satuan pembelian per barang, urut sesuai HPS */
  harga: number[];
}
export interface IsianKwitansi {
  kwNomor: string;
  kwTanggal: string;
  bapNomor: string;
  bapTanggal: string;
  bastNomor: string;
  bastTanggal: string;
  /** tanda √ pada kolom MEMENUHI di Lampiran BAP */
  centang: boolean;
}
export interface IsianPejabat {
  nip: string;
  pangkat: string;
  skNomor: string;
  skTanggal: string;
}
/* ---------- Isian alur Kontrak (SPK) — dikirim ke RPC simpan_nota_dinas_kontrak / simpan_tahap_kontrak ---------- */
export interface IsianNdKontrak extends IsianNotaDinas {
  kontrak: { kegiatan: string; jenis: string; pagu: number; jangkaHari: number; syarat: string; jnsPkr: JnsPkr };
}
/** Isian tahap 2–7 alur Kontrak; kunci sama dengan DataKontrak (+ harga[] di tahap 3 & 4, penyedia & ppId di tahap 2) */
export type IsianTahapKontrak = Record<string, unknown>;
export interface IsianPengaturan {
  dipaNomor: string;
  dipaTanggal: string;
  kpaNama: string;
  kpaPangkat: string;
  kpaNip: string;
  pembuatNama: string;
}
/** Hasil simpan tahap: paket terbaru + jumlah kolom yang berubah (0 = tidak ada perubahan) */
export type HasilPaket = {
  paket: Paket;
  berubah: number;
  /** tahap tersimpan yang diubah: isian lain yang ikut menyesuaikan, siap disambung ke pemberitahuan; "" = tidak ada */
  ikut: string;
} | null;

interface StoreValue {
  kegiatan: Kegiatan[];
  /** rekap pencairan & pengesahan, terbaru di atas */
  rekap: Rekap[];
  /** semua profil, termasuk yang sudah dihapus (untuk nama di riwayat) */
  pengguna: Pengguna[];
  referensi: Referensi;
  /** paket pengadaan (alur Kwitansi & Kontrak), terbaru di atas */
  paket: Paket[];
  /** target penarikan dana (Halaman III DIPA) semua tahun */
  target: TargetPenarikan[];
  /** simpan target satu tahun anggaran (izin target.kelola); hanya sel yang berubah yang ditulis */
  simpanTarget: (tahun: number, baris: TargetPenarikan[]) => Promise<{ berubah: number } | null>;
  /** pagu FA Detail aktif per baris target untuk satu tahun; null bila FA Detail tahun itu belum diunggah (galat dilempar) */
  muatPaguTarget: (tahun: number) => Promise<PaguTarget | null>;
  /** realisasi kumulatif setiap FA Detail yang diunggah, per sumber dana × jenis belanja (grafik Dashboard); melempar galat bila gagal */
  muatRealisasiFa: () => Promise<RealisasiFa[]>;
  /** realisasi FA Detail satu rentang tanggal, paling banyak 6 baris ringkasan dari catatan hariannya */
  muatRealisasiRentang: (tahun: number, rentang: Rentang) => Promise<RealisasiRentang>;
  /** blokir anggaran manual per detail POK, semua tahun */
  blokir: BlokirManual[];
  /** tambah / ubah blokir manual satu detail (izin target.kelola); null bila gagal */
  simpanBlokir: (b: { tahun: number; kodeMak: string; noItem: string; nilai: number; keterangan: string }) => Promise<{ berubah: boolean } | null>;
  /** lepas blokir manual satu detail (kembali mengikuti Lock Pagu FA Detail) */
  hapusBlokir: (tahun: number, kodeMak: string, noItem: string) => Promise<boolean>;
  /** potongan pajak yang ditulis khusus per kegiatan; kegiatan tanpa baris di sini mengikuti aturan (lib/pajak.ts) */
  pajakBelanja: PajakBelanja[];
  aturanPajak: AturanPajakTahun[];
  /** PPh 21 tiap dokumen Honorarium & Honor Narsum per golongan penerimanya, dihitung database */
  pph21Honor: Pph21Dokumen[];
  /** tandai dokumen asli sudah disetor ke keuangan; tanggal null = tandanya dibatalkan (izin dokumen.validasi). false bila gagal */
  tandaiSetor: (ids: string[], setor: { tanggal: string; penyetor: string } | null) => Promise<boolean>;
  /** dokumen asli sesuai: kegiatannya maju ke Pajak (Perjadin ke Pencairan). `setor` untuk yang belum ditandai disetor. Hasil = banyaknya, 0 = gagal */
  validasiDokumen: (isi: Pick<Kegiatan, "id" | "nilai" | "noDokumen">[], setor: { tanggal: string; penyetor: string } | null) => Promise<number>;
  /** tulis potongan pajak satu kegiatan; null = kembali mengikuti aturan (izin pajak.kelola). false bila gagal */
  simpanPajak: (id: string, isi: IsianPajak | null) => Promise<boolean>;
  /** validasi pajak beberapa kegiatan sekaligus; potongannya dikunci dan kegiatannya maju ke Pencairan. Hasil = banyaknya, 0 = gagal */
  validasiPajak: (isi: PajakDivalidasi[]) => Promise<number>;
  /** rekap pajak yang sudah dibayar, terbaru di atas */
  rekapPajak: RekapPajak[];
  /** membayar pajak beberapa kegiatan dalam satu rekap; `total` = jumlah pajak yang terlihat, diperiksa ulang database. null bila gagal */
  buatRekapPajak: (ids: string[], total: number, isian: IsianBayarPajak) => Promise<RekapPajak | null>;
  /** melengkapi tanggal bayar, kode billing / NTPN & catatan; false bila gagal */
  ubahRekapPajak: (nomor: string, isian: IsianBayarPajak) => Promise<boolean>;
  /** melepas tanda bayar satu kegiatan saja: kembali ke Rekap Pajak, rekapnya dihitung ulang (hilang bila kosong). false bila gagal */
  batalBayarPajak: (nomor: string, id: string, alasan: string) => Promise<boolean>;

  /* Sesi & hak akses */
  /** pemeriksaan sesi awal selesai (mencegah halaman login berkedip) */
  siap: boolean;
  /** variabel lingkungan Supabase sudah diisi */
  terkonfigurasi: boolean;
  sudahMasuk: boolean;
  /** data awal sedang dimuat setelah masuk */
  memuat: boolean;
  penggunaAktif: Pengguna;
  /** kata sandi baru saja diatur ulang Administrator: pengguna harus membuat kata sandi baru dulu */
  wajibGantiSandi: boolean;
  masuk: (email: string, sandi: string) => Promise<Hasil>;
  keluar: () => Promise<void>;
  /** baru saja keluar otomatis karena tidak ada aktivitas: keterangannya tampil di halaman login */
  keluarOtomatis: boolean;
  /** ganti kata sandi sendiri lewat API server (sekaligus menghapus tanda wajib ganti) */
  gantiSandi: (lama: string, baru: string) => Promise<Hasil>;
  /** boleh melakukannya sekarang: izin yang mengubah data tahunan tidak berlaku di tahun yang sudah lewat (v157) */
  boleh: (izin: Izin) => boolean;
  /** izin perannya saja, apa pun tahunnya: untuk susunan tampilan & hak melihat, bukan untuk tombol yang mengubah data */
  punyaIzin: (izin: Izin) => boolean;
  /** tahun anggaran terpilih sudah lewat dan pengguna ini bukan Administrator: hanya bisa dilihat */
  tahunTerkunci: boolean;
  bolehBuka: (modul: Modul) => boolean;
  muatUlang: () => Promise<void>;

  /* Riwayat aktivitas */
  catatCetak: (k: Kegiatan) => void;
  /** naik setiap ada aktivitas baru. Catatannya tidak diunduh ke semua pengguna: menu Aktivitas membaca sendiri halaman yang dibuka (v156) */
  versiAktivitas: number;
  /** satu halaman aktivitas yang cocok, disaring database dari semua catatan; null = gagal (pesannya sudah tampil) */
  cariAktivitas: (saring: SaringAktivitas, halaman: number, ukuran: number) => Promise<HalamanAktivitas | null>;
  ringkasanAktivitas: (hari: string) => Promise<RingkasanAktivitas | null>;
  /** selama menu Aktivitas terbuka: versiAktivitas ikut naik saat pengguna lain mencatat sesuatu. Mengembalikan fungsi berhenti */
  pantauAktivitas: () => () => void;
  /** riwayat lengkap satu dokumen langsung dari database */
  jejakDokumen: (id: string) => Promise<Aktivitas[]>;
  /** penerima satu dokumen honorarium, gaji, remunerasi & perjadin; null = gagal dimuat */
  penerimaDokumen: (id: string) => Promise<PenerimaDokumen[] | null>;

  /* Belanja */
  tambahKegiatan: (k: KegiatanBaru) => Promise<Kegiatan | null>;
  editKegiatan: (id: string, data: KegiatanBaru, catatan?: string) => Promise<{ berubah: number } | null>;
  hapusKegiatan: (id: string, alasan: string) => Promise<boolean>;
  izinUbah: (k: Kegiatan) => IzinUbah;

  /* Pencairan & Pengesahan (rekap berceklist) */
  buatRekap: (jenis: JenisRekap, ids: string[], isian: IsianRekap) => Promise<Rekap | null>;
  /** sisa anggaran per MAK untuk kegiatan yang akan disahkan (pemeriksaan yang sama dengan saat Sahkan) */
  cekAnggaran: (ids: string[]) => Promise<{ ok: true; data: AnggaranMak[] } | { ok: false; pesan: string }>;
  /** ajukan perubahan kegiatan yang sudah maju; satu-satunya jalan mundur (lib/perubahan.ts) */
  ajukanPerubahan: (id: string, alasan: string) => Promise<Kegiatan | null>;
  /** buka satu tahap terakhirnya; `null` = gagal, `kegiatan` kosong = paketnya kembali ke Belanja */
  bukaPerubahan: (id: string, tahap: TahapAlur) => Promise<{ kegiatan?: Kegiatan } | null>;
  /** tolak, hentikan, atau nyatakan selesai tanpa perubahan */
  tutupPerubahan: (id: string, alasan: string) => Promise<boolean>;

  /* Pengadaan alur Kontrak (SPK): tahap 2–4 Pejabat Pengadaan, tahap 5–7 PPK (tahap 7 masuk Daftar Pencairan) */
  simpanNdKontrak: (id: string | null, data: IsianNdKontrak) => Promise<HasilPaket>;
  simpanTahapKontrak: (id: string, tahap: number, data: IsianTahapKontrak) => Promise<HasilPaket>;
  /** data KPA & DIPA per tahun anggaran (dicetak di dokumen Kontrak) */
  pengaturanDokumen: PengaturanDokumen[];
  simpanPengaturanDokumen: (tahun: number, data: IsianPengaturan) => Promise<{ berubah: number } | null>;

  /* Pengadaan (alur dokumen Kwitansi) */
  simpanNotaDinas: (id: string | null, data: IsianNotaDinas) => Promise<HasilPaket>;
  simpanPesanan: (id: string, data: IsianPesanan) => Promise<HasilPaket>;
  simpanPembelian: (id: string, data: IsianPembelian) => Promise<HasilPaket>;
  simpanKwitansi: (id: string, data: IsianKwitansi) => Promise<HasilPaket>;
  /** mundur satu tahap selama paketnya belum selesai divalidasi (isian tetap tersimpan) */
  batalTahapPaket: (id: string, alasan: string) => Promise<Paket | null>;

  /* Menu Belanja: satu baris satu kegiatan */
  /** baris yang isiannya lengkap dan menunggu HPS, terbaru di atas */
  barisBelanja: BarisBelanja[];
  /** nomor dokumen Kwitansi yang sudah terpakai (paket & baris Menunggu HPS), untuk nomor otomatis dan pemeriksaan nomor kembar */
  nomorDipakai: NomorDipakai[];
  simpanBarisBelanja: (id: string | null, isian: IsianBaris) => Promise<boolean>;
  hapusBarisBelanja: (id: string) => Promise<boolean>;
  /** terbitkan semua tahap sekaligus (semua atau tidak sama sekali); `idBaris`: baris yang tadinya menunggu HPS */
  terbitkanBelanja: (alur: Paket["alur"], tahap: Record<string, unknown>[], idBaris?: string) => Promise<HasilPaket>;
  /** lanjutkan SPK mulai tahap `dari`, satu atau beberapa tahap sekaligus (semua atau tidak sama sekali) */
  lanjutkanBelanja: (id: string, dari: number, tahap: Record<string, unknown>[], ubah?: Record<string, unknown>) => Promise<HasilPaket>;
  hapusPaket: (id: string, alasan: string) => Promise<boolean>;
  /** PPK / Pejabat Pengadaan memvalidasi paket yang dokumennya lengkap; yang validasinya lengkap masuk menu Validasi */
  validasiPaket: (ids: string[]) => Promise<{ paket: Paket[]; masuk: number } | null>;
  /** kembalikan dokumen untuk diperbaiki, dengan catatan */
  kembalikanPaket: (id: string, catatan: string) => Promise<boolean>;
  catatCetakPaket: (p: Paket, dokumen: string[]) => void;
  /** NIP, pangkat, SK — oleh Administrator atau pemilik akun sendiri */
  simpanDataPejabat: (id: string, data: IsianPejabat) => Promise<{ berubah: number } | null>;

  /* Pengguna (lewat API server) */
  tambahPengguna: (p: { nama: string; email: string; peran: Peran; sandi: string }) => Promise<Pengguna | null>;
  ubahPengguna: (id: string, data: Pick<Pengguna, "nama" | "email" | "peran" | "aktif">) => Promise<boolean>;
  toggleAktifPengguna: (id: string) => Promise<boolean>;
  hapusPengguna: (id: string) => Promise<boolean>;
  /**
   * Ubah kata sandi pengguna lain secara langsung (sandi kosong = acak).
   * Mengembalikan sandi yang dipasang; `tersimpan` false bila salinan terenkripsinya gagal disimpan.
   */
  aturUlangSandi: (id: string, opsi: { sandi?: string; wajibGanti: boolean }) => Promise<{ sandi: string; tersimpan: boolean } | null>;
  /** status kata sandi semua pengguna (tanpa isi sandi) */
  muatStatusSandi: () => Promise<StatusSandi[] | null>;
  /** lihat kata sandi terbaru pengguna — diatur Administrator atau dibuat sendiri (tercatat di Riwayat Aktivitas) */
  lihatSandi: (
    id: string,
  ) => Promise<{ ok: true; sandi: string; diaturPada: string | null; olehPengguna: boolean } | { ok: false; pesan: string }>;

  /* Referensi */
  simpanReferensi: (jenis: JenisReferensi, data: Record<string, string | boolean>, kode?: string) => Promise<boolean>;
  /** hapus data referensi; ditolak database bila masih dipakai dokumen (pesan berisi jumlah pemakaiannya) */
  hapusReferensi: (jenis: JenisReferensi, kode: string) => Promise<boolean>;
  /** impor banyak data referensi dari Excel (baris yang sudah divalidasi); kode/nama yang sudah ada dilewati */
  imporReferensi: (
    jenis: JenisReferensi,
    baris: Record<string, string>[],
  ) => Promise<{ ditambah: number; dilewati: string[]; gagal: { baris: number | null; pesan: string }[] } | null>;

  /* POK Detail (FA Detail SAKTI) */
  /** FA Detail aktif dengan blokir manual sudah diterapkan (Lock Pagu detail diganti blokir manual) */
  dataPok: DataPok | null;
  /** FA Detail aktif apa adanya (Lock Pagu SAKTI, tanpa blokir manual) */
  dataPokFa: DataPok | null;
  /** FA Detail aktif satu tahun anggaran (apa adanya); null bila belum diunggah atau gagal dimuat (`lempar`: kegagalan dilempar, tanpa pesan) */
  muatPokTahun: (tahun: number, lempar?: boolean) => Promise<DataPok | null>;
  daftarMak: InfoMak[];
  barisPok: BarisPok[];
  cariMak: (kode: string) => InfoMak | undefined;
  terapkanPok: (data: DataPok, file?: File) => Promise<boolean>;

  namaUnit: (kode: string) => string;
  namaAkun: (kode: string) => string;
  /** nama & peran pengguna, termasuk yang sudah dihapus (untuk riwayat) */
  infoPengguna: (id: string) => { nama: string; peran: string };

  /* Tabel per sumber dana (Pengadaan, Belanja, Pencairan, Pengesahan) */
  /** sumber dana tabel yang sedang dibuka — sama di keempat modul dan diingat di browser ini */
  danaAktif: Dana;
  /** tabel yang tampil di menu Perencanaan; lonceng membuka langsung Outstanding Revisi MAK */
  tabelPerencanaan: TabelPerencanaan;
  pilihTabelPerencanaan: (t: TabelPerencanaan) => void;
  pilihDana: (d: Dana) => void;

  /* Tahun anggaran: satu pilihan untuk semua menu (components/PilihTahun.tsx) */
  /** tahun anggaran yang sedang dibuka; bawaan tahun berjalan, diingat selama tab browser terbuka */
  tahunAktif: number;
  pilihTahun: (tahun: number) => void;
  /** bertambah setiap FA Detail diunggah (tahun mana pun) → FA Detail tahun lain dimuat ulang */
  versiPok: number;

  toast: (pesan: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore harus dipakai di dalam <StoreProvider>");
  return ctx;
}

const PROFIL_KOSONG: Pengguna = { id: "", nama: "", email: "", peran: "Operator Pengadaan", aktif: false };
/** kunci penyimpanan browser untuk pilihan tabel RM / BLU */
const KUNCI_DANA = "belanjaku:dana-tabel";
/** kunci penyimpanan tab browser untuk tahun anggaran terpilih */
const KUNCI_TAHUN = "belanjaku:tahun-anggaran";
export type TabelPerencanaan = "rpd" | "revisi";

const REFERENSI_KOSONG: Referensi = { akun: [], unit: [], penyedia: [], pegawai: [], narasumber: [], dana: [] };

/** Pesan galat login Supabase Auth dalam bahasa Indonesia */
function pesanLogin(e: { message: string; status?: number; code?: string }): string {
  const m = e.message ?? "";
  if (e.code === "user_banned" || /banned/i.test(m)) return "Akun ini nonaktif. Hubungi Administrator.";
  if (/Email not confirmed/i.test(m)) return "Email belum dikonfirmasi. Hubungi Administrator.";
  if (e.status === 429 || /rate limit|too many/i.test(m)) return "Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.";
  return pesanGalat(e);
}

/**
 * Masuk ditolak: emailnya atau kata sandinya yang keliru? Supabase Auth menjawab sama untuk keduanya, jadi ditanyakan ke database.
 * Pertanyaannya dibatasi (lihat periksa_email_masuk); bila tidak terjawab, pesannya kembali umum.
 */
async function sebabDitolak(sb: ReturnType<typeof supabase>, email: string): Promise<{ pesan: string; isian?: "email" | "sandi" }> {
  try {
    const { data } = await sb.rpc("periksa_email_masuk", { p_email: email });
    if (data === false) return { pesan: "Email ini tidak terdaftar. Periksa lagi ejaannya.", isian: "email" };
    if (data === true) return { pesan: "Kata sandi salah. Perhatikan huruf besar dan kecilnya.", isian: "sandi" };
  } catch {
    /* jaringan terputus: pesan umum saja */
  }
  return { pesan: "Email atau kata sandi salah" };
}

export default function StoreProvider({ children }: { children: ReactNode }) {
  const [kegiatan, setKegiatan] = useState<Kegiatan[]>([]);
  const [rekap, setRekap] = useState<Rekap[]>([]);
  const [pengguna, setPengguna] = useState<Pengguna[]>([]);
  const [referensi, setReferensi] = useState<Referensi>(REFERENSI_KOSONG);
  const [versiAktivitas, setVersiAktivitas] = useState(0);
  const [paket, setPaket] = useState<Paket[]>([]);
  const [barisBelanja, setBarisBelanja] = useState<BarisBelanja[]>([]);
  const [target, setTarget] = useState<TargetPenarikan[]>([]);
  const [dataPokFa, setDataPokFa] = useState<DataPok | null>(null);
  const [blokir, setBlokir] = useState<BlokirManual[]>([]);
  const [pajakBelanja, setPajakBelanja] = useState<PajakBelanja[]>([]);
  const [rekapPajak, setRekapPajak] = useState<RekapPajak[]>([]);
  const [aturanPajak, setAturanPajak] = useState<AturanPajakTahun[]>([]);
  const [pph21Honor, setPph21Honor] = useState<Pph21Dokumen[]>([]);
  const [pengaturanDokumen, setPengaturanDokumen] = useState<PengaturanDokumen[]>([]);
  const [profil, setProfil] = useState<Pengguna | null>(null);
  const [izinSaya, setIzinSaya] = useState<Set<string>>(new Set());
  const [siap, setSiap] = useState(false);
  const [memuat, setMemuat] = useState(false);
  const [wajibGanti, setWajibGanti] = useState(false);
  const [keluarOtomatis, setKeluarOtomatis] = useState(false);
  const profilRef = useRef<Pengguna | null>(null);
  profilRef.current = profil;

  const [pesan, setPesan] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pesan panjang (mis. galat dari server) tampil lebih lama
  const toast = useCallback((m: string) => {
    setPesan(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setPesan(null), Math.min(7000, 2800 + Math.max(0, m.length - 60) * 40));
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  /* ---------- Tabel per sumber dana: pilihan RM / BLU diingat di browser ini ---------- */
  const [danaAktif, setDanaAktif] = useState<Dana>("RM");
  const [tabelPerencanaan, setTabelPerencanaan] = useState<TabelPerencanaan>("rpd");
  useEffect(() => {
    try {
      const d = window.localStorage.getItem(KUNCI_DANA);
      if (d === "RM" || d === "BLU") setDanaAktif(d);
    } catch {
      /* penyimpanan browser tidak tersedia: tetap RM */
    }
  }, []);
  const pilihDana = useCallback((d: Dana) => {
    setDanaAktif(d);
    try {
      window.localStorage.setItem(KUNCI_DANA, d);
    } catch {
      /* abaikan: pilihan tetap berlaku sampai halaman dimuat ulang */
    }
  }, []);

  /* ---------- Tahun anggaran: satu pilihan untuk semua menu, diingat selama tab browser terbuka ---------- */
  const [tahunAktif, setTahunAktif] = useState(tahunBerjalan);
  useEffect(() => {
    try {
      const t = Number(window.sessionStorage.getItem(KUNCI_TAHUN));
      if (t >= 2020 && t <= 2100) setTahunAktif(t);
    } catch {
      /* penyimpanan browser tidak tersedia: tetap tahun berjalan */
    }
  }, []);
  const pilihTahun = useCallback((t: number) => {
    if (!(t >= 2020 && t <= 2100)) return;
    setTahunAktif(t);
    try {
      window.sessionStorage.setItem(KUNCI_TAHUN, String(t));
    } catch {
      /* abaikan: pilihan tetap berlaku sampai halaman dimuat ulang */
    }
  }, []);
  const [versiPok, setVersiPok] = useState(0);

  /* ---------- Muat & segarkan data ---------- */
  const bersihkan = useCallback(() => {
    setProfil(null);
    setWajibGanti(false);
    setIzinSaya(new Set());
    setKegiatan([]);
    setRekap([]);
    setPengguna([]);
    setReferensi(REFERENSI_KOSONG);
    setPaket([]);
    setBarisBelanja([]);
    setTarget([]);
    setDataPokFa(null);
    setBlokir([]);
    setPajakBelanja([]);
    setRekapPajak([]);
    setAturanPajak([]);
    setPph21Honor([]);
    setPengaturanDokumen([]);
    // pengguna berikutnya di tab ini mulai dari tahun berjalan
    setTahunAktif(tahunBerjalan());
    setTabelPerencanaan("rpd");
    try {
      window.sessionStorage.removeItem(KUNCI_TAHUN);
    } catch {
      /* abaikan */
    }
  }, []);

  const segarkan = useMemo(() => {
    const sb = () => supabase();
    return {
      kegiatan: async () => setKegiatan(await muatKegiatan(sb())),
      rekap: async () => setRekap(await muatRekap(sb())),
      pengguna: async () => {
        const daftar = await muatPengguna(sb());
        setPengguna(daftar);
        // akun sendiri dinonaktifkan/dihapus Administrator → keluar
        const saya = profilRef.current && daftar.find((u) => u.id === profilRef.current!.id);
        if (profilRef.current && (!saya || !saya.aktif)) {
          await sb().auth.signOut();
          toast("Akun Anda dinonaktifkan oleh Administrator");
        } else if (saya) setProfil(saya);
      },
      referensi: async () => setReferensi(await muatReferensi(sb())),
      // hanya memberi tahu menu Aktivitas; yang tidak membukanya tidak mengunduh apa pun
      aktivitas: async () => setVersiAktivitas((v) => v + 1),
      paket: async () => setPaket(await muatPaket(sb())),
      baris: async () => setBarisBelanja(await muatBarisBelanja(sb())),
      pok: async () => setDataPokFa(await muatPok(sb())),
      target: async () => setTarget(await muatTarget(sb())),
      blokir: async () => setBlokir(await muatBlokir(sb())),
      pajak: async () => {
        const p = await muatPajak(sb());
        setPajakBelanja(p.belanja);
        setAturanPajak(p.aturan);
        setPph21Honor(p.pph21);
      },
      rekapPajak: async () => setRekapPajak(await muatRekapPajak(sb())),
      pengaturan: async () => setPengaturanDokumen(await muatPengaturanDokumen(sb())),
    };
  }, [toast]);

  const muatSemua = useCallback(async () => {
    const hasil = await Promise.allSettled(Object.values(segarkan).map((f) => f()));
    const gagal = hasil.find((h): h is PromiseRejectedResult => h.status === "rejected");
    if (gagal) toast(`Sebagian data gagal dimuat: ${pesanGalat(gagal.reason)}`);
  }, [segarkan, toast]);

  /** Periksa profil pengguna Auth lalu muat data. Akun tanpa profil / nonaktif langsung dikeluarkan. */
  const mulaiSesi = useCallback(
    async (user: { id: string; app_metadata?: Record<string, unknown> }, catatMasuk: boolean): Promise<Hasil> => {
      const sb = supabase();
      const { data, error } = await sb
        .from("pengguna")
        .select("id, nama, email, peran, aktif, deleted_at")
        .eq("auth_id", user.id)
        .maybeSingle();
      if (error) {
        await sb.auth.signOut();
        return { ok: false, pesan: pesanGalat(error) };
      }
      if (!data || data.deleted_at) {
        await sb.auth.signOut();
        return { ok: false, pesan: "Akun ini belum terdaftar di Belanjaku. Hubungi Administrator." };
      }
      if (!data.aktif) {
        await sb.auth.signOut();
        return { ok: false, pesan: "Akun ini nonaktif. Hubungi Administrator." };
      }
      const p: Pengguna = { id: data.id, nama: data.nama, email: data.email, peran: data.peran, aktif: true };
      let izin: string[] = [];
      try {
        izin = await muatIzin(sb, p.peran);
      } catch (e) {
        await sb.auth.signOut();
        return { ok: false, pesan: pesanGalat(e as Error) };
      }
      setIzinSaya(new Set(izin));
      setWajibGanti(perluGantiSandi(user));
      setProfil(p);
      // PPK & Pejabat Pengadaan mulai dari tabel sumber dananya sendiri (tabel lain tetap bisa dibuka untuk dilihat)
      const danaSaya = danaPeran(p.peran);
      if (danaSaya) setDanaAktif(danaSaya);
      setMemuat(true);
      if (catatMasuk) await sb.rpc("catat_aktivitas", { p_jenis: "Sesi", p_aksi: "masuk ke aplikasi" });
      await muatSemua();
      setMemuat(false);
      return { ok: true, nama: p.nama };
    },
    [muatSemua],
  );

  // Sesi tersimpan di browser → langsung masuk; keluar dari tab lain → bersihkan
  useEffect(() => {
    if (!supabaseTerkonfigurasi) {
      setSiap(true);
      return;
    }
    const sb = supabase();
    let batal = false;
    (async () => {
      const { data } = await sb.auth.getSession();
      if (!batal && data.session && sudahHabis()) {
        // browser ditutup atau komputer tidur melewati batas tanpa aktivitas → masuk ulang
        const pernahAktif = lamaDiam() !== null;
        await sb.auth.signOut({ scope: "local" });
        if (!batal) {
          if (pernahAktif) setKeluarOtomatis(true);
          else toast("Sesi berakhir. Silakan masuk kembali.");
          setSiap(true);
        }
        return;
      }
      if (!batal && data.session) {
        tandaiAktif();
        // getUser() membaca data terbaru dari server Auth, jadi tanda "wajib ganti kata sandi"
        // yang dipasang Administrator saat sesi masih terbuka langsung berlaku
        const { data: segar, error: eSegar } = await sb.auth.getUser();
        if (eSegar && (eSegar.status === 401 || eSegar.status === 403)) {
          // sesi sudah dicabut server (akun dihapus/diblokir atau sesi kedaluwarsa) → masuk ulang
          await sb.auth.signOut({ scope: "local" });
          if (!batal) {
            toast("Sesi berakhir. Silakan masuk kembali.");
            setSiap(true);
          }
          return;
        }
        // gangguan jaringan sesaat: lanjut dengan data sesi tersimpan
        const h = await mulaiSesi(segar.user ?? data.session.user, false);
        if (!h.ok) toast(h.pesan);
      }
      if (!batal) setSiap(true);
    })();
    const { data: langganan } = sb.auth.onAuthStateChange((event, sesi) => {
      if (event === "SIGNED_OUT") {
        // tab lain yang keluar otomatis: keterangannya sama di tab ini
        if (profilRef.current && sudahHabis()) setKeluarOtomatis(true);
        bersihkan();
      }
      else if ((event === "TOKEN_REFRESHED" || event === "USER_UPDATED") && sesi) setWajibGanti(perluGantiSandi(sesi.user));
    });
    return () => {
      batal = true;
      langganan.subscription.unsubscribe();
    };
  }, [mulaiSesi, bersihkan, toast]);

  // Realtime + segarkan saat tab kembali aktif
  const idSaya = profil?.id;
  useEffect(() => {
    if (!idSaya) return;
    const sb = supabase();
    const tunda: Record<string, ReturnType<typeof setTimeout>> = {};
    const jadwal = (kunci: keyof typeof segarkan) => {
      clearTimeout(tunda[kunci]);
      tunda[kunci] = setTimeout(() => segarkan[kunci]().catch(() => {}), 600);
    };
    const kanal = sb
      .channel("belanjaku-data")
      .on("postgres_changes", { event: "*", schema: "public", table: "pengajuan" }, (p) => {
        jadwal("kegiatan");
        if (adalahHonor((p.new as { jenis_dokumen?: string }).jenis_dokumen)) jadwal("pajak");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rekap_pencairan" }, () => {
        jadwal("kegiatan");
        jadwal("rekap");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rekap_pengesahan" }, () => {
        jadwal("kegiatan");
        jadwal("rekap");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pengguna" }, () => jadwal("pengguna"))
      .on("postgres_changes", { event: "*", schema: "public", table: "unit_kerja" }, () => jadwal("referensi"))
      .on("postgres_changes", { event: "*", schema: "public", table: "penyedia" }, () => jadwal("referensi"))
      .on("postgres_changes", { event: "*", schema: "public", table: "penerima" }, () => {
        jadwal("referensi");
        jadwal("pajak"); // golongan penerima menentukan PPh 21 honornya
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "akun" }, () => jadwal("referensi"))
      .on("postgres_changes", { event: "*", schema: "public", table: "sumber_dana" }, () => jadwal("referensi"))
      .on("postgres_changes", { event: "*", schema: "public", table: "pok_unggahan" }, () => {
        setVersiPok((v) => v + 1);
        jadwal("pok");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "paket_pengadaan" }, () => jadwal("paket"))
      .on("postgres_changes", { event: "*", schema: "public", table: "baris_belanja" }, () => jadwal("baris"))
      .on("postgres_changes", { event: "*", schema: "public", table: "target_penarikan" }, () => jadwal("target"))
      .on("postgres_changes", { event: "*", schema: "public", table: "blokir_manual" }, () => jadwal("blokir"))
      .on("postgres_changes", { event: "*", schema: "public", table: "pajak_belanja" }, () => jadwal("pajak"))
      .on("postgres_changes", { event: "*", schema: "public", table: "aturan_pajak" }, () => jadwal("pajak"))
      .on("postgres_changes", { event: "*", schema: "public", table: "rekap_pajak" }, () => {
        jadwal("kegiatan");
        jadwal("rekapPajak");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pengaturan_dokumen" }, () => jadwal("pengaturan"))
      .subscribe();
    let terakhir = Date.now();
    const kembali = () => {
      if (document.visibilityState !== "visible" || Date.now() - terakhir < 30_000) return;
      terakhir = Date.now();
      (Object.keys(segarkan) as (keyof typeof segarkan)[]).forEach(jadwal);
    };
    document.addEventListener("visibilitychange", kembali);
    return () => {
      document.removeEventListener("visibilitychange", kembali);
      Object.values(tunda).forEach(clearTimeout);
      sb.removeChannel(kanal);
    };
  }, [idSaya, segarkan]);

  /* ---------- Sesi ---------- */
  const penggunaAktif = profil ?? PROFIL_KOSONG;
  const sudahMasuk = profil !== null;
  const punyaIzin = useCallback((izin: Izin) => izinSaya.has(izin), [izinSaya]);
  const tahunTerkunci = profil !== null && tahunDikunci(profil.peran, tahunAktif);
  const boleh = useCallback((izin: Izin) => izinSaya.has(izin) && !(tahunTerkunci && IZIN_TAHUNAN.includes(izin)), [izinSaya, tahunTerkunci]);
  const bolehBuka = (modul: Modul) => profil !== null && bolehModul(profil.peran, modul);
  /** Penjaga tampilan: tampilkan pesan bila peran tidak berwenang (database tetap memeriksa ulang) */
  const wajib = (izin: Izin, aksi: string) => {
    if (boleh(izin)) return true;
    if (punyaIzin(izin)) {
      toast(kataTerkunci(tahunAktif));
      return false;
    }
    toast(`Peran ${penggunaAktif.peran} tidak berwenang ${aksi}`);
    return false;
  };

  const masuk: StoreValue["masuk"] = async (email, sandi) => {
    const sb = supabase();
    const alamat = email.trim().toLowerCase();
    const { data, error } = await sb.auth.signInWithPassword({ email: alamat, password: sandi });
    if (error && /Invalid login credentials/i.test(error.message)) return { ok: false, ...(await sebabDitolak(sb, alamat)) };
    if (error || !data.user) return { ok: false, pesan: pesanLogin(error ?? { message: "Gagal masuk" }) };
    tandaiAktif();
    setKeluarOtomatis(false);
    return mulaiSesi(data.user, true);
  };

  const keluar: StoreValue["keluar"] = async () => {
    const sb = supabase();
    try {
      await sb.rpc("catat_aktivitas", { p_jenis: "Sesi", p_aksi: "keluar dari aplikasi" });
    } catch {
      /* tetap keluar walau log gagal */
    }
    await sb.auth.signOut();
    bersihkan();
  };

  /** Tidak ada aktivitas sampai batasnya: hanya browser ini yang keluar, perangkat lain dengan akun yang sama tetap masuk */
  const keluarKarenaDiam = async () => {
    const sb = supabase();
    // jaringan terputus tidak boleh menahan data tetap terlihat di layar
    const paling = (janji: PromiseLike<unknown>) =>
      Promise.race([Promise.resolve(janji).catch(() => undefined), new Promise((selesai) => setTimeout(selesai, 4000))]);
    if (pencatatKeluar()) await paling(sb.rpc("catat_aktivitas", { p_jenis: "Sesi", p_aksi: "keluar dari aplikasi" }));
    await paling(sb.auth.signOut({ scope: "local" }));
    setKeluarOtomatis(true);
    bersihkan();
  };

  const gantiSandi: StoreValue["gantiSandi"] = async (lama, baru) => {
    const r = await kirimApi("/api/akun/sandi", "POST", { lama, baru });
    if (!r.ok) return r;
    const sb = supabase();
    // token baru membawa app_metadata terbaru (tanda wajib ganti sudah dihapus server)
    await sb.auth.refreshSession().catch(() => undefined);
    setWajibGanti(false);
    // Riwayat Aktivitas — butuh migrasi 20261220120000_catat_ganti_sandi.sql; tanpa itu dilewati
    await sb.rpc("catat_ganti_sandi").then(
      (h) => h.data && tambahLog([h.data as Aktivitas]),
      () => undefined,
    );
    return { ok: true };
  };

  /* ---------- Pembantu RPC ---------- */
  const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T | null> => {
    const { data, error } = await supabase().rpc(fn, args);
    if (error) {
      const pesan = pesanGalat(error);
      toast(pesan);
      // nomornya baru saja dipakai pengguna lain: daftarnya disegarkan supaya nomor otomatis maju dan kolomnya ditandai
      if (/^No.*sudah dipakai/.test(pesan)) for (const f of [segarkan.paket, segarkan.kegiatan, segarkan.rekap]) f().catch(() => {});
      return null;
    }
    return data as T;
  };
  const tambahLog = (baru?: Aktivitas[]) => {
    if (!baru?.length) return;
    setVersiAktivitas((v) => v + 1);
  };
  const pasangKegiatan = (k: Kegiatan) =>
    setKegiatan((prev) => {
      const i = prev.findIndex((x) => x.id === k.id);
      if (i < 0) return [k, ...prev];
      const salin = prev.slice();
      salin[i] = k;
      return salin;
    });

  /* ---------- Riwayat aktivitas ---------- */
  const catatCetak: StoreValue["catatCetak"] = (k) => {
    void rpc<Aktivitas>("catat_aktivitas", { p_jenis: "Cetak", p_aksi: "mencetak lembar belanja", p_objek_id: k.id, p_objek_label: k.uraian }).then(
      (a) => a && tambahLog([a]),
    );
  };

  const penerimaDokumen: StoreValue["penerimaDokumen"] = async (id) => {
    const r = await rpc<PenerimaDokumen[]>("penerima_dokumen", { p_id: id });
    return r && r.map((x) => ({ ...x, nilai: x.nilai === undefined ? undefined : Number(x.nilai) }));
  };
  const cariAktivitas: StoreValue["cariAktivitas"] = (saring, halaman, ukuran) => rpc<HalamanAktivitas>("cari_aktivitas", { p_filter: saring, p_halaman: halaman, p_ukuran: ukuran });
  const ringkasanAktivitas: StoreValue["ringkasanAktivitas"] = (hari) => rpc<RingkasanAktivitas>("ringkasan_aktivitas", { p_hari: hari });
  const urutKanal = useRef(0);
  const pantauAktivitas = useCallback(() => {
    const sb = supabase();
    let tunda: ReturnType<typeof setTimeout> | undefined;
    // nama unik: saluran lama yang belum selesai ditutup (menu dibuka lagi dengan cepat) tidak boleh dipakai ulang
    const kanal = sb
      .channel(`belanjaku-aktivitas-${++urutKanal.current}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "aktivitas" }, () => {
        clearTimeout(tunda);
        tunda = setTimeout(() => setVersiAktivitas((v) => v + 1), 800);
      })
      .subscribe();
    return () => {
      clearTimeout(tunda);
      sb.removeChannel(kanal);
    };
  }, []);
  const jejakDokumen: StoreValue["jejakDokumen"] = async (id) => (await rpc<Aktivitas[]>("jejak_dokumen", { p_objek_id: id })) ?? [];

  const namaUnit = useCallback((kode: string) => referensi.unit.find((u) => u.kode === kode)?.nama ?? kode, [referensi.unit]);
  const namaAkun = useCallback((kode: string) => referensi.akun.find((a) => a.kode === kode)?.uraian ?? "-", [referensi.akun]);
  const infoPengguna = useCallback(
    (id: string) => {
      const u = pengguna.find((x) => x.id === id);
      return u ? { nama: u.nama, peran: u.peran } : { nama: "Pengguna tidak dikenal", peran: "-" };
    },
    [pengguna],
  );

  /* ---------- Belanja ---------- */
  const isiPengajuan = (d: KegiatanBaru) => ({
    uraian: d.uraian,
    jenisDokumen: d.jenisDokumen,
    noDokumen: d.noDokumen,
    penyediaId: d.penyediaId,
    penerima: d.penerima,
    unit: d.unit,
    dana: d.dana,
    mak: d.mak,
    makManual: d.makManual,
    akunUraian: d.akunUraian,
    nilai: d.nilai,
    tanggal: d.tanggal,
  });
  /** MAK manual bisa menambah akun baru di Referensi → daftar akun dimuat ulang */
  const segarkanAkun = async (d: { akunUraian?: string }) => {
    if (d.akunUraian) await segarkan.referensi().catch(() => {});
  };

  /** belanja.buat: Kwitansi & Kontrak; belanja.langsung: honorarium, gaji, remunerasi, perjadin & invoice (sama dengan app.wajib_catat) */
  const bolehCatat = (jenis: Kegiatan["jenisDokumen"]) => boleh(adalahLangsung(jenis) ? "belanja.langsung" : "belanja.buat");

  const tambahKegiatan: StoreValue["tambahKegiatan"] = async (data) => {
    if (!wajib(adalahLangsung(data.jenisDokumen) ? "belanja.langsung" : "belanja.buat", `mencatat dokumen ${data.jenisDokumen}`)) return null;
    const r = await rpc<{ pengajuan: Kegiatan; aktivitas: Aktivitas[] }>("buat_pengajuan", { p_data: isiPengajuan(data) });
    if (!r) return null;
    const k = rapikanKegiatan(r.pengajuan);
    pasangKegiatan(k);
    tambahLog(r.aktivitas);
    if (adalahHonor(k.jenisDokumen)) segarkan.pajak().catch(() => {});
    await segarkanAkun(data);
    return k;
  };

  const izinUbah: StoreValue["izinUbah"] = (k) => {
    if (k.paketId) return { boleh: false, alasan: `${k.id} terbit dari paket pengadaan ${k.paketId}; ubah lewat rincian paketnya di menu Belanja` };
    if (tahunTerkunci) return { boleh: false, alasan: kataTerkunci(tahunAktif) };
    if (!bolehCatat(k.jenisDokumen))
      return { boleh: false, alasan: `Peran ${penggunaAktif.peran} tidak dapat mengubah atau menghapus dokumen ${k.jenisDokumen}` };
    // dokumen milik akun yang dihapus / nonaktif ditangani Administrator (sama dengan app.wajib_pemilik)
    const pencatat = pengguna.find((u) => u.id === k.dibuatOleh);
    const ambilAlih = penggunaAktif.peran === "Administrator" && !!pencatat && (!pencatat.aktif || !!pencatat.dihapus);
    if (k.dibuatOleh !== penggunaAktif.id && !ambilAlih)
      return { boleh: false, alasan: `Hanya ${infoPengguna(k.dibuatOleh).nama} (pencatat dokumen) yang dapat mengubah atau menghapus ${k.id}` };
    if (k.pencairan) return { boleh: false, alasan: `${k.id} sudah dicairkan pada ${k.pencairan.nomor}. Ajukan perubahan bila isinya harus diubah.` };
    if (k.pajak) return { boleh: false, alasan: `Pajak ${k.id} sudah divalidasi. Ajukan perubahan bila isinya harus diubah.` };
    if (k.dokumen) return { boleh: false, alasan: `Dokumen asli ${k.id} sudah divalidasi. Ajukan perubahan bila isinya harus diubah.` };
    return { boleh: true };
  };

  const editKegiatan: StoreValue["editKegiatan"] = async (id, data, catatan) => {
    const r = await rpc<{ berubah: number; pengajuan: Kegiatan; aktivitas: Aktivitas[] }>("ubah_pengajuan", {
      p_id: id,
      p_data: isiPengajuan(data),
      p_catatan: catatan?.trim() || null,
    });
    if (!r) return null;
    pasangKegiatan(rapikanKegiatan(r.pengajuan));
    tambahLog(r.aktivitas);
    if (adalahHonor(r.pengajuan.jenisDokumen)) segarkan.pajak().catch(() => {});
    await segarkanAkun(data);
    return { berubah: r.berubah };
  };

  const hapusKegiatan: StoreValue["hapusKegiatan"] = async (id, alasan) => {
    const r = await rpc<{ aktivitas: Aktivitas[] }>("hapus_pengajuan", { p_id: id, p_alasan: alasan.trim() });
    if (!r) return false;
    setKegiatan((prev) => prev.filter((x) => x.id !== id));
    tambahLog(r.aktivitas);
    return true;
  };

  /* ---------- Pencairan & Pengesahan (rekap) ---------- */
  const buatRekap: StoreValue["buatRekap"] = async (jenis, ids, isian) => {
    const cair = jenis === "pencairan";
    if (!wajib(cair ? "pencairan.rekap" : "pengesahan.sahkan", cair ? "mencairkan belanja" : "mengesahkan belanja")) return null;
    const umum = {
      p_ids: ids,
      p_tanggal: isian.tanggal,
      p_referensi: isian.referensi?.trim() || null,
      p_catatan: isian.catatan?.trim() || null,
    };
    // Pengesahan belanja RM juga mengembalikan rekap pencairan otomatis yang mengikuti pengesahan itu
    const r = await rpc<{ rekap: Rekap; rekapPencairan?: Rekap | null; pengajuan: Kegiatan[]; aktivitas: Aktivitas[] }>(
      cair ? "buat_rekap_pencairan" : "buat_rekap_pengesahan",
      cair ? { ...umum, p_jenis: isian.jenisBayar } : umum,
    );
    if (!r) return null;
    const baru = rapikanRekap(r.rekap);
    const ikut = r.rekapPencairan ? [rapikanRekap(r.rekapPencairan)] : [];
    r.pengajuan.forEach((k) => pasangKegiatan(rapikanKegiatan(k)));
    setRekap((prev) => [
      baru,
      ...ikut,
      ...prev.filter((x) => !(x.jenisRekap === jenis && x.nomor === baru.nomor) && !ikut.some((y) => y.jenisRekap === x.jenisRekap && y.nomor === x.nomor)),
    ]);
    tambahLog(r.aktivitas);
    return baru;
  };

  // Tanpa toast: galatnya ditampilkan di form Sahkan
  const cekAnggaran = useCallback<StoreValue["cekAnggaran"]>(async (ids) => {
    const { data, error } = await supabase().rpc("cek_anggaran_pengesahan", { p_ids: ids });
    if (error) return { ok: false, pesan: pesanGalat(error) };
    return { ok: true, data: (data ?? []) as AnggaranMak[] };
  }, []);

  const simpanTarget: StoreValue["simpanTarget"] = async (tahun, baris) => {
    if (!wajib("target.kelola", "mengisi target penarikan dana")) return null;
    const r = await rpc<{ berubah: number; aktivitas: Aktivitas[] }>("simpan_target_penarikan", {
      p_tahun: tahun,
      p_baris: baris.map((t) => ({ dana: t.dana, jenis: t.jenis, bulan: String(t.bulan), nilai: String(Math.max(0, Math.round(t.nilai))) })),
    });
    if (!r) return null;
    tambahLog(r.aktivitas);
    await segarkan.target().catch((e) => toast(pesanGalat(e)));
    return { berubah: r.berubah };
  };

  const muatPokTahun = useCallback<StoreValue["muatPokTahun"]>(
    async (tahun, lempar) => {
      try {
        return await muatPok(supabase(), tahun);
      } catch (e) {
        if (lempar) throw e;
        toast(`FA Detail TA ${tahun} gagal dimuat: ${pesanGalat(e as Error)}`);
        return null;
      }
    },
    [toast],
  );

  const muatPaguTarget = useCallback<StoreValue["muatPaguTarget"]>(async (tahun) => {
    const { data, error } = await supabase().rpc("pagu_per_jenis", { p_tahun: tahun });
    if (error) throw new Error(pesanGalat(error));
    return data ? paguDariRpc(data as Parameters<typeof paguDariRpc>[0]) : null;
  }, []);

  const muatRealisasiFa = useCallback<StoreValue["muatRealisasiFa"]>(async () => {
    const { data, error } = await supabase().rpc("realisasi_fa_detail");
    if (error) throw new Error(pesanGalat(error));
    return (data ?? []) as RealisasiFa[];
  }, []);
  const muatRealisasiRentang = useCallback<StoreValue["muatRealisasiRentang"]>(async (tahun, { dari, sampai }) => {
    const { data, error } = await supabase().rpc("realisasi_rentang", { p_tahun: tahun, p_dari: dari, p_sampai: sampai });
    if (error) throw new Error(pesanGalat(error));
    return data as RealisasiRentang;
  }, []);

  const simpanBlokir: StoreValue["simpanBlokir"] = async (b) => {
    if (!wajib("target.kelola", "mengisi blokir anggaran")) return null;
    const r = await rpc<{ berubah: boolean; aktivitas: Aktivitas[] }>("simpan_blokir_manual", {
      p_tahun: b.tahun,
      p_kode_mak: b.kodeMak,
      p_no_item: b.noItem,
      p_nilai: Math.max(0, Math.round(b.nilai)),
      p_keterangan: b.keterangan.trim(),
    });
    if (!r) return null;
    tambahLog(r.aktivitas);
    await segarkan.blokir().catch((e) => toast(pesanGalat(e)));
    return { berubah: r.berubah };
  };

  const hapusBlokir: StoreValue["hapusBlokir"] = async (tahun, kodeMak, noItem) => {
    if (!wajib("target.kelola", "menghapus blokir anggaran")) return false;
    const r = await rpc<{ aktivitas: Aktivitas[] }>("hapus_blokir_manual", { p_tahun: tahun, p_kode_mak: kodeMak, p_no_item: noItem });
    if (!r) return false;
    tambahLog(r.aktivitas);
    await segarkan.blokir().catch((e) => toast(pesanGalat(e)));
    return true;
  };

  const simpanPajak: StoreValue["simpanPajak"] = async (id, isi) => {
    if (!wajib("pajak.kelola", "mengatur pajak belanja")) return false;
    const r = await rpc<{ aktivitas: Aktivitas[] }>("simpan_pajak", { p_id: id, p_data: isi });
    if (!r) return false;
    tambahLog(r.aktivitas);
    await segarkan.pajak().catch((e) => toast(pesanGalat(e)));
    return true;
  };

  type BalasanDokumen = { pengajuan: Kegiatan[]; aktivitas: Aktivitas[] };
  const terimaDokumen = (r: BalasanDokumen) => {
    r.pengajuan.forEach((k) => pasangKegiatan(rapikanKegiatan(k)));
    tambahLog(r.aktivitas);
    return r.pengajuan.length;
  };
  const tandaiSetor: StoreValue["tandaiSetor"] = async (ids, setor) => {
    if (!wajib("dokumen.validasi", "memeriksa dokumen asli")) return false;
    const r = await rpc<BalasanDokumen>("tandai_dokumen_setor", { p_ids: ids, p_tanggal: setor?.tanggal || null, p_penyetor: setor?.penyetor.trim() || null });
    return r ? terimaDokumen(r) > 0 : false;
  };
  const validasiDokumen: StoreValue["validasiDokumen"] = async (isi, setor) => {
    if (!wajib("dokumen.validasi", "memvalidasi dokumen asli")) return 0;
    const r = await rpc<BalasanDokumen>("validasi_dokumen", {
      p_data: isi.map(({ id, nilai, noDokumen }) => ({ id, nilai, noDokumen })),
      p_tanggal: setor?.tanggal || null,
      p_penyetor: setor?.penyetor.trim() || null,
    });
    return r ? terimaDokumen(r) : 0;
  };

  const validasiPajak: StoreValue["validasiPajak"] = async (isi) => {
    if (!wajib("pajak.kelola", "memvalidasi pajak belanja")) return 0;
    const r = await rpc<{ pengajuan: Kegiatan[]; aktivitas: Aktivitas[] }>("validasi_pajak", { p_data: isi });
    if (!r) return 0;
    // potongannya dimuat lebih dulu supaya nettonya sudah benar begitu kegiatannya pindah tabel
    await segarkan.pajak().catch((e) => toast(pesanGalat(e)));
    r.pengajuan.forEach((k) => pasangKegiatan(rapikanKegiatan(k)));
    tambahLog(r.aktivitas);
    return r.pengajuan.length;
  };

  const pasangRekapPajak = (r: RekapPajak) => setRekapPajak((prev) => [r, ...prev.filter((x) => x.nomor !== r.nomor)].sort((a, b) => b.nomor.localeCompare(a.nomor)));
  /** rekap yang isinya berkurang; null = sudah tidak berisi lagi, jadi ikut hilang */
  const perbaruiRekapPajak = (nomor: string, r: RekapPajak | null) =>
    r ? pasangRekapPajak(rapikanRekapPajak(r)) : setRekapPajak((prev) => prev.filter((x) => x.nomor !== nomor));
  const buatRekapPajak: StoreValue["buatRekapPajak"] = async (ids, total, isian) => {
    if (!wajib("pajak.kelola", "membayar pajak belanja")) return null;
    const r = await rpc<{ rekap: RekapPajak; pengajuan: Kegiatan[]; aktivitas: Aktivitas[] }>("buat_rekap_pajak", {
      p_ids: ids,
      p_total: total,
      p_tanggal: isian.tanggal,
      p_referensi: isian.referensi.trim() || null,
      p_catatan: isian.catatan.trim() || null,
    });
    if (!r) return null;
    const baru = rapikanRekapPajak(r.rekap);
    pasangRekapPajak(baru);
    r.pengajuan.forEach((k) => pasangKegiatan(rapikanKegiatan(k)));
    tambahLog(r.aktivitas);
    return baru;
  };
  const ubahRekapPajak: StoreValue["ubahRekapPajak"] = async (nomor, isian) => {
    if (!wajib("pajak.kelola", "mengubah rekap pajak")) return false;
    const r = await rpc<{ rekap: RekapPajak; aktivitas: Aktivitas[] }>("ubah_rekap_pajak", {
      p_nomor: nomor,
      p_tanggal: isian.tanggal,
      p_referensi: isian.referensi.trim() || null,
      p_catatan: isian.catatan.trim() || null,
    });
    if (!r) return false;
    pasangRekapPajak(rapikanRekapPajak(r.rekap));
    tambahLog(r.aktivitas);
    return true;
  };
  const batalBayarPajak: StoreValue["batalBayarPajak"] = async (nomor, id, alasan) => {
    if (!wajib("pajak.kelola", "membatalkan bayar pajak")) return false;
    const r = await rpc<{ pengajuan: Kegiatan; rekap: RekapPajak | null; aktivitas: Aktivitas[] }>("batal_bayar_pajak", {
      p_nomor: nomor,
      p_id: id,
      p_alasan: alasan.trim() || null,
    });
    if (!r) return false;
    perbaruiRekapPajak(nomor, r.rekap);
    pasangKegiatan(rapikanKegiatan(r.pengajuan));
    tambahLog(r.aktivitas);
    return true;
  };

  /* ---------- Pengajuan perubahan ---------- */
  const ajukanPerubahan: StoreValue["ajukanPerubahan"] = async (id, alasan) => {
    const r = await rpc<{ pengajuan: Kegiatan; aktivitas: Aktivitas[] }>("ajukan_perubahan", { p_id: id, p_alasan: alasan.trim() });
    if (!r) return null;
    const k = rapikanKegiatan(r.pengajuan);
    pasangKegiatan(k);
    tambahLog(r.aktivitas);
    return k;
  };

  const bukaPerubahan: StoreValue["bukaPerubahan"] = async (id, tahap) => {
    const r = await rpc<{
      pengajuan?: Kegiatan;
      /** Validasi dibuka: dokumen belanjanya ditarik, paketnya kembali ke Belanja */
      pengajuanDihapus?: string;
      paket?: Paket;
      /** rekap yang isinya berkurang; `rekap` kosong = rekapnya ikut hilang karena tidak berisi lagi */
      rekap: ({ jenis: JenisRekap; nomor: string; rekap: Rekap | null } | { jenis: "pajak"; nomor: string; rekap: RekapPajak | null })[];
      aktivitas: Aktivitas[];
    }>("buka_perubahan", { p_id: id, p_tahap: tahap });
    if (!r) return null;
    setRekap((prev) =>
      prev.flatMap((x) => {
        const baru = r.rekap.find((y) => y.jenis === x.jenisRekap && y.nomor === x.nomor);
        return !baru ? [x] : baru.rekap ? [rapikanRekap(baru.rekap as Rekap)] : [];
      }),
    );
    for (const x of r.rekap) if (x.jenis === "pajak") perbaruiRekapPajak(x.nomor, x.rekap);
    if (r.pengajuanDihapus) setKegiatan((prev) => prev.filter((x) => x.id !== r.pengajuanDihapus));
    if (r.paket) pasangPaket(rapikanPaket(r.paket));
    const k = r.pengajuan && rapikanKegiatan(r.pengajuan);
    if (k) pasangKegiatan(k);
    tambahLog(r.aktivitas);
    if (tahap === "Pajak") segarkan.pajak().catch(() => {});
    return { kegiatan: k };
  };

  const tutupPerubahan: StoreValue["tutupPerubahan"] = async (id, alasan) => {
    const r = await rpc<{ pengajuan: Kegiatan; aktivitas: Aktivitas[] }>("tutup_perubahan", { p_id: id, p_alasan: alasan.trim() });
    if (!r) return false;
    pasangKegiatan(rapikanKegiatan(r.pengajuan));
    tambahLog(r.aktivitas);
    return true;
  };

  /* ---------- Pengadaan ---------- */
  const pasangPaket = (p: Paket) =>
    setPaket((prev) => {
      const i = prev.findIndex((x) => x.id === p.id);
      if (i < 0) return [p, ...prev];
      const salin = prev.slice();
      salin[i] = p;
      return salin;
    });
  type BalasanPaket = { paket: Paket; berubah?: number; aktivitas: Aktivitas[]; pengajuan?: Kegiatan; penyedia?: boolean; ikut?: { kolom: string; ke: string }[] };
  const terimaPaket = (r: BalasanPaket | null): HasilPaket => {
    if (!r) return null;
    const p = rapikanPaket(r.paket);
    pasangPaket(p);
    if (r.pengajuan) pasangKegiatan(rapikanKegiatan(r.pengajuan));
    if (r.penyedia) segarkan.referensi().catch(() => {});
    tambahLog(r.aktivitas);
    return { paket: p, berubah: r.berubah ?? 1, ikut: r.ikut?.length ? ` · ikut disesuaikan: ${r.ikut.map((x) => `${x.kolom.toLowerCase()} ${x.ke}`).join(", ")}` : "" };
  };
  /** Tahap yang dokumen sesudahnya sudah tersimpan diubah lewat fungsi yang memeriksa ulang semuanya; selain itu fungsi tahapnya sendiri */
  const simpanTahap = (fungsi: string, id: string | null, tahap: number, data: object, args: Record<string, unknown> = {}) =>
    id && (paket.find((x) => x.id === id)?.tahap ?? 0) > tahap
      ? rpc<BalasanPaket>("ubah_tahap_paket", { p_id: id, p_ubah: { [tahap]: data } })
      : rpc<BalasanPaket>(fungsi, { p_id: id, ...args, p_data: data });

  const terimaNota = async (data: IsianNotaDinas, r: BalasanPaket | null) => {
    if (r) await segarkanAkun(data);
    return terimaPaket(r);
  };
  const simpanNotaDinas: StoreValue["simpanNotaDinas"] = async (id, data) => {
    if (!wajib("pengadaan.ppk", "menerbitkan nota dinas pengadaan")) return null;
    return terimaNota(data, await simpanTahap("simpan_nota_dinas", id, 1, data));
  };
  const simpanPesanan: StoreValue["simpanPesanan"] = async (id, data) => {
    if (!wajib("pengadaan.pp", "menerbitkan surat pesanan")) return null;
    return terimaPaket(await simpanTahap("simpan_pesanan", id, 2, data));
  };
  const simpanPembelian: StoreValue["simpanPembelian"] = async (id, data) => {
    if (!wajib("pengadaan.pp", "mencatat nota pembelian")) return null;
    return terimaPaket(await simpanTahap("simpan_pembelian", id, 3, data));
  };
  const simpanKwitansi: StoreValue["simpanKwitansi"] = async (id, data) => {
    if (!wajib("pengadaan.ppk", "menerbitkan kwitansi")) return null;
    return terimaPaket(await rpc<BalasanPaket>("simpan_kwitansi", { p_id: id, p_data: data }));
  };
  const simpanNdKontrak: StoreValue["simpanNdKontrak"] = async (id, data) => {
    if (!wajib("pengadaan.ppk", "menerbitkan nota dinas pengadaan")) return null;
    return terimaNota(data, await simpanTahap("simpan_nota_dinas_kontrak", id, 1, data));
  };
  const simpanTahapKontrak: StoreValue["simpanTahapKontrak"] = async (id, tahap, data) => {
    if (!wajib(tahap >= 5 ? "pengadaan.ppk" : "pengadaan.pp", "menjalankan tahap ini")) return null;
    return terimaPaket(await simpanTahap("simpan_tahap_kontrak", id, tahap, data, { p_tahap: tahap }));
  };
  const simpanBarisBelanja: StoreValue["simpanBarisBelanja"] = async (id, isian) => {
    if (!wajib("pengadaan.ppk", "mencatat belanja satu baris") || !wajib("pengadaan.pp", "mencatat belanja satu baris")) return false;
    const r = await rpc<{ baris: Record<string, unknown>; aktivitas: Aktivitas[] }>("simpan_baris_belanja", {
      p_id: id,
      p_data: { pekerjaan: isian.pekerjaan, dana: isian.dana, alur: isian.alur, tanggal: isian.tanggal, isian },
    });
    if (!r) return false;
    const b = keBarisBelanja(r.baris);
    setBarisBelanja((prev) => (prev.some((y) => y.id === b.id) ? prev.map((y) => (y.id === b.id ? b : y)) : [b, ...prev]));
    tambahLog(r.aktivitas);
    return true;
  };
  const hapusBarisBelanja: StoreValue["hapusBarisBelanja"] = async (id) => {
    const r = await rpc<{ aktivitas: Aktivitas[] }>("hapus_baris_belanja", { p_id: id });
    if (!r) return false;
    setBarisBelanja((prev) => prev.filter((b) => b.id !== id));
    tambahLog(r.aktivitas);
    return true;
  };
  const terbitkanBelanja: StoreValue["terbitkanBelanja"] = async (alur, tahap, idBaris) => {
    if (!wajib("pengadaan.ppk", "mencatat belanja satu baris") || !wajib("pengadaan.pp", "mencatat belanja satu baris")) return null;
    const r = await rpc<BalasanPaket>("terbitkan_belanja", { p_alur: alur, p_tahap: tahap, p_baris: idBaris ?? null });
    if (r && idBaris) setBarisBelanja((prev) => prev.filter((b) => b.id !== idBaris));
    return terimaNota(tahap[0] as unknown as IsianNotaDinas, r);
  };
  const lanjutkanBelanja: StoreValue["lanjutkanBelanja"] = async (id, dari, tahap, ubah = {}) => {
    if (!wajib("pengadaan.ppk", "mencatat belanja satu baris") || !wajib("pengadaan.pp", "mencatat belanja satu baris")) return null;
    if (!Object.keys(ubah).length) return terimaPaket(await rpc<BalasanPaket>("lanjutkan_belanja", { p_id: id, p_dari: dari, p_tahap: tahap }));
    return terimaPaket(await rpc<BalasanPaket>("ubah_tahap_paket", { p_id: id, p_ubah: ubah, ...(tahap.length ? { p_dari: dari, p_lanjut: tahap } : {}) }));
  };
  const simpanPengaturanDokumen: StoreValue["simpanPengaturanDokumen"] = async (tahun, data) => {
    if (!wajib("referensi.kelola", "mengubah data KPA & DIPA")) return null;
    const r = await rpc<{ berubah: number; pengaturan: Record<string, unknown> | null; aktivitas: Aktivitas[] }>("simpan_pengaturan_dokumen", { p_tahun: tahun, p_data: data });
    if (!r) return null;
    if (r.pengaturan) {
      const baru = kePengaturan(r.pengaturan);
      setPengaturanDokumen((prev) => [baru, ...prev.filter((x) => x.tahun !== baru.tahun)].sort((a, b) => b.tahun - a.tahun));
    }
    tambahLog(r.aktivitas);
    return { berubah: r.berubah };
  };
  const batalTahapPaket: StoreValue["batalTahapPaket"] = async (id, alasan) => {
    const r = await rpc<{ paket: Paket; aktivitas: Aktivitas[] }>("batal_tahap_paket", { p_id: id, p_alasan: alasan.trim() });
    if (!r) return null;
    const p = rapikanPaket(r.paket);
    pasangPaket(p);
    tambahLog(r.aktivitas);
    return p;
  };
  const hapusPaket: StoreValue["hapusPaket"] = async (id, alasan) => {
    if (!wajib("pengadaan.ppk", "menghapus paket pengadaan")) return false;
    const r = await rpc<{ aktivitas: Aktivitas[] }>("hapus_paket", { p_id: id, p_alasan: alasan.trim() });
    if (!r) return false;
    setPaket((prev) => prev.filter((x) => x.id !== id));
    tambahLog(r.aktivitas);
    return true;
  };
  const validasiPaket: StoreValue["validasiPaket"] = async (ids) => {
    if (!wajib("pengadaan.validasi", "memvalidasi dokumen")) return null;
    const r = await rpc<{ paket: Paket[]; pengajuan: Kegiatan[]; aktivitas: Aktivitas[] }>("validasi_paket", { p_ids: ids });
    if (!r) return null;
    const xs = r.paket.map(rapikanPaket);
    xs.forEach(pasangPaket);
    r.pengajuan.forEach((k) => pasangKegiatan(rapikanKegiatan(k)));
    tambahLog(r.aktivitas);
    return { paket: xs, masuk: r.pengajuan.length };
  };
  const kembalikanPaket: StoreValue["kembalikanPaket"] = async (id, catatan) => {
    if (!wajib("pengadaan.validasi", "mengembalikan dokumen")) return false;
    const r = await rpc<{ paket: Paket; aktivitas: Aktivitas[] }>("kembalikan_paket", { p_id: id, p_catatan: catatan.trim() });
    if (!r) return false;
    pasangPaket(rapikanPaket(r.paket));
    tambahLog(r.aktivitas);
    return true;
  };
  const catatCetakPaket: StoreValue["catatCetakPaket"] = (p, dokumen) => {
    void rpc<Aktivitas>("catat_aktivitas", {
      p_jenis: "Cetak",
      p_aksi: "mencetak dokumen pengadaan",
      p_objek_id: p.id,
      p_objek_label: p.pekerjaan,
      p_catatan: dokumen.join(", "),
    }).then((a) => a && tambahLog([a]));
  };
  const simpanDataPejabat: StoreValue["simpanDataPejabat"] = async (id, data) => {
    const r = await rpc<{ berubah: number; pengguna: Parameters<typeof kePengguna>[0]; aktivitas: Aktivitas[] }>("simpan_data_pejabat", { p_id: id, p_data: data });
    if (!r) return null;
    const u = kePengguna(r.pengguna);
    pasangPengguna(u);
    if (u.id === profilRef.current?.id) setProfil(u);
    tambahLog(r.aktivitas);
    return { berubah: r.berubah };
  };

  /* ---------- Pengguna (API server: butuh kunci rahasia Supabase) ---------- */
  const kirimApi = async <T,>(
    path: string,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    body?: unknown,
  ): Promise<{ ok: true; data: T } | { ok: false; pesan: string }> => {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, pesan: "Sesi berakhir. Silakan masuk kembali." };
    try {
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as T & { pesan?: string };
      if (!res.ok) return { ok: false, pesan: json.pesan ?? `Permintaan gagal (${res.status})` };
      return { ok: true, data: json };
    } catch (e) {
      return { ok: false, pesan: pesanGalat(e as Error) };
    }
  };
  const api = async <T,>(path: string, method: "GET" | "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T | null> => {
    const r = await kirimApi<T>(path, method, body);
    if (!r.ok) {
      toast(r.pesan);
      return null;
    }
    return r.data;
  };
  const pasangPengguna = (u: Pengguna) =>
    setPengguna((prev) => (prev.some((x) => x.id === u.id) ? prev.map((x) => (x.id === u.id ? u : x)) : [...prev, u]));

  const tambahPengguna: StoreValue["tambahPengguna"] = async (p) => {
    if (!wajib("pengguna.kelola", "mengelola pengguna")) return null;
    const r = await api<{ pengguna: Pengguna; aktivitas: Aktivitas[] }>("/api/pengguna", "POST", p);
    if (!r) return null;
    pasangPengguna(r.pengguna);
    tambahLog(r.aktivitas);
    return r.pengguna;
  };

  const ubahPengguna: StoreValue["ubahPengguna"] = async (id, data) => {
    if (!wajib("pengguna.kelola", "mengelola pengguna")) return false;
    const r = await api<{ pengguna: Pengguna; aktivitas: Aktivitas[] }>(`/api/pengguna/${id}`, "PATCH", data);
    if (!r) return false;
    pasangPengguna(r.pengguna);
    tambahLog(r.aktivitas);
    return true;
  };

  const toggleAktifPengguna: StoreValue["toggleAktifPengguna"] = async (id) => {
    const u = pengguna.find((x) => x.id === id);
    if (!u) return false;
    return ubahPengguna(id, { nama: u.nama, email: u.email, peran: u.peran, aktif: !u.aktif });
  };

  const hapusPengguna: StoreValue["hapusPengguna"] = async (id) => {
    if (!wajib("pengguna.kelola", "mengelola pengguna")) return false;
    const r = await api<{ aktivitas: Aktivitas[] }>(`/api/pengguna/${id}`, "DELETE");
    if (!r) return false;
    setPengguna((prev) => prev.map((x) => (x.id === id ? { ...x, aktif: false, dihapus: true } : x)));
    tambahLog(r.aktivitas);
    return true;
  };

  const aturUlangSandi: StoreValue["aturUlangSandi"] = async (id, opsi) => {
    if (!wajib("pengguna.kelola", "mengelola pengguna")) return null;
    const r = await api<{ sandi: string; tersimpan: boolean; aktivitas: Aktivitas[] }>(`/api/pengguna/${id}/sandi`, "POST", opsi);
    if (!r) return null;
    tambahLog(r.aktivitas);
    return { sandi: r.sandi, tersimpan: r.tersimpan };
  };

  const muatStatusSandi: StoreValue["muatStatusSandi"] = async () => {
    if (!boleh("pengguna.kelola")) return null;
    const r = await kirimApi<{ status: StatusSandi[] }>("/api/pengguna/sandi", "GET");
    return r.ok ? r.data.status : null;
  };

  const lihatSandi: StoreValue["lihatSandi"] = async (id) => {
    if (!boleh("pengguna.kelola")) return { ok: false, pesan: "Hanya Administrator yang dapat melihat kata sandi" };
    const r = await kirimApi<{ sandi: string; diaturPada: string | null; olehPengguna: boolean; aktivitas: Aktivitas[] }>(
      `/api/pengguna/${id}/sandi`,
      "GET",
    );
    if (!r.ok) return r;
    tambahLog(r.data.aktivitas);
    return { ok: true, sandi: r.data.sandi, diaturPada: r.data.diaturPada, olehPengguna: r.data.olehPengguna };
  };

  /* ---------- Referensi ---------- */
  /** Pegawai & narasumber juga dikelola bendahara & Operator Pencairan; referensi lain hanya Administrator */
  const adalahOrang = (jenis: JenisReferensi) => jenis === "pegawai" || jenis === "narasumber";
  const izinReferensi = (jenis: JenisReferensi) => (adalahOrang(jenis) ? "referensi.penerima" : "referensi.kelola");
  const simpanReferensi: StoreValue["simpanReferensi"] = async (jenis, data, kode) => {
    if (!wajib(izinReferensi(jenis), "mengubah referensi")) return false;
    const r = await rpc<{ berubah: number; aktivitas: Aktivitas[] }>("simpan_referensi", { p_jenis: jenis, p_data: data, p_kode: kode ?? null });
    if (!r) return false;
    tambahLog(r.aktivitas);
    await segarkan.referensi().catch((e) => toast(pesanGalat(e)));
    if ((jenis === "penyedia" || adalahOrang(jenis)) && kode) segarkan.kegiatan().catch(() => {});
    if (adalahOrang(jenis) && kode) segarkan.pajak().catch(() => {});
    return true;
  };

  const imporReferensi: StoreValue["imporReferensi"] = async (jenis, baris) => {
    if (!wajib(izinReferensi(jenis), "mengimpor referensi")) return null;
    const r = await rpc<{ ditambah: number; dilewati: string[]; gagal: { baris: number | null; pesan: string }[]; aktivitas: Aktivitas[] }>(
      "impor_referensi",
      { p_jenis: jenis, p_baris: baris },
    );
    if (!r) return null;
    tambahLog(r.aktivitas);
    await segarkan.referensi().catch((e) => toast(pesanGalat(e)));
    return { ditambah: r.ditambah, dilewati: r.dilewati, gagal: r.gagal };
  };

  const hapusReferensi: StoreValue["hapusReferensi"] = async (jenis, kode) => {
    if (!wajib(izinReferensi(jenis), "menghapus referensi")) return false;
    const r = await rpc<{ aktivitas: Aktivitas[] }>("hapus_referensi", { p_jenis: jenis, p_kode: kode });
    if (!r) return false;
    tambahLog(r.aktivitas);
    await segarkan.referensi().catch((e) => toast(pesanGalat(e)));
    return true;
  };

  /* ---------- POK Detail ---------- */
  // Blokir manual menggantikan Lock Pagu detailnya → pagu/blokir/sisa di seluruh aplikasi memakai blokir efektif
  const dataPok = useMemo(() => (dataPokFa ? terapkanBlokir(dataPokFa, blokir) : null), [dataPokFa, blokir]);
  const daftarMak = useMemo(() => (dataPok ? susunDaftarMak(dataPok) : []), [dataPok]);
  const nomorDipakai = useMemo(() => [...nomorPaket(paket), ...nomorMenunggu(barisBelanja), ...nomorLangsung(kegiatan)], [paket, barisBelanja, kegiatan]);
  const petaMak = useMemo(() => new Map(daftarMak.map((m) => [m.kode, m])), [daftarMak]);
  const barisPok = useMemo(() => (dataPok ? susunBarisPok(dataPok, daftarMak) : []), [dataPok, daftarMak]);
  const cariMak = useCallback((kode: string) => petaMak.get(kode), [petaMak]);

  const terapkanPok: StoreValue["terapkanPok"] = async (data, file) => {
    if (!wajib("pok.unggah", "mengunggah FA Detail")) return false;
    const sb = supabase();
    // File asli disimpan di Storage (bucket privat "fa-detail") sebagai arsip
    let path: string | null = null;
    let arsipGagal = false;
    if (file) {
      const tahun = data.sumber.periode.match(/(\d{4})\s*$/)?.[1] ?? String(new Date().getFullYear());
      const cap = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
      path = `${tahun}/${cap}-${Math.random().toString(36).slice(2, 8)}.xlsx`;
      const up = await sb.storage.from("fa-detail").upload(path, file, {
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        upsert: false,
      });
      if (up.error) {
        path = null;
        arsipGagal = true;
      }
    }
    const r = await rpc<{ unggahan: number; aktivitas: Aktivitas[]; berkas_lama?: string[] }>("terapkan_pok", {
      p_data: { sumber: { file: data.sumber.file, periode: data.sumber.periode, satker: data.sumber.satker }, uraian: data.uraian, akun: data.akun, mak: data.mak, item: data.item },
      p_file_nama: data.sumber.file,
      p_file_path: path,
    });
    if (!r) {
      if (path) await sb.storage.from("fa-detail").remove([path]);
      return false;
    }
    tambahLog(r.aktivitas);
    setVersiPok((v) => v + 1);
    // Unggahan lama di bulan yang sama sudah ditimpa di database; berkas Excel-nya ikut dihapus.
    // Bila penghapusan ini terputus, database melaporkannya lagi pada unggahan berikutnya.
    const lama = r.berkas_lama ?? [];
    await Promise.allSettled([segarkan.pok(), segarkan.referensi(), ...(lama.length ? [sb.storage.from("fa-detail").remove(lama)] : [])]);
    if (arsipGagal) toast("Data FA Detail tersimpan, tetapi file aslinya gagal diarsipkan di Storage");
    return true;
  };

  const value: StoreValue = {
    kegiatan,
    rekap,
    pengguna,
    referensi,
    versiAktivitas,
    cariAktivitas,
    ringkasanAktivitas,
    pantauAktivitas,
    paket,
    target,
    simpanTarget,
    muatPaguTarget,
    muatRealisasiFa,
    muatRealisasiRentang,
    siap,
    terkonfigurasi: supabaseTerkonfigurasi,
    sudahMasuk,
    memuat,
    penggunaAktif,
    wajibGantiSandi: wajibGanti,
    masuk,
    keluar,
    keluarOtomatis,
    gantiSandi,
    boleh,
    punyaIzin,
    tahunTerkunci,
    bolehBuka,
    muatUlang: muatSemua,
    catatCetak,
    jejakDokumen,
    penerimaDokumen,
    tambahKegiatan,
    editKegiatan,
    hapusKegiatan,
    izinUbah,
    buatRekap,
    cekAnggaran,
    ajukanPerubahan,
    bukaPerubahan,
    tutupPerubahan,
    simpanNdKontrak,
    simpanTahapKontrak,
    pengaturanDokumen,
    simpanPengaturanDokumen,
    simpanNotaDinas,
    simpanPesanan,
    simpanPembelian,
    simpanKwitansi,
    batalTahapPaket,
    barisBelanja,
    nomorDipakai,
    simpanBarisBelanja,
    hapusBarisBelanja,
    terbitkanBelanja,
    lanjutkanBelanja,
    hapusPaket,
    validasiPaket,
    kembalikanPaket,
    catatCetakPaket,
    simpanDataPejabat,
    tambahPengguna,
    ubahPengguna,
    toggleAktifPengguna,
    hapusPengguna,
    aturUlangSandi,
    muatStatusSandi,
    lihatSandi,
    simpanReferensi,
    hapusReferensi,
    imporReferensi,
    dataPok,
    dataPokFa,
    muatPokTahun,
    blokir,
    simpanBlokir,
    hapusBlokir,
    pajakBelanja,
    aturanPajak,
    pph21Honor,
    tandaiSetor,
    validasiDokumen,
    simpanPajak,
    validasiPajak,
    rekapPajak,
    buatRekapPajak,
    ubahRekapPajak,
    batalBayarPajak,
    daftarMak,
    barisPok,
    cariMak,
    terapkanPok,
    namaUnit,
    namaAkun,
    infoPengguna,
    danaAktif,
    tabelPerencanaan,
    pilihTabelPerencanaan: setTabelPerencanaan,
    pilihDana,
    tahunAktif,
    pilihTahun,
    versiPok,
    toast,
  };

  return (
    <StoreContext.Provider value={value}>
      {children}
      {sudahMasuk && <KeluarOtomatis onHabis={keluarKarenaDiam} />}
      {pesan && (
        <div className="toast" role="status" aria-live="polite">
          {pesan}
        </div>
      )}
    </StoreContext.Provider>
  );
}
