/**
 * Tabel di berkas PDF (cetakan Excel) → baris × sel, untuk Upload HPS.
 *
 * PDF tidak menyimpan tabel, hanya potongan teks beserta letaknya. Modul ini menyusunnya kembali:
 *  1. halaman yang terpotong karena lebar kertas (No/Uraian/Volume di halaman kiri, Harga/Jumlah di halaman kanan) disambung;
 *  2. teks yang sejajar menjadi satu baris, "Rp" disatukan dengan angkanya;
 *  3. batas kolom = celah tegak yang kosong di hampir semua baris;
 *  4. uraian beberapa baris disatukan ke barisnya (rata tengah, atas, atau bawah).
 * Bagian penyusunan (susunTabel) murni agar mudah diuji; pustaka PDF baru diunduh browser saat berkas PDF dipilih.
 */
export interface TeksPdf {
  x: number;
  /** tinggi garis dasar huruf dari bawah halaman */
  y: number;
  lebar: number;
  ukuran: number;
  teks: string;
}
export interface HalamanPdf {
  lebar: number;
  teks: TeksPdf[];
}

interface SelPdf {
  x1: number;
  x2: number;
  teks: string;
}
interface Garis {
  y: number;
  sel: SelPdf[];
}

const ANGKA = /^(rp\.?\s*)?[-–(]?[\d.,]*\d?\)?$/i;
const huruf = (s: string) => /\p{L}{2,}/u.test(s.replace(/^rp\.?\s*/i, ""));

