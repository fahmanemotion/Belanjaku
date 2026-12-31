/**
 * Akses data Supabase untuk browser: pemetaan baris database → tipe aplikasi (lib/types.ts),
 * pemuat data per tabel, dan penerjemah pesan galat.
 * Semua pembacaan dibatasi Row Level Security; semua perubahan lewat RPC (lihat supabase/migrations).
 */
import type { BarisBelanja } from "@/lib/satuBaris";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { labelJenisAkun, statusBelanja } from "./data";
import type { DataPok } from "./mak";
import type { AturanPajakTahun, PajakBelanja, Pph21Dokumen } from "./pajak";
import type { Aktivitas, BlokirManual, DataKontrak, ItemPaket, JenisPencairan, Kegiatan, Paket, PengaturanDokumen, Pengguna, Peran, RefPenerima, Referensi, Rekap, RekapPajak, StatusBelanja, SumberDana, TargetPenarikan } from "./types";

/* ---------- Galat ---------- */
type Galat = Pick<PostgrestError, "message"> & { code?: string };

export function pesanGalat(e: Galat | Error | null | undefined): string {
  if (!e) return "Terjadi kesalahan";
  const m = e.message ?? String(e);
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m)) return "Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.";
  if (/JWT expired|invalid JWT|Sesi tidak valid/i.test(m)) return "Sesi berakhir atau akun dinonaktifkan. Silakan masuk kembali.";
  if (/permission denied/i.test(m)) return "Anda tidak berwenang melakukan aksi ini";
  if (/Could not find the function/i.test(m)) return "Database belum diperbarui ke versi aplikasi ini. Hubungi Administrator.";
  // Menu "Pengadaan" kini bernama "Kwitansi"; pesan dari database masih memakai nama lama
  return m.replace(/\b(modul|lewat) Pengadaan\b/g, "$1 Kwitansi");
}

/** Waktu database (timestamptz) → waktu lokal Makassar tanpa zona: 2026-10-18T13:38:05 */
export function waktuLokal(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 19);
}

