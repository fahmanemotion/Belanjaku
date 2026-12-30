/**
 * PEMBAGI LEMBAR A4 untuk dokumen cetak (menu Kwitansi & Kontrak)
 * ---------------------------------------------------------------
 * Satu dokumen = satu <section class="dok-hal">. Dokumen yang lebih panjang dari satu kertas dibagi menjadi beberapa
 * lembar A4, sehingga pratinjau di layar sama dengan hasil cetaknya:
 *  - Kop surat (.dok-kop) dan kaki halaman (.dok-kaki) hanya ada di lembar pertama; kakinya selalu di dasar kertas.
 *  - Tabel dibelah antarbaris dan judul kolomnya diulang di lembar berikutnya.
 *  - Yang tidak dipisah: baris judul kelompok dari barang pertamanya, spesifikasi dari barangnya, baris jumlah dari
 *    barang terakhirnya, dan tanda tangan dari isi di atasnya (lihat bolehPutus).
 *  - Judul bagian tidak ditinggal sendirian di dasar lembar.
 *  - Kotak paraf (.kt-paraf, syarat umum SPK) ada di akhir setiap lembar.
 *  - Dokumen .kt-padat memakai huruf ukuran biasa bila muat satu lembar; bila tidak, hurufnya dirapatkan.
 * Isi dokumennya tetap disusun React (CetakPengadaan & CetakKontrak); di sini hanya disalin dan dibagi.
 */

/** ruang kosong yang disisakan di dasar lembar (mm), untuk selisih kecil lebar huruf antara layar dan printer */
const LONGGAR_MM = 4;
const PX_PER_MM = 96 / 25.4;
/** spesifikasi sampai sekian baris tidak dipisah dari barangnya */
const SPEK_MENYATU = 8;

const TTD = ".ttd-dua, .ttd-kanan, .ttd-tengah";
const elemen = (n: Node | null | undefined): n is Element => n?.nodeType === 1;
const cocok = (n: Node | null | undefined, pilih: string) => elemen(n) && n.matches(pilih);
/** isi yang tercetak; spasi antarelemen dan komentar dilewati */
const anakIsi = (n: Node) => [...n.childNodes].filter((x) => elemen(x) || (x.nodeType === 3 && !!x.textContent?.trim()));

/** Boleh berganti lembar tepat sebelum anak ke-j? */
function bolehPutus(anak: Node[], j: number): boolean {
  const ini = anak[j];
  const lalu = anak[j - 1];
  if (cocok(ini, `${TTD}, .baris-total, .baris-tipis, .baris-kosong, .blok-akhir, .kt-paraf`)) return false;
  if (elemen(ini) && ini.localName === "tr" && ini.querySelector(".ttd-blok")) return false;
  // nomor butir & sel tabel bersebelahan, bukan berurutan ke bawah
  if (cocok(ini.parentNode, "li, tr")) return false;
  // kalimat pengantar menyatu dengan tabel / daftar sesudahnya; judul bagian menyatu dengan isinya
  if (cocok(ini, "table, ol, ul, .kt-menjorok") && (lalu.nodeType === 3 || cocok(lalu, "p, b, u, br"))) return false;
  if (cocok(lalu, ".judul-bagian")) return false;
  if (cocok(ini, ".baris-spek")) {
    // spesifikasi menyatu dengan barangnya, kecuali daftarnya panjang
    let a = j;
    let b = j;
    while (cocok(anak[a - 1], ".baris-spek")) a--;
    while (cocok(anak[b + 1], ".baris-spek")) b++;
    if (b - a < SPEK_MENYATU || j - a < 2) return false;
  }
  // judul kelompok, judul pasal, baris jumlah, dan baris jarak pembuka tabel tidak ditinggal sendirian
  if (cocok(lalu, ".baris-judul, .baris-total, .blok-jarak:not(.blok-akhir), .baris-kosong, p.tebal")) return false;
  // sel yang digabung ke bawah (rowspan) tetap utuh
  for (let i = Math.max(0, j - 6); i < j; i++) {
    const x = anak[i];
    if (elemen(x) && x.localName === "tr" && [...x.children].some((s) => i + (s as HTMLTableCellElement).rowSpan > j)) return false;
  }
  return true;
}

