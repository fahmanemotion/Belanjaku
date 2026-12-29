/**
 * Tempel dari Excel / Google Sheets → daftar barang/jasa HPS.
 *
 * Salinan tabel spreadsheet berupa teks bertab (sel dipisah tab, baris dipisah baris baru). Modul ini:
 *  - mengenali judul kolom dalam urutan apa pun (Uraian/Nama Barang, Spesifikasi, Volume/Qty/Jumlah, Satuan,
 *    Harga Satuan, Jumlah (Rp)/Total, Keterangan, No), termasuk judul dua baris dan baris nomor kolom (1, 2, 3 …);
 *  - menebak arti kolom dari isinya bila salinan tanpa judul (jumlah × harga = total, satuan umum, teks terpanjang = uraian);
 *  - melewati judul dokumen, baris kelompok/kode akun, subtotal, JUMLAH/PPN/TOTAL/TERBILANG, dan judul kolom yang berulang
 *    (opsi `judul`: baris kelompok menjadi baris judul di tabel HPS, mis. "B. PEKERJAAN SIPIL");
 *  - menjadikan baris "- …" (atau baris tanpa angka tepat di bawah barang) spesifikasi barang di atasnya, termasuk
 *    isi kolom Spesifikasi dan sel berbaris banyak — atau, untuk tabel tanpa baris spesifikasi (opsi `tanpaSpek` dan
 *    `gabungSpek`), menjadikan baris seperti itu barang tersendiri dan menggabungkan spesifikasi sebaris ke uraiannya;
 *  - membaca angka gaya Indonesia maupun Inggris ("Rp1.500.000,-", "1,500,000.00", pecahan "56.43"), volume bersatuan ("10 pcs",
 *    "5 org x 2 hr"), dan menghitung harga satuan dari total ÷ jumlah bila kolom harga satuan tidak ada.
 * Murni (tanpa React) agar mudah diuji.
 */

import { DESIMAL_HARGA, DESIMAL_VOLUME, bulatkan, hitungPpn, nilaiBaris, nomorItem, pisahJudul } from "./pengadaan";

export type Peran = "lewati" | "no" | "uraian" | "spek" | "jumlah" | "satuan" | "harga" | "total" | "ket";
export type JenisBaris = "barang" | "judul" | "spek" | "lewati";

/** Pilihan arti kolom (urutan di menu) */
export const DAFTAR_PERAN: Peran[] = ["uraian", "spek", "jumlah", "satuan", "harga", "total", "ket", "no", "lewati"];
export const NAMA_PERAN: Record<Peran, string> = {
  uraian: "Uraian",
  spek: "Spesifikasi",
  jumlah: "Jumlah / volume",
  satuan: "Satuan",
  harga: "Harga satuan",
  total: "Total jumlah (Rp)",
  ket: "Keterangan",
  no: "No. (diabaikan)",
  lewati: "Abaikan",
};
/** Urutan kolom tabel HPS aplikasi — untuk tempel berurutan mulai dari sel yang dipilih */
export const URUTAN_TABEL: Peran[] = ["no", "uraian", "jumlah", "satuan", "harga", "total", "ket"];

const POIN = /^\s*[-–—•*·▪►]\s*/;
export const tanpaPoin = (s: string) => s.replace(POIN, "").trim();
const barisTeks = (s: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
const satuBaris = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();
const adaHuruf = (s: string) => /\p{L}/u.test(s);

/** Teks salinan berisi lebih dari satu sel (ada tab atau baris baru selain baris baru penutup) */
export const banyakSel = (teks: string) => /[\t\n\r]/.test(teks.replace(/[\r\n]+$/, ""));

/* =====================================================================
   Membaca teks salinan
   ===================================================================== */
/** Teks salinan spreadsheet → baris × sel (sel berkutip boleh berisi tab/baris baru, "" = tanda kutip) */
export function bacaSalinan(teks: string): string[][] {
  const t = teks.replace(/\r\n?/g, "\n");
  const hasil: string[][] = [];
  let baris: string[] = [];
  let sel = "";
  let kutip = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (kutip) {
      if (c === '"' && t[i + 1] === '"') {
        sel += '"';
        i++;
      } else if (c === '"') kutip = false;
      else sel += c;
    } else if (c === '"' && sel === "") kutip = true;
    else if (c === "\t") {
      baris.push(sel);
      sel = "";
    } else if (c === "\n") {
      baris.push(sel);
      hasil.push(baris);
      baris = [];
      sel = "";
    } else sel += c;
  }
  if (sel !== "" || baris.length) {
    baris.push(sel);
    hasil.push(baris);
  }
  while (hasil.length && !hasil[hasil.length - 1].some((x) => x.trim())) hasil.pop();
  return hasil;
}

/**
 * "Rp 1.500.000", "Rp1.500.000,-", "1,500,000.00", "1.500.000,50", "2,5", "12.000" → angka; null bila bukan angka.
 * Satu pemisah diikuti tepat 3 angka dianggap pemisah ribuan (12.000 / 12,000), selain itu desimal (2,5 / 1.25).
 */
export function angkaDari(teks: string): number | null {
  let t = (teks ?? "").trim();
  if (!t) return null;
  t = t
    .replace(/^(rp|idr)\.?\s*/i, "")
    .replace(/\s*(rp|idr)\.?$/i, "")
    .replace(/[,.]-+$/, "")
    .replace(/[\s ]+/g, "");
  let negatif = false;
  if (/^\(.*\)$/.test(t)) {
    negatif = true;
    t = t.slice(1, -1);
  }
  if (t.startsWith("-")) {
    negatif = true;
    t = t.slice(1);
  }
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const titik = (t.match(/\./g) ?? []).length;
  const koma = (t.match(/,/g) ?? []).length;
  let bulat = t;
  let pecahan = "";
  if (titik && koma) {
    const akhir = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
    bulat = t.slice(0, akhir);
    pecahan = t.slice(akhir + 1);
  } else if (titik + koma === 1) {
    const [a, b] = t.split(/[.,]/);
    if (b.length === 3 && a !== "" && a !== "0") bulat = a + b;
    else {
      bulat = a;
      pecahan = b;
    }
  }
  bulat = bulat.replace(/[.,]/g, "");
  if (!/^\d*$/.test(bulat) || !/^\d*$/.test(pecahan) || (!bulat && !pecahan)) return null;
  const n = Number(`${bulat || "0"}${pecahan ? "." + pecahan : ""}`);
  if (!Number.isFinite(n)) return null;
  return negatif ? -n : n;
}

