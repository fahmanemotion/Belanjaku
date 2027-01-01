"use client";

/**
 * Grafik Target vs Realisasi
 * - jenis "batang": dua batang per periode (Target | Realisasi) + label deviasi di atasnya
 * - jenis "garis" + kumulatif: Kurva S (persen kumulatif terhadap pagu) dengan area deviasi diarsir
 * Target yang belum diisi tidak digambar dan deviasinya tidak dihitung.
 * - jenis "garis" tanpa kumulatif: tren nilai per periode (dipakai untuk tampilan tahunan)
 * Lebar gambar mengikuti wadahnya, jadi teks tetap terbaca di HP maupun monitor besar.
 */
import { useEffect, useRef, useState } from "react";
import { desimal, rupiah, rupiahSingkat } from "@/lib/format";
import { nadaDeviasi } from "@/lib/target";

export type JenisGrafik = "batang" | "garis";

interface Props {
  labels: string[];
  /** label panjang untuk tooltip (mis. "Oktober 2026") */
  labelPanjang?: string[];
  target: number[];
  realisasi: (number | null)[];
  jenis: JenisGrafik;
  kumulatif: boolean;
  pagu: number;
  /** indeks periode berjalan */
  sorot?: number;
  /** grafik tahunan: deviasi tahun berjalan dihitung terhadap target s.d. bulan ini, bukan target setahun penuh */
  targetJalan?: { i: number; nilai: number; teks: string };
  /** periode yang realisasinya hanya diketahui sebagai satu jumlah; `akhir` = periode tempat jumlah itu tercatat. Deviasi per periodenya tidak dihitung */
  gabung?: ({ teks: string; akhir: boolean } | undefined)[];
  ariaLabel: string;
}

/** warna angka deviasi: merah kurang dari target, hijau dalam batas 5%, kuning melebihi target */
const warnaDeviasi = (p: number) => `var(--${nadaDeviasi(p)})`;

/** Ukuran wadah (lebar & tinggi) yang selalu mengikuti layar */
function useUkuran(awal: { w: number; h: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ukuran, setUkuran] = useState(awal);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setUkuran({ w: Math.max(260, Math.round(e.contentRect.width)), h: Math.round(e.contentRect.height) }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ukuran] as const;
}

/** Skala sumbu-Y dengan angka bulat, maksimal ±4 garis bantu */
function skala(maks: number) {
  const langkah = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100].find((s) => maks / s <= 4) ?? 200;
  const puncak = Math.max(langkah, Math.ceil(maks / langkah) * langkah);
  const ticks = Array.from({ length: Math.round(puncak / langkah) + 1 }, (_, i) => i * langkah);
  return { puncak, ticks };
}

/** Path batang dengan sudut atas membulat */
function batang(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0.5) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

const tanda = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");

