"use client";

/**
 * Kolom Tanggal & No. untuk satu dokumen, dipakai form per tahap di menu Kwitansi & Kontrak. Bentuk kolomnya (Sel dan
 * TombolKolom) sama dengan baris isian menu Belanja.
 *  - Nomor: PL.102/HPS/PPK-BLU/KW/[122902]/PIP.MKS-2026 (SPK: KO). Bagian tengahnya otomatis (bulan, tanggal, urut) atau
 *    ditulis manual; nomor lengkap yang polanya lain juga bisa ditulis di kolom yang sama.
 *  - Tanggal: mengikuti dokumen acuan (mis. Surat Pesanan = Nota Dinas) atau pola tanggal SPK, dan tetap bisa diubah.
 *  - IsianSurat: surat milik penyedia, nomornya selalu diketik.
 */
import type { MouseEvent, ReactNode } from "react";
import Icon from "@/components/Icon";
import { InputTanggal } from "@/components/ui";
import { tanggal as tglIndo } from "@/lib/format";
import { bentukNomor, polaNomor, tengahNomor, type JenisNomor } from "@/lib/pengadaan";
import type { AlurPaket } from "@/lib/types";

/** Satu sel baris isian; `aksi` = tombol di atas kolomnya, `pesan` = peringatan di bawah isiannya (mis. nomor ganda) */
export function Sel({ nama, label, salah, pesan, aksi, children }: { nama: string; label: string; salah?: boolean; pesan?: string; aksi?: ReactNode; children: ReactNode }) {
  return (
    <label className={`bi-sel bi-${nama}${salah || pesan ? " salah" : ""}`}>
      <span className="bi-label">{label}</span>
      {children}
      {pesan && (
        <small className="bi-pesan" role="alert">
          {pesan}
        </small>
      )}
      {aksi}
    </label>
  );
}

