/**
 * Latar halaman masuk: permukaan laut yang hidup (v159), digambar di satu <canvas> tanpa pustaka tambahan.
 *  - Garis ombak bergerak pelan, menggelembung dan menghangat di sekitar kursor, beriak saat diklik/diketuk.
 *  - Kapal kargo kecil (tampak atas) berlayar mengelilingi form; bila kursor bergerak di latar, kapal mendatanginya sambil menghindari form.
 * Hanya hiasan: kanvas tidak menangkap klik. Bila perangkat meminta gerakan dikurangi, hanya satu gambar diam.
 */
interface Titik {
  x: number;
  y: number;
}
interface Kotak {
  kiri: number;
  atas: number;
  kanan: number;
  bawah: number;
}

/** jarak antar garis ombak & antar titik di satu garis (px) */
const JARAK = 30;
const LANGKAH = 8;
/** jari-jari pengaruh kursor & kapal pada garis ombak (px) */
const SIGMA = 92;
const SIGMA_KAPAL = 30;
/** lama satu riak (detik) & laju lebarnya (px/detik) */
const UMUR_RIAK = 2.4;
const LAJU_RIAK = 170;
/** detik tanpa gerakan kursor sebelum kapal kembali mengelilingi form */
const TUNGGU = 3.5;
const UMUR_JEJAK = 3;

const WARNA = {
  light: { garis: [24, 20, 18], aksen: [240, 90, 26], dasar: 0.1, buih: "255,255,255", tebalBuih: 0.95 },
  dark: { garis: [255, 255, 255], aksen: [255, 122, 62], dasar: 0.085, buih: "255,214,184", tebalBuih: 0.34 },
};
/** muatan kapal, warnanya sama dengan kapal di pemandangan pelabuhan */
const PETI = ["#f5692a", "#ffe6cf", "#2f7580", "#ffa468", "#b03a10", "#f5692a", "#ffa468", "#ffe6cf"];

const campur = (a: number[], b: number[], u: number) => a.map((x, i) => Math.round(x + (b[i] - x) * u)).join(",");
const batasi = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const jarak = (a: Titik, b: Titik) => Math.hypot(a.x - b.x, a.y - b.y);
export const didalam = (p: Titik, k: Kotak) => p.x > k.kiri && p.x < k.kanan && p.y > k.atas && p.y < k.bawah;

/** Apakah garis lurus a → b melewati kotak (form)? */
export function terhalang(a: Titik, b: Titik, k: Kotak): boolean {
  let awal = 0;
  let akhir = 1;
  for (const [mulai, arah, min, maks] of [
    [a.x, b.x - a.x, k.kiri, k.kanan],
    [a.y, b.y - a.y, k.atas, k.bawah],
  ]) {
    if (arah === 0) {
      if (mulai <= min || mulai >= maks) return false;
      continue;
    }
    const t1 = (min - mulai) / arah;
    const t2 = (maks - mulai) / arah;
    awal = Math.max(awal, Math.min(t1, t2));
    akhir = Math.min(akhir, Math.max(t1, t2));
  }
  return awal < akhir;
}

/** Tujuan antara supaya kapal memutari form, bukan menembusnya: sudut pertama di jalan terpendek lewat `sudut` (berurutan keliling) */
export function lewatMana(kapal: Titik, tujuan: Titik, sudut: Titik[], form: Kotak): Titik {
  if (!terhalang(kapal, tujuan, form)) return tujuan;
  // sisa jalan dari tiap sudut ke tujuan; yang tertutup form lewat sudut di sebelahnya
  const sisa = sudut.map((s) => (terhalang(s, tujuan, form) ? Infinity : jarak(s, tujuan)));
  for (let ulang = 0; ulang < 2; ulang++)
    sudut.forEach((s, i) => {
      for (const j of [(i + 1) % sudut.length, (i + sudut.length - 1) % sudut.length]) sisa[i] = Math.min(sisa[i], jarak(s, sudut[j]) + sisa[j]);
    });
  const jauh = (i: number) => jarak(kapal, sudut[i]) + sisa[i] + (terhalang(kapal, sudut[i], form) ? 1e4 : 0);
  return sudut[sudut.reduce((a, _, i) => (jauh(i) < jauh(a) ? i : a), 0)];
}

