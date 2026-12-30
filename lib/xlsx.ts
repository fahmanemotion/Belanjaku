/**
 * BACA & TULIS BERKAS EXCEL (.xlsx) DI BROWSER — TANPA LIBRARY TAMBAHAN
 * ---------------------------------------------------------------------
 * Baca  : arsip zip dibuka dengan DecompressionStream("deflate-raw"), lembar pertama → baris sel.
 *         Dipakai pembaca FA Detail SAKTI (lib/faDetail.ts) dan impor referensi (lib/imporReferensi.ts).
 * Tulis : workbook OOXML minimal (zip tanpa kompresi) dengan judul kolom tebal yang dibekukan,
 *         lebar kolom, kolom berformat teks, dan daftar pilihan (dropdown / data validation).
 */

export type Sel = string | number;
export type Baris = (Sel | undefined)[];
/** Baris beserta nomor barisnya di Excel (baris kosong tidak ikut) */
export interface BarisBernomor {
  no: number;
  sel: Baris;
}

/* =========================================================
   1. Baca arsip zip (.xlsx)
   ========================================================= */
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

interface EntriZip {
  metode: number;
  ukuran: number;
  offset: number;
}

function daftarIsiZip(b: Uint8Array): Map<string, EntriZip> {
  // Cari "end of central directory" dari belakang (komentar zip maks. 65535 byte)
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (u32(b, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("File bukan berkas Excel .xlsx");
  const jumlah = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const td = new TextDecoder();
  const isi = new Map<string, EntriZip>();
  for (let i = 0; i < jumlah; i++) {
    if (u32(b, p) !== 0x02014b50) throw new Error("Struktur berkas .xlsx rusak");
    const n = u16(b, p + 28);
    const m = u16(b, p + 30);
    const k = u16(b, p + 32);
    isi.set(td.decode(b.subarray(p + 46, p + 46 + n)), { metode: u16(b, p + 10), ukuran: u32(b, p + 20), offset: u32(b, p + 42) });
    p += 46 + n + m + k;
  }
  return isi;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("Browser ini belum mendukung pembacaan .xlsx. Gunakan Chrome, Edge, Firefox, atau Safari versi terbaru.");
  const aliran = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(aliran).arrayBuffer());
}

async function bacaTeks(b: Uint8Array, isi: Map<string, EntriZip>, nama: string): Promise<string | null> {
  const e = isi.get(nama);
  if (!e) return null;
  if (u32(b, e.offset) !== 0x04034b50) throw new Error("Struktur berkas .xlsx rusak");
  const mulai = e.offset + 30 + u16(b, e.offset + 26) + u16(b, e.offset + 28);
  const mentah = b.subarray(mulai, mulai + e.ukuran);
  const data = e.metode === 0 ? mentah : e.metode === 8 ? await inflateRaw(mentah) : null;
  if (!data) throw new Error("Metode kompresi berkas tidak didukung");
  return new TextDecoder("utf-8").decode(data);
}

/* =========================================================
   2. Lembar kerja (XML) → baris sel
   ========================================================= */
const ENTITAS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const dekode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTITAS[e] ?? m),
  );