/** Angka → teks yang selalu terbaca sebagai angka yang sama (tiga angka di belakang koma ditambah 0 agar tidak dikira ribuan) */
export function teksAngka(n: number, digit = 6): string {
  const [b, p = ""] = String(bulatkan(n, digit)).split(".");
  return p ? `${b}.${p.length === 3 ? p + "0" : p}` : b;
}

const SATU_PEMISAH = /^((?:rp\.?\s*)?-?\d{1,3})([.,])(\d{3})(\s*[^\d\s.,].*)?$/i;
/**
 * "143.255" bisa berarti 143,255 atau 143 ribu lebih. Gaya angka ditentukan dari sel lain: "12,132,972" / "1,500.25" = gaya
 * Inggris (titik = koma desimal), "1.500.000" / "1.500,25" = gaya Indonesia; bila tidak ada, dari pecahan lain di kolom yang
 * sama (mis. "56.43"). Sel yang ternyata pecahan ditulis ulang menjadi "143.2550" agar terbaca sebagai pecahan.
 */
export function seragamkanAngka(data: string[][]): string[][] {
  const bersih = (c: string) => c.trim().replace(/^rp\.?\s*/i, "").replace(/[\s\u00a0]+/g, "").replace(/^[-(]|[)]$/g, "");
  let en = 0;
  let id = 0;
  const kolom = new Map<number, Set<string>>();
  for (const r of data)
    r.forEach((c, k) => {
      const t = bersih(c ?? "");
      if (!/^\d[\d.,]*$/.test(t)) return;
      const titik = (t.match(/\./g) ?? []).length;
      const koma = (t.match(/,/g) ?? []).length;
      if (titik && koma) {
        if (t.lastIndexOf(".") > t.lastIndexOf(",")) en++;
        else id++;
      } else if (/^\d{1,3}(,\d{3}){2,}$/.test(t)) en++;
      else if (/^\d{1,3}(\.\d{3}){2,}$/.test(t)) id++;
      else {
        const m = /^\d+([.,])(\d+)$/.exec(t);
        if (m && (m[2].length !== 3 || t.startsWith("0"))) kolom.set(k, (kolom.get(k) ?? new Set()).add(m[1]));
      }
    });
  const umum = en > 0 && id === 0 ? "." : id > 0 && en === 0 ? "," : null;
  return data.map((r) =>
    r.map((c, k) => {
      const m = SATU_PEMISAH.exec((c ?? "").trim());
      if (!m) return c;
      const lokal = kolom.get(k);
      const desimal = umum ?? (lokal?.size === 1 ? [...lokal][0] : null);
      return m[2] === desimal ? `${m[1]}${m[2]}${m[3]}0${m[4] ?? ""}` : c;
    }),
  );
}

/** "10 pcs" → 10 · pcs; "5 org x 2 hr" → 10 · org x hr; "2x3" → 6; "12" → 12; teks tanpa angka di depan → null */
export function volumeDari(teks: string): { n: number; satuan: string } | null {
  const t = (teks ?? "").trim().replace(/(\d)\s*[x×*]\s*(?=\d)/gi, "$1 x ");
  if (!t || !/^[-(]?\d/.test(t)) return null;
  let n = 1;
  const satuan: string[] = [];
  for (const bagian of t.split(/\s+[x×*]\s+/i)) {
    const m = bagian.trim().match(/^(\(?-?[\d.,]*\d\)?)\s*(.*)$/);
    if (!m) return null;
    const a = angkaDari(m[1]);
    if (a === null) return null;
    n *= a;
    const s = m[2].trim().replace(/^[.,]\s*/, "");
    if (s) satuan.push(s);
  }
  return { n, satuan: satuan.join(" x ") };
}
const nilaiVolume = (teks: string | undefined) => {
  const t = (teks ?? "").trim();
  if (!t) return null;
  return angkaDari(t) ?? volumeDari(t)?.n ?? null;
};

/** sel tanpa isi berarti: kosong, "-", "Rp -", atau 0 (Excel menampilkan 0 sebagai "-") */
const hampa = (teks: string) => /^(rp\.?)?\s*[-–—]*$/i.test(teks.trim()) || angkaDari(teks) === 0;

/* =====================================================================
   Judul kolom
   ===================================================================== */
const kunciJudul = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9@%#]+/g, " ")
    .trim();

/** Arti kolom menurut teks judulnya; "jumlah?" = judul "Jumlah" yang bisa berarti banyaknya atau total rupiah */
export function peranJudul(teks: string): Peran | "jumlah?" | null {
  const k = kunciJudul(teks ?? "");
  if (!k || /^\d+$/.test(k) || k.length > 40) return null;
  const ada = (...xs: string[]) => xs.some((x) => k.includes(x));
  const awal = (...xs: string[]) => xs.some((x) => k === x || k.startsWith(x + " "));
  if (
    ada("total", "subtotal", "sub total") ||
    (awal("jumlah", "jml", "jlh") && ada("harga", "biaya", "rp", "nilai", "rupiah", "dana")) ||
    awal("nilai", "amount", "line total", "extended price")
  )
    return "total";
  if (awal("harga", "hrg", "biaya satuan", "price", "unit price", "unit cost", "cost", "rate") || k === "@" || ada("harga satuan", "harga per", "harga @", "price per"))
    return "harga";
  if (ada("uraian", "nama barang", "nama item", "nama jasa", "nama pekerjaan")) return "uraian";
  if (awal("spesifikasi", "spek", "spec", "specs", "specification", "merk", "merek", "tipe", "type")) return "spek";
  if (awal("unit kerja")) return null;
  if (awal("satuan", "sat", "unit", "uom")) return "satuan";
  if (
    awal("volume", "vol", "qty", "quantity", "kuantitas", "banyaknya", "banyak", "kebutuhan") ||
    ["jml", "jlh", "jumlah barang", "jumlah unit", "jumlah kebutuhan", "jumlah item", "jumlah volume"].includes(k)
  )
    return "jumlah";
  if (k === "jumlah") return "jumlah?";
  if (awal("keterangan", "ket", "catatan", "note", "notes", "remark", "remarks")) return "ket";
  if ((awal("no", "nomor", "nmr") || k === "#") && k.length <= 9) return "no";
  if (awal("barang", "item", "items", "deskripsi", "description", "komponen", "rincian", "jenis", "pekerjaan", "nama", "produk", "material", "bahan"))
    return "uraian";
  return null;
}

/** Baris berisi judul kolom: tanpa sel angka, ≥ 2 judul dikenali dan setidaknya separuh sel yang terisi */
function barisJudul(r: string[]): boolean {
  const isi = r.map((c) => c.trim()).filter(Boolean);
  if (isi.length < 2 || isi.some((c) => angkaDari(c) !== null || volumeDari(c) !== null)) return false;
  const kenal = isi.filter((c) => peranJudul(c) !== null).length;
  return kenal >= 3 || (kenal >= 2 && kenal * 2 >= isi.length);
}

/** Baris nomor kolom di bawah judul: 1 | 2 | 3 … atau (1) | (2) | 6 = 4 x 5 */
function barisNomorKolom(r: string[]): boolean {
  const isi = r.map((c) => c.trim()).filter(Boolean);
  return isi.length >= 2 && isi.every((c) => /^[([]?\d{1,2}[)\]]?(\s*[=x×*:+/-]\s*[([]?\d{1,2}[)\]]?)*$/i.test(c));
}

/* =====================================================================
   Menebak arti kolom
   ===================================================================== */
interface Statistik {
  isi: number;
  angka: number;
  vol: number;
  teks: number;
  panjang: number;
  nilai: number[];
  bulat: number;
  satuanKenal: number;
  nomor: number;
  unik: number;
}
const SATUAN_KENAL = new Set(
  (
    "pcs pc buah bh unit unt paket pkt set rim lusin box dus dos kardus karton kg gram gr ons liter ltr l ml lembar lbr eksemplar eks " +
    "orang org kegiatan keg bulan bln hari hr oh ok ob oj ot kotak botol btl pak pack roll rol meter mtr m m2 m3 cm batang btg kodi " +
    "tabung galon sak zak karung ekor porsi tahun thn jam sesi kali ls lumpsum lot titik psg pasang stel setel buku bks bungkus biji " +
    "tube kaleng ikat gross tablet strip layanan jasa trip pp kamar malam mobil peserta siswa taruna kelas modul judul lisensi user " +
    "minggu kursi meja pintu lusin keping kpg sachet pouch pail drum can"
  ).split(" "),
);
const NOMOR = /^(\d{1,3}(\.\d{1,3})*[.)]?|[A-Za-z][.)]?|[IVXLC]{1,6}[.)]?)$/;
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)];
};

