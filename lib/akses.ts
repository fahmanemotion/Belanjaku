/**
 * HAK AKSES PER PERAN (otorisasi)
 * --------------------------------
 * Satu-satunya tempat untuk mengatur siapa boleh membuka modul apa dan melakukan aksi apa.
 * Ubah tabel AKSES di bawah bila pembagian tugas di PIP Makassar berbeda.
 *
 * Alur dokumen & pelakunya (pengguna hanya dibedakan menurut peran, tidak terikat unit kerja):
 *   PPK RM / PPK BLU    : Pengadaan — Nota Dinas & HPS, lalu Kwitansi, BAP & BAST     (→ validasi) — boleh banyak akun;
 *                         dibatasi per sumber dana (PPK RM hanya paket RM, PPK BLU hanya paket BLU): tabel dana lain bisa dibuka
 *                         tetapi hanya untuk dilihat & dicetak (danaPeran di lib/data.ts; berlaku juga untuk Pejabat Pengadaan)
 *   Pejabat Pengadaan RM / BLU : Pengadaan — Surat Pesanan ke penyedia & Nota Pembelian, sesuai sumber dana — boleh banyak akun
 *                         Kontrak (SPK) — Undangan, Penawaran, Evaluasi & BAHPL; PPK: Nota Dinas, SPK, Serah Terima, Pembayaran
 *   Operator Pengadaan  : mengerjakan SEMUA dokumen Kwitansi & Kontrak (bagian PPK maupun Pejabat Pengadaan), RM maupun BLU menurut
 *                         tabel yang dibuka, unit kerja mana pun — boleh banyak akun. PPK & Pejabat Pengadaan tetap bisa mengerjakannya sendiri.
 *                         Di menu Belanja langsung melihat tabel Pengadaan, tanpa tab Honor. Menu Pencairan & Pengesahan hanya untuk memantau
 *   Menu Belanja        : satu baris isian untuk satu kegiatan (Operator Pengadaan & Administrator, karena mengisi bagian PPK dan
 *                         Pejabat Pengadaan sekaligus), daftar Menunggu HPS, dan tabel semua paket Kwitansi & SPK. Semua peran melihat;
 *                         tahap berikutnya dikerjakan menurut izin pengadaan.ppk / pengadaan.pp / pengadaan.validasi
 *   Validasi            : setelah tahap akhir, Pejabat Pengadaan dan PPK paket itu mencentang & memvalidasi (atau mengembalikan dengan
 *                         catatan); setelah keduanya, kegiatannya masuk menu Validasi (→ Menunggu dokumen)
 *   Validasi dokumen    : Operator Pengesahan (peran Validator Dokumen digabung ke sini sejak v152) mencocokkan dokumen asli setiap kegiatan
 *                         (sudah disetor ke keuangan & isinya sesuai) sebelum pajaknya dihitung (→ Menunggu pajak).
 *                         Kedua bendahara & Administrator juga bisa; peran lain hanya melihat
 *   Bendahara Pengeluaran & Bendahara Pengeluaran Pembantu : mencairkan dan mengesahkan                — boleh banyak akun
 *   Operator Pencairan  : (membantu bendahara) mencentang belanja di Daftar Pencairan → Cairkan    (→ Dicairkan)       — satu akun aktif
 *                         Bendahara & Operator Pencairan tidak dibatasi sumber dana.
 *                         Ketiganya juga mencatat honorarium, gaji, remunerasi, perjadin & invoice (listrik, air, internet) di menu Belanja
 *                         (tanpa pengadaan) dan mengelola daftar Pegawai & Narasumber di Referensi. Di menu Belanja ketiganya langsung melihat
 *                         tabel itu, tanpa tab Pengadaan
 *   Operator Pengesahan : memvalidasi dokumen asli di menu Validasi, dan (membantu bendahara) mencentang belanja yang sudah dicairkan → Sahkan    (→ Disahkan)        — satu akun aktif
 *   Operator Pajak      : menghitung & memvalidasi pajak semua kegiatan yang dokumennya sudah divalidasi (tanpa Perjadin) sebelum dicairkan (→ Belum dicairkan)
 *                         — boleh banyak akun. Administrator & kedua bendahara juga bisa; peran lain hanya melihat
 *   Perubahan           : kegiatan yang sudah maju hanya mundur lewat pengajuan perubahan, satu tahap demi satu tahap (lib/perubahan.ts)
 *   Manajemen           : memantau seluruh modul (mis. KPA & PPSPM bila ingin ikut melihat)
 *   Perencanaan         : target penarikan dana per jenis belanja per bulan (Hal. III DIPA) & unggah FA Detail SAKTI;
 *                         menu Perencanaan hanya untuk peran ini & Administrator
 *   Administrator       : kelola pengguna & referensi; boleh menjalankan semua tahap
 *
 * Login memakai Supabase Auth. Izin aksi yang SAMA juga tersimpan di database (tabel izin_peran)
 * dan diperiksa oleh Row Level Security serta fungsi RPC — tampilan hanya mengikuti.
 * Bila mengubah pembagian izin, ubah tabel izin_peran di database DAN tabel AKSES di bawah.
 */