const gabungTeks = (xml: string) => Array.from(xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g), (m) => dekode(m[1])).join("");
const indeksKolom = (huruf: string) => huruf.split("").reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function bacaLembar(xml: string, teksBersama: string[]): BarisBernomor[] {
  const hasil: BarisBernomor[] = [];
  let urutBaris = 0;
  for (const mBaris of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = /\br="(\d+)"/.exec(mBaris[1]);
    urutBaris = r ? Number(r[1]) : urutBaris + 1;
    const baris: Baris = [];
    let urut = 0;
    for (const mSel of mBaris[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const atr = mSel[1];
      const isi = mSel[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(atr);
      const kol = ref ? indeksKolom(ref[1]) : urut;
      urut = kol + 1;
      const tipe = /\bt="(\w+)"/.exec(atr)?.[1] ?? "n";
      const v = /<v>([\s\S]*?)<\/v>/.exec(isi)?.[1];
      let nilai: Sel | undefined;
      if (tipe === "inlineStr") nilai = gabungTeks(isi);
      else if (tipe === "s") nilai = v !== undefined ? teksBersama[Number(v)] : undefined;
      else if (tipe === "str") nilai = v !== undefined ? dekode(v) : undefined;
      else if (tipe === "n" && v !== undefined && v !== "") nilai = Number(v);
      if (typeof nilai === "string") nilai = nilai.replace(/\s+/g, " ").trim();
      if (nilai !== undefined && nilai !== "" && !(typeof nilai === "number" && Number.isNaN(nilai))) baris[kol] = nilai;
    }
    hasil.push({ no: urutBaris, sel: baris });
  }
  return hasil;
}

/** Lembar pertama sebagai baris sel beserta nomor barisnya di Excel */
export async function bacaXlsxBernomor(file: Blob): Promise<BarisBernomor[]> {
  const b = new Uint8Array(await file.arrayBuffer());
  const isi = daftarIsiZip(b);
  // Lembar pertama sesuai urutan di workbook.xml (cadangan: sheet1.xml)
  let lembar = "xl/worksheets/sheet1.xml";
  const wb = await bacaTeks(b, isi, "xl/workbook.xml");
  const rels = await bacaTeks(b, isi, "xl/_rels/workbook.xml.rels");
  const rid = wb && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
  if (rid && rels) {
    const target = new RegExp(`<Relationship\\b[^>]*\\bId="${rid}"[^>]*\\bTarget="([^"]+)"`).exec(rels)?.[1]
      ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${rid}"`).exec(rels)?.[1];
    if (target) lembar = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const xml = await bacaTeks(b, isi, lembar);
  if (!xml) throw new Error("Lembar kerja tidak ditemukan di dalam berkas");
  const ss = await bacaTeks(b, isi, "xl/sharedStrings.xml");
  const teksBersama = ss ? Array.from(ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g), (m) => gabungTeks(m[1])) : [];
  return bacaLembar(xml, teksBersama);
}

/** Semua lembar yang tidak disembunyikan beserta namanya (urutan di berkas) — dipakai Upload HPS */
export async function bacaSemuaLembar(file: Blob): Promise<{ nama: string; baris: Baris[] }[]> {
  const b = new Uint8Array(await file.arrayBuffer());
  const isi = daftarIsiZip(b);
  const wb = (await bacaTeks(b, isi, "xl/workbook.xml")) ?? "";
  const rels = (await bacaTeks(b, isi, "xl/_rels/workbook.xml.rels")) ?? "";
  const tujuan = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const t = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && t) tujuan.set(id, t.startsWith("/") ? t.slice(1) : `xl/${t.replace(/^\.\//, "")}`);
  }
  const ss = await bacaTeks(b, isi, "xl/sharedStrings.xml");
  const teksBersama = ss ? Array.from(ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g), (m) => gabungTeks(m[1])) : [];
  const hasil: { nama: string; baris: Baris[] }[] = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    if (/\bstate="(hidden|veryHidden)"/.test(m[0])) continue;
    const jalur = tujuan.get(/\br:id="([^"]+)"/.exec(m[0])?.[1] ?? "");
    const xml = jalur?.startsWith("xl/worksheets/") ? await bacaTeks(b, isi, jalur) : null; // lembar grafik dilewati
    if (xml) hasil.push({ nama: dekode(/\bname="([^"]*)"/.exec(m[0])?.[1] ?? `Lembar ${hasil.length + 1}`), baris: bacaLembar(xml, teksBersama).map((x) => x.sel) });
  }
  if (!hasil.length) throw new Error("Lembar kerja tidak ditemukan di dalam berkas");
  return hasil;
}

/** Lembar pertama sebagai baris sel (urutan baris di berkas) */
export async function bacaXlsx(file: Blob): Promise<Baris[]> {
  return (await bacaXlsxBernomor(file)).map((b) => b.sel);
}

/* =========================================================
   3. Tulis workbook (.xlsx)
   ========================================================= */
export interface LembarTulis {
  /** nama tab lembar (maks. 31 karakter) */
  nama: string;
  /** lebar tiap kolom (satuan karakter Excel) */
  lebar: number[];
  baris: (Sel | null | undefined)[][];
  /** baris pertama = judul kolom: tebal, berlatar, dan dibekukan */
  judul?: boolean;
  /** indeks kolom (0 = A) yang berformat teks, agar kode/nomor tidak berubah jadi angka */
  teks?: number[];
  /** daftar pilihan (dropdown) pada satu kolom, mulai baris 2 */
  pilihan?: { kolom: number; daftar: string[]; sampaiBaris: number; judul: string };
  /** baris-baris (indeks 0) yang ditebalkan, mis. judul bagian pada lembar petunjuk */
  tebal?: number[];
  /** tabel rekap siap cetak (lihat TabelTulis); tidak dipakai bersama `judul`, `teks`, dan `tebal` */
  tabel?: TabelTulis;
}

/**
 * Tabel bergaris siap cetak: baris sebelum `kepala` adalah judul rekap (baris pertama besar), `kepala` = judul kolom (dibekukan, bisa
 * disaring, dan diulang di tiap halaman cetak), lalu datanya sampai sebelum baris `total`. Halaman melintang, selebar kertas A4.
 */
