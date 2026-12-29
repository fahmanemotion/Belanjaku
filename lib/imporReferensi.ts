/**
 * IMPOR REFERENSI DARI EXCEL (akun belanja, unit kerja, penyedia, penerima)
 * ---------------------------------------------------------------
 * 1. Administrator (Penerima: juga bendahara & Operator Pencairan) mengunduh draft .xlsx (lembar isian + petunjuk + data yang sudah ada).
 * 2. Draft diisi di Excel — kolom Jenis Belanja (akun) berupa pilihan/dropdown.
 * 3. Berkas diunggah: dibaca di browser, divalidasi per baris, lalu baris yang benar dikirim
 *    sekaligus ke RPC impor_referensi (database memeriksa ulang; kode/nama yang sudah ada dilewati).
 *
 * Jenis belanja & sumber dana akun TIDAK disimpan terpisah: database menghitungnya dari kode akun
 * (51 Pegawai, 52 Barang, 53 Modal; 525 & 537 = BLU). Kolom Jenis Belanja dipakai sebagai cek silang
 * agar salah ketik kode ketahuan; bila dikosongkan, diisi otomatis dari kode.
 */
import { bacaXlsxBernomor, buatXlsx, type LembarTulis } from "./xlsx";
import type { Referensi } from "./types";

export type JenisImpor = "akun" | "unit" | "penyedia" | "penerima";
export const JENIS_IMPOR: JenisImpor[] = ["akun", "unit", "penyedia", "penerima"];
export const bisaDiimpor = (j: string): j is JenisImpor => (JENIS_IMPOR as string[]).includes(j);

/** Pilihan kolom Jenis Belanja di draft akun */
export const PILIHAN_JENIS_AKUN = ["Belanja Pegawai (RM)", "Belanja Barang (RM)", "Belanja Modal (RM)", "Belanja Barang (BLU)", "Belanja Modal (BLU)"];

/** Jenis belanja + sumber dana yang ditentukan kode akun (sama dengan kolom generated di database) */
export function jenisDariKodeAkun(kode: string): string | null {
  if (!/^\d{6}$/.test(kode)) return null;
  if (kode.startsWith("525")) return "Belanja Barang (BLU)";
  if (kode.startsWith("537")) return "Belanja Modal (BLU)";
  if (kode.startsWith("51")) return "Belanja Pegawai (RM)";
  if (kode.startsWith("52")) return "Belanja Barang (RM)";
  if (kode.startsWith("53")) return "Belanja Modal (RM)";
  return null;
}

interface KolomImpor {
  kunci: string;
  judul: string;
  lebar: number;
  wajib?: boolean;
  /** format teks di Excel (kode, NPWP, rekening) */
  teks?: boolean;
  maks: number;
  min?: number;
  contoh: string;
  /** nama lain judul kolom yang juga dikenali */
  alias?: string[];
}

export const KOLOM_IMPOR: Record<JenisImpor, KolomImpor[]> = {
  akun: [
    { kunci: "kode", judul: "Kode Akun", lebar: 14, wajib: true, teks: true, maks: 6, contoh: "521211", alias: ["kode"] },
    { kunci: "uraian", judul: "Uraian Akun", lebar: 52, wajib: true, min: 2, maks: 200, contoh: "Belanja Bahan", alias: ["uraian"] },
    { kunci: "jenis", judul: "Jenis Belanja", lebar: 26, maks: 40, contoh: "Belanja Barang (RM)" },
  ],
  unit: [
    { kunci: "kode", judul: "Kode Unit", lebar: 14, wajib: true, teks: true, maks: 12, contoh: "UK09", alias: ["kode"] },
    { kunci: "nama", judul: "Nama Unit Kerja", lebar: 44, wajib: true, min: 3, maks: 150, contoh: "Program Studi Nautika", alias: ["nama", "unit kerja", "nama unit"] },
    { kunci: "penanggungJawab", judul: "Penanggung Jawab", lebar: 32, maks: 150, contoh: "Ketua Program Studi" },
  ],
  penyedia: [
    { kunci: "nama", judul: "Nama Penyedia", lebar: 36, wajib: true, min: 2, maks: 150, contoh: "CV Bahari Jaya", alias: ["nama", "penyedia"] },
    { kunci: "pimpinan", judul: "Nama Pimpinan", lebar: 26, maks: 120, contoh: "Andi Rahman" },
    { kunci: "jabatan", judul: "Jabatan Pimpinan", lebar: 18, maks: 80, contoh: "Direktur", alias: ["jabatan"] },
    { kunci: "alamat", judul: "Alamat", lebar: 40, maks: 300, contoh: "Jl. Tentara Pelajar No. 173, Makassar" },
    { kunci: "bidang", judul: "Bidang Usaha", lebar: 22, maks: 150, contoh: "Alat tulis kantor", alias: ["bidang"] },
    { kunci: "kota", judul: "Kota", lebar: 16, maks: 100, contoh: "Makassar" },
    { kunci: "npwp", judul: "NPWP", lebar: 22, teks: true, maks: 40, contoh: "01.234.567.8-801.000" },
    { kunci: "bank", judul: "Bank", lebar: 16, maks: 80, contoh: "BANK BNI" },
    { kunci: "rekening", judul: "No. Rekening", lebar: 20, teks: true, maks: 40, contoh: "0123456789", alias: ["rekening", "nomor rekening"] },
  ],
  penerima: [
    { kunci: "nama", judul: "Nama Penerima", lebar: 36, wajib: true, min: 2, maks: 150, contoh: "Nama lengkap dan gelar", alias: ["nama", "penerima"] },
    { kunci: "bidang", judul: "Keterangan", lebar: 30, maks: 150, contoh: "Dosen luar biasa" },
    { kunci: "npwp", judul: "NPWP", lebar: 22, teks: true, maks: 40, contoh: "01.234.567.8-801.000" },
    { kunci: "bank", judul: "Bank", lebar: 16, maks: 80, contoh: "BANK BNI" },
    { kunci: "rekening", judul: "No. Rekening", lebar: 20, teks: true, maks: 40, contoh: "0123456789", alias: ["rekening", "nomor rekening"] },
  ],
};

