"use client";

/**
 * Kolom tabel kegiatan yang dipakai bersama oleh:
 * Dashboard (tabel Kegiatan), Belanja, Pencairan, dan Pengesahan (Daftar Belanja).
 * Ubah kolom di sini → keempat tabel ikut berubah.
 *
 * Urutan kolom: Uraian Kegiatan · No. Dokumen · Jenis Dokumen · Penyedia · Sumber Dana · Akun · Nilai
 * Kode MAK (Mata Anggaran Kegiatan) tampil di bawah uraian kegiatan.
 * Tabel yang sudah dipisah per sumber dana (Belanja, Pencairan, Pengesahan) memakai `tanpaDana`:
 * kolom Sumber Dana tidak ditampilkan karena isinya sama untuk seluruh baris.
 * Dashboard → Kegiatan Unit memakai `perUnit`: No. Dokumen & Penyedia diganti satu kolom Unit Kerja.
 * Rekap Pajak memakai `tanpaNilai`: yang ditampilkan di sana hanya jumlah pajaknya.
 */
import { Fragment, type ReactNode } from "react";
import { TandaMakBelumAda } from "@/components/TandaMak";
import Icon from "./Icon";
import { useStore } from "./StoreProvider";
import { Badge, BadgeDana } from "./ui";
import { infoJenisDokumen, memakaiPenerima, nomorDokumen } from "@/lib/data";
import { rupiah } from "@/lib/format";
import type { Kegiatan } from "@/lib/types";

const JUMLAH_KOLOM_KEGIATAN = 7;
/** Jumlah kolom kegiatan; tanpa kolom Sumber Dana pada tabel per sumber dana */
export const kolomKegiatan = (tanpaDana = false, perUnit = false) => JUMLAH_KOLOM_KEGIATAN - (tanpaDana ? 1 : 0) - (perUnit ? 1 : 0);

export function KepalaKegiatan({ tanpaDana = false, tanpaNilai = false, perUnit = false, nilai = "Nilai" }: { tanpaDana?: boolean; tanpaNilai?: boolean; /** kolom Unit Kerja menggantikan No. Dokumen & Penyedia */ perUnit?: boolean; /** mis. "Nilai Bruto" bila ada kolom pajak & netto */ nilai?: string }) {
  return (
    <>
      <th>Uraian Kegiatan</th>
      {perUnit ? <th>Unit Kerja</th> : <th>No. Dokumen</th>}
      <th>Jenis Dokumen</th>
      {!perUnit && <th>Penyedia / Penerima</th>}
      {!tanpaDana && <th>Sumber Dana</th>}
      <th>Akun</th>
      {!tanpaNilai && <th className="r">{nilai}</th>}
    </>
  );
}

export function SelKegiatan({ k, tanpaDana = false, tanpaNilai = false, perUnit = false, makBelumAda = false, tanda, tanggal }: { k: Kegiatan; tanpaDana?: boolean; tanpaNilai?: boolean; /** kolom Unit Kerja menggantikan No. Dokumen & Penyedia */ perUnit?: boolean; /** MAK belum ada di FA Detail → diberi tanda */ makBelumAda?: boolean; /** tanda lain di bawah MAK, mis. pagu kurang */ tanda?: ReactNode; /** tanggal yang disaring rentang Dashboard, mis. "Nota Dinas 05 Jan 2027" */ tanggal?: string }) {
  const { namaUnit, namaAkun, cariMak } = useStore();
  const dok = infoJenisDokumen(k.jenisDokumen);
  const mak = cariMak(k.mak);
  return (
    <>
      <td className="main">
        <div className="act">
          <span className="ai">
            <Icon name={dok.ikon} />
          </span>
          <div>
            {k.uraian}
            <span className="mak-keg" title={mak ? `${mak.subKomponen.uraian} · ${mak.akunUraian}` : undefined}>
              <b>MAK</b>
              {/* <wbr> agar kode hanya terpotong di titik pemisah bila kolom sempit */}
              {k.mak.split(".").map((seg, i, arr) => (
                <Fragment key={i}>
                  {seg}
                  {i < arr.length - 1 && (
                    <>
                      .<wbr />
                    </>
                  )}
                </Fragment>
              ))}
            </span>
            {makBelumAda && <TandaMakBelumAda />}
            {tanda}
            {!perUnit && k.unit && <small>{namaUnit(k.unit)}</small>}
            {tanggal && <small>{tanggal}</small>}
          </div>
        </div>
      </td>
      {perUnit ? (
        <td className="full" data-label="Unit Kerja">{k.unit ? namaUnit(k.unit) : "–"}</td>
      ) : (
        <td className="mono full" data-label="No. Dokumen">{nomorDokumen(k) || "–"}</td>
      )}
      <td data-label="Jenis Dokumen">
        <Badge tone={dok.tone}>{k.jenisDokumen}</Badge>
      </td>
      {!perUnit && <td data-label={memakaiPenerima(k.jenisDokumen) ? "Penerima" : "Penyedia"}>{k.penyedia}</td>}
      {!tanpaDana && (
        <td data-label="Sumber Dana">
          <BadgeDana dana={k.dana} />
        </td>
      )}
      <td data-label="Akun" title={namaAkun(k.akun)}>
        <span className="mono">{k.akun}</span>
        <div className="note akun-ur">{namaAkun(k.akun)}</div>
      </td>
      {!tanpaNilai && (
        <td className="r num" data-label="Nilai">
          <b>{rupiah(k.nilai)}</b>
        </td>
      )}
    </>
  );
}
