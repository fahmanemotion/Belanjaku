"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import GrafikTargetRealisasi, { type JenisGrafik } from "@/components/charts/GrafikTargetRealisasi";
import Icon, { type IconName } from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import UnggahFaDetail from "@/components/UnggahFaDetail";
import { BadgeDana, EmptyRow, PageHead, Paginasi, Saring, SearchBox, useHalaman } from "@/components/ui";
import {
  BULAN_12,
  FILTER_DANA,
  JENIS_BELANJA,
  KODE_DIPA,
  bacaPeriode,
  bulanBerjalan,
  tahunBerjalan,
  NAMA_BULAN,
  jumlah,
  jenisBelanjaDariAkun,
  sudahDicairkan,
  type Dana,
  type FilterDana,
  type JenisBelanja,
  JENIS_DOKUMEN,
} from "@/lib/data";
import {
  BARIS_TARGET,
  cocokBaris,
  cocokDana,
  realisasiBulanan,
  tahunTersedia,
  targetBaris,
  targetBulanan,
  type BarisTarget as TBarisTarget,
  type DasarRealisasi,
} from "@/lib/target";
import type { JenisDokumen, StatusBelanja } from "@/lib/types";
import { JUMLAH_KOLOM_KEGIATAN, KepalaKegiatan, SelKegiatan } from "@/components/KolomKegiatan";
import { desimal, hariIni, rupiah, rupiahSingkat, tanggalJam, tanggalPanjang } from "@/lib/format";
import { terapkanBlokir } from "@/lib/blokir";
import { susunBarisPok, susunDaftarMak, type BarisPok, type DataPok, type InfoMak } from "@/lib/mak";

const LABEL_FILTER: Record<FilterDana, string> = { Gabung: "RM + BLU", RM: "Rupiah Murni", BLU: "PNBP BLU" };

function danaDari(filter: FilterDana): Dana[] {
  return filter === "Gabung" ? ["RM", "BLU"] : [filter];
}

function sapaan(jam: number) {
  if (jam < 11) return "Selamat pagi";
  if (jam < 15) return "Selamat siang";
  if (jam < 18) return "Selamat sore";
  return "Selamat malam";
}

/** Pagu & realisasi per jenis belanja untuk filter terpilih */
/** Pagu, lock, realisasi, dan sisa per jenis belanja dari Kertas Kerja POK (FA Detail SAKTI) */
function hitungJenis(daftar: InfoMak[], filter: FilterDana) {
  const sumber = danaDari(filter);
  return JENIS_BELANJA.map((j) => {
    const mak = daftar.filter((m) => sumber.includes(m.dana) && jenisBelanjaDariAkun(m.akun) === j.kode);
    const pagu = jumlah(mak.map((m) => m.pagu));
    const lock = jumlah(mak.map((m) => m.lock));
    const realisasi = jumlah(mak.map((m) => m.realisasi));
    return { ...j, pagu, lock, realisasi, sisa: pagu - lock - realisasi };
  });
}

/* =========================================================
   Kertas Kerja POK (FA Detail) untuk tahun anggaran terpilih
   ========================================================= */
interface PokTahun {
  memuat: boolean;
  dataPok: DataPok | null;
  daftarMak: InfoMak[];
  barisPok: BarisPok[];
}

/** FA Detail tahun terpilih: FA aktif di store bila tahunnya sama, selain itu dimuat dari database (blokir manual ikut diterapkan) */
function usePokTahun(tahun: number): PokTahun {
  const { dataPok, dataPokFa, daftarMak, barisPok, blokir, muatPokTahun } = useStore();
  const sama = dataPokFa?.sumber.tahun === tahun;
  // dimuat ulang bila FA Detail baru diunggah (dataPokFa berganti)
  const kunci = `${tahun}|${dataPokFa?.sumber.tahun ?? ""}|${dataPokFa?.sumber.file ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}`;
  const [hasil, setHasil] = useState<{ kunci: string; data: DataPok | null } | null>(null);
  useEffect(() => {
    if (sama) return;
    let batal = false;
    muatPokTahun(tahun).then((data) => !batal && setHasil({ kunci, data }));
    return () => {
      batal = true;
    };
  }, [sama, tahun, kunci, muatPokTahun]);
  const mentah = !sama && hasil?.kunci === kunci ? hasil.data : null;
  const dataLain = useMemo(() => (mentah ? terapkanBlokir(mentah, blokir) : null), [mentah, blokir]);
  const makLain = useMemo(() => (dataLain ? susunDaftarMak(dataLain) : []), [dataLain]);
  const barisLain = useMemo(() => (dataLain ? susunBarisPok(dataLain, makLain) : []), [dataLain, makLain]);
  if (sama) return { memuat: false, dataPok, daftarMak, barisPok };
  return { memuat: hasil?.kunci !== kunci, dataPok: dataLain, daftarMak: makLain, barisPok: barisLain };
}

/** Kegiatan pada tahun anggaran (menurut tanggal dokumen) */
const diTahun = (tanggal: string, tahun: number) => tanggal.startsWith(`${tahun}-`);

/* =========================================================
   Kartu sumber dana (BLU / RM)
   ========================================================= */
