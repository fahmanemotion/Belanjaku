"use client";

/**
 * Modul Kontrak — pengadaan langsung dengan Surat Perintah Kerja (SPK), contoh berkas
 * pengadaan langsung dengan SPK (Nota Dinas HPS s.d. Kwitansi & BA Pembayaran):
 *   1. PPK               : Nota Dinas & HPS (+ nama kegiatan, jenis pengadaan, pagu, jangka waktu, bidang penyedia)
 *   2. Pejabat Pengadaan : Dokumen Pengadaan, Lembar Data, Jadwal, Undangan kepada penyedia
 *   3. Pejabat Pengadaan : Penawaran penyedia (harga satuan penawaran ≤ HPS)
 *   4. Pejabat Pengadaan : BA Pembukaan, BA Evaluasi, BA Klarifikasi & Negosiasi (harga ≤ penawaran), BAHPL
 *   5. PPK               : SPK & Surat Pesanan (batas selesai = tanggal SP + jangka waktu − 1)
 *   6. PPK               : BA Pemeriksaan, BAST, BA Serah Terima Hasil Pekerjaan ke KPA
 *   7. PPK               : Resume Kontrak, BA Pembayaran, Kwitansi
 *   8. Validasi          : Pejabat Pengadaan & PPK paket itu → dokumen belanja jenis Kontrak (nomor SPK) di Daftar Pencairan
 *                          (components/ValidasiPaket.tsx)
 * Tiap dokumen punya kolom Tanggal & No. sendiri (useDokumen): tanggalnya terisi menurut pola SPK sampai diubah, nomornya otomatis atau manual.
 * Pelaku di atas adalah penanda tangannya; Operator Pengadaan boleh mengerjakan tahap 1–7 paket mana pun, RM maupun BLU.
 * Aturan tahap diperiksa ulang di database: public.simpan_nota_dinas_kontrak & public.simpan_tahap_kontrak
 * (supabase/migrations/20261222150000_alur_kontrak_spk.sql).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { MenungguHps } from "@/components/BarisBelanja";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import FormPengaturanDokumen from "@/components/FormPengaturanDokumen";
import Icon from "@/components/Icon";
import IsianDokumen, { IsianSurat, nomorAwal, nomorLengkap, type NilaiNomor } from "@/components/IsianDokumen";
import IsianMak, { useIsianMak } from "@/components/IsianMak";
import IsianPenyedia, { useIsianPenyedia } from "@/components/IsianPenyedia";
import { FormDataPejabat } from "@/components/modules/Pengadaan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { useMakBelumAda, useMakTahun } from "@/components/usePokTahun";
import { TabelBeli, TabelHps, TabelLampiran, barisDariItem, barisKosong, barisTerisi, itemDariBaris, pesanBarang, salahBarang, type BarisBarang } from "@/components/TabelBarang";
import { CatatanMakBelumAda, TandaMakBelumAda } from "@/components/TandaMak";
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
import { BadgeDana, Dialog, DiTabelLain, EmptyRow, Field, InputRupiah, InputTanggal, Modal, PageHead, Paginasi, PilihDana, Saring, SearchBox, Status, TONE_BELANJA, TabelLihatSaja, Tabs, useHalaman, type Tone } from "@/components/ui";
import { PERAN_PPK, adalahOperator, adalahPp, adalahPpk, akunSesuaiDana, danaPeran, danaPpk, peranPp, sudahDicairkan, tujuanBelanja, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat, tanggal, tanggalBaru } from "@/lib/format";
import { ketikTanggal, ketikanTanggal, paketTerlambat, tanggalBawaan, tanggalPaket, tanggalSemua, tanpaTerlambat, type SumberTanggal } from "@/lib/satuBaris";
import { akunDariMak } from "@/lib/mak";
import {
  ADA_BAWAAN,
  BATAS_KWITANSI,
  BATAS_SPK,
  JNS_PKR,
  KELENGKAPAN_PENAWARAN,
  OPSI_JNS_PKR,
  TAHAP_KONTRAK,
  angkaVolume,
  belumTervalidasi,
  dataPejabat,
  dataPenyedia,
  dendaTerlambat,
  dikembalikan,
  hitungTotal,
  jnsPkrPaket,
  kurangPejabat,
  kurangPenyedia,
  nilaiKontrak,
  nomorGanda,
  nomorItem,
  nomorOtomatis,
  pisahJudul,
  rupiahHarga,
  sebutBagian,
  sisaValidasi,
  tanggalEvaluasi,
  tanggalSelesai,
  terbilangRupiah,
  totalHps,
  totalNego,
  totalTawar,
  validasiSaya,
  type JenisNomor,
  type NomorDokumen,
} from "@/lib/pengadaan";
import type { JnsPkr, Kegiatan, Paket, TahapKontrak } from "@/lib/types";

/** Pratinjau cetak 28 templat dokumen Kontrak dimuat terpisah agar halaman tetap ringan */
const muatCetak = () => import("@/components/CetakKontrak");
const CetakKontrak = dynamic(muatCetak, {
  ssr: false,
  loading: () => (
    <div className="pratinjau pratinjau-dok" role="status" aria-live="polite">
      <p className="pratinjau-kosong">Menyiapkan dokumen…</p>
    </div>
  ),
});

const TONE_TAHAP: Record<TahapKontrak, Tone> = { 1: "w", 2: "i", 3: "i", 4: "p", 5: "p", 6: "p", 7: "g" };
/** Label tombol tindakan berikutnya per tahap */
export const AKSI_TAHAP: Record<TahapKontrak, string> = {
  1: "Buat Nota Dinas",
  2: "Buat Undangan",
  3: "Catat Penawaran",
  4: "Evaluasi & Negosiasi",
  5: "Terbitkan SPK",
  6: "Catat Serah Terima",
  7: "Dokumen Pembayaran",
};

type FilterTahap = "Semua" | `${TahapKontrak}` | "Validasi";
type FormAktif = { jenis: "nd" | "batal" | "hapus"; id?: string } | { jenis: "tahap"; id: string; tahap: TahapKontrak };

const alurKontrak = (p: Paket) => p.alur === "Kontrak";

/** Siapa boleh menjalankan tahap apa (database memeriksa ulang aturan yang sama) */
export function useHakKontrak() {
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
  /** terbitkan (tahap berikutnya) atau ubah (tahap mana pun yang sudah terbit, sampai paketnya selesai divalidasi) */
  const bisaIsi = (p: Paket, t: TahapKontrak, k?: Kegiatan) => {
    if (t > p.tahap + 1 || (p.pengajuanId && t < 7)) return false;
    if (t === 1) return ppkPaket(p);
    // Pejabat Pengadaan hanya menangani paket sumber dananya
    if (t === 2) return p.tahap === 1 ? bisaPp && (semua || penggunaAktif.peran === peranPp(p.dana)) : ppPaket(p);
    if (t <= 4) return ppPaket(p);
    return ppkPaket(p) && (p.tahap < 7 || akhirTerbuka(p, k));
  };
  return {
    operator,
    periksa,
    bisaPpk,
    bisaPp,
    danaSaya,
    bisaIsi,
    hapus: (p: Paket) => p.tahap === 1 && ppkPaket(p),
    batal: (p: Paket, k?: Kegiatan) => (p.tahap >= 2 && p.tahap <= 4 ? ppPaket(p) : p.tahap >= 5 ? ppkPaket(p) && (p.tahap < 7 || akhirTerbuka(p, k)) : false),
    /** tindakan berikutnya yang menjadi tugas pengguna ini */
    berikut: (p: Paket): TahapKontrak | null => {
      const t = (p.tahap + 1) as TahapKontrak;
      return p.tahap < 7 && bisaIsi(p, t) ? t : null;
    },
  };
}

/**
 * Semua jendela alur Kontrak: rincian, form tiap tahap, batal/hapus, KPA & DIPA, dan pratinjau cetak.
 * Dipakai halaman Kontrak dan menu Belanja, jadi form & aturannya selalu sama.
 */
export function useJendelaKontrak(/** dipanggil setelah nota dinas baru terbit */ onBaru?: () => void) {
  const { paket, danaAktif: dana, pilihDana, tahunAktif: tahun, pilihTahun } = useStore();
  const [detail, setDetail] = useState<string | null>(null);
  const [form, setForm] = useState<FormAktif | null>(null);
  const [cetak, setCetak] = useState<{ id: string; tahap?: TahapKontrak } | null>(null);
  const [aturDipa, setAturDipa] = useState(false);

  // Unduh modul cetak di latar belakang setelah halaman tampil
  useEffect(() => {
    const t = window.setTimeout(() => void muatCetak().catch(() => undefined), 1500);
    return () => window.clearTimeout(t);
  }, []);

  const cariPaket = (id?: string) => paket.find((x) => x.id === id && alurKontrak(x));
  const p = cariPaket(form?.id);
  const pDetail = cariPaket(detail ?? undefined);
  const pCetak = cariPaket(cetak?.id);

  const jendela = (
    <>
      {pDetail && (
        <DetailKontrak
          p={pDetail}
          onClose={() => setDetail(null)}
          onForm={(f) => setForm({ ...f, id: pDetail.id } as FormAktif)}
          onCetak={(t) => setCetak({ id: pDetail.id, tahap: t })}
        />
      )}
      {form?.jenis === "nd" && (
        <FormNdKontrak
          awal={p}
          danaAwal={dana}
          onClose={() => setForm(null)}
          onSaved={(baru) => {
            setForm(null);
            // kontrak tampil di tabel sumber dana & tahun anggarannya
            if (baru.tahun !== tahun) pilihTahun(baru.tahun);
            if (baru.dana !== dana && (baru.dana === "RM" || baru.dana === "BLU")) pilihDana(baru.dana);
            if (!p) {
              onBaru?.();
              setDetail(baru.id);
            }
          }}
        />
      )}
      {form?.jenis === "tahap" && p && form.tahap === 1 && (
        <FormNdKontrak
          awal={p}
          danaAwal={dana}
          onClose={() => setForm(null)}
          onSaved={(baru) => {
            setForm(null);
            if (baru.tahun !== tahun) pilihTahun(baru.tahun);
          }}
        />
      )}
      {form?.jenis === "tahap" && p && form.tahap === 2 && <FormUndangan p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "tahap" && p && form.tahap === 3 && <FormPenawaran p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "tahap" && p && form.tahap === 4 && <FormEvaluasi p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "tahap" && p && form.tahap === 5 && <FormSpk p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "tahap" && p && form.tahap === 6 && <FormSerahTerima p={p} onClose={() => setForm(null)} />}
      {form?.jenis === "tahap" && p && form.tahap === 7 && <FormPembayaran p={p} onClose={() => setForm(null)} onAturDipa={() => setAturDipa(true)} />}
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
      {aturDipa && <FormPengaturanDokumen tahun={pCetak?.tahun ?? p?.tahun ?? tahun} onClose={() => setAturDipa(false)} />}
      {cetak && pCetak && <CetakKontrak p={pCetak} tahap={cetak.tahap} onClose={() => setCetak(null)} />}
    </>
  );
  return { rincian: setDetail, bukaForm: setForm, cetak: (id: string, tahap?: TahapKontrak) => setCetak({ id, tahap }), aturDipa: () => setAturDipa(true), jendela };
}