/** Bisa dibuka dan dibagi isinya; selain ini dipindahkan utuh */
function bisaDibagi(n: Node): n is HTMLElement {
  if (!elemen(n) || n.matches(TTD) || n.matches(".dok-kv:not(.kt-ldp, .kt-resume)")) return false;
  if (n.matches("table, tbody, ol, ul")) return true;
  return n.matches("div, td, li, tr") && !!n.querySelector("table, ol, ul");
}

/** Salinan kosong satu wadah; tabel membawa lebar kolom & judul kolomnya */
function rangka(asal: Element): Element {
  const salin = asal.cloneNode(false) as Element;
  if (asal.localName === "table") for (const x of asal.children) if (x.matches("colgroup, thead")) salin.append(x.cloneNode(true));
  return salin;
}

const isiWadah = (n: Node) => anakIsi(n).filter((x) => !cocok(x, "colgroup, thead"));

/** Bagian terkecil yang harus ada bila satu wadah mulai dicetak di lembar ini (mis. judul kolom + barang pertama) */
function awalan(n: Node): Node {
  if (!bisaDibagi(n)) return n.cloneNode(true);
  const salin = rangka(n);
  const anak = isiWadah(n);
  let j = 1;
  while (j < anak.length && !bolehPutus(anak, j)) j++;
  anak.slice(0, j).forEach((x, i) => salin.append(i === j - 1 ? awalan(x) : x.cloneNode(true)));
  return salin;
}

interface Wadah {
  asal: Element;
  tujuan: Element;
  /** anak yang sedang dibuka, untuk mengisi kolom di sebelah kirinya pada lembar lanjutan (butir bernomor, sel tabel) */
  dibuka?: Element;
}

