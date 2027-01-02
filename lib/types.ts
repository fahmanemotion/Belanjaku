export type SumberDana = "RM" | "BLU" | "HBH";

/**
 * Status dokumen belanja, diturunkan dari datanya (lib/data.ts, statusBelanja):
 * masuk dari Belanja → dokumen aslinya divalidasi → pajaknya divalidasi → masuk rekap pencairan → masuk rekap pengesahan.
 * "Diperbaiki" = dibuka kembali sampai Belanja lewat pengajuan perubahan.
 */
export type StatusBelanja = "Diperbaiki" | "Menunggu dokumen" | "Menunggu pajak" | "Belum dicairkan" | "Dicairkan" | "Disahkan";

/**
 * Tahap yang dibuka satu per satu dari belakang bila ada perubahan; "Belanja" = sudah sampai awal, tinggal diperbaiki.
 * "Validasi" = validasi PPK & Pejabat Pengadaan atas paketnya; "Validasi Dokumen" = dokumen aslinya dicocokkan Operator Pengesahan atau bendahara.
 */
export type TahapAlur = "Pengesahan" | "Pencairan" | "Pajak" | "Validasi Dokumen" | "Validasi" | "Belanja";

/** Pengajuan perubahan yang sedang berjalan pada satu kegiatan (kolom pengajuan.perubahan) */
export interface Perubahan {
  /** Berjalan = menunggu tahap terakhirnya dibuka; Diperbaiki = semua tahap sudah dibuka, menunggu pencatatnya */
  status: "Berjalan" | "Diperbaiki";
  /** apa yang harus diubah */
  alasan: string;
  /** id pengguna yang mengajukan */
  oleh: string;
  /** waktu lokal ISO */
  pada: string;
  /** tahap terakhir saat diajukan */
  dari: TahapAlur;
  /** tahap yang sudah dibuka, berurutan */
  langkah: { tahap: TahapAlur; oleh: string; pada: string }[];
}

export type JenisDokumen = "Kwitansi" | "Kontrak" | "Honorarium" | "Honor Narsum" | "Gaji" | "Remunerasi" | "Perjadin" | "Invoice";

/** Mekanisme pembayaran pada rekap pencairan */
export type JenisPencairan = "LS" | "GU" | "TUP";

/**
 * Satu dokumen belanja yang mengalir lintas modul:
 * Belanja → Validasi (dokumen asli dicocokkan) → Pajak (dihitung & divalidasi) → Pencairan (rekap keuangan) → Pengesahan (rekap pengesahan).
 * Semua tabel kegiatan (Dashboard, Belanja, Pencairan, Pengesahan) membaca data ini.
 */
export interface Kegiatan {
  id: string;
  uraian: string;
  noDokumen: string;
  jenisDokumen: JenisDokumen;
  /** id penyedia di tabel referensi; kosong untuk honorarium, gaji, remunerasi & perjadin (penerimanya orang) */
  penyediaId?: string;
  /** untuk tampilan: nama penyedia, atau ringkasan penerimanya ("25 pegawai"; satu orang = namanya) */
  penyedia: string;
  dana: SumberDana;
  /** Mata Anggaran Kegiatan sesuai kertas kerja DIPA, mis. 1975.DAB.002.051.A.521211 */
  mak: string;
  /** akun = segmen terakhir MAK (disimpan agar tabel & filter tetap cepat) */
  akun: string;
  /** "" untuk Honor Narsum & Invoice */
  unit: string;
  nilai: number;
  /** tanggal dokumen (YYYY-MM-DD) */
  tanggal: string;
  status: StatusBelanja;
  /** terisi setelah dokumen aslinya disetor ke keuangan (dicatat pemeriksanya di menu Validasi) */
  setor?: { tanggal: string; penyetor?: string; oleh: string; pada: string };
  /** terisi setelah dokumen aslinya dinyatakan sesuai; sejak itu isinya terkunci */
  dokumen?: { oleh: string; pada: string };
  /** terisi setelah pajaknya divalidasi */
  pajak?: { oleh: string; pada: string };
  /** terisi setelah pajaknya dibayar dalam satu rekap pajak */
  bayarPajak?: { nomor: string; tanggal: string };
  /** terisi selama ada perubahan yang diajukan */
  perubahan?: Perubahan;
  /** terisi setelah masuk rekap pencairan */
  pencairan?: { nomor: string; tanggal: string; jenis: JenisPencairan };
  /** terisi setelah masuk rekap pengesahan */
  pengesahan?: { nomor: string; tanggal: string };
  /** id pengguna pencatat dokumen — hanya dia yang boleh mengubah / menghapus selama dokumen aslinya belum divalidasi */
  dibuatOleh: string;
  /** terisi bila dokumen terbit dari paket pengadaan (Kwitansi oleh PPK); diubah lewat paketnya di menu Belanja */
  paketId?: string;
}