function statistik(rows: string[][], lebar: number): Statistik[] {
  return Array.from({ length: lebar }, (_, k) => {
    const s: Statistik = { isi: 0, angka: 0, vol: 0, teks: 0, panjang: 0, nilai: [], bulat: 0, satuanKenal: 0, nomor: 0, unik: 0 };
    const beda = new Set<string>();
    let panjang = 0;
    for (const r of rows) {
      const c = (r[k] ?? "").trim();
      if (!c) continue;
      s.isi++;
      beda.add(c.toLowerCase());
      const a = angkaDari(c);
      if (a !== null) {
        s.angka++;
        s.nilai.push(a);
        if (Number.isInteger(a)) s.bulat++;
      } else if (volumeDari(c)?.satuan) s.vol++;
      else if (adaHuruf(c)) {
        s.teks++;
        panjang += c.length;
      }
      if (SATUAN_KENAL.has(c.toLowerCase().replace(/\.$/, ""))) s.satuanKenal++;
      if (NOMOR.test(c)) s.nomor++;
    }
    s.panjang = s.teks ? panjang / s.teks : 0;
    s.unik = beda.size;
    return s;
  });
}

/** Tiga kolom angka dengan jumlah × harga = total pada sebagian besar baris → [jumlah, harga, total] */
function cariTiga(rows: string[][], kolom: number[], stat: Statistik[], peran: Peran[]): [number, number, number] | null {
  let terbaik: [number, number, number] | null = null;
  let skorTerbaik = 0;
  // angka tiap sel dihitung sekali saja (volume "10 pcs" untuk jumlah, angka murni untuk total)
  const vol = new Map(kolom.map((k) => [k, rows.map((r) => nilaiVolume(r[k]))]));
  const murni = new Map(kolom.map((k) => [k, rows.map((r) => angkaDari(r[k] ?? ""))]));
  for (const q of kolom)
    for (const p of kolom) {
      if (p <= q) continue; // pasangan tanpa urutan; urutannya ditentukan di bawah
      const vq = vol.get(q)!;
      const vp = vol.get(p)!;
      for (const t of kolom) {
        if (t === q || t === p) continue;
        const vt = murni.get(t)!;
        let uji = 0;
        let cocok = 0;
        for (let i = 0; i < rows.length; i++) {
          const a = vq[i];
          const b = vp[i];
          const c = vt[i];
          if (a === null || b === null || c === null) continue;
          uji++;
          if (Math.abs(a * b - c) <= Math.max(1, Math.abs(c) * 0.005)) cocok++;
        }
        if (uji && cocok / uji >= 0.6 && cocok > skorTerbaik) {
          skorTerbaik = cocok;
          terbaik = [q, p, t];
        }
      }
    }
  if (!terbaik) return null;
  // jumlah × harga = harga × jumlah: jumlah = kolom yang sudah berjudul volume, yang bersatuan ("10 pcs"),
  // yang nilainya bulat kecil (< 1000) sementara pasangannya tidak, atau yang lebih kiri
  const [a, b, t] = terbaik;
  const kecil = (k: number) => stat[k].bulat >= stat[k].angka * 0.9 && median(stat[k].nilai) < 1000;
  let jumlahDulu = true;
  if (peran[a] === "jumlah" || peran[b] === "harga") jumlahDulu = true;
  else if (peran[b] === "jumlah" || peran[a] === "harga") jumlahDulu = false;
  else if (stat[a].vol !== stat[b].vol) jumlahDulu = stat[a].vol > stat[b].vol;
  else if (kecil(a) !== kecil(b)) jumlahDulu = kecil(a);
  return jumlahDulu ? [a, b, t] : [b, a, t];
}

