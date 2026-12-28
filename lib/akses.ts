/**
 * HAK AKSES PER PERAN (otorisasi)
 * --------------------------------
 * Satu-satunya tempat untuk mengatur siapa boleh membuka modul apa dan melakukan aksi apa.
 * Ubah tabel AKSES di bawah bila pembagian tugas di PIP Makassar berbeda.
 *
 * Alur dokumen & pelakunya (pengguna hanya dibedakan menurut peran, tidak terikat unit kerja):
 *   PPK RM / PPK BLU    : Pengadaan — Nota Dinas & HPS, lalu Kwitansi, BAP & BAST     (→ Belum dicairkan) — boleh banyak akun;
 *                         dibatasi per sumber dana (PPK RM hanya paket RM, PPK BLU hanya paket BLU): tabel dana lain bisa dibuka
 *                         tetapi hanya untuk dilihat & dicetak (danaPeran di lib/data.ts; berlaku juga untuk Pejabat Pengadaan)
 *   Pejabat Pengadaan RM / BLU : Pengadaan — Surat Pesanan ke penyedia & Nota Pembelian, sesuai sumber dana — boleh banyak akun
 *                         Kontrak (SPK) — Undangan, Penawaran, Evaluasi & BAHPL; PPK: Nota Dinas, SPK, Serah Terima, Pembayaran
 *   Operator Pengadaan  : mencatat belanja Kwitansi & Kontrak, unit kerja mana pun   (→ Belum dicairkan) — boleh banyak akun
 *   Bendahara Pengeluaran & Bendahara Pengeluaran Pembantu : mencairkan dan mengesahkan                — boleh banyak akun
 *   Operator Pencairan  : (membantu bendahara) mencentang belanja di Daftar Pencairan → Cairkan    (→ Dicairkan)       — satu akun aktif
 *                         Bendahara & Operator Pencairan tidak dibatasi sumber dana.
 *                         Ketiganya juga mencatat honorarium, gaji, remunerasi & perjadin langsung di menu Pencairan (tanpa pengadaan)
 *   Operator Pengesahan : (membantu bendahara) mencentang belanja yang sudah dicairkan → Sahkan    (→ Disahkan)        — satu akun aktif
 *   Manajemen           : memantau seluruh modul (mis. KPA & PPSPM bila ingin ikut melihat)
 *   Perencanaan         : target penarikan dana per jenis belanja per bulan (Hal. III DIPA) & unggah FA Detail SAKTI
 *   Administrator       : kelola pengguna & referensi; boleh menjalankan semua tahap
 *
 * Login memakai Supabase Auth. Izin aksi yang SAMA juga tersimpan di database (tabel izin_peran)
 * dan diperiksa oleh Row Level Security serta fungsi RPC — tampilan hanya mengikuti.
 * Bila mengubah pembagian izin, ubah tabel izin_peran di database DAN tabel AKSES di bawah.
 */
import type { Peran } from "./types";

export type Modul = "dashboard" | "perencanaan" | "pengadaan" | "kontrak" | "belanja" | "aktivitas" | "pencairan" | "pengesahan" | "referensi" | "pengguna";

export type Izin =
  /** mencatat dokumen belanja Kwitansi & Kontrak; ubah & hapus dokumen catatan sendiri selama belum dicairkan */
  | "belanja.buat"
  /** mencatat honorarium, gaji, remunerasi & perjadin langsung dari menu Pencairan, tanpa paket pengadaan (hanya keempat jenis itu) */
  | "belanja.langsung"
  /** melihat semua dokumen belanja (saat ini dimiliki semua peran) */
  | "belanja.lihatSemua"
  /** mencentang belanja lalu membuat / membatalkan rekap pencairan */
  | "pencairan.rekap"
  /** mencentang belanja yang sudah dicairkan lalu membuat / membatalkan rekap pengesahan */
  | "pengesahan.sahkan"
  /** menambah data referensi */
  | "referensi.kelola"
  /** menambah, mengubah, menonaktifkan, menghapus pengguna */
  | "pengguna.kelola"
  /** melihat seluruh riwayat aktivitas (tanpa izin ini: aktivitas sendiri & aktivitas dokumen belanja) */
  | "aktivitas.semua"
  /** mengunggah FA Detail SAKTI untuk memperbarui Kertas Kerja POK */
  | "pok.unggah"
  /** mengisi target penarikan dana per jenis belanja per bulan (Halaman III DIPA) */
  | "target.kelola"
  /** Pengadaan sebagai PPK: Nota Dinas & HPS, lalu Kwitansi, BAP & BAST (masuk Daftar Pencairan) */
  | "pengadaan.ppk"
  /** Pengadaan sebagai Pejabat Pengadaan: Surat Pesanan ke penyedia & Nota Pembelian */
  | "pengadaan.pp";