export default function GrafikTargetRealisasi({ labels, labelPanjang, target, realisasi, jenis, kumulatif, pagu, sorot, targetJalan, gabung, ariaLabel }: Props) {
  const [ref, ukuran] = useUkuran({ w: 760, h: 0 });
  const [hover, setHover] = useState<number | null>(null);

  const n = labels.length;
  const W = ukuran.w;
  const kecil = W < 520;
  // Tinggi minimum dibuat ringkas; bila panel di sebelahnya lebih tinggi, grafik ikut mengisi agar sejajar
  const tinggiMin = kecil ? 230 : 270;
  const H = Math.max(tinggiMin, ukuran.h);
  const L = 50, R = 14, T = 26, B = 30;
  const ih = H - T - B;
  const gw = (W - L - R) / n;
  const cx = (i: number) => L + gw * (i + 0.5);

  // ---------- nilai yang digambar ----------
  const nReal = realisasi.findIndex((r) => r === null) === -1 ? n : realisasi.findIndex((r) => r === null);
  const kumul = (arr: number[]) => arr.reduce<number[]>((acc, v, i) => [...acc, (acc[i - 1] ?? 0) + v], []);
  const tgtKum = kumul(target);
  const realKum = kumul(realisasi.slice(0, nReal).map((r) => r ?? 0));

  const modeKurvaS = jenis === "garis" && kumulatif;
  const adaTarget = target.some((v) => v > 0);
  /** patokan deviasi satu periode */
  const patokan = (i: number) => (targetJalan?.i === i ? targetJalan.nilai : target[i]);
  /** deviasi terhadap target (persen), dasarnya sama dengan kartu ringkasan; Kurva S memakai angka kumulatif. null bila target periode itu belum diisi */
  const deviasi = (i: number) => {
    const t = modeKurvaS ? tgtKum[i] : patokan(i);
    return t ? (((modeKurvaS ? realKum[i] : (realisasi[i] ?? 0)) - t) / t) * 100 : null;
  };
  /** realisasinya diketahui di periode ini (Kurva S: angka kumulatifnya) */
  const tahu = (i: number) => i < nReal && (!gabung?.[i] || gabung[i].akhir);
  const iReal = labels.map((_, i) => i).filter(tahu);
  const tV = modeKurvaS ? tgtKum.map((v) => (v / pagu) * 100) : target.map((v) => v / 1e9);
  const rV = modeKurvaS ? realKum.map((v) => (v / pagu) * 100) : realisasi.slice(0, nReal).map((v) => (v ?? 0) / 1e9);

  const { puncak, ticks } = modeKurvaS
    ? { puncak: 100, ticks: [0, 25, 50, 75, 100] }
    : skala(Math.max(...tV, ...rV, 0.01));
  const y = (v: number) => T + ih - (Math.min(v, puncak) / puncak) * ih;
  const fmtTick = (v: number) => (modeKurvaS ? `${v}%` : v ? `${desimal(v, v < 1 ? 2 : 1)} M` : "0");

  // ---------- tooltip ----------
  const tip = hover === null ? null : (() => {
    const i = hover;
    const t = modeKurvaS ? tgtKum[i] : target[i];
    const r = tahu(i) ? (modeKurvaS ? realKum[i] : (realisasi[i] ?? 0)) : null;
    const dev = r === null || (!modeKurvaS && gabung?.[i]) ? null : deviasi(i);
    return { i, t, r, dev };
  })();

  const lebarTip = 190;
  const posTip = tip ? Math.min(Math.max(cx(tip.i) - lebarTip / 2, 0), W - lebarTip) : 0;

  return (
    <div ref={ref} className="gtr" style={{ minHeight: tinggiMin }} onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={ariaLabel}>
        {/* garis bantu & sumbu */}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: "var(--line)" }} strokeDasharray={v ? "3 4" : undefined} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize={11} style={{ fill: "var(--muted)" }}>
              {fmtTick(v)}
            </text>
          </g>
        ))}

        {/* sorot periode berjalan */}
        {sorot !== undefined && sorot < n && (
          <rect x={L + gw * sorot} y={T - 18} width={gw} height={ih + 18} rx={8} style={{ fill: "var(--sub)" }} />
        )}

        {/* garis bantu hover */}
        {hover !== null && (
          <line x1={cx(hover)} x2={cx(hover)} y1={T - 6} y2={T + ih} style={{ stroke: "var(--muted)" }} strokeDasharray="2 3" opacity={0.6} />
        )}

        {jenis === "batang" ? (
          /* ================= BATANG GANDA ================= */
          labels.map((lb, i) => {
            const inner = gw * (kecil ? 0.8 : 0.66);
            const gap = Math.max(2, gw * 0.05);
            const bw = (inner - gap) / 2;
            const xT = cx(i) - inner / 2;
            // tanpa target hanya ada satu batang, diletakkan di tengah
            const xR = adaTarget ? xT + bw + gap : cx(i) - bw / 2;
            const yT = y(tV[i]);
            const ada = i < nReal;
            const yR = ada ? y(rV[i]) : T + ih;
            const dev = ada && !gabung?.[i] ? deviasi(i) : null;
            const redup = hover !== null && hover !== i;
            return (
              <g key={lb} opacity={redup ? 0.45 : 1}>
                <path d={batang(xT, yT, bw, T + ih - yT, 6)} style={{ fill: "var(--accent)" }} />
                {ada && <path d={batang(xR, yR, bw, T + ih - yR, 6)} style={{ fill: "var(--ink)" }} />}
                {dev !== null && gw >= 34 && (
                  <text
                    x={cx(i)}
                    y={Math.min(yT, yR) - 7}
                    textAnchor="middle"
                    fontSize={kecil ? 9.5 : 10.5}
                    fontWeight={700}
                    style={{ fill: warnaDeviasi(dev) }}
                  >
                    {tanda(dev)}
                    {desimal(Math.abs(dev), 0)}%
                  </text>
                )}
              </g>
            );
          })
        ) : (
          /* ================= GARIS / KURVA S ================= */
          <>
            {iReal.length > 0 && adaTarget && (
              <polygon
                points={[
                  ...iReal.map((i) => `${cx(i)},${y(tV[i])}`),
                  ...iReal.map((i) => `${cx(i)},${y(rV[i])}`).reverse(),
                ].join(" ")}
                style={{ fill: "var(--accent)" }}
                opacity={0.13}
              />
            )}
            {adaTarget && (
              <polyline
                points={tV.map((v, i) => `${cx(i)},${y(v)}`).join(" ")}
                fill="none"
                style={{ stroke: "var(--accent)" }}
                strokeWidth={2.5}
                strokeDasharray="7 5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <polyline
              points={iReal.map((i) => `${cx(i)},${y(rV[i])}`).join(" ")}
              fill="none"
              style={{ stroke: "var(--ink)" }}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {adaTarget && tV.map((v, i) => (
              <circle key={`t${i}`} cx={cx(i)} cy={y(v)} r={hover === i ? 5 : 3.5} style={{ fill: "var(--panel)", stroke: "var(--accent)" }} strokeWidth={2} />
            ))}
            {iReal.map((i) => (
              <circle
                key={`r${i}`}
                cx={cx(i)}
                cy={y(rV[i])}
                r={hover === i || i === nReal - 1 ? 5.5 : 3.5}
                style={{ fill: i === nReal - 1 ? "var(--ink)" : "var(--panel)", stroke: "var(--ink)" }}
                strokeWidth={2}
              />
            ))}

            {/* penanda deviasi (tanpa target: persen realisasi) pada titik realisasi terakhir */}
            {nReal > 0 && (adaTarget || modeKurvaS) && (() => {
              const k = nReal - 1;
              const yr = y(rV[k]);
              const yt = y(tV[k]);
              const dev = deviasi(k);
              if (adaTarget && dev === null) return null;
              const warna = dev === null ? "var(--ink)" : warnaDeviasi(dev);
              // titiknya berdekatan (deviasi kecil): angkanya di atas kedua titik, di kiri bila muat, supaya tidak menimpa garis target yang naik
              const dekat = adaTarget && Math.abs(yr - yt) < 24;
              const kanan = dekat ? cx(k) < L + 120 : cx(k) < W - 150;
              const teks = dev === null ? `Realisasi ${desimal(rV[k])}%` : `${modeKurvaS ? "Deviasi " : ""}${tanda(dev)}${desimal(Math.abs(dev))}%`;
              return (
                <g>
                  {adaTarget && <line x1={cx(k)} x2={cx(k)} y1={yr} y2={yt} style={{ stroke: warna }} strokeWidth={1.5} strokeDasharray="3 3" />}
                  <text
                    x={cx(k) + (kanan ? 10 : -10)}
                    y={dekat ? Math.min(yr, yt) - 12 : adaTarget ? (yr + yt) / 2 + 4 : yr - 10}
                    textAnchor={kanan ? "start" : "end"}
                    fontSize={11.5}
                    fontWeight={700}
                    paintOrder="stroke"
                    strokeWidth={4}
                    style={{ fill: warna, stroke: "var(--panel)" }}
                  >
                    {teks}
                  </text>
                </g>
              );
            })()}
          </>
        )}

        {/* label sumbu-X */}
        {labels.map((lb, i) => (
          <text
            key={lb}
            x={cx(i)}
            y={H - 9}
            textAnchor="middle"
            fontSize={kecil ? 10 : 11.5}
            fontWeight={i === sorot || i === hover ? 700 : 500}
            style={{ fill: i === sorot || i === hover ? "var(--ink)" : "var(--muted)" }}
          >
            {lb}
          </text>
        ))}

        {/* area sentuh / hover per periode */}
        {labels.map((lb, i) => (
          <rect
            key={`h${lb}`}
            x={L + gw * i}
            y={T - 18}
            width={gw}
            height={ih + B + 18}
            fill="transparent"
            onPointerEnter={() => setHover(i)}
            onClick={() => setHover(i)}
          />
        ))}
      </svg>

      {tip && (
        <div className="tip" style={{ left: posTip, width: lebarTip }} role="status">
          <b>
            {modeKurvaS && "s.d. "}
            {labelPanjang?.[tip.i] ?? labels[tip.i]}
            {tip.i === sorot ? " · berjalan" : ""}
          </b>
          <div>
            <i style={{ background: "var(--accent)" }} />
            Target
            <span>{adaTarget ? rupiahSingkat(tip.t) : "belum diisi"}</span>
          </div>
          <div>
            <i style={{ background: "var(--ink)" }} />
            Realisasi
            <span>{tip.r !== null ? rupiahSingkat(tip.r) : gabung?.[tip.i] ? "tergabung" : "belum ada"}</span>
          </div>
          {modeKurvaS && tip.r !== null && (
            <div className="muted">
              Dari pagu<span>{desimal((tip.r / pagu) * 100)}%{adaTarget && ` / ${desimal((tip.t / pagu) * 100)}%`}</span>
            </div>
          )}
          {tip.dev !== null && (
            <div className={nadaDeviasi(tip.dev)}>
              Deviasi
              <span>
                {tanda(tip.dev)}
                {desimal(Math.abs(tip.dev))}%
              </span>
            </div>
          )}
          {targetJalan?.i === tip.i && (
            <div className="muted">
              Target {targetJalan.teks}
              <span>{rupiahSingkat(targetJalan.nilai)}</span>
            </div>
          )}
          {gabung?.[tip.i] && <div className="muted">{gabung[tip.i]?.teks}</div>}
          {tip.r !== null && <div className="muted mono" style={{ fontSize: 10.5 }}>{rupiah(tip.r)}</div>}
        </div>
      )}
    </div>
  );
}