export const LABEL_IMPOR: Record<JenisImpor, string> = { akun: "Akun Belanja", unit: "Unit Kerja", penyedia: "Penyedia", penerima: "Penerima" };
const BARIS_DRAFT = 1000;
export const MAKS_BARIS_IMPOR = 1000;

/* =========================================================
   Draft Excel
   ========================================================= */
export function buatDraftReferensi(jenis: JenisImpor, ref: Referensi): Blob {
  const kolom = KOLOM_IMPOR[jenis];
  const label = LABEL_IMPOR[jenis];
  const isian: LembarTulis = {
    nama: `Isian ${label}`,
    lebar: kolom.map((k) => k.lebar),
    baris: [kolom.map((k) => (k.wajib ? `${k.judul} *` : k.judul))],
    judul: true,
    teks: kolom.flatMap((k, i) => (k.teks ? [i] : [])),
    pilihan: jenis === "akun" ? { kolom: 2, daftar: PILIHAN_JENIS_AKUN, sampaiBaris: BARIS_DRAFT + 1, judul: "Jenis Belanja" } : undefined,
  };

  const aturan: string[] = {
    akun: [
      "Kode Akun: 6 digit angka sesuai BAS, diawali 51 (Pegawai), 52 (Barang), atau 53 (Modal). 525xxx = Barang BLU, 537xxx = Modal BLU.",
      "Uraian Akun: 2–200 karakter.",
      "Jenis Belanja: pilih dari daftar (dropdown). Harus sesuai kode akun; bila dikosongkan diisi otomatis dari kode.",
    ],
    unit: [
      "Kode Unit: 2–12 karakter huruf besar/angka/tanda hubung, mis. UK09 atau PRODI-NKA.",
      "Nama Unit Kerja: 3–150 karakter, tidak boleh sama dengan unit lain.",
      "Penanggung Jawab: boleh dikosongkan.",
    ],
    penyedia: [
      "Nama Penyedia: 2–150 karakter, tidak boleh sama dengan penyedia lain.",
      "Kolom lain boleh dikosongkan; pimpinan, alamat, NPWP, bank, dan rekening dicetak di dokumen pengadaan.",
      "Penyedia baru langsung berstatus Aktif.",
    ],
    penerima: [
      "Nama Penerima: 2–150 karakter, tidak boleh sama dengan penerima atau penyedia lain.",
      "Kolom lain boleh dikosongkan. Untuk pembayaran ke banyak orang sekaligus cukup pakai Daftar nominatif pegawai.",
      "Penerima baru langsung berstatus Aktif.",
    ],
  }[jenis];
  const petunjuk: LembarTulis = {
    nama: "Petunjuk",
    lebar: [26, 60, 26],
    baris: [
      [`Draft impor ${label} — Belanjaku PIP Makassar`],
      [],
      ["Cara mengisi"],
      ["1.", `Isi lembar "Isian ${label}" mulai baris 2 (satu baris = satu data). Kolom bertanda * wajib diisi.`],
      ["2.", "Jangan mengubah judul kolom di baris 1. Baris kosong diabaikan."],
      ["3.", `Simpan sebagai .xlsx, lalu di Belanjaku: Referensi → ${label} → Upload Excel.`],
      ["4.", "Sebelum disimpan, Belanjaku menampilkan pratinjau: data baru, data yang sudah ada (dilewati), dan baris yang perlu diperbaiki."],
      [],
      ["Aturan isian"],
      ...aturan.map((a, i) => [`${i + 1}.`, a]),
      [],
      ["Contoh baris"],
      kolom.map((k) => k.judul),
      kolom.map((k) => k.contoh),
    ],
    tebal: [0, 2, 8, 9 + aturan.length + 1, 9 + aturan.length + 2],
    teks: [0],
  };
  // Data yang sudah ada — sebagai acuan agar tidak dobel
  const ada: LembarTulis =
    jenis === "akun"
      ? {
          nama: "Sudah Ada",
          lebar: [14, 52, 26],
          baris: [["Kode Akun", "Uraian Akun", "Jenis Belanja"], ...ref.akun.map((a) => [a.kode, a.uraian, jenisDariKodeAkun(a.kode) ?? ""])],
          judul: true,
          teks: [0],
        }
      : jenis === "unit"
        ? {
            nama: "Sudah Ada",
            lebar: [14, 44, 32],
            baris: [["Kode Unit", "Nama Unit Kerja", "Penanggung Jawab"], ...ref.unit.map((u) => [u.kode, u.nama, u.penanggungJawab])],
            judul: true,
            teks: [0],
          }
        : jenis === "penerima"
          ? {
              nama: "Sudah Ada",
              lebar: [36, 30, 12],
              baris: [["Nama Penerima", "Keterangan", "Status"], ...ref.penerima.map((p) => [p.nama, p.bidang, p.aktif ? "Aktif" : "Tidak aktif"])],
              judul: true,
            }
          : {
            nama: "Sudah Ada",
            lebar: [36, 26, 16, 12],
            baris: [["Nama Penyedia", "Nama Pimpinan", "Kota", "Status"], ...ref.penyedia.map((p) => [p.nama, p.pimpinan, p.kota, p.aktif ? "Aktif" : "Tidak aktif"])],
            judul: true,
          };
  return buatXlsx([isian, petunjuk, ada]);
}