/** Isi arti kolom yang masih "lewati" (kolom `bebas`) dari isi salinan; mengembalikan true bila hubungan jumlah × harga = total ditemukan */
function tebakDariIsi(rows: string[][], stat: Statistik[], peran: Peran[], bebas: number[]): boolean {
  const ada = (p: Peran) => peran.includes(p);
  const lepas = (k: number) => bebas.includes(k) && peran[k] === "lewati" && stat[k].isi > 0;
  const rasio = (k: number, x: number) => (stat[k].isi ? x / stat[k].isi : 0);
  const kolomAngka = (k: number) => rasio(k, stat[k].angka + stat[k].vol) >= 0.6;
  const kolomTeks = (k: number) => rasio(k, stat[k].teks) >= 0.5;

  // No.: kolom paling kiri berisi nomor urut kecil, di kiri sebuah kolom teks
  if (!ada("no")) {
    const k0 = bebas.find((k) => stat[k].isi > 0);
    if (k0 !== undefined && lepas(k0) && rasio(k0, stat[k0].nomor) >= 0.7 && median(stat[k0].nilai) <= 500) {
      if (stat.some((_, k) => k > k0 && kolomTeks(k))) peran[k0] = "no";
    }
  }
  // Jumlah × harga = total
  const angkaK = stat.map((_, k) => k).filter((k) => (lepas(k) && kolomAngka(k)) || ["jumlah", "harga", "total"].includes(peran[k]));
  let tiga = false;
  const t3 = cariTiga(rows, angkaK, stat, peran);
  if (t3) {
    const [q, p, t] = t3;
    const boleh = (k: number, x: Peran) => peran[k] === x || (lepas(k) && !ada(x));
    if (boleh(q, "jumlah") && boleh(p, "harga") && boleh(t, "total")) {
      peran[q] = "jumlah";
      peran[p] = "harga";
      peran[t] = "total";
      tiga = true;
    }
  }
  const sisa = () =>
    stat
      .map((_, k) => k)
      .filter((k) => lepas(k) && kolomAngka(k))
      .sort((a, b) => median(stat[a].nilai) - median(stat[b].nilai) || a - b);
  if (!ada("jumlah")) {
    const s = sisa();
    const k =
      s.find((k) => stat[k].vol > 0) ??
      s.find((k) => median(stat[k].nilai) < 1000 && stat[k].bulat >= stat[k].angka * 0.9) ??
      (s.length >= 2 && !ada("harga") ? s[0] : undefined);
    if (k !== undefined) peran[k] = "jumlah";
  }
  if (!ada("harga")) {
    const k = sisa()[0];
    if (k !== undefined) peran[k] = "harga";
  }
  if (!ada("total")) {
    const k = sisa()[0];
    if (k !== undefined) peran[k] = "total";
  }

  // Kolom teks
  const posAngka = peran.flatMap((p, k) => (["jumlah", "harga", "total"].includes(p) ? [k] : []));
  const kiriAngka = posAngka.length ? Math.min(...posAngka) : Infinity;
  const teksK = () => stat.map((_, k) => k).filter((k) => lepas(k) && kolomTeks(k));
  if (!ada("uraian")) {
    // kolom teks paling kiri yang isinya cukup panjang (bukan satuan / kode kelompok pendek)
    const calon = teksK().filter((k) => rasio(k, stat[k].satuanKenal) < 0.5);
    const terpanjang = Math.max(0, ...calon.map((k) => stat[k].panjang));
    const k = calon.find((k) => stat[k].panjang >= terpanjang * 0.6);
    if (k !== undefined) peran[k] = "uraian";
  }
  if (!ada("satuan")) {
    const pJumlah = peran.indexOf("jumlah");
    const calon = teksK()
      .filter((k) => rasio(k, stat[k].satuanKenal) >= 0.4 || (stat[k].panjang <= 8 && stat[k].unik / stat[k].isi <= 0.8 && stat[k].isi >= 2))
      .sort((a, b) => Math.abs(a - pJumlah) - Math.abs(b - pJumlah));
    if (calon[0] !== undefined) peran[calon[0]] = "satuan";
  }
  if (!ada("spek")) {
    const pUraian = peran.indexOf("uraian");
    const k = teksK().find((k) => k > pUraian && k < kiriAngka && stat[k].panjang >= 3);
    if (k !== undefined) peran[k] = "spek";
  }
  if (!ada("ket")) {
    const k = teksK().find((k) => k > kiriAngka);
    if (k !== undefined) peran[k] = "ket";
  }
  return tiga;
}

/* =====================================================================
   Tafsir salinan
   ===================================================================== */
export interface Tafsir {
  /** arti tiap kolom salinan */
  peran: Peran[];
  /** teks judul tiap kolom ("" bila tidak ada) */
  judul: string[];
  /** baris judul kolom pertama & terakhir (−1 bila salinan tanpa judul kolom) */
  awalJudul: number;
  akhirJudul: number;
  /** dasar penentuan arti kolom */
  sumber: "judul" | "posisi" | "isi";
  /** arti kolom belum meyakinkan (mis. kolom uraian tidak ditemukan) → sebaiknya diperiksa pengguna */
  ragu: boolean;
}

/**
 * Tentukan arti kolom salinan. `posisi` = indeks kolom tabel aplikasi (URUTAN_TABEL) tempat menempel; dipakai bila
 * salinan tanpa judul kolom dan isinya cocok dengan urutan kolom aplikasi (perilaku tempel Excel biasa).
 */
