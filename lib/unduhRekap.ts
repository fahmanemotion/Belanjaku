/**
 * Rekap Excel menu Belanja, Pencairan, dan Pengesahan (tombol Download).
 * Satu berkas berisi satu lembar per sumber dana (RM | BLU); isinya satu tahun anggaran, disaring menurut tanggal, jenis dokumen, dan status.
 * Hanya menyaring dan menyusun tabelnya; jendela pilihannya ada di components/UnduhRekap.tsx.
 */
import { JENIS_DOKUMEN, NAMA_BULAN, NAMA_DANA, NOMOR_OTOMATIS, diTahun, labelRekap, menungguDi, sudahDicairkan, type Dana } from "./data";
import { tanggal } from "./format";
import { NAMA_POSISI, dikembalikan, namaTahap, nilaiPaket, posisiPaket, type Posisi } from "./pengadaan";
import type { JenisRekap, Kegiatan, Paket, Rekap } from "./types";
import type { LembarTulis } from "./xlsx";

type Sel = LembarTulis["baris"][number][number];

export type MenuRekap = "belanja" | JenisRekap;
/** Tanggal yang disaring: tanggal prosesnya (nota dinas · pencairan · pengesahan), atau tanggal dokumen belanjanya */
export type AcuanTanggal = "proses" | "dokumen";

export interface SaringanRekap {
  dana: Dana[];
  /** jenis dokumen yang ikut (Kegiatan.jenisDokumen; paket memakai Paket.alur) */
  jenis: string[];
  /** "Semua" atau salah satu nilai opsiStatus */
  status: string;
  acuan: AcuanTanggal;
  /** tanggal ISO; kosong = tidak dibatasi */
  dari: string;
  sampai: string;
}

export interface SumberRekap {
  tahun: number;
  paket: Paket[];
  kegiatan: Kegiatan[];
  rekap: Rekap[];
  namaUnit: (kode: string) => string;
  namaAkun: (kode: string) => string;
  /** pajak yang sudah divalidasi, dipotong dari pembayarannya */
  potongan: (k: Kegiatan) => number;
  /** penyedia paket yang belum terbit dokumen belanjanya */
  namaPenyedia: (id: string) => string | undefined;
}

export const JUDUL_MENU: Record<MenuRekap, string> = { belanja: "Belanja", pencairan: "Pencairan", pengesahan: "Pengesahan" };
export const NAMA_ACUAN: Record<MenuRekap, Record<AcuanTanggal, string>> = {
  belanja: { proses: "Tanggal nota dinas / dokumen", dokumen: "Tanggal nota dinas / dokumen" },
  pencairan: { proses: "Tanggal pencairan", dokumen: "Tanggal dokumen" },
  pengesahan: { proses: "Tanggal pengesahan", dokumen: "Tanggal dokumen" },
};

export const opsiJenis = (): { value: string; label: string }[] => JENIS_DOKUMEN.map((j) => ({ value: j.value, label: j.value === "Kontrak" ? "SPK / Kontrak" : j.value }));

/** "Tunggu" = belum diproses di menu itu (belum punya tanggal prosesnya) */
export const opsiStatus = (menu: MenuRekap): { value: string; label: string }[] =>
  menu === "belanja"
    ? (Object.keys(NAMA_POSISI) as Posisi[]).map((p) => ({ value: p, label: NAMA_POSISI[p] }))
    : menu === "pencairan"
      ? [
          { value: "Sudah", label: "Sudah cair" },
          { value: "Tunggu", label: "Outstanding" },
        ]
      : [
          { value: "Sudah", label: "Sudah disahkan" },
          { value: "Tunggu", label: "Outstanding" },
        ];

/* ---------- Pilihan cepat periode ---------- */
const dua = (n: number) => String(n).padStart(2, "0");
const akhirBulan = (tahun: number, bulan: number) => `${tahun}-${dua(bulan)}-${dua(new Date(Date.UTC(tahun, bulan, 0)).getUTCDate())}`;
/** Semua tanggal, 12 bulan, dan 4 triwulan tahun anggaran itu */
export function opsiPeriode(tahun: number): { value: string; label: string; grup?: string; dari: string; sampai: string }[] {
  return [
    { value: "semua", label: "Semua tanggal", dari: "", sampai: "" },
    ...NAMA_BULAN.map((b, i) => ({ value: `b${i + 1}`, label: `${b} ${tahun}`, grup: "Bulan", dari: `${tahun}-${dua(i + 1)}-01`, sampai: akhirBulan(tahun, i + 1) })),
    ...["I", "II", "III", "IV"].map((r, i) => ({ value: `t${i + 1}`, label: `Triwulan ${r} ${tahun}`, grup: "Triwulan", dari: `${tahun}-${dua(i * 3 + 1)}-01`, sampai: akhirBulan(tahun, i * 3 + 3) })),
  ];
}
/** "01 Des 2026 s.d. 31 Des 2026" · "sejak …" · "sampai …" · "semua tanggal" */
export function teksPeriode(dari: string, sampai: string): string {
  if (dari && sampai) return dari === sampai ? tanggal(dari) : `${tanggal(dari)} s.d. ${tanggal(sampai)}`;
  return dari ? `sejak ${tanggal(dari)}` : sampai ? `sampai ${tanggal(sampai)}` : "semua tanggal";
}