function Tile({
  label,
  icon,
  value,
  delta,
  deltaTone = "up",
  delta2,
  note,
  variant,
}: {
  label: string;
  icon: IconName;
  value: ReactNode;
  delta?: string;
  deltaTone?: "up" | "down" | "plain";
  /** chip kedua (mis. jumlah disahkan di kartu Total Kegiatan) */
  delta2?: { teks: string; tone: "up" | "down" | "plain"; title?: string };
  note?: string;
  variant?: "hot" | "ink";
}) {
  return (
    <div className={`tile ${variant ?? ""}`}>
      <div className="tt">
        {label}
        <span className="ic"><Icon name={icon} /></span>
      </div>
      <div>
        <div className="v num">{value}</div>
        <div className="tile-bawah">
          {delta && <span className={`delta ${deltaTone}`}>{delta}</span>}
          {delta2 && (
            <span className={`delta ${delta2.tone}`} title={delta2.title}>
              {delta2.teks}
            </span>
          )}
          {note && <span className="note">{note}</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * Kartu belanja per sumber dana dari data aplikasi:
 * pagu dari Kertas Kerja POK (FA Detail), nilai pencairan & pengesahan dari rekap di modul Pencairan dan Pengesahan.
 * Total Belanja = belanja yang sudah dicairkan (termasuk yang sudah disahkan); belanja RM dianggap dicairkan sejak dicatat.
 */
function KartuDana({ dana, tahun, daftarMak }: { dana: Dana; tahun: number; daftarMak: InfoMak[] }) {
  const { kegiatan, referensi } = useStore();
  const namaDana = referensi.dana.find((d) => d.kode === dana)?.nama ?? (dana === "RM" ? "Rupiah Murni" : "PNBP BLU");
  const pagu = jumlah(daftarMak.filter((m) => m.dana === dana).map((m) => m.pagu));
  const dok = kegiatan.filter((k) => k.dana === dana && diTahun(k.tanggal, tahun));
  const nilai = (s: StatusBelanja) => jumlah(dok.filter((k) => k.status === s).map((k) => k.nilai));
  const hitung = (s: StatusBelanja) => dok.filter((k) => k.status === s).length;
  const pencairan = nilai("Dicairkan");
  const pengesahan = nilai("Disahkan");
  const total = pencairan + pengesahan;
  const persen = (a: number, b: number) => `${desimal(b ? (a / b) * 100 : 0)}%`;

  return (
    <section className="dcard" aria-label={`Ringkasan belanja ${dana}`}>
      <div className="dhead">
        <div>
          <h3>Belanja {dana}</h3>
          <p className="sub">
            {namaDana} · TA {tahun} · {pagu ? `pagu ${rupiahSingkat(pagu)}` : "pagu belum diunggah"}
          </p>
        </div>
        <BadgeDana dana={dana} />
      </div>
      <div className="tiles">
        <Tile
          variant={dana === "BLU" ? "hot" : "ink"}
          label="Total Belanja"
          icon="trend"
          value={rupiahSingkat(total)}
          delta={pagu ? persen(total, pagu) : undefined}
          note={pagu ? "dari pagu" : "sudah dicairkan"}
        />
        <Tile label="Nilai Pengesahan" icon="stamp" value={rupiahSingkat(pengesahan)} delta={persen(pengesahan, total)} deltaTone="plain" note="sudah disahkan" />
        <Tile label="Nilai Pencairan" icon="wallet" value={rupiahSingkat(pencairan)} delta={persen(pencairan, total)} deltaTone="plain" note="belum disahkan" />
        <Tile
          label="Total Kegiatan"
          icon="grid"
          value={
            <>
              {jml(dok.length)} <small>kegiatan</small>
            </>
          }
          delta={`${jml(dok.filter(sudahDicairkan).length)} dicairkan`}
          deltaTone="plain"
          delta2={{ teks: `${jml(hitung("Disahkan"))} disahkan`, tone: "up", title: "Kegiatan yang sudah disahkan (bagian dari yang dicairkan)" }}
        />
      </div>
    </section>
  );
}

/* =========================================================
   Panel grafik Target vs Realisasi
   Target  : Halaman III DIPA yang diisi di menu Perencanaan (tabel target_penarikan)
   Realisasi: kegiatan Belanjaku per bulan menurut tanggal pencairan atau tanggal pengesahan
   ========================================================= */
type Periode = "bulanan" | "tahunan";
type Nada = "good" | "warn" | "bad";
const LABEL_DASAR: Record<DasarRealisasi, string> = { pencairan: "tanggal pencairan", pengesahan: "tanggal pengesahan" };

function PanelGrafik({
  filter,
  dasar,
  onDasar,
  tahun,
  daftarMak,
}: {
  filter: FilterDana;
  dasar: DasarRealisasi;
  onDasar: (d: DasarRealisasi) => void;
  /** tahun anggaran dari filter tahun Dashboard (grafik bulanan) */
  tahun: number;
  /** MAK FA Detail tahun itu (pagu untuk Kurva S bila target belum diisi) */
  daftarMak: InfoMak[];
}) {
  const { target, kegiatan, boleh } = useStore();
  const [periode, setPeriode] = useState<Periode>("bulanan");
  const tahunIni = tahunBerjalan();
  const bulanIni = bulanBerjalan();
  const daftarTahun = useMemo(() => tahunTersedia(target, kegiatan, tahunIni), [target, kegiatan, tahunIni]);
  const [jenis, setJenis] = useState<JenisGrafik>("batang");
  const paguPok = jumlah(daftarMak.filter((m) => danaDari(filter).includes(m.dana)).map((m) => m.pagu));

  const data = useMemo(() => {
    const cocok = cocokDana(filter);
    if (periode === "bulanan") {
      const tgt = targetBulanan(target, tahun, filter);
      const real = realisasiBulanan(kegiatan, tahun, dasar, cocok);
      // bulan yang belum dijalani tidak punya realisasi
      const batas = tahun < tahunIni ? 12 : tahun > tahunIni ? 0 : bulanIni;
      return {
        labels: BULAN_12,
        labelPanjang: NAMA_BULAN.map((b) => `${b} ${tahun}`),
        target: tgt,
        realisasi: real.map((r, i) => (i < batas ? r : null)),
        pagu: jumlah(tgt) || paguPok,
        sorot: tahun === tahunIni ? bulanIni - 1 : undefined,
        bulanTutup: tahun < tahunIni ? 12 : tahun === tahunIni ? bulanIni - 1 : 0,
      };
    }
    const rows = daftarTahun.map((t) => ({
      tahun: t,
      target: jumlah(targetBulanan(target, t, filter)),
      realisasi: jumlah(realisasiBulanan(kegiatan, t, dasar, cocok)),
    }));
    const iJalan = rows.findIndex((r) => r.tahun === tahunIni);
    return {
      labels: rows.map((r) => String(r.tahun)),
      labelPanjang: rows.map((r) => `TA ${r.tahun}`),
      target: rows.map((r) => r.target),
      realisasi: rows.map((r) => r.realisasi as number | null),
      pagu: 0,
      sorot: iJalan >= 0 ? iJalan : undefined,
      bulanTutup: 0,
    };
  }, [periode, tahun, filter, dasar, target, kegiatan, daftarTahun, tahunIni, bulanIni, paguPok]);

  const adaTarget = data.target.some((v) => v > 0);

  // ---------- ringkasan di atas grafik ----------
  let ringkasan: { label: string; nilai: string; sub: string; nada?: Nada }[];
  if (periode === "bulanan") {
    const nR = data.realisasi.filter((r) => r !== null).length;
    const tgt = jumlah(data.target.slice(0, nR));
    const real = jumlah(data.realisasi.slice(0, nR).map((r) => r ?? 0));
    const tutup = Math.min(nR, data.bulanTutup);
    const bulanDev = Array.from({ length: tutup }, (_, i) => i).filter((i) => data.target[i] > 0);
    const dev = bulanDev.length
      ? (jumlah(bulanDev.map((i) => Math.abs((data.realisasi[i] ?? 0) - data.target[i]) / data.target[i])) / bulanDev.length) * 100
      : null;
    const sd = nR ? `${BULAN_12[nR - 1]} ${tahun}` : String(tahun);
    const capaian = tgt ? (real / tgt) * 100 : null;
    const selisih = real - tgt;
    ringkasan = [
      { label: `Target s.d. ${sd}`, nilai: rupiahSingkat(tgt), sub: adaTarget ? `target TA ${tahun} ${rupiahSingkat(jumlah(data.target))}` : "target belum diisi" },
      {
        label: `Realisasi s.d. ${sd}`,
        nilai: rupiahSingkat(real),
        sub: capaian === null ? `menurut ${LABEL_DASAR[dasar]}` : `capaian ${desimal(capaian)}% dari target`,
        nada: capaian === null ? undefined : capaian >= 95 ? "good" : capaian >= 85 ? "warn" : "bad",
      },
      {
        label: bulanDev.length ? `Deviasi Hal. III DIPA · rata-rata ${bulanDev.length} bln` : "Deviasi Hal. III DIPA",
        nilai: dev === null ? "—" : `${desimal(dev, 2)}%`,
        sub:
          dev === null
            ? adaTarget
              ? "belum ada bulan tutup buku"
              : "isi target untuk menghitung deviasi"
            : `batas 5% · selisih ${selisih < 0 ? "−" : "+"}${rupiahSingkat(Math.abs(selisih))}`,
        nada: dev === null ? undefined : dev <= 5 ? "good" : dev <= 10 ? "warn" : "bad",
      },
    ];
  } else {
    const rows = data.labels.map((l, i) => ({ tahun: l, t: data.target[i], r: data.realisasi[i] ?? 0 }));
    const tutup = rows.filter((x, i) => i !== data.sorot && x.t > 0);
    const serapan = tutup.map((x) => (x.r / x.t) * 100);
    const nada = (v: number): Nada => (v >= 95 ? "good" : v >= 90 ? "warn" : "bad");
    const jalan = data.sorot !== undefined ? rows[data.sorot] : undefined;
    const iMax = serapan.length ? serapan.indexOf(Math.max(...serapan)) : -1;
    const rata = serapan.length ? jumlah(serapan) / serapan.length : null;
    ringkasan = [
      {
        label: tutup.length ? `Rata-rata serapan ${tutup[0].tahun}–${tutup[tutup.length - 1].tahun}` : "Rata-rata serapan",
        nilai: rata === null ? "—" : `${desimal(rata)}%`,
        sub: tutup.length ? `${tutup.length} tahun anggaran · target 95%` : "belum ada tahun anggaran lalu dengan target",
        nada: rata === null ? undefined : nada(rata),
      },
      {
        label: "Serapan tertinggi",
        nilai: iMax >= 0 ? `${desimal(serapan[iMax])}%` : "—",
        sub: iMax >= 0 ? `TA ${tutup[iMax].tahun} · ${rupiahSingkat(tutup[iMax].r)}` : "—",
        nada: iMax >= 0 ? nada(serapan[iMax]) : undefined,
      },
      {
        label: `Serapan TA ${tahunIni} (berjalan)`,
        nilai: jalan && jalan.t ? `${desimal((jalan.r / jalan.t) * 100)}%` : "—",
        sub: `s.d. ${NAMA_BULAN[bulanIni - 1]} · ${rupiahSingkat(jalan?.r ?? 0)}`,
      },
    ];
  }

  const bisaKurvaS = periode === "bulanan" && data.pagu > 0;
  const kurvaS = bisaKurvaS && jenis === "garis";
  const rentang = `${data.labels[0]}–${data.labels[data.labels.length - 1]}`;
  const sub =
    periode === "bulanan"
      ? kurvaS
        ? `Kurva S · progres kumulatif terhadap target · TA ${tahun} · ${LABEL_FILTER[filter]}`
        : `Per bulan · TA ${tahun} · ${LABEL_FILTER[filter]}`
      : jenis === "batang"
        ? `Per tahun anggaran ${rentang} · ${LABEL_FILTER[filter]}`
        : `Tren tahunan ${rentang} · ${LABEL_FILTER[filter]}`;

  return (
    <section className="panel c-chart span2">
      <div className="ph chart-head">
        <div>
          <h3>Target vs Realisasi</h3>
          <p className="sub">
            {sub} · realisasi menurut {LABEL_DASAR[dasar]}
          </p>
        </div>
        <div className="chart-ctrl">
          <div className="seg seg-sm" role="group" aria-label="Periode">
            {(["bulanan", "tahunan"] as Periode[]).map((p) => (
              <button key={p} type="button" className={p === periode ? "on" : ""} aria-pressed={p === periode} onClick={() => setPeriode(p)}>
                {p === "bulanan" ? "Bulanan" : "Tahunan"}
              </button>
            ))}
          </div>

          <label className="sel">
            <span className="sr">Dasar realisasi</span>
            <select value={dasar} onChange={(e) => onDasar(e.target.value as DasarRealisasi)}>
              <option value="pencairan">Realisasi: pencairan</option>
              <option value="pengesahan">Realisasi: pengesahan</option>
            </select>
          </label>

          <div className="seg seg-sm seg-ic" role="group" aria-label="Jenis grafik">
            <button type="button" className={jenis === "batang" ? "on" : ""} aria-pressed={jenis === "batang"} onClick={() => setJenis("batang")}>
              <Icon name="bars" />
              Batang
            </button>
            <button
              type="button"
              className={jenis === "garis" ? "on" : ""}
              aria-pressed={jenis === "garis"}
              onClick={() => setJenis("garis")}
              disabled={periode === "bulanan" && !bisaKurvaS}
              title={periode === "bulanan" && !bisaKurvaS ? "Kurva S butuh target atau pagu" : undefined}
            >
              <Icon name="curve" />
              {periode === "bulanan" ? "Kurva S" : "Garis"}
            </button>
          </div>
        </div>
      </div>

      {!adaTarget && (
        <p className="grafik-kosong">
          <Icon name="info" />
          <span>
            Target penarikan {periode === "bulanan" ? `TA ${tahun}` : ""} belum diisi, grafik baru menampilkan realisasi.{" "}
            {boleh("target.kelola") ? <Link href="/perencanaan">Isi target di menu Perencanaan</Link> : "Target diisi bagian Perencanaan."}
          </span>
        </p>
      )}

      <div className="chart-stats">
        {ringkasan.map((r) => (
          <div key={r.label}>
            <span>{r.label}</span>
            <b className={`num ${r.nada ?? ""}`}>{r.nilai}</b>
            <small>{r.sub}</small>
          </div>
        ))}
      </div>

      <div className="chart-box">
        <GrafikTargetRealisasi
          key={`${periode}-${jenis}-${kurvaS}`}
          labels={data.labels}
          labelPanjang={data.labelPanjang}
          target={data.target}
          realisasi={data.realisasi}
          jenis={kurvaS || periode === "tahunan" ? jenis : "batang"}
          kumulatif={kurvaS}
          pagu={data.pagu || 1}
          sorot={data.sorot}
          ariaLabel={`Grafik target dan realisasi belanja, ${sub}`}
        />
      </div>

      <div className="chart-foot">
        <div className="legend">
          <span><i style={{ background: "var(--accent)" }} />Target</span>
          <span><i style={{ background: "var(--ink)" }} />Realisasi</span>
          {kurvaS && <span><i style={{ background: "var(--accent)", opacity: 0.3 }} />Deviasi</span>}
        </div>
        {data.sorot !== undefined && (
          <p className="note">
            Kolom abu-abu: periode berjalan (belum tutup buku), tidak dihitung dalam deviasi.
            {jenis === "batang" && " Angka di atas batang: deviasi terhadap target."}
          </p>
        )}
      </div>
    </section>
  );
}

/* =========================================================
   Tabel Kegiatan Belanja
   ========================================================= */
type FilterDok = "Semua" | JenisDokumen;
type FilterSumber = "Semua" | Dana;
type FilterJenisBelanja = "Semua" | JenisBelanja;

const NAMA_JENIS_BELANJA: Record<JenisBelanja, string> = {
  Pegawai: "Belanja Pegawai",
  Barang: "Belanja Barang",
  Modal: "Belanja Modal",
};

function TabelKegiatan({ judul, tahun }: { judul: ReactNode; tahun: number }) {
  // Semua peran melihat seluruh kegiatan (pengguna tidak terikat unit kerja)
  const { kegiatan } = useStore();
  const [sumber, setSumber] = useState<FilterSumber>("Semua");
  const [jenisBel, setJenisBel] = useState<FilterJenisBelanja>("Semua");
  const [dok, setDok] = useState<FilterDok>("Semua");
  const [cari, setCari] = useState("");
  const adaFilter = sumber !== "Semua" || jenisBel !== "Semua" || dok !== "Semua" || cari !== "";

  const baris = useMemo(() => {
    const q = cari.toLowerCase();
    return kegiatan.filter(
      (k) =>
        diTahun(k.tanggal, tahun) &&
        (sumber === "Semua" || k.dana === sumber) &&
        (jenisBel === "Semua" || jenisBelanjaDariAkun(k.akun) === jenisBel) &&
        (dok === "Semua" || k.jenisDokumen === dok) &&
        [k.uraian, k.noDokumen, k.penyedia, k.akun, k.mak].join(" ").toLowerCase().includes(q),
    );
  }, [kegiatan, tahun, sumber, jenisBel, dok, cari]);
  const total = jumlah(baris.map((k) => k.nilai));
  // 20 kegiatan per halaman; setiap filter berubah kembali ke halaman 1
  const hal = useHalaman(baris);
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const reset = () => {
    setSumber("Semua");
    setJenisBel("Semua");
    setDok("Semua");
    setCari("");
    hal.awal();
  };

  return (
    <section className="panel span3 ada-paginasi" ref={hal.ref}>
      <div className="ph">
        <div>
          {judul}
          <p className="sub">
            TA {tahun} · {jml(baris.length)} kegiatan · total {rupiah(total)}
            {sumber !== "Semua" && ` · ${sumber}`}
            {jenisBel !== "Semua" && ` · ${NAMA_JENIS_BELANJA[jenisBel]}`}
            {dok !== "Semua" && ` · ${dok}`}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<FilterSumber>
            label="Sumber dana"
            value={sumber}
            onChange={saring(setSumber)}
            opsi={[
              { value: "Semua", label: "Semua dana" },
              { value: "RM", label: "RM" },
              { value: "BLU", label: "BLU" },
            ]}
          />
          <Saring<FilterJenisBelanja>
            label="Jenis belanja"
            value={jenisBel}
            onChange={saring(setJenisBel)}
            opsi={[
              { value: "Semua", label: "Semua belanja" },
              { value: "Pegawai", label: "Pegawai (51)" },
              { value: "Barang", label: "Barang (52)" },
              { value: "Modal", label: "Modal (53)" },
            ]}
          />
          <Saring<FilterDok>
            label="Jenis dokumen"
            value={dok}
            onChange={saring(setDok)}
            opsi={[{ value: "Semua", label: "Semua dokumen" }, ...JENIS_DOKUMEN.map((j) => ({ value: j.value, label: j.value }))]}
          />
          <SearchBox id="kegiatan-cari" value={cari} onChange={saring(setCari)} placeholder="Cari kegiatan atau penyedia" />
          {adaFilter && (
            <button type="button" className="btn soft sm" onClick={reset}>
              <Icon name="close" />
              Reset
            </button>
          )}
        </div>
      </div>
      <div className="tw stack">
        <table className="tabel-kegiatan">
          <thead>
            <tr>
              <KepalaKegiatan />
            </tr>
          </thead>
          <tbody>
            {baris.length === 0 ? (
              <EmptyRow cols={JUMLAH_KOLOM_KEGIATAN}>Tidak ada kegiatan yang cocok.</EmptyRow>
            ) : (
              hal.tampil.map((k) => (
                <tr key={k.id}>
                  <SelKegiatan k={k} />
                </tr>
              ))
            )}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={JUMLAH_KOLOM_KEGIATAN - 1}>
                  Total {jml(baris.length)} kegiatan
                  {hal.jumlahHalaman > 1 && <span className="note"> (semua halaman)</span>}
                </td>
                <td className="r num">{rupiah(total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi
        halaman={hal.halaman}
        jumlahHalaman={hal.jumlahHalaman}
        total={baris.length}
        ukuran={hal.ukuran}
        satuan="kegiatan"
        onPindah={hal.pindah}
      />
    </section>
  );
}

/* =========================================================
   Tabel Kertas Kerja POK (dari FA Detail SAKTI)
   ========================================================= */
/** Kode MAK yang hanya terpotong di titik pemisah bila kolom sempit (HP) */
function KodeMak({ kode }: { kode: string }) {
  return (
    <span className="kode">
      {kode.split(".").map((seg, i, arr) => (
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
  );
}

/** % serapan dibulatkan ke bawah (2 desimal) agar 100% hanya tampil bila realisasi = pagu */
const persenSerapan = (realisasi: number, pagu: number) =>
  pagu > 0 ? `${desimal(Math.floor((realisasi / pagu) * 10000 + 1e-9) / 100, 2)}%` : "–";
/** jumlah baris dengan pemisah ribuan: 1.159 */
const jml = (n: number) => desimal(n, 0);

function BarisTabelPok({ b }: { b: BarisPok }) {
  const m = b.mak;
  return (
    <tr>
      <td className="main">
        <div className="pok-uraian">
          <b>{b.uraian}</b>
          <small>{b.konteks}</small>
        </div>
      </td>
      <td className="mono kode-mak" data-label="Kode MAK" title={`${m.ro.uraian} › ${m.komponen.uraian} › ${m.subKomponen.uraian}`}>
        <KodeMak kode={m.kode} />
      </td>
      <td className="akun-pok" data-label="Akun" title={m.akunUraian}>
        <div className="akun-isi">
          <span className="mono">{m.akun}</span>
          <span className="note akun-ur">{m.akunUraian}</span>
        </div>
      </td>
      <td
        className="dana-pok"
        data-label="Sumber Dana"
        title={m.dana === "BLU" ? `BLU — akun ${m.akun.slice(0, 3)}xxx adalah belanja BLU` : `RM — akun ${m.akun} bukan 525xxx/537xxx`}
      >
        <BadgeDana dana={m.dana} />
      </td>
      <td className="r num" data-label="Pagu">
        {rupiah(b.pagu)}
      </td>
      <td className="r num" data-label="Realisasi">
        {rupiah(b.realisasi)}
        <small className="pct">{persenSerapan(b.realisasi, b.pagu)}</small>
      </td>
      <td className={`r num sisa-pok ${b.sisa < 0 ? "minus" : b.sisa === 0 ? "nol" : ""}`} data-label="Sisa Anggaran">
        <b>{rupiah(b.sisa)}</b>
        {b.lock > 0 && <small>blokir {rupiah(b.lock)}</small>}
      </td>
    </tr>
  );
}

function TabelPok({ judul, tahun, pok }: { judul: ReactNode; tahun: number; pok: PokTahun }) {
  const { boleh } = useStore();
  if (pok.memuat)
    return (
      <section className="panel span3">
        <div className="ph">
          <div>
            {judul}
            <p className="sub">Memuat FA Detail TA {tahun}…</p>
          </div>
        </div>
      </section>
    );
  if (!pok.dataPok) return <PokKosong judul={judul} tahun={tahun} bisaUnggah={boleh("pok.unggah")} />;
  return <TabelPokIsi judul={judul} barisPok={pok.barisPok} dataPok={pok.dataPok} bisaUnggah={boleh("pok.unggah")} />;
}

/** FA Detail tahun anggaran terpilih belum diunggah */
function PokKosong({ judul, tahun, bisaUnggah }: { judul: ReactNode; tahun: number; bisaUnggah: boolean }) {
  const [unggah, setUnggah] = useState(false);
  return (
    <section className="panel span3">
      <div className="ph">
        <div>
          {judul}
          <p className="sub">TA {tahun} · belum ada data</p>
        </div>
      </div>
      <div className="pok-kosong">
        <Icon name="file" />
        <b>Kertas Kerja POK TA {tahun} belum tersedia</b>
        <p>Unggah Laporan FA Detail 16 Segmen dari SAKTI (.xlsx) untuk mengisi tabel ini, kartu Pagu Belanja, dan daftar MAK di form catat belanja.</p>
        {bisaUnggah ? (
          <button type="button" className="btn dark sm" onClick={() => setUnggah(true)}>
            <Icon name="upload" />
            Upload FA Detail
          </button>
        ) : (
          <span className="note">Upload dilakukan oleh Perencanaan, Operator Pengadaan, atau Administrator.</span>
        )}
      </div>
      {unggah && <UnggahFaDetail onClose={() => setUnggah(false)} />}
    </section>
  );
}

function TabelPokIsi({ judul, barisPok, dataPok, bisaUnggah }: { judul: ReactNode; barisPok: BarisPok[]; dataPok: DataPok; bisaUnggah: boolean }) {
  const [sumber, setSumber] = useState<FilterSumber>("Semua");
  const [jenisBel, setJenisBel] = useState<FilterJenisBelanja>("Semua");
  const [cari, setCari] = useState("");
  const [unggah, setUnggah] = useState(false);
  const adaFilter = sumber !== "Semua" || jenisBel !== "Semua" || cari !== "";

  // Teks pencarian per baris: uraian item, sub komponen, kode MAK (termasuk akun), nama akun, komponen, RO, kegiatan
  const indeks = useMemo(
    () =>
      barisPok.map((b) =>
        [b.uraian, b.konteks, b.mak.kode, b.mak.akunUraian, b.mak.komponen.uraian, b.mak.ro.uraian, b.mak.kegiatan.uraian].join(" ").toLowerCase(),
      ),
    [barisPok],
  );
  const baris = useMemo(() => {
    const kata = cari.toLowerCase().split(/\s+/).filter(Boolean);
    return barisPok.filter(
      (b, i) =>
        (sumber === "Semua" || b.mak.dana === sumber) &&
        (jenisBel === "Semua" || jenisBelanjaDariAkun(b.mak.akun) === jenisBel) &&
        kata.every((k) => indeks[i].includes(k)),
    );
  }, [barisPok, indeks, sumber, jenisBel, cari]);
  const total = useMemo(
    () =>
      baris.reduce(
        (a, b) => ({ pagu: a.pagu + b.pagu, lock: a.lock + b.lock, realisasi: a.realisasi + b.realisasi, sisa: a.sisa + b.sisa }),
        { pagu: 0, lock: 0, realisasi: 0, sisa: 0 },
      ),
    [baris],
  );
  const jumlahMak = useMemo(() => new Set(baris.map((b) => b.mak.kode)).size, [baris]);
  const adaItem = barisPok.some((b) => b.noItem);
  // 20 baris per halaman; setiap filter berubah kembali ke halaman 1
  const hal = useHalaman(baris);
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const reset = () => {
    setSumber("Semua");
    setJenisBel("Semua");
    setCari("");
    hal.awal();
  };
  const src = dataPok.sumber;

  return (
    <section className="panel span3 ada-paginasi" ref={hal.ref}>
      <div className="ph">
        <div>
          {judul}
          <p className="sub">
            {adaItem ? `${jml(baris.length)} item · ${jml(jumlahMak)} MAK` : `${jml(jumlahMak)} MAK`}
            {src.periode && ` · ${src.periode}`}
            {sumber !== "Semua" && ` · ${sumber}`}
            {jenisBel !== "Semua" && ` · ${NAMA_JENIS_BELANJA[jenisBel]}`}
          </p>
        </div>
        <div className="tbar filter-kegiatan filter-pok">
          <Saring<FilterSumber>
            label="Sumber dana"
            value={sumber}
            onChange={saring(setSumber)}
            opsi={[
              { value: "Semua", label: "Semua dana" },
              { value: "RM", label: "RM" },
              { value: "BLU", label: "BLU" },
            ]}
          />
          <Saring<FilterJenisBelanja>
            label="Jenis belanja"
            value={jenisBel}
            onChange={saring(setJenisBel)}
            opsi={[
              { value: "Semua", label: "Semua belanja" },
              { value: "Pegawai", label: "Pegawai (51)" },
              { value: "Barang", label: "Barang (52)" },
              { value: "Modal", label: "Modal (53)" },
            ]}
          />
          {bisaUnggah && (
            <button type="button" className="btn dark sm tombol-unggah" onClick={() => setUnggah(true)}>
              <Icon name="upload" />
              Upload FA Detail
            </button>
          )}
          <SearchBox id="pok-cari" value={cari} onChange={saring(setCari)} placeholder="Cari uraian, MAK, atau akun" />
          {adaFilter && (
            <button type="button" className="btn soft sm" onClick={reset}>
              <Icon name="close" />
              Reset
            </button>
          )}
        </div>
      </div>

      <p className="info-pok" title={src.file}>
        <Icon name="file" />
        <span>
          FA Detail SAKTI{src.periode && <> periode <b>{src.periode}</b></>} ·{" "}
          {src.diunggah ? (
            <>
              diunggah{src.oleh && <> oleh <b>{src.oleh}</b></>}, {tanggalJam(src.diunggah)}
            </>
          ) : (
            "data awal saat pemasangan database"
          )}{" "}
          · sumber dana ditentukan dari kode akun (525xxx & 537xxx = BLU, lainnya RM)
        </span>
      </p>

      <div className="chart-stats pok-stats" aria-label="Total sesuai filter">
        <div>
          <span>Pagu</span>
          <b className="num">{rupiah(total.pagu)}</b>
          <small>{total.lock > 0 ? `blokir ${rupiah(total.lock)}` : "tanpa blokir"}</small>
        </div>
        <div>
          <span>Realisasi</span>
          <b className="num">{rupiah(total.realisasi)}</b>
          <small>{persenSerapan(total.realisasi, total.pagu)} dari pagu</small>
        </div>
        <div>
          <span>Sisa anggaran</span>
          <b className="num good">{rupiah(total.sisa)}</b>
          <small>pagu − blokir − realisasi</small>
        </div>
      </div>

      <div className="tw stack">
        <table className="tabel-pok">
          <thead>
            <tr>
              <th>Uraian Kegiatan</th>
              <th>Kode MAK</th>
              <th>Akun</th>
              <th>Sumber Dana</th>
              <th className="r">Pagu</th>
              <th className="r">Realisasi</th>
              <th className="r">Sisa Anggaran</th>
            </tr>
          </thead>
          <tbody>
            {hal.tampil.length === 0 ? (
              <EmptyRow cols={7}>Tidak ada baris Kertas Kerja POK yang cocok.</EmptyRow>
            ) : (
              hal.tampil.map((b) => <BarisTabelPok key={b.id} b={b} />)
            )}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4}>
                  Total {adaItem ? `${jml(baris.length)} item · ${jml(jumlahMak)} MAK` : `${jml(jumlahMak)} MAK`}
                  {hal.jumlahHalaman > 1 && <span className="note"> (semua halaman)</span>}
                </td>
                <td className="r num">{rupiah(total.pagu)}</td>
                <td className="r num">{rupiah(total.realisasi)}</td>
                <td className="r num">{rupiah(total.sisa)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <Paginasi
        halaman={hal.halaman}
        jumlahHalaman={hal.jumlahHalaman}
        total={baris.length}
        ukuran={hal.ukuran}
        satuan={adaItem ? "item" : "MAK"}
        onPindah={hal.pindah}
      />

      {unggah && <UnggahFaDetail onClose={() => setUnggah(false)} />}
    </section>
  );
}

/* =========================================================
   Panel tabel dashboard: judulnya dropdown Kegiatan Belanja ⇄ Kertas Kerja POK
   ========================================================= */
type JenisTabel = "kegiatan" | "pok";
const KUNCI_TABEL = "belanjaku-tabel-dashboard";

function PanelTabel({ tahun, pok }: { tahun: number; pok: PokTahun }) {
  // pilihan tabel diingat selama tab browser terbuka (kembali dari modul lain tetap di tabel yang sama)
  const [tabel, setTabel] = useState<JenisTabel>(() => {
    try {
      return sessionStorage.getItem(KUNCI_TABEL) === "pok" ? "pok" : "kegiatan";
    } catch {
      return "kegiatan";
    }
  });
  const ganti = (v: JenisTabel) => {
    setTabel(v);
    try {
      sessionStorage.setItem(KUNCI_TABEL, v);
    } catch {
      /* penyimpanan diblokir — pilihan hanya berlaku sampai halaman ditutup */
    }
  };
  const judul = (
    <h3 className="judul-tabel">
      <span className="judul-pilih">
        <select value={tabel} onChange={(e) => ganti(e.target.value as JenisTabel)} aria-label="Pilih tabel">
          <option value="kegiatan">Kegiatan Belanja</option>
          <option value="pok">Kertas Kerja POK</option>
        </select>
      </span>
    </h3>
  );
  return tabel === "pok" ? <TabelPok judul={judul} tahun={tahun} pok={pok} /> : <TabelKegiatan judul={judul} tahun={tahun} />;
}

/* =========================================================
   Kartu target per jenis belanja (bulan terpilih)
   ========================================================= */
const nadaCapaian = (v: number): Nada => (v >= 95 ? "good" : v >= 75 ? "warn" : "bad");

/** Satu baris target per jenis belanja × sumber dana (tahun terpilih), realisasi dari kegiatan Belanjaku */
function BarisTarget({ b, bulan, dasar, tahun }: { b: TBarisTarget; bulan: number; dasar: DasarRealisasi; tahun: number }) {
  const { target, kegiatan } = useStore();
  const tahunIni = tahunBerjalan();
  // bulan yang sudah dijalani: tahun lalu semua, tahun berjalan s.d. bulan ini, tahun depan belum ada
  const batas = tahun < tahunIni ? 12 : tahun > tahunIni ? 0 : bulanBerjalan();
  const tgt = targetBaris(target, tahun, b.dana, b.jenis);
  const real = realisasiBulanan(kegiatan, tahun, dasar, cocokBaris(b));
  const i = bulan - 1;
  const targetBulan = tgt[i];
  const realisasiBulan = bulan <= batas ? real[i] : null;
  const targetSd = jumlah(tgt.slice(0, bulan));
  const realisasiSd = jumlah(real.slice(0, Math.min(bulan, batas)));
  const capaian = realisasiBulan === null || !targetBulan ? null : (realisasiBulan / targetBulan) * 100;
  const capaianSd = targetSd ? (realisasiSd / targetSd) * 100 : null;
  const bln = BULAN_12[i];

  return (
    <div className="trow" role="group" aria-label={`${b.nama} ${b.dana}`}>
      <div className="trow-head">
        <b>{b.nama}</b>
        <span className={`badge ${b.dana === "BLU" ? "w" : "i"}`}>{b.dana}</span>
        <span className={`chip ${capaian === null ? "netral" : nadaCapaian(capaian)}`}>{capaian === null ? "—" : `${desimal(capaian)}%`}</span>
      </div>
      <div
        className="bar-track"
        title={capaian === null ? (targetBulan ? "Belum ada realisasi" : "Target bulan ini belum diisi") : `${desimal(capaian)}% dari target ${NAMA_BULAN[i]}`}
      >
        <div className="bar-fill" style={{ width: `${Math.min(100, capaian ?? 0)}%` }} />
      </div>
      <dl className="trow-nilai">
        <div>
          <dt>{bln}</dt>
          <dd>
            {realisasiBulan === null ? <span>belum ada</span> : <b className="num">{rupiahSingkat(realisasiBulan)}</b>}
            <span>/</span>
            <span className="num">{targetBulan ? rupiahSingkat(targetBulan) : "—"}</span>
          </dd>
        </div>
        <div>
          <dt>s.d. {bln}</dt>
          <dd>
            <span className="num">{rupiahSingkat(realisasiSd)}</span>
            <span>/</span>
            <span className="num">{targetSd ? rupiahSingkat(targetSd) : "—"}</span>
            {capaianSd !== null && <em className={nadaCapaian(capaianSd)}>{desimal(capaianSd)}%</em>}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* =========================================================
   Halaman Dashboard
   ========================================================= */
export default function Dashboard() {
  const { penggunaAktif } = useStore();
  const [salam, setSalam] = useState("Selamat datang");
  const [filter, setFilter] = useState<FilterDana>("Gabung");
  const tahunIni = tahunBerjalan();
  const bulanIni = bulanBerjalan();
  /** Filter tahun anggaran: tahun lalu, tahun berjalan (bawaan), tahun depan */
  const [tahun, setTahun] = useState(tahunBerjalan);
  const pilihanTahun = [tahunIni - 1, tahunIni, tahunIni + 1];
  const pok = usePokTahun(tahun);
  const { daftarMak, dataPok } = pok;
  /** Filter bulan untuk kartu target — default bulan berjalan (hari ini) */
  const [bulan, setBulan] = useState(bulanBerjalan);
  /** realisasi di grafik & kartu target dihitung dari tanggal pencairan atau pengesahan */
  const [dasar, setDasar] = useState<DasarRealisasi>("pencairan");

  useEffect(() => setSalam(sapaan(new Date().getHours())), []);

  // Kartu Pagu Belanja mengikuti FA Detail SAKTI yang terakhir diunggah (Kertas Kerja POK)
  const jenis = useMemo(() => hitungJenis(daftarMak, filter), [daftarMak, filter]);
  const pagu = jumlah(jenis.map((j) => j.pagu));
  const realisasi = jumlah(jenis.map((j) => j.realisasi));
  const persen = pagu ? (realisasi / pagu) * 100 : 0;
  const periodeFa = dataPok?.sumber.periode;
  // FA Detail lebih lama dari bulan berjalan → angka pagu/blokir/realisasi belum per hari ini
  const pFa = bacaPeriode(periodeFa);
  const faUsang =
    pFa !== null &&
    (tahun === tahunIni ? pFa.tahun < tahunIni || (pFa.tahun === tahunIni && pFa.bulan < bulanIni) : tahun < tahunIni ? pFa.bulan < 12 : false);
  /** "(berjalan)" hanya untuk bulan ini di tahun berjalan */
  const berjalan = (b: number) => tahun === tahunIni && b === bulanIni;

  return (
    <>
      <PageHead
        title={`${salam}, ${penggunaAktif.nama}`}
        subtitle={`Pantau pagu, realisasi, pencairan, dan pengesahan belanja tahun anggaran ${tahun}${tahun === tahunIni ? "" : ` (tahun berjalan ${tahunIni})`} · data per ${tanggalPanjang(hariIni())}.`}
        actions={
          <>
            <label className={`sel sel-bulan sel-tahun ${tahun !== tahunIni ? "lain" : ""}`}>
              <Icon name="calendar" />
              <span className="sr">Tahun anggaran</span>
              <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
                {pilihanTahun.map((t) => (
                  <option key={t} value={t}>
                    TA {t}
                    {t === tahunIni ? " (berjalan)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="sel sel-bulan sel-bulan-saja">
              <span className="sr">Bulan untuk kartu target</span>
              <select value={bulan} onChange={(e) => setBulan(Number(e.target.value))}>
                {NAMA_BULAN.map((b, i) => (
                  <option key={b} value={i + 1}>
                    {b} {tahun}
                    {berjalan(i + 1) ? " (berjalan)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
      />

      <div className="dash">
        {/* ---------- Pagu + filter + jenis belanja ---------- */}
        <section className="panel c-pagu">
          <div className="ph" style={{ marginBottom: 0 }}>
            <span className="lbl">Pagu Belanja · {LABEL_FILTER[filter]}</span>
            <span className="badge">{KODE_DIPA}</span>
          </div>
          <div className="big num">{rupiah(pagu)}</div>
          <span className="delta up">↑ {desimal(persen)}%</span>{" "}
          <span className="note">
            {pok.memuat
              ? `memuat FA Detail TA ${tahun}…`
              : dataPok
                ? `TA ${tahun} · terealisasi s.d. ${periodeFa || "periode FA Detail"} · FA Detail SAKTI`
                : `FA Detail TA ${tahun} belum diunggah — unggah lewat tabel Kertas Kerja POK`}
          </span>
          {faUsang && (
            <span className="note fa-usang" role="status">
              FA Detail masih periode {periodeFa}. Upload FA Detail terbaru agar pagu, blokir, dan realisasi sesuai hari ini.
            </span>
          )}

          <div className="seg" role="group" aria-label="Filter sumber dana">
            {FILTER_DANA.map((f) => (
              <button key={f} type="button" className={f === filter ? "on" : ""} aria-pressed={f === filter} onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </div>

          <div className="inner">
            <div className="lbl" style={{ fontSize: 12.5 }}>
              <b style={{ color: "var(--ink)" }}>Jenis Belanja</b> &nbsp;|&nbsp; {LABEL_FILTER[filter]}
            </div>
            <div className="jenis-grid">
              {jenis.map((j) => {
                const p = j.pagu ? (j.realisasi / j.pagu) * 100 : 0;
                return (
                  <div className="jenis" key={j.kode}>
                    <div className="t">
                      <span className="sw" style={{ background: j.warna }} />
                      <span title={j.nama}>{j.kode}</span>
                      <span className="pct">{desimal(p)}%</span>
                    </div>
                    <div className="mini-track" title={`${desimal(p)}% terealisasi`}>
                      <i style={{ width: `${Math.min(100, p)}%`, background: j.warna }} />
                    </div>
                    <dl>
                      <div><dt>Pagu</dt><dd>{rupiah(j.pagu)}</dd></div>
                      <div><dt>Realisasi</dt><dd>{rupiah(j.realisasi)}</dd></div>
                      {j.lock > 0 && (
                        <div title="Blokir anggaran (kolom Lock Pagu pada FA Detail SAKTI)">
                          <dt>Blokir</dt>
                          <dd>{rupiah(j.lock)}</dd>
                        </div>
                      )}
                      <div title="Pagu − blokir − realisasi (sama dengan SISA ANGGARAN SAKTI)"><dt>Sisa</dt><dd className="sisa">{rupiah(j.sisa)}</dd></div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------- Kartu BLU & RM ---------- */}
        <KartuDana dana="BLU" tahun={tahun} daftarMak={daftarMak} />
        <KartuDana dana="RM" tahun={tahun} daftarMak={daftarMak} />

        {/* ---------- Grafik target vs realisasi ---------- */}
        <PanelGrafik filter={filter} dasar={dasar} onDasar={setDasar} tahun={tahun} daftarMak={daftarMak} />

        {/* ---------- Target per jenis belanja (ikut filter bulan di atas) ---------- */}
        <section className="panel c-side" aria-label="Target per jenis belanja">
          <div className="ph target-head">
            <div>
              <h3>Target per Jenis Belanja</h3>
              <p className="sub">
                {NAMA_BULAN[bulan - 1]} {tahun}
                {berjalan(bulan) ? " (berjalan)" : ""} · realisasi ({LABEL_DASAR[dasar]}) / target Hal. III DIPA
              </p>
            </div>
          </div>
          <div className="target-list">
            {BARIS_TARGET.map((b) => (
              <BarisTarget key={b.kode} b={b} bulan={bulan} dasar={dasar} tahun={tahun} />
            ))}
          </div>
        </section>

        {/* ---------- Tabel Kegiatan Belanja / Kertas Kerja POK ---------- */}
        <PanelTabel tahun={tahun} pok={pok} />
      </div>
    </>
  );
}