export function tafsirTabel(data: string[][], opsi: { posisi?: number } = {}): Tafsir {
  const lebar = Math.max(0, ...data.map((r) => r.length));
  const judul: string[] = Array(lebar).fill("");
  const peran: Peran[] = Array(lebar).fill("lewati");

  // Judul kolom (boleh dua baris) di 20 baris pertama, lalu baris nomor kolom
  let awalJudul = data.slice(0, 20).findIndex(barisJudul);
  let akhirJudul = awalJudul;
  if (awalJudul >= 0) {
    const bawah = data[awalJudul + 1];
    if (bawah && !barisNomorKolom(bawah)) {
      const isi = bawah.map((c) => c.trim()).filter(Boolean);
      // judul baris kedua mengisi kolom yang belum berjudul (mis. "Harga" → "Satuan | Jumlah"); baris kelompok "B | PEKERJAAN …" bukan judul
      const mengisi = bawah.some((c, k) => peranJudul(c) !== null && peranJudul(data[awalJudul][k] ?? "") === null);
      if (isi.length && isi.every((c) => angkaDari(c) === null) && mengisi) akhirJudul = awalJudul + 1;
    }
    for (let i = awalJudul; i <= akhirJudul; i++)
      data[i].forEach((c, k) => {
        const t = c.replace(/\s+/g, " ").trim();
        if (!t || angkaDari(t) !== null) return;
        if (!judul[k] || (peranJudul(judul[k]) === null && peranJudul(t) !== null)) judul[k] = t;
      });
    if (data[akhirJudul + 1] && barisNomorKolom(data[akhirJudul + 1])) akhirJudul++;
  } else awalJudul = akhirJudul = -1;

  // Baris data untuk statistik: sesudah judul, bukan baris kosong/ringkasan/judul berulang
  const rows = data
    .slice(akhirJudul + 1)
    .filter((r) => r.some((c) => c.trim()) && !barisJudul(r) && !RINGKASAN.test(teksPertama(r)))
    .slice(0, 500); // cukup untuk menebak; salinan sangat panjang tetap diproses seluruhnya
  const stat = statistik(rows, lebar);
  const semua = Array.from({ length: lebar }, (_, k) => k);

  let sumber: Tafsir["sumber"] = "isi";
  let tiga = false;
  if (awalJudul >= 0) {
    sumber = "judul";
    const mentah = judul.map((j) => (j ? peranJudul(j) : null));
    const sudah = (p: Peran) => mentah.includes(p);
    mentah.forEach((p, k) => {
      if (p === "jumlah?") {
        // "Jumlah" = total rupiah bila ada kolom banyaknya (Volume/Qty), = banyaknya bila ada kolom total
        if (sudah("jumlah")) mentah[k] = "total";
        else if (sudah("total")) mentah[k] = "jumlah";
        else {
          const s = stat[k];
          const lain = mentah.some((x, m) => m !== k && x === "harga");
          mentah[k] = s.isi && median(s.nilai) < 1000 && s.bulat >= s.angka * 0.9 && lain ? "jumlah" : lain ? "total" : "jumlah";
        }
      }
    });
    // satu kolom per arti, kecuali volume (dikalikan), satuan & keterangan (digabung)
    const dipakai = new Set<Peran>();
    mentah.forEach((p, k) => {
      if (!p || p === "jumlah?") return;
      if (dipakai.has(p) && !["jumlah", "satuan", "ket"].includes(p)) {
        if (p === "uraian" && !dipakai.has("spek")) {
          peran[k] = "spek";
          dipakai.add("spek");
        }
        return;
      }
      peran[k] = p;
      dipakai.add(p);
    });
    const bebas = semua.filter((k) => !mentah[k] && stat[k].isi > 0);
    if (bebas.length) tiga = tebakDariIsi(rows, stat, peran, bebas);
  } else if (opsi.posisi !== undefined && opsi.posisi >= 0 && cocokPosisi(stat, opsi.posisi)) {
    sumber = "posisi";
    semua.forEach((k) => (peran[k] = URUTAN_TABEL[opsi.posisi! + k] ?? "lewati"));
  } else tiga = tebakDariIsi(rows, stat, peran, semua);

  const jumlahAngka = peran.filter((p) => p === "jumlah" || p === "harga" || p === "total").length;
  const ragu =
    sumber !== "posisi" &&
    (!peran.includes("uraian") ||
      (sumber === "isi" && (jumlahAngka === 0 || (!tiga && stat.filter((s) => s.isi && (s.angka + s.vol) / s.isi >= 0.6).length >= 3))));
  return { peran, judul, awalJudul, akhirJudul, sumber, ragu };
}

/** Salinan tanpa judul cocok dengan urutan kolom aplikasi mulai dari kolom `posisi`? */
function cocokPosisi(stat: Statistik[], posisi: number): boolean {
  return stat.every((s, k) => {
    if (!s.isi) return true;
    const p = URUTAN_TABEL[posisi + k];
    if (!p) return false;
    const angka = (s.angka + s.vol) / s.isi;
    if (p === "jumlah") return angka >= 0.6;
    if (p === "harga" || p === "total") return s.angka / s.isi >= 0.6;
    if (p === "no") return s.nomor / s.isi >= 0.6;
    return angka <= 0.5;
  });
}

/* =====================================================================
   Jenis tiap baris
   ===================================================================== */
const RINGKASAN = /^(sub\s*-?\s*total|total|jumlah|grand\s*total|ppn|pph|pajak|terbilang|dibulatkan|pembulatan)\b/i;
const KODE_AKUN = /^(\d{6}|\d{3,4}(\.[A-Z0-9]{2,4}){1,6})\b/;
const NOMOR_KELOMPOK = /^([A-Za-z]|[IVXLC]{1,6})$/;
const HURUF_BESAR = (s: string) => adaHuruf(s) && s === s.toUpperCase();
/** Teks pertama di baris (bukan angka) — label baris ringkasan sering ada di kolom mana saja */
function teksPertama(r: string[]): string {
  for (const c of r) {
    const t = c.trim();
    if (t && angkaDari(t) === null && adaHuruf(t)) return barisTeks(t)[0] ?? "";
  }
  return "";
}

export interface Golongan {
  jenis: JenisBaris[];
  /** alasan baris dilewati */
  alasan: string[];
  /** salinan memuat baris PPN */
  adaPpn: boolean;
}

/**
 * Golongkan tiap baris: barang, spesifikasi (milik barang di atasnya), atau dilewati. `paksa` = pilihan pengguna per baris.
 * `opsi.tanpaSpek`: tabel tujuan tanpa baris spesifikasi — baris yang biasanya menjadi spesifikasi ("- …", baris tanpa angka
 * tepat di bawah barang) menjadi barang tersendiri.
 * `opsi.judul`: tabel tujuan punya baris judul — baris kelompok (tanpa volume, satuan, dan harga) menjadi judul, bukan dilewati.
 */