/* ---------- Baris & kolom ---------- */
interface BarisRekap {
  dana: string;
  jenis: string;
  status: string;
  tgl: Record<AcuanTanggal, string>;
  id: string;
  nilai: number;
  /** isi kolom sesudah No */
  sel: Sel[];
}
interface Kolom {
  nama: string;
  lebar: number;
  jenis?: "tanggal" | "uang" | "tengah";
}

const KOLOM_KEGIATAN: Kolom[] = [
  { nama: "Tgl Dokumen", lebar: 14, jenis: "tanggal" },
  { nama: "No. Dokumen", lebar: 28 },
  { nama: "Jenis Dokumen", lebar: 15, jenis: "tengah" },
  { nama: "Uraian Kegiatan", lebar: 38 },
  { nama: "Unit Kerja", lebar: 20 },
  { nama: "MAK", lebar: 29 },
  { nama: "Uraian Akun", lebar: 22 },
  { nama: "Penyedia / Penerima", lebar: 26 },
];
const NILAI: Kolom = { nama: "Nilai (Rp)", lebar: 17, jenis: "uang" };
const KOLOM: Record<MenuRekap, Kolom[]> = {
  belanja: [
    { nama: "No. Paket / Dokumen", lebar: 15 },
    { nama: "Jenis Dokumen", lebar: 15, jenis: "tengah" },
    { nama: "Tgl Nota Dinas", lebar: 14, jenis: "tanggal" },
    { nama: "No. Nota Dinas", lebar: 28 },
    { nama: "Pekerjaan / Kegiatan", lebar: 38 },
    { nama: "Unit Kerja", lebar: 20 },
    { nama: "MAK", lebar: 29 },
    { nama: "Penyedia / Penerima", lebar: 26 },
    { nama: "Tgl SPK / Surat Pesanan", lebar: 14, jenis: "tanggal" },
    { nama: "No. SPK / Surat Pesanan", lebar: 28 },
    { nama: "Tgl Kwitansi / Dokumen", lebar: 14, jenis: "tanggal" },
    { nama: "No. Kwitansi / Dokumen", lebar: 28 },
    NILAI,
    { nama: "Status", lebar: 24 },
  ],
  pencairan: [
    ...KOLOM_KEGIATAN,
    { nama: "Tgl Pencairan", lebar: 14, jenis: "tanggal" },
    { nama: "Rekap Pencairan", lebar: 16 },
    { nama: "No. Dokumen Pencairan", lebar: 28 },
    { nama: "Cara Bayar", lebar: 9, jenis: "tengah" },
    { nama: "Nilai Bruto (Rp)", lebar: 17, jenis: "uang" },
    { nama: "Pajak (Rp)", lebar: 15, jenis: "uang" },
    { nama: "Netto Dibayarkan (Rp)", lebar: 17, jenis: "uang" },
    { nama: "Status", lebar: 16 },
  ],
  pengesahan: [
    ...KOLOM_KEGIATAN,
    { nama: "Tgl Pencairan", lebar: 14, jenis: "tanggal" },
    { nama: "Rekap Pencairan", lebar: 16 },
    { nama: "Tgl Pengesahan", lebar: 14, jenis: "tanggal" },
    { nama: "Rekap Pengesahan", lebar: 17 },
    { nama: "No. Dokumen Pengesahan", lebar: 28 },
    NILAI,
    { nama: "Status", lebar: 16 },
  ],
};

