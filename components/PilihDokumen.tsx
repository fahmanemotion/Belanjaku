"use client";

/**
 * Pilihan dokumen yang dicetak: satu combobox per tahap, isinya dokumen-dokumen tahap itu (boleh lebih dari satu).
 * Dipakai jendela cetak Kwitansi (4 tahap) dan Kontrak (7 tahap).
 */
import type { CSSProperties } from "react";
import Combobox from "@/components/Combobox";

/** pilihan pertama tiap tahap yang berisi lebih dari satu dokumen */
const SEMUA = "@semua";

export default function PilihDokumen<K extends string>({
  tahap,
  dokumen,
  pilih,
  onPilih,
}: {
  tahap: { tahap: number; singkat: string }[];
  /** dokumen yang sudah terbit */
  dokumen: { kode: K; nama: string; tahap: number }[];
  pilih: K[];
  onPilih: (pilih: K[]) => void;
}) {
  const kelompok = tahap.map((t) => ({ ...t, isi: dokumen.filter((x) => x.tahap === t.tahap) })).filter((t) => t.isi.length);
  return (
    <div className={`pilih-dok ${kelompok.length > 4 ? "banyak" : ""}`} style={{ "--jumlah": kelompok.length } as CSSProperties} role="group" aria-label="Dokumen yang dicetak">
      {kelompok.map((t) => {
        const kode = t.isi.map((x) => x.kode);
        const dipilih = t.isi.filter((x) => pilih.includes(x.kode));
        const semua = dipilih.length === kode.length;
        const teks = !dipilih.length ? "Tidak dicetak" : dipilih.length === 1 ? dipilih[0].nama : semua ? `Semua (${kode.length})` : `${dipilih.length} dari ${kode.length}`;
        const ganti = (v: string) => {
          if (v === SEMUA) return onPilih(semua ? pilih.filter((x) => !kode.includes(x)) : [...new Set([...pilih, ...kode])]);
          onPilih(pilih.includes(v as K) ? pilih.filter((x) => x !== v) : [...pilih, v as K]);
        };
        return (
          <label key={t.tahap} className={`dok-combo ${dipilih.length ? "ada" : ""}`} title={dipilih.map((x) => x.nama).join(", ") || undefined}>
            <span className="bi-label">
              {t.tahap}. {t.singkat}
            </span>
            <Combobox
              value={teks}
              dipilih={[...(semua ? [SEMUA] : []), ...dipilih.map((x) => x.kode)]}
              onChange={ganti}
              opsi={[...(kode.length > 1 ? [{ value: SEMUA, label: "Semua dokumen tahap ini" }] : []), ...t.isi.map((x) => ({ value: x.kode as string, label: x.nama }))]}
              tanpaPapanKetik
            />
          </label>
        );
      })}
    </div>
  );
}