import { tahunBerjalan } from "./data";
import type { Peran } from "./types";

export type Modul = "dashboard" | "perencanaan" | "pengadaan" | "kontrak" | "belanja" | "validasi" | "aktivitas" | "pencairan" | "pengesahan" | "pajak" | "referensi" | "pengguna";

export type Izin =
  /** ubah & hapus Kwitansi/Kontrak lama yang dicatat langsung sebelum v83; yang baru selalu lewat paket & validasi */
  | "belanja.buat"
  /** mencatat honorarium, gaji, remunerasi, perjadin & invoice di menu Belanja, tanpa paket pengadaan (hanya jenis itu) */
  | "belanja.langsung"
  /** melihat semua dokumen belanja (saat ini dimiliki semua peran) */
  | "belanja.lihatSemua"
  /** mencentang belanja lalu membuat rekap pencairan; membuka tahap Pencairan pada pengajuan perubahan */
  | "pencairan.rekap"
  /** mencentang belanja yang sudah dicairkan lalu membuat rekap pengesahan; membuka tahap Pengesahan pada pengajuan perubahan */
  | "pengesahan.sahkan"
  /** menandai dokumen asli disetor & memvalidasinya (menu Validasi); membuka tahap Validasi Dokumen pada pengajuan perubahan */
  | "dokumen.validasi"
  /** mengatur & memvalidasi pajak kegiatan (menu Pajak); membuka tahap Pajak pada pengajuan perubahan */
  | "pajak.kelola"
  /** menambah, mengubah, menghapus data referensi (selain Pegawai & Narasumber) */
  | "referensi.kelola"
  /** menambah, mengubah, menghapus Pegawai & Narasumber (penerima honorarium, gaji, remunerasi & perjadin) di Referensi; juga izin melihat tabnya */
  | "referensi.penerima"
  /** menambah, mengubah, menonaktifkan, menghapus pengguna */
  | "pengguna.kelola"
  /** melihat seluruh riwayat aktivitas (tanpa izin ini: aktivitas sendiri & aktivitas dokumen belanja) */
  | "aktivitas.semua"
  /** mengunggah FA Detail SAKTI untuk memperbarui POK Detail (Perencanaan & Administrator) */
  | "pok.unggah"
  /** mengisi target penarikan dana per jenis belanja per bulan (Halaman III DIPA) */
  | "target.kelola"
  /** Mengerjakan dokumen PPK: Nota Dinas & HPS, lalu Kwitansi, BAP & BAST (Kontrak: SPK s.d. dokumen pembayaran) */
  | "pengadaan.ppk"
  /** Mengerjakan dokumen Pejabat Pengadaan: Surat Pesanan ke penyedia & Nota Pembelian (Kontrak: undangan s.d. BAHPL) */
  | "pengadaan.pp"
  /** memvalidasi atau mengembalikan dokumen yang sudah lengkap sebelum masuk menu Validasi (hanya paket yang ditandatanganinya) */
  | "pengadaan.validasi";

