/**
 * Pemandangan beranimasi di halaman masuk: pelabuhan saat senja, derek memuat peti kemas ke kapal.
 * Hanya hiasan (aria-hidden), murni SVG + CSS (".laut-…" di app/globals.css), tanpa pustaka tambahan.
 * Semua ukuran memakai em dari `.laut`, jadi pemandangan membesar/mengecil utuh mengikuti layar.
 * Bila perangkat meminta gerakan dikurangi (prefers-reduced-motion), gambar tampil diam.
 */

/** Permukaan gelombang yang berulang mulus: dua periode layar (0–2880), `n` puncak per layar, tinggi puncak `a` */
function gelombang(n: number, a: number): string {
  const p = 1440 / n / 2;
  let d = `M0,${a + 2}`;
  for (let i = 0; i < n * 4; i++) d += ` q${p / 2},${(i % 2 ? 1 : -1) * a * 2} ${p},0`;
  return d;
}
const isi = (d: string) => `${d} V150 H0 Z`;
const G1 = gelombang(6, 3);
const G2 = gelombang(4, 5);
const G3 = gelombang(3, 7);

function Ombak({ kelas, d, garis }: { kelas: string; d: string; /** garis buih di puncaknya */ garis?: boolean }) {
  return (
    <svg className={`laut-ombak ${kelas}`} viewBox="0 0 2880 150" preserveAspectRatio="none">
      <path d={isi(d)} />
      {garis && <path className="laut-buih" d={d} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/** Peti kemas 40 × 20 dengan alur tegak di dindingnya */
function Peti({ x, y, w, logo }: { x: number; y: number; w: string; logo?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="40" height="20" rx="1.2" fill={w} />
      <path d="M5 3v14M10 3v14M15 3v14M20 3v14M25 3v14M30 3v14M35 3v14" stroke="#1c0a04" strokeOpacity="0.16" strokeWidth="1.4" />
      <path d="M0 1.2h40" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.2" />
      {logo && (
        <>
          <rect x="11" y="3" width="18" height="14" rx="2" fill={w} />
          <path d="M15 8c1.4 3.4 3 4.6 5 4.6S23.6 11.4 25 8" fill="none" stroke="#f04e12" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
    </g>
  );
}

const [ORANYE, JINGGA, KREM, BATA, TEAL, GELAP] = ["#f5692a", "#ffa468", "#ffe6cf", "#b03a10", "#2f7580", "#53200f"];
/** Muatan kapal: kolom dari haluan ke buritan, tiap kolom dari bawah ke atas */
const MUATAN = [
  [BATA, KREM],
  [ORANYE, TEAL, JINGGA],
  [KREM, BATA, ORANYE],
  [TEAL, JINGGA, KREM],
  [JINGGA, ORANYE, BATA],
];

function Camar({ kelas }: { kelas: string }) {
  return (
    <div className={`laut-camar ${kelas}`}>
      <svg viewBox="0 0 24 11" fill="none" stroke="#fff4e8" strokeWidth="2.2" strokeLinecap="round">
        <path d="M1,7 Q6,1 12,7 Q18,1 23,7" />
      </svg>
    </div>
  );
}

function Awan({ kelas }: { kelas: string }) {
  return (
    <svg className={`laut-awan ${kelas}`} viewBox="0 0 120 34">
      <path d="M12 34a11 11 0 0 1 1-22 17 17 0 0 1 32-4 13 13 0 0 1 21 5 10 10 0 0 1 15 4 9 9 0 0 1 14 3h10a7 7 0 0 1 0 14z" />
    </svg>
  );
}

export default function PelabuhanSenja() {
  return (
    <div className="laut" aria-hidden="true">
      <div className="laut-sinar" />
      <div className="laut-matahari" />
      <Awan kelas="a1" />
      <Awan kelas="a2" />
      <Awan kelas="a3" />
      <Camar kelas="c1" />
      <Camar kelas="c2" />
      <Camar kelas="c3" />

      {/* perahu layar jauh, melintas pelan di ufuk */}
      <svg className="laut-layar" viewBox="0 0 40 40">
        <path d="M19 4v26H5C11 23 16 14 19 4z" fill="#ffe6cf" />
        <path d="M22 9c5 6 9 13 11 21H22z" fill="#ffc394" />
        <path d="M3 32h34l-5 6H9z" fill="#7a2a0e" />
      </svg>

      <Ombak kelas="o1" d={G1} />
      <div className="laut-kilau">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <Ombak kelas="o2" d={G2} />

      {/* dermaga, derek, dan kapal kargo dalam satu gambar supaya letaknya selalu pas */}
      <svg className="laut-dermaga" viewBox="0 0 640 400">
        <defs>
          <linearGradient id="laut-lambung" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6b220c" />
            <stop offset="1" stopColor="#3a1107" />
          </linearGradient>
          {/* tali derek hanya tampak di bawah lengan */}
          <clipPath id="laut-tali">
            <rect x="-40" y="140" width="80" height="260" />
          </clipPath>
        </defs>

        {/* derek */}
        <g stroke="#3f1408" strokeLinecap="round" fill="none">
          <path d="M486 62 214 128M486 62 336 128M486 62 624 128" strokeWidth="1.8" />
          <path d="M464 130 486 62 566 130" strokeWidth="5" />
          <path d="M464 130V350M566 130V350" strokeWidth="8" />
          <path d="M464 232 566 130M464 130 566 232M464 232H566" strokeWidth="2.6" />
          <path d="M196 131H632" strokeWidth="9" />
        </g>
        <path d="M200 131H628" stroke="#ff9a5c" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="7 7" />
        <rect x="578" y="106" width="40" height="22" rx="3" fill="#3f1408" />
        <rect x="584" y="111" width="9" height="8" rx="1" fill="#ffd9a8" />
        <rect x="598" y="111" width="9" height="8" rx="1" fill="#ffd9a8" />
        <circle className="laut-lampu" cx="486" cy="58" r="4" />
        <circle className="laut-lampu l2" cx="198" cy="124" r="3" />

        {/* dermaga */}
        <rect x="432" y="352" width="208" height="60" fill="#34100a" />
        <rect x="428" y="346" width="212" height="8" rx="2" fill="#5a1f0e" />
        <path d="M446 362v26M482 362v26M518 362v26M554 362v26M590 362v26M626 362v26" stroke="#1f0905" strokeWidth="7" strokeLinecap="round" />

        {/* kereta pembawa peti dari gudang */}
        <g className="laut-kereta">
          <g className="laut-peti-kereta">
            <Peti x={500} y={317} w={KREM} logo />
          </g>
          <rect x="494" y="337" width="52" height="5" rx="2" fill="#ffb27a" />
          <circle cx="503" cy="343" r="3.6" fill="#1f0905" />
          <circle cx="520" cy="343" r="3.6" fill="#1f0905" />
          <circle cx="537" cy="343" r="3.6" fill="#1f0905" />
        </g>

        {/* troli + tali + peti yang sedang diangkat */}
        <g transform="translate(520 0)">
          <g className="laut-troli">
            <rect x="-17" y="126" width="34" height="13" rx="3" fill="#fff1e2" stroke="#3f1408" strokeWidth="2" />
            <rect x="19" y="134" width="13" height="15" rx="2.5" fill="#ffe6cf" />
            <rect x="21" y="137" width="9" height="7" rx="1" fill="#7a2a0e" />
            <g clipPath="url(#laut-tali)">
              <g className="laut-angkat">
                <path d="M-12 40V311M12 40V311" stroke="#2a0c05" strokeWidth="1.5" />
                <rect x="-20" y="311" width="40" height="5" rx="1.5" fill="#2a0c05" />
                <g className="laut-peti-angkat">
                  <Peti x={-20} y={317} w={KREM} logo />
                </g>
              </g>
            </g>
          </g>
        </g>

        {/* kapal kargo (di depan peti yang diturunkan, sehingga peti masuk ke palka) */}
        <g className="laut-kapal">
          <g className="laut-asap" fill="#ffe6cf">
            <circle cx="376" cy="214" r="6" />
            <circle cx="376" cy="214" r="6" />
            <circle cx="376" cy="214" r="6" />
          </g>
          <rect x="366" y="218" width="20" height="34" rx="2" fill="#f04e12" />
          <rect x="366" y="218" width="20" height="6" rx="2" fill="#34100a" />
          <path d="M371 234c1.3 3.4 2.9 4.6 5 4.6s3.7-1.2 5-4.6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M338 320v-74h16v-10h8v10h30v74z" fill="#fff1e2" />
          <path d="M332 246h36v13h-36z" fill="#fff" />
          <path d="M335 249.5h30v6h-30z" fill="#53200f" />
          <path d="M344 270h42M344 284h42M344 298h42" stroke="#e0885a" strokeWidth="4" strokeDasharray="6 5" />
          <rect x="153" y="264" width="187" height="55" fill={GELAP} />
          {MUATAN.map((kolom, i) =>
            kolom.map((w, j) => <Peti key={`${i}-${j}`} x={112 + i * 43} y={298 - j * 21} w={w} logo={w === KREM && j > 0} />),
          )}
          <path d="M88 318V282M88 284l-10 6" stroke={GELAP} strokeWidth="3" strokeLinecap="round" />
          <path d="M44 304 96 306 104 318H402L394 404H78Z" fill="url(#laut-lambung)" />
          <path d="M50 314 98 316 104 327H401" fill="none" stroke="#ffb27a" strokeWidth="2.6" />
          <path d="M74 338a5 5 0 1 0 .1 0M74 348v9M69 354q5 6 10 0" fill="none" stroke="#ffb27a" strokeOpacity="0.8" strokeWidth="1.8" strokeLinecap="round" />
          <text x="228" y="350" textAnchor="middle" className="laut-nama">
            BELANJAKU
          </text>
        </g>
      </svg>

      <Ombak kelas="o3" d={G3} garis />
      <Ombak kelas="o4" d={G2} />
    </div>
  );
}

/** Gelombang di dasar halaman masuk pada tablet & HP (panel pemandangan tidak tampil di sana) */
export function OmbakKaki() {
  return (
    <div className="laut-kaki" aria-hidden="true">
      <Ombak kelas="k1" d={G2} />
      <Ombak kelas="k2" d={G3} />
    </div>
  );
}
