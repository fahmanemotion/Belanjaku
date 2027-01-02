"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import GrafikTargetRealisasi, { type JenisGrafik } from "@/components/charts/GrafikTargetRealisasi";
import Icon, { type IconName } from "@/components/Icon";
import PilihRentang from "@/components/PilihRentang";
import PilihTahun from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import UnggahFaDetail from "@/components/UnggahFaDetail";
import { usePokTahun, type PokTahun } from "@/components/usePokTahun";
import { BadgeDana, EmptyRow, PageHead, Paginasi, PilihCombo, Saring, SearchBox, Status, TONE_BELANJA, useHalaman } from "@/components/ui";
import {
  BULAN_12,
  FILTER_DANA,
  JENIS_BELANJA,
  KODE_DIPA,
  bulanBerjalan,
  diTahun,
  faDetailUsang,
  tahunBerjalan,
  NAMA_BULAN,
  jumlah,
  jenisBelanjaDariAkun,
  type Dana,
  type FilterDana,
  type JenisBelanja,
  JENIS_DOKUMEN,
  opsiJenisBelanja,
} from "@/lib/data";
import {
  BARIS_TARGET,
  cocokBaris,
  cocokDana,
  nadaDeviasi,
  tahunTersedia,
  targetBaris,
  targetBulanan,
  type BarisTarget as TBarisTarget,
  type HasilRealisasi,
} from "@/lib/target";
import { useRealisasi, useRealisasiRentang, type Realisasi } from "@/components/useRealisasi";
import { ringkasanDana } from "@/lib/ringkasan";
import { SEMUA_TANGGAL, rentangPilihan, saringRentang, teksRentang, type HasilRentang, type Rentang } from "@/lib/rentang";
import type { JenisDokumen, Kegiatan, Paket } from "@/lib/types";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { desimal, hariIni, rupiah, rupiahSingkat, tanggal, tanggalJam, tanggalPanjang } from "@/lib/format";
import { susunBarisKro, type BarisKro, type BarisPok, type DataPok, type InfoMak } from "@/lib/mak";
import { NAMA_POSISI } from "@/lib/pengadaan";

const KET_BLOKIR = "Blokir anggaran: kolom Lock Pagu FA Detail SAKTI, atau blokir manual di menu Perencanaan";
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
/** Pagu, lock, realisasi, dan sisa per jenis belanja dari POK Detail (FA Detail SAKTI) */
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
 * Kartu belanja per sumber dana: pagu dari POK Detail (FA Detail); total belanja, pencairan, dan pengesahan dari menu
 * Belanja, Pencairan, dan Pengesahan (lib/ringkasan.ts), sehingga angkanya sama dengan yang tampil di menu itu.
 */
function KartuDana({ dana, tahun, daftarMak, kegiatan, paket, periode }: { dana: Dana; tahun: number; daftarMak: InfoMak[]; /** sudah disaring rentang tanggal */ kegiatan: Kegiatan[]; paket: Paket[]; /** "TA 2027" atau rentang tanggalnya */ periode: string }) {
  const { referensi } = useStore();
  const namaDana = referensi.dana.find((d) => d.kode === dana)?.nama ?? (dana === "RM" ? "Rupiah Murni" : "PNBP BLU");
  const pagu = jumlah(daftarMak.filter((m) => m.dana === dana).map((m) => m.pagu));
  const { total, pencairan, pengesahan } = useMemo(() => ringkasanDana(dana, tahun, kegiatan, paket), [dana, tahun, kegiatan, paket]);
  const persen = (a: number, b: number) => `${desimal(b ? (a / b) * 100 : 0)}%`;

  return (
    <section className="dcard" aria-label={`Ringkasan belanja ${dana}`}>
      <div className="dhead">
        <div>
          <h3>Belanja {dana}</h3>
          <p className="sub">
            {namaDana} · {periode} · {pagu ? `pagu ${rupiahSingkat(pagu)}` : "pagu belum diunggah"}
          </p>
        </div>
        <BadgeDana dana={dana} />
      </div>
      <div className="tiles">
        <Tile
          variant={dana === "BLU" ? "hot" : "ink"}
          label="Total Belanja"
          icon="trend"
          value={rupiahSingkat(total.nilai)}
          delta={pagu ? persen(total.nilai, pagu) : undefined}
          note={pagu ? "dari pagu" : "semua belanja tercatat"}
        />
        <Tile label="Nilai Pengesahan" icon="stamp" value={rupiahSingkat(pengesahan.nilai)} delta={persen(pengesahan.nilai, total.nilai)} deltaTone="plain" note="dari total belanja" />
        <Tile label="Nilai Pencairan" icon="wallet" value={rupiahSingkat(pencairan.nilai)} delta={persen(pencairan.nilai, total.nilai)} deltaTone="plain" note="dari total belanja" />
        <Tile
          label="Total Kegiatan"
          icon="grid"
          value={
            <>
              {jml(total.banyak)} <small>kegiatan</small>
            </>
          }
          delta={`${jml(pencairan.banyak)} dicairkan`}
          deltaTone="plain"
          delta2={{ teks: `${jml(pengesahan.banyak)} disahkan`, tone: "up", title: "Kegiatan yang sudah disahkan (bagian dari yang dicairkan)" }}
        />
      </div>
    </section>
  );
}

/* =========================================================
   Panel grafik Target vs Realisasi
   Target  : Halaman III DIPA yang diisi di menu Perencanaan (tabel target_penarikan)
   Realisasi: FA Detail SAKTI (basis SP2D) yang diunggah bagian Perencanaan
   ========================================================= */
type Periode = "bulanan" | "tahunan";
type Nada = "good" | "warn" | "bad";

