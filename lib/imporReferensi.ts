/**
 * IMPOR REFERENSI DARI EXCEL (akun belanja, unit kerja, penyedia, daftar nominatif pegawai)
 * ---------------------------------------------------------------
 * 1. Administrator (pegawai: juga bendahara & Operator Pencairan) mengunduh draft .xlsx (lembar isian + petunjuk + data yang sudah ada).
 * 2. Draft diisi di Excel — kolom Jenis Belanja (akun) berupa pilihan/dropdown.
 * 3. Berkas diunggah: dibaca di browser, divalidasi per baris, lalu baris yang benar dikirim
 *    sekaligus ke RPC impor_referensi (database memeriksa ulang; kode/nama yang sudah ada dilewati).
 *
 * Jenis belanja & sumber dana akun TIDAK disimpan terpisah: database menghitungnya dari kode akun
 * (51 Pegawai, 52 Barang, 53 Modal; 525 & 537 = BLU). Kolom Jenis Belanja dipakai sebagai cek silang
 * agar salah ketik kode ketahuan; bila dikosongkan, diisi otomatis dari kode.
 *
 * Pegawai: berkas Excel milik kepegawaian/bendahara boleh langsung diunggah asalkan ada judul kolom Nama; judul lain dikenali lewat `alias`.
 */
import { bacaXlsxBernomor, buatXlsx, type LembarTulis } from "./xlsx";
import { POLA_KODE_UNIT, STATUS_PEGAWAI, kodeUnitBerikut } from "./data";
import { rapikanNpwp } from "./format";
import { JNS_PKR } from "./pengadaan";
import type { JnsPkr, Referensi } from "./types";

export type JenisImpor = "akun" | "unit" | "penyedia" | "pegawai";
export const JENIS_IMPOR: JenisImpor[] = ["akun", "unit", "penyedia", "pegawai"];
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
    { kunci: "kode", judul: "Kode Unit", lebar: 14, teks: true, maks: 12, contoh: "UK09", alias: ["kode"] },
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
    { kunci: "npwp", judul: "NPWP", lebar: 22, teks: true, maks: 40, contoh: "001.234.567.8-901.000" },
    { kunci: "bank", judul: "Bank", lebar: 16, maks: 80, contoh: "BANK BNI" },
    { kunci: "rekening", judul: "No. Rekening", lebar: 20, teks: true, maks: 40, contoh: "0123456789", alias: ["rekening", "nomor rekening"] },
    { kunci: "jnsPkr", judul: "JNS PKR", lebar: 12, maks: 20, contoh: "BRG", alias: ["jenis pekerjaan", "jnis pkr", "jns pekerjaan"] },
  ],
  pegawai: [
    { kunci: "nama", judul: "Nama Pegawai", lebar: 36, wajib: true, min: 2, maks: 150, contoh: "Nama lengkap dan gelar", alias: ["nama", "pegawai", "nama lengkap", "nama lengkap dan gelar", "nama dan gelar", "nama dosen", "nama penerima", "penerima"] },
    { kunci: "nip", judul: "NIP", lebar: 24, teks: true, maks: 40, contoh: "18 angka, tanpa spasi", alias: ["nip baru", "no nip", "nomor nip", "nip pppk", "nip nippppk", "nip nipppk", "nip nrp", "nip nik", "nomor induk pegawai"] },
    { kunci: "status", judul: "Status Pegawai", lebar: 18, maks: 40, contoh: "PNS", alias: ["status", "status kepegawaian", "jenis pegawai", "jenis kepegawaian", "kepegawaian"] },
    { kunci: "golongan", judul: "Golongan", lebar: 20, maks: 60, contoh: "Penata (III/c)", alias: ["gol", "pangkat", "gol ruang", "golongan ruang", "pangkat gol", "pangkat golongan", "pangkat gol ruang", "pangkat golongan ruang"] },
    { kunci: "jabatan", judul: "Jabatan", lebar: 30, maks: 150, contoh: "Dosen", alias: ["nama jabatan", "jabatan terakhir"] },
    { kunci: "npwp", judul: "NPWP", lebar: 22, teks: true, maks: 40, contoh: "001.234.567.8-901.000", alias: ["no npwp", "nomor npwp"] },
    { kunci: "bank", judul: "Bank", lebar: 16, maks: 80, contoh: "BANK BNI", alias: ["nama bank"] },
    { kunci: "rekening", judul: "No. Rekening", lebar: 20, teks: true, maks: 40, contoh: "0123456789", alias: ["rekening", "nomor rekening", "no rek", "nomor rek", "rek", "no rekening bank", "nomor rekening bank"] },
  ],
};

export const LABEL_IMPOR: Record<JenisImpor, string> = { akun: "Akun Belanja", unit: "Unit Kerja", penyedia: "Penyedia", pegawai: "Nominatif Pegawai" };

