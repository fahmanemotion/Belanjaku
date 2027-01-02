# Belanjaku — PIP Makassar

Aplikasi pengelolaan belanja Politeknik Ilmu Pelayaran Makassar (Satker 287494).

- **Aplikasi:** Next.js 16 (App Router) + React 19 + TypeScript, tanpa library UI tambahan.
- **Database & login:** Supabase (PostgreSQL, Auth, Storage, Realtime).
- **Hosting:** Vercel (region fungsi `sin1` Singapura, dekat dengan database di `ap-southeast-1`).

> Semua data tersimpan di database: paket pengadaan (Nota Dinas s.d. BAST), dokumen belanja, rekap pencairan & pengesahan, pengguna, referensi,
> riwayat aktivitas, POK Detail, kartu **Pagu Belanja** (dari FA Detail yang diunggah), dan kartu **BLU & RM**
> (dari rekap pencairan & pengesahan). Yang **masih data contoh** dan diberi label *Data contoh*: grafik
> Target vs Realisasi dan panel Target per Jenis Belanja (lihat `lib/data.ts`).

## Alur dokumen

```
Kontrak (SPK, di atas Rp50 juta)
PPK: Nota Dinas & HPS ─▶ PP: Undangan ─▶ Penawaran ─▶ Evaluasi & BAHPL ─▶ PPK: SPK & SP ─▶ Serah Terima ─▶ Pembayaran ─▶ Validasi ─┐
                                                                                                           dokumen belanja Kontrak ▼
Kwitansi (sampai Rp50 juta)
PPK: Nota Dinas & HPS ─▶ Pejabat Pengadaan: Surat Pesanan ─▶ Nota Pembelian ─▶ PPK: Kwitansi, BAP & BAST ─▶ Validasi ─┐
  (semua dokumen Kontrak & Kwitansi boleh dikerjakan Operator Pengadaan;                                              │ otomatis setelah
   validasinya oleh Pejabat Pengadaan & PPK paket itu)                                                                │ keduanya memvalidasi
Belanja                         Pencairan                            Pengesahan                                       ▼
(satu baris satu kegiatan)      (Operator Pencairan)                 (Operator Pengesahan)                dokumen belanja Kwitansi
setelah divalidasi      ──▶     Daftar: centang → Cairkan     ──▶    Daftar: centang → Sahkan
                                Riwayat Pencairan                    Riwayat Pengesahan
status: Belum dicairkan         status: Dicairkan (CAIR-2026-…)      status: Disahkan (SAH-2026-…)
                                      ▲
Honorarium, gaji, remunerasi,         │
perjadin & invoice ───────────────────┘ dicatat langsung di menu Pencairan (tanpa pengadaan) oleh Bendahara
                                        Pengeluaran, Bendahara Pengeluaran Pembantu, atau Operator Pencairan
```

> Sejak v113 menu **Kwitansi** dan **Kontrak** disembunyikan (`MODUL_DISEMBUNYIKAN` di `lib/akses.ts`): semuanya dikerjakan di menu **Belanja**, termasuk
> tombol *Data penanda tangan* dan peringatan KPA & DIPA. Data dan formnya tidak berubah; kosongkan daftar itu untuk menampilkannya lagi.

### Alur satu pintu (sejak v122)

**Belanja → Validasi → Pajak → Pencairan → Pengesahan.** (Validasi sejak v130.) Tidak ada tahap yang bisa dilewati; layar dan database memeriksanya sama.

| Tahap | Yang terjadi | Dikerjakan |
| --- | --- | --- |
| **Belanja** | Semua kegiatan masuk dari sini, dua tabel: *Pengadaan* (Kwitansi & SPK, divalidasi Pejabat Pengadaan dan PPK) dan *Honor, Gaji, Perjadin & Invoice*. Operator Pengadaan langsung melihat tabel pertama (sejak v134), bendahara & Operator Pencairan langsung melihat tabel kedua, tanpa pilihan tab | Operator Pengadaan, PPK, Pejabat Pengadaan; bendahara & Operator Pencairan |
| **Validasi** | *Daftar Dokumen*: dokumen asli dicek **sudah disetor ke keuangan** dan **isinya sesuai** dengan data di aplikasi. Yang sesuai masuk Pajak, yang tidak sesuai dikembalikan dengan alasannya | Operator Pengesahan, bendahara |
| **Pajak** | *Daftar Belanja* (bruto) dihitung lalu **divalidasi**; potongannya dikunci, lalu langsung masuk *Blj Sdh Hitung Pajak* dan Pencairan. *Rekap Pajak* & *Riwayat Rekap Pajak* = catatan bendahara, pajak yang belum & sudah dibayar | Operator Pajak |
| **Pencairan** | Hanya yang pajaknya sudah divalidasi, dibayarkan sebesar **netto**. **RM dicairkan otomatis** begitu pajaknya divalidasi | Operator Pencairan, bendahara |
| **Pengesahan** | Yang sudah dicairkan, menurut sisa anggaran per MAK | Operator Pengesahan, bendahara |

**Perjadin tidak kena pajak**: dari Validasi langsung ke Pencairan (RM: dicairkan otomatis).

**Menu Validasi** (`components/modules/Validasi.tsx`; Operator Pengesahan, kedua bendahara & Administrator; peran lain melihat). Klik **Periksa** pada satu kegiatan, atau
centang beberapa lalu **Periksa Dokumen**. Jendelanya menampilkan data kegiatan dan, untuk Kwitansi & SPK, nomor serta tanggal tiap dokumennya, lalu
dua ceklis: *Dokumen asli sudah disetor ke keuangan* (tanggal & siapa yang menyerahkan; boleh disimpan dulu) dan *Isi dokumen asli sesuai dengan data
di aplikasi*. Baru setelah keduanya tercentang kegiatannya bisa divalidasi. **Tidak sesuai, kembalikan** memakai pengajuan perubahan yang sama: honor,
gaji, remunerasi, perjadin & invoice langsung kembali ke pencatatnya, sedangkan Kwitansi & SPK menunggu PPK / Pejabat Pengadaan membuka validasinya. Setiap kali
dokumennya diperbaiki, dokumen aslinya disetor dan dicocokkan lagi. Fungsi database: `tandai_dokumen_setor`, `validasi_dokumen`.

**Mundur hanya lewat pengajuan perubahan** (`lib/perubahan.ts`, `components/Perubahan.tsx`). Setelah maju dari Belanja, nilai dan dokumennya terkunci.
Petugas yang terkait menekan **Ajukan perubahan** dan menuliskan alasannya, lalu tahapnya dibuka **satu per satu dari yang terakhir**
(Pengesahan → Pencairan → Pajak → Validasi Dokumen → Validasi PPK & PP → Belanja) oleh petugas tahap itu; tahap yang belum gilirannya ditolak database. Rekap yang ditinggalkan dihitung ulang
(kosong = dihapus). Setelah diperbaiki, kegiatannya maju lagi lewat semua tahap. Pengaju bisa **menghentikan** dan petugas tahap bisa **menolak**;
kegiatannya lalu berjalan lagi dari tahap yang sudah terbuka. Fungsi database: `validasi_pajak`, `ajukan_perubahan`, `buka_perubahan`, `tutup_perubahan`.

0. **Kwitansi** (dulu bernama *Pengadaan*; alamatnya tetap `/pengadaan`) — alur dokumen dari Nota Dinas sampai BAST (lihat *Menu Kwitansi: alur dokumen* di bawah).
   Setelah Kwitansi, BAP & BAST terbit dan **divalidasi** Pejabat Pengadaan serta PPK, kwitansinya **otomatis menjadi dokumen belanja**
   jenis Kwitansi di menu Validasi (lihat *Operator Pengadaan & validasi*).
0. **Kontrak (SPK)** — pengadaan langsung dengan Surat Perintah Kerja (lihat *Kontrak: alur SPK* di bawah). Setelah dokumen
   pembayaran terbit dan **divalidasi** Pejabat Pengadaan serta PPK, kontraknya **otomatis menjadi dokumen belanja** jenis Kontrak (nomor SPK)
   di menu Validasi.
1. **Belanja** — **jalan pintas: satu baris untuk satu kegiatan** (sejak v85; Operator Pengadaan & Administrator). Isi Dokumen (Kwitansi / SPK),
   Kegiatan, Unit, MAK, Penyedia, tanggal & nomor Nota Dinas, lalu **Upload HPS**. Kwitansi: semua tahapnya terbit sekaligus dan menunggu validasi
   Pejabat Pengadaan & PPK. **SPK disimpan dalam tiga tahap** (sejak v99): **Persiapan** (Dokumen Pengadaan s.d. BAHPL), **Pelaksanaan** (SPK &
   Surat Pesanan), **Pembayaran** (BA Pemeriksaan s.d. Kuitansi). Tombol Simpan satu tahap juga menyimpan tahap sebelumnya yang belum tersimpan, jadi
   semuanya tetap bisa disimpan sekaligus. SPK yang belum lengkap dilanjutkan dari tombol **Isi Pelaksanaan / Isi Pembayaran** di tabelnya; dokumen
   yang sudah tersimpan diubah lewat tombol **Ubah** di kepala tahapnya (lihat *Mengubah dokumen yang sudah tersimpan*). **Rencana SPK** yang tercetak di Undangan bawaannya tanggal SPK. Kolom **Tgl & No. tiap dokumen** langsung tampil di
   bawah barisnya (Kwitansi 5 dokumen, SPK 16). Nomornya sudah terisi dari awal (lihat *Nomor dokumen* di bawah): menurut
   tanggal dokumennya. Tombol **Tulis manual / Otomatis** ada
   di kolom nomor masing-masing dan pilihannya diingat di perangkat itu. Tanggal Kwitansi & SPK terisi otomatis mengikuti Nota Dinas sampai diubah
   sendiri (lihat *Tanggal bawaan* dan *Tanggal dokumen SPK*). Penanda tangan, batas pelaksanaan, dan jam pembukaan ada di **Rincian lain**; **Tulis manual** untuk MAK dan
   **Ketik manual** untuk HPS ada di atas kolomnya. SPK menambah satu baris isian (bidang penyedia, pagu, jangka waktu). HPS di atas Rp50 juta memindahkan
   barisnya ke SPK. HPS boleh menyusul: barisnya disimpan di daftar **Menunggu HPS**, yang juga tampil di menu Kwitansi & Kontrak; dokumennya
   terbit begitu HPS diunggah dari salah satu menu itu. Di bawahnya tabel semua Kwitansi & SPK per sumber dana beserta posisinya sampai
   pengesahan dan tombol tahap berikutnya. Berkas: `lib/satuBaris.ts` (susunan isian tiap tahap), `components/BarisBelanja.tsx`,
   `components/TahapSpk.tsx`, `components/JendelaHps.tsx`. Kwitansi/SPK **tidak bisa dicatat langsung** tanpa paket.
   **Honorarium, gaji, remunerasi, perjadin & invoice (tagihan listrik, air, internet) tidak lewat pengadaan**: Bendahara Pengeluaran, Bendahara Pengeluaran Pembantu, dan Operator
   Pencairan mencatatnya dari menu **Belanja → Catat Honor, Gaji, Perjadin & Invoice** (sejak v122; `components/TabelLangsung.tsx`). Penerima honor dkk. dipilih per nama dari **Referensi → Nominatif Pegawai** dan
   **Narasumber** (`components/IsianPenerima.tsx`; ada tombol pilih sekaligus semua pegawai atau per status). Sejak v135 **Honorarium** hanya
   menampilkan pegawai dan **Honor Narsum** hanya narasumber; gaji & remunerasi hanya pegawai, perjadin boleh keduanya. **Unit kerja** tidak diisi untuk
   Honor Narsum & Invoice, **nomor dokumen** hanya diisi untuk Invoice (sejak v147; yang lain tersimpan sebagai `-`), dan **sumber dana** catatan baru selalu mengikuti tabel (RM / BLU) yang sedang dibuka. Jumlah
   bruto per orang boleh dirinci semuanya (nilai dokumen terjumlah sendiri) atau dikosongkan semuanya (nilai ditulis sendiri). Invoice memakai
   **Referensi → Penyedia** (nilai total tagihan).
   Pencatatnya bisa mengubah / menghapus dari tabel itu sampai pajaknya divalidasi (Perjadin: sampai dicairkan atau disahkan), dan semua peran bisa mencetak
   lembar dokumennya dari Belanja, Pencairan & Pengesahan (Daftar maupun Riwayat).
   Kwitansi & Kontrak ditolak database bila dicatat langsung.
2. **Pencairan** — Operator Pencairan membuka **Daftar** Pencairan (nilai bruto, pajak, dan netto dibayarkan), **mencentang** kegiatan yang dibayarkan ke
   penyedia/pihak ketiga (kotak centang per baris, centang satu halaman, atau *Pilih semua*; jumlah & total tampil di
   bar ceklist bawah), lalu klik **Cairkan** (isi tanggal, jenis pembayaran LS/GU/TUP, No. SP2D/SPM bila ada).
   Kegiatan terpilih hilang dari Daftar, pindah ke **Riwayat Pencairan** sebagai histori kegiatan yang dibayarkan,
   dan otomatis masuk Daftar Pengesahan.
3. **Pengesahan** — Operator Pengesahan membuka **Daftar** Pengesahan (berisi kegiatan yang sudah dicairkan), mencentang
   kegiatan yang disahkan, lalu klik **Sahkan**. Kegiatan pindah ke **Riwayat Pengesahan**. Tanggal pengesahan tidak boleh
   sebelum tanggal pencairan. **Di sinilah sisa anggaran berlaku**: form Sahkan menampilkan *Sisa anggaran per MAK* dan
   tombol Sahkan terkunci bila total kegiatan terpilih pada suatu MAK melebihi sisanya (lihat *Sisa anggaran saat pengesahan*).