function bagiDokumen(asal: HTMLElement, tempat: HTMLElement): HTMLElement[] {
  const hasil: HTMLElement[] = [];
  let lembar: HTMLElement;
  let kaki: Element | null = null;
  let batas = 0;
  let isiLembar: Node[] = [];
  const tumpukan: Wadah[] = [];
  const paraf = asal.querySelector<HTMLElement>(".kt-paraf");
  /** ruang kotak paraf di setiap lembar, termasuk jarak di atasnya */
  const ruangParaf = paraf ? paraf.getBoundingClientRect().height + parseFloat(getComputedStyle(paraf).marginTop) : 0;

  const mulaiLembar = () => {
    lembar = asal.cloneNode(false) as HTMLElement;
    lembar.classList.add("lembar");
    tempat.append(lembar);
    batas = parseFloat(getComputedStyle(lembar).minHeight) - LONGGAR_MM * PX_PER_MM;
    // tinggi sebenarnya diukur tanpa tinggi minimum kertas
    lembar.style.minHeight = "0";
    isiLembar = [];
    if (!hasil.length) for (const x of asal.children) if (x.matches(".dok-kop, .dok-kaki")) lembar.append(x.cloneNode(true));
    kaki = lembar.querySelector(":scope > .dok-kaki");
    hasil.push(lembar);
  };
  const muat = () => lembar.getBoundingClientRect().height + (ruangParaf && !lembar.querySelector(".kt-paraf") ? ruangParaf : 0) <= batas;
  const adaIsi = () => isiLembar.some((n) => lembar.contains(n));
  const taruh = (wadah: Element, n: Node) => (wadah === lembar && kaki ? lembar.insertBefore(n, kaki) : wadah.appendChild(n));
  const pasang = (wadah: Element, n: Node) => {
    isiLembar.push(n);
    taruh(wadah, n);
  };

  /** Lanjut ke lembar baru dengan wadah yang sama; wadah yang belum terisi tidak ditinggal di lembar lama */
  const lembarBaru = () => {
    for (let i = tumpukan.length - 1; i > 0; i--) {
      const { tujuan } = tumpukan[i];
      if (isiLembar.some((n) => tujuan.contains(n))) tujuan.classList.add("putus");
      else tujuan.remove();
    }
    mulaiLembar();
    tumpukan.forEach((w, i) => {
      if (i === 0) return void (w.tujuan = lembar);
      const induk = tumpukan[i - 1];
      w.tujuan = rangka(w.asal);
      if (induk.asal.matches("li, tr"))
        for (const x of induk.asal.children) {
          if (x === w.asal) break;
          induk.tujuan.append(x.cloneNode(false));
        }
      taruh(induk.tujuan, w.tujuan);
    });
  };

  /** Ekor wadah yang sudah terpasang (baris jumlah + barang terakhir, atau butir terakhir), untuk menemani tanda tangan */
  const ambilEkor = (klon: Element): Element | null => {
    const badan = klon.localName === "table" ? (klon as HTMLTableElement).tBodies[0] : klon.matches("ol, ul") ? klon : null;
    if (!badan) return null;
    const anak = [...badan.children];
    let j = anak.length - 1;
    while (j > 0 && !bolehPutus(anak, j)) j--;
    if (j < 1) {
      // terlalu pendek untuk dibelah: pindah utuh, asalkan lembar lamanya tidak menjadi kosong
      klon.remove();
      if (adaIsi()) return klon;
      taruh(lembar, klon);
      return null;
    }
    const ekor = rangka(klon);
    const badanEkor = badan === klon ? ekor : ekor.appendChild(badan.cloneNode(false) as Element);
    badanEkor.append(...anak.slice(j));
    klon.classList.add("putus");
    return ekor;
  };

  let terakhirDitahan: Node | null = null;
  const tuang = (anak: Node[]) => {
    const w = tumpukan[tumpukan.length - 1];
    const klon: Node[] = [];
    let i = 0;
    /** anak pertama yang ada di lembar ini */
    let awal = 0;
    while (i < anak.length) {
      // pasang sebanyak yang muat sekaligus; berhenti di wadah besar yang harus dibuka
      const sisa = anak.slice(i).map((n) => n.cloneNode(true));
      sisa.forEach((n) => taruh(w.tujuan, n));
      let bawah = 0;
      let atas = sisa.length;
      if (muat()) bawah = atas;
      else {
        atas--;
        let terpasang = sisa.length;
        while (bawah < atas) {
          const tengah = Math.ceil((bawah + atas) / 2);
          for (; terpasang > tengah; terpasang--) sisa[terpasang - 1].parentNode?.removeChild(sisa[terpasang - 1]);
          for (; terpasang < tengah; terpasang++) taruh(w.tujuan, sisa[terpasang]);
          if (muat()) bawah = tengah;
          else atas = tengah - 1;
        }
        for (; terpasang > bawah; terpasang--) sisa[terpasang - 1].parentNode?.removeChild(sisa[terpasang - 1]);
        for (; terpasang < bawah; terpasang++) taruh(w.tujuan, sisa[terpasang]);
      }
      for (let k = 0; k < bawah; k++) {
        klon[i + k] = sisa[k];
        isiLembar.push(sisa[k]);
      }
      i += bawah;
      if (i >= anak.length) return;

      const n = anak[i];
      const segar = !adaIsi();
      const mulaiDiSini = () => {
        const coba = awalan(n);
        taruh(w.tujuan, coba);
        const cukup = muat();
        coba.parentNode?.removeChild(coba);
        return cukup;
      };
      if ((bisaDibagi(n) && (segar || mulaiDiSini())) || (segar && elemen(n) && n.children.length > 0 && !n.matches(TTD) && !n.matches("p, tr"))) {
        const tujuan = rangka(n);
        taruh(w.tujuan, tujuan);
        w.dibuka = n;
        const baru: Wadah = { asal: n, tujuan };
        tumpukan.push(baru);
        const lembarSemula = lembar;
        tuang(isiWadah(n));
        tumpukan.pop();
        if (lembar !== lembarSemula) awal = i;
        klon[i] = baru.tujuan;
        i++;
        continue;
      }
      if (segar) {
        // lebih tinggi dari satu lembar dan tidak bisa dibagi: dicetak apa adanya
        const k = n.cloneNode(true);
        klon[i] = k;
        pasang(w.tujuan, k);
        i++;
        continue;
      }

      // ganti lembar; yang terikat dengan isi berikutnya ikut dibawa
      let j = i;
      let ekor: Element | null = null;
      if (terakhirDitahan !== n) {
        while (j > awal && !bolehPutus(anak, j)) {
          const lalu = klon[j - 1];
          if (elemen(lalu) && lalu.matches("table, ol, ul")) {
            ekor = ambilEkor(lalu);
            break;
          }
          j--;
        }
        const dibawa = klon.slice(j, i);
        dibawa.forEach((x) => x.parentNode?.removeChild(x));
        if (!adaIsi()) {
          // semuanya terikat: lebih baik terputus daripada menyisakan lembar kosong
          dibawa.forEach((x) => taruh(w.tujuan, x));
          j = i;
        }
        terakhirDitahan = n;
      }
      lembarBaru();
      if (ekor) pasang(w.tujuan, ekor);
      i = j;
      awal = j;
    }
  };

  mulaiLembar();
  tumpukan.push({ asal, tujuan: lembar! });
  tuang(anakIsi(asal).filter((x) => !cocok(x, ".dok-kop, .dok-kaki")));
  if (paraf) for (const x of hasil) if (!x.querySelector(".kt-paraf")) x.querySelector(`.${paraf.parentElement?.className}`)?.append(paraf.cloneNode(true));
  for (const x of hasil) {
    x.style.minHeight = "";
    x.remove();
  }
  hasil.slice(1).forEach((x) => x.classList.add("lanjutan"));
  return hasil;
}