/** Tulisan status di berkas kepegawaian → pilihan di aplikasi; yang lain diminta diperbaiki, tidak ditebak */
const ALIAS_STATUS: Record<string, string> = {
  cpns: "PNS", "asn pns": "PNS", "pns asn": "PNS",
  p3k: "PPPK", "asn pppk": "PPPK", "pppk asn": "PPPK",
  blu: "Pegawai BLU", "tenaga blu": "Pegawai BLU", "non asn blu": "Pegawai BLU", "pegawai non asn blu": "Pegawai BLU",
  "lain lain": "Lainnya", honorer: "Lainnya", ppnpn: "Lainnya", "non asn": "Lainnya", "non pns": "Lainnya",
};
const ALIAS_JNS_PKR: Record<string, JnsPkr | undefined> = { brg: "BRG", barang: "BRG", konst: "KONST", konstruksi: "KONST" };
/** NIP ditulis angka saja, tanpa spasi, titik, atau tanda petik di depannya (sama dengan app.rapikan_nip) */
const rapikanNip = (s: string) => {
  const t = s.replace(/^nip\b[\s.:]*/i, "").trim();
  return /^\d[\d .-]*$/.test(t) ? t.replace(/\D/g, "") : t;
};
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
    pilihan:
      jenis === "akun"
        ? { kolom: 2, daftar: PILIHAN_JENIS_AKUN, sampaiBaris: BARIS_DRAFT + 1, judul: "Jenis Belanja" }
        : jenis === "pegawai"
          ? { kolom: 2, daftar: STATUS_PEGAWAI, sampaiBaris: BARIS_DRAFT + 1, judul: "Status Pegawai" }
          : jenis === "penyedia"
            ? { kolom: kolom.length - 1, daftar: Object.keys(JNS_PKR), sampaiBaris: BARIS_DRAFT + 1, judul: "JNS PKR" }
            : undefined,
  };

  const aturan: string[] = {
    akun: [
      "Kode Akun: 6 digit angka sesuai BAS, diawali 51 (Pegawai), 52 (Barang), atau 53 (Modal). 525xxx = Barang BLU, 537xxx = Modal BLU.",
      "Uraian Akun: 2–200 karakter.",
      "Jenis Belanja: pilih dari daftar (dropdown). Harus sesuai kode akun; bila dikosongkan diisi otomatis dari kode.",
    ],
    unit: [
      "Kode Unit: boleh dikosongkan, kodenya dilanjutkan otomatis dari unit terakhir (mis. UK10 → UK11). Bila ditulis sendiri: 2–12 karakter huruf besar/angka/tanda hubung, mis. UK09 atau PRODI-NKA.",
      "Nama Unit Kerja: 3–150 karakter, tidak boleh sama dengan unit lain.",
      "Penanggung Jawab: boleh dikosongkan.",
    ],
    penyedia: [
      "Nama Penyedia: 2–150 karakter, tidak boleh sama dengan penyedia lain.",
      "Kolom lain boleh dikosongkan; pimpinan, alamat, NPWP, bank, dan rekening dicetak di dokumen pengadaan.",
      "JNS PKR: BRG (barang) atau KONST (konstruksi), dibaca otomatis di isian SPK. Boleh dikosongkan.",
      "Penyedia baru langsung berstatus Aktif.",
    ],
    pegawai: [
      "Nama Pegawai: 2–150 karakter. NIP sebaiknya diisi supaya dua orang dengan nama yang sama bisa dibedakan.",
      "NIP, NPWP, dan No. Rekening: ketik di kolom berformat Teks (draft ini sudah diatur), supaya angkanya tidak dibulatkan Excel.",
      `Status Pegawai: pilih dari daftar (dropdown): ${STATUS_PEGAWAI.join(", ")}. Boleh dikosongkan.`,
      "Kolom lain boleh dikosongkan. Pegawai baru langsung berstatus Aktif.",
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
        : jenis === "pegawai"
          ? {
              nama: "Sudah Ada",
              lebar: [36, 24, 18, 12],
              baris: [["Nama Pegawai", "NIP", "Status Pegawai", "Status"], ...ref.pegawai.map((p) => [p.nama, p.nip, p.status, p.aktif ? "Aktif" : "Tidak aktif"])],
              judul: true,
              teks: [1],
            }
          : {
            nama: "Sudah Ada",
            lebar: [36, 26, 16, 12],
            baris: [["Nama Penyedia", "Nama Pimpinan", "Kota", "Status"], ...ref.penyedia.map((p) => [p.nama, p.pimpinan, p.kota, p.aktif ? "Aktif" : "Tidak aktif"])],
            judul: true,
          };
  return buatXlsx([isian, petunjuk, ada]);
}

export const namaBerkasDraft = (jenis: JenisImpor) => `draft-referensi-${jenis === "akun" ? "akun-belanja" : jenis === "unit" ? "unit-kerja" : jenis === "pegawai" ? "nominatif-pegawai" : jenis}.xlsx`;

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
  const rapikanKodeUnit = (s: string) => s.toUpperCase().replace(/\s/g, "");
  /** kode otomatis melanjutkan yang sudah ada, dan melewati kode yang ditulis sendiri di baris mana pun di berkas ini */
  const kodeUnitTerpakai = new Set(kodeUnitAda);
  const kodeUnitDitulis = new Set(jenis === "unit" && peta.has("kode") ? data.map((b) => rapikanKodeUnit(teksSel(b.sel[peta.get("kode")!]))) : []);
  const kodeAkunAda = new Set(ref.akun.map((a) => a.kode));
  const namaPenyediaAda = new Set(ref.penyedia.map((p) => p.nama.toLowerCase()));
  // pegawai: NIP yang sama, atau nama yang sama bila salah satunya tanpa NIP = orang yang sama (sama dengan app.orang_kembar)
  const pegawaiAda = ref.pegawai.map((p) => ({ nama: p.nama, nip: p.nip, baris: 0 }));
  const pegawaiBerkas: typeof pegawaiAda = [];
  const orangSama = (daftar: typeof pegawaiAda, nama: string, nip: string) =>
    (nip && daftar.find((p) => p.nip === nip)) || daftar.find((p) => (!nip || !p.nip) && p.nama.toLowerCase() === nama.toLowerCase());

  for (const b of data) {
    const v: Record<string, string> = {};
    for (const c of kolom) v[c.kunci] = peta.has(c.kunci) ? teksSel(b.sel[peta.get(c.kunci)!]) : "";
    const salah: string[] = [];
    if (jenis === "pegawai") {
      for (const c of kolom) {
        const asal = peta.has(c.kunci) ? b.sel[peta.get(c.kunci)!] : undefined;
        if (c.teks) v[c.kunci] = v[c.kunci].replace(/^['’`]+/, ""); // tanda petik penanda teks yang ikut tersalin
        // Excel hanya menyimpan 15 angka: NIP 18 digit yang diketik sebagai angka sudah berubah di berkasnya
        if (c.teks && ((typeof asal === "number" && Math.abs(asal) >= 1e15) || /^\d[.,]\d+E\+?\d+$/i.test(v[c.kunci]))) {
          salah.push(`${c.judul} tersimpan sebagai angka sehingga digit akhirnya berubah di Excel; ubah format kolomnya menjadi Teks lalu ketik ulang`);
          v[c.kunci] = "";
        } else if (/^[-–—]+$/.test(v[c.kunci])) v[c.kunci] = "";
      }
      v.nip = rapikanNip(v.nip);
      // tiga angka terakhir NIP adalah nomor urut (mulai 001); 000 = sisa pembulatan Excel yang sudah menjadi teks
      if (/^\d{15}000$/.test(v.nip)) {
        salah.push("NIP berakhiran 000: digit akhirnya sudah berubah di Excel, tulis ulang NIP-nya");
        v.nip = "";
      }
      const st = normal(v.status);
      const dikenal = STATUS_PEGAWAI.find((x) => normal(x) === st) ?? ALIAS_STATUS[st];
      if (v.status && !dikenal) salah.push(`Status Pegawai "${v.status}" tidak ada di pilihan (${STATUS_PEGAWAI.join(", ")})`);
      else v.status = dikenal ?? "";
    }
    if (v.npwp) v.npwp = rapikanNpwp(v.npwp);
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
      v.kode = rapikanKodeUnit(v.kode);
      if (v.kode && !POLA_KODE_UNIT.test(v.kode)) salah.push("Kode Unit hanya huruf besar, angka, dan tanda hubung (2–12 karakter)");
      const pemilikNama = namaUnitAda.get(v.nama.toLowerCase());
      // tanpa kode: unit yang namanya sudah ada dikenali dari namanya (dilewati), yang baru mendapat kode berikutnya
      if (!v.kode && pemilikNama) v.kode = pemilikNama;
      else if (!v.kode && !salah.length && !kunciDipakai.has(`nama:${v.nama.toLowerCase()}`)) {
        v.kode = kodeUnitBerikut(kodeUnitTerpakai, kodeUnitDitulis);
        kodeUnitTerpakai.add(v.kode);
      }
      kunci = v.kode;
      label = `${v.kode} ${v.nama}`;
      sudah = kodeUnitAda.has(v.kode);
      if (!sudah && pemilikNama && pemilikNama !== v.kode) salah.push(`Nama Unit Kerja sudah dipakai unit ${pemilikNama}`);
    } else if (jenis === "pegawai") {
      label = v.nama;
      if (v.nama) {
        const lain = orangSama(pegawaiAda, v.nama, v.nip);
        sudah = !!lain;
        if (lain && lain.nama.toLowerCase() !== v.nama.toLowerCase()) label = `${v.nama} (NIP-nya terdaftar atas nama ${lain.nama})`;
        const kembar = orangSama(pegawaiBerkas, v.nama, v.nip);
        if (kembar) salah.push(`sama dengan baris ${kembar.baris} di berkas ini`);
        else pegawaiBerkas.push({ nama: v.nama, nip: v.nip, baris: b.no });
      }
    } else {
      const jns = ALIAS_JNS_PKR[normal(v.jnsPkr)];
      if (v.jnsPkr && !jns) salah.push(`JNS PKR "${v.jnsPkr}" tidak ada di pilihan (${Object.keys(JNS_PKR).join(", ")})`);
      v.jnsPkr = jns ?? "";
      kunci = v.nama.toLowerCase();
      label = v.nama;
      sudah = namaPenyediaAda.has(kunci);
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