interface AturanPeran {
  modul: Modul[];
  izin: Izin[];
  /** ringkasan tugas, tampil di halaman login */
  tugas: string;
}

export const AKSES: Record<Peran, AturanPeran> = {
  Administrator: {
    modul: ["dashboard", "perencanaan", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi", "pengguna"],
    izin: [
      "belanja.buat",
      "belanja.langsung",
      "belanja.lihatSemua",
      "dokumen.validasi",
      "pencairan.rekap",
      "pengesahan.sahkan",
      "pajak.kelola",
      "aktivitas.semua",
      "referensi.kelola",
      "referensi.penerima",
      "pengguna.kelola",
      "pok.unggah",
      "target.kelola",
      "pengadaan.ppk",
      "pengadaan.pp",
      "pengadaan.validasi",
    ],
    tugas: "Kelola pengguna & referensi; boleh menjalankan pengadaan, mencatat, mencairkan, dan mengesahkan",
  },
  Perencanaan: {
    modul: ["dashboard", "perencanaan", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pok.unggah", "target.kelola"],
    tugas: "Isi target penarikan dana per jenis belanja per bulan (Hal. III DIPA) dan unggah FA Detail SAKTI",
  },
  "Operator Pengadaan": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "aktivitas", "pencairan", "pengesahan", "referensi"],
    izin: ["belanja.buat", "belanja.lihatSemua", "pengadaan.ppk", "pengadaan.pp"],
    tugas: "Kerjakan semua dokumen Kwitansi & Kontrak, RM maupun BLU, untuk divalidasi PPK & Pejabat Pengadaan",
  },
  "Operator Pencairan": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.langsung", "belanja.lihatSemua", "pencairan.rekap", "aktivitas.semua", "referensi.penerima"],
    tugas: "Catat honorarium, gaji, remunerasi, perjadin & invoice; centang belanja lalu cairkan",
  },
  "Operator Pengesahan": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "dokumen.validasi", "pengesahan.sahkan", "aktivitas.semua"],
    tugas: "Cocokkan dokumen asli dengan data di aplikasi sebelum pajaknya dihitung; centang belanja yang sudah dicairkan lalu sahkan",
  },
  "Operator Pajak": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "pajak.kelola", "aktivitas.semua"],
    tugas: "Hitung dan validasi pajak setiap kegiatan sebelum dicairkan",
  },
  "Bendahara Pengeluaran": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.langsung", "belanja.lihatSemua", "dokumen.validasi", "pencairan.rekap", "pengesahan.sahkan", "pajak.kelola", "aktivitas.semua", "referensi.penerima"],
    tugas: "Catat honorarium, gaji, remunerasi, perjadin & invoice; cairkan dan sahkan belanja, dibantu Operator Pencairan & Operator Pengesahan",
  },
  "Bendahara Pengeluaran Pembantu": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.langsung", "belanja.lihatSemua", "dokumen.validasi", "pencairan.rekap", "pengesahan.sahkan", "pajak.kelola", "aktivitas.semua", "referensi.penerima"],
    tugas: "Catat honorarium, gaji, remunerasi, perjadin & invoice; cairkan dan sahkan belanja, sama seperti Bendahara Pengeluaran",
  },
  "Pejabat Pengadaan RM": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.pp", "pengadaan.validasi"],
    tugas: "Validasi dokumen Kwitansi & Kontrak RM sebelum masuk menu Validasi; bisa juga mengerjakan Surat Pesanan & Nota Pembelian sendiri",
  },
  "Pejabat Pengadaan BLU": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.pp", "pengadaan.validasi"],
    tugas: "Validasi dokumen Kwitansi & Kontrak BLU sebelum masuk menu Validasi; bisa juga mengerjakan Surat Pesanan & Nota Pembelian sendiri",
  },
  "PPK RM": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.ppk", "pengadaan.validasi"],
    tugas: "Validasi dokumen Kwitansi & Kontrak RM sebelum masuk menu Validasi; bisa juga mengerjakan Nota Dinas s.d. Kwitansi sendiri",
  },
  "PPK BLU": {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua", "pengadaan.ppk", "pengadaan.validasi"],
    tugas: "Validasi dokumen Kwitansi & Kontrak BLU sebelum masuk menu Validasi; bisa juga mengerjakan Nota Dinas s.d. Kwitansi sendiri",
  },
  Manajemen: {
    modul: ["dashboard", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi"],
    izin: ["belanja.lihatSemua", "aktivitas.semua"],
    tugas: "Pantau pengadaan, dokumen belanja, pencairan, dan pengesahan",
  },
};

