"use client";

/**
 * Menu Perencanaan, tabel kedua (v137): kegiatan yang MAK-nya belum ada di Kertas Kerja POK / FA Detail, sebagai catatan bahan revisi.
 * Satu baris satu kegiatan (susunannya di lib/revisiMak.ts); hilang sendiri setelah FA Detail hasil revisi yang memuat MAK itu diunggah.
 */
import { useMemo, useState } from "react";
import PilihTahun from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { Badge, BadgeDana, EmptyRow, Paginasi, Saring, SearchBox, Status, TONE_BELANJA, useHalaman } from "@/components/ui";
import type { PokTahun } from "@/components/usePokTahun";
import { jumlah, type Dana } from "@/lib/data";
import { rupiah, tanggal } from "@/lib/format";
import { akunDariMak } from "@/lib/mak";
import { bagianBelumAda, type KegiatanRevisi } from "@/lib/revisiMak";

const nilaiSemua = (xs: KegiatanRevisi[]) => jumlah(xs.map((x) => x.nilai ?? 0));

export default function OutstandingRevisiMak({ tahun, daftar, pok, terkunci }: { tahun: number; daftar: KegiatanRevisi[]; pok: PokTahun; /** alasan tahun tidak bisa diganti */ terkunci?: string }) {
  const { namaAkun, infoPengguna } = useStore();
  const [dana, setDana] = useState<Dana | "Semua">("Semua");
  const [cari, setCari] = useState("");
  const kodeFa = useMemo(() => pok.daftarMak.map((m) => m.kode), [pok.daftarMak]);
  /** kebutuhan tiap MAK dihitung dari semua kegiatannya, bukan hanya yang lolos saringan */
  const perMak = useMemo(() => {
    const peta = new Map<string, KegiatanRevisi[]>();
    for (const x of daftar) peta.set(x.mak, [...(peta.get(x.mak) ?? []), x]);
    return peta;
  }, [daftar]);

  const q = cari.trim().toLowerCase();
  const baris = daftar.filter(
    (x) =>
      (dana === "Semua" || x.dana === dana) &&
      (!q || [x.nomor ?? "", x.uraian, x.jenis, x.mak, namaAkun(akunDariMak(x.mak)), x.posisi, infoPengguna(x.oleh).nama].join(" ").toLowerCase().includes(q)),
  );
  const hal = useHalaman(baris, `${tahun}|${dana}|${q}`);

  const kosong = pok.memuat
    ? `Memuat FA Detail TA ${tahun}…`
    : !pok.dataPok
      ? `FA Detail TA ${tahun} belum diunggah, jadi MAK kegiatan belum bisa dibandingkan. Unggah di tabel Rencana Penarikan Dana.`
      : daftar.length === 0
        ? `Semua kegiatan TA ${tahun} memakai MAK yang sudah ada di FA Detail. Tidak ada yang perlu direvisi.`
        : "Tidak ada kegiatan yang cocok dengan saringan ini.";

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label="Outstanding revisi MAK">
      <div className="ph">
        <div>
          <h3>Outstanding Revisi MAK · TA {tahun}</h3>
          <p className="sub">
            {daftar.length > 0 ? (
              <>
                {daftar.length} kegiatan pada {perMak.size} MAK · total <b className="num">{rupiah(nilaiSemua(daftar))}</b>
                <br />
                Hilang otomatis setelah FA Detail memuat MAK-nya. Kecukupan pagu diperiksa di Pengesahan.
              </>
            ) : (
              "Kegiatan yang MAK-nya belum ada di Kertas Kerja POK (FA Detail)."
            )}
          </p>
        </div>
        <div className="tbar">
          <PilihTahun terkunci={terkunci} />
          <Saring
            label="Sumber dana"
            value={dana}
            onChange={setDana}
            opsi={[
              { value: "Semua", label: "Semua sumber dana" },
              { value: "RM", label: "RM" },
              { value: "BLU", label: "BLU" },
            ]}
          />
          <SearchBox id="cari-revisi-mak" value={cari} onChange={setCari} placeholder="Cari kegiatan, MAK, akun" />
        </div>
      </div>
      <div className="tw stack">
        <table className="tabel-mak-revisi">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>MAK yang dipakai</th>
              <th>Dana</th>
              <th>Posisi</th>
              <th>Dicatat oleh</th>
              <th className="r">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {hal.tampil.length === 0 && <EmptyRow cols={6}>{kosong}</EmptyRow>}
            {hal.tampil.map((x) => {
              const semak = perMak.get(x.mak) ?? [];
              return (
                <tr key={x.id}>
                  <td className="main">
                    <div>
                      <b>{x.uraian}</b>
                      <small className="sub-ref">
                        <Badge>{x.jenis}</Badge> {x.nomor && <span className="mono">{x.nomor} · </span>}
                        {tanggal(x.tanggal)}
                      </small>
                    </div>
                  </td>
                  <td data-label="MAK" className="full">
                    <span className="mono">{x.mak}</span>
                    <small className="sub-ref">{namaAkun(akunDariMak(x.mak))}</small>
                    <span className="tanda-mak">{bagianBelumAda(x.mak, kodeFa)} belum ada</span>
                  </td>
                  <td data-label="Dana">
                    <BadgeDana dana={x.dana} />
                  </td>
                  <td data-label="Posisi">
                    <Status tone={x.status ? TONE_BELANJA[x.status] : "w"}>{x.posisi}</Status>
                  </td>
                  <td data-label="Dicatat oleh">{infoPengguna(x.oleh).nama}</td>
                  <td className="r num" data-label="Nilai">
                    {x.nilai === undefined ? <span className="note">Belum ada HPS</span> : <b>{rupiah(x.nilai)}</b>}
                    {semak.length > 1 && (
                      <small className="sub-ref">
                        MAK ini: {semak.length} kegiatan, {rupiah(nilaiSemua(semak))}
                      </small>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={5}>Total {baris.length} kegiatan</td>
                <td className="r num">{rupiah(nilaiSemua(baris))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
    </section>
  );
}
