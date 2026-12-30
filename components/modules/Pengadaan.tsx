"use client";

/**
 * Modul Pengadaan — alur dokumen Kwitansi (sesuai berkas NODIN_KWITANSI.xlsx):
 *   1. PPK               : Nota Dinas Perintah Pengadaan Barang/Jasa + HPS
 *   2. Pejabat Pengadaan : Surat Pesanan kepada penyedia (pihak ketiga)
 *   3. Pejabat Pengadaan : Nota / Bukti Pembelian
 *   4. PPK               : Kwitansi, BAP & BAST beserta lampirannya
 *   5. Validasi          : Pejabat Pengadaan & PPK paket itu → dokumen belanja Kwitansi di Daftar Pencairan (components/ValidasiPaket.tsx)
 * Pelaku di atas adalah penanda tangannya; Operator Pengadaan boleh mengerjakan tahap 1–4 paket mana pun, RM maupun BLU.
 * Semua peran dapat melihat dan mencetak dokumen; tombol aksi hanya tampil untuk pelaku tahapnya.
 * Tahap yang sudah terbit bisa diubah sampai paketnya selesai divalidasi (sejak v103); tahap terakhir bisa dibatalkan (dengan alasan).
 * Aturan yang sama diperiksa ulang di database (supabase/migrations/20261020090000_pengadaan_kwitansi.sql).
 * Paket alur Kontrak (SPK) dikelola di modul Kontrak (components/modules/Kontrak.tsx).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { MenungguHps } from "@/components/BarisBelanja";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import Icon from "@/components/Icon";
import IsianMak, { useIsianMak } from "@/components/IsianMak";
import IsianPenyedia, { useIsianPenyedia } from "@/components/IsianPenyedia";
import IsianDokumen, { nomorAwal, nomorLengkap, type NilaiNomor } from "@/components/IsianDokumen";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { useMakBelumAda, useMakTahun } from "@/components/usePokTahun";
import {
  TabelBeli,
  TabelHps,
  TabelLampiran,
  barisDariItem,
  barisKosong,
  barisTerisi,
  itemDariBaris,
  pesanBarang,
  salahBarang,
  type BarisBarang,
} from "@/components/TabelBarang";
import { CatatanMakBelumAda, TandaMakBelumAda } from "@/components/TandaMak";
import { BadgeDana, Dialog, DiTabelLain, EmptyRow, Field, Modal, PageHead, Paginasi, PilihDana, Saring, SearchBox, Status, TONE_BELANJA, TabelLihatSaja, Tabs, useHalaman, type Tone } from "@/components/ui";
import { PERAN_PPK, adalahOperator, adalahPp, adalahPpk, akunSesuaiDana, danaPeran, danaPpk, peranPp, sudahDicairkan, tujuanBelanja, type Dana } from "@/lib/data";
import { hariIni, rupiah, rupiahSingkat, tanggal, tanggalBaru } from "@/lib/format";
import { akunDariMak } from "@/lib/mak";
import {
  BATAS_KWITANSI,
  lebihBatasKwitansi,
  TAHAP,
  angkaVolume,
  belumTervalidasi,
  dataPejabat,
  dataPenyedia,
  dikembalikan,
  dokumenTahap,
  hitungTotal,
  kurangPejabat,
  kurangPenyedia,
  nilaiBaris,
  nilaiPaket,
  nomorItem,
  nomorGanda,
  pisahJudul,
  nomorOtomatis,
  rupiahHarga,
  sebutBagian,
  selisihHari,
  sisaValidasi,
  tambahHari,
  terbilangRupiah,
  totalBeli,
  totalHps,
  validasiSaya,
  type KodeDokumen,
} from "@/lib/pengadaan";
import {
  BarValidasi,
  CatatanKembali,
  CatatanTerkunci,
  CatatanUbah,
  KepalaCentang,
  LangkahValidasi,
  SelCentang,
  StatusValidasi,
  labelUbah,
  pesanDiubah,
  useCentangValidasi,
} from "@/components/ValidasiPaket";
import type { Kegiatan, Paket, TahapPaket } from "@/lib/types";

/** Pratinjau cetak (10 templat dokumen + kop & logo yang tertanam di kode) dimuat terpisah agar halaman tetap ringan */
const muatCetak = () => import("@/components/CetakPengadaan");
const CetakPengadaan = dynamic(muatCetak, {
  ssr: false,
  loading: () => (
    <div className="pratinjau pratinjau-dok" role="status" aria-live="polite">
      <p className="pratinjau-kosong">Menyiapkan dokumen…</p>
    </div>
  ),
});

/** Modul ini hanya menampilkan paket alur Kwitansi (tahap 1–4); paket Kontrak (SPK) ada di modul Kontrak */
type PaketKwitansi = Paket & { tahap: TahapPaket };
const alurKwitansi = (p: Paket): p is PaketKwitansi => p.alur !== "Kontrak";

const TONE_TAHAP: Record<TahapPaket, Tone> = { 1: "w", 2: "i", 3: "p", 4: "g" };
const MENUNGGU: Record<TahapPaket, string> = {
  1: "Menunggu Surat Pesanan",
  2: "Menunggu Nota Pembelian",
  3: "Menunggu Kwitansi",
  4: "Menunggu validasi", // lalu Daftar Pencairan / Pengesahan (StatusValidasi & tujuanBelanja)
};

type FilterTahap = "Semua" | "1" | "2" | "3" | "4" | "Validasi";
type JenisForm = "nd" | "sp" | "nota" | "kw" | "batal" | "hapus";
type FormAktif = { jenis: JenisForm; id?: string };

/** Siapa boleh menjalankan tahap apa (database memeriksa ulang aturan yang sama) */
export function useHakPaket() {
  const { boleh, penggunaAktif } = useStore();
  const operator = adalahOperator(penggunaAktif.peran);
  /** Administrator & Operator Pengadaan mengerjakan paket siapa pun; PPK & Pejabat Pengadaan hanya paketnya sendiri */
  const semua = penggunaAktif.peran === "Administrator" || operator;
  const bisaPpk = boleh("pengadaan.ppk");
  const bisaPp = boleh("pengadaan.pp");
  /** PPK & Pejabat Pengadaan hanya menulis di tabel sumber dananya; tabel dana lain hanya dilihat */
  const danaSaya = danaPeran(penggunaAktif.peran);
  const danaCocok = (p: Paket) => danaSaya === null || p.dana === danaSaya;
  const ppkPaket = (p: Paket) => bisaPpk && danaCocok(p) && (semua || p.ppkId === penggunaAktif.id);
  const ppPaket = (p: Paket) => bisaPp && danaCocok(p) && (semua || p.ppId === penggunaAktif.id);
  /** tahap akhir masih bisa diubah / dibatalkan: belum dicairkan; Operator hanya selama belum divalidasi lengkap */
  const akhirTerbuka = (p: Paket, k?: Kegiatan) => !k?.pencairan && !(operator && p.pengajuanId);
  /** paket yang harus dibuka rinciannya: menunggu validasi pengguna ini, atau dikembalikan untuk diperbaiki */
  const periksa = (p: Paket): string | null =>
    boleh("pengadaan.validasi") && validasiSaya(p, penggunaAktif).length > 0 ? "Periksa & validasi" : dikembalikan(p) && ppkPaket(p) ? "Perbaiki" : null;
  /** Pejabat Pengadaan hanya menangani paket sumber dananya */
  const terbitSp = (p: Paket) => p.tahap === 1 && bisaPp && (semua || penggunaAktif.peran === peranPp(p.dana));
  /** tahap yang sudah terbit, sampai paketnya selesai divalidasi */
  const bisaDiubah = (p: Paket, t: TahapPaket) => p.tahap >= t && !p.pengajuanId;
  return {
    operator,
    periksa,
    bisaPpk,
    bisaPp,
    danaSaya,
    ubahNd: (p: Paket) => bisaDiubah(p, 1) && ppkPaket(p),
    hapus: (p: Paket) => p.tahap === 1 && ppkPaket(p),
    terbitSp,
    ubahSp: (p: Paket) => bisaDiubah(p, 2) && ppPaket(p),
    catatNota: (p: Paket) => p.tahap === 2 && ppPaket(p),
    ubahNota: (p: Paket) => bisaDiubah(p, 3) && ppPaket(p),
    terbitKw: (p: Paket) => p.tahap === 3 && ppkPaket(p),
    ubahKw: (p: Paket, k?: Kegiatan) => p.tahap === 4 && ppkPaket(p) && akhirTerbuka(p, k),
    batal: (p: Paket, k?: Kegiatan) => (p.tahap === 2 || p.tahap === 3 ? ppPaket(p) : p.tahap === 4 ? ppkPaket(p) && akhirTerbuka(p, k) : false),
    /** tindakan berikutnya yang menjadi tugas pengguna ini */
    berikut: (p: Paket): { label: string; jenis: JenisForm } | null =>
      terbitSp(p)
        ? { label: "Terbitkan Surat Pesanan", jenis: "sp" }
        : p.tahap === 2 && ppPaket(p)
          ? { label: "Catat Nota Pembelian", jenis: "nota" }
          : p.tahap === 3 && ppkPaket(p)
            ? { label: "Terbitkan Kwitansi", jenis: "kw" }
            : null,
  };
}