/**
 * Menu yang SEMENTARA disembunyikan dari semua peran; data, izin, dan database tidak berubah. Kosong = semua menu tampil.
 * Sejak v113 Kwitansi & Kontrak disembunyikan: semuanya dikerjakan di menu Belanja, yang memakai form, rincian, cetak, dan validasi
 * dari berkas kedua menu itu (modules/Pengadaan.tsx & modules/Kontrak.tsx), jadi berkasnya tidak boleh dihapus.
 */
export const MODUL_DISEMBUNYIKAN: readonly Modul[] = ["pengadaan", "kontrak"];
export const modulTersembunyi = (modul: Modul) => MODUL_DISEMBUNYIKAN.includes(modul);

/** Menu yang hanya dipantau peran ini: tanpa tombol mengajukan, menghentikan, atau membuka perubahan. Pengajuannya tetap lewat menu Belanja */
const HANYA_PANTAU: Partial<Record<Peran, readonly Modul[]>> = { "Operator Pengadaan": ["pencairan", "pengesahan"] };
export const hanyaPantau = (peran: Peran, modul: Modul) => HANYA_PANTAU[peran]?.includes(modul) ?? false;

/** Izin yang mengubah data satu tahun anggaran: tidak berlaku di tahun yang sudah lewat, kecuali bagi Administrator (v157) */
export const IZIN_TAHUNAN: readonly Izin[] = [
  "belanja.buat",
  "belanja.langsung",
  "dokumen.validasi",
  "pajak.kelola",
  "pencairan.rekap",
  "pengesahan.sahkan",
  "pok.unggah",
  "target.kelola",
  "pengadaan.ppk",
  "pengadaan.pp",
  "pengadaan.validasi",
];
/** Tahun anggaran yang sudah lewat hanya bisa dilihat, kecuali oleh Administrator (dijaga database: app.kunci_tahun_lewat) */
export const tahunDikunci = (peran: Peran, tahun: number) => peran !== "Administrator" && tahun < tahunBerjalan();
export const kataTerkunci = (tahun: number) => `TA ${tahun} sudah lewat, jadi hanya bisa dilihat. Yang bisa mengubahnya hanya Administrator.`;

export const bolehModul = (peran: Peran, modul: Modul) => !modulTersembunyi(modul) && (AKSES[peran]?.modul.includes(modul) ?? false);
export const bolehIzin = (peran: Peran, izin: Izin) => AKSES[peran]?.izin.includes(izin) ?? false;

/** Modul dari alamat halaman, mis. "/belanja" → "belanja" */
export function modulDariPath(path: string): Modul | null {
  const seg = path.split("/")[1] ?? "";
  const semua: Modul[] = ["dashboard", "perencanaan", "pengadaan", "kontrak", "belanja", "validasi", "aktivitas", "pencairan", "pengesahan", "pajak", "referensi", "pengguna"];
  return (semua as string[]).includes(seg) ? (seg as Modul) : null;
}