- **Pajak** (sejak v102; `lib/pajak.ts`, `components/modules/Pajak.tsx`) — tabel RM dan BLU terpisah, **Perjadin tidak masuk**. Ada empat tabel:
  **Daftar Belanja** (semua kegiatan yang belum dicairkan, nilai bruto; dicentang lalu **Validasi**, pindah ke Pencairan), **Blj Sdh Hitung Pajak** (semua yang
  sudah divalidasi, dengan bruto, pajak, netto & posisinya), **Rekap Pajak** (catatan bendahara, pajak yang belum dibayar: hanya
  yang dipotong, tanpa bruto & netto; dicentang lalu **Bayar Pajak** menjadi satu rekap `PJK-2026-0001`; saringan bulan validasi, jenis dokumen & jenis pajak), dan
  **Riwayat Rekap Pajak** (sejak v131: satu baris satu rekap yang sudah dibayar, dengan PPN, PPh, total, tanggal bayar & No. billing / NTPN yang boleh menyusul;
  diklik untuk melihat kegiatannya; saringan bulan bayar; mengikuti tahun anggaran kegiatannya; tombol **Batal** (v132) mengeluarkan satu kegiatan yang salah, kembali ke Rekap Pajak). Bayar hanya penanda (v129), tidak menahan Pencairan
  (`components/RekapPajak.tsx`, `components/RiwayatRekapPajak.tsx`). Kegiatan yang bertanda **Belum diisi** tidak bisa divalidasi.
  Kolom **Pajak** memuat PPN dan PPh, **Total Netto** = nilai − pajak. Potongan tiap kegiatan:
  - **Dicatat Operator Pajak** (sejak v118; Administrator & kedua bendahara juga bisa) lewat ikon pensil: jendela **Atur pajak kegiatan** terbuka
    sudah terisi PPN, jenis PPh, dan tarif menurut aturan di bawah; tinggal diperiksa, diubah bila perlu (persen, pilihan tarif resmi, atau rupiah),
    lalu disimpan. PPh 21 punya tiga kategori (sejak v119); dokumen yang penerimanya beda kategori terisi **PPh 21 campuran** dalam rupiah.
    Isi jendelanya mengikuti jenis dokumen (sejak v120): **Honorarium, Honor Narsum, Gaji & Remunerasi** hanya PPh 21 tanpa PPN; **Kwitansi, Kontrak & Invoice**
    PPN dan PPh 22, PPh 23, PPh Final, atau Tanpa PPh. Yang sudah dicatat bertanda **Manual** dan bisa dikembalikan ke aturan; yang belum bertanda **Aturan** atau **Belum diisi**.
  - **Aturan** — tarif tiap kelompok belanja (`ATURAN_BAWAAN` di `lib/pajak.ts`), menurut pajak yang dipungut PIP Makassar (sejak v117). Tidak ada
    jendela pengaturannya sejak v118; isi tabel `aturan_pajak` (kosong) tetap dibaca bila suatu saat diperlukan tarif khusus satu tahun anggaran:

    | Pajak | Untuk | Tarif | Dasar hukum |
    | --- | --- | --- | --- |
    | PPh 21 PNS | honor PNS, TNI, Polri | golongan I–II 0%, III 5%, IV 15% (final); 2,5% juga bisa dipilih | PP 80/2010 Pasal 4 |
    | PPh 21 Non PNS | honor selain PNS | 5% dari honor | ketetapan PIP Makassar (PMK 168/2023 Pasal 12 & 16 menghitung 5% dari 50% honor) |
    | PPh 21 Luar Negeri | honor narasumber luar negeri | 20% dari honor | UU PPh Pasal 26 |
    | PPh 22 | pengadaan barang | 1,5% bila di atas Rp2 juta | PMK 51/2025 Pasal 3 |
    | PPh 23 | pemeliharaan & jasa | 2% | PMK 141/PMK.03/2015 Pasal 1 |
    | PPh Final | pekerjaan konstruksi | 1,75% kualifikasi kecil, 2,65% menengah/besar/spesialis, 4% tanpa sertifikat | PP 51/2008 yang diubah PP 9/2022, Pasal 3 |
    | PPN | barang & jasa ber-PPN | 11% (12% × 11/12) bila di atas Rp2 juta | PMK 59/PMK.03/2022 Pasal 18; PMK 131/2024 |

    Kwitansi & Kontrak dikelompokkan menurut akunnya. **Konstruksi** = SPK ber-JNS PKR **KONST** atau akun gedung, jalan & jaringan; akun pemeliharaan
    menjadi konstruksi bila penyedianya KONST di Referensi (dikecualikan dari PPh 23). Tarif konstruksi selain 1,75% dipilih di kegiatannya.
  - **Honorarium & Honor Narsum** dihitung database per penerima (`pph21_honorarium`, tanpa nama atau jumlah per orang) menurut golongannya di Referensi: pegawai PNS
    dari kolom Golongan, narasumber dari pilihan **Golongan (untuk PPh 21)**. Bertanda **Belum diisi** bila golongannya kosong, ada pegawai non PNS
    (PPPK, pegawai BLU, lainnya; PPh 21-nya digabung dengan gaji memakai tarif efektif bulanan), atau jumlah per orang belum dirinci padahal golongannya berbeda.
  - Gaji dan remunerasi bawaannya ditulis manual; selama kosong bertanda **Belum diisi** dan dihitung Rp0.
  Dasar pengenaan = nilai sebelum PPN; dokumen yang paketnya tanpa PPN tidak dipotong PPN. Izin mencatat: `pajak.kelola`;
  peran lain yang punya menu Pajak hanya melihat. Tabel `pajak_belanja` & `aturan_pajak`.
- Bendahara Pengeluaran, Bendahara Pengeluaran Pembantu, dan Administrator boleh mencairkan maupun mengesahkan. Operator Pencairan dan Operator Pengesahan masing-masing **hanya satu akun aktif**.
- **Tabel per sumber dana**: Kwitansi, Kontrak, Belanja, Pencairan, Pengesahan, dan Pajak punya **tabel RM** dan **tabel BLU** sendiri.
  Tombol **RM | BLU** di bawah judul halaman memindah tabel (ringkasan jumlah & nilai tiap dana tampil di tombolnya); kartu
  ringkasan, tab, dan tabel di bawahnya mengikuti dana yang dipilih. Pilihan ini sama di semua modul itu dan diingat di
  browser; PPK dan Pejabat Pengadaan selalu mulai dari tabel sumber dananya sendiri. Bila pencarian/saringan cocok dengan data di tabel dana lain, muncul ajakan **Buka tabel …**. Dashboard tetap gabungan.
- **Hak tulis per sumber dana** (`danaPeran` di `lib/data.ts`): di menu Kwitansi & Kontrak, PPK RM dan Pejabat Pengadaan RM hanya membuat,
  mengubah, membatalkan, dan menghapus dokumen di tabel RM; PPK BLU dan Pejabat Pengadaan BLU di tabel BLU. Tabel dana lain tetap bisa
  dibuka dengan tanda **Lihat saja**: rincian dan cetak tersedia, tombol tulis tidak tampil (database juga menolak). Bendahara Pengeluaran,
  Bendahara Pengeluaran Pembantu, dan Operator Pencairan tidak dibatasi sumber dana dalam tugasnya. **Operator Pengadaan** juga tidak dibatasi:
  paket yang dibuatnya mengikuti tabel yang sedang dibuka.
- **Tahun anggaran: satu pilihan untuk semua menu** (`components/PilihTahun.tsx`, `tahunAktif` di StoreProvider). Tahun yang dipilih di
  Dashboard, Perencanaan, Kwitansi, Kontrak, Belanja, Pencairan, Pengesahan, atau Pajak langsung berlaku di menu lainnya (juga KPA & DIPA di
  Referensi). Isi tabel, kartu, dan tab hanya tahun itu: belanja menurut tanggal dokumen, paket menurut tanggal nota dinas, rekap menurut tahun
  dokumen di dalamnya. Pilihan diingat selama tab browser terbuka; setelah keluar kembali ke tahun berjalan. Sejak v157 data di tahun lain
  tidak diberitahukan, dan **tahun yang sudah lewat terkunci**: semua peran hanya bisa melihat, mencetak, dan mengunduh; yang bisa menambah,
  mengubah, atau menghapus datanya hanya Administrator (dijaga database, `app.kunci_tahun_lewat`; di layar `tahunTerkunci`). Dokumen baru bertanggal hari ini; bila tahun lain yang dibuka, 1 Januari (tahun depan)
  atau 31 Desember (tahun lalu) — setelah disimpan, tahun mengikuti tanggal dokumennya. Di Perencanaan pilihan tahun terkunci selama ada
  isian target yang belum disimpan. Riwayat Aktivitas dan Pengguna tidak dibagi per tahun.
- Setiap Cairkan/Sahkan membentuk **rekap bernomor** (CAIR-… / SAH-…) berisi **satu sumber dana**: kegiatan yang dicentang
  di tabel RM menjadi rekap RM, di tabel BLU menjadi rekap BLU. Centang di tabel lain tetap tersimpan sampai diproses.
- **Riwayat** menampilkan **tabel rekapan** per sumber dana: Uraian (mis. *Pencairan 01*, *Pengesahan 01*), tanggal, dan nominal.
  Tombol **Lihat daftar** di kolom Aksi mengganti tabel itu dengan daftar kegiatan yang sudah dicairkan / disahkan pada
  rekap tersebut; tombol *Kembali ke tabel rekapan* untuk kembali. Uraian mengikuti nomor rekap (CAIR-2026-0001 → Pencairan 01).
- Rekap tidak bisa dibatalkan (sejak v122). Kegiatan yang keliru dikeluarkan dari rekapnya lewat **pengajuan perubahan** (lihat *Alur satu pintu*);
  jumlah & total rekapnya dihitung ulang, dan nomor rekap yang menjadi kosong tidak dipakai lagi.
- Semua langkah (catat, ubah, hapus, validasi, rekap, pengajuan perubahan) tercatat di **Riwayat Aktivitas**; nomor dokumen dan nomor rekap bisa dilacak.
  Riwayat tampil sebagai **tabel per tanggal** (Jam · Operator · Aktivitas · Dokumen · Modul · Rincian); kolom Rincian meringkas
  perubahan (Sebelum → Sesudah) dan catatan, tombol panah membuka tabel perubahan lengkap ("Buka semua rincian" untuk semua baris).
  Di HP tiap aktivitas tampil sebagai kartu.
  Sejak v156 saringan, pencarian, dan jumlahnya dikerjakan database atas **semua** catatan; aplikasi hanya mengunduh 25 baris halaman yang dibuka,
  dan hanya menu Aktivitas yang sedang terbuka yang memantau aktivitas baru. Ekspor CSV mengambil semua catatan yang cocok. Riwayat tidak pernah dihapus.

### Menu Kwitansi: alur dokumen

Mengikuti berkas `NODIN_KWITANSI.xlsx` (sheet pertama s.d. terakhir). Satu **paket** (`PKT-2026-0001`) berjalan 4 tahap:

| Tahap | Pelaku | Isian | Dokumen tercetak |
|---|---|---|---|
| 1. Nota Dinas & HPS | **PPK** | Pekerjaan, unit kerja, sumber dana, MAK (dari FA Detail atau **ditulis manual**), nomor & tanggal Nota Dinas, **tabel HPS bergaya Excel** (uraian, jumlah, satuan, harga satuan, keterangan — satu baris satu barang/jasa), PPN 11% | Nota Dinas *Perintah Pengadaan Barang/Jasa*, HPS (*Daftar Paket Pekerjaan*) |
| 2. Surat Pesanan | **Pejabat Pengadaan** | Penyedia (pilih dari Referensi atau tambah baru) + data pembayarannya, nomor & tanggal SP, batas waktu (hari); tabel barang yang dipesan tampil di bawahnya | Surat Pesanan |
| 3. Nota Pembelian | **Pejabat Pengadaan** | Nomor & tanggal nota, **tabel harga** satuan pembelian per barang (bawaan = HPS; total tidak boleh melebihi HPS), PPN 11% | Nota / Bukti Pembelian |
| 4. Kwitansi, BAP & BAST | **PPK** | Nomor & tanggal Kwitansi, BAP, BAST; tanda √ otomatis di Lampiran BAP (*MEMENUHI*) dan Lampiran BAST (*Keterangan*, bila barangnya tidak punya keterangan sendiri); tabel lampiran tampil di bawahnya | Kwitansi + Lampiran, BAP + Lampiran, BAST + Lampiran, Tanda Terima (unit pengguna), Daftar Kelengkapan *DOKUMEN KW* |

- **Isian barang/jasa bergaya Excel** (form Nota Dinas & HPS dan Nota Pembelian). Kolomnya sama dengan sheet HPS
  (No · Uraian · Jumlah · Satuan · Harga Satuan · Total Jumlah · Ket), lalu baris JUMLAH, PPN 11% (kotak centang), TOTAL JUMLAH,
  dan terbilang yang dihitung langsung.
  - **Satu baris = satu barang/jasa**: setiap baris di kolom Uraian bisa langsung diisi Jumlah, Satuan, Harga Satuan, dan Ket — tidak
    ada lagi baris spesifikasi bertanda `-`. Keterangan barang ditulis langsung di teks Uraian (mis. `Solar non subsidi`).
    Spesifikasi pada paket lama menjadi baris uraian tersendiri di bawah barangnya saat Nota Dinas-nya diubah — langsung bertanda
    merah dengan petunjuk di atas tabel: isi jumlah, satuan, dan harganya, atau (bila hanya keterangan) tulis di Uraian barangnya
    lalu hapus barisnya. Di rincian paket, lampiran Surat Pesanan/Kwitansi, dan tabel Nota Pembelian, spesifikasi lama tampil di
    bawah barangnya tanpa tanda `-`; dokumen cetaknya tetap memuat baris `- …` seperti format Excel.
  - **Keyboard**: `Tab` / `Shift+Tab` pindah kolom; `Enter` turun ke baris berikutnya dan kembali ke kolom tempat mulai menekan Tab
    (di baris terakhir yang sudah terisi menambah baris baru); `Shift+Enter` naik; panah pindah sel; `Alt/⌥+Enter` menyisipkan baris
    kosong di bawah; `F2` menyunting isi sel; `Esc` keluar dari sel. Tombol **+** / tempat sampah di ujung baris menyisipkan baris di
    bawahnya / menghapus baris.
  - **Blok sel seperti Excel** (tabel HPS, harga Nota Pembelian, dan lampiran Surat Pesanan / Kwitansi): seret mouse dari sel ke sel,
    `Shift`+klik, atau `Shift`+panah untuk memblok beberapa baris dan kolom; klik **nomor baris** untuk baris penuh (seret untuk
    beberapa baris), klik **judul kolom** untuk kolom penuh (`Shift`+klik judul lain menambah kolom), klik judul **No.** atau
    `Ctrl/⌘+A` untuk semua sel. Blok disorot oranye beserta judul kolom & nomor barisnya; menyeret ke tepi bingkai tabel menggulir
    tabel dengan sendirinya.
    - `Ctrl/⌘+C` menyalin blok sebagai sel-sel Excel (angka tanpa titik ribuan) dan menandainya
      dengan garis putus-putus (`Esc` menghapus tanda itu); `Ctrl/⌘+X` memotong; `Delete` / `Backspace` mengosongkan semua sel blok.
    - `Ctrl/⌘+V` menempel salinan Excel mulai **sel kiri-atas blok**, sel per sel seperti di Excel, lalu sel hasil tempel menjadi blok
      terpilih. Satu nilai yang ditempel ke blok mengisi semua selnya (mis. satuan "unit" untuk 10 baris sekaligus), satu baris
      salinan diulang ke tiap baris blok, dan blok semua sel + tempel = seluruh daftar diganti. Kolom No. dan Total Jumlah terisi
      otomatis.
    - Klik sekali memilih sel (ketikan mengganti isinya), klik dua kali atau `F2` menyunting isinya; mengetik saat ada blok mengisi sel
      aktif dan blok kembali satu sel. Di HP/tablet sel cukup diketuk seperti biasa.
  - **Upload HPS** (`lib/bacaHps.ts`, `lib/pdfTabel.ts`) untuk pekerjaan yang rinciannya banyak: pilih berkas **Excel (.xlsx)** atau
    **PDF** cetakan Excel (bukan hasil pindai). Berkas dibaca di browser dan tidak disimpan di server; isinya diperiksa dulu di jendela
    yang sama dengan *Atur kolom & baris…*, lalu **Masukkan**. Kolom dikenali dari judulnya (No, Uraian, Volume, Satuan, Harga
    Satuan); **Jumlah, PPN, dan total di berkas tidak dipakai** — dihitung aplikasi — tetapi jumlahnya dibandingkan agar selisihnya
    terlihat. Berkas Excel dengan beberapa lembar: lembar yang paling mirip HPS dipilih, bisa diganti. PDF yang tabelnya terpotong ke
    halaman kanan disatukan lagi. Excel lebih persis daripada PDF karena angka di PDF sudah dibulatkan.
  - **Angka pecahan**: volume sampai 4 dan harga satuan sampai 2 angka di belakang koma (ketik koma, mis. `143,255`), tampil dan
    tercetak apa adanya. Nilai tiap baris dibulatkan ke rupiah, sehingga JUMLAH, PPN, dan TOTAL selalu bulat dan sama di layar,
    cetakan, dan database.
  - **Baris judul kelompok** (mis. *B. PEKERJAAN SIPIL*, *1. Pekerjaan Dinding*): tebal, tanpa jumlah & harga, nomor barang di bawahnya
    mulai lagi dari 1. Dikenali saat upload / tempel; bisa juga dijadikan judul lewat tombol **T** di ujung baris.
  - **Tempel dari catatan Excel / draft RAB / Google Sheets.** Blok baris-baris barang di Excel — boleh ikut judul dokumen, judul
    kolom, baris kelompok, subtotal, PPN, total, terbilang, dan tanda tangan — salin, lalu tempel (`Ctrl/⌘+V`) di sel mana pun di
    tabel atau klik **Tempel dari Excel** (`lib/tempelExcel.ts`):
    - kolom dikenali dari **judul kolomnya dalam urutan apa pun** — Uraian/Nama Barang/Item, Spesifikasi/Merk, Volume/Vol/Qty/Banyaknya,
      Satuan/Sat/Unit, Harga Satuan/Harga/@/Unit Price, Jumlah (Rp)/Total/Jumlah Biaya/Amount, Keterangan/Ket, No — termasuk judul
      dua baris, baris nomor kolom (1, 2, 3 …), dan sel gabungan seperti sheet *HPS NODIN*. Tanpa judul, arti kolom ditebak dari isinya
      (jumlah × harga = total, satuan umum, kolom teks paling kiri = uraian); salinan yang susunannya sama dengan tabel aplikasi
      ditempel berurutan mulai dari kolom yang dipilih seperti di Excel;
    - baris judul dokumen, subtotal, JUMLAH / PPN / TOTAL / TERBILANG, dan judul kolom yang berulang dilewati; baris kelompok (A, B, I,
      II, "1" yang punya anak "1.1", kode akun 521211 …) menjadi **baris judul**; baris "- …" dan baris tanpa angka masuk sebagai baris uraian tersendiri
      (tanda "-" dibuang) yang jumlah, satuan, dan harganya bisa diisi; isi kolom Spesifikasi dan baris kedua dst. sel berbaris
      banyak digabung ke Uraian barisnya (dipisah koma);
    - angka "Rp1.500.000,-", "1,500,000.00", dan volume bersatuan "10 pcs" / "5 org x 2 hr" terbaca; harga satuan dihitung dari
      total ÷ jumlah bila kolom harga satuan tidak ada; salinan yang memuat baris PPN mencentang PPN 11%;
    - hasilnya langsung masuk mulai sel kiri-atas blok yang dipilih, baris per baris (seperti tempel di Excel; isian yang tidak dimuat
      salinan tetap); bila kursor tidak di sel mana pun, ditambahkan di bawah barang yang ada. Salinan yang susunan kolomnya sama
      cukup ditandai blok hasil tempel; bila kolom dikenali dari judul/isinya, ada baris yang dilewati, atau ada catatan, **bilah
      hasil** di atas tabel menyebutnya, dengan tombol **Atur kolom & baris…** (ubah arti tiap kolom, jenis tiap baris — barang / judul / lewati —
      dan cara memasukkan: tambahkan di bawah, timpa mulai baris tertentu, atau ganti semua) dan **Urungkan**. Salinan yang belum
      meyakinkan (mis. tanpa kolom angka) langsung membuka dialog itu; barang hasil tempel yang belum lengkap ditandai merah;
    - satu kolom saja (mis. kolom Jumlah atau Harga) bisa ditempel ke beberapa baris sekaligus.
  - **Urungkan / ulangi** seperti Excel: `Ctrl/⌘+Z`, `Ctrl/⌘+Shift+Z` atau `Ctrl+Y`, atau tombol panah di atas tabel.
  - **Salin ke Excel** menyalin tabel (judul kolom, JUMLAH/PPN/TOTAL) untuk ditempel di Excel — juga ada di lampiran
    Surat Pesanan dan Kwitansi. Hasil salinan bisa ditempel kembali ke tabel.
  - **Nota Pembelian**: kolom harga atau tabel nota/penawaran penyedia bisa ditempel; barisnya dicocokkan dengan barang paket
    **menurut nama** (urutan boleh berbeda), bila tidak bisa menurut urutan; baris yang tidak cocok dan jumlah yang berbeda dengan
    HPS disebutkan di bilah hasil.
  - Baris kosong tidak ikut disimpan. Bila simpan gagal, sel yang belum benar ditandai merah dan kursor pindah ke sel pertama.
    Batas sama dengan database: **300 baris**; harga di atas harga satuan HPS di Nota
    Pembelian ditandai kuning (boleh selama total tidak melebihi HPS).
  - Begitu ada yang diketik, `Esc` atau klik di luar form **tidak menutup form** agar isian tidak hilang — tutup lewat **Batal** / **×**.
  - Form Surat Pesanan dan Kwitansi, BAP & BAST menampilkan lampiran barangnya dengan tabel yang sama (tanpa isian);
    kolom *Memenuhi* mengikuti centang tanda √ dan kolom *Ket* tampil bila ada keterangan.