export interface TabelTulis {
  kepala: number;
  total: number;
  /** indeks kolom berisi rupiah; di baris total dijumlahkan dengan rumus yang mengikuti saringan Excel */
  uang: number[];
  /** indeks kolom berisi tanggal ISO, ditulis sebagai tanggal Excel */
  tanggal: number[];
  /** indeks kolom yang ditulis di tengah */
  tengah: number[];
}

const escXml = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const hurufKolom = (k: number): string => {
  let s = "";
  for (let n = k + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/**
 * Gaya sel: 0 biasa · 1 judul kolom (tebal, berlatar) · 2 teks · 3 tebal
 * Tabel rekap (bergaris hitam): 4 judul rekap · 5 judul kolom · 6 teks · 7 rupiah · 8 tanggal · 9 tengah · 10 total · 11 total rupiah
 */
const GAYA = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE7D9"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map((s) => `<${s} style="thin"><color rgb="FF000000"/></${s}>`).join("")}<diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>${[
  [49, 1, 2, "center", "center"],
  [49, 0, 0, "left", "top"],
  [3, 0, 0, "right", "top"],
  [164, 0, 0, "center", "top"],
  [0, 0, 0, "center", "top"],
  [49, 1, 2, "left", "center"],
  [3, 1, 2, "right", "center"],
]
  .map(
    ([format, huruf, latar, datar, tegak]) =>
      `<xf numFmtId="${format}" fontId="${huruf}" fillId="${latar}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${datar}" vertical="${tegak}" wrapText="1"/></xf>`,
  )
  .join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** 2026-12-31 → nomor hari Excel */
const nomorHari = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 + 25_569 : null;
};

/** Isi <sheetData> lembar bertabel; sel kosong di dalam tabel tetap bergaris */
function barisTabel(l: LembarTulis, t: TabelTulis): string {
  const sel = (v: Sel | null | undefined, k: number, r: number): string => {
    const ref = `${hurufKolom(k)}${r + 1}`;
    const teks = (gaya: number) =>
      v === null || v === undefined || v === "" ? (gaya >= 5 ? `<c r="${ref}" s="${gaya}"/>` : "") : `<c r="${ref}" s="${gaya}" t="inlineStr"><is><t xml:space="preserve">${escXml(String(v))}</t></is></c>`;
    if (r < t.kepala) return teks(r === 0 ? 4 : 0);
    if (r === t.kepala) return teks(5);
    const uang = t.uang.includes(k);
    if (r === t.total) {
      if (!uang) return teks(10);
      const rumus = t.total > t.kepala + 1 ? `<f>SUBTOTAL(109,${hurufKolom(k)}${t.kepala + 2}:${hurufKolom(k)}${t.total})</f>` : "";
      return `<c r="${ref}" s="11">${rumus}<v>${Number(v) || 0}</v></c>`;
    }
    if (uang && typeof v === "number") return `<c r="${ref}" s="7"><v>${v}</v></c>`;
    const hari = t.tanggal.includes(k) ? nomorHari(String(v ?? "")) : null;
    if (hari !== null) return `<c r="${ref}" s="8"><v>${hari}</v></c>`;
    if (typeof v === "number") return `<c r="${ref}" s="9"><v>${v}</v></c>`;
    return teks(t.tengah.includes(k) || t.tanggal.includes(k) ? 9 : 6);
  };
  return l.baris.map((b, r) => `<row r="${r + 1}">${l.lebar.map((_, k) => sel(b[k], k, r)).join("")}</row>`).join("");
}
/** Sel judul kolom s.d. baris data terakhir: "A6:P40" (`tetap`: "$A$6:$P$40") */
const daerahTabel = (l: LembarTulis, t: TabelTulis, tetap = "") => `${tetap}A${tetap}${t.kepala + 1}:${tetap}${hurufKolom(l.lebar.length - 1)}${tetap}${Math.max(t.total, t.kepala + 1)}`;

function xmlLembar(l: LembarTulis): string {
  const teks = new Set(l.teks ?? []);
  const tebal = new Set(l.tebal ?? []);
  const kolom = l.lebar
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${teks.has(i) ? ' style="2"' : ""}/>`)
    .join("");
  const t = l.tabel;
  const baris = t ? barisTabel(l, t) : l.baris
    .map((b, r) => {
      const sel = b
        .map((v, k) => {
          if (v === null || v === undefined || v === "") return "";
          const ref = `${hurufKolom(k)}${r + 1}`;
          const gaya = l.judul && r === 0 ? 1 : tebal.has(r) ? 3 : teks.has(k) ? 2 : 0;
          const s = gaya ? ` s="${gaya}"` : "";
          if (typeof v === "number" && Number.isFinite(v) && !teks.has(k)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
          return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escXml(String(v))}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${sel}</row>`;
    })
    .join("");
  const bekuDi = t ? t.kepala + 1 : l.judul ? 1 : 0;
  const beku = bekuDi
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${bekuDi}" topLeftCell="A${bekuDi + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${bekuDi + 1}" sqref="A${bekuDi + 1}"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const p = l.pilihan;
  const validasi = p
    ? `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorStyle="stop" errorTitle="${escXml(p.judul)}" error="Pilih salah satu dari daftar." promptTitle="${escXml(p.judul)}" prompt="Pilih dari daftar" sqref="${hurufKolom(p.kolom)}2:${hurufKolom(p.kolom)}${p.sampaiBaris}"><formula1>"${escXml(p.daftar.join(","))}"</formula1></dataValidation></dataValidations>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${t ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ""}${beku}<sheetFormatPr defaultRowHeight="15"/><cols>${kolom}</cols><sheetData>${baris}</sheetData>${t ? `<autoFilter ref="${daerahTabel(l, t)}"/>` : ""}${validasi}${
    t
      ? '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;RHalaman &amp;P dari &amp;N</oddFooter></headerFooter>'
      : '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
  }</worksheet>`;
}