/* ---------- Rekap pencairan & pengesahan ---------- */

export type JenisRekap = "pencairan" | "pengesahan";

/** Satu rekap: kumpulan belanja satu sumber dana yang dicairkan / disahkan sekaligus */
export interface Rekap {
  /** CAIR-2026-0001 atau SAH-2026-0001 */
  nomor: string;
  jenisRekap: JenisRekap;
  /** tanggal pencairan / pengesahan (YYYY-MM-DD) */
  tanggal: string;
  dana: SumberDana;
  /** khusus rekap pencairan */
  jenisBayar?: JenisPencairan;
  /** nomor dokumen di SAKTI, mis. SP2D / SPM / SP3B */
  referensi?: string;
  /** rekap pencairan RM yang dibuat otomatis mengikuti rekap pengesahan ini (SAH-…) */
  dariPengesahan?: string;
  catatan?: string;
  jumlah: number;
  total: number;
  dibuatOleh: string;
  /** waktu lokal ISO tanpa zona */
  dibuatPada: string;
}

/** Pajak beberapa kegiatan satu sumber dana yang dibayar sekaligus ke negara (menu Pajak → Rekap Pajak) */
export interface RekapPajak {
  /** PJK-2026-0001 */
  nomor: string;
  /** tanggal bayar (YYYY-MM-DD) */
  tanggal: string;
  dana: SumberDana;
  /** kode billing atau NTPN; boleh menyusul */
  referensi?: string;
  catatan?: string;
  jumlah: number;
  ppn: number;
  pph: number;
  dibuatOleh: string;
  /** waktu lokal ISO tanpa zona */
  dibuatPada: string;
}

/**
 * Sisa anggaran satu MAK untuk kegiatan yang akan disahkan (RPC cek_anggaran_pengesahan).
 * Sisa = sisaFa − terpakai; pengesahan ditolak bila usul melebihi sisa.
 */
export interface AnggaranMak {
  mak: string;
  /** tahun dokumen (tahun FA Detail yang diperiksa) */
  tahun?: number;
  /** false: FA Detail tahun dokumen belum diunggah */
  faAda?: boolean;
  /** MAK ada di FA Detail (POK Detail) tahun dokumen */
  ada: boolean;
  /** pagu − lock − realisasi pada FA Detail aktif (kosong bila MAK tidak ada) */
  sisaFa?: number;
  /** kegiatan MAK ini yang sudah disahkan tetapi belum termasuk realisasi FA Detail itu */
  terpakai: number;
  /** total nilai kegiatan terpilih pada MAK ini */
  usul: number;
  jumlah: number;
  /** waktu lokal FA Detail aktif diunggah */
  berlakuSejak?: string;
}

/* ---------- Riwayat aktivitas (jejak audit) ---------- */

export type JenisAktivitas =
  | "Buat"
  | "Ubah"
  | "Hapus"
  | "Cetak"
  | "Status"
  | "Pencairan"
  | "Pengesahan"
  | "Pengguna"
  | "Referensi"
  | "Sesi";

export type ModulAktivitas = "Belanja" | "Pengadaan" | "Validasi" | "Pencairan" | "Pengesahan" | "Pajak" | "Pengguna" | "Referensi" | "Sistem";

/** Satu kolom yang berubah: nilai sebelum → sesudah (sudah dalam bentuk teks siap tampil) */
export interface PerubahanKolom {
  kolom: string;
  dari: string;
  ke: string;
}

/** Satu baris log: siapa melakukan apa, kapan, pada dokumen mana */
export interface Aktivitas {
  id: string;
  /** waktu lokal ISO tanpa zona: 2026-10-18T13:38:05 */
  waktu: string;
  /** id pengguna pelaku */
  oleh: string;
  jenis: JenisAktivitas;
  modul: ModulAktivitas;
  /** kalimat kerja huruf kecil, mis. "mencatat dokumen belanja" */
  aksi: string;
  /** id dokumen/objek, mis. BLJ-2026-0417 atau id pengguna */
  objekId?: string;
  /** nama objek, mis. uraian kegiatan */
  objekLabel?: string;
  perubahan?: PerubahanKolom[];
  catatan?: string;
}