- **Nomor dokumen** (sejak v90) `PL.102/<KODE>/PPK-<RM|BLU>/KW/<BBTTUU>/PIP.MKS-<tahun>`, mis. `PL.102/HPS/PPK-BLU/KW/122902/PIP.MKS-2026`.
  Kode: Nota Dinas `HPS`, Surat Pesanan `SP`, Nota Pembelian `NT`, BA Pemeriksaan `BAPP`, BAST `BAST`, Kwitansi `KW`. Enam angka
  tengahnya = bulan, tanggal, dan nomor urut dokumen pada tanggal itu, dihitung per sumber dana; satu kegiatan memakai nomor urut yang sama
  untuk dokumen bertanggal sama. Tiap dokumen bisa **Otomatis** atau **Tulis manual** (bagian tengahnya saja, atau nomor lengkap berpola lain).
  **Nomor tidak boleh kembar**, otomatis maupun manual: satu nomor urut hanya milik satu kegiatan (RM dan BLU terpisah), nomor berpola lain
  tidak boleh sama dengan nomor paket lain, dan dua dokumen dalam satu paket tidak boleh bernomor sama. Form menolaknya (termasuk terhadap
  nomor di baris *Menunggu HPS*), begitu juga database. Nomor lama (`KO-`/`KW-` dengan bulan Romawi) tetap apa adanya.
- **Nomor ganda diperingatkan saat diketik** (sejak v100): kolomnya merah dengan keterangan pemakainya (*Dipakai PKT-…* atau *Sama dengan BAST*),
  dan kotak *Nomor ganda, belum bisa disimpan* menyebut nomor yang masih kosong. Larangannya kini berlaku untuk semua dokumen, di layar dan database:

  | Nomor | Tidak boleh sama dengan |
  | --- | --- |
  | Dokumen Kwitansi & SPK (dan honorarium, gaji, remunerasi, perjadin yang dicatat sebelum v147) | nomor dokumen lain pada tahun anggaran yang sama, apa pun jenis dan sumber dananya |
  | Surat Penawaran, Surat Permohonan Pembayaran, invoice | surat lain dari **penyedia yang sama** pada tahun yang sama (penyedia lain boleh) |
  | No. Dokumen di Pencairan & Pengesahan | rekap lain pada tahun yang sama; rekap RM yang pencairannya dibuat otomatis tetap memakai nomor pengesahannya |

  Besar-kecil huruf dan spasi diabaikan. Isian tanpa angka (mis. *Tanpa nomor*) bukan nomor, jadi boleh berulang. Nomor dokumen yang dihapus atau
  rekap yang dibatalkan bisa dipakai lagi. Dokumen yang sudah ada sebelum v100 tidak diubah; yang diperiksa hanya nomor yang baru ditulis atau diganti.
- **Tanggal bawaan** (Kwitansi): Surat Pesanan = Nota Dinas; BA Pemeriksaan & BAST = Nota Pembelian; Kwitansi = BAST. Semuanya bisa diubah sendiri.
- **Terbilang** (*… Rupiah.*), hari & tanggal dalam huruf di BAP/BAST (*Kamis tanggal Delapan Bulan Oktober Tahun Dua Ribu Dua Puluh Enam*),
  dan PPN 11% dihitung otomatis (PPN dibulatkan ke rupiah terdekat).
- **Penanda tangan**: PPK paket (yang menerbitkan Nota Dinas) dan Pejabat Pengadaan yang menerbitkan Surat Pesanan. NIP, pangkat/golongan,
  serta nomor & tanggal **SK penunjukan PPK** (dicetak di BAP) diisi Administrator di modul **Pengguna** atau oleh pejabatnya sendiri lewat
  tombol **Data penanda tangan** di menu Kwitansi. Isian yang kosong tercetak titik-titik.
- **Data penyedia** (pimpinan, jabatan, alamat, NPWP, bank, rekening) wajib lengkap saat Surat Pesanan; perubahannya ikut tersimpan di Referensi.
  Saat kwitansi terbit, data penyedia & pejabat **disalin ke paket** sehingga cetakan ulang tetap sama walau referensi berubah.
- **Ubah & batal**: satu tahap bisa diubah pelakunya selama tahap berikutnya belum terbit. Tahap terakhir bisa **dibatalkan** (wajib alasan)
  agar tahap sebelumnya bisa diperbaiki; isiannya tetap tersimpan untuk diterbitkan ulang. Membatalkan kwitansi mengeluarkan dokumen
  belanjanya dari Daftar Pencairan. Kwitansi yang **sudah dicairkan** tidak bisa diubah atau dibatalkan. Paket hanya bisa **dihapus**
  selama masih di tahap Nota Dinas.
- Dokumen belanja hasil paket hanya diubah lewat paketnya (rincian paket di menu Belanja, Kwitansi, atau Kontrak).
- Operator Pengadaan dan Administrator boleh menjalankan semua tahap (memilih PPK / Pejabat Pengadaan penanda tangan). Peran lain hanya melihat dan mencetak.
- **PPK per sumber dana**: paket RM ditangani **PPK RM**, paket BLU ditangani **PPK BLU**. Pilihan PPK di Nota Dinas mengikuti sumber dana,
  PPK hanya bisa membuat Nota Dinas untuk sumber dananya, dan cetak dokumen belanja menawarkan PPK sesuai sumber dana dokumen.
  (Sejak 20 Des 2026 menggantikan peran tunggal "PPK"; akun PPK lama dipindah ke PPK BLU — migrasi `20261220180000_ppk_rm_blu.sql`.)
- **Cetak**: tombol cetak pada tiap tahap atau *Cetak semua* di rincian paket; pilih dokumen di bar atas pratinjau. Kertas A4. Sejak v93
  pratinjau sudah berupa lembar A4 yang sama dengan hasil cetaknya (`components/LembarDokumen.tsx`, `lib/lembar.ts`): dokumen yang
  panjang dibagi menjadi beberapa lembar, **kop surat dan kaki halaman hanya di lembar pertama** (kakinya selalu di dasar kertas), dan
  judul kolom tabel diulang di lembar berikutnya. Baris jumlah tidak dipisah dari barang terakhir, tanda tangan tidak berdiri sendiri.
  SPK, BAHPL, dan dokumen padat lain dirapatkan bila hanya lewat sedikit dari satu halaman. Tanggal, judul, dan alamat web dari browser
  tidak ikut tercetak. Di jendela cetak browser pilih ukuran **A4** dan margin **Default**; di Chrome & Edge ukurannya tetap A4 walau
  *Scale* bukan 100%, di browser lain pilih skala **100%**.
  Kop surat & logo kaki halaman **tertanam di kode** (`lib/gambarDokumen.ts`, data URI) sehingga tidak ada file gambar
  terpisah yang perlu diunggah; motto kaki halaman memakai huruf *Brush Script MT* (tersedia di Windows & macOS).

### Kontrak: alur SPK

Menu **Kontrak** (`/kontrak`) untuk pengadaan langsung bernilai di atas Rp50 juta (format dokumen mengikuti berkas contoh
pengadaan langsung dengan SPK yang dipakai PPK). Paket alur Kontrak tersimpan di tabel yang sama (`paket_pengadaan.alur = 'Kontrak'`, isian tiap
tahap di kolom `kontrak`), tetapi tidak tampil di menu Kwitansi.

| Tahap | Pelaku | Isian | Dokumen cetak |
|---|---|---|---|
| 1. Nota Dinas & HPS | **PPK** | Seperti alur Kwitansi + nama kegiatan, jenis pengadaan, JNS PKR (BRG / KONST), pagu, jangka waktu (hari kalender), bidang/sub bidang penyedia. HPS tidak boleh melebihi pagu | Nota Dinas HPS, HPS |
| 2. Dokumen Pengadaan & Undangan | **Pejabat Pengadaan** | Penyedia + data pembayarannya, nomor & tanggal dokumen pengadaan dan undangan, jadwal pemasukan / pembukaan / SPK, masa berlaku penawaran | Jadwal, Lembar Data Pengadaan, Spesifikasi Teknis, Daftar Kuantitas & Harga, Undangan |
| 3. Penawaran | **Pejabat Pengadaan** | Nomor & tanggal surat penawaran, waktu pelaksanaan ditawarkan, harga satuan penawaran (total ≤ HPS) | Tanda Terima Penawaran |
| 4. Evaluasi, Negosiasi & BAHPL | **Pejabat Pengadaan** | Tanggal & nomor masing-masing BA Pembukaan / Evaluasi / Klarifikasi & Negosiasi / BAHPL, jam pembukaan, kelengkapan penawaran, harga hasil negosiasi (total ≤ penawaran) | BA Pembukaan, BA Evaluasi, BA Klarifikasi & Negosiasi + lampiran, BAHPL |
| 5. SPK & Surat Pesanan | **PPK** | Nomor & tanggal SPK dan SP; batas selesai = tanggal SP + jangka waktu − 1 | SPK, Syarat Umum SPK, Surat Pesanan, Tanda Terima Dokumen |
| 6. Pemeriksaan & Serah Terima | **PPK** | BA Pemeriksaan, BAST, BAPHP (serah terima hasil pekerjaan ke KPA), paling lambat hari terakhir kontrak kecuali *Terlambat* | BA Pemeriksaan + lampiran, BAST + lampiran, BA Serah Terima ke KPA, Tanda Terima Barang (Yang Menerima, Yang Menyerahkan, Yang Mengetahui = PPK) |
| 7. Dokumen Pembayaran | **PPK** | BA Pembayaran, nomor & tanggal kuitansi → **dokumen belanja jenis Kontrak**. Nomor & tanggal surat permohonan pembayaran dari penyedia boleh diisi (sejak v99): nomornya dicetak di BA Pembayaran, bila kosong tercetak titik-titik | Resume Kontrak, BA Pembayaran, Kwitansi, Daftar Kelengkapan SPK |

- **Tanda √ otomatis** (sejak v111): Lampiran BA Pemeriksaan, Lampiran BAST, dan Daftar Kelengkapan kolom *ADA* (dokumen yang sudah terbit;
  *Surat Pembayaran kepada PIP* tercentang bila nomor suratnya sudah dicatat di tahap Pembayaran).
- **Nomor dokumen SPK** (sejak v91) memakai `KO`: `PL.102/<KODE>/<PPK|PP>-<RM|BLU>/KO/<BBTTUU>/PIP.MKS-<tahun>`, mis.
  `PL.102/SPK/PPK-BLU/KO/122902/PIP.MKS-2026`. Kode PPK: Nota Dinas `HPS`, SPK `SPK`, Surat Pesanan `SP`, BA Pemeriksaan `BAPP`, BAST `BAST`,
  BAPHP `BAPHP`, BA Pembayaran `BAP`, Kuitansi `KW` (sejak v92; `PL.102/KW/PPK-BLU/KO/…`, dibedakan dari Kwitansi oleh `KO`). Kode Pejabat Pengadaan (`PP`): Undangan `PNW`, BA Pembukaan `PBK`, BA Evaluasi `BA.EV`, BA Klarifikasi &
  Negosiasi `BA.KTN`, BAHPL `BAHPL`; Dokumen Pengadaan tanpa kode (`PL.102/PP-BLU/KO/…`). Aturan enam angka, Otomatis / Tulis manual, dan
  larangan nomor kembar sama dengan Kwitansi, tetapi nomor urutnya dihitung sendiri. Surat penawaran memakai nomor
  dari penyedia. Nomor yang sudah terbit dengan pola lama tetap apa adanya.
- **Dokumen dari penyedia tidak dicetak dari aplikasi** (sejak v97): surat penawaran beserta spesifikasi & daftar harganya, surat permohonan
  pembayaran, dan kwitansi penyedia. Nomor, tanggal, dan harga penawarannya tetap dicatat di tahap 3 karena dipakai BA Pembukaan, BA Evaluasi, BA
  Negosiasi, dan BAHPL.
