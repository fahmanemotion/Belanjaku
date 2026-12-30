/**
 * SYARAT-SYARAT UMUM KONTRAK (SSUK) yang dicetak bersama SPK
 * ----------------------------------------------------------
 * Dua naskah: Barang dan Konstruksi, dipilih lewat kolom JNS PKR di isian SPK (kontrak.nd.jnsPkr).
 * Teksnya sesuai berkas SSUK dari PIP Makassar; ubah di sini bila naskahnya direvisi.
 * Huruf & angka butir (a. / 1) / (a)) diberikan saat dicetak menurut urutannya, jadi tidak ditulis di teks.
 */
import type { JnsPkr } from "./types";

export type ButirSsuk = string | { t: string; sub: ButirSsuk[] };
export interface PasalSsuk {
  judul: string;
  /** kalimat tanpa huruf: isi pasalnya, atau kalimat pembuka sebelum butir */
  isi?: string;
  butir?: ButirSsuk[];
}

const BARANG: PasalSsuk[] = [
  {
    judul: "LINGKUP PEKERJAAN",
    isi: "Penyedia yang ditunjuk berkewajiban untuk menyelesaikan pekerjaan dalam jangka waktu yang ditentukan, sesuai dengan volume, spesifikasi teknis dan harga yang tercantum dalam SPK.",
  },
  {
    judul: "HUKUM YANG BERLAKU",
    isi: "Keabsahan, interpretasi, dan pelaksanaan SPK ini didasarkan kepada hukum Republik Indonesia.",
  },
  {
    judul: "PENYEDIA JASA MANDIRI",
    isi: "Penyedia bertanggung jawab penuh terhadap personil serta pekerjaan yang dilakukan.",
  },
  {
    judul: "HARGA SPK",
    butir: [
      "PPK membayar kepada penyedia atas pelaksanaan pekerjaan dalam SPK sebesar harga SPK.",
      "Harga SPK telah memperhitungkan keuntungan, beban pajak dan biaya overhead serta biaya asuransi.",
      "Rincian harga SPK sesuai dengan rincian yang tercantum dalam daftar kuantitas dan harga (untuk kontrak harga satuan atau kontrak gabungan harga satuan dan lump sum).",
    ],
  },
  {
    judul: "HAK KEPEMILIKAN",
    butir: [
      "PPK berhak atas kepemilikan semua barang/bahan yang terkait langsung atau disediakan sehubungan dengan jasa yang diberikan oleh penyedia kepada PPK. Jika diminta oleh PPK maka penyedia berkewajiban untuk membantu secara optimal pengalihan hak kepemilikan tersebut kepada PPK sesuai dengan hukum yang berlaku.",
      "Hak kepemilikan atas peralatan dan barang/bahan yang disediakan oleh PPK tetap pada PPK, dan semua peralatan tersebut harus dikembalikan kepada PPK pada saat SPK berakhir atau jika tidak diperlukan lagi oleh penyedia. Semua peralatan tersebut harus dikembalikan dalam kondisi yang sama pada saat diberikan kepada penyedia dengan pengecualian keausan akibat pemakaian yang wajar.",
    ],
  },
  {
    judul: "CACAT MUTU",
    isi: "PPK akan memeriksa setiap hasil pekerjaan penyedia dan memberitahukan secara tertulis penyedia atas setiap cacat mutu yang ditemukan. PPK dapat memerintahkan penyedia untuk menemukan dan mengungkapkan cacat mutu, serta menguji pekerjaan yang dianggap oleh PPK mengandung cacat mutu. Penyedia bertanggung jawab atas cacat mutu selama 6 (enam) bulan setelah serah terima hasil pekerjaan.",
  },
  {
    judul: "PERPAJAKAN",
    isi: "Penyedia berkewajiban untuk membayar semua pajak, bea, retribusi, dan pungutan lain yang sah yang dibebankan oleh hukum yang berlaku atas pelaksanaan SPK. Semua pengeluaran perpajakan ini dianggap telah termasuk dalam harga SPK.",
  },
  {
    judul: "PENGALIHAN DAN/ATAU SUBKONTRAK",
    isi: "Penyedia dilarang untuk mengalihkan dan/atau mensubkontrakkan sebagian atau seluruh pekerjaan. Pengalihan seluruh pekerjaan hanya diperbolehkan dalam hal pergantian nama penyedia, baik sebagai akibat peleburan (merger) atau akibat lainnya.",
  },
  {
    judul: "JADWAL",
    butir: [
      "SPK ini berlaku efektif pada tanggal penandatanganan oleh para pihak atau pada tanggal yang ditetapkan dalam SP.",
      "Waktu pelaksanaan SPK adalah sejak tanggal mulai kerja yang tercantum dalam SP.",
      "Penyedia harus menyelesaikan pekerjaan sesuai jadwal yang ditentukan.",
      "Apabila penyedia berpendapat tidak dapat menyelesaikan pekerjaan sesuai jadwal karena keadaan diluar pengendaliannya dan penyedia telah melaporkan kejadian tersebut kepada PPK, maka PPK dapat melakukan penjadwalan kembali pelaksanaan tugas penyedia dengan adendum SPK.",
    ],
  },
  {
    judul: "ASURANSI",
    butir: [
      {
        t: "Penyedia wajib menyediakan asuransi sejak SP sampai dengan tanggal selesainya pemeliharaan untuk:",
        sub: [
          "semua barang dan peralatan yang mempunyai risiko tinggi terjadinya kecelakaan, pelaksanaan pekerjaan, serta pekerja untuk pelaksanaan pekerjaan, atas segala risiko terhadap kecelakaan, kerusakan, kehilangan, serta risiko lain yang tidak dapat diduga;",
          "pihak ketiga sebagai akibat kecelakaan di tempat kerjanya; dan",
          "perlindungan terhadap kegagalan bangunan.",
        ],
      },
      "Besarnya asuransi sudah diperhitungkan dalam penawaran dan termasuk dalam harga SPK.",
    ],
  },
  {
    judul: "PENANGGUNGAN DAN RISIKO",
    butir: [
      {
        t: "Penyedia berkewajiban untuk melindungi, membebaskan, dan menanggung tanpa batas PPK beserta instansinya terhadap semua bentuk tuntutan, tanggung jawab, kewajiban, kehilangan, kerugian, denda, gugatan atau tuntutan hukum, proses pemeriksaan hukum, dan biaya yang dikenakan terhadap PPK beserta instansinya (kecuali kerugian yang mendasari tuntutan tersebut disebabkan kesalahan atau kelalaian berat PPK) sehubungan dengan klaim yang timbul dari hal-hal berikut terhitung sejak Tanggal Mulai Kerja sampai dengan tanggal penandatanganan berita acara penyerahan akhir:",
        sub: [
          "kehilangan atau kerusakan peralatan dan harta benda penyedia dan Personil;",
          "cidera tubuh, sakit atau kematian Personil;",
          "kehilangan atau kerusakan harta benda, dan cidera tubuh, sakit atau kematian pihak ketiga;",
        ],
      },
      "Terhitung sejak Tanggal Mulai Kerja sampai dengan tanggal penandatanganan berita acara penyerahan awal, semua risiko kehilangan atau kerusakan Hasil Pekerjaan ini, Bahan dan Perlengkapan merupakan risiko penyedia, kecuali kerugian atau kerusakan tersebut diakibatkan oleh kesalahan atau kelalaian PPK.",
      "Pertanggungan asuransi yang dimiliki oleh penyedia tidak membatasi kewajiban penanggungan dalam syarat ini.",
      "Kehilangan atau kerusakan terhadap Hasil Pekerjaan atau Bahan yang menyatu dengan Hasil Pekerjaan selama Tanggal Mulai Kerja dan batas akhir Masa Pemeliharaan harus diganti atau diperbaiki oleh penyedia atas tanggungannya sendiri jika kehilangan atau kerusakan tersebut terjadi akibat tindakan atau kelalaian penyedia.",
    ],
  },
  {
    judul: "PENGAWASAN DAN PEMERIKSAAN",
    isi: "PPK berwenang melakukan pengawasan dan pemeriksaan terhadap pelaksanaan pekerjaan yang dilaksanakan oleh penyedia. Apabila diperlukan, PPK dapat memerintahkan kepada pihak ketiga untuk melakukan pengawasan dan pemeriksaan atas semua pelaksanaan pekerjaan yang dilaksanakan oleh penyedia.",
  },
  {
    judul: "PENGUJIAN",
    isi: "Jika PPK atau Pengawas Pekerjaan memerintahkan penyedia untuk melakukan pengujian Cacat Mutu yang tidak tercantum dalam Spesifikasi Teknis dan Gambar, dan hasil uji coba menunjukkan adanya Cacat Mutu maka penyedia berkewajiban untuk menanggung biaya pengujian tersebut. Jika tidak ditemukan adanya Cacat Mutu maka uji coba tersebut dianggap sebagai Peristiwa Kompensasi.",
  },
  {
    judul: "LAPORAN HASIL PEKERJAAN",
    butir: [
      "Pemeriksaan pekerjaan dilakukan selama pelaksanaan SPK untuk menetapkan volume pekerjaan atau kegiatan yang telah dilaksanakan guna pembayaran hasil pekerjaan. Hasil pemeriksaan pekerjaan dituangkan dalam laporan kemajuan hasil pekerjaan.",
      "Untuk kepentingan pengendalian dan pengawasan pelaksanaan pekerjaan, seluruh aktivitas kegiatan pekerjaan di lokasi pekerjaan dicatat dalam buku harian sebagai bahan laporan harian pekerjaan yang berisi rencana dan realisasi pekerjaan harian.",
      {
        t: "Laporan harian berisi:",
        sub: [
          "jenis dan kuantitas bahan yang berada di lokasi pekerjaan;",
          "penempatan tenaga kerja untuk tiap macam tugasnya;",
          "jenis, jumlah dan kondisi peralatan;",
          "jenis dan kuantitas pekerjaan yang dilaksanakan;",
          "keadaan cuaca termasuk hujan, banjir dan peristiwa alam lainnya yang berpengaruh terhadap kelancaran pekerjaan; dan",
          "catatan-catatan lain yang berkenaan dengan pelaksanaan.",
        ],
      },
      "Laporan harian dibuat oleh penyedia, apabila diperlukan diperiksa oleh konsultan dan disetujui oleh wakil PPK.",
      "Laporan mingguan terdiri dari rangkuman laporan harian dan berisi hasil kemajuan fisik pekerjaan dalam periode satu minggu, serta hal-hal penting yang perlu ditonjolkan.",
      "Laporan bulanan terdiri dari rangkuman laporan mingguan dan berisi hasil kemajuan fisik pekerjaan dalam periode satu bulan, serta hal-hal penting yang perlu ditonjolkan.",
      "Untuk merekam kegiatan pelaksanaan proyek, PPK membuat foto-foto dokumentasi pelaksanaan pekerjaan di lokasi pekerjaan.",
    ],
  },
  {
    judul: "WAKTU PENYELESAIAN PEKERJAAN",
    butir: [
      "Kecuali SPK diputuskan lebih awal, penyedia berkewajiban untuk memulai pelaksanaan pekerjaan pada Tanggal Mulai Kerja, dan melaksanakan pekerjaan sesuai dengan program mutu, serta menyelesaikan pekerjaan selambat-lambatnya pada Tanggal Penyelesaian yang ditetapkan dalam SP.",
      "Jika pekerjaan tidak selesai pada Tanggal Penyelesaian bukan akibat Keadaan Kahar atau Peristiwa Kompensasi atau karena kesalahan atau kelalaian penyedia maka penyedia dikenakan denda.",
      "Jika keterlambatan tersebut semata-mata disebabkan oleh Peristiwa Kompensasi maka PPK dikenakan kewajiban pembayaran ganti rugi. Denda atau ganti rugi tidak dikenakan jika Tanggal Penyelesaian disepakati oleh Para Pihak untuk diperpanjang.",
      "Tanggal Penyelesaian yang dimaksud dalam ketentuan ini adalah tanggal penyelesaian semua pekerjaan.",
    ],
  },
  {
    judul: "SERAH TERIMA PEKERJAAN",
    butir: [
      "Setelah pekerjaan selesai 100% (seratus perseratus), penyedia mengajukan permintaan secara tertulis kepada PPK untuk penyerahan pekerjaan.",
      "Dalam rangka penilaian hasil pekerjaan, PPK menugaskan Pejabat Penerima Hasil Pekerjaan.",
      "Pejabat Penerima Hasil Pekerjaan melakukan penilaian terhadap hasil pekerjaan yang telah diselesaikan oleh penyedia. Apabila terdapat kekurangan-kekurangan dan/atau cacat hasil pekerjaan, penyedia wajib memperbaiki/menyelesaikannya, atas perintah PPK.",
      "PPK menerima penyerahan pertama pekerjaan setelah seluruh hasil pekerjaan dilaksanakan sesuai dengan ketentuan SPK dan diterima oleh Pejabat Penerima Hasil Pekerjaan.",
      "Pembayaran dilakukan sebesar 100% (seratus perseratus) dari harga SPK dan penyedia harus menyerahkan Sertifikat Garansi sebesar 5% (lima perseratus) dari harga SPK.",
    ],
  },
  {
    judul: "JAMINAN BEBAS CACAT MUTU/GARANSI",
    butir: [
      "Penyedia dengan jaminan pabrikan dari produsen pabrikan (jika ada) berkewajiban untuk menjamin bahwa selama penggunaan secara wajar oleh PPK, Barang tidak mengandung cacat mutu yang disebabkan oleh tindakan atau kelalaian Penyedia, atau cacat mutu akibat desain, bahan, dan cara kerja.",
      "Jaminan bebas cacat mutu ini berlaku sampai dengan 12 (dua belas) bulan setelah serah terima Barang atau jangka waktu lain yang ditetapkan dalam SSKK.",
      "PPK akan menyampaikan pemberitahuan cacat mutu kepada Penyedia segera setelah ditemukan cacat mutu tersebut selama Masa Layanan Purnajual.",
      "Terhadap pemberitahuan cacat mutu oleh PPK, Penyedia berkewajiban untuk memperbaiki atau mengganti Barang dalam jangka waktu yang ditetapkan dalam pemberitahuan tersebut.",
      "Jika Penyedia tidak memperbaiki atau mengganti Barang akibat cacat mutu dalam jangka waktu yang ditentukan maka PPK akan menghitung biaya perbaikan yang diperlukan, dan PPK secara langsung atau melalui pihak ketiga yang ditunjuk oleh PPK akan melakukan perbaikan tersebut. Penyedia berkewajiban untuk membayar biaya perbaikan atau penggantian tersebut sesuai dengan klaim yang diajukan secara tertulis oleh PPK. Biaya tersebut dapat dipotong oleh PPK dari nilai tagihan Penyedia.",
      "Terlepas dari kewajiban penggantian biaya, PPK dapat memasukkan Penyedia yang lalai memperbaiki cacat mutu ke dalam daftar hitam.",
    ],
  },
  {
    judul: "PERUBAHAN SPK",
    butir: [
      "SPK hanya dapat diubah melalui adendum SPK.",
      {
        t: "Perubahan SPK bisa dilaksanakan apabila disetujui oleh para pihak, meliputi:",
        sub: [
          "perubahan pekerjaan disebabkan oleh sesuatu hal yang dilakukan oleh para pihak dalam SPK sehingga mengubah lingkup pekerjaan dalam SPK;",
          "perubahan jadwal pelaksanaan pekerjaan akibat adanya perubahan pekerjaan;",
          "perubahan harga SPK akibat adanya perubahan pekerjaan dan/atau perubahan pelaksanaan pekerjaan.",
        ],
      },
      "Untuk kepentingan perubahan SPK, PA/KPA dapat membentuk Pejabat Peneliti Pelaksanaan Kontrak atas usul PPK.",
    ],
  },
  {
    judul: "PERISTIWA KOMPENSASI",
    butir: [
      {
        t: "Peristiwa Kompensasi dapat diberikan kepada penyedia dalam hal sebagai berikut:",
        sub: [
          "PPK mengubah jadwal yang dapat mempengaruhi pelaksanaan pekerjaan;",
          "keterlambatan pembayaran kepada penyedia;",
          "PPK tidak memberikan gambar-gambar, spesifikasi dan/atau instruksi sesuai jadwal yang dibutuhkan;",
          "penyedia belum bisa masuk ke lokasi sesuai jadwal;",
          "PPK menginstruksikan kepada pihak penyedia untuk melakukan pengujian tambahan yang setelah dilaksanakan pengujian ternyata tidak ditemukan kerusakan/kegagalan/penyimpangan;",
          "PPK memerintahkan penundaan pelaksanaan pekerjaan;",
          "PPK memerintahkan untuk mengatasi kondisi tertentu yang tidak dapat diduga sebelumnya dan disebabkan oleh PPK;",
          "ketentuan lain dalam SPK.",
        ],
      },
      "Jika Peristiwa Kompensasi mengakibatkan pengeluaran tambahan dan/atau keterlambatan penyelesaian pekerjaan maka PPK berkewajiban untuk membayar ganti rugi dan/atau memberikan perpanjangan waktu penyelesaian pekerjaan.",
      "Ganti rugi hanya dapat dibayarkan jika berdasarkan data penunjang dan perhitungan kompensasi yang diajukan oleh penyedia kepada PPK, dapat dibuktikan kerugian nyata akibat Peristiwa Kompensasi.",
      "Perpanjangan waktu penyelesaian pekerjaan hanya dapat diberikan jika berdasarkan data penunjang dan perhitungan kompensasi yang diajukan oleh penyedia kepada PPK, dapat dibuktikan perlunya tambahan waktu akibat Peristiwa Kompensasi.",
      "Penyedia tidak berhak atas ganti rugi dan/atau perpanjangan waktu penyelesaian pekerjaan jika penyedia gagal atau lalai untuk memberikan peringatan dini dalam mengantisipasi atau mengatasi dampak Peristiwa Kompensasi.",
    ],
  },
  {
    judul: "PERPANJANGAN WAKTU",
    butir: [
      "Jika terjadi Peristiwa Kompensasi sehingga penyelesaian pekerjaan akan melampaui Tanggal Penyelesaian maka penyedia berhak untuk meminta perpanjangan Tanggal Penyelesaian berdasarkan data penunjang. PPK berdasarkan pertimbangan Pengawas Pekerjaan memperpanjang Tanggal Penyelesaian Pekerjaan secara tertulis. Perpanjangan Tanggal Penyelesaian harus dilakukan melalui adendum SPK jika perpanjangan tersebut mengubah Masa SPK.",
      "PPK dapat menyetujui perpanjangan waktu pelaksanaan setelah melakukan penelitian terhadap usulan tertulis yang diajukan oleh penyedia.",
    ],
  },
  {
    judul: "PENGHENTIAN DAN PEMUTUSAN SPK",
    butir: [
      "Penghentian SPK dapat dilakukan karena pekerjaan sudah selesai atau terjadi Keadaan Kahar.",
      {
        t: "Dalam hal SPK dihentikan, maka PPK wajib membayar kepada penyedia sesuai dengan prestasi pekerjaan yang telah dicapai, termasuk:",
        sub: [
          "biaya langsung pengadaan bahan dan perlengkapan untuk pekerjaan ini. Bahan dan perlengkapan ini harus diserahkan oleh Penyedia kepada PPK, dan selanjutnya menjadi hak milik PPK;",
          "biaya langsung pembongkaran dan demobilisasi hasil pekerjaan sementara dan peralatan;",
          "biaya langsung demobilisasi personil.",
        ],
      },
      "Pemutusan SPK dapat dilakukan oleh pihak penyedia atau pihak PPK.",
      {
        t: "Menyimpang dari Pasal 1266 dan 1267 Kitab Undang-Undang Hukum Perdata, pemutusan SPK melalui pemberitahuan tertulis dapat dilakukan apabila:",
        sub: [
          "penyedia lalai/cidera janji dalam melaksanakan kewajibannya dan tidak memperbaiki kelalaiannya dalam jangka waktu yang telah ditetapkan;",
          "penyedia tanpa persetujuan Pengawas Pekerjaan, tidak memulai pelaksanaan pekerjaan;",
          "penyedia menghentikan pekerjaan selama 28 (dua puluh delapan) hari dan penghentian ini tidak tercantum dalam program mutu serta tanpa persetujuan Pengawas Pekerjaan;",
          "penyedia berada dalam keadaan pailit;",
          "penyedia selama Masa SPK gagal memperbaiki Cacat Mutu dalam jangka waktu yang ditetapkan oleh PPK;",
          "denda keterlambatan pelaksanaan pekerjaan akibat kesalahan penyedia sudah melampaui 5% (lima perseratus) dari harga SPK dan PPK menilai bahwa Penyedia tidak akan sanggup menyelesaikan sisa pekerjaan;",
          "Pengawas Pekerjaan memerintahkan penyedia untuk menunda pelaksanaan atau kelanjutan pekerjaan, dan perintah tersebut tidak ditarik selama 28 (dua puluh delapan) hari;",
          "PPK tidak menerbitkan SPP untuk pembayaran tagihan angsuran sesuai dengan yang disepakati sebagaimana tercantum dalam SPK;",
          "penyedia terbukti melakukan KKN, kecurangan dan/atau pemalsuan dalam proses Pengadaan yang diputuskan oleh instansi yang berwenang; dan/atau",
          "pengaduan tentang penyimpangan prosedur, dugaan KKN dan/atau pelanggaran persaingan sehat dalam pelaksanaan pengadaan dinyatakan benar oleh instansi yang berwenang.",
        ],
      },
      {
        t: "Dalam hal pemutusan SPK dilakukan karena kesalahan penyedia:",
        sub: [
          "penyedia membayar denda; dan/atau",
          "penyedia dimasukkan dalam Daftar Hitam.",
        ],
      },
      "Dalam hal pemutusan SPK dilakukan karena PPK terlibat penyimpangan prosedur, melakukan KKN dan/atau pelanggaran persaingan sehat dalam pelaksanaan pengadaan, maka PPK dikenakan sanksi berdasarkan peraturan perundang-undangan.",
    ],
  },
  {
    judul: "PEMBAYARAN",
    butir: [
      {
        t: "pembayaran prestasi hasil pekerjaan yang disepakati dilakukan oleh PPK, dengan ketentuan:",
        sub: [
          "penyedia telah mengajukan tagihan disertai laporan kemajuan hasil pekerjaan;",
          "pembayaran dilakukan dengan pembayaran secara sekaligus;",
          "pembayaran dilakukan senilai pekerjaan yang telah terpasang, tidak termasuk bahan/material dan peralatan yang ada di lokasi pekerjaan;",
          "pembayaran harus dipotong denda (apabila ada), pajak dan uang retensi;",
        ],
      },
      "pembayaran terakhir hanya dilakukan setelah pekerjaan selesai 100% (seratus perseratus) dan Berita Acara penyerahan pekerjaan diterbitkan.",
      "PPK dalam kurun waktu 7 (tujuh) hari kerja setelah pengajuan permintaan pembayaran dari penyedia harus sudah mengajukan surat permintaan pembayaran kepada Pejabat Penandatangan Surat Perintah Membayar (PPSPM).",
      "bila terdapat ketidaksesuaian dalam perhitungan angsuran, tidak akan menjadi alasan untuk menunda pembayaran. PPK dapat meminta penyedia untuk menyampaikan perhitungan prestasi sementara dengan mengesampingkan hal-hal yang sedang menjadi perselisihan.",
    ],
  },
  {
    judul: "DENDA",
    isi: "Penyedia berkewajiban untuk membayar sanksi finansial berupa Denda sebagai akibat wanprestasi atau cidera janji terhadap kewajiban-kewajiban penyedia dalam SPK ini. PPK mengenakan Denda dengan memotong angsuran pembayaran prestasi pekerjaan penyedia. Pembayaran Denda tidak mengurangi tanggung jawab kontraktual penyedia.",
  },
  {
    judul: "PENYELESAIAN PERSELISIHAN",
    isi: "PPK dan penyedia berkewajiban untuk berupaya sungguh-sungguh menyelesaikan secara damai semua perselisihan yang timbul dari atau berhubungan dengan SPK ini atau interpretasinya selama atau setelah pelaksanaan pekerjaan. Jika perselisihan tidak dapat diselesaikan secara musyawarah maka perselisihan akan diselesaikan melalui pengadilan negeri dalam wilayah hukum Republik Indonesia.",
  },
  {
    judul: "LARANGAN PEMBERIAN KOMISI",
    isi: "Penyedia menjamin bahwa tidak satu pun personil satuan kerja PPK telah atau akan menerima komisi atau keuntungan tidak sah lainnya baik langsung maupun tidak langsung dari SPK ini. Penyedia menyetujui bahwa pelanggaran syarat ini merupakan pelanggaran yang mendasar terhadap SPK ini.",
  },
];