/** Saringan Riwayat Aktivitas; yang kosong berarti semua. Dikerjakan database atas semua catatan (RPC cari_aktivitas) */
export interface SaringAktivitas {
  oleh?: string;
  jenis?: JenisAktivitas;
  modul?: ModulAktivitas;
  /** tanggal ISO, termasuk hari itu */
  dari?: string;
  sampai?: string;
  cari?: string;
  /** id pengguna yang namanya cocok dengan `cari` */
  olehCari?: string[];
}
/** Satu halaman Riwayat Aktivitas, terbaru dulu */
export interface HalamanAktivitas {
  baris: Aktivitas[];
  /** jumlah seluruh catatan yang cocok */
  total: number;
  /** tanggal yang tampil → jumlah catatannya di semua halaman */
  perTanggal: Record<string, number>;
}
export interface RingkasanAktivitas {
  total: number;
  sejak?: string | null;
  hariIni: number;
  pelakuHariIni: number;
  ubah: number;
  ubah7Hari: number;
  hapus: number;
  /** id semua pengguna yang pernah tercatat */
  pelaku: string[];
}

export type Peran =
  | "Administrator"
  /** mengisi target penarikan dana (Hal. III DIPA) & mengunggah FA Detail SAKTI */
  | "Perencanaan"
  | "Operator Pengadaan"
  | "Operator Pencairan"
  /** mencocokkan dokumen asli dengan data di aplikasi sebelum pajaknya dihitung (menu Validasi), dan mengesahkan */
  | "Operator Pengesahan"
  /** menghitung & memvalidasi pajak kegiatan sebelum dicairkan (menu Pajak) */
  | "Operator Pajak"
  /** mencairkan & mengesahkan; Operator Pencairan / Pengesahan membantu tugasnya */
  | "Bendahara Pengeluaran"
  | "Bendahara Pengeluaran Pembantu"
  /** Pejabat Pengadaan dibatasi per sumber dana, sama seperti PPK */
  | "Pejabat Pengadaan RM"
  | "Pejabat Pengadaan BLU"
  /** PPK dibatasi per sumber dana: paket RM → PPK RM, paket BLU → PPK BLU */
  | "PPK RM"
  | "PPK BLU"
  | "Manajemen";

export interface Pengguna {
  id: string;
  nama: string;
  email: string;
  /** pengguna hanya dibedakan menurut peran (tidak terikat unit kerja) */
  peran: Peran;
  aktif: boolean;
  /** profil akun yang sudah dihapus (tetap disimpan agar riwayat terbaca) */
  dihapus?: boolean;
  /** data penanda tangan dokumen pengadaan (PPK & Pejabat Pengadaan) */
  nip?: string;
  /** pangkat/golongan, mis. Penata (III/c) */
  pangkat?: string;
  /** SK penunjukan PPK (dicetak di BAP) */
  skNomor?: string;
  skTanggal?: string;
}

export interface RefAkun {
  kode: string;
  uraian: string;
  jenis: string;
}

export interface RefUnit {
  kode: string;
  nama: string;
  penanggungJawab: string;
}

export interface RefPenyedia {
  id: string;
  nama: string;
  bidang: string;
  kota: string;
  aktif: boolean;
  /** data pembayaran yang dicetak di dokumen pengadaan (Surat Pesanan s.d. Kwitansi) */
  alamat: string;
  pimpinan: string;
  /** jabatan pimpinan, mis. Direktur */
  jabatan: string;
  npwp: string;
  bank: string;
  rekening: string;
  /** JNS PKR yang dipakai isian SPK begitu penyedianya dipilih; "" = belum ditentukan */
  jnsPkr: JnsPkr | "";
}

export type KelompokPenerima = "pegawai" | "narasumber";

/** Orang yang menerima honorarium, gaji, remunerasi & perjadin (tabel penerima; hanya terbaca peran yang mengelola atau mencatatnya) */
export interface RefPenerima {
  id: string;
  kelompok: KelompokPenerima;
  nama: string;
  /** khusus pegawai */
  nip: string;
  /** khusus pegawai: PNS, PPPK, Pegawai BLU, Lainnya; boleh kosong */
  status: string;
  /** pegawai: pangkat/golongan; narasumber: salah satu GOLONGAN_NARASUMBER. Penentu PPh 21 honornya */
  golongan: string;
  jabatan: string;
  /** khusus narasumber: instansi asal */
  instansi: string;
  npwp: string;
  bank: string;
  rekening: string;
  aktif: boolean;
}

/** Satu penerima di dokumen belanja; nilai kosong = jumlah per orang tidak dirinci */
export type PenerimaDokumen = Pick<RefPenerima, "id" | "kelompok" | "nama"> & Partial<Pick<RefPenerima, "nip" | "golongan" | "jabatan" | "instansi" | "bank" | "rekening">> & { nilai?: number };

