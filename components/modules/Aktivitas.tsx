"use client";

/**
 * Riwayat Aktivitas — jejak audit seluruh tindakan operator, dalam bentuk tabel per tanggal.
 * Menjawab: siapa melakukan apa, kapan, pada dokumen mana, dan apa yang berubah.
 * Rincian perubahan (Sebelum → Sesudah) ringkas di kolom Rincian; tombol panah membuka tabel perubahan lengkap.
 * Saringan, pencarian, dan jumlahnya dikerjakan database atas SEMUA catatan; yang diunduh hanya halaman yang dibuka (v156, RPC cari_aktivitas).
 * Klik nomor paket (PKT-…), nomor dokumen (BLJ-…), atau nomor rekap (CAIR-… / SAH-…) untuk "melacak" seluruh perjalanannya dari awal.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { Badge, BadgeDana, PageHead, Paginasi, Saring, SearchBox, Status, TONE_BELANJA, useNomorHalaman } from "@/components/ui";
import { JENIS_AKTIVITAS, MODUL_AKTIVITAS, labelModul } from "@/lib/data";
import { NAMA_POSISI, namaTahap } from "@/lib/pengadaan";
import { desimal, hariIni, inisial, jam, rupiah, selisihHari, tanggal, tanggalJam, tanggalPanjang } from "@/lib/format";
import type { Aktivitas as TAktivitas, HalamanAktivitas, JenisAktivitas, ModulAktivitas, RingkasanAktivitas, SaringAktivitas } from "@/lib/types";

type FilterJenis = "Semua" | JenisAktivitas;
type FilterModul = "Semua" | ModulAktivitas;
type FilterPeriode = "Semua" | "hari" | "7hari" | "bulan";

/** jumlah kolom tabel aktivitas (untuk baris tanggal & baris rincian) */
const KOLOM = 7;
/** baris per permintaan saat ekspor (batas RPC cari_aktivitas) */
const BARIS_EKSPOR = 1000;
/** jeda mengetik sebelum database mencari */
const JEDA_CARI = 350;
/** tanggal ISO n hari sebelumnya */
const mundur = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
};
const tglDari = (a: TAktivitas) => a.waktu.slice(0, 10);
const infoJenis = (j: JenisAktivitas) => JENIS_AKTIVITAS.find((x) => x.value === j)!;