export const namaBerkasDraft = (jenis: JenisImpor) => `draft-referensi-${jenis === "akun" ? "akun-belanja" : jenis === "unit" ? "unit-kerja" : jenis}.xlsx`;

/* =========================================================
   Baca & validasi unggahan
   ========================================================= */
export type DataImpor = Record<string, string> & { baris: string };
export interface HasilBacaImpor {
  /** baris benar & belum ada → dikirim ke database */
  siap: DataImpor[];
  /** sudah ada di Referensi → dilewati */
  sudahAda: { baris: number; label: string }[];
  /** perlu diperbaiki di Excel */
  salah: { baris: number; pesan: string }[];
}

const normal = (s: string) => s.toLowerCase().replace(/\*/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const teksSel = (v: string | number | undefined) => (v === undefined ? "" : typeof v === "number" ? String(v) : v.replace(/\s+/g, " ").trim());

export async function bacaImporReferensi(jenis: JenisImpor, file: File, ref: Referensi): Promise<HasilBacaImpor | { galat: string }> {
  if (!/\.xlsx$/i.test(file.name)) return { galat: "Pilih berkas Excel .xlsx (unduh Draft Excel lebih dulu)." };
  if (file.size > 5 * 1024 * 1024) return { galat: "Berkas terlalu besar (maks. 5 MB)." };
  let baris;
  try {
    baris = await bacaXlsxBernomor(file);
  } catch (e) {
    return { galat: (e as Error).message };
  }
  const kolom = KOLOM_IMPOR[jenis];

  // Cari baris judul (di 10 baris pertama): minimal semua kolom wajib dikenali
  let peta: Map<string, number> | null = null;
  let iJudul = -1;
  for (let i = 0; i < Math.min(10, baris.length) && !peta; i++) {
    const m = new Map<string, number>();
    baris[i].sel.forEach((v, k) => {
      if (typeof v !== "string") return;
      const n = normal(v);
      const c = kolom.find((x) => normal(x.judul) === n || x.alias?.includes(n));
      if (c && !m.has(c.kunci)) m.set(c.kunci, k);
    });
    if (kolom.filter((c) => c.wajib).every((c) => m.has(c.kunci))) {
      peta = m;
      iJudul = i;
    }
  }
  if (!peta) {
    return { galat: `Judul kolom tidak dikenali. Pastikan lembar pertama memakai judul dari Draft Excel ${LABEL_IMPOR[jenis]} (${kolom.filter((c) => c.wajib).map((c) => c.judul).join(", ")}).` };
  }

  const data = baris.slice(iJudul + 1).filter((b) => b.sel.some((v) => teksSel(v) !== ""));
  if (data.length === 0) return { galat: "Belum ada baris data di bawah judul kolom." };
  if (data.length > MAKS_BARIS_IMPOR) return { galat: `Maksimal ${MAKS_BARIS_IMPOR.toLocaleString("id-ID")} baris sekali unggah (berkas berisi ${data.length.toLocaleString("id-ID")} baris).` };

  const hasil: HasilBacaImpor = { siap: [], sudahAda: [], salah: [] };
  const kunciDipakai = new Map<string, number>(); // kunci unik → nomor baris pertama di berkas
  const namaUnitAda = new Map(ref.unit.map((u) => [u.nama.toLowerCase(), u.kode]));
  const kodeUnitAda = new Set(ref.unit.map((u) => u.kode));
  const kodeAkunAda = new Set(ref.akun.map((a) => a.kode));
  // nama tidak boleh kembar di Penyedia maupun Penerima (satu tabel di database)
  const namaPihakAda = new Set([...ref.penyedia, ...ref.penerima].map((p) => p.nama.toLowerCase()));

  for (const b of data) {
    const v: Record<string, string> = {};
    for (const c of kolom) v[c.kunci] = peta.has(c.kunci) ? teksSel(b.sel[peta.get(c.kunci)!]) : "";
    const salah: string[] = [];
    for (const c of kolom) {
      if (c.wajib && !v[c.kunci]) salah.push(`${c.judul} wajib diisi`);
      else if (v[c.kunci] && (v[c.kunci].length > c.maks || (c.min && v[c.kunci].length < c.min)))
        salah.push(`${c.judul} harus ${c.min ? `${c.min}–` : "maks. "}${c.maks} karakter`);
    }

    let kunci = "";
    let label = "";
    let sudah = false;
    if (jenis === "akun") {
      v.kode = v.kode.replace(/\s/g, "");
      const seharusnya = jenisDariKodeAkun(v.kode);
      if (v.kode && !/^\d{6}$/.test(v.kode)) salah.push("Kode Akun harus 6 digit angka");
      else if (v.kode && !seharusnya) salah.push("Kode Akun harus diawali 51, 52, atau 53");
      if (seharusnya) {
        const dipilih = PILIHAN_JENIS_AKUN.find((p) => normal(p) === normal(v.jenis));
        if (v.jenis && !dipilih) salah.push(`Jenis Belanja "${v.jenis}" tidak ada di daftar pilihan`);
        else if (dipilih && dipilih !== seharusnya) salah.push(`Jenis Belanja "${dipilih}" tidak sesuai kode ${v.kode} (seharusnya ${seharusnya})`);
        v.jenis = seharusnya;
      }
      kunci = v.kode;
      label = `${v.kode} ${v.uraian}`;
      sudah = kodeAkunAda.has(v.kode);
    } else if (jenis === "unit") {
      v.kode = v.kode.toUpperCase().replace(/\s/g, "");
      if (v.kode && !/^[A-Z0-9][A-Z0-9-]{1,11}$/.test(v.kode)) salah.push("Kode Unit hanya huruf besar, angka, dan tanda hubung (2–12 karakter)");
      kunci = v.kode;
      label = `${v.kode} ${v.nama}`;
      sudah = kodeUnitAda.has(v.kode);
      const pemilikNama = namaUnitAda.get(v.nama.toLowerCase());
      if (!sudah && pemilikNama && pemilikNama !== v.kode) salah.push(`Nama Unit Kerja sudah dipakai unit ${pemilikNama}`);
    } else {
      kunci = v.nama.toLowerCase();
      label = v.nama;
      sudah = namaPihakAda.has(kunci);
    }

    if (kunci && kunciDipakai.has(kunci)) salah.push(`sama dengan baris ${kunciDipakai.get(kunci)} di berkas ini`);
    else if (kunci) kunciDipakai.set(kunci, b.no);
    if (jenis === "unit" && v.nama) {
      const k2 = `nama:${v.nama.toLowerCase()}`;
      if (kunciDipakai.has(k2)) salah.push(`Nama Unit Kerja sama dengan baris ${kunciDipakai.get(k2)}`);
      else kunciDipakai.set(k2, b.no);
    }

    if (salah.length) hasil.salah.push({ baris: b.no, pesan: salah.join("; ") });
    else if (sudah) hasil.sudahAda.push({ baris: b.no, label });
    else hasil.siap.push({ ...v, baris: String(b.no) });
  }
  return hasil;
}