/** Kerapatan huruf dokumen .kt-padat, dicoba berurutan sampai muat satu lembar */
const KERAPATAN = [[], ["kt-padat"], ["kt-padat", "kt-rapat"]];

/** Dokumen yang muat satu lembar apa adanya, dengan huruf selonggar mungkin */
function satuLembar(dok: HTMLElement, tempat: HTMLElement): HTMLElement | null {
  const padat = dok.classList.contains("kt-padat");
  const salin = dok.cloneNode(true) as HTMLElement;
  salin.classList.add("lembar");
  tempat.append(salin);
  const batas = parseFloat(getComputedStyle(salin).minHeight) - LONGGAR_MM * PX_PER_MM;
  salin.style.minHeight = "0";
  let muat = false;
  for (const kelas of padat ? KERAPATAN : [[]]) {
    if (padat) {
      salin.classList.remove("kt-padat", "kt-rapat");
      salin.classList.add(...kelas);
    }
    muat = salin.getBoundingClientRect().height <= batas;
    if (muat) break;
  }
  salin.style.minHeight = "";
  salin.remove();
  return muat ? salin : null;
}

/** Semua dokumen di `sumber` menjadi lembar A4. `sumber` harus ikut tergambar (boleh tak terlihat) supaya bisa diukur. */
export function susunLembar(sumber: HTMLElement): HTMLElement[] {
  const ukur = document.createElement("div");
  sumber.append(ukur);
  try {
    return [...sumber.children]
      .filter((x): x is HTMLElement => x.matches("section.dok-hal"))
      .flatMap((dok) => satuLembar(dok, ukur) ?? bagiDokumen(dok, ukur));
  } finally {
    ukur.remove();
  }
}