/** Isian tahap yang belum dicapai (mis. setelah tahapnya dibatalkan) tidak ikut, sama dengan tabel di menunya */
function barisPaket(p: Paket, k: Kegiatan | undefined, s: SumberRekap): BarisRekap {
  const posisi = posisiPaket(p, k);
  const kontrak = p.alur === "Kontrak";
  const pesanan = kontrak ? (p.tahap >= 5 ? p.kontrak?.spk : undefined) : p.tahap >= 2 ? p.sp : undefined;
  const bayar = kontrak && p.tahap >= 7 ? p.kontrak?.bayar : undefined;
  const kwitansi = kontrak ? bayar && { nomor: bayar.kwNomor, tanggal: bayar.kwTanggal } : p.tahap >= 4 ? p.kwitansi : undefined;
  const penyedia = p.tahap >= 2 ? (p.arsip?.penyedia?.nama ?? (p.penyediaId ? s.namaPenyedia(p.penyediaId) : undefined)) : undefined;
  const nilai = nilaiPaket(p);
  const status = dikembalikan(p) ? "Dikembalikan untuk diperbaiki" : posisi === "Dikerjakan" ? `${NAMA_POSISI[posisi]}: ${namaTahap(p)}` : NAMA_POSISI[posisi];
  return {
    dana: p.dana,
    jenis: p.alur,
    status: posisi,
    tgl: { proses: p.nd.tanggal, dokumen: p.nd.tanggal },
    id: p.id,
    nilai,
    sel: [
      p.id,
      kontrak ? "SPK" : "Kwitansi",
      p.nd.tanggal,
      p.nd.nomor,
      p.pekerjaan,
      s.namaUnit(p.unit),
      p.mak,
      penyedia ?? "",
      pesanan?.tanggal ?? "",
      pesanan?.nomor ?? "",
      kwitansi?.tanggal ?? "",
      kwitansi?.nomor ?? "",
      nilai,
      status,
    ],
  };
}

/** Honorarium, gaji, remunerasi, perjadin & invoice di rekap Belanja: tidak punya nota dinas maupun surat pesanan */
const barisLangsung = (k: Kegiatan, s: SumberRekap): BarisRekap => ({
  dana: k.dana,
  jenis: k.jenisDokumen,
  status: k.status,
  tgl: { proses: k.tanggal, dokumen: k.tanggal },
  id: k.id,
  nilai: k.nilai,
  sel: [k.id, k.jenisDokumen === "Kontrak" ? "SPK" : k.jenisDokumen, "", "", k.uraian, s.namaUnit(k.unit), k.mak, k.penyedia, "", "", k.tanggal, k.noDokumen, k.nilai, NAMA_POSISI[k.status]],
});

function barisKegiatan(menu: JenisRekap, k: Kegiatan, s: SumberRekap, peta: Map<string, Rekap>): BarisRekap {
  const cair = menu === "pencairan";
  const pajak = cair ? s.potongan(k) : 0;
  const label = (nomor: string | undefined, jenisRekap: JenisRekap) => (nomor ? labelRekap({ nomor, jenisRekap }) : "");
  const proses = cair ? k.pencairan : k.pengesahan;
  const kosongCair = sudahDicairkan(k) ? label(NOMOR_OTOMATIS, "pencairan") : "";
  const rekapCair = label(k.pencairan?.nomor, "pencairan") || kosongCair;
  const status = (cair ? sudahDicairkan(k) : k.pengesahan) ? "Sudah" : "Tunggu";
  // kolom Status memakai istilah yang sama dengan pilihan statusnya
  const namaStatus = opsiStatus(menu).find((o) => o.value === status)?.label ?? "";
  const awal: Sel[] = [k.tanggal, k.noDokumen, k.jenisDokumen === "Kontrak" ? "SPK" : k.jenisDokumen, k.uraian, s.namaUnit(k.unit), k.mak, s.namaAkun(k.akun), k.penyedia];
  const referensi = proses ? (peta.get(proses.nomor)?.referensi ?? "") : "";
  return {
    dana: k.dana,
    jenis: k.jenisDokumen,
    status,
    tgl: { proses: proses?.tanggal ?? "", dokumen: k.tanggal },
    id: k.id,
    nilai: k.nilai,
    sel: cair
      ? [...awal, k.pencairan?.tanggal ?? "", rekapCair, referensi, k.pencairan?.jenis ?? "", k.nilai, pajak, k.nilai - pajak, namaStatus]
      : [...awal, k.pencairan?.tanggal ?? "", rekapCair, k.pengesahan?.tanggal ?? "", label(k.pengesahan?.nomor, "pengesahan"), referensi, k.nilai, namaStatus],
  };
}

export interface HasilRekap {
  dana: Dana;
  baris: BarisRekap[];
  total: number;
  /** cocok dengan pilihan lain, tetapi tidak ikut karena belum punya tanggal yang disaring */
  tanpaTanggal: number;
}