export function golongkan(
  data: string[][],
  t: Pick<Tafsir, "peran" | "awalJudul" | "akhirJudul">,
  paksa: Record<number, JenisBaris> = {},
  opsi: { tanpaSpek?: boolean; judul?: boolean } = {},
): Golongan {
  const kolom = (p: Peran) => t.peran.flatMap((x, k) => (x === p ? [k] : []));
  const K = { no: kolom("no"), uraian: kolom("uraian"), spek: kolom("spek"), jumlah: kolom("jumlah"), satuan: kolom("satuan"), harga: kolom("harga"), total: kolom("total") };
  const adaKolomAngka = K.jumlah.length + K.satuan.length + K.harga.length > 0;
  const nilai = (r: string[], ks: number[]) => ks.map((k) => (r[k] ?? "").trim()).filter(Boolean);
  const semuaNo = data.map((r) => (nilai(r, K.no)[0] ?? "").replace(/[.)]$/, ""));
  const jenis: JenisBaris[] = [];
  const alasan: string[] = [];
  /** baris yang memuat volume, satuan, atau harga (sel "-" dan 0 dianggap kosong) */
  const berangka = data.map(
    (r, i) =>
      i > t.akhirJudul &&
      (nilai(r, K.jumlah).some((v) => (nilaiVolume(v) ?? 0) !== 0) || nilai(r, K.satuan).some((v) => !hampa(v)) || nilai(r, K.harga).some((v) => (angkaDari(v) ?? 0) !== 0)),
  );
  const adaBerangka = berangka.some((x, i) => x && !barisJudul(data[i]));
  let adaPpn = false;
  let sebelum: JenisBaris | null = null;

  /** baris tanpa nomor tepat di bawah barang: judul bila berhuruf besar semua (barangnya tidak) atau nomor barang sesudahnya mulai lagi */
  const judulTanpaNomor = (i: number, ur: string) => {
    const barang = data.filter((_, m) => berangka[m]).map((r) => nilai(r, K.uraian).join(" "));
    if (HURUF_BESAR(ur) && barang.filter(HURUF_BESAR).length * 2 < barang.length) return true;
    const n = data.findIndex((_, m) => m > i && berangka[m]);
    const atas = data.slice(0, i).findLastIndex((_, m) => berangka[m]);
    const [a, b] = [atas, n].map((m) => (m >= 0 && /^\d+$/.test(semuaNo[m]) ? Number(semuaNo[m]) : null));
    return a !== null && b !== null && b > 0 && b <= a;
  };

  data.forEach((r, i) => {
    let j: JenisBaris = "lewati";
    let a = "";
    const kosong = !r.some((c) => c.trim());
    if (t.awalJudul >= 0 && i < t.awalJudul) a = "judul dokumen";
    else if (t.awalJudul >= 0 && i <= t.akhirJudul) a = "judul kolom";
    else if (kosong) a = "kosong";
    else if (barisJudul(r)) a = "judul kolom";
    else {
      const urBaris = barisTeks(nilai(r, K.uraian).join("\n"));
      const ur = urBaris[0] ?? "";
      const sp = nilai(r, K.spek).join("\n");
      const jv = nilai(r, K.jumlah);
      const hv = nilai(r, K.harga);
      const adaJ = jv.some((v) => (nilaiVolume(v) ?? 0) !== 0);
      const adaS = nilai(r, K.satuan).some((v) => !hampa(v));
      const adaH = hv.some((v) => (angkaDari(v) ?? 0) !== 0);
      const no = nilai(r, K.no)[0]?.replace(/[.)]$/, "") ?? "";
      const label = ur || teksPertama(r);
      if (RINGKASAN.test(label) && !adaS && !adaJ) {
        a = "jumlah / total";
        if (/^ppn/i.test(label)) adaPpn = true;
      } else if (!K.uraian.length) {
        // tempel kolom tanpa uraian (mis. satu kolom Jumlah): tiap baris berisi = satu barang
        const judulAngka = [...jv, ...hv].some((v) => adaHuruf(v) && !/\d/.test(v));
        const berisi = t.peran.some((p, k) => p !== "lewati" && p !== "no" && (r[k] ?? "").trim());
        if (judulAngka) a = "judul kolom";
        else if (berisi) j = "barang";
        else a = "kosong";
      } else if (!ur) {
        if (sp && (sebelum === "barang" || sebelum === "spek")) j = "spek";
        else if (opsi.judul && adaBerangka && !berangka[i] && adaHuruf(no) && no.length > 3) j = "judul"; // judul ditulis di kolom No.
        else a = "tanpa uraian";
      } else if (adaJ || adaS || adaH) j = "barang";
      else if (POIN.test(ur)) j = "spek";
      else if (KODE_AKUN.test(ur)) a = "kode akun / kelompok";
      else if (!adaKolomAngka) {
        if (no && NOMOR_KELOMPOK.test(no)) a = "kelompok";
        else j = "barang";
      } else if (opsi.judul && adaBerangka && (no || (sebelum !== "barang" && sebelum !== "spek" ? t.awalJudul >= 0 : judulTanpaNomor(i, ur)))) {
        j = "judul";
      } else if (no) {
        // baris bernomor tanpa angka: kelompok (A, B, I, II, atau "1" yang punya anak "1.1"), selain itu barang yang belum berharga
        const punyaAnak = semuaNo.some((x, m) => m > i && x.startsWith(no + "."));
        if (NOMOR_KELOMPOK.test(no) || punyaAnak) a = "kelompok";
        else j = "barang";
      } else if (nilai(r, K.total).some((v) => angkaDari(v) !== null)) a = "kelompok / subjumlah";
      else if (sebelum === "barang" || sebelum === "spek") j = "spek";
      else a = "judul / kelompok";
    }
    if (paksa[i] !== undefined && !kosong) j = paksa[i];
    jenis.push(j);
    alasan.push(j === "lewati" ? a || "dipilih untuk dilewati" : "");
    if (!kosong) sebelum = j;
  });
  if (opsi.tanpaSpek) jenis.forEach((j, i) => j === "spek" && (jenis[i] = "barang"));
  // judul tanpa barang sesudahnya (mis. tempat & tanda tangan di bawah tabel) bukan judul kelompok
  const akhir = jenis.lastIndexOf("barang");
  jenis.forEach((j, i) => {
    if (j !== "judul" || i < akhir || paksa[i] === "judul") return;
    jenis[i] = "lewati";
    alasan[i] = "di luar tabel";
  });
  return { jenis, alasan, adaPpn };
}