- **JNS PKR** (jenis pekerjaan, sejak v104): `BRG` atau `KONST`, menentukan naskah Syarat Umum SPK (SSUK Barang, 25 pasal; SSUK Konstruksi, 30 pasal) yang
  dicetak. Dipilih di baris isian SPK menu Belanja atau di form Nota Dinas menu Kontrak, tersimpan di `kontrak.nd.jnsPkr`; paket sebelum v104 memakai BRG.
  Sejak v114 penyedia di Referensi juga punya JNS PKR: begitu penyedianya dipilih di baris SPK, JNS PKR terisi sendiri dan tetap bisa diubah di sana.
  Kedua naskah ada di `lib/ssuk.ts`. Kotak paraf dicetak di akhir setiap halamannya.
- **Tanggal dokumen SPK** (sejak v114) terisi otomatis dari tanggal Nota Dinas dan tetap bisa diubah sendiri; dokumen sesudahnya ikut bergeser, dan
  tombol ↺ mengembalikannya ke tanggal otomatis. Polanya (hari kalender, di `lib/satuBaris.ts`): Dokumen Pengadaan = Nota Dinas; Undangan + 1 hari;
  batas pemasukan & Surat Penawaran + 1 hari setelah Undangan; BA Pembukaan s.d. BAHPL + 1 hari setelah Penawaran; SPK & Surat Pesanan + 1 hari
  setelah BAHPL; semua dokumen pembayaran (BA Pemeriksaan s.d. Kuitansi) pada **hari terakhir kontrak**. Tanggal otomatis berhenti di 31 Desember.
- **Batas akhir kontrak** (sejak v114): dokumen pembayaran boleh lebih awal, tetapi tidak boleh melewati tanggal Surat Pesanan + jangka waktu − 1.
  Diperiksa di layar dan di database, juga saat Surat Pesanan atau jangka waktu yang sudah tersimpan diubah.
- **Terlambat** (sejak v114): bila barang/pekerjaan memang diserahkan setelah hari terakhir kontrak, nyalakan pilihan *Terlambat* di kepala tahap
  Pembayaran, lalu isi tanggal BA Pemeriksaan dan BAST yang sebenarnya (tidak terisi otomatis). Denda 1‰ per hari dari nilai SPK tanpa PPN dihitung
  dari tanggal BAST, tampil di isian dan rincian, dicatat di riwayat, dan dicetak di BA Pembayaran. Tidak ada penanda tersendiri di database: SPK
  disebut terlambat bila tanggal BAST-nya melewati hari terakhir kontrak.
- **Halaman melintang**: Jadwal Pengadaan dan Lampiran BA Klarifikasi & Negosiasi dicetak A4 *landscape* (seperti berkas contoh);
  dokumen lain tegak.
- **Jadwal Pengadaan (time schedule)**: arsirannya otomatis mengikuti tanggal tiap dokumen, satu kolom per tanggal yang berbeda. Bila tanggalnya kurang
  dari 4, ditambah kolom hari sesudahnya. Untuk dokumen yang belum terbit dipakai tanggal rencana di form Undangan.
- **Terbilang** (sejak v94) di SPK, HPS, dan Lampiran BA Negosiasi dicetak di kotak gabungan kolom No. sampai
  satuan, di kiri baris Jumlah / PPN / Nilai (bukan baris tersendiri). Di Lampiran BA Negosiasi yang ditulis adalah harga negosiasinya.
- **KPA & DIPA**: nomor & tanggal DIPA, nama/pangkat/NIP KPA, dan pembuat dokumen per tahun anggaran diisi Administrator di
  **Referensi → KPA & DIPA** (atau tombol *KPA & DIPA* di menu Kontrak). Dicetak di SPK, Lembar Data Pengadaan, BA Serah Terima, Kwitansi;
  dokumen pembayaran baru bisa diterbitkan setelah data tahun anggarannya diisi. Saat dokumen pembayaran terbit, data KPA & DIPA ikut
  disalin ke arsip paket sehingga cetak ulang tetap sama walau Referensi diganti kemudian.
- **SK Pejabat Pengadaan** (dicetak di BAHPL dan berita acara) diisi sendiri lewat *Data penanda tangan* di menu Pengadaan/Kontrak,
  atau oleh Administrator di menu **Pengguna** (ubah akun), sama seperti SK PPK.
- Ubah, batalkan, dan hapus mengikuti aturan alur Kwitansi: tahap yang sudah tersimpan bisa diubah sampai paketnya selesai divalidasi, dan hanya
  tahap terakhir yang bisa dibatalkan; tahap 7 tidak bisa diubah setelah dicairkan. Database: `supabase/migrations/20261222150000_alur_kontrak_spk.sql` dan
  `20261222170000_kontrak_sinkron_lanjutan.sql` (keduanya salinan skema yang sudah ada di database, diverifikasi md5).

### Download rekap (sejak v115)

Menu **Belanja**, **Pencairan**, dan **Pengesahan** punya satu tombol **Download** di sebelah pilihan tahun (`components/UnduhRekap.tsx`; isinya
disusun di `lib/unduhRekap.ts`). Tombol itu membuka jendela pilihan, lalu mengunduh rekap Excel tahun anggaran yang dibuka:

- **Sumber dana**: RM, BLU, atau keduanya. Tiap sumber dana mendapat lembar sendiri. Bawaannya tabel yang sedang dibuka.
- **Jenis dokumen**: satu, beberapa, atau semua. Belanja berisi Kwitansi & SPK; Pencairan dan Pengesahan berisi ketujuh jenis dokumen.
- **Status**: posisi paket (Belanja), *Sudah cair* / *Outstanding* (Pencairan), *Sudah disahkan* / *Outstanding* (Pengesahan). Outstanding = belum diproses
  di menu itu. Kolom Status di Excel memakai istilah yang sama.
- **Tanggal**: pilihan cepat per bulan atau triwulan, atau tanggal awal dan akhir yang ditulis sendiri; kosong berarti tidak dibatasi. Belanja memakai
  tanggal nota dinas. Pencairan dan Pengesahan memakai tanggal prosesnya atau tanggal dokumennya (*Tanggal yang dipakai*); kegiatan yang belum punya
  tanggal proses (termasuk belanja RM yang belum disahkan) tidak ikut, dan jumlahnya disebut di jendela itu.

Jumlah kegiatan dan totalnya terlihat sebelum diunduh. Lembarnya bergaris, judul kolomnya dibekukan dan bisa disaring, dan baris **TOTAL** mengikuti
saringan Excel. Catatan yang masih menunggu HPS belum menjadi paket, jadi tidak ikut.

### Mengubah dokumen yang sudah tersimpan (sejak v103)

- Tombol **Ubah** ada di tiap tahap rincian paket (Kwitansi & SPK) dan, untuk SPK, di kepala tahap Persiapan / Pelaksanaan / Pembayaran di
  menu Belanja. Tahap sesudahnya tidak perlu dibatalkan. Di menu Belanja beberapa tahap boleh dibuka dan disimpan sekaligus; **Batal**
  mengembalikan isian yang tersimpan. **Batal** di kanan atas (menjadi **Tutup** setelah ada yang disimpan) atau tombol Esc menutup barisnya dan
  kembali ke tabel; Esc tidak membuang isian yang sudah diketik (sejak v104).
- Berlaku sampai paketnya **selesai divalidasi** (Pejabat Pengadaan dan PPK). Sesudah itu tahap akhirnya harus dibatalkan lebih dulu.
- Hak tiap tahap tidak berubah: PPK mengubah bagian PPK, Pejabat Pengadaan bagiannya sendiri, Operator Pengadaan & Administrator semuanya.
- Yang tadinya sama ikut berubah: harga penawaran / nota pembelian = HPS, harga negosiasi = penawaran, waktu pelaksanaan = jangka waktu,
  dan batas penyelesaian. Yang memang berbeda dipertahankan. Sumber dana tidak bisa diganti setelah tahap 2.
- Tanggal dan harga tahap sesudahnya diperiksa ulang; bila tidak cocok, tidak ada yang tersimpan dan pesannya menyebut tahap yang harus diubah.
- Paket yang dokumennya sudah lengkap **divalidasi ulang** setelah diubah.

### Peringatan isian (tidak memblokir)

- **Kwitansi**: HPS melebihi sisa anggaran MAK; nota pembelian melewati batas Surat Pesanan; kwitansi bertanggal sebelum BAP/BAST.
- **Kontrak**: HPS di bawah Rp50 juta (cukup alur Kwitansi); dokumen pembayaran melewati hari terakhir kontrak (ditolak, kecuali pilihan *Terlambat* menyala).
- **Pencairan** (honorarium, gaji, remunerasi, perjadin & invoice): nomor dokumen yang sudah dipakai dokumen lain, FA Detail tahun dokumen belum diunggah.
- **Nomor kembar** juga diperingatkan pada nomor Kwitansi (menu Kwitansi) dan nomor SPK (Kontrak).

**Ditolak** (di form dan di database): Kwitansi dengan total HPS di atas **Rp50 juta** termasuk PPN (Perpres 16/2018 jo. 12/2021 Pasal 28) —
buat sebagai SPK; SPK dengan total HPS di atas **Rp500 juta (BLU)** atau **Rp200 juta (RM)** termasuk PPN (sejak v133, `BATAS_SPK` di `lib/pengadaan.ts`); HPS SPK di atas pagu; pembelian/penawaran di atas HPS; negosiasi di atas penawaran.

### Sisa anggaran saat pengesahan

- **Sisa anggaran MAK** = pagu − blokir − realisasi pada FA Detail **tahun dokumen** (menurut tanggal dokumennya) **dikurangi**
  kegiatan MAK itu yang sudah disahkan tetapi belum termasuk realisasi file itu: disahkan setelah FA Detail diunggah, atau
  bertanggal setelah periode FA Detail berakhir. Setelah FA Detail baru diunggah, perhitungan mulai lagi dari realisasi file
  baru — pengesahan lama tidak dihitung dua kali.
- **Pergantian tahun**: dokumen 2026 tetap memotong pagu 2026 walaupun FA Detail 2027 sudah diunggah. Dokumen 2027 sudah bisa
  dicatat sebelum FA Detail 2027 ada, tetapi baru bisa **disahkan** setelah FA Detail 2027 diunggah.
- Upload FA Detail memberi peringatan bila periode berkasnya lebih lama dari yang sedang dipakai, atau realisasinya tidak
  bertambah padahal sudah ada pengesahan (berkas kemungkinan diunduh sebelum pengesahan itu).
- Tanggal pengesahan tidak boleh sebelum tanggal pencairan; untuk belanja RM tidak boleh sebelum tanggal dokumennya.
- Saat **Sahkan**, total kegiatan terpilih per MAK tidak boleh melebihi sisa tersebut; MAK yang tidak ada di FA Detail aktif
  juga ditolak. Database memeriksa ulang (`buat_rekap_pengesahan`) dan pengesahan berjalan bergiliran, sehingga dua operator
  tidak bisa memakai sisa yang sama bersamaan.
- Mencatat, mengubah, dan mencairkan belanja **tidak** dibatasi sisa anggaran.

### Operator Pengadaan & validasi (Kwitansi dan Kontrak)

- **Operator Pengadaan** membuat, mengubah, dan membatalkan dokumen semua tahap, bagian PPK maupun Pejabat Pengadaan, di tabel **RM dan BLU**.
  Penanda tangannya tetap PPK dan Pejabat Pengadaan yang dipilih. Kedua pejabat itu tetap bisa mengerjakan dokumennya sendiri.
- Setelah tahap akhir terbit (Kwitansi tahap 4, Kontrak tahap 7), paket berstatus **Menunggu validasi** dan **belum masuk Pencairan**.
  Pejabat Pengadaan dan PPK paket itu memeriksa lalu memvalidasi, urutannya bebas: centang satu per satu atau **Pilih semua** di tabel lalu
  **Validasi**, atau lewat rincian paket. Setelah keduanya, dokumen belanjanya terbit di menu Validasi untuk dicocokkan Operator Pengesahan atau bendahara.
  Beberapa paket yang divalidasi sekaligus berhasil semua atau batal semua. Administrator memvalidasi semua bagian yang tersisa.
- Yang keliru **dikembalikan** dengan catatan; validasi yang sudah ada gugur. Setelah diperbaiki dan disimpan ulang, paket kembali menunggu validasi.
  Perubahan oleh Operator Pengadaan atau Administrator juga menggugurkan validasi yang sudah ada; perubahan PPK atas paketnya sendiri tidak.
- Setelah masuk Pencairan, Operator Pengadaan tidak bisa mengubah atau membatalkannya. PPK masih bisa **membatalkan** tahap akhir selama belum
  dicairkan; alasannya menjadi catatan perbaikan.
- **Lonceng** di kanan atas (`components/Pengingat.tsx`) mengingatkan PPK & Pejabat Pengadaan tentang paket yang menunggu validasinya dan yang sedang
  dikerjakan, serta Operator Pengadaan tentang paket yang dikembalikan. Sejak v146 semua pengingatnya hanya untuk tahun anggaran yang
  sedang dipilih. Isinya dihitung dari data paket dan hilang sendiri setelah dikerjakan.
- Paket yang sudah menjadi dokumen belanja sebelum v79 tidak perlu divalidasi.

### MAK ditulis manual (kegiatan belum ada di kertas kerja)

- Pada Nota Dinas **Kwitansi** dan **SPK**, dan (sejak v124) pada pencatatan **honorarium, gaji, remunerasi, perjadin & invoice**, tombol
  **Tulis manual** di atas kolom MAK dipakai bila kegiatannya belum ada di FA Detail (`components/IsianMak.tsx`). Kodenya tetap
  harus lengkap (`Kegiatan.KRO.RO.Komponen.Subkomponen.Akun`), akunnya akun belanja (51/52/53), dan cocok dengan sumber dana. Akun yang belum
  ada di Referensi diberi nama di form itu dan ikut ditambahkan ke Referensi (tercatat di Riwayat Aktivitas).
- Paketnya berjalan seperti biasa sampai menjadi dokumen belanja dan **bisa dicairkan**. Di tabel Kwitansi, Kontrak, Pencairan, dan Pengesahan
  dokumennya bertanda **Belum ada di FA Detail**.
- **Pengesahan menolaknya** sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK itu; setelah itu tandanya hilang dan dokumennya bisa
  disahkan selama sisa anggarannya cukup. Bila kode di revisi berbeda, MAK-nya diperbaiki lewat **pengajuan perubahan** (lihat *Alur satu pintu*).
- Menu **Perencanaan** punya tombol pindah tabel (sejak v137): *Rencana Penarikan Dana* dan **Outstanding Revisi MAK**, yaitu daftar kegiatan yang
  MAK-nya **belum ada di FA Detail** (bagian yang belum ada disebut, mis. *Akun 522151*) atau **pagunya kurang** (sejak v141: *Pagu kurang Rp…*,
  sisa pagu, dan kebutuhannya). Memuat belanja yang belum disahkan, paket yang belum menjadi belanja, dan baris yang menunggu HPS.
  - Kegiatan hilang sendiri setelah FA Detail terbaru memuat MAK-nya **dan** sisa pagunya cukup untuk semua kegiatan MAK itu yang belum disahkan;
    bila salah satunya tidak terpenuhi (revisi berikutnya, blokir, atau kegiatan baru), otomatis muncul lagi.
  - Sisa pagu dihitung sama dengan Pengesahan: pagu − blokir − realisasi − yang sudah disahkan tetapi belum termasuk realisasi FA Detail itu.
  - Tiap tahun dibandingkan dengan FA Detail tahun itu sendiri. Sejak v145 kegiatan tahun lain tidak diberitahukan di atas tabel, dan lonceng hanya
    memuat tahun yang dipilih (v146); daftar tahun lain dibuka lewat pilihan tahun (`lib/revisiMak.ts`, `components/useRevisiMak.ts`, `components/OutstandingRevisiMak.tsx`).
  - Panel POK Detail dan Blokir Anggaran hanya tampil di tabel Rencana Penarikan Dana (sejak v138).
- Pengesahan tetap memeriksa pagunya: sejak v139 kegiatan yang sisa anggaran MAK-nya kurang sudah bertanda *Pagu kurang Rp…* di Daftar
  Pengesahan sebelum dicentang (bagi yang berhak mengesahkan).
