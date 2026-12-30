"use client";

/**
 * Menu Perencanaan: daftar MAK yang sudah dipakai Kwitansi, Kontrak, atau belanja lain tetapi belum ada di FA Detail.
 * Inilah kode yang perlu masuk revisi kertas kerja; begitu FA Detail revisinya diunggah, barisnya hilang sendiri.
 */
import { useMemo } from "react";
import { useStore } from "@/components/StoreProvider";
import { BadgeDana, Paginasi, useHalaman } from "@/components/ui";
import { useMakBelumAda } from "@/components/usePokTahun";
import { rupiah } from "@/lib/format";
import { akunDariMak, danaDariAkun } from "@/lib/mak";
import { nilaiPaket } from "@/lib/pengadaan";

interface BarisMak {
  mak: string;
  nilai: number;
  dokumen: { id: string; uraian: string }[];
}

export default function MakMenungguRevisi({ tahun }: { tahun: number }) {
  const { paket, kegiatan, namaAkun } = useStore();
  const belumAda = useMakBelumAda(tahun);
  const baris = useMemo(() => {
    const peta = new Map<string, BarisMak>();
    const tambah = (mak: string, id: string, uraian: string, nilai: number) => {
      const b = peta.get(mak) ?? { mak, nilai: 0, dokumen: [] };
      b.nilai += nilai;
      b.dokumen.push({ id, uraian });
      peta.set(mak, b);
    };
    // belanja yang belum disahkan, ditambah paket yang belum menjadi belanja (nilainya masih perkiraan)
    for (const k of kegiatan) if (!k.pengesahan && Number(k.tanggal.slice(0, 4)) === tahun && belumAda(k.mak)) tambah(k.mak, k.id, k.uraian, k.nilai);
    for (const p of paket) if (!p.pengajuanId && p.tahun === tahun && belumAda(p.mak)) tambah(p.mak, p.id, p.pekerjaan, nilaiPaket(p));
    return [...peta.values()].sort((a, b) => a.mak.localeCompare(b.mak));
  }, [kegiatan, paket, tahun, belumAda]);

  const hal = useHalaman(baris, String(tahun));

  if (baris.length === 0) return null;
  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label="MAK menunggu revisi FA Detail">
      <div className="ph">
        <div>
          <h3>MAK menunggu revisi FA Detail</h3>
          <p className="sub">
            {baris.length} MAK sudah dipakai di TA {tahun} tetapi belum ada di kertas kerja. Belanjanya belum bisa disahkan sampai FA Detail hasil revisi diunggah.
          </p>
        </div>
      </div>
      <div className="tw stack">
        <table className="tabel-mak-revisi">
          <thead>
            <tr>
              <th>MAK</th>
              <th>Dana</th>
              <th>Dipakai untuk</th>
              <th className="r">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {hal.tampil.map((b) => (
              <tr key={b.mak}>
                <td className="main">
                  <div>
                    <span className="mono">{b.mak}</span>
                    <small className="sub-ref">{namaAkun(akunDariMak(b.mak))}</small>
                  </div>
                </td>
                <td data-label="Dana">
                  <BadgeDana dana={danaDariAkun(akunDariMak(b.mak))} />
                </td>
                <td data-label="Dipakai untuk" className="full">
                  {b.dokumen.map((d) => (
                    <div key={d.id}>
                      {d.uraian} <span className="mono note">{d.id}</span>
                    </div>
                  ))}
                </td>
                <td className="r num" data-label="Nilai">
                  <b>{rupiah(b.nilai)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="MAK" onPindah={hal.pindah} />}
    </section>
  );
}