/** Hari ini bila sudah lewat `min` dan masih di tahun anggaran paket; selain itu `min` */
function tanggalBawaan(min: string, tahun: number) {
  const h = hariIni();
  return h >= min && h.startsWith(String(tahun)) ? h : min;
}

/**
 * Semua jendela alur Kwitansi: rincian paket, form tiap tahap, batal/hapus, dan pratinjau cetak.
 * Dipakai halaman Kwitansi dan menu Belanja, jadi form & aturannya selalu sama.
 */
export function useJendelaKwitansi(/** dipanggil setelah nota dinas baru terbit */ onBaru?: () => void) {
  const { paket, danaAktif: dana, pilihDana, tahunAktif: tahun, pilihTahun } = useStore();
  const [detail, setDetail] = useState<string | null>(null);
  const [form, setForm] = useState<FormAktif | null>(null);
  const [cetak, setCetak] = useState<{ id: string; dokumen: KodeDokumen[] } | null>(null);

  // Unduh modul cetak di latar belakang setelah halaman tampil, supaya pratinjau langsung terbuka saat dipakai
  useEffect(() => {
    const t = window.setTimeout(() => void muatCetak().catch(() => undefined), 1500);
    return () => window.clearTimeout(t);
  }, []);

  const cariPaket = (id?: string) => paket.filter(alurKwitansi).find((x) => x.id === id);
  const bukaForm = (jenis: JenisForm, id?: string) => setForm({ jenis, id });
  const p = cariPaket(form?.id);
  const pDetail = cariPaket(detail ?? undefined);
  const pCetak = cariPaket(cetak?.id);

  const jendela = (
    <>
      {pDetail && (
        <DetailPaket
          p={pDetail}
          onClose={() => setDetail(null)}
          onForm={(jenis) => bukaForm(jenis, pDetail.id)}
          onCetak={(dokumen) => setCetak({ id: pDetail.id, dokumen })}
        />
      )}
      {form?.jenis === "nd" && (
        <FormNotaDinas
          awal={p}
          danaAwal={dana}
          onClose={() => setForm(null)}
          onSaved={(baru) => {
            setForm(null);
            // paket tampil di tabel sumber dana & tahun anggarannya
            if (baru.tahun !== tahun) pilihTahun(baru.tahun);
            if (baru.dana !== dana && (baru.dana === "RM" || baru.dana === "BLU")) pilihDana(baru.dana);
            if (!p) {
              onBaru?.();
              setDetail(baru.id);
            }
          }}
        />
      )}
      {form?.jenis === "sp" && p && <FormPesanan p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "nota" && p && <FormPembelian p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "kw" && p && <FormKwitansi p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "batal" && p && <FormBatal p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "hapus" && p && (
        <FormHapus
          p={p}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            setDetail(null);
          }}
        />
      )}
      {cetak && pCetak && <CetakPengadaan p={pCetak} awal={cetak.dokumen} onClose={() => setCetak(null)} />}
    </>
  );
  return { rincian: setDetail, bukaForm, cetak: (id: string, dokumen: KodeDokumen[]) => setCetak({ id, dokumen }), jendela };
}