- Pilihan MAK dari FA Detail dipersempit menurut jenis dokumennya (`akunJenis` di `lib/data.ts`, sejak v124): **Honorarium & Honor Narsum** BLU 525111, RM 522151
  (jasa profesi), 521213 (honor output kegiatan) & 521115 (honor pengelola anggaran), dikelompokkan per akun (v125); **Gaji & Remunerasi** BLU 525111. Yang lain menampilkan semua akun sumber dananya. Ini hanya menyaring pilihan; akun lain lewat **Tulis manual**.

## Cara kerja singkat

| Bagian | Cara kerja |
|---|---|
| Login | Supabase Auth (email + kata sandi). Akun dibuat Administrator; tidak ada pendaftaran publik. |
| Membaca data | Browser membaca tabel lewat Supabase dengan **Row Level Security (RLS)**: pengguna nonaktif tidak bisa membaca apa pun. |
| Mengubah data | **Hanya lewat fungsi RPC di database** (`simpan_nota_dinas`, `simpan_kwitansi`, `buat_pengajuan`, `buat_rekap_pencairan`, `buat_rekap_pengesahan`, dst.). Setiap fungsi memeriksa peran, pencatat dokumen, status, sumber dana, dan (saat pengesahan) sisa anggaran MAK, lalu mencatat riwayat aktivitas dalam satu transaksi. Browser tidak bisa INSERT/UPDATE/DELETE langsung. |
| Kelola akun | Tambah/ubah/hapus pengguna dan atur ulang kata sandi lewat API server Next.js (`app/api/pengguna/…`) memakai *secret key*. Pemanggil diperiksa: harus Administrator aktif. |
| File FA Detail | File asli `.xlsx` disimpan di Storage bucket privat **`fa-detail`**. |
| Realtime | Perubahan oleh pengguna lain langsung tampil tanpa refresh. |

## Project Supabase yang sudah terpasang

| | |
|---|---|
| Project | `belanjaku-pip` (ref `qqoltdrwlbeaeyjerszk`), region Singapore |
| URL | `https://qqoltdrwlbeaeyjerszk.supabase.co` |
| Skema | 1. `supabase/migrations/20261018210500_belanjaku_skema.sql` — **sudah dijalankan**<br>2. `supabase/migrations/20261019090000_alur_rekap_pencairan.sql` — alur rekap pencairan & pengesahan — **sudah dijalankan**<br>3. `supabase/migrations/20261019103000_peran_operator_pengesahan.sql` — peran Operator Pengesahan — **sudah dijalankan**<br>4. `supabase/migrations/20261019150000_sisa_anggaran_saat_pengesahan.sql` — sisa anggaran diperiksa saat pengesahan — **sudah dijalankan**<br>5. `supabase/migrations/20261019160000_peran_baru_tanpa_unit.sql` — susunan peran baru, pengguna tanpa unit kerja — **sudah dijalankan**<br>6. `supabase/migrations/20261020090000_pengadaan_kwitansi.sql` — modul Pengadaan (alur dokumen Kwitansi) — **sudah dijalankan** |
| Data awal | `supabase/seed/01_referensi.sql` (3 sumber dana, 8 unit kerja, 2 penyedia, 41 akun) dan `supabase/seed/02_pok_oktober_2026.sql` (FA Detail Oktober 2026: 462 MAK, 1.159 item, pagu Rp354.354.344.000) — **sudah dijalankan** |

### Memperbarui database (migrasi baru)

Setiap file baru di `supabase/migrations/` dijalankan **sekali**, berurutan menurut nama file, **sebelum** kode versi
barunya di-push:

1. Dashboard Supabase → **SQL Editor** → *New query*.
2. Buka file migrasinya di VS Code, salin **seluruh** isinya, tempel, lalu **Run**. Bila muncul peringatan
   *destructive operation*, pilih **Run this query**. Dari Terminal Mac bisa juga `cat <file migrasi> | pbcopy` lalu
   `open <alamat SQL Editor>`; jangan menyalin teks lain (termasuk alamat SQL Editor) sebelum menempel, karena isi
   clipboard akan tertimpa.
3. Berhasil bila tertulis *Success. No rows returned*. Bila gagal, tidak ada yang berubah (seluruh isi file berjalan
   dalam satu transaksi) — baca pesan galatnya.

- `20261019090000_alur_rekap_pencairan.sql` mengubah peran **Operator Unit → Operator Pengadaan**, mengganti tabel alur lama
  (`spp`, `sp3b`, `pengesahan`) dengan `rekap_pencairan` & `rekap_pengesahan`, dan berhenti sendiri bila tabel alur lama sudah berisi data.
- `20261019103000_peran_operator_pengesahan.sql` menambah peran **Operator Pengesahan**, menjadikan Operator Keuangan khusus
  pencairan, dan memberi Administrator izin mencairkan & mengesahkan.
- `20261019150000_sisa_anggaran_saat_pengesahan.sql` melepas batas sisa anggaran saat mencatat/mengubah belanja, memasang
  pemeriksaan sisa anggaran per MAK di `buat_rekap_pengesahan`, dan menambah RPC baca `cek_anggaran_pengesahan`.
- `20261019160000_peran_baru_tanpa_unit.sql` mengganti nama **Operator Keuangan → Operator Pencairan**, menghapus peran
  PPSPM & Bendahara Pengeluaran (akun yang masih memakainya dialihkan ke Manajemen), menambah **Pejabat Pengadaan** dan
  **Manajemen**, membatasi Operator Pencairan & Operator Pengesahan **satu akun aktif**, dan mengosongkan unit kerja pengguna.
  File ini berhenti sendiri (tanpa mengubah apa pun) bila sudah ada dua akun aktif untuk salah satu peran tersebut.
- `20261020090000_pengadaan_kwitansi.sql` menambah modul **Pengadaan**: tabel `paket_pengadaan` + view `v_paket`, izin
  `pengadaan.ppk` (PPK RM, PPK BLU, Administrator) & `pengadaan.pp` (Pejabat Pengadaan, Administrator), kolom data penanda tangan di `pengguna`
  (NIP, pangkat, SK) dan data pembayaran di `penyedia` (alamat, pimpinan, jabatan, NPWP, bank, rekening), RPC tiap tahap, serta
  memperbaiki pencatatan aktivitas *cetak lembar belanja*. Aman dijalankan ulang.
- `20261228150000_perbaikan_keamanan.sql` (v62): sisa anggaran per tahun dokumen, pengesahan setelah periode FA Detail ikut dihitung,
  akun login baru menjadi Administrator hanya bila tabel `pengguna` masih kosong, `simpan_nota_dinas` menolak paket Kontrak,
  dokumen milik akun terhapus/nonaktif ditangani Administrator, ganti MAK ikut mengubah paketnya, batas tanggal pengesahan RM.
  Aman dijalankan ulang; tidak mengubah data.
- `20261228190000_peran_pengelola_anggaran.sql` (v63): peran **Bendahara Pengeluaran** & **Bendahara Pengeluaran Pembantu** (mencairkan dan
  mengesahkan), **Kuasa Pengguna Anggaran** & **PPSPM** (memantau), dan **Pejabat Pengadaan** dipecah menjadi **RM** & **BLU**
  (akun lama menjadi RM). Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang.
- `20261228220000_hapus_peran_kpa_ppspm.sql` (v65): menghapus lagi peran **Kuasa Pengguna Anggaran** & **PPSPM** (tidak bertugas di alur dokumen;
  izinnya sama dengan Manajemen). Data KPA di dokumen tetap dari Referensi → KPA & DIPA. Aman dijalankan ulang.
- `20261228230000_catat_honor_langsung.sql` (v67): izin **belanja.langsung** — Bendahara Pengeluaran, Bendahara Pengeluaran Pembantu, dan Operator
  Pencairan mencatat **honorarium, gaji & remunerasi** langsung dari menu Pencairan; jenis dokumen baru **Remunerasi**. Jalankan sebelum
  menerbitkan versinya. Aman dijalankan ulang; tidak mengubah data.
- `20261228233000_catat_perjadin_langsung.sql` (v68): izin **belanja.langsung** mencakup juga **Perjadin** (perjalanan dinas). Jalankan sebelum
  menerbitkan versinya. Aman dijalankan ulang; tidak mengubah data.
- `20261228234500_operator_pengadaan_kwitansi_kontrak.sql` (v69): **Operator Pengadaan** hanya mencatat **Kwitansi & Kontrak**; honorarium, gaji,
  remunerasi & perjadin hanya oleh bendahara, Operator Pencairan, dan Administrator. Aman dijalankan ulang; tidak mengubah data.
- `20261229150000_mak_manual_kwitansi_kontrak.sql` (v77): Nota Dinas Kwitansi & Kontrak menerima **MAK yang ditulis manual** (belum ada di FA
  Detail); pengesahan tetap menolaknya sampai revisi FA Detail diunggah. Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang;
  tidak mengubah data.
- `20261229180000_operator_pengadaan_validasi.sql` (v79): **Operator Pengadaan** mengerjakan semua tahap Kwitansi & Kontrak; **validasi**
  Pejabat Pengadaan & PPK (`validasi_paket`, `kembalikan_paket`) sebelum masuk Pencairan. Jalankan sebelum menerbitkan versinya. Aman
  dijalankan ulang; paket yang sudah ada tidak berubah.
- `20261229210000_hps_desimal_judul.sql` (v80): volume & harga satuan HPS boleh **pecahan**, **baris judul** kelompok, dan sampai **300**
  baris per paket. Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang; paket yang sudah ada dan nilainya tidak berubah.
- `20261229230000_belanja_lewat_paket.sql` (v83): **Kwitansi & SPK baru hanya lewat paket dan validasi**; pencatatan langsung ditolak kecuali
  honorarium, gaji, remunerasi & perjadin. Dokumen lama tetap ada. Aman dijalankan ulang; tidak mengubah data.
- `20261230000000_batas_kwitansi_unggah_fa.sql` (v84): **Kwitansi di atas Rp50 juta ditolak**, dan **upload FA Detail** hanya untuk Perencanaan &
  Administrator. Aman dijalankan ulang; data paket tidak berubah.
- `20261230100000_belanja_satu_baris.sql` (v85): tabel `baris_belanja` (baris yang menunggu HPS), RPC `simpan_baris_belanja`,
  `hapus_baris_belanja`, dan `terbitkan_belanja` yang menerbitkan semua tahap Kwitansi / SPK dalam satu langkah lewat fungsi per tahap
  yang sudah ada; bila satu tahap ditolak, semuanya batal.
- `20261230150000_nomor_dokumen_kwitansi.sql` (v90): kolom `paket_pengadaan.nota_nomor` (nomor Nota Pembelian, ikut di `v_paket` &
  `simpan_pembelian`), trigger `cegah_nomor_kwitansi_ganda` (nomor berpola `PL.102/…/KW/…` tidak boleh dipakai dua paket).
- `20261230160000_nomor_tidak_kembar.sql` (v90): pemeriksaan itu berlaku untuk semua nomor dokumen Kwitansi yang baru diisi atau diubah,
  apa pun polanya. Data yang sudah ada tidak berubah.
- `20261230170000_nomor_dokumen_spk.sql` (v91): larangan nomor kembar juga untuk dokumen SPK (`app.nomor_paket`), dan
  `simpan_tahap_kontrak` menyimpan tanggal BA evaluasi, BA klarifikasi & negosiasi, dan BAHPL sendiri-sendiri. Paket lama tetap memakai
  satu tanggal untuk keempat berita acaranya.
- `20261230180000_nomor_kuitansi_spk.sql` (v92): nomor kuitansi SPK ikut larangan nomor kembar (`app.nomor_paket`). Yang sudah tersimpan,
  termasuk yang kosong, tidak berubah.
- `20261230190000_invoice_penerima.sql` (v96): jenis dokumen **Invoice** (dicatat langsung di Pencairan), daftar **Penerima** terpisah dari Penyedia
  (`penyedia.kelompok`), izin **referensi.penerima** (Administrator, kedua bendahara, Operator Pencairan). Jalankan sebelum menerbitkan versinya.
  Aman dijalankan ulang; dokumen yang sudah ada tidak berubah.
- `20261230210000_tanpa_permohonan_pembayaran.sql` (v97): tahap 7 SPK tidak lagi meminta nomor & tanggal surat permohonan pembayaran
  (`simpan_tahap_kontrak`). Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang; paket yang sudah ada tidak berubah.
- `20261230220000_tahap_simpan_spk.sql` (v99): SPK dilanjutkan per tahap simpan dari menu Belanja (`lanjutkan_belanja`, baru); nomor & tanggal surat
  permohonan pembayaran bisa dicatat lagi di tahap 7 SPK, boleh kosong (`simpan_tahap_kontrak`). Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang; paket yang sudah ada tidak berubah.
- `20261230230000_nomor_tidak_ganda_semua.sql` (v100): nomor tidak boleh ganda di semua dokumen (Kwitansi, SPK, surat penyedia, honorarium, gaji,
  remunerasi, perjadin, invoice, pencairan, pengesahan). Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang; data yang sudah ada tidak berubah.
- `20261230240000_menu_pajak.sql` (v102): tabel `pajak_belanja` & `aturan_pajak`, RPC `simpan_pajak` & `simpan_aturan_pajak`, izin `pajak.kelola`.
  Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang; data yang sudah ada tidak berubah.
- `20261230270000_pegawai_narasumber.sql` (v113): tabel `penerima` (daftar nominatif pegawai & narasumber; hanya terbaca pengelola dan pencatat honor) dan
  `pengajuan_penerima` (penerima tiap dokumen honorarium, gaji, remunerasi & perjadin beserta jumlahnya), `penerima_dokumen`, dan pemeriksaannya di
  `buat_pengajuan` / `ubah_pengajuan`. `pengajuan.penyedia_id` kosong untuk dokumen itu; ringkasannya di `pengajuan.penerima`. **Jalankan sebelum menerbitkan v113.**
- `20261230250000_ubah_tahap_tersimpan.sql` (v103): `ubah_tahap_paket` (baru), mengubah tahap Kwitansi / SPK yang sudah tersimpan tanpa membatalkan
  tahap sesudahnya. Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang; paket yang sudah ada tidak berubah.
- `20261230280000_batas_kontrak_jns_pkr.sql` (v114): dokumen pembayaran SPK tidak boleh melewati hari terakhir kontrak (`app.wajib_dalam_kontrak`) kecuali serah terimanya terlambat (`app.hari_terlambat`), dan kolom
  `penyedia.jns_pkr` beserta penyimpanannya. Paket yang sudah ada tidak diubah. Jalankan sebelum menerbitkan versinya.
- `20261231100000_aturan_pajak_pip.sql` (v117): `pph21_honorarium` (baru; PPh 21 honorarium menurut golongan penerima) dan penyesuaian `simpan_aturan_pajak`.
  Tidak ada tabel atau data yang berubah. Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang.
- `20261231110000_peran_operator_pajak.sql` (v118): peran baru **Operator Pajak** (izin `pajak.kelola`), dan izin itu dicabut dari Operator Pencairan.
  Akun dan data tidak berubah. Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang.
- `20261231120000_kategori_pph21.sql` (v119): `simpan_pajak` & `pajak_belanja` menerima PPh 21 PNS / Non PNS / Luar Negeri; hitungan honorarium
  narasumber non PNS menjadi 5% dan luar negeri 20%. Data tidak berubah. Jalankan sebelum menerbitkan versinya. Aman dijalankan ulang.
- `20261231130000_alur_satu_pintu.sql` (v122): alur satu pintu dan pengajuan perubahan (lihat *Alur satu pintu*). Kolom `pengajuan.pajak_validasi`,
  `pengajuan.perubahan`, `pajak_belanja.dari_aturan`; RPC `validasi_pajak`, `ajukan_perubahan`, `buka_perubahan`, `tutup_perubahan` (baru); `batal_rekap_pencairan`,
  `batal_rekap_pengesahan`, dan `ganti_mak_pengajuan` dihapus karena digantikan pengajuan perubahan. Data yang sudah ada tidak berubah. **Jalankan sebelum menerbitkan v122.** Aman dijalankan ulang.