/** Deviasi Halaman III DIPA: rata-rata selisih mutlak realisasi terhadap target tiap bulan (bulan berjalan ikut dihitung) */
interface DeviasiRpd {
  persen: number;
  /** jumlah realisasi bulan-bulan itu kurang dari targetnya (menentukan warnanya: merah bila kurang, kuning bila lebih) */
  kurang: boolean;
  /** bulan (1–12) yang dihitung: punya target, dan realisasinya tidak tergabung dengan bulan lain */
  bulan: number[];
}
function deviasiRpd(target: number[], real: HasilRealisasi, batas: number): DeviasiRpd | null {
  const bulan = target.flatMap((t, i) => (i < batas && t > 0 && !real.gabung.some((g) => i + 1 >= g.dari && i + 1 <= g.sampai) ? [i + 1] : []));
  if (!bulan.length) return null;
  return {
    bulan,
    persen: (jumlah(bulan.map((b) => Math.abs(real.nilai[b - 1] - target[b - 1]) / target[b - 1])) / bulan.length) * 100,
    kurang: jumlah(bulan.map((b) => real.nilai[b - 1] - target[b - 1])) < 0,
  };
}
const kartuDeviasi = (d: DeviasiRpd | null, tahun?: string): { label: string; nilai: string; nada?: Nada } => ({
  label: ["Deviasi Hal. III DIPA", tahun, d && (d.bulan.length > 1 ? `rata-rata ${d.bulan.length} bln` : BULAN_12[d.bulan[0] - 1])].filter(Boolean).join(" · "),
  nilai: d ? `${desimal(d.persen, 2)}%` : "—",
  nada: d ? nadaDeviasi(d.kurang ? -d.persen : d.persen) : undefined,
});

/** "Jan–Okt" */
const rentangBulan = (g: { dari: number; sampai: number }) => `${BULAN_12[g.dari - 1]}–${BULAN_12[g.sampai - 1]}`;