/* ---------- zip tanpa kompresi (metode 0) ---------- */
const TABEL_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (d: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = TABEL_CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(berkas: { nama: string; isi: string }[]): Uint8Array {
  const te = new TextEncoder();
  const bagian: Uint8Array[] = [];
  const pusat: Uint8Array[] = [];
  let offset = 0;
  for (const f of berkas) {
    const nama = te.encode(f.nama);
    const data = te.encode(f.isi);
    const crc = crc32(data);
    const lokal = new DataView(new ArrayBuffer(30));
    lokal.setUint32(0, 0x04034b50, true);
    lokal.setUint16(4, 20, true);
    lokal.setUint16(8, 0, true); // tanpa kompresi
    lokal.setUint32(14, crc, true);
    lokal.setUint32(18, data.length, true);
    lokal.setUint32(22, data.length, true);
    lokal.setUint16(26, nama.length, true);
    bagian.push(new Uint8Array(lokal.buffer), nama, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, nama.length, true);
    c.setUint32(42, offset, true);
    pusat.push(new Uint8Array(c.buffer), nama);
    offset += 30 + nama.length + data.length;
  }
  const ukuranPusat = pusat.reduce((n, b) => n + b.length, 0);
  const akhir = new DataView(new ArrayBuffer(22));
  akhir.setUint32(0, 0x06054b50, true);
  akhir.setUint16(8, berkas.length, true);
  akhir.setUint16(10, berkas.length, true);
  akhir.setUint32(12, ukuranPusat, true);
  akhir.setUint32(16, offset, true);
  const semua = [...bagian, ...pusat, new Uint8Array(akhir.buffer)];
  const hasil = new Uint8Array(semua.reduce((n, b) => n + b.length, 0));
  let p = 0;
  for (const b of semua) {
    hasil.set(b, p);
    p += b.length;
  }
  return hasil;
}

/** Workbook .xlsx dari satu atau beberapa lembar (lembar pertama dibuka saat berkas dibuka) */
export function buatXlsx(lembar: LembarTulis[]): Blob {
  const namaLembar = lembar.map((l) => l.nama.replace(/[[\]:*?/\\]/g, " ").slice(0, 31));
  // judul kolom tabel diulang di tiap halaman cetak; daerah saringannya dicatat seperti yang ditulis Excel sendiri
  const namaDaerah = lembar.flatMap((l, i) => {
    if (!l.tabel) return [];
    const di = `'${escXml(namaLembar[i].replace(/'/g, "''"))}'!`;
    const r = l.tabel.kepala + 1;
    return [
      `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${di}${daerahTabel(l, l.tabel, "$")}</definedName>`,
      `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${di}$${r}:$${r}</definedName>`,
    ];
  });
  const berkas = [
    {
      nama: "[Content_Types].xml",
      isi: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${lembar
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`,
    },
    {
      nama: "_rels/.rels",
      isi: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nama: "xl/workbook.xml",
      isi: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${namaLembar
        .map((n, i) => `<sheet name="${escXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets>${namaDaerah.length ? `<definedNames>${namaDaerah.join("")}</definedNames>` : ""}</workbook>`,
    },
    {
      nama: "xl/_rels/workbook.xml.rels",
      isi: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lembar
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}<Relationship Id="rId${lembar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { nama: "xl/styles.xml", isi: GAYA },
    ...lembar.map((l, i) => ({ nama: `xl/worksheets/sheet${i + 1}.xml`, isi: xmlLembar(l) })),
  ];
  const data = zip(berkas);
  return new Blob([data.buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/** Simpan berkas ke folder unduhan browser */
export function simpanBerkas(berkas: Blob, nama: string) {
  const url = URL.createObjectURL(berkas);
  const a = document.createElement("a");
  a.href = url;
  a.download = nama;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