- `20261231140000_mak_manual_langsung.sql` (v124): `buat_pengajuan` & `ubah_pengajuan` menerima MAK yang ditulis manual (`app.periksa_mak_langsung`,
  aturannya sama dengan Kwitansi & SPK). Data yang sudah ada tidak berubah. **Jalankan sebelum menerbitkan v124.** Aman dijalankan ulang.
- `20261231150000_rekap_pajak.sql` (v126): tabel `rekap_pajak` & kolom `pengajuan.pajak_nomor`, RPC `buat_rekap_pajak` & `ubah_rekap_pajak` (izin
  `pajak.kelola`), `app.potongan_pajak` (rumus yang sama dengan `lib/pajak.ts`), dan `buka_perubahan` mengeluarkan kegiatannya dari rekap pajak.
- `20261231160000_validasi_dokumen.sql` (v130): peran **Validator Dokumen** (izin `dokumen.validasi`), kolom `pengajuan.dokumen_setor` & `dokumen_validasi`,
  RPC `tandai_dokumen_setor` & `validasi_dokumen`, dan tahap Validasi Dokumen di alur maju maupun mundur. Yang pajaknya sudah divalidasi tetap di tempatnya.
  **Jalankan sebelum menerbitkan v130.** Aman dijalankan ulang.
- `20261231170000_bendahara_validasi_dokumen.sql` (v130): izin `dokumen.validasi` juga untuk kedua bendahara.
- `20261231180000_batal_bayar_pajak.sql` (v132): RPC `batal_bayar_pajak`, mengeluarkan satu kegiatan dari rekap pajaknya.
- `20261231190000_batas_hps_spk.sql` (v133): **HPS SPK di atas Rp500 juta (BLU) / Rp200 juta (RM) ditolak**. Data tidak berubah. Aman dijalankan ulang.
- `20261231200000_pesan_masuk_jelas.sql` (v134): RPC `periksa_email_masuk`, satu-satunya fungsi yang boleh dipanggil sebelum masuk. Data tidak berubah. Aman dijalankan ulang.
- `20261231210000_honor_narsum.sql` (v135): jenis dokumen **Honor Narsum** (hanya narasumber; Honorarium hanya pegawai) dan `pengajuan.unit` boleh kosong
  untuk Honor Narsum & Invoice. Data yang sudah ada tidak diubah. Aman dijalankan ulang; jalankan sebelum menerbitkan versinya.
- `20270102090000_validator_ke_pengesahan.sql` (v152): izin `dokumen.validasi` untuk **Operator Pengesahan**; peran Validator Dokumen (v130) dihapus.
- `20270102140000_aktivitas_per_halaman.sql` (v156): dua fungsi baca, `cari_aktivitas` (saringan + satu halaman) dan `ringkasan_aktivitas` (kartu & daftar
  pelaku); keduanya mengikuti aturan akses tabel `aktivitas`. Tidak menyentuh data. Aman dijalankan ulang; jalankan sebelum menerbitkan versinya.
- `20270102170000_kunci_tahun_lewat.sql` (v157): pemicu `a_kunci_tahun_lewat` di 13 tabel bertahun menolak perubahan data tahun yang sudah lewat (waktu
  Makassar) selain oleh Administrator. Tidak menyentuh data. Aman dijalankan ulang; jalankan sebelum menerbitkan versinya.
- `20270102190000_realisasi_harian.sql` (v161): tabel `realisasi_harian` (paling banyak 6 baris per hari unggah), diisi `terapkan_pok`, dibaca
  `realisasi_rentang`. FA Detail yang sudah ada dicatat sebagai titik awal; data lain tidak berubah. Aman dijalankan ulang; jalankan sebelum menerbitkan versinya.
- `20261230260000_jenis_pekerjaan_spk.sql` (v104): `simpan_nota_dinas_kontrak` menerima `jnsPkr` (BRG / KONST). Jalankan sebelum menerbitkan versinya.
  Aman dijalankan ulang; paket yang sudah ada tidak berubah.

### Langkah pertama (sekali saja, di dashboard Supabase)

1. **Buat akun Administrator pertama** — *Authentication → Users → Add user → Create new user*.
   Isi email & kata sandi, **centang _Auto Confirm User_**, lalu *Create user*.
   Akun pertama otomatis menjadi **Administrator**. Nama awal diambil dari email; ubah di modul **Pengguna**.
2. **Matikan pendaftaran publik** — *Authentication → Sign In / Providers*, bagian *User Signups*:
   matikan **Allow new users to sign up** → *Save changes*.
   Akun berikutnya dibuat dari modul **Pengguna** di aplikasi.
3. **Salin secret key** — *Project Settings → API Keys → Secret keys* (`sb_secret_…`) untuk `SUPABASE_SECRET_KEY`.

> Lakukan langkah 1–2 **sebelum** aplikasi di-deploy: selama tabel `pengguna` masih kosong, akun pertama yang dibuat menjadi Administrator.

## Variabel lingkungan

| Nama | Isi | Sifat |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase | Publik |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key `sb_publishable_…` (boleh juga anon key lama) | Publik — aman di browser |
| `SUPABASE_SECRET_KEY` | Secret key `sb_secret_…` (boleh juga service_role lama) | **RAHASIA** — hanya di server |

- Di komputer: file **`.env.local`** (contoh di `.env.example`). File ini sudah diabaikan git — jangan di-commit.
- Di Vercel: *Project → Settings → Environment Variables*. Setelah mengubah nilainya, lakukan **Redeploy**.
- Jangan pernah memberi awalan `NEXT_PUBLIC_` pada secret key.
- Tanpa `SUPABASE_SECRET_KEY` aplikasi tetap jalan, tetapi modul Pengguna tidak bisa menambah/mengubah akun.

## Menjalankan di komputer (VS Code)

Prasyarat: **Node.js 20.9 atau lebih baru** (disarankan Node 22 LTS).

```bash
npm install
npm run dev
```

Buka **http://localhost:3000**, masuk dengan akun Administrator.

```bash
npm run build      # build produksi
npm start          # jalankan hasil build
npm run typecheck  # cek tipe TypeScript
```

Font (Bricolage Grotesque, Onest, JetBrains Mono) dimuat dari Google Fonts; tanpa internet aplikasi memakai font sistem.

## Deploy ke Vercel

1. Push kode ke GitHub (`fahmanemotion/Belanjaku`).
2. Buka **vercel.com/new** → *Import* repository **Belanjaku** (Framework: Next.js, terdeteksi otomatis).
3. Buka bagian **Environment Variables**, tempel isi `.env.local` (Vercel memecah tiap baris `NAMA=nilai` otomatis),
   pastikan ketiga variabel di atas terisi, lalu **Deploy**.
4. Setiap `git push` ke branch `main` akan di-deploy otomatis.

## Masuk (login) & hak akses

| Peran | Jumlah akun | Modul yang terbuka | Yang bisa dilakukan |
|---|---|---|---|
| PPK RM / PPK BLU | boleh banyak | Semua kecuali Pengguna | **Validasi** dokumen Kwitansi & Kontrak paketnya sebelum masuk menu Validasi (atau kembalikan dengan catatan); bisa juga mengerjakan sendiri Nota Dinas & HPS, lalu Kwitansi, BAP & BAST (ubah, batalkan, hapus sesuai tahap); selebihnya memantau. **Dibatasi per sumber dana**: PPK RM hanya paket RM, PPK BLU hanya paket BLU (database juga menolak) |
| Pejabat Pengadaan RM / BLU | boleh banyak | Semua kecuali Pengguna | **Validasi** dokumen Kwitansi & Kontrak paketnya sebelum masuk menu Validasi (atau kembalikan dengan catatan); bisa juga mengerjakan sendiri Surat Pesanan & Nota Pembelian, serta undangan s.d. BAHPL di Kontrak. **Dibatasi per sumber dana** paket; selebihnya memantau |
| Bendahara Pengeluaran | boleh banyak | Semua kecuali Pengguna | **Belanja, Validasi, Pajak, Pencairan dan Pengesahan**: catat honorarium, gaji, remunerasi, perjadin & invoice di menu Belanja; validasi dokumen asli dan pajak, cairkan, sahkan; buka tahapnya bila ada pengajuan perubahan; kelola **Referensi → Nominatif Pegawai & Narasumber** |
| Bendahara Pengeluaran Pembantu | boleh banyak | Semua kecuali Pengguna | Sama dengan Bendahara Pengeluaran |
| Perencanaan | boleh banyak | Dashboard, Perencanaan, Belanja, Validasi, Pajak, Aktivitas, Pencairan, Pengesahan, Referensi | **Isi target penarikan dana** per jenis belanja per bulan (Halaman III DIPA) di menu Perencanaan; **upload FA Detail**; selebihnya memantau |
| Operator Pengadaan | boleh banyak | Dashboard, Kwitansi, Kontrak, Belanja, Aktivitas, Pencairan, Pengesahan, Referensi | Kerjakan **semua dokumen Kwitansi & Kontrak**, RM maupun BLU menurut tabel yang dibuka, untuk **unit kerja mana pun**; perbaiki yang dikembalikan; tidak bisa memvalidasi; melihat aktivitas semua dokumen belanja & pengadaan; menu **Pencairan & Pengesahan hanya untuk memantau** (sejak v134, `hanyaPantau` di `lib/akses.ts`) |
| Operator Pencairan | **1 akun aktif** | Semua kecuali Pengguna | Membantu bendahara. Catat honorarium, gaji, remunerasi, perjadin & invoice di menu **Belanja**; **Pencairan**: centang kegiatan → Cairkan, buka tahap Pencairan bila ada pengajuan perubahan; kelola **Referensi → Nominatif Pegawai & Narasumber** |
| Operator Pengesahan | **1 akun aktif** | Semua kecuali Pengguna | **Validasi**: tandai dokumen asli yang sudah disetor ke keuangan, cocokkan dengan data di aplikasi, lalu **validasi** atau kembalikan (tugas peran Validator Dokumen, digabung ke sini sejak v152). **Pengesahan** (membantu bendahara): centang kegiatan yang sudah dicairkan → Sahkan. Buka kedua tahap itu bila ada pengajuan perubahan |
| Operator Pajak | boleh banyak | Semua kecuali Pengguna | **Pajak**: hitung dan **validasi** potongan PPN & PPh tiap kegiatan sebelum dicairkan, buka tahap Pajak bila ada pengajuan perubahan (honor narasumber PPh 21, barang PPh 22, pemeliharaan & jasa PPh 23, konstruksi PPh Final); selebihnya memantau |
| Manajemen | boleh banyak | Semua kecuali Pengguna | Memantau & mencetak (hanya melihat); dipakai juga untuk KPA & PPSPM bila ingin ikut memantau |
| Administrator | boleh banyak (minimal 1) | Semua modul | Kelola pengguna & referensi, semua tahap pengadaan, catat dokumen belanja, pencairan **dan** pengesahan, **upload FA Detail**, **isi target penarikan dana** |

- Pengguna hanya dibedakan menurut **peran**; akun pengguna **tidak terikat unit kerja** (unit kerja tetap diisi pada dokumen belanja).
- Akun aktif kedua untuk Operator Pencairan / Operator Pengesahan ditolak (form Pengguna menandai peran yang sudah dipakai;
  database juga menolak). Untuk mengganti operator, nonaktifkan atau ubah peran akun lama lebih dulu.

- Aturan tampilan ada di **`lib/akses.ts`** (tabel `AKSES`); aturan yang sama tersimpan di database (tabel **`izin_peran`**)
  dan dipakai RLS serta fungsi RPC. Bila pembagian tugas berubah, ubah **keduanya**.
- **Daftar pengguna** (sejak v95) berupa tabel: Pengguna, Peran, NIP & Pangkat, Kata Sandi, Status, Aksi; disaring lewat combobox peran (dengan jumlah
  akunnya) dan status, serta pencarian nama, email, atau NIP. Tugas peran tampil di atas tabel saat satu peran dipilih.
- **Pesan salah di halaman masuk** (sejak v134) tampil di bawah kolom yang keliru: *Email ini tidak terdaftar* atau *Kata sandi salah*. Supabase Auth
  tidak membedakan keduanya, jadi setelah ditolak halaman masuk bertanya lewat RPC `periksa_email_masuk` (hanya ya/tidak, paling banyak 20 kali per
  15 menit dan 100 kali per 24 jam untuk seluruh aplikasi). Lewat dari itu pesannya kembali *Email atau kata sandi salah*.
- Kata sandi pengguna dikelola Administrator di modul **Pengguna**:
  - **Ubah** (ikon gembok): ketik kata sandi baru atau pakai yang acak (mis. `Lq7T-JPkh-B7Ps`). Bila dicentang
    *Wajib membuat kata sandi baru saat masuk berikutnya*, pengguna harus membuat kata sandi baru sebelum bisa
    membuka modul apa pun (tanda `wajib_ganti_password` di `app_metadata` Supabase Auth, hanya bisa diubah server).
  - **Lihat** (ikon mata): menampilkan kata sandi **terbaru** pengguna — yang diatur Administrator (termasuk kata sandi
    awal saat menambah pengguna) maupun yang dibuat pengguna sendiri lewat menu akun (keputusan pemilik aplikasi:
    otoritas penuh di Administrator). Setiap kali dilihat tercatat di Riwayat Aktivitas ("melihat kata sandi").
    Form ganti kata sandi memberi tahu pengguna bahwa kata sandinya dapat dilihat Administrator.
  - Kata sandi yang dibuat **sebelum** fitur ini ada (20 Des 2026) belum tersimpan: kartu menampilkan
    "Kata sandi lama belum tersimpan" sampai Administrator mengubahnya atau pengguna menggantinya sendiri.
    Kata sandi yang diubah di luar aplikasi (dashboard Supabase, jalur darurat) juga tidak ikut tersimpan.
  - Penyimpanan: tabel `sandi_pengguna`, terenkripsi AES-256-GCM oleh API server (`lib/sandiRahasia.ts`).
    Kuncinya **tidak** ada di database: diturunkan dari `SANDI_ENKRIPSI_KEY` (opsional, Environment Variables Vercel)
    atau dari `SUPABASE_SECRET_KEY`. Browser tidak punya akses ke tabel ini. Bila kunci diganti, kata sandi
    tersimpan tidak bisa dibuka lagi (kata sandi login tetap berlaku) — cukup ubah lagi kata sandinya.
  Pengguna bisa mengganti sandinya sendiri kapan saja lewat menu akun (kanan atas) → **Ganti kata sandi**.
  Aturan kata sandi baru (`lib/sandi.ts`): minimal 10 karakter, ada huruf besar, huruf kecil, dan angka, tanpa spasi.
- **Administrator sendiri lupa kata sandi** dan tidak ada Administrator lain — pilih salah satu:
  - Supabase → **SQL Editor**: jalankan `supabase/darurat-reset-password-admin.sql` (ganti email & kata sandi sementaranya),
    lalu hapus query itu dari riwayat SQL Editor.
  - Dari komputer (butuh `NEXT_PUBLIC_SUPABASE_URL` dan `SUPABASE_SECRET_KEY` di `.env.local`):
    `node --env-file=.env.local scripts/reset-password-admin.mjs` (daftar akun), lalu
    `node --env-file=.env.local scripts/reset-password-admin.mjs <email>` → kata sandi sementara tampil di terminal.

  Tidak bisa masuk sama sekali walau kata sandi benar? Project Supabase gratis dijeda setelah ±7 hari tidak dipakai:
  Dashboard → project → **Restore project**.
- Catatan "mengganti kata sandi sendiri" di Riwayat Aktivitas butuh migrasi `20261220120000_catat_ganti_sandi.sql`
  (jalankan sekali di SQL Editor). Tanpa migrasi itu ganti kata sandi tetap berjalan, hanya tidak tercatat.