export interface RefDana {
  kode: SumberDana | string;
  nama: string;
  warna: string;
}

export interface Referensi {
  akun: RefAkun[];
  unit: RefUnit[];
  /** badan usaha: Kwitansi, SPK & Invoice */
  penyedia: RefPenyedia[];
  /** daftar nominatif pegawai: honorarium, gaji, remunerasi & perjadin */
  pegawai: RefPenerima[];
  /** narasumber: honor narsum & perjadin */
  narasumber: RefPenerima[];
  dana: RefDana[];
}

/* ---------- Pengadaan: alur dokumen Kwitansi ---------- */

/**
 * 1 Nota Dinas & HPS (PPK) → 2 Surat Pesanan (Pejabat Pengadaan) → 3 Nota Pembelian (Pejabat Pengadaan)
 * → 4 Kwitansi, BAP & BAST (PPK; otomatis menjadi dokumen belanja di Daftar Pencairan)
 */
export type TahapPaket = 1 | 2 | 3 | 4;
/** Alur Kontrak (SPK): 1 Nota Dinas & HPS · 2 Dokumen pengadaan & undangan · 3 Penawaran · 4 Evaluasi & negosiasi (BAHPL)
 *  · 5 SPK & surat pesanan · 6 Pemeriksaan & serah terima · 7 Dokumen pembayaran (masuk Daftar Pencairan) */
export type TahapKontrak = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** Kwitansi: pembelian langsung dengan bukti kwitansi · Kontrak: pengadaan langsung dengan SPK */
export type AlurPaket = "Kwitansi" | "Kontrak";

/** Satu baris HPS: barang/jasa, atau judul kelompok (`judul`) yang tercetak tanpa jumlah & harga dan tidak ikut dihitung */
export interface ItemPaket {
  uraian: string;
  /** baris judul kelompok, mis. "B. PEKERJAAN SIPIL" (jumlah & harga selalu 0) */
  judul?: boolean;
  /** baris spesifikasi, dicetak "- …" di bawah uraian */
  spesifikasi: string[];
  /** volume, boleh pecahan (maksimal 4 angka di belakang koma) */
  jumlah: number;
  satuan: string;
  /** harga satuan HPS, boleh pecahan (maksimal 2 angka di belakang koma) */
  hargaHps: number;
  /** harga satuan pembelian (Nota Pembelian, tahap 3) · alur Kontrak: harga satuan hasil negosiasi (tahap 4) */
  harga?: number;
  /** alur Kontrak: harga satuan penawaran penyedia (tahap 3) */
  hargaTawar?: number;
  ket: string;
}

/** Data penyedia yang dicetak */
export interface DataPenyedia {
  id?: string;
  nama: string;
  pimpinan: string;
  jabatan: string;
  alamat: string;
  kota: string;
  npwp: string;
  bank: string;
  rekening: string;
}

/** Data pejabat penanda tangan yang dicetak */
export interface DataPejabat {
  id?: string;
  nama: string;
  nip?: string;
  pangkat?: string;
  skNomor?: string;
  skTanggal?: string;
}

/** Jenis pekerjaan SPK (kolom JNS PKR): menentukan naskah SSUK yang dicetak, lihat lib/ssuk.ts */
export type JnsPkr = "BRG" | "KONST";

/** Isian tahap alur Kontrak (kolom jsonb paket_pengadaan.kontrak); tanggal berformat YYYY-MM-DD */
export interface DataKontrak {
  nd?: {
    kegiatan: string;
    jenis: string;
    pagu: number;
    jangkaHari: number;
    syarat: string;
    /** kosong pada paket sebelum v104: BRG */
    jnsPkr?: JnsPkr;
  };
  undangan?: {
    dokNomor: string;
    dokTanggal: string;
    nomor: string;
    tanggal: string;
    masukTanggal: string;
    masukJam: string;
    bukaTanggal: string;
    spkTanggal: string;
    berlakuHari: number;
  };
  penawaran?: { nomor: string; tanggal: string; hari: number };
  evaluasi?: {
    /** tanggal BA Pembukaan */
    tanggal: string;
    jam: string;
    bappNomor: string;
    baepNomor: string;
    baktnNomor: string;
    bahplNomor: string;
    /** kosong pada paket sebelum v91: sama dengan BA Pembukaan (lihat tanggalEvaluasi) */
    baepTanggal?: string;
    baktnTanggal?: string;
    bahplTanggal?: string;
    /** kelengkapan dokumen penawaran (urut KELENGKAPAN_PENAWARAN) */
    ada: boolean[];
    memenuhi: boolean;
  };
  spk?: { nomor: string; tanggal: string; spNomor: string; spTanggal: string; selesai: string };
  terima?: { bapNomor: string; bapTanggal: string; centang: boolean; bastNomor: string; bastTanggal: string; bsthpNomor: string; bsthpTanggal: string };
  /** mohon…: surat permohonan pembayaran dari penyedia (boleh kosong); nomornya dicetak di BA Pembayaran */
  bayar?: { mohonNomor?: string; mohonTanggal?: string; kwNomor: string; kwTanggal: string; bapNomor: string; bapTanggal: string };
}