interface AturanPeran {
  modul: Modul[];
  izin: Izin[];
  /** ringkasan tugas, tampil di halaman login */
  tugas: string;
}

export const AKSES: Record<Peran, AturanPeran> = {
  Administrator: {
    modul: ["dashboard", "perencanaan", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi", "pengguna"],
    izin: [
      "belanja.buat",
      "belanja.langsung",
      "belanja.lihatSemua",
      "pencairan.rekap",
      "pengesahan.sahkan",
      "aktivitas.semua",
      "referensi.kelola",
      "pengguna.kelola",
      "pok.unggah",
      "target.kelola",
      "pengadaan.ppk",
      "pengadaan.pp",
    ],
    tugas: "Kelola pengguna & referensi; boleh menjalankan pengadaan, mencatat, mencairkan, dan mengesahkan",
  },
  Perencanaan: {
    modul: ["dashboard", "perencanaan", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pok.unggah", "target.kelola"],
    tugas: "Isi target penarikan dana per jenis belanja per bulan (Hal. III DIPA) dan unggah FA Detail SAKTI",
  },
  "Operator Pengadaan": {
    modul: ["dashboard", "perencanaan", "pengadaan", "kontrak", "belanja", "aktivitas", "referensi"],
    izin: ["belanja.buat", "belanja.lihatSemua", "pok.unggah"],
    tugas: "Catat belanja Kwitansi & Kontrak kebutuhan unit kerja; unggah FA Detail",
  },
  "Operator Pencairan": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.langsung", "belanja.lihatSemua", "pencairan.rekap", "aktivitas.semua"],
    tugas: "Catat honorarium, gaji, remunerasi & perjadin; centang belanja lalu cairkan",
  },
  "Operator Pengesahan": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "pengesahan.sahkan", "aktivitas.semua"],
    tugas: "Centang belanja yang sudah dicairkan lalu sahkan",
  },
  "Bendahara Pengeluaran": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.langsung", "belanja.lihatSemua", "pencairan.rekap", "pengesahan.sahkan", "aktivitas.semua"],
    tugas: "Catat honorarium, gaji, remunerasi & perjadin; cairkan dan sahkan belanja, dibantu Operator Pencairan & Operator Pengesahan",
  },
  "Bendahara Pengeluaran Pembantu": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.langsung", "belanja.lihatSemua", "pencairan.rekap", "pengesahan.sahkan", "aktivitas.semua"],
    tugas: "Catat honorarium, gaji, remunerasi & perjadin; cairkan dan sahkan belanja, sama seperti Bendahara Pengeluaran",
  },
  "Pejabat Pengadaan RM": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.pp"],
    tugas: "Terbitkan Surat Pesanan ke penyedia dan catat Nota Pembelian untuk paket sumber dana RM",
  },
  "Pejabat Pengadaan BLU": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.pp"],
    tugas: "Terbitkan Surat Pesanan ke penyedia dan catat Nota Pembelian untuk paket sumber dana BLU",
  },
  "PPK RM": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.ppk"],
    tugas: "Terbitkan Nota Dinas & HPS, lalu Kwitansi, BAP & BAST untuk paket sumber dana RM",
  },
  "PPK BLU": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.ppk"],
    tugas: "Terbitkan Nota Dinas & HPS, lalu Kwitansi, BAP & BAST untuk paket sumber dana BLU",
  },
  Manajemen: {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua"],
    tugas: "Pantau pengadaan, dokumen belanja, pencairan, dan pengesahan",
  },
};

/**
 * Menu yang SEMENTARA disembunyikan dari semua peran. Data, izin, dan database tidak berubah: dokumen belanja tetap terbit
 * dari Kwitansi, Kontrak & Pencairan. Kosongkan daftar ini untuk menampilkan menunya lagi.
 * "belanja": disembunyikan sejak v76 selama simulasi, untuk menilai apakah menu ini masih diperlukan.
 */
export const MODUL_DISEMBUNYIKAN: readonly Modul[] = ["belanja"];
export const modulTersembunyi = (modul: Modul) => MODUL_DISEMBUNYIKAN.includes(modul);

export const bolehModul = (peran: Peran, modul: Modul) => !modulTersembunyi(modul) && (AKSES[peran]?.modul.includes(modul) ?? false);
export const bolehIzin = (peran: Peran, izin: Izin) => AKSES[peran]?.izin.includes(izin) ?? false;

/** Modul dari alamat halaman, mis. "/belanja" → "belanja" */
export function modulDariPath(path: string): Modul | null {
  const seg = path.split("/")[1] ?? "";
  const semua: Modul[] = ["dashboard", "perencanaan", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi", "pengguna"];
  return (semua as string[]).includes(seg) ? (seg as Modul) : null;
}