- Pengguna yang **dinonaktifkan** tidak bisa masuk dan langsung keluar bila sedang membuka aplikasi.
- **Keluar otomatis** (sejak v106): 15 menit tanpa aktivitas (gerak mouse, klik, ketikan, gulir, sentuhan) sesi di browser itu ditutup. 1 menit sebelumnya
  tampil hitung mundur dengan tombol **Tetap masuk**. Aktivitas di tab Belanjaku lain ikut dihitung; komputer yang tidur atau browser yang ditutup lebih dari
  15 menit juga harus masuk ulang. Perangkat lain dengan akun yang sama tidak ikut keluar. Isian yang belum disimpan hilang. Batasnya diatur di
  `lib/sesiDiam.ts` (`MENIT_DIAM`, `PERINGATAN_DIAM`), jendelanya di `components/KeluarOtomatis.tsx`.
  Pengguna yang **dihapus** akun loginnya dihapus, tetapi namanya tetap tampil di riwayat dan dokumen buatannya.

## Modul

| Route         | Isi |
|---------------|-----|
| `/kontrak`    | Alur Kontrak (SPK) 7 tahap: tombol **RM \| BLU**, kartu tahap & tabel kontrak, rincian per tahap, form tiap tahap, cetak 27 dokumen (Nota Dinas HPS s.d. Kwitansi & BA Pembayaran) |
| `/pengadaan`  | Alur dokumen Kwitansi: tombol **RM \| BLU**, kartu 4 tahap & tabel paket per sumber dana (filter tahap, *Perlu tindakan saya*), rincian paket per tahap, form tiap tahap, cetak 10 dokumen sesuai format Excel |
| `/dashboard`  | Pagu & jenis belanja dari FA Detail (filter **Gabung / RM / BLU**), kartu BLU & RM, grafik Target vs Realisasi, target per jenis belanja, tabel **Kegiatan Belanja / Kegiatan Unit / POK Detail / POK per KRO** (pilih lewat judul tabel) |
| `/belanja`    | **Baris isian** satu kegiatan (Kwitansi / SPK) + Upload HPS → semua tahap terbit sekaligus; daftar **Menunggu HPS**; tabel Kwitansi & SPK (tombol **RM \| BLU**) dengan bilah tahap, tombol tahap berikutnya, rincian & cetak, filter posisi, jenis dokumen & tugas saya |
| `/aktivitas`  | Riwayat aktivitas (jejak audit): siapa, kapan, dokumen apa, apa yang berubah; lacak paket (PKT-…), dokumen (BLJ-…), atau rekap (CAIR-… / SAH-…); ekspor CSV |
| `/pencairan`  | Tombol **RM \| BLU**; **Daftar** berceklist per sumber dana → **Cairkan** (satu rekap untuk dana tabel itu); **Riwayat Pencairan** berupa tabel rekapan per dana → *Lihat daftar* kegiatan yang sudah dicairkan (status pengesahan, batal rekap) |
| `/pengesahan` | Tombol **RM \| BLU**; **Daftar** kegiatan yang sudah dicairkan (berceklist, per dana) → **Sahkan** (cek *Sisa anggaran per MAK*, terkunci bila kurang); **Riwayat Pengesahan** berupa tabel rekapan per dana → *Lihat daftar* kegiatan yang sudah disahkan (batal rekap) |
| `/referensi`  | Akun belanja, unit kerja (kodenya otomatis melanjutkan unit terakhir, mis. UK10 → UK11, atau ditulis manual; di Excel kolom kodenya boleh kosong), penyedia (termasuk pimpinan, alamat, JNS PKR, NPWP, bank, rekening), sumber dana, **KPA & DIPA** per tahun anggaran (tambah, ubah & hapus oleh Administrator; tab **Nominatif Pegawai** dan **Narasumber** hanya terlihat dan dikelola Administrator, kedua bendahara & Operator Pencairan; data yang sudah dipakai dokumen/POK tidak bisa dihapus, RM & BLU dilindungi). **Draft Excel / Upload Excel** untuk menambah banyak akun belanja, unit kerja, atau penyedia sekaligus |
| `/pengguna`   | Kelola pengguna, peran, status, data penanda tangan PPK & Pejabat Pengadaan (NIP, pangkat, SK), atur ulang kata sandi (khusus Administrator) |

Nomor dibuat database: paket pengadaan `PKT-2026-0001` (tahun mengikuti tanggal Nota Dinas), dokumen belanja `BLJ-2026-0001`,
rekap pencairan `CAIR-2026-0001`, rekap pengesahan `SAH-2026-0001` (tahun rekap mengikuti tanggal pencairan/pengesahan). Nomor tidak dipakai ulang walau dokumennya dihapus atau rekapnya dibatalkan.

### Kegiatan Unit

Di Dashboard, klik judul tabel **Kegiatan Belanja** lalu pilih **Kegiatan Unit**. Isinya kegiatan yang sama dengan Kegiatan Belanja, tetapi kolom No. Dokumen
dan Penyedia diganti satu kolom **Unit Kerja**, dengan filter unit kerja. Honor Narsum & Invoice tidak dicatat per unit kerja: unitnya tampil "–" dan
bisa disaring lewat pilihan **Tanpa unit kerja**, sehingga jumlah kedua tabel selalu sama.

### POK Detail & upload FA Detail

Di Dashboard, klik judul tabel **Kegiatan Belanja** lalu pilih **POK Detail** (dulu bernama Kertas Kerja POK) atau **POK per KRO**.

**POK per KRO** (v153, `susunBarisKro` di `lib/mak.ts`): baris POK Detail dijumlahkan per kode tiga ruas (mis. `1975.DAB.002`) dengan kolom
Uraian KRO, Kode MAK, Sumber Dana, Pagu, Realisasi, dan Sisa Anggaran. Kode yang memakai RM dan BLU tampil dua baris, satu per sumber dana.
Saringannya sama dengan POK Detail dan totalnya selalu sama; pencariannya menurut uraian atau kode. Uraiannya diambil dari nama kode itu, nama KRO induknya di bawahnya.

**Tahun anggaran** (di sebelah pilihan bulan; pilihan yang sama dengan menu lain): TA tahun lalu · TA berjalan (bawaan) · TA tahun depan,
ditambah tahun lain yang punya data. Di Dashboard berlaku untuk kartu Pagu Belanja & jenis belanja, kartu BLU/RM, grafik Target vs Realisasi (bulanan), Target per Jenis Belanja, tabel Kegiatan
Belanja (menurut tanggal dokumen), dan POK Detail. Pagu diambil dari FA Detail aktif tahun itu (`pok_aktif(p_tahun)`); bila FA Detail
tahun itu belum diunggah, kartu menampilkan "FA Detail TA … belum diunggah". Pilihan tahun selain tahun berjalan disorot oranye.

**Rentang tanggal** (v161, `components/PilihRentang.tsx`, `lib/rentang.ts`): pilihan cepat (hari ini, 7 hari terakhir, bulan, triwulan) atau tanggal
sendiri di tahun anggaran itu. Berlaku untuk kartu Belanja BLU/RM, Kegiatan Belanja & Kegiatan Unit, menurut tanggal Nota Dinas (Kwitansi/SPK) atau
tanggal dokumen (lainnya), sama dengan rekap Download menu Belanja. Disaring di browser dari data yang sudah dimuat, tanpa kueri baru.
Kartu Pagu Belanja menambahkan **realisasi dalam rentang**: FA Detail terakhir yang diunggah di rentang itu dikurangi yang terakhir sebelum rentangnya.
Tanggalnya tanggal unggah (paling lambat akhir bulan periodenya), jadi ketelitiannya mengikuti seberapa sering FA Detail diunggah. Karena unggahan
bulan yang sama saling menimpa (v151), yang disimpan per hari hanya jumlahnya per sumber dana × jenis belanja. Grafik & target tetap per bulan.

- **Kolom:** Uraian Kegiatan (uraian item + sub komponen), Kode MAK, Akun, Sumber Dana, Pagu, Realisasi (+ % serapan), Sisa Anggaran.
- **Sumber dana dari kode akun:** 525xxx (Barang BLU) dan 537xxx (Modal BLU) = **BLU**, akun lainnya = **RM**. Setelah sumber dana dipilih,
  pilihan MAK/akun di semua form dan saringan (termasuk *Jenis belanja* di Dashboard dan Blokir Anggaran) hanya menampilkan akun dana itu.
- **Sisa anggaran** = pagu − blokir − realisasi s.d. periode (sama dengan kolom SISA ANGGARAN di SAKTI).
  **Blokir** diambil dari kolom *Lock Pagu* FA Detail SAKTI; perubahan blokir dilakukan di SAKTI lalu FA Detail diunggah ulang.
  Nilainya selalu tampil walau Rp0 (sejak v154) di kartu Jenis Belanja dan di kartu total tabel POK Detail & POK per KRO, dengan urutan Pagu, Blokir, Realisasi, Sisa.
- **Perencanaan — target penarikan dana (Halaman III DIPA)**: menu **Perencanaan** (Perencanaan & Administrator) berisi tabel
  12 bulan × Belanja Pegawai/Barang/Modal (RM) dan Barang/Modal (BLU) per tahun anggaran, dengan Total, Pagu POK, dan Selisih
  (✓ bila total target = pagu FA Detail). Bisa diisi langsung atau lewat **Draft Excel / Upload Excel**; disimpan lewat RPC
  `simpan_target_penarikan` (tabel `target_penarikan`, tercatat di Riwayat Aktivitas). Halaman yang sama menampilkan FA Detail tahun terpilih
  dan tombol Upload FA Detail. Dashboard: grafik **Target vs Realisasi** & **Target per Jenis Belanja** memakai target ini;
  realisasinya dari **FA Detail basis SP2D** yang diunggah Perencanaan (v140; pilihan tanggal pencairan/pengesahan dihapus di v150).
  Boleh diunggah tiap hari: sejak v151 unggahan baru **menimpa** unggahan lama di bulan yang sama, baik datanya maupun berkas Excel-nya
  (`terapkan_pok` → `berkas_lama`, dihapus aplikasi dari Storage), jadi tersimpan paling banyak satu FA Detail per bulan.
  Realisasi FA Detail bersifat kumulatif, jadi nilai per bulan = selisih antarperiode yang diunggah (RPC `realisasi_fa_detail`,
  `lib/target.ts`). Unggah FA Detail setiap bulan: bulan yang terlewat digabung ke bulan berikutnya dan deviasinya tidak dihitung.
  **Deviasi Hal. III DIPA** = rata-rata selisih mutlak realisasi terhadap target tiap bulan; sejak v142 bulan berjalan langsung ikut dihitung (tidak
  menunggu tutup buku). Di grafik Batang Tahunan, tahun berjalan dibandingkan dengan target s.d. bulan yang sudah ada realisasinya.
  Warna angka capaian & deviasi (sejak v143, `nadaDeviasi`): **merah** realisasi kurang dari target lebih dari 5%, **hijau** dalam batas 5%,
  **kuning** melebihi target lebih dari 5%. Kurva S menggambar persen terhadap pagu, tetapi angka deviasinya juga terhadap target (kumulatif).
  Kurva S selalu per bulan; pilihan Bulanan/Tahunan hanya muncul di grafik Batang (sejak v160).
  Target per Jenis Belanja (sejak v144): baris atas realisasi / target Januari s.d. bulan terpilih (persen & warnanya di label), baris bawah
  seluruh realisasi tahun itu / target setahun (s.d. Des).
- **Aturan RPD (rencana penarikan dana)**: target TA *n* baru bisa diisi (sel tabel, Draft/Upload Excel, Simpan) setelah **FA Detail TA *n*
  diunggah** — sebelum itu tabel terkunci dengan pesan "Upload FA Detail TA *n* terlebih dahulu" dan tombol Upload FA Detail.
  Total target tiap jenis belanja **tidak boleh melebihi pagu FA Detail**: baris yang melebihi ditandai **merah** ("Melebihi pagu",
  Selisih +Rp… merah), muncul notifikasi merah di atas tabel, dan Simpan Target dinonaktifkan. Target yang **kurang dari pagu**
  ditandai **kuning** ("Kurang dari pagu", Selisih −Rp…) dengan notifikasi terpisah, tetapi tetap boleh disimpan.
  Pagu per jenis dari RPC `pagu_per_jenis(tahun)`; server memeriksa aturan yang sama di `simpan_target_penarikan` (seluruh penyimpanan
  dibatalkan bila dilanggar). Draft Excel menyertakan kolom *Pagu FA Detail* sebagai acuan (tidak dibaca saat upload).
- **Blokir anggaran manual** (Perencanaan → *Blokir Anggaran*, Perencanaan & Administrator): pilih **KRO → RO → Komponen →
  Sub Komponen → Akun → Detail** dari FA Detail aktif (tingkat yang pilihannya hanya satu terisi otomatis), isi nilai blokir
  (≤ pagu detail) dan keterangan. Disimpan per tahun × kode MAK × nomor item (tabel `blokir_manual`, RPC `simpan_blokir_manual` /
  `hapus_blokir_manual`, tercatat di Riwayat Aktivitas) sehingga tetap berlaku setelah FA Detail diunggah ulang. Blokir manual
  **menggantikan** Lock Pagu SAKTI untuk detail itu; sisa anggaran = pagu − blokir efektif − realisasi dipakai di Dashboard,
  POK Detail, dan pemeriksaan pengesahan/dokumen belanja (`app.lock_efektif`, `app.sisa_mak`, `app.anggaran_pengesahan`).
  Blokir untuk detail yang tidak ada lagi di FA Detail aktif ditandai "tidak berlaku".
- **Pengesahan — sisa anggaran per MAK**: di form Sahkan → *Intip rincian*, kegiatan yang MAK-nya tidak cukup ditandai merah
  (sisa · diusulkan · kurang). MAK yang keliru diperbaiki lewat **pengajuan perubahan** (*Ganti MAK* langsung di Pengesahan dihapus sejak v122).
- **NPWP** diberi pemisah sendiri selama diketik (sejak v124; `InputNpwp` di `components/ui.tsx`, `formatNpwp` di `lib/format.ts`): 16 angka menjadi
  `001.234.567.8-901.000`, NPWP lama 15 angka `01.234.567.8-901.000`. Berlaku di Referensi, isian penyedia di Belanja, dan hasil unggah Excel.
- **Impor referensi dari Excel** (Referensi → tab Akun Belanja / Unit Kerja / Penyedia / Nominatif Pegawai → **Draft Excel**, isi, lalu **Upload Excel**):
  draft berisi lembar isian (kolom *Jenis Belanja* akun berupa dropdown: Belanja Pegawai/Barang/Modal (RM), Belanja Barang/Modal (BLU)),
  petunjuk, dan data yang sudah ada. Sebelum disimpan tampil pratinjau: data baru, yang sudah ada (dilewati, tidak ditimpa), dan baris
  yang perlu diperbaiki beserta nomor barisnya. Jenis belanja & sumber dana akun tetap ditentukan kode akun (kolom dropdown = cek silang).
  Maks. 1.000 baris sekali unggah; disimpan lewat RPC `impor_referensi` (satu catatan Riwayat Aktivitas). Baca/tulis .xlsx: `lib/xlsx.ts`.
- **Periode berjalan** (tahun anggaran & bulan berjalan di Dashboard) otomatis mengikuti tanggal hari ini di perangkat pengguna
  (`tahunBerjalan()`, `bulanBerjalan()` di `lib/data.ts`). Bila FA Detail aktif lebih lama dari bulan berjalan, kartu Pagu Belanja
  menampilkan peringatan agar FA Detail terbaru diunggah.
- Semua filter dan kotak pilihan memakai satu komponen, `components/Combobox.tsx` (sejak v110): diklik membuka panel berisi kotak **Cari**, daftar setinggi
  tetap yang digulir, dan jumlah pilihannya. Jangan memakai `<select>` untuk pilihan baru, kecuali di dalam lembar Tempel Excel dan nomor halaman di HP.
- Semua tabel data dibagi per halaman, **paling banyak 25 baris** (sejak v107; `BARIS_PER_HALAMAN` di `components/ui.tsx`). Lembar isian barang (HPS, harga)
  tetap utuh supaya bisa ditempel dan diketik seperti Excel. Warna sumber dana: **RM gelap**, **BLU oranye**.