/** Jumlah (sebelum PPN) yang tertulis di bawah tabel berkas, untuk dibandingkan dengan hitungan aplikasi; null bila tidak ada */
export function jumlahTertulis(data: string[][], peran: Peran[], jenis: JenisBaris[]): number | null {
  const akhir = jenis.lastIndexOf("barang");
  const kolom = peran.flatMap((p, k) => (p === "total" ? [k] : []));
  for (let i = akhir + 1; i < data.length; i++) {
    if (!/^(total|jumlah|grand)/i.test(teksPertama(data[i]))) continue;
    const sel = kolom.length ? kolom.map((k) => data[i][k] ?? "") : data[i];
    const n = sel.map(angkaDari).find((x) => x !== null && x > 0);
    if (n) return n;
  }
  return null;
}

/* =====================================================================
   Susun barang
   ===================================================================== */
export type KodeCatatan = "hargaDariTotal" | "jumlahBulat" | "jumlahLengkap" | "hargaBulat" | "totalBeda";
export interface BarangTempel {
  /** indeks baris salinan */
  baris: number;
  uraian: string;
  /** baris judul kelompok (tanpa jumlah & harga) */
  judul?: boolean;
  spek: string[];
  /** angka sebagai teks, pecahan memakai titik: "3", "143.255" ("" bila tidak ada) */
  jumlah: string;
  satuan: string;
  harga: string;
  ket: string;
  /** catatan untuk pengguna, mis. harga satuan dihitung dari total ÷ jumlah */
  catatan: { kode: KodeCatatan; teks: string }[];
}
export type Cakupan = Record<"uraian" | "spek" | "jumlah" | "satuan" | "harga" | "ket", boolean>;
export interface Susunan {
  barang: BarangTempel[];
  /** spesifikasi sebelum barang pertama (milik barang di atas bagian yang disalin) */
  spekAwal: string[];
  /** isian yang dimuat salinan — isian lain pada baris yang ditimpa tidak diubah */
  cakup: Cakupan;
}

const formatAngka = (n: number) => String(bulatkan(n, 6)).replace(".", ",");
/**
 * Volume di berkas sering tampil dibulatkan ("143.26") padahal jumlahnya dihitung dari angka lengkap (143,255).
 * Bila jumlah di berkas hanya cocok dengan angka lengkap yang membulat ke angka tampilan itu, angka lengkapnya dipakai.
 */
function volumeLengkap(teks: string, n: number, harga: number, total: number): number | null {
  const p = /[.,](\d{1,3})\D*$/.exec(teks.trim().replace(/^(.*[.,]\d{3})0$/, "$1"))?.[1].length ?? 0;
  if (!p || harga <= 0) return null;
  const cocok = (v: number) => Math.abs(v * harga - total) <= 1 + v / 2; // harga pun bisa tampil dibulatkan ke rupiah
  if (cocok(n) || Math.abs(total / harga - n) > 0.5 * 10 ** -p + 1e-9) return null;
  for (let d = p + 1; d <= DESIMAL_VOLUME; d++) {
    const v = bulatkan(total / harga, d);
    if (cocok(v)) return v;
  }
  return bulatkan(total / harga, DESIMAL_VOLUME);
}
const formatRp = (n: number) => "Rp" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * Susun barang dari baris-baris salinan. `opsi.gabungSpek`: tabel tujuan tanpa baris spesifikasi — spesifikasi sebaris
 * (kolom Spesifikasi, baris kedua dst. sel uraian berbaris banyak) digabung ke uraian dengan ", ", dan baris spesifikasi
 * menjadi barang tersendiri.
 */