/** Jalankan latar di `kanvas` yang mengisi `wadah`; mengembalikan fungsi penghentinya */
export function jalankanLaut(kanvas: HTMLCanvasElement, wadah: HTMLElement, kartu: HTMLElement): () => void {
  const c = kanvas.getContext("2d");
  if (!c) return () => {};
  const diam = window.matchMedia("(prefers-reduced-motion: reduce)");
  const gelap = window.matchMedia("(prefers-color-scheme: dark)");

  let lebar = 0;
  let tinggi = 0;
  let warna = WARNA.light;
  let form: Kotak = { kiri: 0, atas: 0, kanan: 0, bawah: 0 };
  /** titik belok di tengah ruang kosong keempat sudut form, searah jarum jam dari kiri atas */
  let sudut: Titik[] = [];
  /** ruang di sisi form cukup untuk kapal (di HP tidak) */
  let adaKapal = false;

  const kursor = { x: 0, y: 0, tx: 0, ty: 0, kuat: 0, di: false, terakhir: -99 };
  let riak: { x: number; y: number; mulai: number; kuat: number }[] = [];
  const kapal = { x: 0, y: 0, arah: 0, laju: 0, belok: 1, siap: false };
  let jejak: { x: number; y: number; arah: number; waktu: number }[] = [];
  let waktu = 8; // mulai di tengah gerakan supaya gambar diamnya juga berombak
  let sebelum = 0;
  let bingkai = 0;

  const ukur = () => {
    const rapat = Math.min(window.devicePixelRatio || 1, 2);
    lebar = wadah.clientWidth;
    tinggi = wadah.clientHeight;
    kanvas.width = Math.round(lebar * rapat);
    kanvas.height = Math.round(tinggi * rapat);
    c.setTransform(rapat, 0, 0, rapat, 0, 0);
    warna = getComputedStyle(kanvas).colorScheme.includes("dark") ? WARNA.dark : WARNA.light;
    // offset, bukan getBoundingClientRect: tidak terpengaruh animasi munculnya form
    form = { kiri: kartu.offsetLeft, atas: kartu.offsetTop, kanan: kartu.offsetLeft + kartu.offsetWidth, bawah: kartu.offsetTop + kartu.offsetHeight };
    const [ki, ka, at, ba] = [form.kiri / 2, (form.kanan + lebar) / 2, form.atas / 2, (form.bawah + tinggi) / 2];
    sudut = [
      { x: ki, y: at },
      { x: ka, y: at },
      { x: ka, y: ba },
      { x: ki, y: ba },
    ];
    adaKapal = Math.min(form.kiri, lebar - form.kanan) >= 84 && Math.min(form.atas, tinggi - form.bawah) >= 72;
    if (adaKapal && (!kapal.siap || kapal.x > lebar + 60 || kapal.y > tinggi + 60)) {
      Object.assign(kapal, { x: sudut[0].x, y: (sudut[0].y + sudut[3].y) / 2, arah: -Math.PI / 2, laju: 34, belok: 0, siap: true });
      jejak = [];
    }
  };

  /** geser tegak satu titik garis ombak */
  const geser = (x: number, y: number, i: number) => {
    let g = 4.6 * Math.sin(x * 0.0085 + waktu * 0.6 + i * 0.55) + 2.8 * Math.sin(x * 0.019 - waktu * 0.45 + i * 1.3);
    if (kursor.kuat > 0.01) {
      const dx = x - kursor.x;
      const dy = y - kursor.y;
      const q = (dx * dx + dy * dy) / (2 * SIGMA * SIGMA);
      if (q < 7) g += kursor.kuat * Math.exp(-q) * (36 * (dy / SIGMA) + 3.4 * Math.sin(Math.sqrt(q) * 9 - waktu * 4));
    }
    if (adaKapal) {
      const dx = x - kapal.x;
      const dy = y - kapal.y;
      const q = (dx * dx + dy * dy) / (2 * SIGMA_KAPAL * SIGMA_KAPAL);
      if (q < 7) g += Math.exp(-q) * 17 * (dy / SIGMA_KAPAL);
    }
    for (const r of riak) {
      const umur = waktu - r.mulai;
      const s = Math.hypot(x - r.x, y - r.y) - umur * LAJU_RIAK;
      if (s > -90 && s < 90) g += r.kuat * 12 * (1 - umur / UMUR_RIAK) ** 2 * Math.sin(s * 0.1) * Math.exp(-((s / 38) ** 2));
    }
    return g;
  };

  const gambarOmbak = () => {
    const dasar = `rgba(${warna.garis.join(",")},${warna.dasar})`;
    if (kursor.kuat > 0.01) {
      const g = c.createRadialGradient(kursor.x, kursor.y, 0, kursor.x, kursor.y, SIGMA * 2.5);
      g.addColorStop(0, `rgba(${campur(warna.garis, warna.aksen, kursor.kuat)},${warna.dasar + 0.5 * kursor.kuat})`);
      g.addColorStop(0.45, `rgba(${campur(warna.garis, warna.aksen, kursor.kuat * 0.8)},${warna.dasar + 0.2 * kursor.kuat})`);
      g.addColorStop(1, dasar);
      c.strokeStyle = g;
    } else c.strokeStyle = dasar;
    c.lineWidth = 1.4;
    c.beginPath();
    for (let i = 0, y = JARAK / 2; y < tinggi + JARAK; i++, y += JARAK) {
      for (let x = -LANGKAH; x <= lebar + LANGKAH; x += LANGKAH) {
        const yy = y + geser(x, y, i);
        if (x < 0) c.moveTo(x, yy);
        else c.lineTo(x, yy);
      }
    }
    c.stroke();
    for (const r of riak) {
      const u = (waktu - r.mulai) / UMUR_RIAK;
      if (r.kuat < 0.6) continue; // riak kecil di belakang kursor cukup lewat garis ombaknya
      for (const beda of [0, 16]) {
        const jari = u * UMUR_RIAK * LAJU_RIAK * 0.62 - beda;
        if (jari <= 2) continue;
        c.strokeStyle = `rgba(${warna.aksen.join(",")},${0.42 * (1 - u) ** 2 * (beda ? 0.5 : 1)})`;
        c.beginPath();
        c.arc(r.x, r.y, jari, 0, Math.PI * 2);
        c.stroke();
      }
    }
  };

  const gambarJejak = () => {
    c.lineWidth = 1.8;
    c.lineCap = "round";
    for (let i = 1; i < jejak.length; i++) {
      const [a, b] = [jejak[i - 1], jejak[i]];
      const [ua, ub] = [waktu - a.waktu, waktu - b.waktu];
      const pudar = (1 - ua / UMUR_JEJAK) ** 1.5;
      c.strokeStyle = `rgba(${warna.buih},${warna.tebalBuih * pudar})`;
      c.beginPath();
      for (const sisi of [-1, 1]) {
        const [la, lb] = [(4 + ua * 10) * sisi, (4 + ub * 10) * sisi];
        c.moveTo(a.x - Math.sin(a.arah) * la, a.y + Math.cos(a.arah) * la);
        c.lineTo(b.x - Math.sin(b.arah) * lb, b.y + Math.cos(b.arah) * lb);
      }
      if (ua < UMUR_JEJAK * 0.5) {
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
      }
      c.stroke();
    }
  };

  /** kapal kargo tampak atas, haluan ke kanan sebelum diputar */
  const gambarKapal = () => {
    c.save();
    c.translate(kapal.x, kapal.y);
    c.rotate(kapal.arah + Math.sin(waktu * 1.3) * 0.025);
    const lambung = (p: number, l: number) => {
      c.beginPath();
      c.moveTo(-p, -l * 0.82);
      c.lineTo(p * 0.52, -l);
      c.quadraticCurveTo(p * 0.84, -l * 0.8, p, 0);
      c.quadraticCurveTo(p * 0.84, l * 0.8, p * 0.52, l);
      c.lineTo(-p, l * 0.82);
      c.quadraticCurveTo(-p - 3, 0, -p, -l * 0.82);
      c.closePath();
    };
    c.shadowColor = "rgba(40,12,2,0.35)";
    c.shadowBlur = 10;
    c.shadowOffsetY = 4;
    lambung(36, 11.5);
    c.fillStyle = "#4a180a";
    c.fill();
    c.shadowColor = "transparent";
    lambung(33, 9);
    c.fillStyle = "#8f3413";
    c.fill();
    for (let i = 0; i < 8; i++) {
      const [x, y] = [-15 + (i >> 1) * 9.6, i % 2 ? 0.4 : -7.4];
      c.fillStyle = PETI[i];
      c.fillRect(x, y, 8.8, 7);
      c.fillStyle = "rgba(28,10,4,0.16)";
      c.fillRect(x + 2.6, y, 1, 7);
      c.fillRect(x + 5.4, y, 1, 7);
    }
    c.fillStyle = "#fff1e2";
    c.fillRect(-28, -7.4, 10.5, 14.8);
    c.fillStyle = "#53200f";
    c.fillRect(-20.4, -6, 1.9, 12);
    c.fillStyle = "#f04e12";
    c.fillRect(-26, -2.4, 4, 4.8);
    c.restore();
  };

  const gambar = () => {
    c.clearRect(0, 0, lebar, tinggi);
    gambarOmbak();
    if (adaKapal) {
      gambarJejak();
      gambarKapal();
    }
  };

  const layarkan = (dt: number) => {
    const ikut = kursor.di && waktu - kursor.terakhir < TUNGGU;
    let tujuan: Titik;
    if (ikut) tujuan = lewatMana(kapal, { x: kursor.tx, y: kursor.ty }, sudut, form);
    else {
      if (jarak(kapal, sudut[kapal.belok]) < 56) kapal.belok = (kapal.belok + 1) % 4;
      tujuan = lewatMana(kapal, sudut[kapal.belok], sudut, form);
    }
    const sisa = ikut ? jarak(kapal, { x: kursor.tx, y: kursor.ty }) : 999;
    const laju = !ikut ? 40 : sisa < 58 ? 8 : batasi(sisa * 0.7, 46, 150);
    kapal.laju += (laju - kapal.laju) * Math.min(1, dt * 1.6);
    const beda = Math.atan2(Math.sin(Math.atan2(tujuan.y - kapal.y, tujuan.x - kapal.x) - kapal.arah), Math.cos(Math.atan2(tujuan.y - kapal.y, tujuan.x - kapal.x) - kapal.arah));
    const putar = (0.75 + kapal.laju / 70) * dt;
    if (sisa > 20) kapal.arah += batasi(beda, -putar, putar);
    kapal.x += Math.cos(kapal.arah) * kapal.laju * dt;
    kapal.y += Math.sin(kapal.arah) * kapal.laju * dt;
    const buritan = { x: kapal.x - Math.cos(kapal.arah) * 32, y: kapal.y - Math.sin(kapal.arah) * 32 };
    if (!jejak.length || jarak(jejak[jejak.length - 1], buritan) > 6) jejak.push({ ...buritan, arah: kapal.arah, waktu });
    while (jejak.length && waktu - jejak[0].waktu > UMUR_JEJAK) jejak.shift();
  };

  const putaran = (kini: number) => {
    const dt = Math.min(0.05, (kini - sebelum) / 1000);
    sebelum = kini;
    waktu += dt;
    kursor.x += (kursor.tx - kursor.x) * Math.min(1, dt * 9);
    kursor.y += (kursor.ty - kursor.y) * Math.min(1, dt * 9);
    kursor.kuat += ((kursor.di ? 1 : 0) - kursor.kuat) * Math.min(1, dt * 4);
    riak = riak.filter((r) => waktu - r.mulai < UMUR_RIAK);
    if (adaKapal) layarkan(dt);
    gambar();
    bingkai = requestAnimationFrame(putaran);
  };

  const beriak = (x: number, y: number, kuat: number) => {
    riak.push({ x, y, mulai: waktu, kuat });
    if (riak.length > 12) riak.shift();
  };
  let titikRiak: Titik = { x: -999, y: -999 };
  const posisi = (e: PointerEvent): Titik => {
    const w = wadah.getBoundingClientRect();
    return { x: e.clientX - w.left, y: e.clientY - w.top };
  };
  const bergerak = (e: PointerEvent) => {
    const p = posisi(e);
    if (didalam(p, form)) return keluar();
    if (!kursor.di && kursor.kuat < 0.05) Object.assign(kursor, p); // muncul di tempatnya, tidak meluncur dari titik lama
    Object.assign(kursor, { tx: p.x, ty: p.y, di: true, terakhir: waktu });
    if (jarak(p, titikRiak) > 110) {
      titikRiak = p;
      beriak(p.x, p.y, 0.4);
    }
  };
  const keluar = () => {
    kursor.di = false;
  };
  const ditekan = (e: PointerEvent) => {
    const p = posisi(e);
    if (didalam(p, form)) return;
    bergerak(e);
    beriak(p.x, p.y, 1);
  };
  /** jari diangkat dari layar sentuh: tidak ada kursor yang tertinggal */
  const diangkat = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") keluar();
  };

  const mulai = () => {
    cancelAnimationFrame(bingkai);
    ukur();
    if (diam.matches) {
      Object.assign(kursor, { di: false, kuat: 0 });
      riak = [];
      gambar();
      return;
    }
    sebelum = performance.now();
    bingkai = requestAnimationFrame(putaran);
  };

  const pengamat = new ResizeObserver(() => {
    ukur();
    gambar();
  });
  pengamat.observe(wadah);
  pengamat.observe(kartu);
  const dengar: [string, (e: PointerEvent) => void][] = [
    ["pointermove", (e) => !diam.matches && bergerak(e)],
    ["pointerdown", (e) => !diam.matches && ditekan(e)],
    ["pointerup", diangkat],
    ["pointercancel", keluar],
    ["pointerleave", keluar],
  ];
  for (const [n, f] of dengar) wadah.addEventListener(n, f as EventListener, { passive: true });
  diam.addEventListener("change", mulai);
  gelap.addEventListener("change", mulai);
  mulai();

  return () => {
    cancelAnimationFrame(bingkai);
    pengamat.disconnect();
    for (const [n, f] of dengar) wadah.removeEventListener(n, f as EventListener);
    diam.removeEventListener("change", mulai);
    gelap.removeEventListener("change", mulai);
  };
}