/** Tombol kecil di atas satu kolom. Di dalam <label> letaknya setelah isian, supaya label tetap milik isiannya. */
export function TombolKolom({ teks, ket, buka, onClick }: { teks: string; ket: string; buka?: boolean; onClick: (e: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" className="bi-aksi" title={ket} aria-label={`${teks}: ${ket}`} aria-expanded={buka} onClick={onClick}>
      {teks}
    </button>
  );
}

/** Peringatan nomor ganda: langsung tampil saat nomornya diketik */
export function PesanGanda({ pesan }: { pesan: string[] }) {
  if (!pesan.length) return null;
  return (
    <div className="full pesan-ganda" role="alert">
      <Icon name="info" />
      <div>
        <b>Nomor ganda, belum bisa disimpan</b>
        {[...new Set(pesan)].map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
    </div>
  );
}

export interface NilaiNomor {
  manual: boolean;
  /** yang diketik (mode manual): bagian tengah, atau nomor lengkap bila memuat garis miring */
  isi: string;
  /** nomor tersimpan yang polanya lain (mis. 339): selama tidak diubah, disimpan kembali apa adanya */
  asli?: string;
}

/** Nilai awal dari nomor tersimpan. Nomor yang bukan buatan aplikasi (termasuk pola lama) dibuka apa adanya, jadi tidak ikut berubah. */
export function nomorAwal(jenis: JenisNomor, nomor: string | undefined, otomatis: string, alur: AlurPaket = "Kwitansi"): NilaiNomor {
  if (!nomor) return { manual: false, isi: "" };
  const t = tengahNomor(jenis, nomor, alur);
  if (t === null) return { manual: true, isi: nomor, asli: nomor };
  return t === otomatis ? { manual: false, isi: "" } : { manual: true, isi: t };
}

/** Nomor lengkap yang akan disimpan ("" bila belum diisi) */
export function nomorLengkap(nilai: NilaiNomor, jenis: JenisNomor, dana: string, tanggal: string, otomatis: string, alur: AlurPaket = "Kwitansi"): string {
  const t = nilai.manual ? nilai.isi.trim() : otomatis;
  if (!t || t.includes("/") || (nilai.manual && t === nilai.asli)) return t;
  if (!tanggal) return ""; // tahun pada nomornya diambil dari tanggal dokumen
  const { awal, akhir } = polaNomor(jenis, dana, tanggal, alur);
  return awal + t + akhir;
}

/** Tombol kembali ke tanggal otomatis, bila tanggalnya sedang diisi sendiri */
const TanggalOtomatis = ({ bawaan, tanggal, onTanggal }: { bawaan?: string; tanggal: string; onTanggal: (iso: string) => void }) =>
  bawaan && bawaan !== tanggal ? <TombolKolom teks="Otomatis" ket={`kembali ke tanggal otomatis (${tglIndo(bawaan)})`} onClick={() => onTanggal(bawaan)} /> : null;

export default function IsianDokumen({
  dok,
  jenis,
  dana,
  tanggal,
  onTanggal,
  min,
  max,
  bawaan,
  acuan,
  nilai,
  onChange,
  otomatis,
  kembar,
  alur = "Kwitansi",
}: {
  /** nama dokumen di label kolom */
  dok: string;
  jenis: JenisNomor;
  dana: string;
  /** tanggal dokumen (ISO) */
  tanggal: string;
  onTanggal: (iso: string) => void;
  min?: string;
  max?: string;
  /** tanggal otomatis menurut pola SPK */
  bawaan?: string;
  /** dokumen yang tanggalnya diikuti */
  acuan?: { nama: string; tanggal: string };
  nilai: NilaiNomor;
  onChange: (n: NilaiNomor) => void;
  /** bagian tengah nomor otomatis untuk tanggal ini; selama tanggalnya kosong: nomor sementara */
  otomatis: string;
  /** pesan bila nomornya sudah dipakai dokumen lain */
  kembar?: string | null;
  alur?: AlurPaket;
}) {
  const lengkap = nomorLengkap(nilai, jenis, dana, tanggal, otomatis, alur);
  const janggal = nilai.manual && nilai.isi.trim() !== nilai.asli ? bentukNomor(nilai.isi.trim(), tanggal) : null;
  return (
    <div className="full isian-dok">
      <div className="bi-baris">
        <Sel
          nama="tgl"
          label={`Tgl ${dok}`}
          aksi={acuan?.tanggal && tanggal !== acuan.tanggal ? <TombolKolom teks="Samakan" ket={`samakan dengan tanggal ${acuan.nama}`} onClick={() => onTanggal(acuan.tanggal)} /> : <TanggalOtomatis bawaan={bawaan} tanggal={tanggal} onTanggal={onTanggal} />}
        >
          <InputTanggal value={tanggal} min={min} max={max} onChange={onTanggal} />
        </Sel>
        <Sel
          nama="no"
          salah={!!kembar}
          label={`No. ${dok}`}
          aksi={
            nilai.manual ? (
              <TombolKolom teks="Otomatis" ket="nomor disusun aplikasi dari bulan, tanggal, dan nomor urut" onClick={() => onChange({ ...nilai, manual: false })} />
            ) : (
              <TombolKolom teks="Tulis manual" ket="ketik nomornya sendiri" onClick={() => onChange({ ...nilai, manual: true, isi: nilai.isi || otomatis })} />
            )
          }
        >
          <input
            className="mono"
            value={nilai.manual ? nilai.isi : otomatis}
            readOnly={!nilai.manual}
            onChange={(e) => onChange({ ...nilai, manual: true, isi: e.target.value })}
            placeholder={otomatis || (tanggal ? "pilih sumber dana dulu" : "isi tanggalnya dulu")}
            title={lengkap || undefined}
            spellCheck={false}
            autoComplete="off"
          />
        </Sel>
      </div>
      <small className="isian-catatan">
        {lengkap ? (
          <>
            Nomor lengkap: <span className="mono">{lengkap}</span>
          </>
        ) : tanggal ? (
          "Ketik 6 angka tengahnya (bulan, tanggal, nomor urut) atau nomor lengkap."
        ) : (
          `Isi tanggal ${dok}; nomornya menyesuaikan tanggal itu.`
        )}
      </small>
      {kembar && <PesanGanda pesan={[kembar]} />}
      {janggal && <small className="teks-peringatan">{janggal}</small>}
    </div>
  );
}

/** Kolom Tanggal & No. untuk surat dari penyedia: nomornya diketik sesuai suratnya */
export function IsianSurat({ dok, tanggal, onTanggal, bawaan, min, max, nomor, onNomor, kembar, contoh, catatan }: { dok: string; tanggal: string; onTanggal: (iso: string) => void; bawaan?: string; min?: string; max?: string; nomor: string; onNomor: (v: string) => void; kembar?: string | null; contoh?: string; catatan?: string }) {
  return (
    <div className="full isian-dok">
      <div className="bi-baris">
        <Sel nama="tgl" label={`Tgl ${dok}`} aksi={<TanggalOtomatis bawaan={bawaan} tanggal={tanggal} onTanggal={onTanggal} />}>
          <InputTanggal value={tanggal} min={min} max={max} onChange={onTanggal} />
        </Sel>
        <Sel nama="no" label={`No. ${dok}`} salah={!!kembar}>
          <input className="mono" value={nomor} onChange={(e) => onNomor(e.target.value)} placeholder={contoh} spellCheck={false} autoComplete="off" />
        </Sel>
      </div>
      {catatan && <small className="isian-catatan">{catatan}</small>}
      {kembar && <PesanGanda pesan={[kembar]} />}
    </div>
  );
}