export default function Kontrak() {
  const { paket: semuaPaket, kegiatan, pengguna, penggunaAktif, referensi, pengaturanDokumen, boleh, infoPengguna, namaUnit, namaAkun, danaAktif: dana, pilihDana, tahunAktif: tahun } = useStore();
  const hak = useHakKontrak();
  const makBelumAda = useMakBelumAda(tahun);
  const paketAlur = useMemo(() => semuaPaket.filter(alurKontrak), [semuaPaket]);
  // Hanya paket tahun anggaran terpilih (tahun nota dinasnya)
  const paket = useMemo(() => paketAlur.filter((p) => p.tahun === tahun), [paketAlur, tahun]);
  const [tab, setTab] = useState<FilterTahap>("Semua");
  const [saya, setSaya] = useState<"Semua" | "Saya">("Semua");
  const [cari, setCari] = useState("");
  const { rincian, bukaForm, cetak, aturDipa, jendela } = useJendelaKontrak(() => setTab("Semua"));
  const [dataSaya, setDataSaya] = useState(false);

  const belanjaDari = (p: Paket) => (p.pengajuanId ? kegiatan.find((k) => k.id === p.pengajuanId) : undefined);
  const namaPenyedia = (p: Paket) => p.arsip?.penyedia?.nama ?? referensi.penyedia.find((x) => x.id === p.penyediaId)?.nama;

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
        [p.id, p.pekerjaan, p.mak, p.nd.nomor, p.kontrak?.undangan?.nomor, p.kontrak?.spk?.nomor, p.pengajuanId, namaPenyedia(p), namaUnit(p.unit), infoPengguna(p.ppkId).nama, p.ppId ? infoPengguna(p.ppId).nama : ""]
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

  const perTahap = (t: TahapKontrak) => paketDana.filter((p) => p.tahap === t);
  const tugasSaya = paketDana.filter(tugas).length;
  const adaFilter = saya !== "Semua" || cari !== "";
  const cocokLain = adaFilter ? paket.filter((p) => p.dana === lain && cocok(p)).length : 0;
  // Tahun lain: hasil pencarian, paket yang menunggu tindakan saya, atau semua paket bila tahun ini masih kosong
  const paketLain = paketAlur.filter((p) => p.tahun !== tahun);
  const tugasLain = paketLain.filter(tugas);
  const tahunLain = adaFilter
    ? { xs: paketLain.filter(cocok), satuan: "kontrak yang cocok" }
    : tugasLain.length
      ? { xs: tugasLain, satuan: "kontrak yang perlu tindakan Anda" }
      : { xs: paket.length === 0 ? paketLain : [], satuan: "kontrak" };
  const nilaiDana = (d: Dana) => paket.filter((p) => p.dana === d).reduce((s, p) => s + nilaiKontrak(p), 0);
  const jumlahDana = (d: Dana) => paket.filter((p) => p.dana === d).length;

  // Data penanda tangan akun sendiri & data KPA/DIPA tahun anggaran terpilih
  const profil = pengguna.find((u) => u.id === penggunaAktif.id) ?? penggunaAktif;
  const pejabatSaya = adalahPpk(penggunaAktif.peran) || adalahPp(penggunaAktif.peran);
  const kurangSaya = pejabatSaya ? kurangPejabat(dataPejabat(profil), adalahPpk(penggunaAktif.peran)) : [];
  const dipaAda = pengaturanDokumen.some((x) => x.tahun === tahun && x.dipaNomor && x.kpaNama);
  const bisaAturDipa = boleh("referensi.kelola");

  const keterangan = hak.operator
    ? `Anda mengerjakan semua dokumen kontrak. Paket baru mengikuti tabel yang dibuka (sekarang ${dana}). Setelah lengkap, Pejabat Pengadaan & PPK ${dana} memvalidasinya.`
    : hak.bisaPpk && hak.bisaPp
      ? "Anda dapat menjalankan semua tahap kontrak dan memvalidasinya."
      : hak.bisaPpk
        ? `Sebagai ${penggunaAktif.peran} Anda menerbitkan Nota Dinas & HPS, SPK & Surat Pesanan, serah terima, dan dokumen pembayaran ${danaPpk(penggunaAktif.peran) ?? ""}, atau cukup memvalidasi yang dikerjakan Operator Pengadaan.`
        : hak.bisaPp
          ? `Sebagai ${penggunaAktif.peran} Anda menyusun dokumen pengadaan & undangan, mencatat penawaran, lalu evaluasi, negosiasi, dan BAHPL ${penggunaAktif.peran.slice(-3).trim()}, atau cukup memvalidasi yang dikerjakan Operator Pengadaan.`
          : "Anda dapat memantau dan mencetak dokumen kontrak.";

  return (
    <>
      <PageHead
        title="Kontrak (SPK)"
        subtitle="Pengadaan langsung dengan Surat Perintah Kerja untuk nilai di atas Rp50 juta: undangan, penawaran, evaluasi & negosiasi, SPK, serah terima, sampai dokumen pembayaran. Setelah divalidasi Pejabat Pengadaan dan PPK, kontrak masuk pencairan."
        actions={
          <>
            <PilihTahun />
            {pejabatSaya && (
              <button type="button" className="btn soft" onClick={() => setDataSaya(true)}>
                <Icon name="edit" />
                Data penanda tangan
              </button>
            )}
            {bisaAturDipa && (
              <button type="button" className="btn soft" onClick={aturDipa}>
                <Icon name="book" />
                KPA & DIPA
              </button>
            )}
            {hak.bisaPpk && !lihatSaja && (
              <button type="button" className="btn acc" onClick={() => bukaForm({ jenis: "nd" })}>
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
          <span>Data penanda tangan Anda belum lengkap ({kurangSaya.join(", ")}). Isian ini dicetak di bawah nama Anda pada dokumen kontrak.</span>
          <button type="button" className="btn soft sm" onClick={() => setDataSaya(true)}>
            Lengkapi
          </button>
        </p>
      )}
      {!dipaAda && (
        <p className="peringatan-data" role="status">
          <Icon name="info" />
          <span>
            Data KPA & DIPA TA {tahun} belum diisi. Nomor DIPA dan nama KPA dicetak di SPK, Lembar Data Pengadaan, dan BA Serah Terima; dokumen pembayaran belum bisa
            diterbitkan sebelum data ini diisi{bisaAturDipa ? "." : " (minta Administrator mengisinya di Referensi → KPA & DIPA)."}
          </span>
          {bisaAturDipa && (
            <button type="button" className="btn soft sm" onClick={aturDipa}>
              Isi sekarang
            </button>
          )}
        </p>
      )}

      <PilihDana
        value={dana}
        onChange={(d) => {
          pilihDana(d);
          rincian(null);
        }}
        info={{
          RM: `${jumlahDana("RM")} kontrak · ${rupiahSingkat(nilaiDana("RM"))}`,
          BLU: `${jumlahDana("BLU")} kontrak · ${rupiahSingkat(nilaiDana("BLU"))}`,
        }}
        tugas={
          hak.bisaPpk || hak.bisaPp
            ? {
                RM: paket.filter((x) => x.dana === "RM" && tugas(x)).length,
                BLU: paket.filter((x) => x.dana === "BLU" && tugas(x)).length,
              }
            : undefined
        }
        milik={hak.danaSaya}
      />
      {lihatSaja && hak.danaSaya && <TabelLihatSaja dana={dana} milik={hak.danaSaya} peran={penggunaAktif.peran} onBuka={pilihDana} />}

      <MenungguHps
        dana={dana}
        alur="Kontrak"
        onTerbit={(p) => {
          setTab("Semua");
          rincian(p.id);
        }}
      />

      <ol className="alur-paket alur-kontrak" aria-label={`Tahap kontrak ${dana}`}>
        {TAHAP_KONTRAK.map((t) => {
          const xs = perTahap(t.tahap);
          const aktif = tab === String(t.tahap);
          const cair = t.tahap === 7 ? xs.filter((x) => { const b = belanjaDari(x); return b ? sudahDicairkan(b) : false; }).length : 0;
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
                    {xs.length} · {rupiahSingkat(xs.reduce((s, x) => s + nilaiKontrak(x), 0))}
                  </span>
                  {t.tahap === 7 && <span className="alur-catatan">{tungguValidasi ? `${tungguValidasi} belum divalidasi · ` : ""}{cair} sudah dicairkan</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Tabel kontrak ${dana}`}>
        <div className="ph">
          <Tabs<FilterTahap>
            label="Filter tahap"
            value={tab}
            onChange={setTab}
            items={[
              { value: "Semua", label: `Semua · ${paketDana.length}` },
              ...TAHAP_KONTRAK.map((t) => ({ value: String(t.tahap) as FilterTahap, label: `${t.singkat} · ${perTahap(t.tahap).length}` })),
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
                  { value: "Semua", label: "Semua kontrak" },
                  { value: "Saya", label: `Perlu tindakan saya · ${tugasSaya}` },
                ]}
              />
            )}
            <SearchBox id="kontrak-cari" value={cari} onChange={setCari} placeholder="Cari pekerjaan, nomor SPK, penyedia" />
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
        <DiTabelLain jumlah={cocokLain} dana={lain} satuan="kontrak" onBuka={() => pilihDana(lain)} />
        <DiTahunLain tahun={tahunLain.xs.map((p) => p.tahun)} satuan={tahunLain.satuan} />
        <div className="tw stack">
          <table className={`tabel-paket tabel-kontrak ${pakaiCentang ? "tabel-pilih" : ""}`}>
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
                      ? `Belum ada kontrak ${dana}. Klik Buat Nota Dinas untuk memulai pengadaan dengan SPK.`
                      : `Belum ada kontrak ${dana}. Kontrak dimulai dari Nota Dinas yang dibuat Operator Pengadaan atau PPK.`
                    : `Tidak ada kontrak ${dana} yang cocok dengan filter.`}
                </EmptyRow>
              ) : (
                hal.tampil.map((x) => {
                  const k = belanjaDari(x);
                  const berikut = hak.berikut(x);
                  const periksa = hak.periksa(x);
                  const akun = akunDariMak(x.mak);
                  return (
                    <tr key={x.id} className={centang.ada(x) ? "dipilih" : undefined}>
                      {pakaiCentang && <SelCentang c={centang} p={x} />}
                      <td className="main">
                        <div className="act">
                          <span className="ai">
                            <Icon name="contract" />
                          </span>
                          <div>
                            <button type="button" className="tautan-paket" onClick={() => rincian(x.id)}>
                              {x.pekerjaan}
                            </button>
                            <span className="mak-keg" title={x.kontrak?.spk ? `SPK ${x.kontrak.spk.nomor}` : `Nota Dinas ${x.nd.nomor}`}>
                              {x.id}
                            </span>
                            <small>
                              {namaUnit(x.unit)} · ND {tanggal(x.nd.tanggal)}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td data-label="Akun" title={namaAkun(akun)}>
                        <span className="mono">{akun}</span>
                        <div className="note akun-ur">{namaAkun(akun)}</div>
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
                      <td data-label="Penyedia">{x.tahap >= 2 ? (namaPenyedia(x) ?? "—") : "—"}</td>
                      <td className="r num" data-label={x.tahap >= 4 ? "Nilai SPK" : x.tahap >= 3 ? "Penawaran" : "Nilai HPS"}>
                        <b>{rupiah(nilaiKontrak(x))}</b>
                        {x.tahap >= 3 && <span className="note">HPS {rupiah(totalHps(x).total)}</span>}
                      </td>
                      <td data-label="Tahap">
                        <Status tone={x.validasi?.kembali ? "b" : belumTervalidasi(x) ? "w" : TONE_TAHAP[x.tahap]}>
                          {x.tahap}. {TAHAP_KONTRAK[x.tahap - 1].singkat}
                        </Status>
                        {x.tahap === 7 && k ? (
                          <span className="status-rekap">
                            <span className="mono">{k.id}</span> · {k.status}
                          </span>
                        ) : belumTervalidasi(x) || x.validasi?.kembali ? (
                          <StatusValidasi p={x} />
                        ) : (
                          <span className="status-rekap">{x.tahap === 7 ? `Masuk ${tujuanBelanja(x.dana)}` : TAHAP_KONTRAK[x.tahap - 1].menunggu}</span>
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
                            <button type="button" className="btn acc sm" onClick={() => bukaForm({ jenis: "tahap", id: x.id, tahap: berikut })}>
                              {AKSI_TAHAP[berikut]}
                            </button>
                          )}
                          <div className="ikon-aksi">
                            <button type="button" className="ib-aksi" aria-label={`Rincian ${x.id}`} title={`Rincian ${x.id}`} onClick={() => rincian(x.id)}>
                              <Icon name="eye" />
                            </button>
                            <button type="button" className="ib-aksi" aria-label={`Cetak dokumen ${x.id}`} title={`Cetak dokumen ${x.id}`} onClick={() => cetak(x.id, x.tahap)}>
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
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="kontrak" onPindah={hal.pindah} />
        <BarValidasi c={centang} dana={dana} satuan="kontrak" />
      </section>

      {jendela}
      {dataSaya && <FormDataPejabat id={penggunaAktif.id} onClose={() => setDataSaya(false)} />}
    </>
  );
}

/* =====================================================================
   Rincian kontrak: tujuh tahap + daftar barang
   ===================================================================== */
type FormDariDetail = { jenis: "batal" | "hapus" } | { jenis: "tahap"; tahap: TahapKontrak };

function DetailKontrak({ p, onClose, onForm, onCetak }: { p: Paket; onClose: () => void; onForm: (f: FormDariDetail) => void; onCetak: (t?: TahapKontrak) => void }) {
  const { kegiatan, referensi, infoPengguna, namaUnit } = useStore();
  const hak = useHakKontrak();
  const makBelumAda = useMakBelumAda(p.tahun);
  const k = p.pengajuanId ? kegiatan.find((x) => x.id === p.pengajuanId) : undefined;
  const ko = p.kontrak ?? {};
  const tglEval = tanggalEvaluasi(ko.evaluasi);
  const hps = totalHps(p);
  const nomor = nomorItem(p.item);
  const hal = useHalaman(p.item, p.id);
  /** urutan barang pertama di halaman ini */
  const mulai = (hal.halaman - 1) * hal.ukuran;
  const penyedia = p.arsip?.penyedia ?? dataPenyedia(referensi.penyedia.find((x) => x.id === p.penyediaId));
  const terlambat = ko.terima ? dendaTerlambat(p, ko.terima.bastTanggal) : null;

  const aksi = (t: TahapKontrak) => (
    <div className="tahap-aksi">
      {hak.bisaIsi(p, t, k) && (
        <button type="button" className={`btn ${p.tahap === t - 1 ? "acc" : "soft"} sm`} onClick={() => onForm({ jenis: "tahap", tahap: t })}>
          {p.tahap >= t && <Icon name="edit" />}
          {p.tahap >= t ? "Ubah" : AKSI_TAHAP[t]}
        </button>
      )}
      {t === 1 && hak.hapus(p) && (
        <button type="button" className="btn danger sm" onClick={() => onForm({ jenis: "hapus" })}>
          Hapus paket
        </button>
      )}
      {t > 1 && p.tahap === t && hak.batal(p, k) && (
        <button type="button" className="btn danger sm" onClick={() => onForm({ jenis: "batal" })}>
          Batalkan
        </button>
      )}
      {p.tahap >= t && (
        <button type="button" className="btn soft sm" onClick={() => onCetak(t)}>
          <Icon name="print" />
          Cetak
        </button>
      )}
    </div>
  );
  const tunggu = (teks: string) => <p className="tahap-tunggu">{teks}</p>;
  const pp = p.ppId ? infoPengguna(p.ppId).nama : "";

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
        <button type="button" className="btn soft sm" onClick={() => onCetak()} aria-label="Cetak semua dokumen">
          <Icon name="print" />
          <span className="teks-lebar">Cetak semua</span>
        </button>
      }
    >
      <CatatanKembali p={p} />
      {!k?.pengesahan && makBelumAda(p.mak) && <CatatanMakBelumAda />}
      <ol className="tahap-paket">
        <Langkah no={1} p={p} pelaku={`PPK · ${infoPengguna(p.ppkId).nama}`}>
          <dl className="rinci">
            <div><dt>No. Nota Dinas</dt><dd className="mono">{p.nd.nomor} · {tanggal(p.nd.tanggal)}</dd></div>
            <div><dt>Nama kegiatan</dt><dd>{ko.nd?.kegiatan ?? "—"}</dd></div>
            <div><dt>Jenis pengadaan</dt><dd>{ko.nd?.jenis ?? "—"} · {ko.nd ? `${ko.nd.jangkaHari} hari kalender` : ""}</dd></div>
            <div><dt>JNS PKR</dt><dd>{jnsPkrPaket(p)} · {JNS_PKR[jnsPkrPaket(p)]}</dd></div>
            <div><dt>Pagu · HPS</dt><dd>{ko.nd ? rupiah(ko.nd.pagu) : "—"} · <b>{rupiah(hps.total)}</b> {p.ppn ? "termasuk PPN 11%" : "tanpa PPN"}</dd></div>
          </dl>
          {aksi(1)}
        </Langkah>

        <Langkah no={2} p={p} pelaku={`Pejabat Pengadaan${pp ? ` · ${pp}` : ""}`}>
          {p.tahap >= 2 && ko.undangan ? (
            <dl className="rinci">
              <div><dt>Dokumen pengadaan</dt><dd className="mono">{ko.undangan.dokNomor} · {tanggal(ko.undangan.dokTanggal)}</dd></div>
              <div><dt>Undangan</dt><dd className="mono">{ko.undangan.nomor} · {tanggal(ko.undangan.tanggal)}</dd></div>
              <div><dt>Penyedia</dt><dd>{penyedia?.nama ?? "—"}{penyedia?.pimpinan ? ` · ${penyedia.pimpinan}` : ""}</dd></div>
              <div><dt>Jadwal</dt><dd>Pemasukan {tanggal(ko.undangan.masukTanggal)} {ko.undangan.masukJam} · pembukaan {tanggal(ko.undangan.bukaTanggal)} · SPK {tanggal(ko.undangan.spkTanggal)}</dd></div>
            </dl>
          ) : (
            tunggu("Pejabat Pengadaan menyusun dokumen pengadaan, lembar data, jadwal, lalu mengundang penyedia.")
          )}
          {aksi(2)}
        </Langkah>

        <Langkah no={3} p={p} pelaku="Pejabat Pengadaan">
          {p.tahap >= 3 && ko.penawaran ? (
            <dl className="rinci">
              <div><dt>Surat penawaran</dt><dd className="mono">{ko.penawaran.nomor} · {tanggal(ko.penawaran.tanggal)}</dd></div>
              <div><dt>Nilai penawaran</dt><dd><b>{rupiah(totalTawar(p).total)}</b> · {ko.penawaran.hari} hari kalender</dd></div>
            </dl>
          ) : (
            tunggu("Penawaran administrasi, teknis, dan harga dari penyedia dicatat sebelum batas pemasukan.")
          )}
          {aksi(3)}
        </Langkah>

        <Langkah no={4} p={p} pelaku="Pejabat Pengadaan">
          {p.tahap >= 4 && ko.evaluasi ? (
            <dl className="rinci">
              <div><dt>BA Pembukaan</dt><dd className="mono">{ko.evaluasi.bappNomor} · {tanggal(tglEval.bapp)} pukul {ko.evaluasi.jam}</dd></div>
              <div><dt>BA Evaluasi</dt><dd className="mono">{ko.evaluasi.baepNomor} · {tanggal(tglEval.baep)}</dd></div>
              <div><dt>BA Klarifikasi & Negosiasi</dt><dd className="mono">{ko.evaluasi.baktnNomor} · {tanggal(tglEval.baktn)}</dd></div>
              <div><dt>BAHPL</dt><dd className="mono">{ko.evaluasi.bahplNomor} · {tanggal(tglEval.bahpl)}</dd></div>
              <div><dt>Hasil negosiasi</dt><dd><b>{rupiah(totalNego(p).total)}</b>{totalTawar(p).total > totalNego(p).total && <span className="note"> · turun {rupiah(totalTawar(p).total - totalNego(p).total)} dari penawaran</span>}</dd></div>
            </dl>
          ) : (
            tunggu("BA Pembukaan, BA Evaluasi, BA Klarifikasi & Negosiasi, lalu BAHPL menetapkan calon penyedia dan harga.")
          )}
          {aksi(4)}
        </Langkah>

        <Langkah no={5} p={p} pelaku={`PPK · ${infoPengguna(p.ppkId).nama}`}>
          {p.tahap >= 5 && ko.spk ? (
            <dl className="rinci">
              <div><dt>SPK</dt><dd className="mono">{ko.spk.nomor} · {tanggal(ko.spk.tanggal)}</dd></div>
              <div><dt>Surat Pesanan</dt><dd className="mono">{ko.spk.spNomor} · {tanggal(ko.spk.spTanggal)}</dd></div>
              <div><dt>Pelaksanaan</dt><dd>{tanggal(ko.spk.spTanggal)} s.d. <b>{tanggal(ko.spk.selesai)}</b></dd></div>
            </dl>
          ) : (
            tunggu("PPK menandatangani SPK dan Surat Pesanan berdasarkan BAHPL.")
          )}
          {aksi(5)}
        </Langkah>

        <Langkah no={6} p={p} pelaku="PPK">
          {p.tahap >= 6 && ko.terima ? (
            <dl className="rinci">
              <div><dt>BA Pemeriksaan</dt><dd className="mono">{ko.terima.bapNomor} · {tanggal(ko.terima.bapTanggal)}</dd></div>
              <div><dt>BAST</dt><dd className="mono">{ko.terima.bastNomor} · {tanggal(ko.terima.bastTanggal)}</dd></div>
              <div><dt>BAPHP (ke KPA)</dt><dd className="mono">{ko.terima.bsthpNomor} · {tanggal(ko.terima.bsthpTanggal)}</dd></div>
              {terlambat && terlambat.hari > 0 && (
                <div><dt>Keterlambatan</dt><dd className="teks-peringatan">{terlambat.hari} hari · denda {rupiah(terlambat.denda)}</dd></div>
              )}
            </dl>
          ) : (
            tunggu("Setelah barang diterima: BA Pemeriksaan, BAST dengan penyedia, dan BA Serah Terima hasil pekerjaan ke KPA.")
          )}
          {aksi(6)}
        </Langkah>

        <Langkah no={7} p={p} pelaku="PPK">
          {p.tahap === 7 && ko.bayar ? (
            <dl className="rinci">
              <div><dt>Permohonan Pembayaran</dt><dd className="mono">{[ko.bayar.mohonNomor || "belum diisi", ko.bayar.mohonTanggal && tanggal(ko.bayar.mohonTanggal)].filter(Boolean).join(" · ")}</dd></div>
              <div><dt>BA Pembayaran</dt><dd className="mono">{ko.bayar.bapNomor} · {tanggal(ko.bayar.bapTanggal)}</dd></div>
              <div><dt>Kuitansi</dt><dd className="mono">{ko.bayar.kwNomor || "tanpa nomor"} · {tanggal(ko.bayar.kwTanggal)}</dd></div>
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
            tunggu("Resume Kontrak, BA Pembayaran, dan Kwitansi.")
          )}
          {aksi(7)}
          {p.tahap === 7 && k?.pencairan && tunggu("Kontrak sudah dicairkan sehingga dokumennya tidak bisa diubah atau dibatalkan.")}
          {!k?.pencairan && (hak.bisaPpk || hak.bisaPp) && <CatatanTerkunci p={p} bisaBatal={hak.batal(p, k)} />}
        </Langkah>
        <LangkahValidasi no={8} p={p} />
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
              <th className="r">HPS</th>
              {p.tahap >= 3 && <th className="r">Penawaran</th>}
              {p.tahap >= 4 && <th className="r">Negosiasi</th>}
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
                </td>
                <td className="r num">
                  {!x.judul && `${angkaVolume(x.jumlah)} ${x.satuan}`}
                </td>
                <td className="r num">{!x.judul && rupiahHarga(x.hargaHps)}</td>
                {p.tahap >= 3 && <td className="r num">{!x.judul && rupiahHarga(x.hargaTawar ?? 0)}</td>}
                {p.tahap >= 4 && <td className="r num">{!x.judul && rupiahHarga(x.harga ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="total">
              <td colSpan={3} className="r">
                Total {p.ppn ? "(termasuk PPN 11%)" : ""}
              </td>
              <td className="r num">{rupiah(hps.total)}</td>
              {p.tahap >= 3 && <td className="r num">{rupiah(totalTawar(p).total)}</td>}
              {p.tahap >= 4 && <td className="r num">{rupiah(totalNego(p).total)}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
      {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={p.item.length} ukuran={hal.ukuran} satuan="baris" onPindah={hal.pindah} />}
      </section>
    </Dialog>
  );
}

function Langkah({ no, p, pelaku, children }: { no: TahapKontrak; p: Paket; pelaku: string; children: ReactNode }) {
  const status = p.tahap >= no ? "selesai" : p.tahap + 1 === no ? "berjalan" : "belum";
  return (
    <li className={`langkah ${status}`}>
      <span className="langkah-no" aria-hidden="true">
        {status === "selesai" ? <Icon name="check" /> : no}
      </span>
      <div className="langkah-isi">
        <div className="langkah-kepala">
          <b>{TAHAP_KONTRAK[no - 1].nama}</b>
          <small>{pelaku}</small>
          <span className="sr">{status === "selesai" ? "sudah terbit" : status === "berjalan" ? "tahap berikutnya" : "belum"}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

/* =====================================================================
   Isian bersama
   ===================================================================== */
function Teks({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <Field label={label}>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </Field>
  );
}

/**
 * Tanggal & nomor dokumen satu tahap SPK. Tanggalnya terisi otomatis dari tahap sebelumnya (pola di lib/satuBaris.ts) sampai diubah
 * sendiri. `nomorLama` & `tanggalLama`: yang sudah tersimpan; tanggalnya boleh memuat dokumen tanpa nomor (mis. batas penawaran).
 */
function useDokumen(p: Paket, tahap: number, nomorLama: Partial<Record<JenisNomor, string | undefined>>, tanggalLama: Record<string, string | undefined>, terlambat = false) {
  const { nomorDipakai } = useStore();
  const otomatis = (t: string) => nomorOtomatis(nomorDipakai, p.dana, t, p.id, "Kontrak");
  const daftar = Object.keys(nomorLama) as JenisNomor[];
  const dasar = { ...tanggalPaket(p, tahap - 1), terlambat };
  const [lain, setLain] = useState(() => ketikanTanggal(dasar, tanggalLama, Object.keys(tanggalLama)));
  const x: SumberTanggal = { ...dasar, tanggalLain: { ...dasar.tanggalLain, ...lain } };
  const semua = tanggalSemua(x);
  const tgl = (kunci: string) => semua[kunci] ?? "";
  const [isi, setIsi] = useState(() => Object.fromEntries(daftar.map((j) => [j, nomorAwal(j, nomorLama[j], otomatis(tgl(j)), "Kontrak")])) as Partial<Record<JenisNomor, NilaiNomor>>);
  const nilai = (j: JenisNomor): NilaiNomor => isi[j] ?? { manual: false, isi: "" };
  const nomor: NomorDokumen = Object.fromEntries(daftar.map((j) => [j, nomorLengkap(nilai(j), j, p.dana, tgl(j), otomatis(tgl(j)), "Kontrak")]));
  const ganda = nomorGanda(nomor, nomorDipakai, p.tahun, p);
  const onTanggal = (kunci: string) => (iso: string) => setLain((v) => ketikTanggal(x, v, kunci, iso));
  return {
    tgl,
    /** pilihan Terlambat dimatikan: tanggal yang melewati kontrak kembali otomatis */
    tepatWaktu: () => setLain((v) => tanpaTerlambat(x, v)),
    /** tanggal satu dokumen untuk isian yang tidak memakai kolom() */
    isian: (kunci: string) => ({ tanggal: tgl(kunci), onTanggal: onTanggal(kunci), bawaan: tanggalBawaan(x, kunci) }),
    no: (j: JenisNomor) => nomor[j] ?? "",
    /** nama dokumen yang nomornya belum diisi, lalu nomor yang kembar; null = siap */
    salah: (nama: Partial<Record<JenisNomor, string>>) => {
      const kosong = daftar.filter((j) => (nomor[j] ?? "").length < 3).map((j) => nama[j] ?? j);
      return kosong.length ? `Isi nomor ${kosong.join(", ")}` : (ganda[0]?.pesan ?? null);
    },
    kolom: (j: JenisNomor, dok: string, min?: string, max?: string) => (
      <IsianDokumen
        dok={dok}
        jenis={j}
        alur="Kontrak"
        dana={p.dana}
        tanggal={tgl(j)}
        onTanggal={onTanggal(j)}
        bawaan={tanggalBawaan(x, j)}
        min={min || undefined}
        max={max || undefined}
        nilai={nilai(j)}
        onChange={(n) => setIsi((v) => ({ ...v, [j]: n }))}
        otomatis={otomatis(tgl(j) || p.nd.tanggal)}
        kembar={ganda.find((g) => g.jenis === j)?.pesan}
      />
    ),
  };
}

/** Tanggal tanpa nomor. Bila diisi sendiri, di bawahnya ada tombol kembali ke tanggal otomatis. */
function Tgl({ label, isian, min }: { label: string; isian: { tanggal: string; onTanggal: (v: string) => void; bawaan: string }; min?: string }) {
  const { tanggal: tgl, onTanggal, bawaan } = isian;
  return (
    <Field label={label}>
      <InputTanggal value={tgl} min={min} onChange={onTanggal} />
      {bawaan && bawaan !== tgl && (
        <small className="isian-catatan">
          <button type="button" className="tautan" onClick={() => onTanggal(bawaan)}>
            Otomatis: {tanggal(bawaan)}
          </button>
        </small>
      )}
    </Field>
  );
}

function Hari({ label, value, onChange, catatan }: { label: string; value: string; onChange: (v: string) => void; catatan?: ReactNode }) {
  return (
    <Field label={label}>
      <input inputMode="numeric" className="num" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 3))} />
      {catatan && <small className="isian-catatan">{catatan}</small>}
    </Field>
  );
}

/** Ringkasan paket di atas form tahap */
function Ringkas({ p, nilai, label = "Nilai" }: { p: Paket; nilai: number; label?: string }) {
  return (
    <div className="full ringkas">
      <div><span>Paket</span><b>{p.id}</b></div>
      <div><span>Pekerjaan</span><b>{p.pekerjaan}</b></div>
      <div><span>MAK</span><b className="mono">{p.mak}</b></div>
      <div className="total"><span>{label}</span><b>{rupiah(nilai)}</b></div>
    </div>
  );
}

/** Periksa urutan tanggal di form sebelum dikirim (database memeriksa ulang) */
function urutanSalah(daftar: [string, string, string, string][]): string | null {
  for (const [label, nilai, min, labelMin] of daftar) {
    if (!nilai) return `Isi ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
    if (min && nilai < min) return `${label} tidak boleh sebelum ${labelMin} (${tanggal(min)})`;
  }
  return null;
}
/** Dokumen pembayaran tidak boleh melewati hari terakhir kontrak, kecuali serah terimanya terlambat (database memeriksa ulang) */
function lewatKontrak(p: Paket, daftar: [string, string][]): string | null {
  const selesai = p.kontrak?.spk?.selesai ?? "";
  const lewat = selesai && daftar.find(([, t]) => t > selesai);
  return lewat ? `${lewat[0]} (${tanggal(lewat[1])}) melewati hari terakhir kontrak (${tanggal(selesai)})` : null;
}

/* =====================================================================
   Tahap 1 — Nota Dinas & HPS (PPK)
   ===================================================================== */
function FormNdKontrak({ awal, danaAwal, onClose, onSaved }: { awal?: Paket; danaAwal?: Dana; onClose: () => void; onSaved: (p: Paket) => void }) {
  const { referensi, pengguna, penggunaAktif, simpanNdKontrak, tahunAktif, nomorDipakai, toast } = useStore();
  /** Administrator & Operator Pengadaan memilih PPK penanda tangan; PPK menandatangani sendiri */
  const pilihPpk = !adalahPpk(penggunaAktif.peran);
  const nd = awal?.kontrak?.nd;
  const [pekerjaan, setPekerjaan] = useState(awal?.pekerjaan ?? "");
  /** null: mengikuti nama pekerjaan sampai diubah sendiri (sama dengan baris isian di menu Belanja) */
  const [kegiatanIsi, setKegiatan] = useState<string | null>(nd && nd.kegiatan !== awal?.pekerjaan ? nd.kegiatan : null);
  const kegiatan = kegiatanIsi ?? pekerjaan;
  const [jenis, setJenis] = useState(nd?.jenis ?? "Belanja Barang");
  const [jnsPkr, setJnsPkr] = useState<JnsPkr>(nd?.jnsPkr ?? "BRG");
  const [unit, setUnit] = useState(awal?.unit ?? "");
  /** PPK hanya menangani sumber dananya sendiri; Operator Pengadaan: sumber dana tabel yang sedang dibuka */
  const danaSaya = danaPpk(penggunaAktif.peran) ?? (adalahOperator(penggunaAktif.peran) ? ((awal?.dana as Dana) ?? danaAwal ?? null) : null);
  const [dana, setDana] = useState<string>(awal?.dana ?? danaSaya ?? danaAwal ?? "");
  const [tgl, setTgl] = useState(awal?.nd.tanggal ?? tanggalBaru(tahunAktif));
  const [nomor, setNomor] = useState<NilaiNomor>(() => nomorAwal("nd", awal?.nd.nomor, awal ? nomorOtomatis(nomorDipakai, awal.dana, awal.nd.tanggal, awal.id, "Kontrak") : "", "Kontrak"));
  /** MAK dari FA Detail tahun nota dinas */
  const makTahun = useMakTahun(tgl);
  const isianMak = useIsianMak(awal?.mak, dana, makTahun);
  const { mak, diFa: infoMak } = isianMak;
  const [pagu, setPagu] = useState(nd ? String(nd.pagu) : "");
  const [jangka, setJangka] = useState(nd ? String(nd.jangkaHari) : "8");
  const [syarat, setSyarat] = useState(nd?.syarat ?? "");
  const [ppn, setPpn] = useState(awal?.ppn ?? true);
  const ppkUntuk = (d: string) => (d === "RM" || d === "BLU" ? pengguna.filter((u) => u.peran === PERAN_PPK[d] && u.aktif && !u.dihapus) : []);
  const daftarPpk = ppkUntuk(dana);
  const peranPpkDana = dana === "RM" || dana === "BLU" ? PERAN_PPK[dana] : "PPK";
  const [ppkId, setPpkId] = useState(awal?.ppkId ?? (daftarPpk.length === 1 ? daftarPpk[0].id : ""));
  const [barang, setBarang] = useState<BarisBarang[]>(() => (awal ? [...awal.item.flatMap(barisDariItem), barisKosong()] : [barisKosong(), barisKosong(), barisKosong()]));
  const [coba, setCoba] = useState(0);
  const [diubah, setDiubah] = useState(false);

  const opsiUnit: OpsiCombo[] = referensi.unit.map((u) => ({ value: u.kode, label: u.nama }));
  const opsiDana: OpsiCombo[] = referensi.dana.filter((d) => (d.kode === "RM" || d.kode === "BLU") && (!danaSaya || d.kode === danaSaya)).map((d) => ({ value: d.kode, label: d.kode }));
  const gantiDana = (d: string) => {
    setDana(d);
    if (mak && !akunSesuaiDana(akunDariMak(mak), d)) isianMak.setMak("");
    const calon = ppkUntuk(d);
    if (!calon.some((u) => u.id === ppkId)) setPpkId(calon.length === 1 ? calon[0].id : "");
  };

  // total HPS dari isian tabel (baris yang lengkap)
  const terisi = barang.filter(barisTerisi);
  const hps = terisi.some((b) => !b.judul) && terisi.every((b) => salahBarang(b).length === 0) ? hitungTotal(itemDariBaris(barang), "hargaHps", ppn).total : 0;
  const nPagu = Number(pagu) || 0;
  const otomatis = dana ? nomorOtomatis(nomorDipakai, dana, tgl, awal?.id, "Kontrak") : "";
  const ndNomor = nomorLengkap(nomor, "nd", dana, tgl, otomatis, "Kontrak");
  const ganda = nomorGanda({ nd: ndNomor }, nomorDipakai, Number(tgl.slice(0, 4)), awal, "Kontrak");

  const simpan = async () => {
    const kurang = [
      !pekerjaan.trim() && "nama pekerjaan",
      !kegiatan.trim() && "nama kegiatan",
      !jenis.trim() && "jenis pengadaan",
      !unit && "unit kerja",
      !dana && "sumber dana",
      ...isianMak.kurang,
      !tgl && "tanggal",
      !!tgl && ndNomor.length < 3 && "nomor nota dinas",
      !(nPagu > 0) && "pagu anggaran",
      !(Number(jangka) >= 1) && "jangka waktu",
      syarat.trim().length < 3 && "bidang/sub bidang penyedia",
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
    if (hps > nPagu) return toast(`Total HPS ${rupiah(hps)} melebihi pagu anggaran ${rupiah(nPagu)}`);
    const r = await simpanNdKontrak(awal?.id ?? null, {
      pekerjaan: pekerjaan.trim(),
      unit,
      dana,
      ...isianMak.kirim,
      ndNomor,
      ndTanggal: tgl,
      ppn,
      item: itemDariBaris(barang),
      ppkId: pilihPpk ? ppkId : undefined,
      kontrak: { kegiatan: kegiatan.trim(), jenis: jenis.trim(), pagu: nPagu, jangkaHari: Number(jangka), syarat: syarat.trim(), jnsPkr },
    });
    if (!r) return;
    if (awal && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(awal ? pesanDiubah(awal, r, "nota dinas & HPS") : `${r.paket.id} terbit · berikutnya dokumen pengadaan & undangan`);
    onSaved(r.paket);
  };

  return (
    <Modal
      lebar="tabel"
      jaga={diubah}
      title={awal ? `Ubah Nota Dinas ${awal.id}` : "Nota Dinas & HPS — Kontrak (SPK)"}
      description="Nota Dinas PPK kepada Pejabat Pengadaan untuk melaksanakan pengadaan langsung dengan SPK, beserta Harga Perkiraan Sendiri. Bisa diubah sampai paketnya selesai divalidasi."
      submitLabel={awal ? labelUbah(awal) : "Terbitkan Nota Dinas"}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Field label="Nama pekerjaan" full>
        <input value={pekerjaan} onChange={(e) => setPekerjaan(e.target.value)} placeholder="mis. Belanja Kebutuhan Pengukuran Survey Indeks Kepuasan Masyarakat Yaitu Cinderamata" />
      </Field>
      <Field label="Nama kegiatan" full>
        <input value={kegiatan} onChange={(e) => setKegiatan(e.target.value)} placeholder="mis. Dokumen Hasil Evaluasi Pasca Diklat Transportasi Laut" />
        <small className="isian-catatan">Mengikuti nama pekerjaan; ubah bila berbeda. Dicetak di Nota Dinas.</small>
      </Field>
      <Field label="Jenis pengadaan">
        <input value={jenis} onChange={(e) => setJenis(e.target.value)} placeholder="mis. Belanja Bahan" />
      </Field>
      <Field label="JNS PKR (jenis pekerjaan)">
        <Combobox value={jnsPkr} onChange={(v) => setJnsPkr(v as JnsPkr)} opsi={OPSI_JNS_PKR} tanpaPapanKetik />
        <small className="isian-catatan">Menentukan syarat umum yang dicetak bersama SPK: {JNS_PKR[jnsPkr]}.</small>
      </Field>
      <Field label="Unit kerja pengguna">
        <Combobox value={unit} onChange={setUnit} opsi={opsiUnit} placeholder="Pilih unit kerja" teksCari="Cari unit kerja…" />
      </Field>
      <Field label="Sumber dana">
        <Combobox value={dana} onChange={gantiDana} opsi={opsiDana} placeholder="Pilih RM atau BLU" disabled={(awal?.tahap ?? 1) > 1} />
      </Field>
      <IsianMak
        isian={isianMak}
        dana={dana}
        info={makTahun}
        rinci={
          infoMak && (
            <small className="isian-catatan">
              {infoMak.akunUraian} · pagu MAK {rupiah(infoMak.pagu)} · sisa {rupiah(infoMak.sisa)}
            </small>
          )
        }
      />
      {pilihPpk && (
        <Field label={`${peranPpkDana} penanda tangan`} full>
          <Combobox
            value={ppkId}
            onChange={setPpkId}
            opsi={daftarPpk.map((u) => ({ value: u.id, label: u.nama }))}
            placeholder={dana ? `Pilih ${peranPpkDana}` : "Pilih sumber dana terlebih dahulu"}
            disabled={!dana}
          />
        </Field>
      )}
      <IsianDokumen dok="Nota Dinas" jenis="nd" alur="Kontrak" dana={dana} tanggal={tgl} onTanggal={setTgl} nilai={nomor} onChange={setNomor} otomatis={otomatis} kembar={ganda[0]?.pesan} />
      <Field label="Nilai pagu anggaran (Rp)">
        <InputRupiah value={pagu} onChange={setPagu} />
      </Field>
      <Hari label="Jangka waktu pelaksanaan (hari kalender)" value={jangka} onChange={setJangka} />
      <Field label="Bidang/sub bidang penyedia (syarat penyedia)" full>
        <input value={syarat} onChange={(e) => setSyarat(e.target.value)} placeholder="mis. Perlengkapan Rumah Tangga Lainnya, Alas Kaki (Sepatu dan Perlengkapan Lainnya)" />
      </Field>
      <TabelHps
        nilai={barang}
        onChange={(xs) => {
          setBarang(xs);
          setDiubah(true);
        }}
        ppn={ppn}
        onPpn={(v) => {
          setPpn(v);
          setDiubah(true);
        }}
        coba={coba}
        onInfo={toast}
      />
      {awal && <CatatanUbah p={awal} harga={awal.tahap >= 4 ? "Harga penawaran & negosiasi" : awal.tahap === 3 ? "Harga penawaran" : undefined} />}
      {hps > 0 && nPagu > 0 && hps > nPagu && <p className="full unggah-galat">Total HPS {rupiah(hps)} melebihi pagu anggaran {rupiah(nPagu)}.</p>}
      {hps > 0 && hps <= BATAS_KWITANSI && (
        <p className="full peringatan-isian">
          Total HPS {rupiah(hps)} tidak lebih dari Rp50 juta: cukup dibuat sebagai Kwitansi (bukti kuitansi).
        </p>
      )}
      {hps > BATAS_SPK && (
        <p className="full peringatan-isian">Total HPS {rupiah(hps)} di atas Rp200 juta: bentuk kontraknya surat perjanjian, bukan SPK. Pastikan sesuai ketentuan.</p>
      )}
      {infoMak && hps > infoMak.sisa && <p className="full peringatan-isian">Total HPS melebihi sisa anggaran MAK di FA Detail ({rupiah(infoMak.sisa)}).</p>}
    </Modal>
  );
}

/* =====================================================================
   Tahap 2 — Dokumen Pengadaan & Undangan (Pejabat Pengadaan)
   ===================================================================== */
function FormUndangan({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { pengguna, penggunaAktif, referensi, simpanTahapKontrak, toast } = useStore();
  const pilihPp = !adalahPp(penggunaAktif.peran);
  const baru = p.tahap === 1;
  const u = p.kontrak?.undangan;
  const penyedia = useIsianPenyedia(p.penyediaId);
  const dok = useDokumen(p, 2, { dok: u?.dokNomor, undangan: u?.nomor }, { dok: u?.dokTanggal, undangan: u?.tanggal, masuk: u?.masukTanggal, bapp: u?.bukaTanggal, spk: u?.spkTanggal });
  const dokTgl = dok.tgl("dok");
  const tgl = dok.tgl("undangan");
  const masukTgl = dok.tgl("masuk");
  const [masukJam, setMasukJam] = useState(u?.masukJam ?? "09.00 - 15.00");
  const bukaTgl = dok.tgl("bapp");
  const spkTgl = dok.tgl("spk");
  const jnsPenyedia = referensi.penyedia.find((x) => x.id === penyedia.pilih)?.jnsPkr;
  const [berlaku, setBerlaku] = useState(String(u?.berlakuHari ?? 12));
  const daftarPp = pengguna.filter((x) => x.peran === peranPp(p.dana) && x.aktif && !x.dihapus);
  const [ppId, setPpId] = useState(p.ppId ?? (daftarPp.length === 1 ? daftarPp[0].id : ""));

  const simpan = async () => {
    const kurang = [
      ...penyedia.kurang,
      masukJam.trim().length < 3 && "jam pemasukan penawaran",
      !(Number(berlaku) >= 1) && "masa berlaku penawaran",
      pilihPp && !ppId && "Pejabat Pengadaan",
    ].filter(Boolean);
    if (kurang.length) return toast(`Lengkapi ${kurang.join(", ")}`);
    if (penyedia.salah) return toast(penyedia.salah);
    const salah = urutanSalah([
      ["Tanggal dokumen pengadaan", dokTgl, p.nd.tanggal, "tanggal nota dinas"],
      ["Tanggal undangan", tgl, dokTgl, "tanggal dokumen pengadaan"],
      ["Tanggal pemasukan penawaran", masukTgl, tgl, "tanggal undangan"],
      ["Tanggal pembukaan penawaran", bukaTgl, masukTgl, "tanggal pemasukan"],
      ["Rencana tanggal SPK", spkTgl, bukaTgl, "tanggal pembukaan"],
    ]) ?? dok.salah({ dok: "dokumen pengadaan", undangan: "undangan" });
    if (salah) return toast(salah);
    const r = await simpanTahapKontrak(p.id, 2, {
      dokNomor: dok.no("dok"),
      dokTanggal: dokTgl,
      nomor: dok.no("undangan"),
      tanggal: tgl,
      masukTanggal: masukTgl,
      masukJam: masukJam.trim(),
      bukaTanggal: bukaTgl,
      spkTanggal: spkTgl,
      berlakuHari: Number(berlaku),
      penyedia: penyedia.kirim,
      ppId: pilihPp ? ppId : undefined,
    });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: undangan terbit · menunggu penawaran penyedia` : pesanDiubah(p, r, "dokumen pengadaan & undangan"));
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      title={baru ? "Dokumen Pengadaan & Undangan" : `Ubah Undangan ${p.id}`}
      description="Dokumen pengadaan (Lembar Data, Jadwal, Spesifikasi, Daftar Kuantitas & Harga) dan undangan pengadaan langsung kepada penyedia. Data penyedia ikut tersimpan di Referensi."
      submitLabel={baru ? "Terbitkan Undangan" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Ringkas p={p} nilai={totalHps(p).total} label="Total HPS" />
      {pilihPp && (
        <Field label="Pejabat Pengadaan penanda tangan" full>
          <Combobox value={ppId} onChange={setPpId} opsi={daftarPp.map((u) => ({ value: u.id, label: u.nama }))} placeholder="Pilih Pejabat Pengadaan" />
        </Field>
      )}
      <IsianPenyedia isian={penyedia} label="Penyedia yang diundang" />
      {jnsPenyedia && jnsPenyedia !== jnsPkrPaket(p) && (
        <p className="full peringatan-isian">
          JNS PKR penyedia ini {jnsPenyedia} di Referensi, sedangkan SPK ini {jnsPkrPaket(p)} ({JNS_PKR[jnsPkrPaket(p)]}). Bila keliru, ubah JNS PKR lewat Ubah Nota Dinas.
        </p>
      )}
      {dok.kolom("dok", "Dokumen Pengadaan", p.nd.tanggal)}
      {dok.kolom("undangan", "Undangan", dokTgl || p.nd.tanggal)}
      <Tgl label="Batas pemasukan penawaran" isian={dok.isian("masuk")} min={tgl} />
      <Teks label="Jam pemasukan penawaran" value={masukJam} onChange={setMasukJam} placeholder="09.00 - 15.00" />
      <Tgl label="Rencana pembukaan penawaran" isian={dok.isian("bapp")} min={masukTgl || tgl} />
      <Hari label="Masa berlaku penawaran (hari kalender)" value={berlaku} onChange={setBerlaku} />
      <Tgl label="Rencana penandatanganan SPK" isian={dok.isian("spk")} min={bukaTgl || tgl} />
      {!baru && <CatatanUbah p={p} />}
      <TabelLampiran judul="Barang/jasa yang diadakan (dari HPS)" item={p.item} harga="hps" ppn={p.ppn} onInfo={toast} />
    </Modal>
  );
}

/* =====================================================================
   Tahap 3 — Penawaran penyedia (Pejabat Pengadaan)
   ===================================================================== */
function FormPenawaran({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { nomorDipakai, simpanTahapKontrak, toast } = useStore();
  const baru = p.tahap === 2;
  const u = p.kontrak?.undangan;
  const w = p.kontrak?.penawaran;
  const jangka = p.kontrak?.nd?.jangkaHari ?? 0;
  const [nomor, setNomor] = useState(w?.nomor ?? "");
  const surat = useDokumen(p, 3, {}, { penawaran: w?.tanggal }).isian("penawaran");
  const tgl = surat.tanggal;
  const [hari, setHari] = useState(String(w?.hari ?? jangka));
  const [harga, setHarga] = useState<string[]>(() => p.item.map((x) => String(x.hargaTawar ?? x.hargaHps)));
  const [diubah, setDiubah] = useState(false);
  const tawar = hitungTotal(p.item.map((x, i) => ({ jumlah: x.jumlah, hargaHps: x.hargaHps, harga: Number(harga[i]) || 0 })), "harga", p.ppn);
  const hps = totalHps(p);
  const lebih = tawar.total > hps.total;
  const ganda = nomorGanda({ penawaran: nomor.trim() }, nomorDipakai, p.tahun, p)[0]?.pesan;

  const simpan = async () => {
    if (nomor.trim().length < 3) return toast("Isi nomor surat penawaran");
    if (ganda) return toast(ganda);
    const salah = urutanSalah([["Tanggal surat penawaran", tgl, u?.tanggal ?? "", "tanggal undangan"]]);
    if (salah) return toast(salah);
    if (u?.masukTanggal && tgl > u.masukTanggal) return toast(`Tanggal surat penawaran melewati batas pemasukan (${tanggal(u.masukTanggal)})`);
    if (!(Number(hari) >= 1) || Number(hari) > jangka) return toast(`Waktu pelaksanaan yang ditawarkan 1–${jangka} hari kalender`);
    const i = p.item.findIndex((x, k) => !x.judul && !(Number(harga[k]) > 0));
    if (i >= 0) return toast(`Isi harga satuan penawaran barang/jasa ${p.item[i].uraian}`);
    if (lebih) return toast("Total penawaran melebihi HPS");
    const r = await simpanTahapKontrak(p.id, 3, { nomor: nomor.trim(), tanggal: tgl, hari: Number(hari), harga: harga.map(Number) });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: penawaran dicatat · lanjut evaluasi & negosiasi` : pesanDiubah(p, r, "penawaran"));
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      jaga={diubah}
      title={baru ? "Catat Penawaran Penyedia" : `Ubah Penawaran ${p.id}`}
      description="Surat penawaran beserta daftar kuantitas & harga dari penyedia. Total penawaran tidak boleh melebihi HPS; waktu pelaksanaan tidak boleh melebihi jangka waktu paket."
      submitLabel={baru ? "Simpan Penawaran" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={lebih}
    >
      <IsianSurat
        dok="Surat Penawaran"
        {...surat}
        min={u?.tanggal}
        max={u?.masukTanggal}
        nomor={nomor}
        onNomor={setNomor}
        kembar={ganda}
        contoh="SP-NO.027/CV.SA/SURVEY-MASYARAKAT/X/2026"
        catatan={`Nomor dari penyedia${u?.masukTanggal ? `; suratnya paling lambat ${tanggal(u.masukTanggal)}` : ""}.`}
      />
      <Hari label="Waktu pelaksanaan ditawarkan (hari)" value={hari} onChange={setHari} catatan={`Paling lama ${jangka} hari kalender (jangka waktu paket)`} />
      <TabelBeli
        item={p.item}
        harga={harga}
        onHarga={(h) => {
          setHarga(h);
          setDiubah(true);
        }}
        ppn={p.ppn}
        totalHps={hps.total}
        onInfo={toast}
        judul="Harga satuan sesuai surat penawaran"
        labelTotal="TOTAL PENAWARAN"
        petunjuk="sesuai surat penawaran (bawaan: harga HPS)"
      />
      {!baru && <CatatanUbah p={p} harga={p.tahap >= 4 ? "Harga negosiasi" : undefined} />}
      {lebih && <p className="full unggah-galat">Total penawaran {rupiah(tawar.total)} melebihi HPS {rupiah(hps.total)}.</p>}
    </Modal>
  );
}

/* =====================================================================
   Tahap 4 — Evaluasi, klarifikasi & negosiasi, BAHPL (Pejabat Pengadaan)
   ===================================================================== */
function FormEvaluasi({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { simpanTahapKontrak, toast } = useStore();
  const baru = p.tahap === 3;
  const e0 = p.kontrak?.evaluasi;
  const minimal = p.kontrak?.penawaran?.tanggal ?? "";
  const tgl0 = e0 ? tanggalEvaluasi(e0) : undefined;
  const dok = useDokumen(
    p,
    4,
    { bapp: e0?.bappNomor, baep: e0?.baepNomor, baktn: e0?.baktnNomor, bahpl: e0?.bahplNomor },
    // tanggal pembukaan sudah diisi di jadwal undangan
    { bapp: tgl0?.bapp ?? p.kontrak?.undangan?.bukaTanggal, baep: tgl0?.baep, baktn: tgl0?.baktn, bahpl: tgl0?.bahpl },
  );
  const [jam, setJam] = useState(e0?.jam ?? "13.00");
  const [ada, setAda] = useState<boolean[]>(() => (e0?.ada?.length === 6 ? e0.ada : ADA_BAWAAN));
  const [memenuhi, setMemenuhi] = useState(e0?.memenuhi ?? false);
  const [harga, setHarga] = useState<string[]>(() => p.item.map((x) => String((e0 ? x.harga : undefined) ?? x.hargaTawar ?? x.hargaHps)));
  const [diubah, setDiubah] = useState(false);
  const tawar = totalTawar(p);
  const nego = hitungTotal(p.item.map((x, i) => ({ jumlah: x.jumlah, hargaHps: x.hargaHps, harga: Number(harga[i]) || 0 })), "harga", p.ppn);
  const lebih = nego.total > tawar.total;

  const simpan = async () => {
    const kurang = [jam.trim().length < 3 && "jam pembukaan"].filter(Boolean);
    if (kurang.length) return toast(`Lengkapi ${kurang.join(", ")}`);
    const salah =
      urutanSalah([
        ["Tanggal BA Pembukaan", dok.tgl("bapp"), minimal, "tanggal surat penawaran"],
        ["Tanggal BA Evaluasi", dok.tgl("baep"), dok.tgl("bapp"), "tanggal BA Pembukaan"],
        ["Tanggal BA Klarifikasi & Negosiasi", dok.tgl("baktn"), dok.tgl("baep"), "tanggal BA Evaluasi"],
        ["Tanggal BAHPL", dok.tgl("bahpl"), dok.tgl("baktn"), "tanggal BA Klarifikasi & Negosiasi"],
      ]) ?? dok.salah({ bapp: "BA Pembukaan", baep: "BA Evaluasi", baktn: "BA Klarifikasi & Negosiasi", bahpl: "BAHPL" });
    if (salah) return toast(salah);
    if (!memenuhi) return toast("Centang pernyataan bahwa penawaran memenuhi persyaratan (bila tidak, batalkan penawaran dan undang penyedia lain)");
    const i = p.item.findIndex((x, k) => !x.judul && !(Number(harga[k]) > 0));
    if (i >= 0) return toast(`Isi harga satuan negosiasi barang/jasa ${p.item[i].uraian}`);
    if (lebih) return toast("Total hasil negosiasi melebihi penawaran");
    const r = await simpanTahapKontrak(p.id, 4, {
      tanggal: dok.tgl("bapp"),
      jam: jam.trim(),
      bappNomor: dok.no("bapp"),
      baepNomor: dok.no("baep"),
      baepTanggal: dok.tgl("baep"),
      baktnNomor: dok.no("baktn"),
      baktnTanggal: dok.tgl("baktn"),
      bahplNomor: dok.no("bahpl"),
      bahplTanggal: dok.tgl("bahpl"),
      ada,
      memenuhi,
      harga: harga.map(Number),
    });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: BAHPL terbit · berikutnya SPK` : pesanDiubah(p, r, "evaluasi & negosiasi"));
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      jaga={diubah}
      title={baru ? "Evaluasi, Negosiasi & BAHPL" : `Ubah Evaluasi ${p.id}`}
      description="BA Pembukaan Penawaran, BA Evaluasi, BA Klarifikasi Teknis & Negosiasi Harga, dan BAHPL. Harga hasil negosiasi tidak boleh melebihi penawaran."
      submitLabel={baru ? "Terbitkan BAHPL" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={lebih}
    >
      <Ringkas p={p} nilai={tawar.total} label="Nilai penawaran" />
      {dok.kolom("bapp", "BA Pembukaan", minimal)}
      {dok.kolom("baep", "BA Evaluasi", dok.tgl("bapp") || minimal)}
      {dok.kolom("baktn", "BA Klarifikasi & Negosiasi", dok.tgl("baep") || minimal)}
      {dok.kolom("bahpl", "BAHPL", dok.tgl("baktn") || minimal)}
      <Teks label="Jam pembukaan (WITA)" value={jam} onChange={setJam} placeholder="13.00" />
      <fieldset className="full cek-grup">
        <legend>Kelengkapan dokumen penawaran (dicetak di BA Pembukaan)</legend>
        {KELENGKAPAN_PENAWARAN.map((nama, i) => (
          <label key={nama} className="cek-baris">
            <input type="checkbox" checked={ada[i]} onChange={(e) => setAda((xs) => xs.map((v, j) => (j === i ? e.target.checked : v)))} />
            {nama}
          </label>
        ))}
      </fieldset>
      <label className="full cek-baris">
        <input type="checkbox" checked={memenuhi} onChange={(e) => setMemenuhi(e.target.checked)} />
        Penawaran memenuhi persyaratan administrasi, teknis, kewajaran harga, dan kualifikasi (dicetak di BA Evaluasi)
      </label>
      <TabelBeli
        item={p.item}
        harga={harga}
        onHarga={(h) => {
          setHarga(h);
          setDiubah(true);
        }}
        ppn={p.ppn}
        totalHps={tawar.total}
        onInfo={toast}
        judul="Harga satuan hasil klarifikasi & negosiasi"
        acuan={{ label: "Penawaran (Rp)", harga: p.item.map((x) => x.hargaTawar ?? x.hargaHps), nama: "penawaran" }}
        labelTotal="TOTAL NEGOSIASI"
        labelBanding="TOTAL PENAWARAN"
        petunjuk="hasil negosiasi (bawaan: harga penawaran)"
      />
      {!baru && <CatatanUbah p={p} />}
      {lebih && <p className="full unggah-galat">Total negosiasi {rupiah(nego.total)} melebihi penawaran {rupiah(tawar.total)}.</p>}
    </Modal>
  );
}

/* =====================================================================
   Tahap 5 — SPK & Surat Pesanan (PPK)
   ===================================================================== */
function FormSpk({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { simpanTahapKontrak, toast } = useStore();
  const baru = p.tahap === 4;
  const s = p.kontrak?.spk;
  const minimal = tanggalEvaluasi(p.kontrak?.evaluasi).bahpl;
  const jangka = p.kontrak?.nd?.jangkaHari ?? 0;
  // tanggal SPK sudah direncanakan di jadwal undangan
  const dok = useDokumen(p, 5, { spk: s?.nomor, sp: s?.spNomor }, { spk: s?.tanggal ?? p.kontrak?.undangan?.spkTanggal, sp: s?.spTanggal });
  const tgl = dok.tgl("spk");
  const spTgl = dok.tgl("sp");
  const selesai = tanggalSelesai(spTgl, jangka);

  const simpan = async () => {
    const salah = urutanSalah([
      ["Tanggal SPK", tgl, minimal, "tanggal BAHPL"],
      ["Tanggal surat pesanan", spTgl, tgl, "tanggal SPK"],
    ]) ?? dok.salah({ spk: "SPK", sp: "surat pesanan" });
    if (salah) return toast(salah);
    const r = await simpanTahapKontrak(p.id, 5, { nomor: dok.no("spk"), tanggal: tgl, spNomor: dok.no("sp"), spTanggal: spTgl });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: SPK terbit · pekerjaan selesai paling lambat ${tanggal(selesai)}` : pesanDiubah(p, r, "SPK"));
    onClose();
  };

  return (
    <Modal
      title={baru ? "Terbitkan SPK & Surat Pesanan" : `Ubah SPK ${p.id}`}
      description={`Surat Perintah Kerja dan Surat Pesanan kepada penyedia sesuai BAHPL. Pekerjaan ${jangka} hari kalender dihitung sejak tanggal surat pesanan.`}
      submitLabel={baru ? "Terbitkan SPK" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Ringkas p={p} nilai={totalNego(p).total} label="Nilai SPK" />
      {dok.kolom("spk", "SPK", minimal)}
      {dok.kolom("sp", "Surat Pesanan", tgl || minimal)}
      <p className="full peringatan-isian netral">
        Pelaksanaan {jangka} hari kalender{spTgl ? <>: {tanggal(spTgl)} s.d. <b>{tanggal(selesai)}</b></> : " sejak tanggal surat pesanan"}. Keterlambatan dikenakan denda 1‰ per hari dari nilai SPK tanpa PPN.
      </p>
      {!baru && <CatatanUbah p={p} />}
    </Modal>
  );
}

/* =====================================================================
   Tahap 6 — Pemeriksaan & serah terima (PPK)
   ===================================================================== */
function FormSerahTerima({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { simpanTahapKontrak, toast } = useStore();
  const baru = p.tahap === 5;
  const t = p.kontrak?.terima;
  const minimal = p.kontrak?.spk?.spTanggal ?? "";
  const selesai = p.kontrak?.spk?.selesai ?? "";
  const [terlambat, setTerlambat] = useState(() => paketTerlambat(p));
  const dok = useDokumen(p, 6, { bap: t?.bapNomor, bast: t?.bastNomor, bsthp: t?.bsthpNomor }, { bap: t?.bapTanggal, bast: t?.bastTanggal, bsthp: t?.bsthpTanggal }, terlambat);
  const bapTgl = dok.tgl("bap");
  const bastTgl = dok.tgl("bast");
  const bsthpTgl = dok.tgl("bsthp");
  const [centang, setCentang] = useState(t?.centang ?? true);
  const telat = dendaTerlambat(p, bastTgl);
  const lewat = terlambat
    ? bastTgl && !telat.hari
      ? `Tanggal BAST (${tanggal(bastTgl)}) masih dalam masa kontrak (s.d. ${tanggal(selesai)})`
      : null
    : lewatKontrak(p, [["Tanggal BA pemeriksaan", bapTgl], ["Tanggal BAST", bastTgl], ["Tanggal BAPHP", bsthpTgl]]);

  const simpan = async () => {
    const salah = urutanSalah([
      ["Tanggal BA pemeriksaan", bapTgl, minimal, "tanggal surat pesanan"],
      ["Tanggal BAST", bastTgl, bapTgl, "tanggal BA pemeriksaan"],
      ["Tanggal BAPHP", bsthpTgl, bastTgl, "tanggal BAST"],
    ]) ?? lewat ?? dok.salah({ bap: "BA pemeriksaan", bast: "BAST", bsthp: "BAPHP" });
    if (salah) return toast(salah);
    const r = await simpanTahapKontrak(p.id, 6, {
      bapNomor: dok.no("bap"),
      bapTanggal: bapTgl,
      centang,
      bastNomor: dok.no("bast"),
      bastTanggal: bastTgl,
      bsthpNomor: dok.no("bsthp"),
      bsthpTanggal: bsthpTgl,
      terlambat,
    });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru ? `${p.id}: serah terima dicatat · lanjut dokumen pembayaran` : pesanDiubah(p, r, "serah terima"));
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      title={baru ? "Pemeriksaan & Serah Terima" : `Ubah Serah Terima ${p.id}`}
      description="BA Pemeriksaan Barang, BAST antara PPK dan penyedia, lalu BAPHP (serah terima hasil pekerjaan dari PPK kepada KPA)."
      submitLabel={baru ? "Simpan Serah Terima" : labelUbah(p)}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Ringkas p={p} nilai={totalNego(p).total} label="Nilai SPK" />
      <label className="full cek-baris">
        <input
          type="checkbox"
          checked={terlambat}
          onChange={(e) => {
            setTerlambat(e.target.checked);
            if (!e.target.checked) dok.tepatWaktu();
          }}
        />
        Terlambat: barang/pekerjaan diserahkan setelah hari terakhir kontrak ({tanggal(selesai)}). Isi tanggal yang sebenarnya.
      </label>
      {dok.kolom("bap", "BA Pemeriksaan", minimal, terlambat ? "" : selesai)}
      <label className="full cek-baris">
        <input type="checkbox" checked={centang} onChange={(e) => setCentang(e.target.checked)} />
        Tanda √ otomatis di Lampiran BA Pemeriksaan (Memenuhi) dan Lampiran BAST (Keterangan). Kosongkan bila diisi tangan.
      </label>
      {dok.kolom("bast", "BAST", bapTgl || minimal, terlambat ? "" : selesai)}
      {dok.kolom("bsthp", "BAPHP", bastTgl || minimal, terlambat ? "" : selesai)}
      {lewat ? (
        <p className="full unggah-galat">
          {lewat}, jadi belum bisa disimpan. {terlambat ? "Isi tanggal serah terima yang sebenarnya, atau matikan pilihan Terlambat." : "Bila memang terlambat, nyalakan pilihan Terlambat."}
        </p>
      ) : telat.hari > 0 ? (
        <p className="full peringatan-isian">
          BAST terlambat {telat.hari} hari: denda <b>{rupiah(telat.denda)}</b> (1‰ per hari dari nilai SPK tanpa PPN) dicetak di BA Pembayaran dan disetor ke kas negara.
        </p>
      ) : (
        <p className="full peringatan-isian netral">Hari terakhir kontrak {tanggal(selesai)}. Tanggalnya boleh lebih awal, tetapi tidak boleh melewatinya.</p>
      )}
      {!baru && <CatatanUbah p={p} />}
      <TabelLampiran judul="Barang/jasa yang diserahterimakan" item={p.item} harga="beli" ppn={p.ppn} centang={centang} onInfo={toast} />
    </Modal>
  );
}

/* =====================================================================
   Tahap 7 — Dokumen pembayaran (PPK) → Daftar Pencairan
   ===================================================================== */
function FormPembayaran({ p, onClose, onAturDipa }: { p: Paket; onClose: () => void; onAturDipa: () => void }) {
  const { nomorDipakai, referensi, pengaturanDokumen, boleh, simpanTahapKontrak, toast } = useStore();
  const baru = p.tahap === 6;
  const b = p.kontrak?.bayar;
  const minimal = p.kontrak?.terima?.bastTanggal ?? "";
  // serah terima yang terlambat: dokumen pembayarannya tidak dibatasi hari terakhir kontrak
  const selesai = paketTerlambat(p) ? "" : (p.kontrak?.spk?.selesai ?? "");
  // surat permohonan yang tersimpan tanpa tanggal tetap tanpa tanggal
  const dok = useDokumen(p, 7, { bayar: b?.bapNomor, kw: b?.kwNomor }, { mohon: b && (b.mohonTanggal ?? ""), bayar: b?.bapTanggal, kw: b?.kwTanggal });
  const kwTgl = dok.tgl("kw");
  const bapTgl = dok.tgl("bayar");
  const [mohonNomor, setMohonNomor] = useState(b?.mohonNomor ?? "");
  const mohonTgl = dok.tgl("mohon");
  const mohonGanda = nomorGanda({ mohon: mohonNomor.trim() }, nomorDipakai, p.tahun, p)[0]?.pesan;
  const penyedia = dataPenyedia(referensi.penyedia.find((x) => x.id === p.penyediaId));
  const kurangPeny = kurangPenyedia(penyedia);
  const dipa = pengaturanDokumen.find((x) => x.tahun === p.tahun && x.dipaNomor && x.kpaNama);
  const nilai = totalNego(p).total;
  const telat = p.kontrak?.terima ? dendaTerlambat(p, p.kontrak.terima.bastTanggal) : { hari: 0, denda: 0 };

  const simpan = async () => {
    const salah = urutanSalah([
      ...(mohonTgl ? ([["Tanggal permohonan pembayaran", mohonTgl, minimal, "tanggal BAST"]] as [string, string, string, string][]) : []),
      ["Tanggal BA pembayaran", bapTgl, mohonTgl || minimal, mohonTgl ? "tanggal permohonan pembayaran" : "tanggal BAST"],
      ["Tanggal kuitansi", kwTgl, minimal, "tanggal BAST"],
    ]) ?? (selesai ? lewatKontrak(p, [["Tanggal permohonan pembayaran", mohonTgl], ["Tanggal BA pembayaran", bapTgl], ["Tanggal kuitansi", kwTgl]]) : null) ?? dok.salah({ bayar: "BA pembayaran", kw: "kuitansi" });
    if (salah) return toast(salah);
    if (mohonNomor.trim() && mohonNomor.trim().length < 3) return toast("Isi nomor permohonan pembayaran minimal 3 karakter, atau kosongkan");
    if (mohonGanda) return toast(mohonGanda);
    const r = await simpanTahapKontrak(p.id, 7, {
      mohonNomor: mohonNomor.trim(),
      mohonTanggal: mohonTgl,
      kwNomor: dok.no("kw"),
      kwTanggal: kwTgl,
      bapNomor: dok.no("bayar"),
      bapTanggal: bapTgl,
    });
    if (!r) return;
    if (!baru && r.berubah === 0) return toast("Belum ada perubahan untuk disimpan");
    toast(baru || p.validasi?.kembali ? `${p.id}: ${baru ? "dokumen pembayaran terbit" : "diajukan ulang"} · menunggu validasi ${sebutBagian(sisaValidasi(r.paket))}` : `${p.id}: dokumen pembayaran diperbarui`);
    onClose();
  };

  return (
    <Modal
      lebar="tabel"
      title={baru ? "Dokumen Pembayaran" : `Ubah Dokumen Pembayaran ${p.id}`}
      description={
        baru
          ? `Resume Kontrak, BA Pembayaran, dan Kwitansi. Setelah disimpan, dokumennya menunggu validasi Pejabat Pengadaan dan PPK, lalu masuk ${tujuanBelanja(p.dana)}.`
          : p.pengajuanId
            ? "Perubahan tanggal BA pembayaran ikut diperbarui pada dokumen belanjanya. Data penyedia dan pejabat ikut diperbarui dari data terbaru."
            : "Data penyedia dan pejabat ikut diperbarui dari data terbaru. Dokumen yang diubah Operator Pengadaan harus divalidasi ulang."
      }
      submitLabel={baru ? "Terbitkan & Ajukan Validasi" : p.validasi?.kembali ? "Simpan & Ajukan Ulang" : "Simpan Perubahan"}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={kurangPeny.length > 0 || !dipa}
    >
      <div className="full ringkas">
        <div><span>Pekerjaan</span><b>{p.pekerjaan}</b></div>
        <div><span>Penyedia</span><b>{penyedia?.nama ?? "—"}</b></div>
        <div><span>SPK</span><b className="mono">{p.kontrak?.spk?.nomor}</b></div>
        <div className="total"><span>Nilai SPK</span><b>{rupiah(nilai)}</b></div>
        <small className="terbilang-ringkas">{terbilangRupiah(nilai)}</small>
      </div>
      {!dipa && (
        <p className="full unggah-galat">
          Data KPA & DIPA TA {p.tahun} belum diisi.{" "}
          {boleh("referensi.kelola") ? (
            <button type="button" className="tautan" onClick={onAturDipa}>
              Isi sekarang
            </button>
          ) : (
            "Minta Administrator mengisinya di Referensi → KPA & DIPA."
          )}
        </p>
      )}
      {kurangPeny.length > 0 && <p className="full unggah-galat">Data penyedia belum lengkap ({kurangPeny.join(", ")}). Lengkapi lewat Ubah Undangan atau di Referensi.</p>}
      {telat.hari > 0 && (
        <p className="full peringatan-isian">
          Pekerjaan terlambat {telat.hari} hari: denda {rupiah(telat.denda)} (1‰ per hari dari nilai SPK tanpa PPN) dipotong saat pembayaran / disetor ke kas negara.
        </p>
      )}
      <IsianSurat
        dok="Permohonan Pembayaran"
        {...dok.isian("mohon")}
        min={minimal}
        max={(dok.isian("bayar").bawaan === bapTgl ? selesai : bapTgl) || undefined}
        nomor={mohonNomor}
        onNomor={setMohonNomor}
        kembar={mohonGanda}
        contoh="nomor dari penyedia"
        catatan="Surat dari penyedia; nomornya dicetak di BA Pembayaran. Boleh dikosongkan: tercetak titik-titik untuk ditulis tangan."
      />
      {dok.kolom("bayar", "BA Pembayaran", mohonTgl || minimal, selesai)}
      {dok.kolom("kw", "Kuitansi", minimal, selesai)}
      {selesai && <p className="full peringatan-isian netral">Hari terakhir kontrak {tanggal(selesai)}. Tanggal dokumen pembayaran tidak boleh melewatinya.</p>}
    </Modal>
  );
}

/* =====================================================================
   Batalkan tahap terakhir & hapus paket
   ===================================================================== */
function FormBatal({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { batalTahapPaket, toast } = useStore();
  const [alasan, setAlasan] = useState("");
  const nama = TAHAP_KONTRAK[p.tahap - 1].nama;
  const kembali = TAHAP_KONTRAK[p.tahap - 2]?.nama;
  return (
    <Modal
      title={`Batalkan ${nama}?`}
      description={
        p.pengajuanId
          ? `Dokumen belanja ${p.pengajuanId} dikeluarkan dari ${tujuanBelanja(p.dana)}. Isian dokumen pembayaran tetap tersimpan sehingga bisa diperbaiki lalu diterbitkan ulang.`
          : `Kontrak kembali ke tahap ${kembali} sehingga tahap itu bisa diperbaiki. Isian ${nama.toLowerCase()} tetap tersimpan untuk diterbitkan ulang.`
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
        <textarea rows={2} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Nomor SPK salah ketik" />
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