/** Data KPA & DIPA per tahun anggaran (Referensi → KPA & DIPA), dicetak di dokumen Kontrak */
export interface PengaturanDokumen {
  tahun: number;
  dipaNomor: string;
  dipaTanggal: string;
  kpaNama: string;
  kpaPangkat: string;
  kpaNip: string;
  pembuatNama: string;
}

/** Bagian yang divalidasi: dokumen Pejabat Pengadaan (pp) dan dokumen PPK (ppk) */
export type BagianValidasi = "pp" | "ppk";
export interface ValidasiPaket {
  /** id pengguna & waktu lokal Makassar */
  pp?: { oleh: string; pada: string };
  ppk?: { oleh: string; pada: string };
  /** dikembalikan untuk diperbaiki; hilang setelah tahap akhirnya disimpan ulang */
  kembali?: { peran: string; oleh: string; pada: string; catatan: string };
}

export interface Paket {
  /** PKT-2026-0001 */
  id: string;
  tahun: number;
  /** alur Kwitansi: 1–4 · alur Kontrak: 1–7 */
  tahap: TahapKontrak;
  alur: AlurPaket;
  /** isian tahap alur Kontrak */
  kontrak?: DataKontrak;
  pekerjaan: string;
  unit: string;
  dana: SumberDana;
  mak: string;
  item: ItemPaket[];
  /** PPN 11% pada HPS */
  ppn: boolean;
  nd: { nomor: string; tanggal: string };
  ppkId: string;
  ppId?: string;
  penyediaId?: string;
  /** isian tahap yang dibatalkan tetap tersimpan (dipakai mengisi ulang form); berlaku bila tahap sudah dicapai */
  sp?: { nomor: string; tanggal: string; batasHari: number };
  /** nomor kosong pada nota yang dicatat sebelum v90 */
  nota?: { nomor?: string; tanggal: string; ppn: boolean };
  kwitansi?: { nomor: string; tanggal: string };
  /** centang: tanda √ otomatis di Lampiran BAP dan Lampiran BAST */
  bap?: { nomor: string; tanggal: string; centang: boolean };
  bast?: { nomor: string; tanggal: string };
  /** dokumen belanja (BLJ-…): terbit setelah tahap akhir divalidasi PPK & Pejabat Pengadaan */
  pengajuanId?: string;
  /** salinan data penyedia & pejabat saat kwitansi terbit */
  /** alur Kontrak: juga salinan data KPA & DIPA tahun anggaran paket (pengaturan) saat dokumen pembayaran terbit */
  arsip?: { penyedia?: DataPenyedia; ppk?: DataPejabat; pp?: DataPejabat; pengaturan?: PengaturanDokumen };
  /** tahap akhir: validasi PPK & Pejabat Pengadaan sebelum masuk Pencairan, atau catatan pengembalian (lib/pengadaan.ts) */
  validasi?: ValidasiPaket;
  dibuatOleh: string;
  dibuatPada: string;
  diubahPada: string;
}

/* ---------- Target penarikan dana (Halaman III DIPA) ---------- */

/** Satu sel target: tahun anggaran × sumber dana × jenis belanja × bulan */
export interface TargetPenarikan {
  tahun: number;
  dana: "RM" | "BLU";
  jenis: "Pegawai" | "Barang" | "Modal";
  /** 1–12 */
  bulan: number;
  nilai: number;
}

/** Blokir anggaran manual satu detail (item) POK Detail — diisi di menu Perencanaan */
export interface BlokirManual {
  tahun: number;
  kodeMak: string;
  /** nomor item FA Detail; "" = seluruh MAK (MAK tanpa rincian item) */
  noItem: string;
  /** uraian detail saat blokir diisi */
  uraian: string;
  nilai: number;
  keterangan: string;
  diubahOleh: string | null;
  /** waktu lokal Makassar */
  diubah: string;
}
