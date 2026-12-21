"use client";

/**
 * PERENCANAAN — Rencana Penarikan Dana (Halaman III DIPA) & Kertas Kerja POK (FA Detail SAKTI)
 * - Target per jenis belanja per bulan: diisi Perencanaan / Administrator (izin target.kelola), bisa lewat Excel.
 * - FA Detail: diunggah Perencanaan, Operator Pengadaan, atau Administrator (izin pok.unggah).
 * Target dipakai Dashboard (grafik Target vs Realisasi & Target per Jenis Belanja).
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import UnggahFaDetail from "@/components/UnggahFaDetail";
import { InputRupiah, PageHead } from "@/components/ui";
import { BULAN_12, NAMA_BULAN, bacaPeriode, bulanBerjalan, jenisBelanjaDariAkun, jumlah, tahunBerjalan, type Dana } from "@/lib/data";
import { desimal, rupiah, rupiahSingkat, tanggalJam } from "@/lib/format";
import { BARIS_TARGET, bacaExcelTarget, buatDraftTarget, isianDariTarget, tahunTersedia, totalIsian, type IsianTarget } from "@/lib/target";
import type { TargetPenarikan } from "@/lib/types";

export default function Perencanaan() {
  const { target, kegiatan, daftarMak, dataPok, boleh, simpanTarget, toast } = useStore();
  const bisaIsi = boleh("target.kelola");
  const bisaUnggah = boleh("pok.unggah");
  const tahunIni = tahunBerjalan();
  const daftarTahun = useMemo(() => {
    const s = new Set([...tahunTersedia(target, kegiatan, tahunIni), tahunIni - 1, tahunIni + 1]);
    return [...s].sort((a, b) => b - a);
  }, [target, kegiatan, tahunIni]);
  const [tahun, setTahun] = useState(tahunIni);
  const tersimpan = useMemo(() => isianDariTarget(target, tahun), [target, tahun]);
  const [isian, setIsian] = useState<IsianTarget>(tersimpan);
  const [diubah, setDiubah] = useState(false);
  const [unggah, setUnggah] = useState(false);
  const [membaca, setMembaca] = useState(false);
  const berkasRef = useRef<HTMLInputElement>(null);

  // Ikuti data tersimpan (ganti tahun / diperbarui pengguna lain) selama belum ada ketikan
  useEffect(() => {
    if (!diubah) setIsian(tersimpan);
  }, [tersimpan, diubah]);

  const atur = (kode: string, i: number, digit: string) => {
    setIsian((prev) => ({ ...prev, [kode]: (prev[kode] ?? Array(12).fill(0)).map((v, j) => (j === i ? Number(digit || 0) : v)) }));
    setDiubah(true);
  };
  const batal = () => {
    setIsian(tersimpan);
    setDiubah(false);
  };

  // Pagu per baris dari FA Detail aktif (hanya bila FA Detail untuk tahun yang sama)
  const paguBerlaku = Boolean(dataPok) && (dataPok?.sumber.tahun ?? tahunIni) === tahun;
  const paguBaris = (dana: Dana, jenis: string) =>
    jumlah(daftarMak.filter((m) => m.dana === dana && jenisBelanjaDariAkun(m.akun) === jenis).map((m) => m.pagu));

  const simpan = async () => {
    const baris: TargetPenarikan[] = BARIS_TARGET.flatMap((b) =>
      (isian[b.kode] ?? Array(12).fill(0)).map((nilai, i) => ({ tahun, dana: b.dana, jenis: b.jenis, bulan: i + 1, nilai })),
    );
    const r = await simpanTarget(tahun, baris);
    if (!r) return;
    setDiubah(false);
    toast(r.berubah ? `Target TA ${tahun} tersimpan · ${r.berubah} sel diubah` : "Belum ada perubahan untuk disimpan");
  };

  const unduhDraft = () => {
    const url = URL.createObjectURL(buatDraftTarget(tahun, isian));
    const a = document.createElement("a");
    a.href = url;
    a.download = `draft-hal-iii-dipa-${tahun}.xlsx`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const bacaBerkas = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setMembaca(true);
    const h = await bacaExcelTarget(f);
    setMembaca(false);
    if ("galat" in h) return toast(h.galat);
    setIsian((prev) => ({ ...prev, ...h.isian }));
    setDiubah(true);
    toast(`${h.terisi} baris jenis belanja dibaca dari Excel — periksa lalu klik Simpan Target`);
  };

  const total = totalIsian(isian);
  const perBulan = BULAN_12.map((_, i) => jumlah(BARIS_TARGET.map((b) => isian[b.kode]?.[i] ?? 0)));
  const kumulatif = perBulan.reduce<number[]>((acc, v, i) => [...acc, (acc[i - 1] ?? 0) + v], []);
  const subtotal = (dana: Dana) => BULAN_12.map((_, i) => jumlah(BARIS_TARGET.filter((b) => b.dana === dana).map((b) => isian[b.kode]?.[i] ?? 0)));
  const paguTotal = paguBerlaku ? jumlah(BARIS_TARGET.map((b) => paguBaris(b.dana, b.jenis))) : 0;

  // Ringkasan FA Detail aktif
  const fa = {
    pagu: jumlah(daftarMak.map((m) => m.pagu)),
    blokir: jumlah(daftarMak.map((m) => m.lock)),
    realisasi: jumlah(daftarMak.map((m) => m.realisasi)),
    sisa: jumlah(daftarMak.map((m) => m.sisa)),
  };
  const pFa = bacaPeriode(dataPok?.sumber.periode);
  const faUsang = pFa !== null && (pFa.tahun < tahunIni || (pFa.tahun === tahunIni && pFa.bulan < bulanBerjalan()));

  const selSelisih = (selisih: number) => (
    <td className={`r num ${selisih === 0 ? "cocok" : "selisih"}`} title={selisih === 0 ? "Total target sama dengan pagu" : "Total target belum sama dengan pagu POK"}>
      {selisih === 0 ? "✓" : `${selisih > 0 ? "+" : "−"}${rupiah(Math.abs(selisih))}`}
    </td>
  );

  const barisDana = (dana: Dana) => {
    const rows = BARIS_TARGET.filter((b) => b.dana === dana);
    const sub = subtotal(dana);
    const paguSub = paguBerlaku ? jumlah(rows.map((b) => paguBaris(b.dana, b.jenis))) : 0;
    return (
      <>
        {rows.map((b) => {
          const v = isian[b.kode] ?? Array(12).fill(0);
          const tot = jumlah(v);
          const pagu = paguBerlaku ? paguBaris(b.dana, b.jenis) : 0;
          return (
            <tr key={b.kode}>
              <th scope="row" className="target-jenis">
                <b>{b.nama}</b>
                <span className={`badge ${b.dana === "BLU" ? "w" : "i"}`}>{b.dana}</span>
              </th>
              {v.map((x, i) =>
                bisaIsi ? (
                  <td key={i} className="target-sel">
                    <InputRupiah value={x ? String(x) : ""} onChange={(d) => atur(b.kode, i, d)} aria-label={`${b.label} ${NAMA_BULAN[i]} ${tahun}`} />
                  </td>
                ) : (
                  <td key={i} className="r num">
                    {x ? rupiah(x) : "-"}
                  </td>
                ),
              )}
              <td className="r num target-total">{rupiah(tot)}</td>
              <td className="r num">{paguBerlaku ? rupiah(pagu) : "—"}</td>
              {paguBerlaku ? selSelisih(tot - pagu) : <td className="r">—</td>}
            </tr>
          );
        })}
        <tr className="target-sub">
          <th scope="row">Subtotal {dana}</th>
          {sub.map((x, i) => (
            <td key={i} className="r num">
              {x ? rupiahSingkat(x) : "-"}
            </td>
          ))}
          <td className="r num target-total">{rupiah(jumlah(sub))}</td>
          <td className="r num">{paguBerlaku ? rupiah(paguSub) : "—"}</td>
          {paguBerlaku ? selSelisih(jumlah(sub) - paguSub) : <td className="r">—</td>}
        </tr>
      </>
    );
  };

  return (
    <>
      <PageHead
        title="Perencanaan"
        subtitle="Rencana penarikan dana per jenis belanja per bulan (Halaman III DIPA) dan Kertas Kerja POK dari FA Detail SAKTI. Target dipakai grafik Target vs Realisasi di Dashboard."
      />

      <section className="panel target-panel" aria-label="Rencana penarikan dana">
        <div className="ph">
          <div>
            <h3>Rencana Penarikan Dana · Halaman III DIPA</h3>
            <p className="sub">
              TA {tahun} · total target <b className="num">{rupiah(total)}</b>
              {paguBerlaku && (
                <>
                  {" "}
                  · pagu POK <b className="num">{rupiah(paguTotal)}</b>
                </>
              )}
              {!bisaIsi && " · hanya Perencanaan dan Administrator yang dapat mengubah target"}
            </p>
          </div>
          <div className="tbar">
            <label className="sel" title={diubah ? "Simpan atau batalkan perubahan sebelum ganti tahun" : undefined}>
              <span className="sr">Tahun anggaran</span>
              <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))} disabled={diubah}>
                {daftarTahun.map((t) => (
                  <option key={t} value={t}>
                    TA {t}
                  </option>
                ))}
              </select>
            </label>
            {bisaIsi && (
              <>
                <button type="button" className="btn soft sm" onClick={unduhDraft}>
                  <Icon name="download" />
                  Draft Excel
                </button>
                <button type="button" className="btn soft sm" onClick={() => berkasRef.current?.click()} disabled={membaca}>
                  <Icon name="upload" />
                  {membaca ? "Membaca…" : "Upload Excel"}
                </button>
                <input ref={berkasRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={bacaBerkas} />
              </>
            )}
          </div>
        </div>

        <div className="tw target-tw">
          <table className="target-tabel">
            <thead>
              <tr>
                <th>Jenis Belanja</th>
                {BULAN_12.map((b) => (
                  <th key={b} className="r">
                    {b}
                  </th>
                ))}
                <th className="r">Total</th>
                <th className="r">Pagu POK</th>
                <th className="r">Selisih</th>
              </tr>
            </thead>
            <tbody>
              {barisDana("RM")}
              {barisDana("BLU")}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total per bulan</th>
                {perBulan.map((x, i) => (
                  <td key={i} className="r num">
                    {x ? rupiahSingkat(x) : "-"}
                  </td>
                ))}
                <td className="r num target-total">{rupiah(total)}</td>
                <td className="r num">{paguBerlaku ? rupiah(paguTotal) : "—"}</td>
                {paguBerlaku ? selSelisih(total - paguTotal) : <td className="r">—</td>}
              </tr>
              <tr className="target-kum">
                <th scope="row">Kumulatif</th>
                {kumulatif.map((x, i) => (
                  <td key={i} className="r num">
                    {total ? `${desimal((x / total) * 100)}%` : "-"}
                  </td>
                ))}
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>

        {bisaIsi && (
          <div className="target-aksi">
            <span className="note">
              {diubah ? "Ada perubahan yang belum disimpan." : "Ketik nilai rupiah per bulan, atau isi lewat Draft Excel lalu Upload Excel."}
              {paguBerlaku && " Kolom Selisih ✓ berarti total target sama dengan pagu POK."}
            </span>
            {diubah && (
              <button type="button" className="btn soft" onClick={batal}>
                Batalkan perubahan
              </button>
            )}
            <button type="button" className="btn acc" onClick={simpan} disabled={!diubah}>
              <Icon name="check" />
              Simpan Target
            </button>
          </div>
        )}
      </section>

      <section className="panel" aria-label="Kertas Kerja POK">
        <div className="ph">
          <div>
            <h3>Kertas Kerja POK · FA Detail SAKTI</h3>
            <p className="sub">
              {dataPok
                ? `Periode ${dataPok.sumber.periode || "-"}${dataPok.sumber.diunggah ? ` · diunggah ${tanggalJam(dataPok.sumber.diunggah)}` : ""}`
                : "Belum ada FA Detail yang diunggah."}
            </p>
          </div>
          {bisaUnggah && (
            <button type="button" className="btn dark sm" onClick={() => setUnggah(true)}>
              <Icon name="upload" />
              Upload FA Detail
            </button>
          )}
        </div>
        {faUsang && (
          <p className="grafik-kosong">
            <Icon name="info" />
            <span>FA Detail masih periode {dataPok?.sumber.periode}. Upload FA Detail terbaru agar pagu, blokir, dan realisasi sesuai hari ini.</span>
          </p>
        )}
        {dataPok && (
          <div className="chart-stats fa-ringkas">
            <div>
              <span>Pagu</span>
              <b className="num">{rupiahSingkat(fa.pagu)}</b>
              <small>{dataPok.sumber.file || "FA Detail"}</small>
            </div>
            <div>
              <span>Blokir</span>
              <b className="num">{rupiahSingkat(fa.blokir)}</b>
              <small>{fa.blokir ? "kolom Lock Pagu SAKTI" : "tanpa blokir"}</small>
            </div>
            <div>
              <span>Realisasi</span>
              <b className="num">{rupiahSingkat(fa.realisasi)}</b>
              <small>{fa.pagu ? `${desimal((fa.realisasi / fa.pagu) * 100)}% dari pagu` : "-"}</small>
            </div>
            <div>
              <span>Sisa anggaran</span>
              <b className="num good">{rupiahSingkat(fa.sisa)}</b>
              <small>pagu − blokir − realisasi</small>
            </div>
          </div>
        )}
        <p className="note" style={{ marginTop: 12 }}>
          Rincian per MAK ada di <Link href="/dashboard">Dashboard → Kertas Kerja POK</Link>.
          {!bisaUnggah && " Upload dilakukan Perencanaan, Operator Pengadaan, atau Administrator."}
        </p>
      </section>

      {unggah && <UnggahFaDetail onClose={() => setUnggah(false)} />}
    </>
  );
}