/** Ambil semua baris walau melebihi batas 1.000 baris per permintaan API */
export async function ambilSemua<T>(
  muat: (dari: number, sampai: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  ukuran = 1000,
): Promise<T[]> {
  const hasil: T[] = [];
  for (let dari = 0; ; dari += ukuran) {
    const { data, error } = await muat(dari, dari + ukuran - 1);
    if (error) throw error;
    hasil.push(...(data ?? []));
    if (!data || data.length < ukuran) return hasil;
  }
}

/* ---------- Pemetaan baris ---------- */
interface BarisVPengajuan {
  id: string;
  uraian: string;
  no_dokumen: string;
  jenis_dokumen: Kegiatan["jenisDokumen"];
  /** kosong untuk honorarium, gaji, remunerasi & perjadin */
  penyedia_id: string | null;
  penyedia: string;
  dana: Kegiatan["dana"];
  mak: string;
  akun: string;
  /** kosong untuk Honor Narsum & Invoice */
  unit: string | null;
  nilai: number;
  tanggal: string;
  status: StatusBelanja;
  dibuat_oleh: string;
  pencairan_nomor: string | null;
  pencairan_tanggal: string | null;
  pencairan_jenis: JenisPencairan | null;
  pengesahan_nomor: string | null;
  pengesahan_tanggal: string | null;
  paket_id: string | null;
  pajak_validasi: Kegiatan["pajak"] | null;
  perubahan: Kegiatan["perubahan"] | null;
  pajak_nomor: string | null;
  pajak_tanggal: string | null;
  dokumen_setor: Kegiatan["setor"] | null;
  dokumen_validasi: Kegiatan["dokumen"] | null;
}

export function keKegiatan(r: BarisVPengajuan): Kegiatan {
  return rapikanKegiatan({
    id: r.id,
    uraian: r.uraian,
    noDokumen: r.no_dokumen,
    jenisDokumen: r.jenis_dokumen,
    penyediaId: r.penyedia_id ?? undefined,
    penyedia: r.penyedia,
    dana: r.dana,
    mak: r.mak,
    akun: r.akun,
    unit: r.unit ?? "",
    nilai: Number(r.nilai),
    tanggal: r.tanggal,
    status: r.status,
    setor: r.dokumen_setor ?? undefined,
    dokumen: r.dokumen_validasi ?? undefined,
    pajak: r.pajak_validasi ?? undefined,
    bayarPajak: r.pajak_nomor ? { nomor: r.pajak_nomor, tanggal: r.pajak_tanggal! } : undefined,
    perubahan: r.perubahan ?? undefined,
    dibuatOleh: r.dibuat_oleh,
    pencairan: r.pencairan_nomor ? { nomor: r.pencairan_nomor, tanggal: r.pencairan_tanggal!, jenis: r.pencairan_jenis! } : undefined,
    pengesahan: r.pengesahan_nomor ? { nomor: r.pengesahan_nomor, tanggal: r.pengesahan_tanggal! } : undefined,
    paketId: r.paket_id ?? undefined,
  });
}

/** Dokumen hasil RPC (sudah berbentuk Kegiatan): angka dijamin number, statusnya mengikuti alur Belanja → Validasi → Pajak → Pencairan → Pengesahan */
export const rapikanKegiatan = (k: Kegiatan): Kegiatan => ({ ...k, nilai: Number(k.nilai), status: statusBelanja(k) });

/** Rekap hasil RPC (sudah berbentuk Rekap; angka dijamin number) */
export const rapikanRekap = (r: Rekap): Rekap => ({ ...r, jumlah: Number(r.jumlah), total: Number(r.total) });

/** Rekap pajak hasil RPC (sudah berbentuk RekapPajak; angka dijamin number) */
export const rapikanRekapPajak = (r: RekapPajak): RekapPajak => ({ ...r, jumlah: Number(r.jumlah), ppn: Number(r.ppn), pph: Number(r.pph) });

interface BarisRekap {
  nomor: string;
  tanggal: string;
  dana: SumberDana;
  jenis?: JenisPencairan;
  dari_pengesahan?: string | null;
  referensi: string | null;
  catatan: string | null;
  jumlah: number;
  total: number;
  dibuat_oleh: string;
  created_at: string;
}

const keRekap = (r: BarisRekap, jenisRekap: Rekap["jenisRekap"]): Rekap => ({
  nomor: r.nomor,
  jenisRekap,
  tanggal: r.tanggal,
  dana: r.dana,
  jenisBayar: r.jenis ?? undefined,
  referensi: r.referensi ?? undefined,
  catatan: r.catatan ?? undefined,
  dariPengesahan: r.dari_pengesahan ?? undefined,
  jumlah: Number(r.jumlah),
  total: Number(r.total),
  dibuatOleh: r.dibuat_oleh,
  dibuatPada: waktuLokal(r.created_at),
});

interface BarisPengguna {
  id: string;
  nama: string;
  email: string;
  peran: Peran;
  aktif: boolean;
  deleted_at: string | null;
  nip?: string | null;
  pangkat?: string | null;
  sk_nomor?: string | null;
  sk_tanggal?: string | null;
}

export const kePengguna = (r: BarisPengguna): Pengguna => ({
  id: r.id,
  nama: r.nama,
  email: r.email,
  peran: r.peran,
  aktif: r.aktif && !r.deleted_at,
  dihapus: Boolean(r.deleted_at),
  nip: r.nip ?? undefined,
  pangkat: r.pangkat ?? undefined,
  skNomor: r.sk_nomor ?? undefined,
  skTanggal: r.sk_tanggal ?? undefined,
});

interface BarisAktivitas {
  id: number | string;
  waktu: string;
  oleh: string;
  jenis: Aktivitas["jenis"];
  modul: Aktivitas["modul"];
  aksi: string;
  objek_id: string | null;
  objek_label: string | null;
  perubahan: Aktivitas["perubahan"] | null;
  catatan: string | null;
}

export const keAktivitas = (r: BarisAktivitas): Aktivitas => ({
  id: String(r.id),
  waktu: waktuLokal(r.waktu),
  oleh: r.oleh,
  jenis: r.jenis,
  modul: r.modul,
  aksi: r.aksi,
  objekId: r.objek_id ?? undefined,
  objekLabel: r.objek_label ?? undefined,
  perubahan: r.perubahan ?? undefined,
  catatan: r.catatan ?? undefined,
});

/* ---------- Pemuat data ---------- */
export async function muatKegiatan(sb: SupabaseClient): Promise<Kegiatan[]> {
  const baris = await ambilSemua<BarisVPengajuan>((dari, sampai) =>
    sb.from("v_pengajuan").select("*").order("id", { ascending: false }).range(dari, sampai),
  );
  return baris.map(keKegiatan);
}

/** Semua rekap pencairan & pengesahan, terbaru di atas */
export async function muatRekap(sb: SupabaseClient): Promise<Rekap[]> {
  const kolom = "nomor, tanggal, dana, referensi, catatan, jumlah, total, dibuat_oleh, created_at";
  const [cair, sah] = await Promise.all([
    ambilSemua<BarisRekap>((dari, sampai) =>
      sb.from("rekap_pencairan").select(`${kolom}, jenis, dari_pengesahan`).order("created_at", { ascending: false }).range(dari, sampai),
    ),
    ambilSemua<BarisRekap>((dari, sampai) =>
      sb.from("rekap_pengesahan").select(kolom).order("created_at", { ascending: false }).range(dari, sampai),
    ),
  ]);
  return [...cair.map((r) => keRekap(r, "pencairan")), ...sah.map((r) => keRekap(r, "pengesahan"))];
}

/** Rekap pajak yang sudah dibayar, terbaru di atas */
export async function muatRekapPajak(sb: SupabaseClient): Promise<RekapPajak[]> {
  type Baris = Omit<BarisRekap, "jenis" | "dari_pengesahan" | "total"> & { ppn: number; pph: number };
  const baris = await ambilSemua<Baris>((dari, sampai) =>
    sb.from("rekap_pajak").select("nomor, tanggal, dana, referensi, catatan, jumlah, ppn, pph, dibuat_oleh, created_at").order("nomor", { ascending: false }).range(dari, sampai),
  );
  return baris.map((r) =>
    rapikanRekapPajak({
      nomor: r.nomor,
      tanggal: r.tanggal,
      dana: r.dana,
      referensi: r.referensi ?? undefined,
      catatan: r.catatan ?? undefined,
      jumlah: r.jumlah,
      ppn: r.ppn,
      pph: r.pph,
      dibuatOleh: r.dibuat_oleh,
      dibuatPada: waktuLokal(r.created_at),
    }),
  );
}

export async function muatPengguna(sb: SupabaseClient): Promise<Pengguna[]> {
  const { data, error } = await sb.from("pengguna").select("id, nama, email, peran, aktif, deleted_at, nip, pangkat, sk_nomor, sk_tanggal").order("nama");
  if (error) throw error;
  return (data as BarisPengguna[]).map(kePengguna);
}

export async function muatReferensi(sb: SupabaseClient): Promise<Referensi> {
  const [unit, akun, penyedia, dana, orang] = await Promise.all([
    sb.from("unit_kerja").select("kode, nama, penanggung_jawab").eq("aktif", true).order("kode"),
    sb.from("akun").select("kode, uraian").order("kode"),
    sb.from("penyedia").select("id, nama, bidang, kota, aktif, alamat, pimpinan, jabatan, npwp, bank, rekening, jns_pkr").eq("kelompok", "penyedia").order("nama"),
    sb.from("sumber_dana").select("kode, nama, warna").order("kode"),
    // kosong bagi peran yang tidak mengelola atau mencatat honor (data pribadi)
    ambilSemua<RefPenerima>((dari, sampai) =>
      sb.from("penerima").select("id, kelompok, nama, nip, status, golongan, jabatan, instansi, npwp, bank, rekening, aktif").order("nama").order("id").range(dari, sampai),
    ),
  ]);
  for (const r of [unit, akun, penyedia, dana]) if (r.error) throw r.error;
  return {
    unit: (unit.data ?? []).map((u) => ({ kode: u.kode, nama: u.nama, penanggungJawab: u.penanggung_jawab })),
    akun: (akun.data ?? []).map((a) => ({ kode: a.kode, uraian: a.uraian, jenis: labelJenisAkun(a.kode) })),
    penyedia: (penyedia.data ?? []).map((p) => ({
      id: p.id,
      nama: p.nama,
      bidang: p.bidang,
      kota: p.kota,
      aktif: p.aktif,
      alamat: p.alamat ?? "",
      pimpinan: p.pimpinan ?? "",
      jabatan: p.jabatan ?? "",
      npwp: p.npwp ?? "",
      bank: p.bank ?? "",
      rekening: p.rekening ?? "",
      jnsPkr: p.jns_pkr ?? "",
    })),
    pegawai: orang.filter((p) => p.kelompok === "pegawai"),
    narasumber: orang.filter((p) => p.kelompok === "narasumber"),
    dana: (dana.data ?? []).map((d) => ({ kode: d.kode, nama: d.nama, warna: d.warna })),
  };
}

/** Target penarikan dana (Halaman III DIPA) semua tahun */
export async function muatTarget(sb: SupabaseClient): Promise<TargetPenarikan[]> {
  const { data, error } = await sb.from("target_penarikan").select("tahun, dana, jenis, bulan, nilai").order("tahun").order("bulan");
  if (error) throw error;
  return (data ?? []).map((t) => ({ tahun: t.tahun, dana: t.dana, jenis: t.jenis, bulan: t.bulan, nilai: Number(t.nilai) }));
}

/** Blokir anggaran manual semua tahun */
export async function muatBlokir(sb: SupabaseClient): Promise<BlokirManual[]> {
  const { data, error } = await sb
    .from("blokir_manual")
    .select("tahun, kode_mak, no_item, uraian, nilai, keterangan, diubah_oleh, updated_at")
    .order("tahun")
    .order("kode_mak")
    .order("no_item");
  if (error) throw error;
  return (data ?? []).map((b) => ({
    tahun: b.tahun,
    kodeMak: b.kode_mak,
    noItem: b.no_item ?? "",
    uraian: b.uraian ?? "",
    nilai: Number(b.nilai),
    keterangan: b.keterangan ?? "",
    diubahOleh: b.diubah_oleh,
    diubah: waktuLokal(b.updated_at),
  }));
}

/** Potongan pajak yang ditulis per kegiatan, aturan pajak tiap tahun, dan hitungan PPh 21 tiap dokumen Honorarium & Honor Narsum */
export async function muatPajak(sb: SupabaseClient): Promise<{ belanja: PajakBelanja[]; aturan: AturanPajakTahun[]; pph21: Pph21Dokumen[] }> {
  type Baris = { pengajuan_id: string; ppn_persen: number; pph_jenis: string; pph_persen: number | null; pph_nilai: number | null; nilai_dasar: number; dari_aturan: boolean };
  const [belanja, aturan, pph21] = await Promise.all([
    ambilSemua<Baris>((dari, sampai) =>
      sb.from("pajak_belanja").select("pengajuan_id, ppn_persen, pph_jenis, pph_persen, pph_nilai, nilai_dasar, dari_aturan").order("pengajuan_id").range(dari, sampai),
    ),
    sb.from("aturan_pajak").select("tahun, isi").order("tahun"),
    sb.rpc("pph21_honorarium"),
  ]);
  if (aturan.error) throw aturan.error;
  if (pph21.error) throw pph21.error;
  return {
    belanja: belanja.map((b) => ({
      id: b.pengajuan_id,
      ppnPersen: Number(b.ppn_persen),
      pphJenis: b.pph_jenis as PajakBelanja["pphJenis"],
      pphPersen: b.pph_persen === null ? undefined : Number(b.pph_persen),
      pphNilai: b.pph_nilai === null ? undefined : Number(b.pph_nilai),
      nilaiDasar: Number(b.nilai_dasar),
      dariAturan: b.dari_aturan,
    })),
    aturan: (aturan.data ?? []) as AturanPajakTahun[],
    pph21: (pph21.data ?? []) as Pph21Dokumen[],
  };
}

/** 1.000 aktivitas terbaru; riwayat lengkap satu dokumen lewat jejakDokumen() */
export async function muatAktivitas(sb: SupabaseClient): Promise<Aktivitas[]> {
  const { data, error } = await sb
    .from("aktivitas")
    .select("id, waktu, oleh, jenis, modul, aksi, objek_id, objek_label, perubahan, catatan")
    .order("waktu", { ascending: false })
    .order("id", { ascending: false })
    .limit(1000);
  if (error) throw error;
  return (data as BarisAktivitas[]).map(keAktivitas);
}

/** FA Detail aktif: tahun terbaru, atau tahun anggaran tertentu (null bila belum diunggah) */
export async function muatPok(sb: SupabaseClient, tahun?: number): Promise<DataPok | null> {
  const { data, error } = await sb.rpc("pok_aktif", tahun ? { p_tahun: tahun } : {});
  if (error) throw error;
  if (!data) return null;
  const d = data as DataPok;
  // angka dari database bisa berupa teks untuk bigint besar → pastikan number
  return {
    ...d,
    mak: d.mak.map(([k, p, l, r]) => [k, Number(p), Number(l), Number(r)]),
    item: Object.fromEntries(Object.entries(d.item).map(([k, xs]) => [k, xs.map(([n, u, p, l, r]) => [n, u, Number(p), Number(l), Number(r)])])),
  };
}

/* ---------- Pengadaan ---------- */
type Mentah<T> = { [K in keyof T]?: T[K] | null };

/** Baris v_paket / hasil RPC → Paket (null → undefined, angka dijamin number) */
export function rapikanPaket(r: Mentah<Paket> & { id: string }): Paket {
  const item = ((r.item ?? []) as Mentah<ItemPaket>[]).map((x) => ({
    uraian: x.uraian ?? "",
    ...(x.judul ? { judul: true } : {}),
    spesifikasi: x.spesifikasi ?? [],
    jumlah: Number(x.jumlah ?? 0),
    satuan: x.satuan ?? "",
    hargaHps: Number(x.hargaHps ?? 0),
    harga: x.harga === undefined || x.harga === null ? undefined : Number(x.harga),
    hargaTawar: x.hargaTawar === undefined || x.hargaTawar === null ? undefined : Number(x.hargaTawar),
    ket: x.ket ?? "",
  }));
  return {
    id: r.id,
    tahun: Number(r.tahun),
    tahap: Number(r.tahap) as Paket["tahap"],
    alur: r.alur === "Kontrak" ? "Kontrak" : "Kwitansi",
    kontrak: r.kontrak ? rapikanKontrak(r.kontrak) : undefined,
    pekerjaan: r.pekerjaan ?? "",
    unit: r.unit ?? "",
    dana: r.dana as Paket["dana"],
    mak: r.mak ?? "",
    item,
    ppn: Boolean(r.ppn),
    nd: r.nd ?? { nomor: "", tanggal: "" },
    ppkId: r.ppkId ?? "",
    ppId: r.ppId ?? undefined,
    penyediaId: r.penyediaId ?? undefined,
    sp: r.sp ? { ...r.sp, batasHari: Number(r.sp.batasHari) } : undefined,
    nota: r.nota ?? undefined,
    kwitansi: r.kwitansi ?? undefined,
    bap: r.bap ?? undefined,
    bast: r.bast ?? undefined,
    pengajuanId: r.pengajuanId ?? undefined,
    arsip: r.arsip ?? undefined,
    validasi: r.validasi ?? undefined,
    dibuatOleh: r.dibuatOleh ?? "",
    dibuatPada: r.dibuatPada ?? "",
    diubahPada: r.diubahPada ?? "",
  };
}

/** Isian tahap Kontrak dari jsonb: angka dijamin number */
function rapikanKontrak(k: DataKontrak): DataKontrak {
  return {
    ...k,
    nd: k.nd ? { ...k.nd, pagu: Number(k.nd.pagu), jangkaHari: Number(k.nd.jangkaHari) } : undefined,
    undangan: k.undangan ? { ...k.undangan, berlakuHari: Number(k.undangan.berlakuHari) } : undefined,
    penawaran: k.penawaran ? { ...k.penawaran, hari: Number(k.penawaran.hari) } : undefined,
    evaluasi: k.evaluasi ? { ...k.evaluasi, ada: (k.evaluasi.ada ?? []).map(Boolean) } : undefined,
    terima: k.terima ? { ...k.terima, centang: k.terima.centang !== false } : undefined,
    bayar: k.bayar ? { ...k.bayar, kwNomor: k.bayar.kwNomor ?? "" } : undefined,
  };
}

/** Data KPA & DIPA semua tahun anggaran */
export async function muatPengaturanDokumen(sb: SupabaseClient): Promise<PengaturanDokumen[]> {
  const { data, error } = await sb.from("pengaturan_dokumen").select("*").order("tahun", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(kePengaturan);
}

/** Baris pengaturan_dokumen (snake_case) atau hasil RPC (camelCase) → PengaturanDokumen */
export function kePengaturan(r: Record<string, unknown>): PengaturanDokumen {
  const t = (a: string, b: string) => String(r[a] ?? r[b] ?? "");
  return {
    tahun: Number(r.tahun),
    dipaNomor: t("dipa_nomor", "dipaNomor"),
    dipaTanggal: t("dipa_tanggal", "dipaTanggal").slice(0, 10),
    kpaNama: t("kpa_nama", "kpaNama"),
    kpaPangkat: t("kpa_pangkat", "kpaPangkat"),
    kpaNip: t("kpa_nip", "kpaNip"),
    pembuatNama: t("pembuat_nama", "pembuatNama"),
  };
}

/** Baris baris_belanja (snake_case) → BarisBelanja */
export function keBarisBelanja(r: Record<string, unknown>): BarisBelanja {
  return {
    id: String(r.id),
    tahun: Number(r.tahun),
    dana: r.dana as BarisBelanja["dana"],
    alur: r.alur as BarisBelanja["alur"],
    pekerjaan: String(r.pekerjaan ?? ""),
    isian: r.isian as BarisBelanja["isian"],
    dibuatOleh: String(r.dibuat_oleh ?? ""),
    diubahPada: String(r.updated_at ?? ""),
  };
}

/** Baris menu Belanja yang menunggu HPS, terbaru di atas */
export async function muatBarisBelanja(sb: SupabaseClient): Promise<BarisBelanja[]> {
  const { data, error } = await sb.from("baris_belanja").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(keBarisBelanja);
}

/** Semua paket pengadaan, terbaru di atas */
export async function muatPaket(sb: SupabaseClient): Promise<Paket[]> {
  const baris = await ambilSemua<Mentah<Paket> & { id: string }>((dari, sampai) =>
    sb.from("v_paket").select("*").order("id", { ascending: false }).range(dari, sampai),
  );
  return baris.map(rapikanPaket);
}

export async function muatIzin(sb: SupabaseClient, peran: Peran): Promise<string[]> {
  const { data, error } = await sb.from("izin_peran").select("izin").eq("peran", peran);
  if (error) throw error;
  return (data ?? []).map((x) => x.izin as string);
}