export default function Pengadaan() {
  const { paket: semuaPaket, kegiatan, pengguna, penggunaAktif, referensi, infoPengguna, namaUnit, namaAkun, danaAktif: dana, pilihDana, tahunAktif: tahun } = useStore();
  const paketAlur = useMemo(() => semuaPaket.filter(alurKwitansi), [semuaPaket]);
  // Hanya paket tahun anggaran terpilih (tahun nota dinasnya)
  const paket = useMemo(() => paketAlur.filter((p) => p.tahun === tahun), [paketAlur, tahun]);
  const hak = useHakPaket();
  const makBelumAda = useMakBelumAda(tahun);
  const [tab, setTab] = useState<FilterTahap>("Semua");
  const [saya, setSaya] = useState<"Semua" | "Saya">("Semua");
  const [cari, setCari] = useState("");
  const { rincian, bukaForm, cetak, jendela } = useJendelaKwitansi(() => setTab("Semua"));
  const [dataSaya, setDataSaya] = useState(false);

  const belanjaDari = (p: Paket) => (p.pengajuanId ? kegiatan.find((k) => k.id === p.pengajuanId) : undefined);
  const namaPenyedia = (p: Paket) => p.arsip?.penyedia?.nama ?? referensi.penyedia.find((x) => x.id === p.penyediaId)?.nama;

  // Tabel per sumber dana: kartu tahap, tab, dan tabel hanya berisi paket dana yang dipilih
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  /** tabel sumber dana yang bukan milik peran ini: hanya melihat & mencetak */
  const lihatSaja = hak.danaSaya !== null && hak.danaSaya !== dana;
  const paketDana = useMemo(() => paket.filter((p) => p.dana === dana), [paket, dana]);
  const cocok = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (p: Paket) =>
      (tab === "Semua" || (tab === "Validasi" ? belumTervalidasi(p) : String(p.tahap) === tab)) &&
      (saya === "Semua" || hak.berikut(p) !== null || hak.periksa(p) !== null) &&
      (!q ||
        [p.id, p.pekerjaan, p.mak, p.nd.nomor, p.sp?.nomor, p.kwitansi?.nomor, p.pengajuanId, namaPenyedia(p), namaUnit(p.unit), infoPengguna(p.ppkId).nama, p.ppId ? infoPengguna(p.ppId).nama : ""]
          .join(" ")
          .toLowerCase()
          .includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, saya, cari, referensi.penyedia, namaUnit, infoPengguna, hak]);
  // yang menunggu validasi atau perbaikan dari pengguna ini di urutan teratas
  const baris = useMemo(() => {
    const xs = paketDana.filter(cocok);
    return [...xs.filter((p) => hak.periksa(p)), ...xs.filter((p) => !hak.periksa(p))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paketDana, cocok]);
  // 25 baris per halaman; tabel, tahun, atau filter berganti → kembali ke halaman 1
  const hal = useHalaman(baris, [dana, tahun, tab, saya, cari].join("|"));
  // centang hanya untuk baris yang tampil di halaman ini, jadi tidak ada paket tersembunyi yang ikut divalidasi
  const centang = useCentangValidasi(hal.tampil);
  const pakaiCentang = centang.siap.length > 0;
  /** paket yang menunggu tindakan pengguna ini: tahap berikutnya, validasi, atau perbaikan */
  const tugas = (p: Paket) => hak.berikut(p) !== null || hak.periksa(p) !== null;
  const tungguValidasi = paketDana.filter(belumTervalidasi).length;

  const perTahap = (t: TahapPaket) => paketDana.filter((p) => p.tahap === t);
  const tugasSaya = paketDana.filter(tugas).length;
  const adaFilter = saya !== "Semua" || cari !== "";
  const cocokLain = adaFilter ? paket.filter((p) => p.dana === lain && cocok(p)).length : 0;
  // Tahun lain: hasil pencarian, paket yang menunggu tindakan saya, atau semua paket bila tahun ini masih kosong
  const paketLain = paketAlur.filter((p) => p.tahun !== tahun);
  const tugasLain = paketLain.filter(tugas);
  const tahunLain = adaFilter
    ? { xs: paketLain.filter(cocok), satuan: "paket yang cocok" }
    : tugasLain.length
      ? { xs: tugasLain, satuan: "paket yang perlu tindakan Anda" }
      : { xs: paket.length === 0 ? paketLain : [], satuan: "paket kwitansi" };
  const nilaiDana = (d: Dana) => paket.filter((p) => p.dana === d).reduce((s, p) => s + nilaiPaket(p), 0);
  const jumlahDana = (d: Dana) => paket.filter((p) => p.dana === d).length;

  // Data penanda tangan akun sendiri (PPK / Pejabat Pengadaan) yang belum diisi
  const profil = pengguna.find((u) => u.id === penggunaAktif.id) ?? penggunaAktif;
  const pejabatSaya = adalahPpk(penggunaAktif.peran) || adalahPp(penggunaAktif.peran);
  const kurangSaya = pejabatSaya ? kurangPejabat(dataPejabat(profil), adalahPpk(penggunaAktif.peran)) : [];

  const keterangan = hak.operator
    ? `Anda mengerjakan semua dokumen kwitansi. Paket baru mengikuti tabel yang dibuka (sekarang ${dana}). Setelah lengkap, Pejabat Pengadaan & PPK ${dana} memvalidasinya.`
    : hak.bisaPpk && hak.bisaPp
    ? "Anda dapat menjalankan semua tahap pengadaan dan memvalidasinya."
    : hak.bisaPpk
      ? `Sebagai ${penggunaAktif.peran} Anda menerbitkan Nota Dinas & HPS, lalu Kwitansi, BAP & BAST ${danaPpk(penggunaAktif.peran) ?? ""}, atau cukup memvalidasi yang dikerjakan Operator Pengadaan.`
      : hak.bisaPp
        ? `Sebagai ${penggunaAktif.peran} Anda menerbitkan Surat Pesanan dan mencatat Nota Pembelian ${penggunaAktif.peran.slice(-3).trim()}, atau cukup memvalidasi yang dikerjakan Operator Pengadaan.`
        : "Anda dapat memantau dan mencetak dokumen pengadaan.";

  return (
    <>
      <PageHead
        title="Kwitansi"
        subtitle="Pengadaan dengan kwitansi, nilai sampai Rp50 juta: Nota Dinas & HPS, Surat Pesanan, Nota Pembelian, lalu Kwitansi, BAP & BAST. Setelah divalidasi Pejabat Pengadaan dan PPK, kwitansi masuk pencairan."
        actions={
          <>
            <PilihTahun />
            {pejabatSaya && (
              <button type="button" className="btn soft" onClick={() => setDataSaya(true)}>
                <Icon name="edit" />
                Data penanda tangan
              </button>
            )}
            {hak.bisaPpk && !lihatSaja && (
              <button type="button" className="btn acc" onClick={() => bukaForm("nd")}>
                <Icon name="plus" />
                Buat Nota Dinas
              </button>
            )}
          </>
        }
      />

      {kurangSaya.length > 0 && (
        <p className="peringatan-data" role="status">
          <Icon name="info" />
          <span>
            Data penanda tangan Anda belum lengkap ({kurangSaya.join(", ")}). Isian ini dicetak di bawah nama Anda pada dokumen pengadaan.
          </span>
          <button type="button" className="btn soft sm" onClick={() => setDataSaya(true)}>
            Lengkapi
          </button>
        </p>
      )}

      <PilihDana
        value={dana}
        onChange={(d) => {
          pilihDana(d);
          rincian(null);
        }}
        info={{
          RM: `${jumlahDana("RM")} paket · ${rupiahSingkat(nilaiDana("RM"))}`,
          BLU: `${jumlahDana("BLU")} paket · ${rupiahSingkat(nilaiDana("BLU"))}`,
        }}
        tugas={
          hak.bisaPpk || hak.bisaPp
            ? {
                RM: paket.filter((p) => p.dana === "RM" && tugas(p)).length,
                BLU: paket.filter((p) => p.dana === "BLU" && tugas(p)).length,
              }
            : undefined
        }
        milik={hak.danaSaya}
      />
      {lihatSaja && hak.danaSaya && <TabelLihatSaja dana={dana} milik={hak.danaSaya} peran={penggunaAktif.peran} onBuka={pilihDana} />}

      <MenungguHps
        dana={dana}
        alur="Kwitansi"
        onTerbit={(p) => {
          setTab("Semua");
          rincian(p.id);
        }}
      />

      <ol className="alur-paket" aria-label={`Tahap kwitansi ${dana}`}>
        {TAHAP.map((t) => {
          const xs = perTahap(t.tahap);
          const nilai = xs.reduce((s, x) => s + nilaiPaket(x), 0);
          const cair = t.tahap === 4 ? xs.filter((x) => { const b = belanjaDari(x); return b ? sudahDicairkan(b) : false; }).length : 0;
          const aktif = tab === String(t.tahap);
          return (
            <li key={t.tahap}>
              <button
                type="button"
                className={`alur-kartu ${aktif ? "on" : ""}`}
                aria-pressed={aktif}
                onClick={() => setTab(aktif ? "Semua" : (String(t.tahap) as FilterTahap))}
              >
                <span className="alur-no">{t.tahap}</span>
                <span className="alur-isi">
                  <small>{t.pelaku}</small>
                  <b>{t.nama}</b>
                  <span className="alur-angka num">
                    {xs.length} paket · {rupiahSingkat(nilai)}
                  </span>
                  <span className="alur-catatan">{t.tahap === 4 ? `${tungguValidasi ? `${tungguValidasi} belum divalidasi · ` : ""}${cair} sudah dicairkan` : MENUNGGU[t.tahap]}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Tabel paket kwitansi ${dana}`}>
        <div className="ph">
          <Tabs<FilterTahap>
            label="Filter tahap"
            value={tab}
            onChange={setTab}
            items={[
              { value: "Semua", label: `Semua · ${paketDana.length}` },
              ...TAHAP.map((t) => ({ value: String(t.tahap) as FilterTahap, label: `${t.singkat} · ${perTahap(t.tahap).length}` })),
              { value: "Validasi", label: `Belum divalidasi · ${tungguValidasi}` },
            ]}
          />
          <div className="tbar filter-kegiatan">
            {(hak.bisaPpk || hak.bisaPp) && (
              <Saring<"Semua" | "Saya">
                label="Tugas"
                value={saya}
                onChange={setSaya}
                opsi={[
                  { value: "Semua", label: "Semua paket" },
                  { value: "Saya", label: `Perlu tindakan saya · ${tugasSaya}` },
                ]}
              />
            )}
            <SearchBox id="paket-cari" value={cari} onChange={setCari} placeholder="Cari pekerjaan, nomor, penyedia" />
            {adaFilter && (
              <button
                type="button"
                className="btn soft sm"
                onClick={() => {
                  setSaya("Semua");
                  setCari("");
                }}
              >
                <Icon name="close" />
                Reset
              </button>
            )}
          </div>
        </div>
        <p className="info-akses">
          <Icon name="shield" />
          <span>
            Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) · {keterangan}
          </span>
        </p>
        <DiTabelLain jumlah={cocokLain} dana={lain} satuan="paket" onBuka={() => pilihDana(lain)} />
        <DiTahunLain tahun={tahunLain.xs.map((p) => p.tahun)} satuan={tahunLain.satuan} />
        <div className="tw stack">
          <table className={`tabel-paket ${pakaiCentang ? "tabel-pilih" : ""}`}>
            <thead>
              <tr>
                {pakaiCentang && <KepalaCentang c={centang} />}
                <th>Paket Pekerjaan</th>
                <th>Akun</th>
                <th>Pejabat</th>
                <th>Penyedia</th>
                <th className="r">Nilai</th>
                <th>Tahap</th>
                <th className="th-aksi">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {baris.length === 0 ? (
                <EmptyRow cols={7 + (pakaiCentang ? 1 : 0)}>
                  {paketDana.length === 0
                    ? hak.bisaPpk && !lihatSaja
                      ? `Belum ada paket kwitansi ${dana}. Klik Buat Nota Dinas untuk memulai.`
                      : `Belum ada paket kwitansi ${dana}. Paket dimulai dari Nota Dinas yang dibuat Operator Pengadaan atau PPK.`
                    : `Tidak ada paket ${dana} yang cocok dengan filter.`}
                </EmptyRow>
              ) : (
                hal.tampil.map((x) => {
                  const k = belanjaDari(x);
                  const berikut = hak.berikut(x);
                  const periksa = hak.periksa(x);
                  const hps = totalHps(x).total;
                  return (
                    <tr key={x.id} className={centang.ada(x) ? "dipilih" : undefined}>
                      {pakaiCentang && <SelCentang c={centang} p={x} />}
                      <td className="main">
                        <div className="act">
                          <span className="ai">
                            <Icon name="box" />
                          </span>
                          <div>
                            <button type="button" className="tautan-paket" onClick={() => rincian(x.id)}>
                              {x.pekerjaan}
                            </button>
                            <span className="mak-keg" title={`Nota Dinas ${x.nd.nomor}`}>
                              {x.id}
                            </span>
                            <small>
                              {namaUnit(x.unit)} · ND {tanggal(x.nd.tanggal)}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td data-label="Akun" title={namaAkun(x.mak.split(".").pop() ?? "")}>
                        <span className="mono">{x.mak.split(".").pop()}</span>
                        <div className="note akun-ur">{namaAkun(x.mak.split(".").pop() ?? "")}</div>
                        {!k?.pengesahan && makBelumAda(x.mak) && <TandaMakBelumAda />}
                      </td>
                      <td data-label="Pejabat" className="sel-pejabat">
                        <span>
                          <small>PPK</small> {infoPengguna(x.ppkId).nama}
                        </span>
                        <span>
                          <small>PP</small> {x.ppId && x.tahap >= 2 ? infoPengguna(x.ppId).nama : "—"}
                        </span>
                      </td>
                      <td data-label="Penyedia">{x.tahap >= 2 ? namaPenyedia(x) ?? "—" : "—"}</td>
                      <td className="r num" data-label={x.tahap >= 3 ? "Nilai pembelian" : "Nilai HPS"}>
                        <b>{rupiah(nilaiPaket(x))}</b>
                        {x.tahap >= 3 && <span className="note">HPS {rupiah(hps)}</span>}
                      </td>
                      <td data-label="Tahap">
                        <Status tone={x.validasi?.kembali ? "b" : belumTervalidasi(x) ? "w" : TONE_TAHAP[x.tahap]}>
                          {x.tahap}. {TAHAP[x.tahap - 1].singkat}
                        </Status>
                        {x.tahap === 4 && k ? (
                          <span className="status-rekap">
                            <span className="mono">{k.id}</span> · {k.status}
                          </span>
                        ) : belumTervalidasi(x) || x.validasi?.kembali ? (
                          <StatusValidasi p={x} />
                        ) : (
                          <span className="status-rekap">{x.tahap === 4 ? `Masuk ${tujuanBelanja(x.dana)}` : MENUNGGU[x.tahap]}</span>
                        )}
                      </td>
                      <td className="full sel-aksi">
                        <div className="aksi-baris">
                          {periksa && (
                            <button type="button" className="btn acc sm" onClick={() => rincian(x.id)}>
                              {periksa}
                            </button>
                          )}
                          {berikut && (
                            <button type="button" className="btn acc sm" onClick={() => bukaForm(berikut.jenis, x.id)}>
                              {berikut.label}
                            </button>
                          )}
                          <div className="ikon-aksi">
                            <button type="button" className="ib-aksi" aria-label={`Rincian ${x.id}`} title={`Rincian ${x.id}`} onClick={() => rincian(x.id)}>
                              <Icon name="eye" />
                            </button>
                            <button
                              type="button"
                              className="ib-aksi"
                              aria-label={`Cetak dokumen ${x.id}`}
                              title={`Cetak dokumen ${x.id}`}
                              onClick={() => cetak(x.id, dokumenTahap(x.tahap))}
                            >
                              <Icon name="print" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="paket" onPindah={hal.pindah} />
        <BarValidasi c={centang} dana={dana} satuan="paket" />
      </section>

      {jendela}
      {dataSaya && <FormDataPejabat id={penggunaAktif.id} onClose={() => setDataSaya(false)} />}
    </>
  );
}

/* =====================================================================
   Rincian paket: tahap demi tahap + daftar barang
   ===================================================================== */
function DetailPaket({
  p,
  onClose,
  onForm,
  onCetak,
}: {
  p: Paket;
  onClose: () => void;
  onForm: (jenis: JenisForm) => void;
  onCetak: (dokumen: KodeDokumen[]) => void;
}) {
  const { kegiatan, referensi, infoPengguna, namaUnit } = useStore();
  const hak = useHakPaket();
  const makBelumAda = useMakBelumAda(p.tahun);
  const k = p.pengajuanId ? kegiatan.find((x) => x.id === p.pengajuanId) : undefined;
  const hps = totalHps(p);
  const nomor = nomorItem(p.item);
  const hal = useHalaman(p.item, p.id);
  /** urutan barang pertama di halaman ini */
  const mulai = (hal.halaman - 1) * hal.ukuran;
  const beli = p.tahap >= 3 ? totalBeli(p) : null;
  const penyedia = p.arsip?.penyedia ?? dataPenyedia(referensi.penyedia.find((x) => x.id === p.penyediaId));
  const semuaDokumen = TAHAP.filter((t) => t.tahap <= p.tahap).flatMap((t) => dokumenTahap(t.tahap));

  const tombol = (label: string, jenis: JenisForm, gaya = "soft") => (
    <button type="button" className={`btn ${gaya} sm`} onClick={() => onForm(jenis)}>
      {label}
    </button>
  );
  const tombolCetak = (t: TahapPaket) => (
    <button type="button" className="btn soft sm" onClick={() => onCetak(dokumenTahap(t))}>
      <Icon name="print" />
      Cetak
    </button>
  );

  return (
    <Dialog
      title={p.pekerjaan}
      subtitle={
        <>
          <span className="mono">{p.id}</span>
          <span>{namaUnit(p.unit)}</span>
          <BadgeDana dana={p.dana} />
          <span className="mono">{p.mak}</span>
        </>
      }
      onClose={onClose}
      aksi={
        <button type="button" className="btn soft sm" onClick={() => onCetak(semuaDokumen)} aria-label="Cetak semua dokumen">
          <Icon name="print" />
          <span className="teks-lebar">Cetak semua</span>
        </button>
      }
    >
      <CatatanKembali p={p} />
      {!k?.pengesahan && makBelumAda(p.mak) && <CatatanMakBelumAda />}
      <ol className="tahap-paket">
        <LangkahPaket no={1} p={p} pelaku={`PPK · ${infoPengguna(p.ppkId).nama}`}>
          <dl className="rinci">
            <div><dt>No. Nota Dinas</dt><dd className="mono">{p.nd.nomor}</dd></div>
            <div><dt>Tanggal</dt><dd>{tanggal(p.nd.tanggal)}</dd></div>
            <div><dt>Total HPS</dt><dd><b>{rupiah(hps.total)}</b> {p.ppn ? "termasuk PPN 11%" : "tanpa PPN"}</dd></div>
          </dl>
          <div className="tahap-aksi">
            {hak.ubahNd(p) && tombol("Ubah", "nd")}
            {hak.hapus(p) && tombol("Hapus paket", "hapus", "danger")}
            {tombolCetak(1)}
          </div>
        </LangkahPaket>

        <LangkahPaket no={2} p={p} pelaku={`Pejabat Pengadaan${p.tahap >= 2 && p.ppId ? ` · ${infoPengguna(p.ppId).nama}` : ""}`}>
          {p.tahap >= 2 && p.sp ? (
            <dl className="rinci">
              <div><dt>No. Surat Pesanan</dt><dd className="mono">{p.sp.nomor}</dd></div>
              <div><dt>Tanggal</dt><dd>{tanggal(p.sp.tanggal)} · paling lambat {p.sp.batasHari} hari</dd></div>
              <div><dt>Penyedia</dt><dd>{penyedia?.nama ?? "—"}{penyedia?.pimpinan ? ` · ${penyedia.pimpinan}` : ""}</dd></div>
            </dl>
          ) : (
            <p className="tahap-tunggu">Pejabat Pengadaan memilih penyedia lalu menerbitkan Surat Pesanan.</p>
          )}
          <div className="tahap-aksi">
            {hak.terbitSp(p) && tombol("Terbitkan Surat Pesanan", "sp", "acc")}
            {hak.ubahSp(p) && tombol("Ubah", "sp")}
            {p.tahap === 2 && hak.batal(p) && tombol("Batalkan", "batal", "danger")}
            {p.tahap >= 2 && tombolCetak(2)}
          </div>
        </LangkahPaket>

        <LangkahPaket no={3} p={p} pelaku="Pejabat Pengadaan">
          {p.tahap >= 3 && p.nota && beli ? (
            <dl className="rinci">
              {p.nota.nomor && <div><dt>Nomor nota</dt><dd className="mono">{p.nota.nomor}</dd></div>}
              <div><dt>Tanggal nota</dt><dd>{tanggal(p.nota.tanggal)}</dd></div>
              <div>
                <dt>Total pembelian</dt>
                <dd>
                  <b>{rupiah(beli.total)}</b> {p.nota.ppn ? "termasuk PPN 11%" : "tanpa PPN"}
                  {hps.total > beli.total && <span className="note"> · hemat {rupiah(hps.total - beli.total)} dari HPS</span>}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="tahap-tunggu">Setelah barang/jasa diterima, Pejabat Pengadaan mencatat Nota / Bukti Pembelian dari penyedia.</p>
          )}
          <div className="tahap-aksi">
            {hak.catatNota(p) && tombol("Catat Nota Pembelian", "nota", "acc")}
            {hak.ubahNota(p) && tombol("Ubah", "nota")}
            {p.tahap === 3 && hak.batal(p) && tombol("Batalkan", "batal", "danger")}
            {p.tahap >= 3 && tombolCetak(3)}
          </div>
        </LangkahPaket>

        <LangkahPaket no={4} p={p} pelaku={`PPK · ${infoPengguna(p.ppkId).nama}`}>
          {p.tahap === 4 && p.kwitansi && p.bap && p.bast ? (
            <dl className="rinci">
              <div><dt>No. Kwitansi</dt><dd className="mono">{p.kwitansi.nomor} · {tanggal(p.kwitansi.tanggal)}</dd></div>
              <div><dt>No. BAP</dt><dd className="mono">{p.bap.nomor} · {tanggal(p.bap.tanggal)}</dd></div>
              <div><dt>No. BAST</dt><dd className="mono">{p.bast.nomor} · {tanggal(p.bast.tanggal)}</dd></div>
              {p.pengajuanId && (
                <div>
                  <dt>Dokumen belanja</dt>
                  <dd>
                    {k ? (
                      <>
                        <span className="mono">{k.id}</span> <Status tone={TONE_BELANJA[k.status]}>{k.status}</Status>
                        {k.pencairan && <span className="note"> · {k.pencairan.nomor}</span>}
                      </>
                    ) : (
                      <span className="mono">{p.pengajuanId}</span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="tahap-tunggu">Kwitansi, BAP, dan BAST diterbitkan setelah nota pembelian dicatat.</p>
          )}
          <div className="tahap-aksi">
            {hak.terbitKw(p) && tombol("Terbitkan Kwitansi, BAP & BAST", "kw", "acc")}
            {hak.ubahKw(p, k) && tombol("Ubah", "kw")}
            {p.tahap === 4 && hak.batal(p, k) && tombol("Batalkan", "batal", "danger")}
            {p.tahap === 4 && tombolCetak(4)}
          </div>
          {p.tahap === 4 && k?.pencairan && <p className="tahap-tunggu">Kwitansi sudah dicairkan sehingga tidak bisa diubah atau dibatalkan.</p>}
          {!k?.pencairan && (hak.bisaPpk || hak.bisaPp) && <CatatanTerkunci p={p} bisaBatal={hak.batal(p, k)} />}
        </LangkahPaket>
        <LangkahValidasi no={5} p={p} />
      </ol>

      <h4 className="judul-item">Daftar barang/jasa</h4>
      <section ref={hal.ref} aria-label="Daftar barang/jasa">
      <div className="tw">
        <table className="tabel-item">
          <thead>
            <tr>
              <th>No.</th>
              <th>Uraian</th>
              <th className="r">Jumlah</th>
              <th className="r">Harga HPS</th>
              {beli && <th className="r">Harga beli</th>}
              <th className="r">Jumlah (Rp)</th>
            </tr>
          </thead>
          <tbody>
            {hal.tampil.map((x, i) => (
              <tr key={mulai + i} className={x.judul ? "baris-judul" : undefined}>
                <td>{nomor[mulai + i]}</td>
                <td>
                  <b>{x.judul ? pisahJudul(x.uraian).teks : x.uraian}</b>
                  {x.spesifikasi.map((s, j) => (
                    <small key={j} className="spek">
                      {s}
                    </small>
                  ))}
                  {x.ket && <small className="spek">Ket: {x.ket}</small>}
                </td>
                <td className="r num">
                  {!x.judul && `${angkaVolume(x.jumlah)} ${x.satuan}`}
                </td>
                <td className="r num">{!x.judul && rupiahHarga(x.hargaHps)}</td>
                {beli && <td className="r num">{!x.judul && rupiahHarga(x.harga ?? 0)}</td>}
                <td className="r num">{!x.judul && rupiah(nilaiBaris(x.jumlah, (beli ? x.harga : x.hargaHps) ?? 0))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={beli ? 5 : 4} className="r">Jumlah</td>
              <td className="r num">{rupiah((beli ?? hps).jumlah)}</td>
            </tr>
            {(beli ? p.nota?.ppn : p.ppn) && (
              <tr>
                <td colSpan={beli ? 5 : 4} className="r">PPN 11%</td>
                <td className="r num">{rupiah((beli ?? hps).ppn)}</td>
              </tr>
            )}
            <tr className="total">
              <td colSpan={beli ? 5 : 4} className="r">{beli ? "Total pembelian" : "Total HPS"}</td>
              <td className="r num">{rupiah((beli ?? hps).total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={p.item.length} ukuran={hal.ukuran} satuan="baris" onPindah={hal.pindah} />}
      </section>
    </Dialog>
  );
}

function LangkahPaket({ no, p, pelaku, children }: { no: TahapPaket; p: Paket; pelaku: string; children: ReactNode }) {
  const status = p.tahap >= no ? "selesai" : p.tahap + 1 === no ? "berjalan" : "belum";
  return (
    <li className={`langkah ${status}`}>
      <span className="langkah-no" aria-hidden="true">
        {status === "selesai" ? <Icon name="check" /> : no}
      </span>
      <div className="langkah-isi">
        <div className="langkah-kepala">
          <b>{TAHAP[no - 1].nama}</b>
          <small>{pelaku}</small>
          <span className="sr">{status === "selesai" ? "sudah terbit" : status === "berjalan" ? "tahap berikutnya" : "belum"}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

/* =====================================================================
   Tahap 1 — Nota Dinas & HPS (PPK)
   ===================================================================== */
function FormNotaDinas({
  awal,
  danaAwal,
  onClose,
  onSaved,
}: {
  awal?: Paket;
  /** paket baru: sumber dana tabel yang sedang dibuka */
  danaAwal?: Dana;
  onClose: () => void;
  onSaved: (p: Paket) => void;
}) {
  const { referensi, pengguna, penggunaAktif, simpanNotaDinas, tahunAktif, toast, nomorDipakai } = useStore();
  /** Administrator & Operator Pengadaan memilih PPK penanda tangan; PPK menandatangani sendiri */
  const pilihPpk = !adalahPpk(penggunaAktif.peran);
  const [pekerjaan, setPekerjaan] = useState(awal?.pekerjaan ?? "");
  const [unit, setUnit] = useState(awal?.unit ?? "");
  /** PPK hanya menangani sumber dananya sendiri; Operator Pengadaan: sumber dana tabel yang sedang dibuka */
  const danaSaya = danaPpk(penggunaAktif.peran) ?? (adalahOperator(penggunaAktif.peran) ? ((awal?.dana as Dana) ?? danaAwal ?? null) : null);
  const [dana, setDana] = useState<string>(awal?.dana ?? danaSaya ?? danaAwal ?? "");
  const [tgl, setTgl] = useState(awal?.nd.tanggal ?? tanggalBaru(tahunAktif));
  const [nomor, setNomor] = useState<NilaiNomor>(() => nomorAwal("nd", awal?.nd.nomor, awal ? nomorOtomatis(nomorDipakai, awal.dana, awal.nd.tanggal, awal.id) : ""));
  /** MAK dari FA Detail tahun nota dinas */
  const makTahun = useMakTahun(tgl);
  const isianMak = useIsianMak(awal?.mak, dana, makTahun);
  const { mak, diFa: infoMak } = isianMak;
  const [ppn, setPpn] = useState(awal?.ppn ?? true);
  /** PPK penanda tangan = PPK sumber dana paket (PPK RM untuk RM, PPK BLU untuk BLU) */
  const ppkUntuk = (d: string) =>
    d === "RM" || d === "BLU" ? pengguna.filter((u) => u.peran === PERAN_PPK[d] && u.aktif && !u.dihapus) : [];
  const daftarPpk = ppkUntuk(dana);
  const peranPpkDana = dana === "RM" || dana === "BLU" ? PERAN_PPK[dana] : "PPK";
  const [ppkId, setPpkId] = useState(awal?.ppkId ?? (daftarPpk.length === 1 ? daftarPpk[0].id : ""));
  // Tabel HPS bergaya Excel: paket baru dimulai dengan 3 baris kosong, ubah paket = barang yang ada + 1 baris kosong
  // (spesifikasi paket lama menjadi baris uraian tersendiri di bawah barangnya)
  const [barang, setBarang] = useState<BarisBarang[]>(() =>
    awal ? [...awal.item.flatMap(barisDariItem), barisKosong()] : [barisKosong(), barisKosong(), barisKosong()],
  );
  /** bertambah tiap kali simpan gagal karena isian tabel → sel yang salah ditandai merah */
  const [coba, setCoba] = useState(0);
  /** isian tabel sudah diubah → form tidak tertutup oleh Esc / klik di luar */
  const [diubah, setDiubah] = useState(false);

  const opsiUnit: OpsiCombo[] = referensi.unit.map((u) => ({ value: u.kode, label: u.nama }));
  const opsiDana: OpsiCombo[] = referensi.dana
    .filter((d) => (d.kode === "RM" || d.kode === "BLU") && (!danaSaya || d.kode === danaSaya))
    .map((d) => ({ value: d.kode, label: d.kode }));
  const gantiDana = (d: string) => {
    setDana(d);
    if (mak && !akunSesuaiDana(akunDariMak(mak), d)) isianMak.setMak("");
    // PPK terpilih harus PPK sumber dana yang baru
    const calon = ppkUntuk(d);
    if (!calon.some((u) => u.id === ppkId)) setPpkId(calon.length === 1 ? calon[0].id : "");
  };
  const gantiBarang = (xs: BarisBarang[]) => {
    setBarang(xs);
    setDiubah(true);
  };
  const gantiPpn = (v: boolean) => {
    setPpn(v);
    setDiubah(true);
  };
  // total HPS dari baris yang sudah lengkap — untuk batas kwitansi (ditolak, sama dengan database) & peringatan sisa anggaran
  const terisi = barang.filter(barisTerisi);
  const hpsIsian = terisi.some((b) => !b.judul) && terisi.every((b) => salahBarang(b).length === 0) ? hitungTotal(itemDariBaris(barang), "hargaHps", ppn).total : 0;

  const otomatis = dana ? nomorOtomatis(nomorDipakai, dana, tgl, awal?.id) : "";
  const ndNomor = nomorLengkap(nomor, "nd", dana, tgl, otomatis);
  const ganda = nomorGanda({ nd: ndNomor }, nomorDipakai, Number(tgl.slice(0, 4)), awal ?? undefined);

  const simpan = async () => {
    const kurang = [
      !pekerjaan.trim() && "nama pekerjaan",
      !unit && "unit kerja",
      !dana && "sumber dana",
      ...isianMak.kurang,
      dana && !ndNomor && "nomor nota dinas",
      !tgl && "tanggal",
      pilihPpk && !ppkId && `${peranPpkDana} penanda tangan`,
    ].filter(Boolean);
    if (kurang.length) return toast(`Lengkapi ${kurang.join(", ")}`);
    if (isianMak.salah) return toast(isianMak.salah);
    if (ganda.length) return toast(ganda[0].pesan);
    const salahTabel = pesanBarang(barang);
    if (salahTabel) {
      setCoba((c) => c + 1);
      return toast(salahTabel);
    }
    const lebih = lebihBatasKwitansi(hpsIsian);
    if (lebih) return toast(lebih);
    const r = await simpanNotaDinas(awal?.id ?? null, {
      pekerjaan: pekerjaan.trim(),
      unit,
      dana,
      ...isianMak.kirim,
      ndNomor,
      ndTanggal: tgl,
      ppn,
      item: itemDariBaris(barang),
      ppkId: pilihPpk ? ppkId : undefined,
    });
    if (!r) return;
    if (awal && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(awal ? pesanDiubah(awal, r, "nota dinas & HPS") : `${r.paket.id} terbit · berikutnya Surat Pesanan`);
    onSaved(r.paket);
  };

  return (
    <Modal
      lebar="tabel"
      jaga={diubah}
      title={awal ? `Ubah Nota Dinas ${awal.id}` : "Buat Nota Dinas & HPS"}
      description="Nota Dinas Perintah Pengadaan Barang/Jasa kepada Pejabat Pengadaan beserta HPS (daftar paket pekerjaan). Bisa diubah sampai paketnya selesai divalidasi."
      submitLabel={awal ? labelUbah(awal) : "Terbitkan Nota Dinas"}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Field label="Nama pekerjaan" full>
        <input value={pekerjaan} onChange={(e) => setPekerjaan(e.target.value)} placeholder="mis. Belanja Kebutuhan Sosialisasi Penawaran Kerjasama Yaitu Cinderamata" />
      </Field>
      <Field label="Unit kerja pengguna">
        <Combobox value={unit} onChange={setUnit} opsi={opsiUnit} placeholder="Pilih unit kerja" />
      </Field>
      <Field label="Sumber dana">
        <Combobox value={dana} onChange={gantiDana} opsi={opsiDana} placeholder="Pilih RM atau BLU" disabled={(awal?.tahap ?? 1) > 1} />
      </Field>
      <IsianMak isian={isianMak} dana={dana} info={makTahun} />
      {pilihPpk && (
        <Field label={`${peranPpkDana} penanda tangan`} full>
          <select value={ppkId} onChange={(e) => setPpkId(e.target.value)} disabled={!dana}>
            <option value="">{dana ? `Pilih ${peranPpkDana}` : "Pilih sumber dana terlebih dahulu"}</option>
            {daftarPpk.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nama}
              </option>
            ))}
          </select>
          {dana && daftarPpk.length === 0 && (
            <small className="isian-catatan">Belum ada akun {peranPpkDana} aktif. Tambahkan di modul Pengguna.</small>
          )}
        </Field>
      )}
      <IsianDokumen dok="Nota Dinas" jenis="nd" dana={dana} tanggal={tgl} onTanggal={setTgl} nilai={nomor} onChange={setNomor} otomatis={otomatis} kembar={ganda[0]?.pesan} />
      <TabelHps nilai={barang} onChange={gantiBarang} ppn={ppn} onPpn={gantiPpn} coba={coba} onInfo={toast} />
      {awal && <CatatanUbah p={awal} harga={awal.tahap >= 3 ? "Harga nota pembelian" : undefined} />}
      {hpsIsian > BATAS_KWITANSI && (
        <p className="full unggah-galat" role="status">
          <Icon name="info" />
          <span>
            Total HPS {rupiah(hpsIsian)} di atas Rp50 juta, jadi tidak bisa disimpan sebagai Kwitansi (Perpres 16/2018 jo. 12/2021 Pasal 28). Buat paket ini
            lewat <b>Buat SPK</b> di menu Belanja atau menu Kontrak.
          </span>
        </p>
      )}
      {infoMak && hpsIsian > infoMak.sisa && <p className="full peringatan-isian">Total HPS melebihi sisa anggaran MAK di FA Detail ({rupiah(infoMak.sisa)}).</p>}
    </Modal>
  );
}

/* =====================================================================
   Tahap 2 — Surat Pesanan (Pejabat Pengadaan)
   ===================================================================== */
function FormPesanan({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { pengguna, penggunaAktif, nomorDipakai, simpanPesanan, toast } = useStore();
  const pilihPp = !adalahPp(penggunaAktif.peran);
  const baru = p.tahap === 1;
  const penyedia = useIsianPenyedia(p.penyediaId);
  const [tgl, setTgl] = useState(p.sp?.tanggal ?? p.nd.tanggal);
  const otomatis = nomorOtomatis(nomorDipakai, p.dana, tgl, p.id);
  const [nomor, setNomor] = useState<NilaiNomor>(() => nomorAwal("sp", p.sp?.nomor, otomatis));
  const [batas, setBatas] = useState(String(p.sp?.batasHari ?? 7));
  const daftarPp = pengguna.filter((u) => u.peran === peranPp(p.dana) && u.aktif && !u.dihapus);
  const [ppId, setPpId] = useState(p.ppId ?? (daftarPp.length === 1 ? daftarPp[0].id : ""));

  const hps = totalHps(p);

  const spNomor = nomorLengkap(nomor, "sp", p.dana, tgl, otomatis);
  const ganda = nomorGanda({ sp: spNomor }, nomorDipakai, p.tahun, p);

  const simpan = async () => {
    const kurang = [
      ...penyedia.kurang,
      !spNomor && "nomor surat pesanan",
      !tgl && "tanggal",
      !(Number(batas) >= 1) && "batas waktu",
      pilihPp && !ppId && "Pejabat Pengadaan",
    ].filter(Boolean);
    if (kurang.length) return toast(`Lengkapi ${kurang.join(", ")}`);
    if (penyedia.salah) return toast(penyedia.salah);
    if (ganda.length) return toast(ganda[0].pesan);
    if (tgl < p.nd.tanggal) return toast(`Tanggal surat pesanan tidak boleh sebelum tanggal nota dinas (${tanggal(p.nd.tanggal)})`);
    const r = await simpanPesanan(p.id, {
      spNomor,
      spTanggal: tgl,
      batasHari: Number(batas),
      penyedia: penyedia.kirim,
      ppId: pilihPp ? ppId : undefined,
    });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: Surat Pesanan terbit · menunggu nota pembelian` : pesanDiubah(p, r, "surat pesanan"));
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      title={baru ? "Terbitkan Surat Pesanan" : `Ubah Surat Pesanan ${p.id}`}
      description="Surat Pesanan kepada penyedia/pihak ketiga. Data penyedia di bawah dicetak di Surat Pesanan hingga Kwitansi dan ikut tersimpan di Referensi."
      submitLabel={baru ? "Terbitkan Surat Pesanan" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
    >
      <div className="full ringkas">
        <div><span>Paket</span><b>{p.id}</b></div>
        <div><span>Pekerjaan</span><b>{p.pekerjaan}</b></div>
        <div><span>Nota Dinas</span><b className="mono">{p.nd.nomor}</b></div>
        <div className="total"><span>Total HPS</span><b>{rupiah(hps.total)}</b></div>
      </div>
      {pilihPp && (
        <Field label="Pejabat Pengadaan penanda tangan" full>
          <select value={ppId} onChange={(e) => setPpId(e.target.value)}>
            <option value="">Pilih Pejabat Pengadaan</option>
            {daftarPp.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nama}
              </option>
            ))}
          </select>
          {daftarPp.length === 0 && (
            <small className="isian-catatan">Belum ada akun {peranPp(p.dana)} aktif. Tambahkan di modul Pengguna.</small>
          )}
        </Field>
      )}
      <IsianPenyedia isian={penyedia} />
      <IsianDokumen
        dok="Surat Pesanan"
        jenis="sp"
        dana={p.dana}
        tanggal={tgl}
        onTanggal={setTgl}
        min={p.nd.tanggal}
        acuan={{ nama: "Nota Dinas", tanggal: p.nd.tanggal }}
        nilai={nomor}
        onChange={setNomor}
        otomatis={otomatis}
        kembar={ganda[0]?.pesan}
      />
      <Field label="Dilaksanakan paling lambat (hari)">
        <input inputMode="numeric" className="num" value={batas} onChange={(e) => setBatas(e.target.value.replace(/\D/g, "").slice(0, 3))} />
        <small className="isian-catatan">Dicetak: &ldquo;paling lambat {Number(batas) || "…"} Hari Setelah Menerima Surat Pesanan ini&rdquo;</small>
      </Field>
      {!baru && <CatatanUbah p={p} />}
      <TabelLampiran judul="Barang/jasa yang dipesan (dari HPS)" item={p.item} harga="hps" ppn={p.ppn} onInfo={toast} />
    </Modal>
  );
}

/* =====================================================================
   Tahap 3 — Nota / Bukti Pembelian (Pejabat Pengadaan)
   ===================================================================== */
function FormPembelian({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { nomorDipakai, simpanPembelian, toast } = useStore();
  const baru = p.tahap === 2;
  const minimal = p.sp?.tanggal ?? p.nd.tanggal;
  const [tgl, setTgl] = useState(p.nota?.tanggal ?? tanggalBawaan(minimal, p.tahun));
  const otomatis = nomorOtomatis(nomorDipakai, p.dana, tgl, p.id);
  const [nomor, setNomor] = useState<NilaiNomor>(() => nomorAwal("nota", p.nota?.nomor, otomatis));
  const [ppn, setPpn] = useState(p.nota?.ppn ?? p.ppn);
  const [harga, setHarga] = useState<string[]>(() => p.item.map((x) => String(x.harga ?? x.hargaHps)));
  /** harga sudah diubah → form tidak tertutup oleh Esc / klik di luar */
  const [diubah, setDiubah] = useState(false);
  const beli = hitungTotal(
    p.item.map((x, i) => ({ jumlah: x.jumlah, hargaHps: x.hargaHps, harga: Number(harga[i]) || 0 })),
    "harga",
    ppn,
  );
  const hps = totalHps(p);
  const lebih = beli.total > hps.total;
  // batas pengiriman: "paling lambat N hari setelah menerima Surat Pesanan"
  const batasSp = p.sp ? tambahHari(p.sp.tanggal, p.sp.batasHari) : "";
  const telat = batasSp && tgl > batasSp ? selisihHari(batasSp, tgl) : 0;

  const notaNomor = nomorLengkap(nomor, "nota", p.dana, tgl, otomatis);
  const ganda = nomorGanda({ nota: notaNomor }, nomorDipakai, p.tahun, p);

  const simpan = async () => {
    if (!tgl) return toast("Isi tanggal nota pembelian");
    if (!notaNomor) return toast("Isi nomor nota pembelian");
    if (ganda.length) return toast(ganda[0].pesan);
    if (tgl < minimal) return toast(`Tanggal nota tidak boleh sebelum tanggal surat pesanan (${tanggal(minimal)})`);
    const i = p.item.findIndex((x, k) => !x.judul && !(Number(harga[k]) > 0));
    if (i >= 0) return toast(`Isi harga satuan barang/jasa ${p.item[i].uraian} (sel bertanda merah)`);
    if (lebih) return toast("Total pembelian melebihi HPS");
    const r = await simpanPembelian(p.id, { notaNomor, notaTanggal: tgl, ppn, harga: harga.map(Number) });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: nota pembelian dicatat · berikutnya Kwitansi, BAP & BAST` : pesanDiubah(p, r, "nota pembelian"));
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      jaga={diubah}
      title={baru ? "Catat Nota Pembelian" : `Ubah Nota Pembelian ${p.id}`}
      description="Harga sesuai Nota / Bukti Pembelian dari penyedia (bawaan: harga HPS). Total pembelian tidak boleh melebihi HPS."
      submitLabel={baru ? "Simpan Nota Pembelian" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={lebih}
    >
      <IsianDokumen dok="Nota Pembelian" jenis="nota" dana={p.dana} tanggal={tgl} onTanggal={setTgl} min={minimal} nilai={nomor} onChange={setNomor} otomatis={otomatis} kembar={ganda[0]?.pesan} />
      <TabelBeli
        item={p.item}
        harga={harga}
        onHarga={(h) => {
          setHarga(h);
          setDiubah(true);
        }}
        ppn={ppn}
        onPpn={(v) => {
          setPpn(v);
          setDiubah(true);
        }}
        totalHps={hps.total}
        onInfo={toast}
      />
      {!baru && <CatatanUbah p={p} />}
      {lebih && <p className="full unggah-galat">Total pembelian {rupiah(beli.total)} melebihi HPS {rupiah(hps.total)}.</p>}
      {telat > 0 && (
        <p className="full peringatan-isian">
          Tanggal nota {telat} hari melewati batas Surat Pesanan ({tanggal(batasSp)}, paling lambat {p.sp?.batasHari} hari). Pastikan keterlambatan penyedia sudah
          ditindaklanjuti.
        </p>
      )}
    </Modal>
  );
}

/* =====================================================================
   Tahap 4 — Kwitansi, BAP & BAST (PPK) → Daftar Pencairan
   ===================================================================== */
function FormKwitansi({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { referensi, pengguna, nomorDipakai, simpanKwitansi, toast } = useStore();
  const baru = p.tahap === 3;
  const minimal = p.nota?.tanggal ?? p.nd.tanggal;
  // BA Pemeriksaan & BAST mengikuti tanggal nota, Kwitansi mengikuti BAST; semuanya bisa diubah sendiri
  const [bapTgl, setBapTgl] = useState(p.bap?.tanggal ?? minimal);
  const [bastTgl, setBastTgl] = useState(p.bast?.tanggal ?? minimal);
  const [kwTglSendiri, setKwTgl] = useState<string | null>(p.kwitansi?.tanggal ?? null);
  const kwTgl = kwTglSendiri ?? bastTgl;
  const otomatis = (t: string) => nomorOtomatis(nomorDipakai, p.dana, t, p.id);
  const [kw, setKw] = useState<NilaiNomor>(() => nomorAwal("kw", p.kwitansi?.nomor, otomatis(kwTgl)));
  const [bap, setBap] = useState<NilaiNomor>(() => nomorAwal("bap", p.bap?.nomor, otomatis(bapTgl)));
  const [bast, setBast] = useState<NilaiNomor>(() => nomorAwal("bast", p.bast?.nomor, otomatis(bastTgl)));
  const nomor = {
    kw: nomorLengkap(kw, "kw", p.dana, kwTgl, otomatis(kwTgl)),
    bap: nomorLengkap(bap, "bap", p.dana, bapTgl, otomatis(bapTgl)),
    bast: nomorLengkap(bast, "bast", p.dana, bastTgl, otomatis(bastTgl)),
  };
  const [centang, setCentang] = useState(p.bap?.centang ?? true);
  const beli = totalBeli(p);
  const penyedia = dataPenyedia(referensi.penyedia.find((x) => x.id === p.penyediaId));
  const kurangPeny = kurangPenyedia(penyedia);
  const ppk = dataPejabat(pengguna.find((u) => u.id === p.ppkId));
  const kurangPpk = kurangPejabat(ppk, true);

  const ganda = nomorGanda(nomor, nomorDipakai, p.tahun, p);

  const simpan = async () => {
    const kurang = [!nomor.kw && "nomor kwitansi", !nomor.bap && "nomor BAP", !nomor.bast && "nomor BAST", !kwTgl && "tanggal kwitansi", !bapTgl && "tanggal BAP", !bastTgl && "tanggal BAST"].filter(Boolean);
    if (kurang.length) return toast(`Lengkapi ${kurang.join(", ")}`);
    if (ganda.length) return toast(ganda[0].pesan);
    if ([kwTgl, bapTgl, bastTgl].some((t) => t < minimal)) return toast(`Tanggal kwitansi, BAP, dan BAST tidak boleh sebelum tanggal nota (${tanggal(minimal)})`);
    const r = await simpanKwitansi(p.id, {
      kwNomor: nomor.kw,
      kwTanggal: kwTgl,
      bapNomor: nomor.bap,
      bapTanggal: bapTgl,
      bastNomor: nomor.bast,
      bastTanggal: bastTgl,
      centang,
    });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru || p.validasi?.kembali ? `${p.id}: ${baru ? "Kwitansi terbit" : "diajukan ulang"} · menunggu validasi ${sebutBagian(sisaValidasi(r.paket))}` : `${p.id}: kwitansi, BAP & BAST diperbarui`);
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      title={baru ? "Terbitkan Kwitansi, BAP & BAST" : `Ubah Kwitansi ${p.id}`}
      description={
        baru
          ? `Setelah disimpan, dokumennya menunggu validasi Pejabat Pengadaan dan PPK, lalu masuk ${tujuanBelanja(p.dana)}.`
          : p.pengajuanId
            ? "Perubahan nomor dan tanggal kwitansi ikut diperbarui pada dokumen belanjanya. Data penyedia dan pejabat ikut diperbarui dari data terbaru."
            : "Data penyedia dan pejabat ikut diperbarui dari data terbaru. Dokumen yang diubah Operator Pengadaan harus divalidasi ulang."
      }
      submitLabel={baru ? "Terbitkan & Ajukan Validasi" : p.validasi?.kembali ? "Simpan & Ajukan Ulang" : "Simpan Perubahan"}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={kurangPeny.length > 0}
    >
      <div className="full ringkas">
        <div><span>Pekerjaan</span><b>{p.pekerjaan}</b></div>
        <div><span>Penyedia</span><b>{penyedia?.nama ?? "—"}</b></div>
        <div><span>MAK</span><b className="mono">{p.mak}</b></div>
        <div className="total"><span>Jumlah uang</span><b>{rupiah(beli.total)}</b></div>
        <small className="terbilang-ringkas">{terbilangRupiah(beli.total)}</small>
      </div>
      {kurangPeny.length > 0 && (
        <p className="full unggah-galat">
          Data penyedia belum lengkap ({kurangPeny.join(", ")}). Minta Pejabat Pengadaan melengkapinya lewat Ubah Surat Pesanan, atau Administrator di Referensi.
        </p>
      )}
      {kurangPpk.length > 0 && (
        <p className="full peringatan-isian">
          Data penanda tangan PPK belum lengkap ({kurangPpk.join(", ")}); bagian itu tercetak titik-titik. PPK melengkapinya lewat tombol Data penanda tangan di akunnya.
        </p>
      )}
      {kwTgl && (kwTgl < bapTgl || kwTgl < bastTgl) && (
        <p className="full peringatan-isian">
          Tanggal kwitansi lebih awal dari BAP/BAST: pembayaran tercatat sebelum barang diperiksa dan diserahterimakan. Biasanya kwitansi bertanggal sama atau
          setelah BAST.
        </p>
      )}
      {bastTgl && bapTgl && bastTgl < bapTgl && <p className="full peringatan-isian">Tanggal BAST lebih awal dari BAP (pemeriksaan barang).</p>}
      {beli.total > BATAS_KWITANSI && (
        <p className="full peringatan-isian">Nilai kwitansi {rupiah(beli.total)} di atas Rp50 juta — bentuk kuitansi paling banyak Rp50 juta; di atasnya memakai SPK.</p>
      )}
      {(
        [
          ["BA Pemeriksaan", "bap", bapTgl, setBapTgl, bap, setBap, { nama: "Nota Pembelian", tanggal: minimal }],
          ["BAST", "bast", bastTgl, setBastTgl, bast, setBast, { nama: "Nota Pembelian", tanggal: minimal }],
          ["Kwitansi", "kw", kwTgl, setKwTgl, kw, setKw, { nama: "BAST", tanggal: bastTgl }],
        ] as const
      ).map(([dok, jenis, tgl, setTgl, nilai, setNilai, acuan]) => (
        <IsianDokumen key={jenis} dok={dok} jenis={jenis} dana={p.dana} tanggal={tgl} onTanggal={setTgl} min={minimal} acuan={acuan} nilai={nilai} onChange={setNilai} otomatis={otomatis(tgl)} kembar={ganda.find((g) => g.jenis === jenis)?.pesan} />
      ))}
      <TabelLampiran judul="Lampiran Kwitansi, BAP & BAST" item={p.item} harga="beli" ppn={p.nota?.ppn ?? p.ppn} centang={centang} onInfo={toast} />
      <label className="full cek-baris">
        <input type="checkbox" checked={centang} onChange={(e) => setCentang(e.target.checked)} />
        Beri tanda √ pada kolom MEMENUHI di Lampiran BAP (kosongkan bila diisi tangan)
      </label>
    </Modal>
  );
}

/* =====================================================================
   Batalkan tahap terakhir & hapus paket
   ===================================================================== */
function FormBatal({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { batalTahapPaket, toast } = useStore();
  const [alasan, setAlasan] = useState("");
  const nama = TAHAP[p.tahap - 1].nama;
  const kembali = TAHAP[p.tahap - 2]?.nama;
  return (
    <Modal
      title={`Batalkan ${nama}?`}
      description={
        p.pengajuanId
          ? `Dokumen belanja ${p.pengajuanId} dikeluarkan dari ${tujuanBelanja(p.dana)}. Isian kwitansi tetap tersimpan sehingga bisa diperbaiki lalu diterbitkan ulang.`
          : `Paket kembali ke tahap ${kembali} sehingga tahap itu bisa diperbaiki. Isian ${nama.toLowerCase()} tetap tersimpan untuk diterbitkan ulang.`
      }
      submitLabel={`Batalkan ${nama}`}
      bahaya
      onSubmit={async () => {
        if (alasan.trim().length < 5) return toast("Tuliskan alasan pembatalan (minimal 5 karakter)");
        if (!(await batalTahapPaket(p.id, alasan))) return;
        toast(`${p.id}: ${nama} dibatalkan`);
        onClose();
      }}
      onClose={onClose}
    >
      <div className="full ringkas">
        <div><span>Paket</span><b>{p.id}</b></div>
        <div><span>Pekerjaan</span><b>{p.pekerjaan}</b></div>
      </div>
      <Field label="Alasan pembatalan" full>
        <textarea rows={2} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Nomor kwitansi salah ketik" />
      </Field>
    </Modal>
  );
}

function FormHapus({ p, onClose, onDone }: { p: Paket; onClose: () => void; onDone: () => void }) {
  const { hapusPaket, toast } = useStore();
  const [alasan, setAlasan] = useState("");
  return (
    <Modal
      title={`Hapus paket ${p.id}?`}
      description="Nota Dinas & HPS paket ini dihapus dari daftar. Isi dan alasan penghapusan tetap tersimpan di Riwayat Aktivitas."
      submitLabel="Hapus paket"
      bahaya
      onSubmit={async () => {
        if (alasan.trim().length < 5) return toast("Tuliskan alasan penghapusan (minimal 5 karakter)");
        if (!(await hapusPaket(p.id, alasan))) return;
        toast(`${p.id} dihapus`);
        onDone();
      }}
      onClose={onClose}
    >
      <div className="full ringkas">
        <div><span>Pekerjaan</span><b>{p.pekerjaan}</b></div>
        <div><span>Nota Dinas</span><b className="mono">{p.nd.nomor}</b></div>
        <div className="total"><span>Total HPS</span><b>{rupiah(totalHps(p).total)}</b></div>
      </div>
      <Field label="Alasan penghapusan" full>
        <textarea rows={2} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Kegiatan dibatalkan" />
      </Field>
    </Modal>
  );
}

/* =====================================================================
   Data penanda tangan (NIP, pangkat, SK) — akun sendiri atau oleh Administrator
   ===================================================================== */
export function FormDataPejabat({ id, onClose }: { id: string; onClose: () => void }) {
  const { pengguna, simpanDataPejabat, toast } = useStore();
  const u = pengguna.find((x) => x.id === id);
  const [nip, setNip] = useState(u?.nip ?? "");
  const [pangkat, setPangkat] = useState(u?.pangkat ?? "");
  const [sk, setSk] = useState(u?.skNomor ?? "");
  const [skTgl, setSkTgl] = useState(u?.skTanggal ?? "");
  const ppk = adalahPpk(u?.peran);
  /** SK penunjukan: PPK (dicetak di BAP) dan Pejabat Pengadaan (dicetak di BAHPL & berita acara Kontrak) */
  const pakaiSk = ppk || adalahPp(u?.peran);
  if (!u) return null;
  return (
    <Modal
      title="Data penanda tangan"
      description={`Dicetak di bawah nama ${u.nama} pada dokumen pengadaan.${ppk ? " Nomor & tanggal SK penunjukan PPK dicetak di BAP." : pakaiSk ? " Nomor & tanggal SK penunjukan Pejabat Pengadaan dicetak di BAHPL dan berita acara Kontrak." : ""}`}
      submitLabel="Simpan"
      onSubmit={async () => {
        const digit = nip.replace(/\s/g, "");
        if (nip.trim() && (!/^[\d ]+$/.test(nip) || digit.length !== 18)) return toast("NIP harus 18 digit angka (boleh berspasi)");
        const r = await simpanDataPejabat(u.id, { nip, pangkat, skNomor: pakaiSk ? sk : u.skNomor ?? "", skTanggal: pakaiSk ? skTgl : u.skTanggal ?? "" });
        if (!r) return;
        toast(r.berubah ? "Data penanda tangan tersimpan" : "Belum ada perubahan untuk disimpan");
        if (r.berubah) onClose();
      }}
      onClose={onClose}
    >
      <Field label="NIP">
        <input value={nip} onChange={(e) => setNip(e.target.value)} className="mono" inputMode="numeric" placeholder="18 digit, boleh berspasi" />
      </Field>
      <Field label="Pangkat/golongan">
        <input value={pangkat} onChange={(e) => setPangkat(e.target.value)} placeholder="mis. Penata (III/c)" />
      </Field>
      {pakaiSk && (
        <>
          <Field label={`Nomor SK penunjukan ${ppk ? "PPK" : "Pejabat Pengadaan"}`} full>
            <input value={sk} onChange={(e) => setSk(e.target.value)} placeholder={ppk ? "mis. SK-PIP.Mks 258 Tahun 2025" : "Nomor SK penunjukan Pejabat Pengadaan"} />
          </Field>
          <Field label="Tanggal SK">
            <input type="date" value={skTgl} onChange={(e) => setSkTgl(e.target.value)} />
          </Field>
        </>
      )}
    </Modal>
  );
}