export default function Aktivitas() {
  const { versiAktivitas, cariAktivitas, ringkasanAktivitas, pantauAktivitas, kegiatan, rekap, paket, pengguna, infoPengguna, boleh, jejakDokumen } = useStore();
  // Tanpa izin "aktivitas.semua" (mis. Operator Pengadaan), database hanya mengirim aktivitas sendiri + aktivitas dokumen belanja
  const lihatSemua = boleh("aktivitas.semua");
  // "Hari ini" baru dihitung di browser agar tidak berbeda dengan hasil render server
  const [hari, setHari] = useState<string | null>(null);
  useEffect(() => setHari(hariIni()), []);

  const [operator, setOperator] = useState("Semua");
  const [jenis, setJenis] = useState<FilterJenis>("Semua");
  const [modul, setModul] = useState<FilterModul>("Semua");
  const [periode, setPeriode] = useState<FilterPeriode>("Semua");
  const [cari, setCari] = useState("");
  const [lacak, setLacak] = useState<string | null>(null);
  /** riwayat lengkap dokumen yang dilacak, urut dari awal */
  const [jejak, setJejak] = useState<{ id: string; isi: TAktivitas[] } | null>(null);
  /** halaman yang tampil; tetap tampil (redup) selama halaman berikutnya dimuat */
  const [data, setData] = useState<HalamanAktivitas | null>(null);
  const [ringkasan, setRingkasan] = useState<RingkasanAktivitas | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [mengekspor, setMengekspor] = useState(false);
  /** baris yang rinciannya dibuka; semuaRinci = buka semua */
  const [terbuka, setTerbuka] = useState<Set<string>>(new Set());
  const [semuaRinci, setSemuaRinci] = useState(false);
  const bukaTutup = (id: string) =>
    setTerbuka((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  // aktivitas pengguna lain hanya dipantau selama menu ini terbuka
  useEffect(() => pantauAktivitas(), [pantauAktivitas]);

  useEffect(() => {
    if (!lacak) return;
    let batal = false;
    jejakDokumen(lacak).then((x) => !batal && setJejak({ id: lacak, isi: x.slice().reverse() }));
    return () => {
      batal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lacak, versiAktivitas]);

  useEffect(() => {
    if (!hari) return;
    let batal = false;
    ringkasanAktivitas(hari).then((x) => !batal && x && setRingkasan(x));
    return () => {
      batal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hari, versiAktivitas]);

  const [cariTunda, setCariTunda] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), cari ? JEDA_CARI : 0);
    return () => clearTimeout(t);
  }, [cari]);

  const adaFilter = operator !== "Semua" || jenis !== "Semua" || modul !== "Semua" || periode !== "Semua" || cari !== "";
  const reset = () => {
    setOperator("Semua");
    setJenis("Semua");
    setModul("Semua");
    setPeriode("Semua");
    setCari("");
  };

  /** Semua pelaku yang pernah tercatat + pengguna saat ini */
  const daftarOperator = useMemo(() => {
    const id = Array.from(new Set([...(lihatSemua ? pengguna.map((u) => u.id) : []), ...(ringkasan?.pelaku ?? [])]));
    return id.map((x) => ({ value: x, label: infoPengguna(x).nama })).sort((a, b) => a.label.localeCompare(b.label));
  }, [pengguna, ringkasan, infoPengguna, lihatSemua]);

  const saring = useMemo((): SaringAktivitas => {
    const q = cariTunda.toLowerCase();
    return {
      ...(operator !== "Semua" && { oleh: operator }),
      ...(jenis !== "Semua" && { jenis }),
      ...(modul !== "Semua" && { modul }),
      ...(hari && periode !== "Semua" && { dari: periode === "hari" ? hari : periode === "7hari" ? mundur(hari, 6) : `${hari.slice(0, 7)}-01` }),
      ...(hari && periode === "hari" && { sampai: hari }),
      ...(q && { cari: q, olehCari: daftarOperator.filter((o) => o.label.toLowerCase().includes(q)).map((o) => o.value) }),
    };
  }, [operator, jenis, modul, periode, hari, cariTunda, daftarOperator]);
  const kunciSaring = JSON.stringify(saring);

  // 25 aktivitas per halaman; saringan berubah atau mulai melacak dokumen → kembali ke halaman 1
  const isiJejak = lacak && jejak?.id === lacak ? jejak.isi : null;
  const total = lacak ? (isiJejak?.length ?? 0) : (data?.total ?? 0);
  const hal = useNomorHalaman(total, `${lacak}|${kunciSaring}`);

  /** saringan & halaman yang sedang tampil: penyegaran karena ada aktivitas baru tidak meredupkan tabel */
  const termuat = useRef("");
  useEffect(() => {
    if (lacak || !hari) return;
    const kunci = `${kunciSaring}|${hal.halaman}`;
    let batal = false;
    setMemuat(kunci !== termuat.current);
    cariAktivitas(saring, hal.halaman, hal.ukuran).then((x) => {
      if (batal) return;
      // gagal saat menyegarkan: isi yang tampil tetap benar. Gagal saat ganti saringan / halaman: isi lama tidak boleh tertinggal
      if (x || kunci !== termuat.current) setData(x);
      if (x) termuat.current = kunci;
      setGagal(!x);
      setMemuat(false);
    });
    return () => {
      batal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciSaring, hal.halaman, hal.ukuran, lacak, hari, versiAktivitas]);

  const tampil = useMemo(
    () => (lacak ? (isiJejak ?? []).slice((hal.halaman - 1) * hal.ukuran, hal.halaman * hal.ukuran) : (data?.baris ?? [])),
    [lacak, isiJejak, data, hal.halaman, hal.ukuran],
  );
  /** jumlah aktivitas tiap tanggal dari semua halaman (satu tanggal bisa terbagi dua halaman) */
  const perTanggal = useMemo(() => {
    if (!lacak) return data?.perTanggal ?? {};
    const n: Record<string, number> = {};
    for (const a of isiJejak ?? []) n[tglDari(a)] = (n[tglDari(a)] ?? 0) + 1;
    return n;
  }, [lacak, isiJejak, data]);

  /** Kelompokkan per tanggal (urutan tetap mengikuti hasil) */
  const kelompok = useMemo(() => {
    const g: { tgl: string; isi: TAktivitas[] }[] = [];
    for (const a of tampil) {
      const t = a.waktu.slice(0, 10);
      const akhir = g[g.length - 1];
      if (akhir?.tgl === t) akhir.isi.push(a);
      else g.push({ tgl: t, isi: [a] });
    }
    return g;
  }, [tampil]);

  const judulTanggal = (t: string) => {
    if (hari) {
      const s = selisihHari(t, hari);
      if (s === 0) return `Hari ini · ${tanggalPanjang(t)}`;
      if (s === 1) return `Kemarin · ${tanggalPanjang(t)}`;
    }
    return tanggalPanjang(t);
  };

  /* ---------- Pelacakan dokumen ---------- */
  const mulaiLacak = (id: string) => {
    setLacak(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const dokLacak = lacak ? kegiatan.find((k) => k.id === lacak) : undefined;
  const rekapLacak = lacak ? rekap.find((r) => r.nomor === lacak) : undefined;
  const paketLacak = lacak ? paket.find((p) => p.id === lacak) : undefined;
  const logLacak = isiJejak ?? [];
  const dokDihapus = lacak ? !dokLacak && logLacak.some((a) => a.jenis === "Hapus") : false;
  const rekapBatal = lacak ? !rekapLacak && logLacak.some((a) => a.aksi.startsWith("membatalkan rekap")) : false;

  /* ---------- Ekspor CSV (untuk arsip / pemeriksaan) ---------- */
  const ekspor = async () => {
    let isi = logLacak;
    if (!lacak) {
      // semua halaman yang cocok; id menjaga catatan tidak dobel bila ada aktivitas baru di tengah pengambilan
      const semua = new Map<string, TAktivitas>();
      setMengekspor(true);
      for (let h = 1; ; h++) {
        const x = await cariAktivitas(saring, h, BARIS_EKSPOR);
        if (!x) return setMengekspor(false);
        for (const a of x.baris) semua.set(a.id, a);
        if (h * BARIS_EKSPOR >= x.total) break;
      }
      setMengekspor(false);
      isi = [...semua.values()];
    }
    const sel = (v: string | undefined) => `"${(v ?? "").replace(/"/g, '""')}"`;
    const kepala = ["Waktu", "Operator", "Peran", "Modul", "Jenis", "Aktivitas", "Dokumen", "Uraian", "Perubahan", "Catatan"];
    const baris = isi.map((a) => {
      const u = infoPengguna(a.oleh);
      return [
        tanggalJam(a.waktu),
        u.nama,
        u.peran,
        labelModul(a.modul),
        infoJenis(a.jenis).label,
        a.aksi,
        a.objekId,
        a.objekLabel,
        (a.perubahan ?? []).map((p) => `${p.kolom}: ${p.dari} -> ${p.ke}`).join("; "),
        a.catatan,
      ]
        .map(sel)
        .join(";");
    });
    const blob = new Blob(["﻿" + [kepala.map(sel).join(";"), ...baris].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `riwayat-aktivitas${lacak ? "-" + lacak : ""}-${hariIni()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHead
        title="Riwayat Aktivitas"
        subtitle="Jejak setiap tindakan operator — siapa, kapan, dokumen apa, dan apa yang diubah — agar kesalahan mudah ditelusuri."
        actions={
          <button type="button" className="btn soft" onClick={ekspor} disabled={total === 0 || mengekspor}>
            <Icon name="download" />
            {mengekspor ? "Menyiapkan…" : "Ekspor CSV"}
          </button>
        }
      />

      <div className="stats">
        <div className="stat hot">
          <div className="lbl">Aktivitas hari ini</div>
          <div className="big num">{ringkasan ? desimal(ringkasan.hariIni, 0) : "—"}</div>
          <div className="note">{ringkasan ? `${ringkasan.pelakuHariIni} operator aktif` : " "}</div>
        </div>
        <div className="stat">
          <div className="lbl">Dokumen diubah</div>
          <div className="big num">{ringkasan ? desimal(ringkasan.ubah, 0) : "—"}</div>
          <div className="note">{ringkasan ? `${desimal(ringkasan.ubah7Hari, 0)} dalam 7 hari terakhir` : " "}</div>
        </div>
        <div className="stat">
          <div className="lbl">Dokumen dihapus</div>
          <div className="big num">{ringkasan ? desimal(ringkasan.hapus, 0) : "—"}</div>
          <div className="note">tercatat beserta alasannya</div>
        </div>
        <div className="stat">
          <div className="lbl">Total tercatat</div>
          <div className="big num">{ringkasan ? desimal(ringkasan.total, 0) : "—"}</div>
          <div className="note">{!ringkasan ? " " : ringkasan.sejak ? `sejak ${tanggal(ringkasan.sejak)}` : "belum ada"}</div>
        </div>
      </div>

      <section className="panel ada-paginasi" ref={hal.ref}>
        {lacak ? (
          <div className="lacak">
            <div className="lacak-ikon">
              <Icon name="route" />
            </div>
            <div className="lacak-isi">
              <p className="lbl">Melacak dokumen</p>
              <h3>
                <span className="mono">{lacak}</span>{" "}
                {dokLacak?.uraian ?? paketLacak?.pekerjaan ?? (rekapLacak ? `Rekap ${rekapLacak.jenisRekap} ${rekapLacak.dana}` : logLacak[0]?.objekLabel)}
              </h3>
              <div className="lacak-meta">
                {dokLacak ? (
                  <>
                    <Status tone={TONE_BELANJA[dokLacak.status]}>{NAMA_POSISI[dokLacak.status]}</Status>
                    {(dokLacak.pengesahan ?? dokLacak.pencairan) && <span className="mono">{(dokLacak.pengesahan ?? dokLacak.pencairan)!.nomor}</span>}
                    <span>{rupiah(dokLacak.nilai)}</span>
                    <span>dicatat oleh {infoPengguna(dokLacak.dibuatOleh).nama}</span>
                  </>
                ) : paketLacak ? (
                  <>
                    <BadgeDana dana={paketLacak.dana} />
                    <Badge tone="i">Tahap {paketLacak.tahap}: {namaTahap(paketLacak)}</Badge>
                    {paketLacak.pengajuanId && <span className="mono">{paketLacak.pengajuanId}</span>}
                    <span>PPK {infoPengguna(paketLacak.ppkId).nama}</span>
                  </>
                ) : rekapLacak ? (
                  <>
                    <BadgeDana dana={rekapLacak.dana} />
                    {rekapLacak.jenisBayar && <Badge>{rekapLacak.jenisBayar}</Badge>}
                    <span>
                      {rekapLacak.jumlah} belanja · {rupiah(rekapLacak.total)}
                    </span>
                    <span>dibuat oleh {infoPengguna(rekapLacak.dibuatOleh).nama}</span>
                  </>
                ) : (
                  isiJejak && <Badge tone={dokDihapus || rekapBatal ? "b" : ""}>{dokDihapus ? "Sudah dihapus" : rekapBatal ? "Rekap dibatalkan" : "Tidak ditemukan"}</Badge>
                )}
                <span>{isiJejak ? `${isiJejak.length} aktivitas` : "Memuat riwayatnya…"}</span>
              </div>
            </div>
            <button type="button" className="btn soft sm" onClick={() => setLacak(null)}>
              <Icon name="close" />
              Tutup pelacakan
            </button>
          </div>
        ) : (
          <div className="ph">
            <div>
              <h3>Daftar aktivitas</h3>
              <p className="sub">
                {data ? `${desimal(total, 0)} aktivitas${adaFilter ? " sesuai saringan" : ""}` : "Memuat aktivitas…"}
                {lihatSemua ? "" : " · aktivitas Anda & aktivitas dokumen belanja"} · klik nomor dokumen atau rekap untuk melacak perjalanannya
              </p>
            </div>
            <div className="tbar filter-kegiatan filter-log">
              <Saring<string>
                label="Operator"
                value={operator}
                onChange={setOperator}
                opsi={[{ value: "Semua", label: "Semua operator" }, ...daftarOperator]}
              />
              <Saring<FilterJenis>
                label="Jenis aktivitas"
                value={jenis}
                onChange={setJenis}
                opsi={[{ value: "Semua", label: "Semua aktivitas" }, ...JENIS_AKTIVITAS.map((j) => ({ value: j.value, label: j.label }))]}
              />
              <Saring<FilterModul>
                label="Modul"
                value={modul}
                onChange={setModul}
                opsi={[{ value: "Semua", label: "Semua modul" }, ...MODUL_AKTIVITAS.map((m) => ({ value: m, label: labelModul(m) }))]}
              />
              <Saring<FilterPeriode>
                label="Periode"
                value={periode}
                onChange={setPeriode}
                opsi={[
                  { value: "Semua", label: "Semua waktu" },
                  { value: "hari", label: "Hari ini" },
                  { value: "7hari", label: "7 hari terakhir" },
                  { value: "bulan", label: "Bulan ini" },
                ]}
              />
              <SearchBox id="log-cari" value={cari} onChange={setCari} placeholder="Cari dokumen, operator, nilai" />
              {adaFilter && (
                <button type="button" className="btn soft sm" onClick={reset}>
                  <Icon name="close" />
                  Reset
                </button>
              )}
              <button
                type="button"
                className="btn soft sm"
                onClick={() => {
                  setSemuaRinci((v) => !v);
                  setTerbuka(new Set());
                }}
                aria-pressed={semuaRinci}
              >
                <Icon name="eye" />
                {semuaRinci ? "Ringkas rincian" : "Buka semua rincian"}
              </button>
            </div>
          </div>
        )}

        {kelompok.length === 0 ? (
          <p className="kosong-log">
            {(lacak ? !isiJejak : memuat) ? "Memuat aktivitas…" : gagal && !lacak ? "Riwayat belum bisa dimuat. Muat ulang halaman untuk mencoba lagi." : "Tidak ada aktivitas yang cocok dengan saringan."}
          </p>
        ) : (
          <div className={`tw stack log-tw ${memuat && !lacak ? "log-memuat" : ""}`} aria-busy={memuat && !lacak}>
            <table className="log-tabel">
              <thead>
                <tr>
                  <th>Jam</th>
                  <th>Operator</th>
                  <th>Aktivitas</th>
                  <th>Dokumen</th>
                  <th>Modul</th>
                  <th>Rincian</th>
                  <th>
                    <span className="sr">Buka rincian</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {kelompok.map((g) => (
                  <Fragment key={g.tgl}>
                    <tr className="log-tgl">
                      <th colSpan={KOLOM} scope="colgroup">
                        {judulTanggal(g.tgl)}
                        <span>{desimal(perTanggal[g.tgl] ?? g.isi.length, 0)} aktivitas</span>
                      </th>
                    </tr>
                    {g.isi.map((a) => (
                      <BarisLog
                        key={a.id}
                        a={a}
                        onLacak={lacak ? undefined : mulaiLacak}
                        buka={Boolean(lacak) || semuaRinci || terbuka.has(a.id)}
                        onBuka={lacak || semuaRinci ? undefined : () => bukaTutup(a.id)}
                      />
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={total} ukuran={hal.ukuran} satuan="aktivitas" onPindah={hal.pindah} />
      </section>
    </>
  );
}

/** Satu aktivitas = satu baris tabel (+ baris rincian bila dibuka) */
function BarisLog({ a, onLacak, buka, onBuka }: { a: TAktivitas; onLacak?: (id: string) => void; buka: boolean; onBuka?: () => void }) {
  const { infoPengguna, penggunaAktif } = useStore();
  const u = infoPengguna(a.oleh);
  const j = infoJenis(a.jenis);
  // nomor paket pengadaan (PKT-…), dokumen belanja (BLJ-…), atau rekap pencairan / pengesahan (CAIR-… / SAH-…)
  const dokumen = /^(PKT|BLJ|CAIR|SAH)-/.test(a.objekId ?? "");
  const ubah = a.perubahan ?? [];
  const hapus = a.jenis === "Hapus";
  const catatan = a.catatan ?? "";
  /** ada isi yang tidak muat di kolom Rincian → tampilkan tombol buka */
  const adaRinci = ubah.length > 0 || catatan.length > 110;
  const terbuka = buka && adaRinci;

  return (
    <>
      <tr className={`log-baris t-${j.tone || "n"} ${terbuka ? "dibuka" : ""}`}>
        <td className="log-jam" data-label="Jam">
          <time dateTime={a.waktu}>{jam(a.waktu)}</time>
        </td>
        <td data-label="Operator">
          <div className="log-op">
            <span className="av log-av" aria-hidden="true">
              {inisial(u.nama)}
            </span>
            <div>
              <b>{a.oleh === penggunaAktif.id ? `${u.nama} (Anda)` : u.nama}</b>
              <small>{u.peran}</small>
            </div>
          </div>
        </td>
        <td className="main log-akt" data-label="Aktivitas">
          <Badge tone={j.tone}>{j.label}</Badge>
          <span>{a.aksi}</span>
        </td>
        <td className="log-dok" data-label="Dokumen">
          {dokumen &&
            (onLacak ? (
              <button type="button" className="doc-chip" onClick={() => onLacak(a.objekId!)} title={`Lacak semua aktivitas ${a.objekId}`}>
                {a.objekId}
              </button>
            ) : (
              <span className="doc-chip statis">{a.objekId}</span>
            ))}
          {a.objekLabel ? <span className="log-objek">{a.objekLabel}</span> : !dokumen && <span className="log-strip">-</span>}
        </td>
        <td data-label="Modul">{labelModul(a.modul)}</td>
        <td className="full log-rinci-sel" data-label="Rincian">
          {hapus && ubah.length > 0 && <span className="log-lagi">Isi dokumen saat dihapus · {ubah.length} kolom</span>}
          {!hapus &&
            ubah.slice(0, 2).map((p) => (
              <span key={p.kolom} className="log-ubah-1" title={`${p.kolom}: ${p.dari || "—"} → ${p.ke || "—"}`}>
                <b>{p.kolom}</b> <del>{p.dari || "—"}</del> → <ins>{p.ke || "—"}</ins>
              </span>
            ))}
          {!hapus && ubah.length > 2 && <span className="log-lagi">+{ubah.length - 2} perubahan lain</span>}
          {catatan && <span className="log-cat">{catatan}</span>}
          {!ubah.length && !catatan && <span className="log-strip">-</span>}
        </td>
        <td className="pick log-buka">
          {adaRinci && onBuka && (
            <button
              type="button"
              className="ib-aksi"
              aria-expanded={terbuka}
              aria-label={terbuka ? "Tutup rincian" : "Buka rincian"}
              title={terbuka ? "Tutup rincian" : "Buka rincian perubahan"}
              onClick={onBuka}
            >
              <Icon name="chevron" />
            </button>
          )}
        </td>
      </tr>

      {terbuka && (
        <tr className="log-rinci">
          <td colSpan={KOLOM}>
            {ubah.length > 0 &&
              (hapus ? (
                <div className="ringkas log-ringkas">
                  <p className="lbl">Isi dokumen saat dihapus</p>
                  {ubah.map((p) => (
                    <div key={p.kolom}>
                      <span>{p.kolom}</span>
                      <b>{p.dari}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="log-ubah-wrap">
                  <table className="log-ubah">
                    <thead>
                      <tr>
                        <th>Kolom</th>
                        <th>Sebelum</th>
                        <th>Sesudah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ubah.map((p) => (
                        <tr key={p.kolom}>
                          <td>{p.kolom}</td>
                          <td>
                            <del>{p.dari}</del>
                          </td>
                          <td>
                            <ins>{p.ke}</ins>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            {catatan && (
              <p className="log-catatan">
                <Icon name="info" />
                <span>{catatan}</span>
              </p>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