const KONSTRUKSI: PasalSsuk[] = [
  {
    judul: "LINGKUP PEKERJAAN",
    isi: "Penyedia yang ditunjuk berkewajiban untuk menyelesaikan pekerjaan dalam jangka waktu yang ditentukan sesuai dengan volume, gambar, spesifikasi teknis dan harga yang tercantum dalam SPK.",
  },
  {
    judul: "HUKUM YANG BERLAKU",
    isi: "Keabsahan, interpretasi, dan pelaksanaan SPK ini didasarkan kepada hukum Republik Indonesia.",
  },
  {
    judul: "LARANGAN KORUPSI, KOLUSI DAN/ATAU NEPOTISME, PENYALAHGUNAAN WEWENANG SERTA PENIPUAN",
    isi: "Berdasarkan etika pengadaan barang/jasa pemerintah, para pihak dilarang untuk:",
    butir: [
      "menawarkan, menerima atau menjanjikan untuk memberi atau menerima hadiah atau imbalan berupa apa saja atau melakukan tindakan lainnya untuk mempengaruhi siapapun yang diketahui atau patut dapat diduga berkaitan dengan pengadaan ini;",
      "mendorong terjadinya persaingan tidak sehat; dan/atau",
      "membuat dan/atau menyampaikan secara tidak benar dokumen dan/atau keterangan lain yang disyaratkan untuk penyusunan dan pelaksanaan SPK ini;",
      "Penyedia menjamin bahwa yang bersangkutan termasuk semua anggota KSO (apabila berbentuk KSO) dan subkontraktornya (jika ada) tidak pernah dan tidak akan melakukan tindakan yang dilarang pada pasal di atas;",
      "Penyedia yang menurut penilaian Pejabat Penandatangan Kontrak terbukti melakukan larangan-larangan di atas dapat dikenakan sanksi-sanksi administratif oleh Pejabat Penandatangan Kontrak sesuai ketentuan peraturan-perundangan;",
      "Pejabat Penandatangan Kontrak yang terlibat dalam korupsi, kolusi, dan/atau nepotisme dan penipuan dikenakan sanksi berdasarkan ketentuan peraturan perundang-undangan;",
    ],
  },
  {
    judul: "HARGA KONTRAK",
    butir: [
      "Harga Kontrak telah memperhitungkan keuntungan, beban pajak, asuransi (apabila dipersyaratkan), biaya overhead, biaya pelaksanaan pekerjaan, dan biaya penerapan SMKK;",
      "Rincian harga Kontrak sesuai dengan rincian yang tercantum dalam daftar kuantitas dan harga.",
    ],
  },
  {
    judul: "UANG MUKA",
    butir: [
      "Uang muka dibayar untuk membiayai mobilisasi peralatan/tenaga kerja konstruksi, pembayaran uang tanda jadi kepada pemasok bahan/material dan/atau untuk persiapan teknis lain;",
      "Untuk usaha kecil, uang muka dapat diberikan paling sedikit 50% (lima puluh perseratus) dari Harga Pekerjaan Konstruksi;",
      "Dalam hal diberikan uang muka, maka Penyedia harus mengajukan permohonan pengambilan uang muka secara tertulis kepada Pejabat Penandatangan Kontrak disertai dengan rencana penggunaan uang muka untuk melaksanakan pekerjaan sesuai SPK dan rencana pengembaliannya;",
      "Besaran uang muka ditentukan dalam SPK dan dibayar setelah Penyedia menyerahkan Jaminan Uang Muka paling sedikit sebesar uang muka yang diterima.",
      "Masa berlakunya Jaminan Uang Muka paling kurang sejak tanggal persetujuan pemberian uang muka sampai dengan Tanggal Penyerahan Pertama Pekerjaan (Provisional Hand Over/PHO);",
      "Pejabat Penandatangan Kontrak harus mengajukan Surat Permintaan Pembayaran (SPP) kepada Pejabat Penandatangan Surat Perintah Membayar (PPSPM) untuk permohonan tersebut pada huruf d, paling lambat 7 (tujuh) hari kerja setelah Jaminan Uang Muka diterima;",
      "Pengembalian uang muka harus diperhitungkan berangsur-angsur secara proporsional pada setiap pembayaran prestasi pekerjaan dan paling lambat harus lunas pada saat pekerjaan mencapai prestasi 100% (seratus perseratus).",
    ],
  },
  {
    judul: "HAK DAN KEWAJIBAN PENYEDIA",
    butir: [
      "Penyedia berhak menerima pembayaran untuk pelaksanaan pekerjaan sesuai dengan harga dan ketentuan yang telah ditetapkan dalam SPK;",
      "Penyedia berhak meminta fasilitas-fasilitas dalam bentuk sarana dan prasarana dari Pejabat Penandatangan Kontrak untuk kelancaran pelaksanaan pekerjaan sesuai ketentuan SPK;",
      "Penyedia berkewajiban melaporkan pelaksanaan pekerjaan secara periodik kepada Pejabat Penandatangan Kontrak;",
      "Penyedia berkewajiban melaksanakan, menyelesaikan dan menyerahkan pekerjaan sesuai dengan jadwal pelaksanaan pekerjaan dan ketentuan yang telah ditetapkan dalam SPK;",
      "Penyedia berkewajiban melaksanakan dan menyelesaikan pekerjaan secara cermat, akurat dan penuh tanggung jawab dengan menyediakan tenaga kerja, bahan-bahan, peralatan, angkutan ke atau dari lapangan, dan segala pekerjaan permanen maupun sementara yang diperlukan untuk pelaksanaan, penyelesaian dan perbaikan pekerjaan yang dirinci dalam SPK;",
      "Penyedia berkewajiban memberikan keterangan-keterangan yang diperlukan untuk pemeriksaan pelaksanaan yang dilakukan Pejabat Penandatangan Kontrak;",
      "Penyedia berkewajiban mengambil langkah-langkah yang memadai dalam rangka memberi perlindungan kepada setiap orang yang berada di tempat kerja maupun masyarakat dan lingkungan sekitar yang berhubungan dengan pemindahan bahan baku, penggunaan peralatan kerja konstruksi dan proses produksi;",
      "Penyedia berkewajiban melaksanakan semua perintah Wakil Sah Pejabat Penandatangan Kontrak/Pengawas Pekerjaan yang sesuai dengan kewenangan Wakil Sah Pejabat Penandatangan Kontrak/Pengawas Pekerjaan dalam SPK ini.",
    ],
  },
  {
    judul: "HAK DAN KEWAJIBAN PEJABAT PENANDATANGAN KONTRAK",
    butir: [
      "Pejabat Penandatangan Kontrak berhak mengawasi dan memeriksa pekerjaan yang dilaksanakan oleh Penyedia;",
      "Pejabat Penandatangan Kontrak berhak menerima laporan-laporan secara periodik mengenai pelaksanaan pekerjaan yang dilaksanakan oleh Penyedia;",
      "Pejabat Penandatangan Kontrak berhak menerima hasil pekerjaan sesuai dengan jadwal penyerahan pekerjaan dan ketentuan yang telah ditetapkan dalam SPK;",
      "Pejabat Penandatangan Kontrak berkewajiban membayar pekerjaan sesuai dengan harga yang tercantum dalam SPK yang telah ditetapkan kepada Penyedia;",
      "Pejabat Penandatangan Kontrak berkewajiban memberikan fasilitas berupa sarana dan prasarana yang dibutuhkan oleh Penyedia untuk kelancaran pelaksanaan pekerjaan sesuai ketentuan SPK; dan",
      "Pejabat Penandatangan Kontrak berkewajiban menilai kinerja Penyedia.",
    ],
  },
  {
    judul: "WAKIL SAH PEJABAT PENANDATANGAN KONTRAK",
    butir: [
      "Setiap tindakan yang disyaratkan atau diperbolehkan untuk dilakukan, dan setiap dokumen yang disyaratkan atau diperbolehkan untuk dibuat berdasarkan Kontrak ini oleh Pejabat Penandatangan Kontrak hanya dapat dilakukan atau dibuat oleh Wakil Sah Pejabat Penandatangan Kontrak yang disebutkan dalam SPK;",
      "Kewenangan Wakil Sah Pejabat Penandatangan Kontrak diatur dalam Surat Keputusan dari Pejabat Penandatangan Kontrak dan harus disampaikan kepada Penyedia.",
    ],
  },
  {
    judul: "PERPAJAKAN",
    isi: "Penyedia berkewajiban untuk membayar semua pajak, bea, retribusi, dan pungutan lain yang sah yang dibebankan oleh hukum yang berlaku atas pelaksanaan SPK. Semua pengeluaran perpajakan ini dianggap telah termasuk dalam harga kontrak.",
  },
  {
    judul: "PENGALIHAN DAN/ATAU SUBKONTRAK",
    butir: [
      "SPK ini berlaku efektif pada tanggal penandatanganan oleh para pihak sampai dengan Tanggal Penyerahan Akhir Pekerjaan dan hak dan kewajiban Para Pihak yang terdapat dalam SPK sudah terpenuhi;",
      "Masa Pelaksanaan dihitung sejak Tanggal Mulai Kerja yang tercantum dalam SPMK sampai dengan Tanggal Penyerahan Pertama Pekerjaan;",
    ],
  },
  {
    judul: "MASA PELAKSANAAN KONTRAK",
    butir: [
      "SPK ini berlaku efektif pada tanggal penandatanganan oleh para pihak sampai dengan Tanggal Penyerahan Akhir Pekerjaan dan hak dan kewajiban Para Pihak yang terdapat dalam SPK sudah terpenuhi;",
      "Masa Pelaksanaan dihitung sejak Tanggal Mulai Kerja yang tercantum dalam SPMK sampai dengan Tanggal Penyerahan Pertama Pekerjaan;",
      "Masa Pemeliharaan dihitung sejak Tanggal Penyerahan Pertama Pekerjaan sampai dengan Tanggal Penyerahan Akhir Pekerjaan;",
      "Paling lambat 7 (tujuh) hari kalender sejak diterbitkannya SPMK dan sebelum pelaksanaan pekerjaan, Pejabat Penandatangan Kontrak bersama dengan Penyedia, unsur perancangan, dan unsur pengawasan, harus sudah menyelenggarakan rapat persiapan pelaksanaan kontrak;",
      "Hasil rapat persiapan pelaksanaan Kontrak dituangkan dalam Berita Acara Rapat Persiapan Pelaksanaan Kontrak;",
      "Pada tahap awal pelaksanaan kontrak, Pejabat Penandatangan Kontrak dan Pengawas Pekerjaan bersama-sama dengan Penyedia melakukan pengukuran dan pemeriksaan detail terhadap kondisi lokasi pekerjaan untuk setiap rencana mata pembayaran, Tenaga Kerja Konstruksi, dan Peralatan Utama (Mutual Check 0%);",
      "Hasil pemeriksaan bersama dituangkan dalam Berita Acara. Apabila dalam pengukuran/pemeriksaan bersama mengakibatkan perubahan isi kontrak, maka harus dituangkan dalam adendum SPK;",
      "Penyedia harus menyelesaikan pekerjaan sesuai jadwal yang ditentukan;",
      "Apabila penyedia tidak dapat menyelesaikan pekerjaan sesuai jadwal karena keadaan diluar pengendaliannya dan penyedia telah melaporkan kejadian tersebut kepada Pejabat Penandatangan Kontrak, maka Pejabat Penandatangan Kontrak dapat melakukan penjadwalan kembali pelaksanaan tugas penyedia dengan adendum SPK.",
    ],
  },
  {
    judul: "PENGENDALIAN WAKTU",
    butir: [
      "Kecuali SPK diputuskan lebih awal, Penyedia berkewajiban untuk memulai pelaksanaan pekerjaan pada Tanggal Mulai Kerja, dan melaksanakan pekerjaan sesuai dengan jadwal yang telah disepakati sewaktu Rapat Persiapan Pelaksanaan Kontrak, serta menyelesaikan pekerjaan paling lambat selama Masa Pelaksanaan yang dinyatakan dalam SPK;",
      "Apabila Penyedia berpendapat tidak dapat menyelesaikan pekerjaan sesuai Masa Pelaksanaan karena di luar pengendaliannya yang dapat dibuktikan demikian, dan Penyedia telah melaporkan kejadian tersebut kepada Pejabat Penandatangan Kontrak, dengan disertai bukti-bukti yang dapat disetujui Pejabat Penandatangan Kontrak, maka Pejabat Penandatangan Kontrak dapat memberlakukan Peristiwa Kompensasi dan melakukan penjadwalan kembali pelaksanaan tugas Penyedia dengan membuat adendum SPK;",
      "Jika pekerjaan tidak selesai sesuai Masa Pelaksanaan bukan akibat Keadaan Kahar atau Peristiwa Kompensasi atau karena kesalahan atau kelalaian Penyedia maka Penyedia dikenakan denda.",
    ],
  },
  {
    judul: "KETERLAMBATAN PELAKSANAAN PEKERJAAN",
    butir: [
      "Apabila Penyedia terlambat melaksanakan pekerjaan sesuai jadwal, maka Pejabat Penandatangan Kontrak harus memberikan peringatan secara tertulis atau dikenakan ketentuan tentang kontrak kritis;",
      "Kontrak dinyatakan kritis apabila realisasi fisik pelaksanaan terlambat lebih besar 10% dari rencana;",
      {
        t: "Penanganan kontrak terlambat dilakukan dengan rapat pembuktian (show cause meeting/SCM) sebagai berikut:",
        sub: [
          "Pada saat Kontrak dinyatakan kritis, Pengawas Pekerjaan memberikan peringatan secara tertulis kepada Penyedia dan selanjutnya menyelenggarakan Rapat Pembuktian (SCM) Tahap I.",
          "Dalam SCM Tahap I, Pejabat Penandatangan Kontrak, Pengawas Pekerjaan dan Penyedia membahas dan menyepakati besaran kemajuan fisik yang harus dicapai oleh Penyedia dalam periode waktu tertentu (uji coba pertama) yang dituangkan dalam Berita Acara SCM Tahap I.",
          "Apabila Penyedia gagal pada uji coba pertama, maka Pejabat Penandatangan Kontrak menerbitkan Surat Peringatan Kontrak Kritis I dan harus diselenggarakan SCM Tahap II yang membahas dan menyepakati besaran kemajuan fisik yang harus dicapai oleh Penyedia dalam waktu tertentu (uji coba kedua) yang dituangkan dalam Berita Acara SCM Tahap II.",
          "Apabila Penyedia gagal pada uji coba kedua, maka Pejabat Penandatangan Kontrak menerbitkan Surat Peringatan Kontrak Kritis II dan harus diselenggarakan SCM Tahap III yang membahas dan menyepakati besaran kemajuan fisik yang harus dicapai oleh Penyedia dalam waktu tertentu (uji coba ketiga) yang dituangkan dalam Berita Acara SCM Tahap III.",
          "Apabila Penyedia gagal pada uji coba ketiga, maka Pejabat Penandatangan Kontrak menerbitkan Surat Peringatan Kontrak Kritis III dan Pejabat Penandatangan Kontrak dapat melakukan pemutusan Kontrak secara sepihak dengan mengesampingkan Pasal 1266 dan 1267 Kitab Undang-Undang Hukum Perdata.",
          "Apabila uji coba berhasil, namun pada pelaksanaan pekerjaan selanjutnya Kontrak dinyatakan kritis lagi maka berlaku ketentuan SCM dari awal.",
        ],
      },
    ],
  },
  {
    judul: "PEMBERIAN KESEMPATAN",
    isi: "Dalam hal Penyedia gagal menyelesaikan pekerjaan sampai masa pelaksanaan kontrak berakhir, Pejabat Penandatangan Kontrak melakukan penilaian atas kemajuan pelaksanaan pekerjaan. Hasil penilaian menjadi dasar bagi PPK untuk:",
    butir: [
      {
        t: "Memberikan kesempatan kepada Penyedia untuk menyelesaikan pekerjaannya dengan ketentuan sebagai berikut:",
        sub: [
          "Pemberian kesempatan kepada Penyedia menyelesaikan pekerjaan sampai dengan 50 (lima puluh) hari kalender.",
          {
            t: "Dalam hal setelah diberikan kesempatan sebagaimana angka 1 diatas, Penyedia masih belum dapat menyelesaikan pekerjaan, PPK dapat:",
            sub: [
              "Memberikan kesempatan kedua untuk penyelesaian sisa pekerjaan dengan jangka waktu sesuai kebutuhan; atau",
              "Melakukan pemutusan Kontrak dalam hal Penyedia dinilai tidak akan sanggup menyelesaikan pekerjaannya.",
            ],
          },
        ],
      },
      "Pemberian kesempatan kepada Penyedia sebagaimana dimaksud pada angka 1 dan angka 2 huruf a), dituangkan dalam adendum kontrak yang didalamnya mengatur pengenaan sanksi denda keterlambatan kepada Penyedia dan perpanjangan masa berlaku Jaminan Pelaksanaan (apabila ada).",
      "Pemberian kesempatan kepada Penyedia untuk menyelesaikan pekerjaan dapat melampaui tahun anggaran.",
      {
        t: "Tidak memberikan kesempatan kepada Penyedia dan dilanjutkan dengan pemutusan kontrak serta pengenaan sanksi administratif dalam hal antara lain:",
        sub: [
          "Penyedia dinilai tidak dapat menyelesaikan pekerjaan;",
          "Pekerjaan yang harus segera dipenuhi dan tidak dapat ditunda; atau",
          "Penyedia menyatakan tidak sanggup menyelesaikan pekerjaan.",
        ],
      },
    ],
  },
  {
    judul: "PERLINDUNGAN TENAGA KERJA",
    butir: [
      "Apabila dipersyaratkan, penyedia wajib menyediakan perlindungan bagi tenaga kerja konstruksinya, minimal berupa BPJS Ketenagakerjaan;",
      "Besarnya perlindungan bagi tenaga kerja sudah diperhitungkan dalam penawaran dan termasuk dalam harga Kontrak.",
    ],
  },
  {
    judul: "PENANGGUNGAN DAN RISIKO",
    butir: [
      {
        t: "Penyedia berkewajiban untuk melindungi, membebaskan, dan menanggung tanpa batas Pejabat Penandatangan Kontrak beserta instansinya terhadap semua bentuk tuntutan, tanggung jawab, kewajiban, kehilangan, kerugian, denda, gugatan atau tuntutan hukum, proses pemeriksaan hukum, dan biaya yang dikenakan terhadap Pejabat Penandatangan Kontrak beserta instansinya (kecuali kerugian yang mendasari tuntutan tersebut disebabkan kesalahan atau kelalaian berat Pejabat Penandatangan Kontrak) sehubungan dengan klaim yang timbul dari hal-hal berikut terhitung sejak Tanggal Mulai Kerja sampai dengan Tanggal Penyerahan Akhir Pekerjaan:",
        sub: [
          "Kehilangan atau kerusakan peralatan dan harta benda Penyedia, dan tenaga kerja konstruksi;",
          "Cidera tubuh, sakit atau kematian tenaga kerja konstruksi;",
          "Kehilangan atau kerusakan harta benda, dan cidera tubuh, sakit atau kematian pihak ketiga;",
        ],
      },
      "Terhitung sejak Tanggal Mulai Kerja sampai dengan Tanggal Penyerahan Akhir Pekerjaan, semua risiko kehilangan atau kerusakan hasil pekerjaan ini, bahan dan perlengkapan merupakan risiko Penyedia, kecuali kerugian atau kerusakan tersebut diakibatkan oleh kesalahan atau kelalaian Pejabat Penandatangan Kontrak;",
      "Pertanggungan asuransi yang dimiliki oleh Penyedia tidak membatasi kewajiban penanggungan dalam pasal ini;",
      "Kehilangan atau kerusakan terhadap hasil pekerjaan atau bahan yang menyatu dengan hasil pekerjaan sejak Tanggal Mulai Kerja sampai dengan Tanggal Penyerahan Akhir Pekerjaan harus diganti atau diperbaiki oleh Penyedia atas tanggungannya sendiri jika kehilangan atau kerusakan tersebut terjadi akibat tindakan atau kelalaian Penyedia.",
    ],
  },
  {
    judul: "PENGAWASAN DAN PEMERIKSAAN MUTU",
    butir: [
      "Pejabat Penandatangan Kontrak berwenang melakukan pengawasan dan pemeriksaan terhadap pelaksanaan pekerjaan yang dilaksanakan oleh penyedia. Apabila diperlukan, Pejabat Penandatangan Kontrak dapat memerintahkan kepada pihak ketiga untuk melakukan pengawasan dan pemeriksaan atas semua pelaksanaan pekerjaan yang dilaksanakan oleh penyedia;",
      "Pejabat Penandatangan Kontrak memberitahukan secara tertulis penyedia atas setiap cacat mutu yang ditemukan. Pejabat Penandatangan Kontrak dapat memerintahkan penyedia untuk menemukan dan mengungkapkan cacat mutu, serta menguji pekerjaan yang dianggap oleh Pejabat Penandatangan Kontrak mengandung cacat mutu. Penyedia bertanggung jawab atas cacat mutu selama Masa Kontrak;",
      "Terhadap pemberitahuan Cacat Mutu tersebut, Penyedia berkewajiban untuk memperbaiki Cacat Mutu dalam jangka waktu yang ditetapkan dalam pemberitahuan;",
      "Jika Penyedia tidak memperbaiki Cacat Mutu dalam jangka waktu yang ditentukan maka Pejabat Penandatangan Kontrak, berdasarkan pertimbangan Pengawas Pekerjaan, berhak untuk secara langsung atau melalui pihak ketiga yang ditunjuk oleh Pejabat Penandatangan Kontrak melakukan perbaikan tersebut. Penyedia segera setelah menerima klaim Pejabat Penandatangan Kontrak secara tertulis berkewajiban untuk mengganti biaya perbaikan tersebut. Pejabat Penandatangan Kontrak dapat memperoleh penggantian biaya dengan memotong pembayaran atas tagihan Penyedia yang jatuh tempo (jika ada) atau uang retensi atau pencairan Jaminan Pemeliharaan atau jika tidak ada maka biaya penggantian akan diperhitungkan sebagai utang Penyedia kepada Pejabat Penandatangan Kontrak yang telah jatuh tempo;",
      "Pejabat Penandatangan Kontrak mengenakan denda keterlambatan untuk setiap keterlambatan perbaikan Cacat Mutu dan mengenakan Sanksi Daftar Hitam kepada Penyedia jika tidak melaksanakan perbaikan cacat mutu;",
      "Jangka waktu perbaikan akibat Cacat Mutu paling lambat adalah 14 hari setelah diterimanya pemberitahuan cacat mutu oleh Penyedia.",
    ],
  },
  {
    judul: "LAPORAN HASIL PEKERJAAN",
    butir: [
      "Pemeriksaan pekerjaan dilakukan selama pelaksanaan kontrak untuk menetapkan volume pekerjaan atau kegiatan yang telah dilaksanakan guna pembayaran hasil pekerjaan. Hasil pemeriksaan pekerjaan dituangkan dalam laporan kemajuan hasil pekerjaan;",
      "Untuk kepentingan pengendalian dan pengawasan pelaksanaan pekerjaan, seluruh aktivitas kegiatan pekerjaan dilokasi pekerjaan dicatat dalam buku harian sebagai bahan laporan kemajuan hasil pekerjaan yang berisi rencana dan realisasi pekerjaan dan catatan-catatan lain yang berkenaan dengan pelaksanaan pekerjaan;",
      "Laporan kemajuan hasil pekerjaan dapat dibuat harian, mingguan atau bulanan sesuai dengan kebutuhan;",
      "Untuk merekam kegiatan pelaksanaan pekerjaan konstruksi, Pejabat Penandatangan Kontrak dan Penyedia membuat foto-foto dokumentasi dan video pelaksanaan pekerjaan di lokasi pekerjaan sesuai kebutuhan;",
      "Laporan kemajuan hasil pekerjaan dibuat oleh Penyedia, diperiksa oleh Pengawas Pekerjaan, dan disetujui oleh Pejabat Penandatangan Kontrak/pihak Pejabat Penandatangan Kontrak.",
    ],
  },
  {
    judul: "SERAH TERIMA PEKERJAAN",
    butir: [
      "Setelah pekerjaan selesai, sesuai dengan ketentuan yang tertuang dalam SPK, Penyedia mengajukan permintaan secara tertulis kepada Pejabat Penandatangan Kontrak untuk serah terima pertama pekerjaan;",
      "Pejabat Penandatangan Kontrak memerintahkan Pengawas Pekerjaan untuk melakukan pemeriksaan terhadap hasil pekerjaan;",
      "Pemeriksaan dilakukan terhadap kesesuaian hasil pekerjaan terhadap kriteria/spesifikasi yang tercantum dalam SPK;",
      "Hasil pemeriksaan dari Pengawas Pekerjaan disampaikan kepada Pejabat Penandatangan Kontrak, apabila dalam pemeriksaan hasil pekerjaan tidak sesuai dengan ketentuan yang tercantum dalam Kontrak dan/atau cacat hasil pekerjaan, Pejabat Penandatangan Kontrak memerintahkan Penyedia untuk memperbaiki dan/atau melengkapi kekurangan pekerjaan;",
      "Apabila dalam pemeriksaan hasil pekerjaan telah sesuai dengan ketentuan yang tercantum dalam SPK maka Pejabat Penandatangan Kontrak dan Penyedia menandatangani Berita Acara Serah Terima Pertama Pekerjaan;",
      "Pembayaran dilakukan sebesar 95% (sembilan puluh lima persen) dari Harga Kontrak, sedangkan yang 5% (lima persen) merupakan retensi selama masa pemeliharaan, atau pembayaran dilakukan sebesar 100% (seratus persen) dari Harga Kontrak dan Penyedia harus menyerahkan Jaminan Pemeliharaan sebesar 5% (lima persen) dari Harga Kontrak.",
    ],
  },
  {
    judul: "MASA PEMELIHARAAN DAN SERAH TERIMA AKHIR PEKERJAAN",
    butir: [
      "Penyedia wajib memelihara hasil pekerjaan selama Masa Pemeliharaan sehingga kondisi tetap seperti pada saat penyerahan pertama pekerjaan;",
      "Lamanya Masa Pemeliharaan ditetapkan dalam SPK;",
      "Setelah Masa Pemeliharaan berakhir, Penyedia mengajukan permintaan secara tertulis kepada Pejabat Penandatangan Kontrak untuk penyerahan akhir pekerjaan;",
      "Apabila dalam pemeriksaan hasil pekerjaan, Penyedia telah melaksanakan semua kewajibannya selama Masa Pemeliharaan dengan baik dan telah sesuai dengan ketentuan yang tercantum dalam SPK maka Pejabat Penandatangan Kontrak dan Penyedia menandatangani Berita Acara Serah Terima Akhir Pekerjaan;",
      "Pejabat Penandatangan Kontrak wajib melakukan pembayaran sisa Harga Kontrak yang belum dibayar atau mengembalikan Jaminan Pemeliharaan;",
      "Apabila Penyedia tidak melaksanakan kewajiban pemeliharaan sebagaimana mestinya, maka SPK dapat diputuskan sepihak oleh Pejabat Penandatangan Kontrak dan Penyedia dikenakan sanksi sesuai ketentuan peraturan perundangan;",
      "Setelah penandatanganan Berita Acara Serah Terima Akhir Pekerjaan, Pejabat Penandatangan Kontrak menyerahkan hasil pekerjaan kepada PA/KPA.",
    ],
  },
  {
    judul: "PERUBAHAN SPK",
    butir: [
      "SPK hanya dapat diubah melalui adendum SPK;",
      {
        t: "Perubahan SPK dapat dilaksanakan apabila disetujui oleh para pihak, yang diakibatkan beberapa hal berikut meliputi:",
        sub: [
          "perubahan pekerjaan;",
          "perubahan Harga Kontrak;",
          "perubahan jadwal pelaksanaan pekerjaan dan/atau Masa Pelaksanaan;",
          "perubahan SPK yang disebabkan masalah administrasi.",
        ],
      },
      "Untuk kepentingan perubahan SPK, Pejabat Penandatangan Kontrak dapat meminta pertimbangan dari Pengawas Pekerjaan.",
    ],
  },
  {
    judul: "PERUBAHAN PEKERJAAN",
    butir: [
      {
        t: "Dalam hal terdapat perbedaan antara kondisi lapangan pada saat pelaksanaan dengan gambar dan/atau spesifikasi teknis yang ditentukan dalam dokumen SPK, Pejabat Penandatangan Kontrak bersama Penyedia dapat melakukan perubahan pekerjaan, yang meliputi:",
        sub: [
          "menambah atau mengurangi volume yang tercantum dalam Kontrak;",
          "menambah dan/atau mengurangi jenis kegiatan/pekerjaan;",
          "mengubah spesifikasi teknis dan/atau gambar pekerjaan; dan/atau",
          "mengubah jadwal pelaksanaan pekerjaan.",
        ],
      },
      {
        t: "Dalam hal tidak terjadi perubahan kondisi lapangan seperti yang dimaksud pada huruf a diatas namun ada perintah perubahan dari Pejabat Penandatangan Kontrak, Pejabat Penandatangan Kontrak bersama Penyedia dapat menyepakati perubahan pekerjaan yang meliputi:",
        sub: [
          "menambah dan/atau mengurangi jenis kegiatan/pekerjaan;",
          "mengubah spesifikasi teknis dan/atau gambar pekerjaan; dan/atau",
          "mengubah jadwal pelaksanaan pekerjaan.",
        ],
      },
      "Perintah perubahan pekerjaan dibuat oleh Pejabat Penandatangan Kontrak secara tertulis kepada Penyedia kemudian dilanjutkan dengan negosiasi teknis dan harga dengan tetap mengacu pada ketentuan yang tercantum dalam SPK awal;",
      "Hasil negosiasi tersebut dituangkan dalam Berita Acara sebagai dasar penyusunan adendum SPK;",
      "Dalam hal perubahan pekerjaan mengakibatkan penambahan Harga Kontrak, perubahan SPK dilaksanakan dengan ketentuan penambahan Harga Kontrak akhir tidak melebihi 10% (sepuluh persen) dari harga yang tercantum dalam SPK awal dan tersedianya anggaran.",
    ],
  },
  {
    judul: "PERUBAHAN HARGA",
    butir: [
      "Perubahan Harga Kontrak dapat diakibatkan oleh perubahan pekerjaan dan/atau Peristiwa Kompensasi;",
      "Apabila kuantitas mata pembayaran utama yang akan dilaksanakan berubah akibat perubahan pekerjaan lebih dari 10% (sepuluh persen) dari kuantitas awal, maka pembayaran volume selanjutnya dengan menggunakan harga satuan yang disesuaikan dengan negosiasi;",
      "Apabila diperlukan mata pembayaran baru, maka Penyedia jasa harus menyerahkan rincian harga satuannya kepada Pejabat Penandatangan Kontrak. Penentuan harga satuan mata pembayaran baru dilakukan dengan negosiasi;",
      "Ketentuan ganti rugi akibat Peristiwa Kompensasi mengacu pada pasal Peristiwa Kompensasi.",
    ],
  },
  {
    judul: "PERUBAHAN JADWAL PELAKSANAAN PEKERJAAN DAN/ATAU MASA PELAKSANAAN",
    butir: [
      {
        t: "Perubahan jadwal pelaksanaan pekerjaan dapat diakibatkan oleh:",
        sub: [
          "perubahan pekerjaan;",
          "perpanjangan Masa Pelaksanaan; dan/atau",
          "Peristiwa Kompensasi.",
        ],
      },
      {
        t: "Perpanjangan Masa Pelaksanaan dapat diberikan oleh Pejabat Penandatangan Kontrak atas pertimbangan yang layak dan wajar untuk hal-hal sebagai berikut:",
        sub: [
          "perubahan pekerjaan;",
          "Peristiwa Kompensasi; dan/atau",
          "Keadaan Kahar.",
        ],
      },
      "Masa Pelaksanaan dapat diperpanjang paling kurang sama dengan waktu terhentinya SPK akibat Keadaan Kahar atau waktu yang diperlukan untuk menyelesaikan pekerjaan akibat dari ketentuan pada huruf b diatas;",
      "Pejabat Penandatangan Kontrak dapat menyetujui perpanjangan Masa Pelaksanaan atas Kontrak setelah melakukan penelitian terhadap usulan tertulis yang diajukan oleh Penyedia dalam jangka waktu sesuai pertimbangan yang wajar setelah Penyedia meminta perpanjangan. Jika Penyedia lalai untuk memberikan peringatan dini atas keterlambatan atau tidak dapat bekerja sama untuk mencegah keterlambatan sesegera mungkin, maka keterlambatan seperti ini tidak dapat dijadikan alasan untuk memperpanjang Masa Pelaksanaan;",
      "Pejabat Penandatangan Kontrak berdasarkan pertimbangan Pengawas Pekerjaan harus telah menetapkan ada tidaknya perpanjangan dan untuk berapa lama;",
      "Persetujuan perubahan jadwal pelaksanaan dan/atau perpanjangan Masa Pelaksanaan dituangkan dalam adendum SPK;",
      "Jika terjadi Peristiwa Kompensasi sehingga penyelesaian pekerjaan akan melampaui Masa Pelaksanaan maka Penyedia berhak untuk meminta perpanjangan Masa Pelaksanaan berdasarkan data penunjang. Pejabat Penandatangan Kontrak berdasarkan pertimbangan Pengawas Pekerjaan memperpanjang Masa Pelaksanaan secara tertulis. Perpanjangan Masa Pelaksanaan harus dilakukan melalui adendum SPK.",
    ],
  },
  {
    judul: "KEADAAN KAHAR",
    butir: [
      {
        t: "Dalam hal terjadi keadaan kahar, Pejabat Penandatangan Kontrak atau Penyedia memberitahukan tentang terjadinya Keadaan Kahar kepada salah satu pihak secara tertulis dengan ketentuan:",
        sub: [
          "dalam waktu paling lambat 14 (empat belas) hari kalender sejak menyadari atau seharusnya menyadari atas kejadian atau terjadinya Keadaan Kahar;",
          "menyertakan bukti Keadaan Kahar; dan",
          "menyerahkan hasil identifikasi kewajiban dan kinerja pelaksanaan yang terhambat dan/atau akan terhambat akibat Keadaan Kahar tersebut.",
        ],
      },
      "Dalam Keadaan Kahar, kegagalan salah satu Pihak untuk memenuhi kewajibannya yang ditentukan dalam kontrak bukan merupakan cidera janji atau wanprestasi apabila telah dilakukan sesuai pada huruf a. Kewajiban yang dimaksud adalah hanya kewajiban dan kinerja pelaksanaan terhadap pekerjaan/bagian pekerjaan yang terdampak dan/atau akan terdampak akibat dari Keadaan Kahar.",
    ],
  },
  {
    judul: "PERISTIWA KOMPENSASI",
    butir: [
      {
        t: "Peristiwa Kompensasi dapat diberikan kepada Penyedia yaitu:",
        sub: [
          "Pejabat Penandatangan Kontrak mengubah jadwal pekerjaan yang dapat mempengaruhi pelaksanaan pekerjaan;",
          "Keterlambatan pembayaran kepada Penyedia;",
          "Pejabat Penandatangan Kontrak tidak memberikan gambar-gambar, spesifikasi dan/atau instruksi sesuai jadwal yang dibutuhkan;",
          "Penyedia belum bisa masuk ke lokasi sesuai jadwal dalam SPK;",
          "Pejabat Penandatangan Kontrak memerintahkan penundaan pelaksanaan pekerjaan; atau",
          "Pejabat Penandatangan Kontrak memerintahkan untuk mengatasi kondisi tertentu yang tidak dapat diduga sebelumnya yang disebabkan/tidak disebabkan oleh Pejabat Penandatangan Kontrak.",
        ],
      },
      "Jika Peristiwa Kompensasi mengakibatkan pengeluaran tambahan dan/atau keterlambatan penyelesaian pekerjaan maka Pejabat Penandatangan Kontrak berkewajiban untuk membayar ganti rugi dan/atau memberikan perpanjangan Masa Pelaksanaan;",
      "Ganti rugi akibat Peristiwa Kompensasi hanya dapat dibayarkan jika berdasarkan data penunjang dan perhitungan kompensasi yang diajukan oleh Penyedia kepada Pejabat Penandatangan Kontrak, dapat dibuktikan kerugian nyata;",
      "Perpanjangan Masa Pelaksanaan hanya dapat diberikan jika berdasarkan data penunjang dan perhitungan kompensasi yang diajukan oleh Penyedia kepada Pejabat Penandatangan Kontrak, dapat dibuktikan perlunya tambahan waktu akibat Peristiwa Kompensasi;",
      "Penyedia tidak berhak atas ganti rugi dan/atau perpanjangan Masa Pelaksanaan jika Penyedia gagal atau lalai untuk memberikan peringatan dini dalam mengantisipasi atau mengatasi dampak Peristiwa Kompensasi.",
    ],
  },
  {
    judul: "PENGHENTIAN DAN PEMUTUSAN SPK",
    butir: [
      "Penghentian SPK dapat dilakukan karena terjadi Keadaan Kahar;",
      "Pemutusan SPK dilakukan dengan terlebih dahulu memberikan 3 (tiga) kali surat peringatan dari salah satu pihak ke pihak yang lain yang melakukan tindakan wanprestasi;",
      "Pemutusan SPK dapat dilakukan oleh Pejabat Penandatangan Kontrak atau Penyedia;",
      "Pemutusan SPK dilakukan sekurang-kurangnya 14 (empat belas) hari kalender setelah Pejabat Penandatangan Kontrak/Penyedia menyampaikan pemberitahuan rencana Pemutusan SPK secara tertulis kepada Penyedia/Pejabat Penandatangan Kontrak;",
      "Dalam hal dilakukan pemutusan SPK oleh salah satu pihak maka Pejabat Penandatangan Kontrak membayar kepada Penyedia sesuai dengan pencapaian prestasi pekerjaan yang telah diterima oleh Pejabat Penandatangan Kontrak dikurangi denda yang harus dibayar Penyedia (apabila ada), serta Penyedia menyerahkan semua hasil pelaksanaan kepada Pejabat Penandatangan Kontrak dan selanjutnya menjadi hak milik Pejabat Penandatangan Kontrak;",
      {
        t: "Mengesampingkan Pasal 1266 dan 1267 Kitab Undang-Undang Hukum Perdata, Pejabat Penandatangan Kontrak atau Penyedia melalui pemberitahuan tertulis dapat melakukan pemutusan SPK apabila:",
        sub: [
          "Pejabat Penandatangan Kontrak atau Penyedia terbukti melakukan korupsi, kolusi, dan/atau nepotisme, kecurangan dan/atau pemalsuan dalam proses pengadaan yang diputuskan oleh Instansi yang berwenang;",
          "pengaduan tentang penyimpangan prosedur, dugaan korupsi, kolusi, dan/atau nepotisme dan/atau pelanggaran persaingan sehat dalam pelaksanaan Pengadaan Barang/Jasa dinyatakan benar oleh Instansi yang berwenang;",
          "Penyedia berada dalam keadaan pailit yang diputuskan oleh pengadilan;",
          "Penyedia terbukti dikenakan Sanksi Daftar Hitam sebelum penandatanganan SPK;",
          "Penyedia gagal memperbaiki kinerja;",
          "Penyedia lalai/cidera janji dalam melaksanakan kewajibannya dan tidak memperbaiki kelalaiannya dalam jangka waktu yang telah ditetapkan;",
          "Berdasarkan penelitian Pejabat Penandatangan Kontrak, Penyedia tidak akan mampu menyelesaikan keseluruhan pekerjaan walaupun diberikan kesempatan sejak masa berakhirnya pelaksanaan pekerjaan untuk menyelesaikan pekerjaan;",
          "Setelah diberikan kesempatan menyelesaikan pekerjaan sejak masa berakhirnya pelaksanaan pekerjaan, Penyedia tidak dapat menyelesaikan pekerjaan;",
          "Penyedia menghentikan pekerjaan selama 28 (dua puluh delapan) hari kalender dan penghentian ini tidak tercantum dalam jadwal pelaksanaan pekerjaan serta tanpa persetujuan pengawas pekerjaan;",
          "Penyedia mengalihkan seluruh kontrak bukan dikarenakan pergantian nama Penyedia;",
          "Setelah mendapatkan persetujuan Pejabat Penandatangan Kontrak, Pengawas Pekerjaan memerintahkan Penyedia untuk menunda pelaksanaan pekerjaan atau kelanjutan pekerjaan, dan perintah tersebut tidak ditarik selama 28 (dua puluh delapan) hari kalender; atau",
          "Pejabat Penandatangan Kontrak tidak menerbitkan Surat Permintaan Pembayaran (SPP) untuk pembayaran tagihan angsuran sesuai dengan yang disepakati",
        ],
      },
      {
        t: "Dalam hal pemutusan SPK dilakukan pada Masa Pelaksanaan karena kesalahan Penyedia maka:",
        sub: [
          "Sisa uang muka harus dilunasi oleh Penyedia atau Jaminan Uang Muka dicairkan terlebih dahulu (apabila diberikan);",
          "Penyedia membayar denda (apabila ada); dan",
          "Penyedia dikenakan Sanksi Daftar Hitam.",
        ],
      },
      {
        t: "Dalam hal pemutusan SPK dilakukan pada Masa Pemeliharaan karena kesalahan Penyedia, maka:",
        sub: [
          "Pejabat Penandatangan Kontrak berhak untuk tidak membayar retensi atau Jaminan Pemeliharaan dicairkan terlebih dahulu untuk membiayai perbaikan/pemeliharaan; dan",
          "Penyedia dikenakan sanksi Daftar Hitam.",
        ],
      },
      "Dalam hal pemutusan SPK dilakukan karena Pejabat Penandatangan Kontrak terlibat penyimpangan prosedur, melakukan korupsi, kolusi, dan/atau nepotisme dan/atau pelanggaran persaingan sehat dalam pelaksanaan pengadaan, maka Pejabat Penandatangan Kontrak dikenakan sanksi berdasarkan peraturan perundang-undangan;",
      "Pencairan jaminan sebagaimana dimaksud di atas, dicairkan dan disetorkan ke kas Negara/Daerah;",
      "Dalam hal terdapat nilai sisa penggunaan uang retensi atau uang pencairan Jaminan Pemeliharaan untuk membiayai pembiayaan/pemeliharaan maka Pejabat Penandatangan Kontrak wajib menyetorkan ke kas Negara/Daerah.",
    ],
  },
  {
    judul: "PEMBAYARAN",
    butir: [
      {
        t: "Pembayaran prestasi hasil pekerjaan yang disepakati dilakukan oleh Pejabat Penandatangan Kontrak, dengan ketentuan:",
        sub: [
          "Penyedia telah mengajukan tagihan disertai laporan kemajuan hasil pekerjaan;",
          "Pembayaran dilakukan tidak boleh melebihi kemajuan hasil pekerjaan yang telah dicapai dan diterima oleh Pejabat Penandatangan Kontrak;",
          "Pembayaran dilakukan terhadap pekerjaan yang sudah terpasang;",
          "Pembayaran dilakukan dengan sistem bulanan atau sekaligus sesuai ketentuan dalam SPK;",
          {
            t: "Pembayaran harus memperhitungkan:",
            sub: [
              "Angsuran uang muka;",
              "Denda dan/atau ganti rugi (apabila ada);",
              "Pajak; dan/atau",
              "Uang retensi.",
            ],
          },
        ],
      },
      "Pembayaran terakhir hanya dilakukan setelah pekerjaan selesai dan Berita Acara Serah Terima Pertama Pekerjaan ditandatangani oleh Pejabat Penandatangan Kontrak dan Penyedia;",
      "Sebelum pembayaran terakhir dilakukan, Penyedia berkewajiban untuk menyerahkan kepada Pengawas Pekerjaan rincian perhitungan nilai tagihan terakhir yang jatuh tempo. Pejabat Penandatangan Kontrak berdasarkan hasil penelitian tagihan oleh Pengawas Pekerjaan berkewajiban untuk menerbitkan SPP untuk pembayaran tagihan angsuran terakhir paling lambat 7 (tujuh) hari kerja terhitung sejak tagihan dan dokumen penunjang dinyatakan lengkap dan diterima oleh Pengawas Pekerjaan;",
      "Pejabat Penandatangan Kontrak dalam kurun waktu 7 (tujuh) hari kerja setelah pengajuan permintaan pembayaran dari Penyedia diterima harus sudah mengajukan Surat Permintaan Pembayaran kepada Pejabat Penandatangan Surat Perintah Membayar (PPSPM);",
      "Apabila terdapat ketidaksesuaian dalam perhitungan angsuran, tidak akan menjadi alasan untuk menunda pembayaran. Pejabat Penandatangan Kontrak dapat meminta Penyedia untuk menyampaikan perhitungan prestasi sementara dengan mengesampingkan hal-hal yang sedang menjadi perselisihan;",
      "Pejabat Penandatangan Kontrak dapat menangguhkan pembayaran setiap angsuran prestasi pekerjaan Penyedia jika Penyedia gagal atau lalai memenuhi kewajiban kontraktualnya, termasuk penyerahan setiap Hasil Pekerjaan sesuai dengan waktu yang telah ditetapkan melalui pemberitahuan tertulis.",
    ],
  },
  {
    judul: "DENDA DAN GANTI RUGI",
    butir: [
      "Denda merupakan sanksi finansial yang dikenakan kepada Penyedia, antara lain: denda keterlambatan dalam penyelesaian pelaksanaan pekerjaan, denda keterlambatan dalam perbaikan Cacat Mutu;",
      "Ganti rugi merupakan sanksi finansial yang dikenakan kepada Pejabat Penandatangan Kontrak maupun Penyedia karena terjadinya cidera janji/wanprestasi. Besarnya sanksi ganti rugi adalah sebesar nilai kerugian yang ditimbulkan;",
      "Besarnya denda keterlambatan yang dikenakan kepada Penyedia atas keterlambatan penyelesaian pekerjaan adalah 1‰ (satu per seribu) dari Harga Kontrak (sebelum PPN);",
      "Besaran denda keterlambatan perbaikan akibat Cacat Mutu untuk setiap hari keterlambatan adalah 1/1000 (satu per seribu) dari biaya perbaikan cacat mutu;",
      "Besarnya ganti rugi sebagai akibat Peristiwa Kompensasi yang dibayar oleh Pejabat Penandatangan Kontrak atas keterlambatan pembayaran adalah sebesar bunga dari nilai tagihan yang terlambat dibayar, berdasarkan tingkat suku bunga yang berlaku pada saat itu menurut ketetapan Bank Indonesia, sepanjang telah diputuskan oleh lembaga yang berwenang;",
      "Ganti rugi kepada Penyedia dapat mengubah Harga Kontrak setelah dituangkan dalam adendum SPK;",
      "Pembayaran ganti rugi dilakukan oleh Pejabat Penandatangan Kontrak, apabila Penyedia telah mengajukan tagihan disertai perhitungan dan data-data.",
    ],
  },
  {
    judul: "PENYELESAIAN PERSELISIHAN",
    isi: "Pejabat Penandatangan Kontrak dan penyedia berkewajiban untuk berupaya sungguh-sungguh menyelesaikan secara damai semua perselisihan yang timbul dari atau berhubungan dengan SPK ini atau interpretasinya selama atau setelah pelaksanaan pekerjaan. Jika perselisihan tidak dapat diselesaikan secara musyawarah maka perselisihan akan diselesaikan melalui Mediasi, Konsiliasi, atau arbitrase.",
  },
];

export const SSUK: Record<JnsPkr, PasalSsuk[]> = { BRG: BARANG, KONST: KONSTRUKSI };