function PanelGrafik({
  filter,
  realisasi,
  tahun,
  daftarMak,
}: {
  filter: FilterDana;
  realisasi: Realisasi;
  /** tahun anggaran dari filter tahun Dashboard (grafik bulanan) */
  tahun: number;
  /** MAK FA Detail tahun itu (pagu untuk Kurva S bila target belum diisi) */
  daftarMak: InfoMak[];
}) {
  const { target, boleh, tahunTerkunci } = useStore();
  /** pilihan Bulanan/Tahunan, hanya untuk grafik Batang */
  const [periodeBatang, setPeriodeBatang] = useState<Periode>("bulanan");
  const tahunIni = tahunBerjalan();
  const bulanIni = bulanBerjalan();
  const { hitung, tahunFa, memuat, galat } = realisasi;
  const daftarTahun = useMemo(() => tahunTersedia(target, tahunIni, tahunFa), [target, tahunIni, tahunFa]);
  const [jenis, setJenis] = useState<JenisGrafik>("batang");
  const paguPok = jumlah(daftarMak.filter((m) => danaDari(filter).includes(m.dana)).map((m) => m.pagu));
  const bisaKurvaS = paguPok > 0 || targetBulanan(target, tahun, filter).some((v) => v > 0);
  const kurvaS = bisaKurvaS && jenis === "garis";
  /** Kurva S selalu per bulan; kembali ke Batang memakai pilihan sebelumnya */
  const periode: Periode = kurvaS ? "bulanan" : periodeBatang;

  const data = useMemo(() => {
    const cocok = cocokDana(filter);
    if (periode === "bulanan") {
      const tgt = targetBulanan(target, tahun, filter);
      const real = hitung(tahun, cocok);
      // bulan yang belum dijalani, atau sesudah periode FA Detail, tidak punya realisasi
      const batas = Math.min(tahun < tahunIni ? 12 : tahun > tahunIni ? 0 : bulanIni, real.sampai);
      return {
        labels: BULAN_12,
        labelPanjang: NAMA_BULAN.map((b) => `${b} ${tahun}`),
        target: tgt,
        realisasi: real.nilai.map((r, i) => (i < batas ? r : null)),
        gabung: real.gabung,
        // sama dengan persen di kartu Pagu Belanja; tanpa FA Detail dipakai total target
        pagu: paguPok || jumlah(tgt),
        sorot: tahun === tahunIni ? bulanIni - 1 : undefined,
        deviasi: deviasiRpd(tgt, real, batas),
      };
    }
    const rows = daftarTahun.map((t) => ({
      tahun: t,
      target: jumlah(targetBulanan(target, t, filter)),
      realisasi: jumlah(hitung(t, cocok).nilai),
    }));
    const iJalan = rows.findIndex((r) => r.tahun === tahunIni);
    // tahun berjalan dibandingkan dengan target s.d. bulan yang sudah ada realisasinya, bukan target setahun penuh
    const realIni = hitung(tahunIni, cocok);
    const tgtIni = targetBulanan(target, tahunIni, filter);
    const batasIni = Math.min(bulanIni, realIni.sampai);
    const targetSd = jumlah(tgtIni.slice(0, batasIni));
    return {
      labels: rows.map((r) => String(r.tahun)),
      labelPanjang: rows.map((r) => `TA ${r.tahun}`),
      target: rows.map((r) => r.target),
      realisasi: rows.map((r) => r.realisasi as number | null),
      gabung: [],
      pagu: 0,
      sorot: iJalan >= 0 ? iJalan : undefined,
      deviasi: deviasiRpd(tgtIni, realIni, batasIni),
      targetJalan: iJalan >= 0 && targetSd > 0 ? { i: iJalan, nilai: targetSd, teks: `s.d. ${BULAN_12[batasIni - 1]}` } : undefined,
    };
  }, [periode, tahun, filter, hitung, target, daftarTahun, tahunIni, bulanIni, paguPok]);

  const adaTarget = data.target.some((v) => v > 0);
  /** bulan yang realisasinya tergabung dengan bulan lain: deviasinya tidak bisa dihitung sendiri */
  const gabungan = (i: number) => data.gabung.find((g) => i + 1 >= g.dari && i + 1 <= g.sampai);
  /** FA Detail tahun itu belum diunggah */
  const tanpaFa = periode === "bulanan" && !memuat && !galat && !tahunFa.includes(tahun);

  // ---------- ringkasan di atas grafik ----------
  let ringkasan: { label: string; nilai: string; sub: string; nada?: Nada }[];
  if (periode === "bulanan") {
    const nR = data.realisasi.filter((r) => r !== null).length;
    const tgt = jumlah(data.target.slice(0, nR));
    const real = jumlah(data.realisasi.slice(0, nR).map((r) => r ?? 0));
    const sd = nR ? `${BULAN_12[nR - 1]} ${tahun}` : String(tahun);
    const capaian = tgt ? (real / tgt) * 100 : null;
    const selisih = real - tgt;
    ringkasan = [
      { label: `Target s.d. ${sd}`, nilai: rupiahSingkat(tgt), sub: adaTarget ? `target TA ${tahun} ${rupiahSingkat(jumlah(data.target))}` : "target belum diisi" },
      {
        label: `Realisasi s.d. ${sd}`,
        nilai: rupiahSingkat(real),
        sub: tanpaFa ? `FA Detail TA ${tahun} belum diunggah` : capaian === null ? "menurut FA Detail SAKTI" : `capaian ${desimal(capaian)}% dari target`,
        nada: capaian === null ? undefined : nadaDeviasi(capaian - 100),
      },
      {
        ...kartuDeviasi(data.deviasi),
        sub: data.deviasi
          ? `batas 5% · selisih ${selisih < 0 ? "−" : "+"}${rupiahSingkat(Math.abs(selisih))}`
          : !adaTarget
            ? "isi target untuk menghitung deviasi"
            : tanpaFa
              ? `FA Detail TA ${tahun} belum diunggah`
              : nR === 0
                ? "belum ada realisasi"
                : data.gabung.length
                  ? "realisasi per bulannya belum terpisah"
                  : "target bulan-bulan ini belum diisi",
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
        ...kartuDeviasi(data.deviasi, `TA ${tahunIni}`),
        sub: `${data.deviasi ? "batas 5% · " : jalan?.t ? "" : "target belum diisi · "}serapan ${jalan?.t ? `${desimal((jalan.r / jalan.t) * 100)}% · ` : ""}${rupiahSingkat(jalan?.r ?? 0)}`,
      },
    ];
  }

  const rentang = `${data.labels[0]}–${data.labels[data.labels.length - 1]}`;
  const sub = `${
    kurvaS ? `Kumulatif terhadap ${paguPok ? "pagu" : "total target"} · TA ${tahun}` : periode === "bulanan" ? `Per bulan · TA ${tahun}` : `Per tahun anggaran ${rentang}`
  } · ${LABEL_FILTER[filter]}`;

  return (
    <section className="panel c-chart span2">
      <div className="ph chart-head">
        <div>
          <h3>Target vs Realisasi</h3>
          {/* sengaja satu baris agar susunannya sama di Batang & Kurva S */}
          <p className="sub" title={`${sub} · realisasi menurut FA Detail SAKTI (SP2D)`}>
            {sub}
          </p>
        </div>
        <div className="chart-ctrl">
          {!kurvaS && (
            <div className="seg seg-sm" role="group" aria-label="Periode">
              {(["bulanan", "tahunan"] as Periode[]).map((p) => (
                <button key={p} type="button" className={p === periode ? "on" : ""} aria-pressed={p === periode} onClick={() => setPeriodeBatang(p)}>
                  {p === "bulanan" ? "Bulanan" : "Tahunan"}
                </button>
              ))}
            </div>
          )}

          <div className="seg seg-sm seg-ic" role="group" aria-label="Jenis grafik">
            <button type="button" className={kurvaS ? "" : "on"} aria-pressed={!kurvaS} onClick={() => setJenis("batang")}>
              <Icon name="bars" />
              Batang
            </button>
            <button
              type="button"
              className={kurvaS ? "on" : ""}
              aria-pressed={kurvaS}
              onClick={() => setJenis("garis")}
              disabled={!bisaKurvaS}
              title={!bisaKurvaS ? "Kurva S butuh target atau pagu" : undefined}
            >
              <Icon name="curve" />
              Kurva S
            </button>
          </div>
        </div>
      </div>

      {!adaTarget && (
        <p className="grafik-kosong">
          <Icon name="info" />
          <span>
            Target penarikan {periode === "bulanan" ? `TA ${tahun}` : ""} belum diisi, grafik baru menampilkan realisasi.{" "}
            {boleh("target.kelola") ? <Link href="/perencanaan">Isi target di menu Perencanaan</Link> : `Target diisi ${tahunTerkunci ? "Administrator" : "bagian Perencanaan"}.`}
          </span>
        </p>
      )}

      {(galat || tanpaFa) && (
        <p className="grafik-kosong">
          <Icon name="info" />
          <span>
            {galat
              ? `Realisasi dari FA Detail belum bisa dimuat (${galat}). Muat ulang halaman untuk mencoba lagi.`
              : `FA Detail TA ${tahun} belum diunggah, jadi realisasinya belum ada. FA Detail diunggah bagian Perencanaan.`}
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
          key={`${periode}-${kurvaS}`}
          labels={data.labels}
          labelPanjang={data.labelPanjang}
          target={data.target}
          realisasi={data.realisasi}
          jenis={kurvaS ? "garis" : "batang"}
          pagu={data.pagu || 1}
          sorot={data.sorot}
          targetJalan={data.targetJalan}
          gabung={data.labels.map((_, i) => {
            const g = gabungan(i);
            const akhir = i + 1 === g?.sampai;
            return g && { akhir, teks: akhir ? `Realisasi ${rentangBulan(g)} tercatat di sini` : `Realisasi tercatat di ${BULAN_12[g.sampai - 1]}` };
          })}
          ariaLabel={`Grafik target dan realisasi belanja, ${sub}`}
        />
      </div>

      <div className="chart-foot">
        <div className="legend">
          {adaTarget && <span><i style={{ background: "var(--accent)" }} />Target</span>}
          <span><i style={{ background: "var(--ink)" }} />Realisasi</span>
          {kurvaS && adaTarget && <span><i style={{ background: "var(--accent)", opacity: 0.3 }} />Deviasi</span>}
        </div>
        {(data.sorot !== undefined || adaTarget) && (
          <p className="note">
            {data.sorot !== undefined && `Kolom abu-abu: ${periode === "bulanan" ? "bulan" : "tahun"} berjalan, angkanya masih bisa berubah. `}
            {adaTarget && `Deviasi terhadap target${data.targetJalan ? ` (TA ${tahunIni}: target ${data.targetJalan.teks})` : ""}: hijau dalam batas 5%, merah kurang, kuning lebih.`}
          </p>
        )}
        {data.gabung.map((g) => (
          <p className="note" key={g.sampai}>
            Realisasi {rentangBulan(g)} {tahun} tampil sekaligus di {BULAN_12[g.sampai - 1]} karena FA Detail bulan sebelumnya tidak diunggah; deviasi bulan-bulan itu tidak dihitung.
          </p>
        ))}
      </div>
    </section>
  );
}

/* =========================================================
   Tabel Kegiatan Belanja & Kegiatan Unit
   Isinya sama; Kegiatan Unit menampilkan Unit Kerja sebagai pengganti No. Dokumen & Penyedia.
   ========================================================= */
/** pilihan filter untuk dokumen yang memang tidak dicatat per unit kerja (Honor Narsum & Invoice) */
const TANPA_UNIT = "-";
const teksTanggal = (t: ReturnType<HasilRentang["tanggal"]>) => `${t.nama} ${tanggal(t.iso)}`;
type FilterDok = "Semua" | JenisDokumen;
type FilterSumber = "Semua" | Dana;
type FilterJenisBelanja = "Semua" | JenisBelanja;

const NAMA_JENIS_BELANJA: Record<JenisBelanja, string> = {
  Pegawai: "Belanja Pegawai",
  Barang: "Belanja Barang",
  Modal: "Belanja Modal",
};

function TabelKegiatan({ judul, tahun, kegiatan, periode, tanggalSaring, perUnit = false }: { judul: ReactNode; tahun: number; /** sudah disaring rentang tanggal */ kegiatan: Kegiatan[]; /** "TA 2027" atau rentang tanggalnya */ periode: string; /** ada bila rentang tanggal dipilih: tanggalnya ikut ditampilkan */ tanggalSaring?: HasilRentang["tanggal"]; perUnit?: boolean }) {
  // Semua peran melihat seluruh kegiatan (pengguna tidak terikat unit kerja)
  const { namaUnit } = useStore();
  const [sumber, setSumber] = useState<FilterSumber>("Semua");
  const [jenisBel, setJenisBel] = useState<FilterJenisBelanja>("Semua");
  /** jenis belanja yang tidak ada di sumber dana baru (mis. Pegawai di BLU) kembali ke Semua */
  const gantiSumber = (d: FilterSumber) => {
    setSumber(d);
    if (!opsiJenisBelanja(d).some((o) => o.value === jenisBel)) setJenisBel("Semua");
  };
  const [dok, setDok] = useState<FilterDok>("Semua");
  const [unit, setUnit] = useState("Semua");
  const [cari, setCari] = useState("");
  const adaFilter = sumber !== "Semua" || jenisBel !== "Semua" || dok !== "Semua" || unit !== "Semua" || cari !== "";

  // pilihan unit hanya unit yang punya kegiatan di tahun ini; unit yang sedang dipilih tetap ada walau tahunnya diganti
  const opsiUnit = useMemo(() => {
    const ada = new Set(kegiatan.filter((k) => diTahun(k.tanggal, tahun)).map((k) => k.unit || TANPA_UNIT));
    if (unit !== "Semua") ada.add(unit);
    const tanpa = ada.delete(TANPA_UNIT);
    return [
      { value: "Semua", label: "Semua unit" },
      ...[...ada].map((u) => ({ value: u, label: namaUnit(u) })).sort((a, b) => a.label.localeCompare(b.label, "id")),
      ...(tanpa ? [{ value: TANPA_UNIT, label: "Tanpa unit kerja" }] : []),
    ];
  }, [kegiatan, tahun, unit, namaUnit]);

  const baris = useMemo(() => {
    const q = cari.toLowerCase();
    return kegiatan.filter(
      (k) =>
        diTahun(k.tanggal, tahun) &&
        (sumber === "Semua" || k.dana === sumber) &&
        (jenisBel === "Semua" || jenisBelanjaDariAkun(k.akun) === jenisBel) &&
        (dok === "Semua" || k.jenisDokumen === dok) &&
        (unit === "Semua" || (k.unit || TANPA_UNIT) === unit) &&
        // yang dicari hanya isi kolom yang tampil
        [k.uraian, ...(perUnit ? [k.unit && namaUnit(k.unit)] : [k.noDokumen, k.penyedia]), k.akun, k.mak].join(" ").toLowerCase().includes(q),
    );
  }, [kegiatan, tahun, sumber, jenisBel, dok, unit, cari, perUnit, namaUnit]);
  const total = jumlah(baris.map((k) => k.nilai));
  const kolom = kolomKegiatan(false, perUnit);
  // 25 kegiatan per halaman; setiap filter berubah kembali ke halaman 1
  const hal = useHalaman(baris, periode);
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
    setUnit("Semua");
    setCari("");
    hal.awal();
  };

  return (
    <section className="panel span3 ada-paginasi" ref={hal.ref}>
      <div className="ph">
        <div>
          {judul}
          <p className="sub">
            {periode} · {jml(baris.length)} kegiatan masuk dari Belanja · total {rupiah(total)}
            {sumber !== "Semua" && ` · ${sumber}`}
            {jenisBel !== "Semua" && ` · ${NAMA_JENIS_BELANJA[jenisBel]}`}
            {dok !== "Semua" && ` · ${dok}`}
            {unit !== "Semua" && ` · ${unit === TANPA_UNIT ? "Tanpa unit kerja" : namaUnit(unit)}`}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<FilterSumber>
            label="Sumber dana"
            value={sumber}
            onChange={saring(gantiSumber)}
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
            opsi={opsiJenisBelanja(sumber)}
          />
          <Saring<FilterDok>
            label="Jenis dokumen"
            value={dok}
            onChange={saring(setDok)}
            opsi={[{ value: "Semua", label: "Semua dokumen" }, ...JENIS_DOKUMEN.map((j) => ({ value: j.value, label: j.value }))]}
          />
          {perUnit && <Saring<string> label="Unit kerja" value={unit} onChange={saring(setUnit)} opsi={opsiUnit} pas />}
          <SearchBox id="kegiatan-cari" value={cari} onChange={saring(setCari)} placeholder={perUnit ? "Cari kegiatan atau unit" : "Cari kegiatan atau penyedia"} />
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
              <KepalaKegiatan perUnit={perUnit} />
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {baris.length === 0 ? (
              <EmptyRow cols={kolom + 1}>{tanggalSaring && !adaFilter ? `Tidak ada kegiatan bertanggal ${periode}.` : "Tidak ada kegiatan yang cocok."}</EmptyRow>
            ) : (
              hal.tampil.map((k) => (
                <tr key={k.id}>
                  <SelKegiatan k={k} perUnit={perUnit} tanggal={tanggalSaring && teksTanggal(tanggalSaring(k))} />
                  <td data-label="Status">
                    <Status tone={TONE_BELANJA[k.status]}>{NAMA_POSISI[k.status]}</Status>
                    {(k.pengesahan ?? k.pencairan) && <span className="status-rekap mono">{(k.pengesahan ?? k.pencairan)?.nomor}</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={kolom - 1}>
                  Total {jml(baris.length)} kegiatan
                  {hal.jumlahHalaman > 1 && <span className="note"> (semua halaman)</span>}
                </td>
                <td className="r num">{rupiah(total)}</td>
                <td />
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
   Tabel POK Detail & POK per KRO (dari FA Detail SAKTI)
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

function SelDanaPok({ dana, ket }: { dana: Dana; ket: string }) {
  return (
    <td className="dana-pok" data-label="Sumber Dana" title={ket}>
      <BadgeDana dana={dana} />
    </td>
  );
}

/** Pagu, Realisasi (+ % serapan), Sisa Anggaran (+ blokir): sama di kedua tabel POK */
function SelAngkaPok({ b }: { b: Pick<BarisPok, "pagu" | "lock" | "realisasi" | "sisa"> }) {
  return (
    <>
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
    </>
  );
}

function BarisTabelKro({ b }: { b: BarisKro }) {
  return (
    <tr>
      <td className="main">
        <div className="pok-uraian">
          <b>{b.uraian}</b>
          <small>{b.induk}</small>
        </div>
      </td>
      <td className="mono kode-mak" data-label="Kode MAK" title={b.kegiatan}>
        <KodeMak kode={b.kode} />
      </td>
      <SelDanaPok dana={b.dana} ket={b.dana === "BLU" ? "BLU — akun 525xxx & 537xxx di kode ini" : "RM — akun selain 525xxx & 537xxx di kode ini"} />
      <SelAngkaPok b={b} />
    </tr>
  );
}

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
      <SelDanaPok dana={m.dana} ket={m.dana === "BLU" ? `BLU — akun ${m.akun.slice(0, 3)}xxx adalah belanja BLU` : `RM — akun ${m.akun} bukan 525xxx/537xxx`} />
      <SelAngkaPok b={b} />
    </tr>
  );
}

function TabelPok({ judul, tahun, pok, perKro }: { judul: ReactNode; tahun: number; pok: PokTahun; perKro: boolean }) {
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
  return <TabelPokIsi judul={judul} barisPok={pok.barisPok} dataPok={pok.dataPok} bisaUnggah={boleh("pok.unggah")} perKro={perKro} />;
}

/** FA Detail tahun anggaran terpilih belum diunggah */
function PokKosong({ judul, tahun, bisaUnggah }: { judul: ReactNode; tahun: number; bisaUnggah: boolean }) {
  const { pilihTahun } = useStore();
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
        <b>POK TA {tahun} belum tersedia</b>
        <p>Unggah Laporan FA Detail 16 Segmen dari SAKTI (.xlsx) untuk mengisi tabel ini, kartu Pagu Belanja, dan daftar MAK di form catat belanja.</p>
        {bisaUnggah ? (
          <button type="button" className="btn dark sm" onClick={() => setUnggah(true)}>
            <Icon name="upload" />
            Upload FA Detail
          </button>
        ) : (
          <span className="note">Upload dilakukan oleh Perencanaan atau Administrator.</span>
        )}
      </div>
      {unggah && <UnggahFaDetail onClose={() => setUnggah(false)} onTersimpan={pilihTahun} />}
    </section>
  );
}

/** perKro: baris yang sama dijumlahkan per kode tiga ruas (1975.DAB.002) & sumber dana; saringannya sama, pencariannya per kode */
function TabelPokIsi({ judul, barisPok, dataPok, bisaUnggah, perKro }: { judul: ReactNode; barisPok: BarisPok[]; dataPok: DataPok; bisaUnggah: boolean; perKro: boolean }) {
  const { pilihTahun } = useStore();
  const [sumber, setSumber] = useState<FilterSumber>("Semua");
  const [jenisBel, setJenisBel] = useState<FilterJenisBelanja>("Semua");
  /** jenis belanja yang tidak ada di sumber dana baru (mis. Pegawai di BLU) kembali ke Semua */
  const gantiSumber = (d: FilterSumber) => {
    setSumber(d);
    if (!opsiJenisBelanja(d).some((o) => o.value === jenisBel)) setJenisBel("Semua");
  };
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
  const { rinci, kro } = useMemo(() => {
    const kata = cari.toLowerCase().split(/\s+/).filter(Boolean);
    const rinci = barisPok.filter(
      (b, i) =>
        (sumber === "Semua" || b.mak.dana === sumber) &&
        (jenisBel === "Semua" || jenisBelanjaDariAkun(b.mak.akun) === jenisBel) &&
        // per KRO: dicari setelah dijumlahkan, supaya angkanya tetap angka utuh kode itu
        (perKro || kata.every((k) => indeks[i].includes(k))),
    );
    if (!perKro) return { rinci, kro: [] };
    return { rinci, kro: susunBarisKro(rinci).filter((b) => kata.every((k) => [b.uraian, b.induk, b.kegiatan, b.kode].join(" ").toLowerCase().includes(k))) };
  }, [barisPok, indeks, sumber, jenisBel, cari, perKro]);
  const baris: (BarisPok | BarisKro)[] = perKro ? kro : rinci;
  const total = useMemo(
    () =>
      (perKro ? kro : rinci).reduce(
        (a, b) => ({ pagu: a.pagu + b.pagu, lock: a.lock + b.lock, realisasi: a.realisasi + b.realisasi, sisa: a.sisa + b.sisa }),
        { pagu: 0, lock: 0, realisasi: 0, sisa: 0 },
      ),
    [perKro, kro, rinci],
  );
  const adaItem = barisPok.some((b) => b.noItem);
  const ringkas = useMemo(() => {
    if (perKro) return `${jml(new Set(kro.map((b) => b.kode)).size)} KRO`;
    const mak = `${jml(new Set(rinci.map((b) => b.mak.kode)).size)} MAK`;
    return adaItem ? `${jml(rinci.length)} item · ${mak}` : mak;
  }, [perKro, kro, rinci, adaItem]);
  // 25 baris per halaman; setiap filter berubah kembali ke halaman 1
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
            {ringkas}
            {src.periode && ` · ${src.periode}`}
            {sumber !== "Semua" && ` · ${sumber}`}
            {jenisBel !== "Semua" && ` · ${NAMA_JENIS_BELANJA[jenisBel]}`}
          </p>
        </div>
        <div className="tbar filter-kegiatan filter-pok">
          <Saring<FilterSumber>
            label="Sumber dana"
            value={sumber}
            onChange={saring(gantiSumber)}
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
            opsi={opsiJenisBelanja(sumber)}
          />
          {bisaUnggah && (
            <button type="button" className="btn dark sm tombol-unggah" onClick={() => setUnggah(true)}>
              <Icon name="upload" />
              Upload FA Detail
            </button>
          )}
          <SearchBox id="pok-cari" value={cari} onChange={saring(setCari)} placeholder={perKro ? "Cari uraian atau kode" : "Cari uraian, MAK, atau akun"} />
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
          <small>{LABEL_FILTER[sumber === "Semua" ? "Gabung" : sumber]}</small>
        </div>
        <div title={KET_BLOKIR}>
          <span>Blokir</span>
          <b className="num bad">{rupiah(total.lock)}</b>
          <small>{total.lock > 0 ? `${persenSerapan(total.lock, total.pagu)} dari pagu` : "tanpa blokir"}</small>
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
        <table className={`tabel-pok ${perKro ? "tabel-kro" : ""}`}>
          <thead>
            <tr>
              <th>{perKro ? "Uraian KRO" : "Uraian Kegiatan"}</th>
              <th>Kode MAK</th>
              {!perKro && <th>Akun</th>}
              <th>Sumber Dana</th>
              <th className="r">Pagu</th>
              <th className="r">Realisasi</th>
              <th className="r">Sisa Anggaran</th>
            </tr>
          </thead>
          <tbody>
            {hal.tampil.length === 0 ? (
              <EmptyRow cols={perKro ? 6 : 7}>Tidak ada baris POK yang cocok.</EmptyRow>
            ) : (
              hal.tampil.map((b) => ("mak" in b ? <BarisTabelPok key={b.id} b={b} /> : <BarisTabelKro key={b.id} b={b} />))
            )}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={perKro ? 3 : 4}>
                  Total {ringkas}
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
        satuan={perKro ? "baris" : adaItem ? "item" : "MAK"}
        onPindah={hal.pindah}
      />

      {unggah && <UnggahFaDetail onClose={() => setUnggah(false)} onTersimpan={pilihTahun} />}
    </section>
  );
}

/* =========================================================
   Panel tabel dashboard: judulnya dropdown Kegiatan Belanja ⇄ Kegiatan Unit ⇄ POK Detail ⇄ POK per KRO
   ========================================================= */
type JenisTabel = "kegiatan" | "unit" | "pok" | "kro";
const KUNCI_TABEL = "belanjaku-tabel-dashboard";

function PanelTabel({ tahun, pok, ...saring }: { tahun: number; pok: PokTahun; kegiatan: Kegiatan[]; periode: string; tanggalSaring?: HasilRentang["tanggal"] }) {
  // pilihan tabel diingat selama tab browser terbuka (kembali dari modul lain tetap di tabel yang sama)
  const [tabel, setTabel] = useState<JenisTabel>(() => {
    try {
      const v = sessionStorage.getItem(KUNCI_TABEL);
      return v === "pok" || v === "kro" || v === "unit" ? v : "kegiatan";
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
      <PilihCombo<JenisTabel>
        label="Pilih tabel"
        pas
        kelas="judul-pilih"
        value={tabel}
        onChange={ganti}
        opsi={[
          { value: "kegiatan", label: "Kegiatan Belanja" },
          { value: "unit", label: "Kegiatan Unit" },
          { value: "pok", label: "POK Detail" },
          { value: "kro", label: "POK per KRO" },
        ]}
      />
    </h3>
  );
  // key: filter kembali ke awal saat pindah tabel, supaya filter unit tidak ikut terbawa tanpa terlihat
  return tabel === "pok" || tabel === "kro" ? (
    <TabelPok key={tabel} judul={judul} tahun={tahun} pok={pok} perKro={tabel === "kro"} />
  ) : (
    <TabelKegiatan key={tabel} judul={judul} tahun={tahun} perUnit={tabel === "unit"} {...saring} />
  );
}

/* =========================================================
   Kartu target per jenis belanja (bulan terpilih)
   ========================================================= */
const nadaCapaian = (v: number): Nada => nadaDeviasi(v - 100);

/** Satu baris target per jenis belanja × sumber dana (tahun terpilih), realisasi dari FA Detail */
function BarisTarget({ b, bulan, realisasi, tahun }: { b: TBarisTarget; bulan: number; realisasi: Realisasi; tahun: number }) {
  const { target } = useStore();
  const tahunIni = tahunBerjalan();
  // bulan yang sudah dijalani: tahun lalu semua, tahun berjalan s.d. bulan ini, tahun depan belum ada
  const real = realisasi.hitung(tahun, cocokBaris(b));
  const batas = Math.min(tahun < tahunIni ? 12 : tahun > tahunIni ? 0 : bulanBerjalan(), real.sampai);
  const tgt = targetBaris(target, tahun, b.dana, b.jenis);
  /** periode baris atas: Januari s.d. bulan terpilih, atau s.d. bulan terakhir yang sudah ada realisasinya bila belum sampai ke sana */
  const bulanSd = Math.min(bulan, batas || bulan);
  /** bulan itu tergabung dengan bulan sesudahnya di satu FA Detail: realisasi s.d. bulan itu sendiri tidak diketahui */
  const g = real.gabung.find((x) => bulanSd >= x.dari && bulanSd < x.sampai);
  const targetSd = jumlah(tgt.slice(0, bulanSd));
  const realisasiSd = batas === 0 || g ? null : jumlah(real.nilai.slice(0, bulanSd));
  const capaian = targetSd && realisasiSd !== null ? (realisasiSd / targetSd) * 100 : null;
  /** baris bawah: seluruh realisasi tahun itu terhadap target setahun. Warnanya netral, tahunnya belum tentu selesai */
  const targetSetahun = jumlah(tgt);
  const realisasiSetahun = batas === 0 ? null : jumlah(real.nilai.slice(0, batas));
  const serapan = targetSetahun && realisasiSetahun !== null ? (realisasiSetahun / targetSetahun) * 100 : null;

  return (
    <div className="trow" role="group" aria-label={`${b.nama} ${b.dana}`}>
      <div className="trow-head">
        <b>{b.nama}</b>
        <span className={`badge ${b.dana === "BLU" ? "w" : "i"}`}>{b.dana}</span>
        <span className={`chip ${capaian === null ? "netral" : nadaCapaian(capaian)}`}>{capaian === null ? "—" : `${desimal(capaian)}%`}</span>
      </div>
      <div
        className="bar-track"
        title={capaian === null ? (targetSd ? "Belum ada realisasi" : `Target s.d. ${NAMA_BULAN[bulanSd - 1]} belum diisi`) : `${desimal(capaian)}% dari target s.d. ${NAMA_BULAN[bulanSd - 1]}`}
      >
        <div className="bar-fill" style={{ width: `${Math.min(100, capaian ?? 0)}%` }} />
      </div>
      <dl className="trow-nilai">
        <div>
          <dt>s.d. {BULAN_12[bulanSd - 1]}</dt>
          <dd>
            {realisasiSd === null ? <span title={g ? `Realisasi ${rentangBulan(g)} hanya diketahui sebagai satu jumlah` : undefined}>{g ? "tergabung" : "belum ada"}</span> : <b className="num">{rupiahSingkat(realisasiSd)}</b>}
            <span>/</span>
            <span className="num">{targetSd ? rupiahSingkat(targetSd) : "—"}</span>
          </dd>
        </div>
        {/* s.d. Desember sudah ada di baris atas: tidak diulang */}
        {bulanSd < 12 && (
          <div>
            <dt>s.d. Des</dt>
            <dd title={serapan === null ? undefined : `${desimal(serapan)}% dari target setahun`}>
              {realisasiSetahun === null ? <span>belum ada</span> : <span className="num">{rupiahSingkat(realisasiSetahun)}</span>}
              <span>/</span>
              <span className="num">{targetSetahun ? rupiahSingkat(targetSetahun) : "—"}</span>
              {serapan !== null && <em>{desimal(serapan)}%</em>}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/* =========================================================
   Realisasi FA Detail dalam rentang tanggal (di kartu Pagu Belanja)
   ========================================================= */
const rupiahAtauKosong = (n: number | null) => (n === null ? "—" : n < 0 ? `−${rupiah(-n)}` : rupiah(n));

/** Angkanya selisih dua unggahan FA Detail, jadi tanggal unggahannya ditulis supaya jelas apa yang dihitung */
function RealisasiDalamRentang({ rentang, hasil, nilai, pagu }: { rentang: Rentang; hasil: NonNullable<ReturnType<typeof useRealisasiRentang>>; nilai: number | null; pagu: number }) {
  const { awal, akhir } = hasil.data ?? {};
  const ket = hasil.memuat
    ? "memuat…"
    : hasil.galat
      ? `Belum bisa dimuat (${hasil.galat})`
      : !akhir
        ? "Tidak ada FA Detail yang diunggah di rentang ini"
        : awal
          ? `FA Detail ${tanggal(akhir)} dikurangi FA Detail ${tanggal(awal)}`
          : rentang.dari.endsWith("-01-01")
            ? `FA Detail ${tanggal(akhir)}, dihitung dari awal tahun`
            : `FA Detail ${tanggal(akhir)}, dihitung dari awal tahun karena belum ada unggahan sebelum ${tanggal(rentang.dari)}`;
  return (
    <div className="rentang-fa" role="status">
      <span>Realisasi {teksRentang(rentang)}</span>
      <b className="num">{rupiahAtauKosong(nilai)}</b>
      {nilai !== null && pagu > 0 && <em>{desimal((nilai / pagu) * 100, 2)}% dari pagu</em>}
      <small>{ket}</small>
    </div>
  );
}

/* =========================================================
   Halaman Dashboard
   ========================================================= */
export default function Dashboard() {
  const { penggunaAktif, tahunAktif: tahun, boleh, tahunTerkunci, kegiatan, paket } = useStore();
  const [salam, setSalam] = useState("Selamat datang");
  const [filter, setFilter] = useState<FilterDana>("Gabung");
  const tahunIni = tahunBerjalan();
  const pok = usePokTahun(tahun);
  const { daftarMak, dataPok } = pok;
  /** Filter bulan untuk kartu target — default bulan berjalan (hari ini) */
  const [bulan, setBulan] = useState(bulanBerjalan);
  /** realisasi di grafik & kartu target: FA Detail (SP2D) */
  const realisasiGrafik = useRealisasi();
  /** Filter rentang tanggal: kartu BLU/RM & tabel kegiatan disaring sekali di sini, realisasinya dari catatan harian FA Detail */
  const [pilihan, setPilihan] = useState(SEMUA_TANGGAL);
  const { dari, sampai } = rentangPilihan(pilihan, tahun) ?? {};
  const rentang = useMemo(() => (dari && sampai ? { dari, sampai } : null), [dari, sampai]);
  const disaring = useMemo(() => (rentang ? saringRentang(rentang, kegiatan, paket) : { kegiatan, paket, tanggal: undefined }), [rentang, kegiatan, paket]);
  const realisasiFa = useRealisasiRentang(tahun, rentang);
  const periode = rentang ? teksRentang(rentang) : `TA ${tahun}`;

  useEffect(() => setSalam(sapaan(new Date().getHours())), []);

  // Kartu Pagu Belanja mengikuti FA Detail SAKTI yang terakhir diunggah (POK Detail)
  const jenis = useMemo(() => hitungJenis(daftarMak, filter), [daftarMak, filter]);
  const pagu = jumlah(jenis.map((j) => j.pagu));
  const realisasi = jumlah(jenis.map((j) => j.realisasi));
  const persen = pagu ? (realisasi / pagu) * 100 : 0;
  const periodeFa = dataPok?.sumber.periode;
  // FA Detail lebih lama dari bulan berjalan → angka pagu/blokir/realisasi belum per hari ini
  const faUsang = faDetailUsang(periodeFa, tahun);
  /** realisasi FA Detail dalam rentang per jenis belanja; null = belum diketahui */
  const realisasiRentang = (kode?: JenisBelanja) =>
    realisasiFa?.data?.akhir ? jumlah(realisasiFa.data.rincian.filter((r) => danaDari(filter).includes(r.dana as Dana) && (!kode || r.jenis === kode)).map((r) => Number(r.nilai) || 0)) : null;

  return (
    <>
      <PageHead
        title={`${salam}, ${penggunaAktif.nama}`}
        subtitle={`Pantau pagu, realisasi, pencairan, dan pengesahan belanja tahun anggaran ${tahun}${tahun === tahunIni ? "" : ` (tahun berjalan ${tahunIni})`} · data per ${tanggalPanjang(hariIni())}.`}
        actions={
          <>
            <PilihTahun />
            <PilihCombo
              label="Bulan untuk kartu target"
              pas
              kelas="sel-bulan sel-bulan-saja"
              value={String(bulan)}
              onChange={(b) => setBulan(Number(b))}
              opsi={NAMA_BULAN.map((b, i) => ({ value: String(i + 1), label: `${b} ${tahun}` }))}
            />
            <PilihRentang tahun={tahun} pilihan={pilihan} onGanti={setPilihan} />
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
                : `FA Detail TA ${tahun} belum diunggah${boleh("pok.unggah") ? " — unggah lewat tabel POK Detail" : ""}`}
          </span>
          {faUsang && (
            <span className="note fa-usang" role="status">
              FA Detail masih periode {periodeFa}. {boleh("pok.unggah") ? "Upload" : `Minta ${tahunTerkunci ? "Administrator" : "Perencanaan"} mengunggah`} FA Detail terbaru agar pagu, blokir, dan realisasi sesuai hari ini.
            </span>
          )}

          {rentang && realisasiFa && <RealisasiDalamRentang rentang={rentang} hasil={realisasiFa} nilai={realisasiRentang()} pagu={pagu} />}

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
                      <div title={KET_BLOKIR}><dt>Blokir</dt><dd className="blokir">{rupiah(j.lock)}</dd></div>
                      <div><dt>Realisasi</dt><dd>{rupiah(j.realisasi)}</dd></div>
                      {rentang && <div title={`Realisasi ${periode}`}><dt>Realisasi rentang</dt><dd>{rupiahAtauKosong(realisasiRentang(j.kode))}</dd></div>}
                      <div title="Pagu − blokir − realisasi (sama dengan SISA ANGGARAN SAKTI)"><dt>Sisa</dt><dd className="sisa">{rupiah(j.sisa)}</dd></div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------- Kartu BLU & RM ---------- */}
        <KartuDana dana="BLU" tahun={tahun} daftarMak={daftarMak} kegiatan={disaring.kegiatan} paket={disaring.paket} periode={periode} />
        <KartuDana dana="RM" tahun={tahun} daftarMak={daftarMak} kegiatan={disaring.kegiatan} paket={disaring.paket} periode={periode} />

        {/* ---------- Grafik target vs realisasi ---------- */}
        <PanelGrafik filter={filter} realisasi={realisasiGrafik} tahun={tahun} daftarMak={daftarMak} />

        {/* ---------- Target per jenis belanja (ikut filter bulan di atas) ---------- */}
        <section className="panel c-side" aria-label="Target per jenis belanja">
          <div className="ph target-head">
            <div>
              <h3>Target per Jenis Belanja</h3>
              <p className="sub">
                s.d. {NAMA_BULAN[bulan - 1]} {tahun} · realisasi (FA Detail SAKTI) / target Hal. III DIPA
              </p>
            </div>
          </div>
          <div className="target-list">
            {BARIS_TARGET.map((b) => (
              <BarisTarget key={b.kode} b={b} bulan={bulan} realisasi={realisasiGrafik} tahun={tahun} />
            ))}
          </div>
        </section>

        {/* ---------- Tabel Kegiatan Belanja / Kegiatan Unit / POK Detail / POK per KRO ---------- */}
        <PanelTabel tahun={tahun} pok={pok} kegiatan={disaring.kegiatan} periode={periode} tanggalSaring={disaring.tanggal} />
      </div>
    </>
  );
}
