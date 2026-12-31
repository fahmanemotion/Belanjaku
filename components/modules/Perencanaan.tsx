"use client";

/**
 * PERENCANAAN — Rencana Penarikan Dana (Halaman III DIPA) & Kertas Kerja POK (FA Detail SAKTI)
 * - Dua tabel di atas bergantian lewat tombolnya (v137): Rencana Penarikan Dana, dan Outstanding Revisi MAK = kegiatan yang MAK-nya
 *   belum ada di FA Detail (components/OutstandingRevisiMak.tsx).
 * - Target per jenis belanja per bulan: diisi Perencanaan / Administrator (izin target.kelola),
 *   langsung di sel tabel atau lewat Draft Excel → Upload Excel.
 * - Aturan RPD: target baru bisa diisi setelah FA Detail tahun anggaran yang sama diunggah, dan total target
 *   per jenis belanja tidak boleh melebihi pagu FA Detail (baris merah + notifikasi; diperiksa juga di server); kurang dari pagu ditandai kuning.
 * - FA Detail: diunggah Perencanaan atau Administrator (izin pok.unggah).
 * - Blokir anggaran manual per detail (KRO → … → Detail): components/BlokirAnggaran.tsx (izin target.kelola).
 * Target dipakai Dashboard (grafik Target vs Realisasi & Target per Jenis Belanja).
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Icon from "@/components/Icon";
import BlokirAnggaran from "@/components/BlokirAnggaran";
import PilihTahun from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import UnggahFaDetail from "@/components/UnggahFaDetail";
import OutstandingRevisiMak from "@/components/OutstandingRevisiMak";
import { InputRupiah, PageHead } from "@/components/ui";
import { usePokTahun } from "@/components/usePokTahun";
import { BULAN_12, NAMA_BULAN, faDetailUsang, jumlah, type Dana } from "@/lib/data";
import { desimal, rupiah, rupiahSingkat, tanggalJam } from "@/lib/format";
import { kegiatanRevisi } from "@/lib/revisiMak";
import {
  BARIS_TARGET,
  bacaExcelTarget,
  barisKurangPagu,
  barisMelebihiPagu,
  buatDraftTarget,
  isianDariTarget,
  totalIsian,
  type IsianTarget,
  type PaguTarget,
} from "@/lib/target";
import type { TargetPenarikan } from "@/lib/types";
import { simpanBerkas } from "@/lib/xlsx";

export default function Perencanaan() {
  const { target, blokir, boleh, simpanTarget, muatPaguTarget, dataPokFa, tahunAktif: tahun, pilihTahun, versiPok, kegiatan, paket, barisBelanja, tabelPerencanaan: tabel, pilihTabelPerencanaan: setTabel, toast } = useStore();
  const bisaIsi = boleh("target.kelola");
  const bisaUnggah = boleh("pok.unggah");
  /** FA Detail tahun anggaran terpilih (ringkasan di bawah & blokir anggaran) */
  const pok = usePokTahun(tahun);
  const { dataPok, daftarMak } = pok;
  const revisi = useMemo(() => {
    if (!dataPok) return [];
    const ada = new Set(daftarMak.map((m) => m.kode));
    return kegiatanRevisi({ kegiatan, paket, baris: barisBelanja }, tahun, (mak) => !ada.has(mak));
  }, [dataPok, daftarMak, kegiatan, paket, barisBelanja, tahun]);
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

  // Pagu FA Detail aktif tahun terpilih: dimuat ulang saat ganti tahun atau FA Detail baru diunggah
  const [ulang, setUlang] = useState(0);
  const kunciPagu = `${tahun}|${dataPokFa?.sumber.tahun ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}|${versiPok}|${ulang}`;
  const [hasilPagu, setHasilPagu] = useState<{ kunci: string; pagu: PaguTarget | null; galat?: string } | null>(null);
  useEffect(() => {
    let batal = false;
    muatPaguTarget(tahun).then(
      (pagu) => !batal && setHasilPagu({ kunci: kunciPagu, pagu }),
      (e: Error) => !batal && setHasilPagu({ kunci: kunciPagu, pagu: null, galat: e.message }),
    );
    return () => {
      batal = true;
    };
  }, [kunciPagu, tahun, muatPaguTarget]);
  const hasilKini = hasilPagu?.kunci === kunciPagu ? hasilPagu : null;
  const memuatPagu = hasilKini === null;
  const galatPagu = hasilKini?.galat ?? "";
  const pagu = hasilKini?.pagu ?? null;
  /** aturan RPD: target hanya bisa diisi bila FA Detail tahun ini sudah diunggah */
  const adaFa = pagu !== null;
  const bisaUbah = bisaIsi && adaFa;
  const paguBaris = (kode: string) => pagu?.pagu[kode] ?? 0;
  const lebih = pagu ? barisMelebihiPagu(isian, pagu) : [];
  const kurang = pagu ? barisKurangPagu(isian, pagu) : [];

  const atur = (kode: string, i: number, digit: string) => {
    setIsian((prev) => ({ ...prev, [kode]: (prev[kode] ?? Array(12).fill(0)).map((v, j) => (j === i ? Number(digit || 0) : v)) }));
    setDiubah(true);
  };
  const batal = () => {
    setIsian(tersimpan);
    setDiubah(false);
  };

  const simpan = async () => {
    if (!adaFa) return toast(`Upload FA Detail TA ${tahun} terlebih dahulu`);
    if (lebih.length) return toast("Target melebihi pagu FA Detail — kurangi baris yang ditandai merah lebih dulu");
    const baris: TargetPenarikan[] = BARIS_TARGET.flatMap((b) =>
      (isian[b.kode] ?? Array(12).fill(0)).map((nilai, i) => ({ tahun, dana: b.dana, jenis: b.jenis, bulan: i + 1, nilai })),
    );
    const r = await simpanTarget(tahun, baris);
    if (!r) return;
    setDiubah(false);
    toast(r.berubah ? `Target TA ${tahun} tersimpan · ${r.berubah} sel diubah` : "Belum ada perubahan untuk disimpan");
  };

  const unduhDraft = () => {
    simpanBerkas(buatDraftTarget(tahun, isian, pagu), `draft-hal-iii-dipa-${tahun}.xlsx`);
  };
  const bacaBerkas = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !pagu) return;
    setMembaca(true);
    const h = await bacaExcelTarget(f);
    setMembaca(false);
    if ("galat" in h) return toast(h.galat);
    const n = barisMelebihiPagu({ ...isian, ...h.isian }, pagu).length;
    setIsian((prev) => ({ ...prev, ...h.isian }));
    setDiubah(true);
    toast(
      n
        ? `${h.terisi} baris dibaca dari Excel — ${n} jenis belanja melebihi pagu FA Detail, perbaiki baris merah sebelum menyimpan`
        : `${h.terisi} baris jenis belanja dibaca dari Excel — periksa lalu klik Simpan Target`,
    );
  };

  const total = totalIsian(isian);
  const perBulan = BULAN_12.map((_, i) => jumlah(BARIS_TARGET.map((b) => isian[b.kode]?.[i] ?? 0)));
  const kumulatif = perBulan.reduce<number[]>((acc, v, i) => [...acc, (acc[i - 1] ?? 0) + v], []);
  const subtotal = (dana: Dana) => BULAN_12.map((_, i) => jumlah(BARIS_TARGET.filter((b) => b.dana === dana).map((b) => isian[b.kode]?.[i] ?? 0)));
  const paguTotal = jumlah(BARIS_TARGET.map((b) => paguBaris(b.kode)));

  // Ringkasan FA Detail aktif
  const fa = {
    pagu: jumlah(daftarMak.map((m) => m.pagu)),
    blokir: jumlah(daftarMak.map((m) => m.lock)),
    realisasi: jumlah(daftarMak.map((m) => m.realisasi)),
    sisa: jumlah(daftarMak.map((m) => m.sisa)),
  };
  const blokirManual = blokir.filter((b) => b.tahun === tahun).length;
  const faUsang = faDetailUsang(dataPok?.sumber.periode, tahun);

  const selPagu = (nilai: number) => <td className="r num">{adaFa ? rupiah(nilai) : "—"}</td>;
  const selSelisih = (selisih: number) => {
    if (!adaFa) return <td className="r">—</td>;
    if (selisih === 0)
      return (
        <td className="r num cocok" title="Total target sama dengan pagu FA Detail">
          ✓
        </td>
      );
    if (selisih > 0)
      return (
        <td className="r num lebih" title="Total target melebihi pagu FA Detail">
          +{rupiah(selisih)}
          <small>melebihi pagu</small>
        </td>
      );
    return (
      <td className="r num kurang" title="Total target masih kurang dari pagu FA Detail">
        −{rupiah(-selisih)}
        <small>kurang dari pagu</small>
      </td>
    );
  };

  const barisDana = (dana: Dana) => {
    const rows = BARIS_TARGET.filter((b) => b.dana === dana);
    const sub = subtotal(dana);
    const paguSub = jumlah(rows.map((b) => paguBaris(b.kode)));
    return (
      <>
        {rows.map((b) => {
          const v = isian[b.kode] ?? Array(12).fill(0);
          const tot = jumlah(v);
          const p = paguBaris(b.kode);
          const over = adaFa && tot > p;
          const under = adaFa && tot < p;
          return (
            <tr key={b.kode} className={over ? "target-lebih" : under ? "target-kurang" : undefined}>
              <th scope="row" className="target-jenis">
                <b>{b.nama}</b>
                <span className={`badge ${b.dana === "BLU" ? "w" : "i"}`}>{b.dana}</span>
                {over && (
                  <span className="badge target-lebih-badge" title={`Total target melebihi pagu FA Detail sebesar ${rupiah(tot - p)}`}>
                    Melebihi pagu
                  </span>
                )}
                {under && (
                  <span className="badge target-kurang-badge" title={`Total target masih kurang dari pagu FA Detail sebesar ${rupiah(p - tot)}`}>
                    Kurang dari pagu
                  </span>
                )}
              </th>
              {v.map((x, i) =>
                bisaUbah ? (
                  <td key={i} className="target-sel">
                    <InputRupiah
                      value={x ? String(x) : ""}
                      onChange={(d) => atur(b.kode, i, d)}
                      aria-label={`${b.label} ${NAMA_BULAN[i]} ${tahun}`}
                      aria-invalid={over || undefined}
                    />
                  </td>
                ) : (
                  <td key={i} className="r num">
                    {x ? rupiah(x) : "-"}
                  </td>
                ),
              )}
              <td className="r num target-total">{rupiah(tot)}</td>
              {selPagu(p)}
              {selSelisih(tot - p)}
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
          {selPagu(paguSub)}
          {selSelisih(jumlah(sub) - paguSub)}
        </tr>
      </>
    );
  };

  const kunciTahun = diubah ? "Simpan atau batalkan perubahan target sebelum ganti tahun" : undefined;
  const catatan = !adaFa
    ? memuatPagu
      ? "Memeriksa FA Detail…"
      : `Target bisa diisi setelah FA Detail TA ${tahun} diunggah.`
    : lebih.length
      ? "Kurangi target yang melebihi pagu (baris merah) sebelum menyimpan."
      : diubah
        ? "Ada perubahan yang belum disimpan."
        : "Ketik nilai rupiah langsung di sel tabel, atau isi lewat Draft Excel lalu Upload Excel.";

  return (
    <>
      <PageHead
        title="Perencanaan"
        subtitle="Rencana penarikan dana per jenis belanja per bulan (Halaman III DIPA) dan Kertas Kerja POK dari FA Detail SAKTI. Target dipakai grafik Target vs Realisasi di Dashboard."
      />

      <div className="tab-tampilan" role="group" aria-label="Tabel perencanaan">
        <button type="button" className={tabel === "rpd" ? "on" : ""} aria-pressed={tabel === "rpd"} onClick={() => setTabel("rpd")}>
          <Icon name="calendar" />
          <span className="tab-teks">
            <b>Rencana Penarikan Dana</b>
            <small>{diubah ? "Ada perubahan yang belum disimpan" : `Halaman III DIPA · ${rupiahSingkat(total)}`}</small>
          </span>
        </button>
        <button type="button" className={tabel === "revisi" ? "on" : ""} aria-pressed={tabel === "revisi"} onClick={() => setTabel("revisi")}>
          <Icon name="clipboard" />
          <span className="tab-teks">
            <b>Outstanding Revisi MAK</b>
            <small>{revisi.length ? `Belum ada di FA Detail · ${rupiahSingkat(jumlah(revisi.map((x) => x.nilai ?? 0)))}` : pok.memuat ? "Memeriksa FA Detail…" : dataPok ? "Semua MAK sudah ada di FA Detail" : `FA Detail TA ${tahun} belum diunggah`}</small>
          </span>
          {revisi.length > 0 && <span className="count">{revisi.length}</span>}
        </button>
      </div>

      {tabel === "revisi" ? (
        <OutstandingRevisiMak tahun={tahun} daftar={revisi} pok={pok} terkunci={kunciTahun} />
      ) : (
      <section className="panel target-panel" aria-label="Rencana penarikan dana">
        <div className="ph">
          <div>
            <h3>Rencana Penarikan Dana · Halaman III DIPA</h3>
            <p className="sub">
              TA {tahun} · total target <b className="num">{rupiah(total)}</b>
              {adaFa && (
                <>
                  {" "}
                  · pagu FA Detail <b className="num">{rupiah(paguTotal)}</b>
                  {pagu?.periode && ` (${pagu.periode})`}
                </>
              )}
              {!bisaIsi && " · hanya Perencanaan dan Administrator yang dapat mengubah target"}
            </p>
          </div>
          <div className="tbar">
            <PilihTahun terkunci={kunciTahun} />
            {bisaIsi && (
              <>
                <button
                  type="button"
                  className="btn soft sm"
                  onClick={unduhDraft}
                  disabled={!adaFa}
                  title={adaFa ? "Unduh draft Excel berisi target saat ini dan pagu FA Detail" : `Upload FA Detail TA ${tahun} terlebih dahulu`}
                >
                  <Icon name="download" />
                  Draft Excel
                </button>
                <button
                  type="button"
                  className="btn soft sm"
                  onClick={() => berkasRef.current?.click()}
                  disabled={membaca || !adaFa}
                  title={adaFa ? undefined : `Upload FA Detail TA ${tahun} terlebih dahulu`}
                >
                  <Icon name="upload" />
                  {membaca ? "Membaca…" : "Upload Excel"}
                </button>
                <input ref={berkasRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={bacaBerkas} />
              </>
            )}
          </div>
        </div>

        {galatPagu ? (
          <div className="rpd-info" role="alert">
            <Icon name="info" />
            <span>Pagu FA Detail TA {tahun} gagal dimuat: {galatPagu}</span>
            <button type="button" className="btn soft sm" onClick={() => setUlang((x) => x + 1)}>
              Coba lagi
            </button>
          </div>
        ) : (
          !memuatPagu &&
          !adaFa && (
            <div className="rpd-info" role="status">
              <Icon name="lock" />
              <span>
                <b>Upload FA Detail TA {tahun} terlebih dahulu.</b> Rencana penarikan dana baru bisa diisi setelah pagu dari FA Detail SAKTI tersedia, agar
                target per jenis belanja bisa disesuaikan dengan pagunya.
                {!bisaUnggah && " Upload dilakukan Perencanaan atau Administrator."}
              </span>
              {bisaUnggah && (
                <button type="button" className="btn dark sm" onClick={() => setUnggah(true)}>
                  <Icon name="upload" />
                  Upload FA Detail
                </button>
              )}
            </div>
          )
        )}

        {lebih.length > 0 && (
          <div className="rpd-info bahaya" role="alert">
            <Icon name="info" />
            <span>
              <b>Target melebihi pagu FA Detail TA {tahun}:</b>{" "}
              {lebih.map((x, i) => (
                <span key={x.baris.kode}>
                  {i > 0 && " · "}
                  {x.baris.label} lebih <b className="num">{rupiah(x.lebih)}</b>
                </span>
              ))}
              . {bisaUbah ? "Kurangi target pada baris merah sampai kolom Selisih tidak plus — target belum bisa disimpan selama masih melebihi pagu." : "Perencanaan perlu menyesuaikan target ini."}
            </span>
          </div>
        )}

        {kurang.length > 0 && (
          <div className="rpd-info" role="status">
            <Icon name="info" />
            <span>
              <b>Target kurang dari pagu FA Detail TA {tahun}:</b>{" "}
              {kurang.map((x, i) => (
                <span key={x.baris.kode}>
                  {i > 0 && " · "}
                  {x.baris.label} kurang <b className="num">{rupiah(x.kurang)}</b>
                </span>
              ))}
              . {bisaUbah ? "Lengkapi target pada baris kuning sampai kolom Selisih ✓ agar seluruh pagu terencana penarikannya." : "Perencanaan perlu melengkapi target ini."}
            </span>
          </div>
        )}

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
                <th className="r">Pagu FA Detail</th>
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
                {selPagu(paguTotal)}
                {selSelisih(total - paguTotal)}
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
              {catatan}
              {adaFa && " Selisih: ✓ sama dengan pagu FA Detail · plus (merah) melebihi pagu, tidak bisa disimpan · minus (kuning) kurang dari pagu."}
            </span>
            {diubah && (
              <button type="button" className="btn soft" onClick={batal}>
                Batalkan perubahan
              </button>
            )}
            <button
              type="button"
              className="btn acc"
              onClick={simpan}
              disabled={!diubah || !adaFa || lebih.length > 0}
              title={!adaFa ? `Upload FA Detail TA ${tahun} terlebih dahulu` : lebih.length ? "Masih ada target yang melebihi pagu FA Detail" : undefined}
            >
              <Icon name="check" />
              Simpan Target
            </button>
          </div>
        )}
      </section>
      )}

      {/* hanya di tabel Rencana Penarikan Dana (v138); disembunyikan, bukan dilepas, supaya isian blokir yang sedang diketik tidak hilang */}
      <div hidden={tabel !== "rpd"}>
      <section className="panel" aria-label="Kertas Kerja POK">
        <div className="ph">
          <div>
            <h3>Kertas Kerja POK · FA Detail SAKTI</h3>
            <p className="sub">
              {dataPok
                ? `TA ${tahun} · periode ${dataPok.sumber.periode || "-"}${dataPok.sumber.diunggah ? ` · diunggah ${tanggalJam(dataPok.sumber.diunggah)}` : ""}`
                : pok.memuat
                  ? `Memuat FA Detail TA ${tahun}…`
                  : `Belum ada FA Detail TA ${tahun} yang diunggah.`}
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
              <small>
                {blokirManual ? `${blokirManual} detail diblokir manual` : fa.blokir ? "kolom Lock Pagu SAKTI" : "tanpa blokir"}
              </small>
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
          {!bisaUnggah && " Upload dilakukan Perencanaan atau Administrator."}
        </p>
      </section>

      <BlokirAnggaran tahun={tahun} pok={pok} />
      </div>

      {unggah && (
        <UnggahFaDetail
          onClose={() => setUnggah(false)}
          // tahun berkas langsung dibuka, kecuali masih ada target yang belum disimpan
          onTersimpan={(t) => !diubah && pilihTahun(t)}
        />
      )}
    </>
  );
}