/** Potongan teks satu halaman → garis (teks sejajar), dari atas ke bawah; potongan yang menempel disatukan menjadi satu sel */
function susunGaris(teks: TeksPdf[]): Garis[] {
  const urut = teks.filter((t) => t.teks.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const kelompok: TeksPdf[][] = [];
  for (const t of urut) {
    const k = kelompok[kelompok.length - 1];
    if (k && Math.abs(k[0].y - t.y) <= Math.min(k[0].ukuran, t.ukuran) * 0.45) k.push(t);
    else kelompok.push([t]);
  }
  return kelompok.map((k) => {
    k.sort((a, b) => a.x - b.x);
    const sel: SelPdf[] = [];
    for (const t of k) {
      const s = sel[sel.length - 1];
      const celah = s ? t.x - s.x2 : 0;
      const isi = t.teks.trim();
      if (s && (celah < t.ukuran * 0.45 || (/^rp\.?$/i.test(s.teks) && ANGKA.test(isi)))) {
        s.teks += (celah > t.ukuran * 0.12 || /\s$/.test(t.teks) || /^\s/.test(t.teks) ? " " : "") + isi;
        s.x2 = Math.max(s.x2, t.x + t.lebar);
      } else sel.push({ x1: t.x, x2: t.x + t.lebar, teks: isi });
    }
    return { y: k.reduce((j, t) => j + t.y, 0) / k.length, sel };
  });
}

/** Halaman memuat kolom uraian: cukup banyak baris bersel teks panjang */
const adaUraian = (g: Garis[]) => {
  const n = g.filter((b) => b.sel.some((s) => huruf(s.teks) && s.teks.length >= 6)).length;
  return n >= Math.max(2, g.length * 0.4);
};

/** Halaman-halaman lanjutan ke kanan disambung ke halaman uraiannya; urutan cetak Excel "ke bawah lalu ke kanan" maupun sebaliknya */
function sambungHalaman(halaman: HalamanPdf[]): Garis[][] {
  const garis = halaman.map((h) => susunGaris(h.teks));
  const kiri = garis.flatMap((g, i) => (adaUraian(g) ? [i] : []));
  if (!kiri.length || kiri.length === halaman.length) return garis;
  const lanjutan = garis.flatMap((g, i) => (kiri.includes(i) || !g.length ? [] : [i]));
  const milik = new Map<number, number[]>(kiri.map((i) => [i, []]));
  const keBawahDulu = kiri.every((x, k) => x === kiri[0] + k); // semua halaman uraian berurutan, baru lanjutannya
  lanjutan.forEach((i, k) => {
    const j = keBawahDulu ? kiri[k % kiri.length] : (kiri.filter((x) => x < i).pop() ?? kiri[0]);
    milik.get(j)!.push(i);
  });
  return kiri.map((i) => {
    let geser = halaman[i].lebar;
    const dasar: Garis[] = garis[i].map((g) => ({ y: g.y, sel: [...g.sel] }));
    for (const m of milik.get(i)!) {
      for (const g of garis[m]) {
        const sel = g.sel.map((s) => ({ ...s, x1: s.x1 + geser, x2: s.x2 + geser }));
        const cocok = dasar.reduce<Garis | null>((a, b) => (Math.abs(b.y - g.y) <= 4 && (!a || Math.abs(b.y - g.y) < Math.abs(a.y - g.y)) ? b : a), null);
        if (cocok) cocok.sel.push(...sel);
        else dasar.push({ y: g.y, sel });
      }
      geser += halaman[m].lebar;
    }
    return dasar.sort((a, b) => b.y - a.y);
  });
}

/** Baris judul kolom (No. | Uraian | Volume | Harga …): letaknya sering di tengah sel, tidak sejajar dengan isinya */
const barisJudul = (sel: string[]) => {
  const isi = sel.filter(Boolean);
  return isi.length >= 3 && !isi.some((t) => /\d{3}/.test(t)) && isi.filter((t) => /^(no\b|nomor|uraian|nama|volume|vol\b|satuan|sat\b|harga|jumlah|total|qty|kuantitas)/i.test(t)).length >= 3;
};

/** Batas kolom: rentang mendatar yang terisi teks, dipisah celah yang kosong di (hampir) semua baris bersel banyak */
function cariKolom(garis: Garis[]): [number, number][] {
  const isi = garis.filter((g) => g.sel.length >= 3 && !barisJudul(g.sel.map((s) => s.teks)));
  const pakai = isi.length >= 3 ? isi : garis.filter((g) => g.sel.length >= 2);
  const titik = new Map<number, number>();
  for (const g of pakai) for (const s of g.sel) for (let x = Math.floor(s.x1); x <= Math.ceil(s.x2); x++) titik.set(x, (titik.get(x) ?? 0) + 1);
  const batas = pakai.length >= 12 ? Math.max(1, pakai.length * 0.03) : 0;
  const kolom: [number, number][] = [];
  for (const x of [...titik.keys()].sort((a, b) => a - b)) {
    if (titik.get(x)! <= batas) continue;
    const k = kolom[kolom.length - 1];
    if (k && x - k[1] <= 2) k[1] = x;
    else kolom.push([x, x]);
  }
  return kolom;
}
const kolomUntuk = (kolom: [number, number][], s: SelPdf) => {
  let terbaik = 0;
  let nilai = -Infinity;
  kolom.forEach(([a, b], k) => {
    const tindih = Math.min(b, s.x2) - Math.max(a, s.x1); // negatif = jaraknya
    if (tindih > nilai + 0.01) {
      nilai = tindih;
      terbaik = k;
    }
  });
  return terbaik;
};

interface BarisPdf {
  y: number;
  sel: string[];
}
/**
 * Garis yang hanya berisi uraian adalah sambungan uraian barang di dekatnya. Letaknya bergantung perataan sel:
 * tengah (sama banyak di atas & bawah angkanya), atas (di bawah angka), atau bawah (di atas angka) — dipilih yang paling rapat.
 */
function satukanUraian(baris: BarisPdf[], kUraian: number): string[][] {
  const lepas = (b: BarisPdf) => b.sel.every((s, k) => (k === kUraian ? s : !s));
  const jangkar = baris.flatMap((b, i) => (lepas(b) ? [] : [i]));
  if (!jangkar.length || jangkar.length === baris.length) return baris.map((b) => b.sel);
  const susun = (cara: "tengah" | "atas" | "bawah") => {
    const milik = new Map<number, number>();
    let biaya = 0;
    let awal = 0;
    jangkar.forEach((j, n) => {
      const atas = Array.from({ length: j - awal }, (_, k) => awal + k);
      const sampai = jangkar[n + 1] ?? baris.length;
      const bawah = Array.from({ length: sampai - j - 1 }, (_, k) => j + 1 + k);
      const ambil = cara === "atas" ? bawah : cara === "bawah" ? atas : [...atas, ...bawah.slice(0, atas.length)];
      ambil.forEach((i) => {
        milik.set(i, j);
        biaya += Math.abs(baris[i].y - baris[j].y);
      });
      awal = Math.max(j + 1, ...ambil.map((i) => i + 1));
    });
    return { milik, biaya: biaya + (baris.length - jangkar.length - milik.size) * 40 };
  };
  const { milik } = (["tengah", "atas", "bawah"] as const).map(susun).reduce((a, b) => (b.biaya < a.biaya - 0.01 ? b : a));
  return baris.flatMap((b, i) => {
    if (lepas(b) && milik.has(i)) return [];
    if (lepas(b)) return [b.sel];
    const teks = baris.flatMap((x, k) => (k === i || milik.get(k) === i ? [x.sel[kUraian]] : [])).filter(Boolean);
    return [b.sel.map((s, k) => (k === kUraian ? teks.join(" ") : s))];
  });
}

/** Semua halaman PDF → satu tabel (baris × sel) */
export function susunTabel(halaman: HalamanPdf[]): string[][] {
  const lembar = sambungHalaman(halaman);
  const kolom = cariKolom(lembar.flat());
  if (!kolom.length) return [];
  const perHalaman = lembar.map((garis) =>
    garis.map((g): BarisPdf => {
      const sel: string[] = Array(kolom.length).fill("");
      for (const s of g.sel) {
        const k = kolomUntuk(kolom, s);
        sel[k] = sel[k] ? `${sel[k]} ${s.teks}` : s.teks;
      }
      return { y: g.y, sel };
    }),
  );
  // kolom uraian: kolom dengan huruf terbanyak
  const banyak = kolom.map((_, k) => perHalaman.flat().reduce((n, b) => n + (huruf(b.sel[k]) ? b.sel[k].length : 0), 0));
  const kUraian = banyak.indexOf(Math.max(...banyak));
  return perHalaman.flatMap((b) => {
    // teks di atas judul kolom (nama pekerjaan dll.) tidak ikut disatukan ke tabel
    const judul = b.findIndex((x) => barisJudul(x.sel));
    return [...b.slice(0, judul + 1).map((x) => x.sel), ...satukanUraian(b.slice(judul + 1), kUraian)];
  });
}

/** Baca potongan teks tiap halaman (pustaka pdf.js dimuat hanya saat dibutuhkan) */
export async function bacaHalamanPdf(file: Blob): Promise<HalamanPdf[]> {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const tugas = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 });
  try {
    const dok = await tugas.promise;
    if (dok.numPages > 60) throw new Error("PDF lebih dari 60 halaman. Upload hanya halaman HPS, atau upload berkas Excel-nya.");
    const hasil: HalamanPdf[] = [];
    for (let n = 1; n <= dok.numPages; n++) {
      const hal = await dok.getPage(n);
      const lihat = hal.getViewport({ scale: 1 });
      const isi = await hal.getTextContent();
      hasil.push({
        lebar: lihat.width,
        teks: isi.items.flatMap((t) => {
          if (!("str" in t) || !t.str.trim()) return [];
          // letak menurut tampilan (halaman yang diputar ikut dihitung)
          const [a, b, , , e, f] = t.transform as number[];
          const [x, y] = lihat.convertToViewportPoint(e, f) as [number, number];
          return [{ x, y: lihat.height - y, lebar: t.width, ukuran: Math.hypot(a, b) || 10, teks: t.str }];
        }),
      });
    }
    return hasil;
  } catch (e) {
    if ((e as Error)?.name === "PasswordException") throw new Error("PDF ini dikunci kata sandi. Simpan ulang tanpa kata sandi, atau upload berkas Excel-nya.");
    throw e;
  } finally {
    void tugas.destroy();
  }
}