/** Isi tiap lembar menurut pilihan di jendela Download, urut menurut tanggal yang disaring */
export function saringRekap(menu: MenuRekap, f: SaringanRekap, s: SumberRekap): HasilRekap[] {
  let semua: BarisRekap[];
  if (menu === "belanja") {
    const petaKegiatan = new Map(s.kegiatan.map((k) => [k.id, k]));
    semua = s.paket.filter((p) => p.tahun === s.tahun).map((p) => barisPaket(p, p.pengajuanId ? petaKegiatan.get(p.pengajuanId) : undefined, s));
    semua.push(...s.kegiatan.filter((k) => !k.paketId && diTahun(k.tanggal, s.tahun)).map((k) => barisLangsung(k, s)));
  } else {
    const petaRekap = new Map(s.rekap.map((r) => [r.nomor, r]));
    // sama dengan menunya: Pencairan berisi yang pajaknya sudah divalidasi, Pengesahan yang sudah dicairkan
    semua = s.kegiatan.filter((k) => diTahun(k.tanggal, s.tahun) && (sudahDicairkan(k) || (menu === "pencairan" && menungguDi(k) === "Pencairan"))).map((k) => barisKegiatan(menu, k, s, petaRekap));
  }
  const dibatasi = Boolean(f.dari || f.sampai);
  // yang belum punya tanggal prosesnya di urutan terakhir
  const kunci = (b: BarisRekap) => `${b.tgl[f.acuan] || "9999"}|${b.tgl.dokumen}|${b.id}`;
  return f.dana.map((dana) => {
    const cocok = semua.filter((b) => b.dana === dana && f.jenis.includes(b.jenis) && (f.status === "Semua" || b.status === f.status));
    const baris = cocok
      .filter((b) => {
        const t = b.tgl[f.acuan];
        return !dibatasi || (t !== "" && (!f.dari || t >= f.dari) && (!f.sampai || t <= f.sampai));
      })
      .sort((a, b) => (kunci(a) < kunci(b) ? -1 : 1));
    return { dana, baris, total: baris.reduce((n, b) => n + b.nilai, 0), tanpaTanggal: dibatasi ? cocok.filter((b) => !b.tgl[f.acuan]).length : 0 };
  });
}

/** Lembar Excel: judul & pilihan yang dipakai, tabel, lalu baris total */
export function lembarRekap(menu: MenuRekap, f: SaringanRekap, tahun: number, hasil: HasilRekap[], instansi: string): LembarTulis[] {
  const kolom: Kolom[] = [{ nama: "No", lebar: 5, jenis: "tengah" }, ...KOLOM[menu]];
  const indeks = (j: Kolom["jenis"]) => kolom.flatMap((k, i) => (k.jenis === j ? [i] : []));
  const jenis = opsiJenis();
  const teksJenis = f.jenis.length === jenis.length ? "semua" : jenis.filter((j) => f.jenis.includes(j.value)).map((j) => j.label).join(", ");
  const teksStatus = f.status === "Semua" ? "semua" : (opsiStatus(menu).find((o) => o.value === f.status)?.label ?? f.status);
  const uang = indeks("uang");
  return hasil.map((h) => {
    const atas: Sel[][] = [
      [`REKAP ${JUDUL_MENU[menu].toUpperCase()} ${h.dana} (${NAMA_DANA[h.dana]})`],
      [`${instansi} · Tahun Anggaran ${tahun}`],
      [`${NAMA_ACUAN[menu][f.acuan]}: ${teksPeriode(f.dari, f.sampai)}`],
      [`Jenis dokumen: ${teksJenis} · Status: ${teksStatus}`],
      [],
    ];
    const isi = h.baris.map((b, i): Sel[] => [i + 1, ...b.sel]);
    const total: Sel[] = kolom.map((_, i) => (uang.includes(i) ? isi.reduce((n, b) => n + Number(b[i]), 0) : i === 1 ? "TOTAL" : i === kolom.length - 1 ? `${h.baris.length} kegiatan` : null));
    return {
      nama: `${JUDUL_MENU[menu]} ${h.dana}`,
      lebar: kolom.map((k) => k.lebar),
      baris: [...atas, kolom.map((k) => k.nama), ...isi, total],
      tabel: { kepala: atas.length, total: atas.length + 1 + isi.length, uang, tanggal: indeks("tanggal"), tengah: indeks("tengah") },
    };
  });
}

/** rekap-pencairan-RM-BLU-TA2026-2026-12-01-sd-2026-12-31.xlsx */
export function namaBerkasRekap(menu: MenuRekap, f: SaringanRekap, tahun: number): string {
  const periode = f.dari && f.sampai ? `-${f.dari}-sd-${f.sampai}` : f.dari ? `-sejak-${f.dari}` : f.sampai ? `-sampai-${f.sampai}` : "";
  return `rekap-${menu}-${f.dana.join("-")}-TA${tahun}${periode}.xlsx`;
}