**Upload FA Detail** (Perencanaan & Administrator): unduh dari SAKTI *Laporan Realisasi SP2D — FA Detail 16 Segmen*
per Program sampai **Item** (atau sampai Akun) dalam format **Excel (.xlsx)**, klik **Upload FA Detail**, pilih / seret filenya.
**Hanya basis SP2D yang diterima** (judul `LAPORAN REALISASI SP2D TA …`). Berkas basis akrual (`LAPORAN KETERSEDIAAN DANA DETAIL TA …`),
berjudul lain, tanpa judul, atau bukan .xlsx **ditolak** sebelum bisa diterapkan.
Aplikasi menampilkan ringkasan dan hasil validasi (total dicocokkan dengan baris **JUMLAH SELURUHNYA**, jumlah item dengan nilai akun,
kode satker 287494). Setelah **Terapkan data**:

- file asli disimpan di Storage `fa-detail`, isinya disimpan di tabel `pok_*`, dan menjadi **POK aktif** untuk tahunnya
  (unggahan lama tetap tersimpan sebagai riwayat);
- kartu **Pagu Belanja**, tabel POK Detail, daftar MAK di form catat belanja, dan sisa anggaran saat pengesahan langsung
  memakai data baru untuk semua pengguna; unggahan tercatat di riwayat aktivitas.

### Cara angka di kartu dihitung

- **Pagu Belanja (RM + BLU)** = jumlah pagu, blokir, dan realisasi per jenis belanja (51 Pegawai, 52 Barang, 53 Modal) dari FA Detail aktif.
- **Kartu BLU & RM**: pagu dari FA Detail aktif; sejak v97 angkanya sama dengan menunya (`lib/ringkasan.ts`).
  **Total Belanja** = semua paket di menu Belanja + honorarium, gaji, remunerasi, perjadin & invoice yang dicatat langsung (persen dari pagu);
  **Nilai Pencairan** = *Sudah dicairkan* di menu Pencairan (belanja RM dicairkan otomatis setelah pajaknya divalidasi; tetap dihitung setelah disahkan);
  **Nilai Pengesahan** = *Sudah disahkan* di menu Pengesahan; **Total Kegiatan** = banyaknya kegiatan dalam Total Belanja.

## Database

| Objek | Isi |
|---|---|
| `izin_peran` | Matriks izin per peran (sama dengan `lib/akses.ts`) |
| `unit_kerja`, `sumber_dana`, `akun`, `penyedia` | Referensi (penyedia termasuk data pembayaran untuk dokumen pengadaan; kolom `kelompok`: penyedia / penerima) |
| `pengguna` | Profil pengguna, tertaut ke akun Supabase Auth (`auth_id`); NIP, pangkat, SK untuk penanda tangan |
| `penerima`, `pengajuan_penerima` | Daftar nominatif pegawai & narasumber (NIP, NPWP, rekening; dibatasi RLS), dan penerima tiap dokumen honorarium, gaji, remunerasi & perjadin |
| `pengaturan_dokumen` | Data KPA & DIPA serta pembuat dokumen per tahun anggaran (dicetak di dokumen Kontrak) |
| `paket_pengadaan`, view `v_paket` | Paket pengadaan alur Kwitansi (tahap 1–4) atau Kontrak (`alur`, tahap 1–7, isian di `kontrak`): daftar barang (JSON), nomor & tanggal tiap dokumen, PPK, Pejabat Pengadaan, penyedia, salinan data cetak (`arsip`), dokumen belanja hasil kwitansi (`pengajuan_id`) |
| `pengajuan` | Dokumen belanja (kolom `pencairan_nomor`, `pengesahan_nomor` menunjuk rekapnya) |
| `rekap_pencairan`, `rekap_pengesahan` | Rekap berceklist: tanggal, sumber dana, jenis pembayaran (pencairan), No. referensi, jumlah & total |
| view `v_pengajuan` | Dokumen belanja + status (*Belum dicairkan / Dicairkan / Disahkan*) yang dihitung dari rekapnya (posisi lengkap termasuk *Menunggu pajak* dihitung aplikasi, `lib/data.ts`), validasi pajak, pengajuan perubahan + nomor paket asal (`paket_id`) |
| `aktivitas` | Riwayat aktivitas (hanya bertambah) |
| `pok_unggahan`, `pok_uraian`, `pok_mak`, `pok_item` | POK Detail dari FA Detail |
| `realisasi_harian` | Realisasi kumulatif FA Detail per hari unggah, per sumber dana × jenis belanja (filter rentang tanggal) |
| Skema `app` | Fungsi bantu & penghitung nomor dokumen (tidak terbuka lewat API) |

Fungsi RPC yang dipanggil aplikasi: `simpan_nota_dinas`, `simpan_pesanan`, `simpan_pembelian`, `simpan_kwitansi`,
`batal_tahap_paket`, `hapus_paket`, `simpan_data_pejabat`, `buat_pengajuan`, `ubah_pengajuan`, `hapus_pengajuan`, `validasi_pajak`, `buat_rekap_pencairan`,
`buat_rekap_pengesahan`, `ajukan_perubahan`, `buka_perubahan`, `tutup_perubahan`, `cek_anggaran_pengesahan`, `catat_aktivitas`,
`jejak_dokumen`, `simpan_referensi`, `terapkan_pok`, `pok_aktif`. Fungsi `admin_*` hanya bisa dipanggil API server (service role).

> **Security Advisor** Supabase menampilkan peringatan *"Signed-In Users Can Execute SECURITY DEFINER Function"* untuk fungsi RPC di atas.
> Ini disengaja: fungsi-fungsi itulah satu-satunya jalan mengubah data, dan setiap fungsi memeriksa peran & status di dalamnya.
> Pengguna yang belum login (anon) tidak punya akses ke tabel maupun fungsi apa pun.

### Memasang di project Supabase baru (mis. untuk uji coba)

1. Buat project baru di Supabase.
2. Buka **SQL Editor**, jalankan berurutan isi seluruh file di `supabase/migrations/` (urut nama file:
   `20261018210500…`, `20261019090000…`, `20261019103000…`, `20261019150000…`, `20261019160000…`, `20261020090000…`),
   lalu `supabase/seed/01_referensi.sql` dan `supabase/seed/02_pok_oktober_2026.sql`.
3. Ikuti *Langkah pertama* di atas, lalu isi variabel lingkungan dengan URL & kunci project baru.

`supabase/rollback/20261018210500_belanjaku_skema_down.sql` menghapus seluruh skema **beserta semua datanya** — hanya untuk uji coba.

## Struktur folder

```
belanjaku-pip/
├── app/
│   ├── layout.tsx          # root layout: font, tema, StoreProvider, AppShell
│   ├── globals.css         # seluruh styling (token warna terang & gelap)
│   ├── page.tsx            # redirect ke /dashboard
│   ├── <modul>/page.tsx    # dashboard, pengadaan, belanja, aktivitas, pencairan, pengesahan, referensi, pengguna
│   ├── api/pengguna/       # API server kelola akun (route.ts, [id]/route.ts, [id]/sandi/route.ts = atur ulang kata sandi)
│   └── api/akun/sandi/     # API server ganti kata sandi sendiri (menghapus tanda wajib ganti)
├── components/
│   ├── AppShell.tsx        # rail ikon + navigasi + menu akun; Login bila belum masuk
│   ├── Login.tsx           # halaman masuk (Supabase Auth)
│   ├── PelabuhanSenja.tsx  # pemandangan beranimasi di halaman masuk (SVG + CSS, diam bila perangkat mengurangi gerakan)
│   ├── GantiSandi.tsx      # ganti kata sandi sendiri; mode wajib setelah diatur ulang Administrator
│   ├── StoreProvider.tsx   # sesi, data dari Supabase, realtime, aksi (RPC), hak akses, toast
│   ├── RekapBelanja.tsx    # daftar berceklist + riwayat rekap (dipakai Pencairan & Pengesahan)
│   ├── CetakPengadaan.tsx  # 10 dokumen pengadaan A4 (format berkas Excel NODIN_KWITANSI)
│   ├── PilihRentang.tsx    # filter rentang tanggal Dashboard
│   ├── PilihTahun.tsx      # pilihan tahun anggaran bersama semua menu
│   ├── UnduhRekap.tsx      # tombol Download & jendela pilihan rekap Excel (Belanja, Pencairan, Pengesahan)
│   ├── IsianDokumen.tsx    # kolom Tgl & No. satu dokumen Kwitansi (otomatis / tulis manual)
│   ├── TabelBarang.tsx     # tabel barang/jasa bergaya Excel di form pengadaan (blok sel, keyboard, salin/tempel, urungkan)
│   ├── TempelExcel.tsx     # bilah hasil tempel & dialog atur kolom/baris salinan Excel
│   ├── Combobox.tsx, CetakKegiatan.tsx, UnggahFaDetail.tsx, KolomKegiatan.tsx, Icon.tsx, Logo.tsx, ui.tsx
│   └── modules/            # satu file per modul
├── lib/
│   ├── supabase.ts         # klien Supabase di browser (publishable key)
│   ├── supabaseServer.ts   # klien server (secret key) + pemeriksaan pengguna/Administrator untuk API
│   ├── sandi.ts            # aturan kata sandi, pembuat kata sandi sementara, tanda wajib ganti
│   ├── db.ts               # pemuat data & pemetaan baris database → tipe aplikasi
│   ├── akses.ts            # HAK AKSES per peran (modul & izin)
│   ├── lautInteraktif.ts   # latar laut interaktif di belakang form masuk: ombak mengikuti kursor, riak saat diklik, kapal kecil (canvas; diam bila gerakan dikurangi)
│   ├── rentang.ts          # aturan rentang tanggal: pilihan cepat, teksnya, dan saringan kegiatan
│   ├── mak.ts              # tipe & penyusun data MAK / POK Detail
│   ├── faDetail.ts         # pembaca file FA Detail (.xlsx) SAKTI di browser + validasi
│   ├── unduhRekap.ts       # saringan & susunan rekap Excel Belanja, Pencairan, Pengesahan
│   ├── pengadaan.ts        # tahap, jumlah & PPN, terbilang, tanggal dalam huruf, pola nomor dokumen pengadaan
│   ├── tempelExcel.ts      # pengurai salinan Excel/draft RAB → barang/jasa (judul kolom, kelompok, spesifikasi, angka)
│   ├── gambarDokumen.ts    # kop surat & logo kaki halaman dokumen pengadaan (KAN, SGS) sebagai data URI
│   ├── data.ts             # konstanta & DATA CONTOH dashboard
│   ├── types.ts            # tipe data
│   └── format.ts           # format rupiah & tanggal Indonesia
├── supabase/
│   ├── migrations/         # skema database (tabel, RLS, RPC, storage, realtime)
│   ├── seed/               # data awal referensi & POK Detail
│   └── rollback/           # penghapus skema (uji coba)
├── .env.example            # contoh variabel lingkungan
└── vercel.json             # region fungsi Vercel (sin1)
```

## Pemecahan masalah

| Gejala | Penyebab & solusi |
|---|---|
| Layar *"Belanjaku belum tersambung ke database"* | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` kosong. Komputer: isi `.env.local` lalu jalankan ulang `npm run dev`. Vercel: isi Environment Variables lalu **Redeploy**. |
| *"Akun ini belum terdaftar di Belanjaku"* | Akun login ada di Supabase Auth tetapi belum punya profil. Buat pengguna lewat modul Pengguna (bukan dari dashboard Supabase), kecuali akun Administrator pertama. |
| *"Server belum dikonfigurasi: isi SUPABASE_SECRET_KEY…"* saat menambah pengguna | Isi `SUPABASE_SECRET_KEY` (lalu jalankan ulang / Redeploy). |
| *"Akun ini nonaktif"* | Akun dinonaktifkan Administrator; aktifkan lagi di modul Pengguna. |
| Data tidak muncul setelah upload FA Detail | Pastikan file `.xlsx` hasil SAKTI *FA Detail 16 Segmen* dan hasil validasi tidak berisi galat. |
| *"Database belum diperbarui ke versi aplikasi ini"* | Migrasi terbaru belum dijalankan di Supabase. Jalankan file migrasi yang belum ada (urut nama file) di SQL Editor. |
| Kotak centang / tombol **Cairkan** tidak muncul | Peran Anda hanya melihat. Pencairan: Bendahara Pengeluaran (& Pembantu), Operator Pencairan, Administrator. |
| Kotak centang / tombol **Sahkan** tidak muncul | Pengesahan: Bendahara Pengeluaran (& Pembantu), Operator Pengesahan, Administrator. |
| *"Peran … hanya boleh satu akun aktif"* | Operator Pencairan / Operator Pengesahan sudah dipegang akun lain. Nonaktifkan atau ubah peran akun itu dulu. |
| Tombol **Terbitkan / Catat** di Pengadaan tidak muncul | Tahap paket bukan giliran peran Anda, atau paket milik PPK / Pejabat Pengadaan lain. Nota Dinas & Kwitansi: PPK paket itu; Surat Pesanan & Nota Pembelian: Pejabat Pengadaan (Operator Pengadaan & Administrator boleh semua). |
| Kwitansi / Kontrak sudah lengkap tetapi **tidak ada di Pencairan** | Belum divalidasi. Lihat kolom Tahap: *Menunggu validasi …* (pejabat itu mencentang lalu **Validasi**) atau *Dikembalikan …* (perbaiki lalu simpan ulang). |
| *"Nota dinas … tidak bisa diubah karena Surat Pesanan sudah terbit"* | Minta Pejabat Pengadaan **membatalkan** Surat Pesanan (isiannya tetap tersimpan), perbaiki Nota Dinas, lalu SP diterbitkan ulang. |
| Hasil cetak dokumen mengecil, terpotong, atau ada tanggal/alamat web di tepi kertas | Di jendela cetak: kertas **A4**, skala **100% / Default**, margin **Default** (bukan *Minimum*/*Kustom*). Chrome & Edge tidak mencetak tanggal/URL bila margin Default; di Safari / Firefox matikan **Header dan footer**. |
| NIP / SK tercetak titik-titik | Data penanda tangan belum diisi: modul Pengguna (Administrator) atau tombol **Data penanda tangan** di menu Kwitansi. |
| Daftar dari Excel masuk ke kolom yang salah saat ditempel | Klik **Atur kolom & baris…** di bilah hasil tempel, pilih arti kolom yang benar (atau ubah jenis baris), lalu **Masukkan** — atau **Urungkan** (`Ctrl/⌘+Z`). Ikut menyalin baris judul kolom (Uraian, Volume, Satuan, Harga Satuan, Jumlah) membuat pengenalan otomatis paling tepat. |
| Spesifikasi barang tidak ada kolomnya / barisnya | Sejak v29 setiap baris tabel HPS adalah barang/jasa. Tulis spesifikasi langsung di teks Uraian (mis. `Solar non subsidi`), atau jadikan baris sendiri dengan jumlah, satuan, dan harga. |
| Seret mouse di tabel malah memilih teks, bukan memblok sel | Sel itu sedang disunting (kursor di dalam teks). Tekan `Esc` / `Enter` atau klik sel lain dulu, lalu seret. Blok sel memakai mouse/trackpad; di HP sel cukup diketuk. |
| Tombol **Tempel dari Excel** tidak membaca salinan | Browser meminta izin membaca clipboard — pilih **Izinkan**. Bila izin ditolak, klik sel Uraian di tabel lalu tekan `⌘V` / `Ctrl+V`. |
| Form pengadaan tidak tertutup saat menekan Esc | Disengaja: setelah ada isian, Esc / klik di luar tidak menutup form agar daftar barang tidak hilang. Tutup lewat **Batal** atau **×**. |
| Kop surat / logo tidak tampil atau tampil sebagai ikon rusak | Sejak v23 gambar tertanam di `lib/gambarDokumen.ts`. Pastikan file itu ikut ter-push dan deploy Vercel terbaru sudah selesai, lalu muat ulang halaman (⌘⇧R). |