export function susunBarang(data: string[][], peran: Peran[], jenis: JenisBaris[], opsi: { gabungSpek?: boolean } = {}): Susunan {
  const kolom = (p: Peran) => peran.flatMap((x, k) => (x === p ? [k] : []));
  const K = { no: kolom("no"), uraian: kolom("uraian"), spek: kolom("spek"), jumlah: kolom("jumlah"), satuan: kolom("satuan"), harga: kolom("harga"), total: kolom("total"), ket: kolom("ket") };
  const nilai = (r: string[], ks: number[]) => ks.map((k) => (r[k] ?? "").trim()).filter(Boolean);
  const barang: BarangTempel[] = [];
  const spekAwal: string[] = [];
  const angkaPertama = (xs: string[]) => {
    for (const x of xs) {
      const n = angkaDari(x);
      if (n !== null) return n;
    }
    return null;
  };

  data.forEach((r, i) => {
    if (jenis[i] === "judul") {
      const no = nilai(r, K.no)[0] ?? "";
      const teks = satuBaris(barisTeks(nilai(r, K.uraian).join("\n")).map(tanpaPoin).join(" "));
      // nomor asli ditulis di depan judul ("B. PEKERJAAN …"); 0 dan "-" bukan nomor
      const nomor = teks && !hampa(no) && NOMOR.test(no) && !/^\S{1,8}[.)]\s/.test(teks) ? `${no.replace(/[.)]$/, "")}. ` : "";
      barang.push({ baris: i, uraian: nomor + (teks || no || teksPertama(r)), judul: true, spek: [], jumlah: "", satuan: "", harga: "", ket: satuBaris(nilai(r, K.ket).join("; ")), catatan: [] });
    } else if (jenis[i] === "barang") {
      const ur = barisTeks(nilai(r, K.uraian).join("\n")).map(tanpaPoin).filter(Boolean);
      const b: BarangTempel = { baris: i, uraian: ur[0] ?? "", spek: [], jumlah: "", satuan: "", harga: "", ket: "", catatan: [] };
      b.spek = [...ur.slice(1), ...barisTeks(nilai(r, K.spek).join("\n")).map(tanpaPoin)].filter(Boolean);
      // jumlah: hasil kali semua kolom volume; satuan dari kolom satuan atau dari "10 pcs"
      const vol = nilai(r, K.jumlah)
        .map((v) => volumeDari(v))
        .filter((v): v is { n: number; satuan: string } => v !== null);
      let n: number | null = vol.length ? vol.reduce((s, v) => s * v.n, 1) : null;
      // harga satuan; bila tidak ada, dari total ÷ jumlah
      let h = angkaPertama(nilai(r, K.harga));
      const t = angkaPertama(nilai(r, K.total));
      const lengkap = n && h && t && vol.length === 1 ? volumeLengkap(nilai(r, K.jumlah).find((v) => volumeDari(v)) ?? "", n, h, t) : null;
      if (n !== null && lengkap !== null) {
        b.catatan.push({ kode: "jumlahLengkap", teks: `volume ${formatAngka(n)} adalah pembulatan dari ${formatAngka(lengkap)}` });
        n = lengkap;
      } else if (n !== null && Math.abs(bulatkan(n, DESIMAL_VOLUME) - n) > 1e-9) {
        b.catatan.push({ kode: "jumlahBulat", teks: `volume ${formatAngka(n)} dibulatkan ke ${DESIMAL_VOLUME} angka di belakang koma` });
        n = bulatkan(n, DESIMAL_VOLUME);
      }
      if (n !== null && n > 0) b.jumlah = String(n);
      b.satuan =
        satuBaris(
          nilai(r, K.satuan)
            .filter((v) => !hampa(v))
            .join(" x "),
        ) || vol.map((v) => v.satuan).filter(Boolean).join(" x ");
      if (!h && t && n) {
        h = t / n;
        b.catatan.push({ kode: "hargaDariTotal", teks: "harga satuan dihitung dari total ÷ jumlah" });
      }
      if (h !== null) {
        const bulat = bulatkan(h, DESIMAL_HARGA);
        if (Math.abs(bulat - h) > 1e-6 && !b.catatan.some((c) => c.kode === "hargaDariTotal"))
          b.catatan.push({ kode: "hargaBulat", teks: `harga ${formatAngka(h)} dibulatkan ke ${DESIMAL_HARGA} angka di belakang koma` });
        if (bulat > 0) b.harga = String(bulat);
        if (t && n && K.harga.length && Math.abs(nilaiBaris(n, bulat) - t) > Math.max(1, Math.abs(t) * 0.005))
          b.catatan.push({ kode: "totalBeda", teks: `total di salinan ${formatRp(t)} tidak sama dengan jumlah × harga` });
      }
      b.ket = satuBaris(nilai(r, K.ket).join("; "));
      barang.push(b);
    } else if (jenis[i] === "spek") {
      const teks = [...barisTeks(nilai(r, K.uraian).join("\n")), ...barisTeks(nilai(r, K.spek).join("\n"))].map(tanpaPoin).filter(Boolean);
      if (opsi.gabungSpek) {
        if (teks.length) barang.push({ baris: i, uraian: teks.join(", "), spek: [], jumlah: "", satuan: "", harga: "", ket: "", catatan: [] });
      } else (barang.length ? barang[barang.length - 1].spek : spekAwal).push(...teks);
    }
  });
  if (opsi.gabungSpek)
    barang.forEach((b) => {
      if (b.spek.length) b.uraian = [b.uraian, ...b.spek].filter(Boolean).join(", ");
      b.spek = [];
    });

  const cakup: Cakupan = {
    uraian: K.uraian.length > 0 || (!!opsi.gabungSpek && K.spek.length > 0),
    spek: !opsi.gabungSpek && (K.spek.length > 0 || spekAwal.length > 0 || barang.some((b) => b.spek.length > 0)),
    jumlah: K.jumlah.length > 0,
    satuan: K.satuan.length > 0 || barang.some((b) => b.satuan),
    harga: K.harga.length > 0 || (K.total.length > 0 && K.jumlah.length > 0),
    ket: K.ket.length > 0,
  };
  return { barang, spekAwal, cakup };
}

/* =====================================================================
   Pencocokan nama (nota pembelian) & salin ke Excel
   ===================================================================== */
const normNama = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Cocokkan baris salinan ke barang paket menurut nama: sama persis dulu, lalu salah satu memuat yang lain.
 * Hasil: indeks barang untuk tiap baris salinan (null bila tidak ada yang cocok).
 */
export function cocokkanNama(namaBarang: string[], namaSalinan: string[]): (number | null)[] {
  const nb = namaBarang.map(normNama);
  const dipakai = new Set<number>();
  const hasil: (number | null)[] = namaSalinan.map(() => null);
  const cari = (uji: (a: string, b: string) => boolean) =>
    namaSalinan.forEach((s, i) => {
      if (hasil[i] !== null) return;
      const ns = normNama(s);
      if (!ns) return;
      const k = nb.findIndex((b, m) => !dipakai.has(m) && uji(b, ns));
      if (k >= 0) {
        hasil[i] = k;
        dipakai.add(k);
      }
    });
  cari((a, b) => a === b);
  cari((a, b) => Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)));
  return hasil;
}

/** Baris barang → teks bertab untuk ditempel di Excel (angka tanpa titik ribuan agar terbaca sebagai angka) */
export function tsvBarang(
  rows: { uraian: string; judul?: boolean; spek: string[]; jumlah: number; satuan: string; harga: number; ket?: string }[],
  opsi: { ppn?: boolean; judulHarga?: string; ket?: boolean } = {},
): string {
  const sel = (s: string | number) => {
    const t = String(s);
    return /["\t\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const ket = opsi.ket ?? true;
  const kepala = ["No.", "Uraian", "Jumlah", "Satuan", opsi.judulHarga ?? "Harga Satuan (Rp)", "Total Jumlah (Rp)", ...(ket ? ["Ket"] : [])];
  const kosong = (n: number) => Array(n).fill("");
  const baris: (string | number)[][] = [kepala];
  let jumlah = 0;
  const nomor = nomorItem(rows);
  rows.forEach((x, i) => {
    if (x.judul) return void baris.push([nomor[i], pisahJudul(x.uraian).teks, "", "", "", "", ...(ket ? [x.ket ?? ""] : [])]);
    const nilai = nilaiBaris(x.jumlah, x.harga);
    jumlah += nilai;
    baris.push([nomor[i], x.uraian, teksAngka(x.jumlah), x.satuan, teksAngka(x.harga), nilai, ...(ket ? [x.ket ?? ""] : [])]);
    x.spek.forEach((s) => baris.push(["", `- ${s}`, ...kosong(kepala.length - 2)]));
  });
  const ppn = opsi.ppn ? hitungPpn(jumlah) : 0;
  const ringkas = (label: string, n: number) => ["", label, "", "", "", n, ...(ket ? [""] : [])];
  baris.push(ringkas("JUMLAH", jumlah));
  if (opsi.ppn) baris.push(ringkas("PPN 11%", ppn));
  baris.push(ringkas("TOTAL JUMLAH", jumlah + ppn));
  return baris.map((r) => r.map(sel).join("\t")).join("\n") + "\n";
}
