"use client";

/**
 * Modul Belanja — pintu masuk semua kegiatan (Belanja → Pajak → Pencairan → Pengesahan), dua tabel per sumber dana:
 *   Pengadaan (Kwitansi & SPK), dan Honor, Gaji, Remunerasi, Perjadin & Invoice (components/TabelLangsung.tsx, izin belanja.langsung).
 * Menu Kwitansi & Kontrak disembunyikan sejak v113 (MODUL_DISEMBUNYIKAN di lib/akses.ts), jadi semua yang dibutuhkan alurnya harus ada di sini.
 * Tabel Pengadaan (sejak v85: satu baris untuk satu kegiatan):
 *  1. Baris isian (components/BarisBelanja.tsx): Kwitansi terbit sekaligus begitu HPS diunggah; SPK disimpan dalam tiga tahap
 *     (Persiapan, Pelaksanaan, Pembayaran) dan bisa dilanjutkan kapan saja dari tabelnya (components/TahapSpk.tsx).
 *  2. Menunggu HPS: baris yang sudah disimpan tetapi HPS-nya menyusul.
 *  3. Tabel semua paket satu sumber dana: posisinya di alur dan tindakan berikutnya, memakai jendela, form, dan hak akses kedua
 *     menu itu (useJendelaKwitansi & useJendelaKontrak).
 *
 * Kwitansi & SPK divalidasi Pejabat Pengadaan & PPK sebelum masuk menu Validasi. Yang sudah maju hanya kembali ke sini lewat pengajuan
 * perubahan (components/Perubahan.tsx).
 */
import { useMemo, useState } from "react";
import BarisIsian, { MenungguHps } from "@/components/BarisBelanja";
import Icon from "@/components/Icon";
import { AKSI_TAHAP, useHakKontrak, useJendelaKontrak } from "@/components/modules/Kontrak";
import { FormDataPejabat, useHakPaket, useJendelaKwitansi } from "@/components/modules/Pengadaan";
import FormBelanja from "@/components/FormBelanja";
import { TabelPerubahan, TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import TabelLangsung from "@/components/TabelLangsung";
import { LanjutanSpk } from "@/components/TahapSpk";
import { TandaMakBelumAda } from "@/components/TandaMak";
import { useMakBelumAda } from "@/components/usePokTahun";
import TombolUnduhRekap from "@/components/UnduhRekap";
import { BarValidasi, KepalaCentang, SelCentang, StatusValidasi, useCentangValidasi } from "@/components/ValidasiPaket";
import {
  Badge,
  DiTabelLain,
  EmptyRow,
  PageHead,
  Paginasi,
  PilihDana,
  Saring,
  SearchBox,
  Status,
  TONE_BELANJA,
  TabelLihatSaja,
  useHalaman,
  type Tone,
} from "@/components/ui";
import { adalahOperator, adalahPp, adalahPpk, cairOtomatis, diTahun, menungguDi, sebutSetor, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat, tanggal } from "@/lib/format";
import { NAMA_POSISI, TAHAP, TAHAP_KONTRAK, dataPejabat, dokumenTahap, kurangPejabat, nilaiPaket, posisiPaket, type Posisi } from "@/lib/pengadaan";
import { kelompokSpk, sampaiTahap, type BarisBelanja, type KetikanDokumen } from "@/lib/satuBaris";
import type { Kegiatan, Paket, TahapKontrak, TahapPaket } from "@/lib/types";

type FilterAlur = "Semua" | Paket["alur"];
type Tabel = "pengadaan" | "langsung";

const daftarTahap = (p: Paket) => (p.alur === "Kontrak" ? TAHAP_KONTRAK : TAHAP);
const NAMA_ALUR: Record<Paket["alur"], string> = { Kwitansi: "Kwitansi", Kontrak: "SPK" };

export default function Belanja() {
  const {
    paket: semuaPaket,
    kegiatan,
    penggunaAktif,
    referensi,
    infoPengguna,
    namaUnit,
    danaAktif: dana,
    pilihDana,
    tahunAktif: tahun,
    pilihTahun,
    pengaturanDokumen,
    pengguna,
    boleh,
  } = useStore();
  const hakKw = useHakPaket();
  const hakKo = useHakKontrak();
  const makBelumAda = useMakBelumAda(tahun);
  const [posisi, setPosisi] = useState<Posisi | "Semua">("Semua");
  const [alur, setAlur] = useState<FilterAlur>("Semua");
  const [saya, setSaya] = useState<"Semua" | "Saya">("Semua");
  const [cari, setCari] = useState("");
  const bisaLangsung = boleh("belanja.langsung");
  /** kedua bendahara & Operator Pencairan tidak mengerjakan pengadaan: tanpa tab, langsung ke tabel yang mereka catat */
  const hanyaLangsung = bisaLangsung && !hakKw.bisaPpk && !hakKw.bisaPp;
  /** Operator Pengadaan tidak mencatat honor dkk.: tanpa tab, langsung ke tabel Pengadaan */
  const hanyaPengadaan = adalahOperator(penggunaAktif.peran);
  const [tabDipilih, setTabel] = useState<Tabel>("pengadaan");
  const tabel: Tabel = hanyaLangsung ? "langsung" : hanyaPengadaan ? "pengadaan" : tabDipilih;
  const [catat, setCatat] = useState(false);
  /** baris isian: `ke` bertambah supaya barisnya kosong lagi setelah disimpan */
  const [isian, setIsian] = useState<{ ke: number; unit: string; baris?: BarisBelanja; lanjut?: { id: string; bawaan?: KetikanDokumen } }>({ ke: 0, unit: "" });
  const [terbit, setTerbit] = useState<Paket | null>(null);
  /** form data penanda tangan akun sendiri (PPK & Pejabat Pengadaan) */
  const [dataSaya, setDataSaya] = useState(false);
  const semuaPosisi = () => setPosisi("Semua");
  const kw = useJendelaKwitansi(semuaPosisi);
  const ko = useJendelaKontrak(semuaPosisi);

  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const lihatSaja = hakKw.danaSaya !== null && hakKw.danaSaya !== dana;
  const bisaBuat = hakKw.bisaPpk && !lihatSaja;
  /** satu baris mengisi bagian PPK dan Pejabat Pengadaan sekaligus */
  const bisaBaris = bisaBuat && hakKw.bisaPp;

  // Data yang dicetak di dokumen: penanda tangan akun sendiri, dan KPA & DIPA tahun anggaran terpilih
  const pejabatSaya = adalahPpk(penggunaAktif.peran) || adalahPp(penggunaAktif.peran);
  const kurangSaya = pejabatSaya ? kurangPejabat(dataPejabat(pengguna.find((u) => u.id === penggunaAktif.id) ?? penggunaAktif), adalahPpk(penggunaAktif.peran)) : [];
  const dipaAda = pengaturanDokumen.some((x) => x.tahun === tahun && x.dipaNomor && x.kpaNama);
  const bisaAturDipa = boleh("referensi.kelola");

  const paket = useMemo(() => semuaPaket.filter((p) => p.tahun === tahun), [semuaPaket, tahun]);
  const paketDana = useMemo(() => paket.filter((p) => p.dana === dana), [paket, dana]);
  const belanjaDari = useMemo(() => {
    const peta = new Map(kegiatan.map((k) => [k.id, k]));
    return (p: Paket) => (p.pengajuanId ? peta.get(p.pengajuanId) : undefined);
  }, [kegiatan]);
  const namaPenyedia = (p: Paket) => p.arsip?.penyedia?.nama ?? referensi.penyedia.find((x) => x.id === p.penyediaId)?.nama;

  /** SPK yang Persiapannya sudah tersimpan dilanjutkan di baris isian; yang masih di tengah Persiapan lewat form per tahap */
  const diBarisIsian = (p: Paket) => bisaBaris && p.alur === "Kontrak" && p.tahap >= 4 && !p.pengajuanId;
  const bisaLanjut = (p: Paket) => diBarisIsian(p) && p.tahap < sampaiTahap("Kontrak", p.tahun, pengaturanDokumen);
  /** ada tahap tersimpan yang boleh diubah pengguna ini */
  const bisaUbah = (p: Paket) =>
    p.alur === "Kontrak"
      ? TAHAP_KONTRAK.some(({ tahap }) => tahap <= p.tahap && hakKo.bisaIsi(p, tahap as TahapKontrak))
      : hakKw.ubahNd(p) || hakKw.ubahSp(p) || hakKw.ubahNota(p) || hakKw.ubahKw(p);
  const keBarisIsian = () => document.querySelector(".baris-isian")?.scrollIntoView({ behavior: "smooth", block: "center" });
  const bukaLanjutan = (p: Paket, bawaan?: KetikanDokumen) => {
    setTerbit(null);
    setIsian((v) => ({ ke: v.ke + 1, unit: p.unit, lanjut: { id: p.id, bawaan } }));
    keBarisIsian();
  };
  const dilanjutkan = isian.lanjut && paketDana.find((p) => p.id === isian.lanjut?.id && diBarisIsian(p));

  /** Tindakan berikutnya yang menjadi tugas pengguna ini, dengan form yang sama seperti di menunya */
  const berikut = (p: Paket): { label: string; buka: () => void } | null => {
    if (p.alur === "Kontrak") {
      const t = hakKo.berikut(p);
      if (t && bisaLanjut(p)) return { label: `Isi ${kelompokSpk(t).nama}`, buka: () => bukaLanjutan(p) };
      return t && { label: AKSI_TAHAP[t], buka: () => ko.bukaForm({ jenis: "tahap", id: p.id, tahap: t }) };
    }
    const b = hakKw.berikut(p);
    return b && { label: b.label, buka: () => kw.bukaForm(b.jenis, p.id) };
  };
  const periksa = (p: Paket) => hakKw.periksa(p); // aturan validasi & perbaikan sama untuk kedua alur
  const tugas = (p: Paket) => berikut(p) !== null || periksa(p) !== null;
  const rincian = (p: Paket) => (p.alur === "Kontrak" ? ko : kw).rincian(p.id);
  /** SPK diubah di baris isian; Kwitansi dan paket peran lain lewat tombol Ubah di tiap tahap rinciannya */
  const ubah = (p: Paket) => (diBarisIsian(p) ? bukaLanjutan(p) : rincian(p));
  const cetak = (p: Paket) => (p.alur === "Kontrak" ? ko.cetak(p.id, p.tahap as TahapKontrak) : kw.cetak(p.id, dokumenTahap(p.tahap as TahapPaket)));

  const q = cari.trim().toLowerCase();
  const cocok = (p: Paket) =>
    (alur === "Semua" || p.alur === alur) &&
    (saya === "Semua" || tugas(p)) &&
    (!q ||
      [
        p.id,
        p.pekerjaan,
        p.mak,
        p.nd.nomor,
        p.sp?.nomor,
        p.kwitansi?.nomor,
        p.kontrak?.undangan?.nomor,
        p.kontrak?.spk?.nomor,
        p.pengajuanId,
        namaPenyedia(p),
        namaUnit(p.unit),
        infoPengguna(p.ppkId).nama,
        p.ppId ? infoPengguna(p.ppId).nama : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q));
  const tersaring = paketDana.filter(cocok);
  const diPosisi = (x: Posisi) => tersaring.filter((p) => posisiPaket(p, belanjaDari(p)) === x);
  const terlihat = posisi === "Semua" ? tersaring : diPosisi(posisi);
  // yang menunggu validasi atau perbaikan dari pengguna ini di urutan teratas
  const baris = [...terlihat.filter((p) => periksa(p)), ...terlihat.filter((p) => !periksa(p))];
  const hal = useHalaman(baris);
  // centang hanya untuk baris yang tampil di halaman ini, jadi tidak ada paket tersembunyi yang ikut divalidasi
  const centang = useCentangValidasi(hal.tampil);
  const pakaiCentang = centang.siap.length > 0;
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const gantiDana = (d: Dana) => {
    pilihDana(d);
    // posisi "Menunggu pencairan" tidak ada di tabel RM (dicairkan otomatis)
    if (cairOtomatis(d) && posisi === "Belum dicairkan") semuaPosisi();
    hal.awal();
  };

  const barisBaru = (unit = isian.unit, baris?: BarisBelanja) => setIsian((v) => ({ ke: v.ke + 1, unit, baris }));
  const setelahTerbit = (p: Paket, bawaan?: KetikanDokumen) => {
    if (bisaLanjut(p)) bukaLanjutan(p, bawaan);
    else {
      barisBaru(p.unit);
      setTerbit(p);
    }
    setPosisi("Semua");
    setAlur("Semua");
    setSaya("Semua");
    setCari("");
    hal.awal();
    // paket tampil di tabel tahun anggarannya
    if (p.tahun !== tahun) pilihTahun(p.tahun);
  };

  /** keadaan terbaru paket di pemberitahuan (bisa sudah divalidasi) */
  const paketTerbit = terbit && semuaPaket.find((p) => p.id === terbit.id);
  const adaFilter = alur !== "Semua" || saya !== "Semua" || cari !== "";
  const cocokLain = adaFilter ? paket.filter((p) => p.dana === lain && cocok(p)).length : 0;
  // Tahun lain: hasil pencarian, paket yang menunggu tindakan saya, atau semua paket bila tahun ini masih kosong
  const paketLain = semuaPaket.filter((p) => p.tahun !== tahun);
  const tugasLain = paketLain.filter(tugas);
  const tahunLain = adaFilter
    ? { xs: paketLain.filter(cocok), satuan: "paket yang cocok" }
    : tugasLain.length
      ? { xs: tugasLain, satuan: "paket yang perlu tindakan Anda" }
      : { xs: paket.length === 0 ? paketLain : [], satuan: "paket" };
  const nilai = (xs: Paket[]) => xs.reduce((s, p) => s + nilaiPaket(p), 0);
  /** kegiatan tabel kedua: yang dicatat tanpa paket pengadaan */
  const langsung = kegiatan.filter((k) => !k.paketId && diTahun(k.tanggal, tahun));
  const nilaiLangsung = (xs: Kegiatan[]) => xs.reduce((s, k) => s + k.nilai, 0);
  const infoDana = (d: Dana) => {
    const xs = hanyaLangsung ? [] : paket.filter((p) => p.dana === d);
    const ys = hanyaPengadaan ? [] : langsung.filter((k) => k.dana === d);
    return `${xs.length + ys.length} kegiatan · ${rupiahSingkat(nilai(xs) + nilaiLangsung(ys))}`;
  };
  const langsungDana = langsung.filter((k) => k.dana === dana);
  const tugasDana = (d: Dana) => paket.filter((p) => p.dana === d && tugas(p)).length;
  const urutan = (["Dikerjakan", "Validasi", "Menunggu dokumen", "Menunggu pajak", "Belum dicairkan", "Dicairkan", "Disahkan"] as Posisi[]).filter((x) => x !== "Belum dicairkan" || !cairOtomatis(dana));
  const keterangan = bisaBaris
    ? `Baris baru mengikuti tabel yang dibuka (sekarang ${dana}).`
    : hakKw.bisaPpk || hakKw.bisaPp
      ? "Tombol di kolom Aksi hanya muncul untuk tahap yang menjadi bagian Anda."
      : "Anda dapat memantau posisi dan mencetak dokumennya.";

  return (
    <>
      <PageHead
        title="Belanja"
        subtitle={
          bisaBaris
            ? "Isi satu baris untuk satu kegiatan dan upload HPS-nya (boleh menyusul). Kwitansi terbit sekaligus, SPK disimpan dalam tiga tahap."
            : hanyaLangsung
              ? "Catat honorarium, gaji, remunerasi, perjadin & invoice di sini, lalu masuk menu Validasi."
              : "Pintu masuk semua kegiatan beserta posisinya: Kwitansi & SPK, serta honorarium, gaji, remunerasi, perjadin & invoice."
        }
        actions={
          <>
            {pejabatSaya && (
              <button type="button" className="btn soft" onClick={() => setDataSaya(true)}>
                <Icon name="edit" />
                Data penanda tangan
              </button>
            )}
            {bisaBuat && !bisaBaris && (
              <>
                <button type="button" className="btn acc" onClick={() => kw.bukaForm("nd")}>
                  <Icon name="plus" />
                  Buat Kwitansi
                </button>
                <button type="button" className="btn acc" onClick={() => ko.bukaForm({ jenis: "nd" })}>
                  <Icon name="plus" />
                  Buat SPK
                </button>
              </>
            )}
            {bisaLangsung && (
              <button type="button" className={bisaBuat ? "btn soft" : "btn acc"} onClick={() => setCatat(true)}>
                <Icon name="plus" />
                Catat Honor, Gaji, Perjadin &amp; Invoice
              </button>
            )}
            {/* tahun & Download selalu di ujung kanan, sama dengan menu Pencairan & Pengesahan */}
            <PilihTahun onGanti={hal.awal} />
            <TombolUnduhRekap menu="belanja" />
          </>
        }
      />

      {kurangSaya.length > 0 && (
        <p className="peringatan-data" role="status">
          <Icon name="info" />
          <span>Data penanda tangan Anda belum lengkap ({kurangSaya.join(", ")}). Isian ini dicetak di bawah nama Anda pada dokumen Kwitansi dan SPK.</span>
          <button type="button" className="btn soft sm" onClick={() => setDataSaya(true)}>
            Lengkapi
          </button>
        </p>
      )}
      {!dipaAda && (hakKw.bisaPpk || hakKw.bisaPp) && (
        <p className="peringatan-data" role="status">
          <Icon name="info" />
          <span>
            Data KPA & DIPA TA {tahun} belum diisi. Nomor DIPA dan nama KPA dicetak di SPK; tahap Pembayaran SPK belum bisa disimpan sebelum data ini diisi
            {bisaAturDipa ? "." : " (minta Administrator mengisinya di Referensi → KPA & DIPA)."}
          </span>
          {bisaAturDipa && (
            <button type="button" className="btn soft sm" onClick={ko.aturDipa}>
              Isi sekarang
            </button>
          )}
        </p>
      )}

      <PilihDana
        value={dana}
        onChange={gantiDana}
        info={{ RM: infoDana("RM"), BLU: infoDana("BLU") }}
        tugas={hakKw.bisaPpk || hakKw.bisaPp ? { RM: tugasDana("RM"), BLU: tugasDana("BLU") } : undefined}
        milik={hakKw.danaSaya}
      />

      <TabelPerubahan tahap={["Validasi", "Belanja"]} />

      {!hanyaLangsung && !hanyaPengadaan && (
        <div className="tab-tampilan" role="group" aria-label="Tabel belanja">
          <button type="button" className={tabel === "pengadaan" ? "on" : ""} aria-pressed={tabel === "pengadaan"} onClick={() => setTabel("pengadaan")}>
            <Icon name="cart" />
            <span className="tab-teks">
              <b>Pengadaan {dana}</b>
              <small>Kwitansi &amp; SPK · {rupiahSingkat(nilai(paketDana))}</small>
            </span>
            {paketDana.length > 0 && <span className={tabel === "pengadaan" ? "count" : "count netral"}>{paketDana.length}</span>}
          </button>
          <button type="button" className={tabel === "langsung" ? "on" : ""} aria-pressed={tabel === "langsung"} onClick={() => setTabel("langsung")}>
            <Icon name="wallet" />
            <span className="tab-teks">
              <b>Honor, Gaji, Perjadin &amp; Invoice {dana}</b>
              <small>Tanpa pengadaan · {rupiahSingkat(nilaiLangsung(langsungDana))}</small>
            </span>
            {langsungDana.length > 0 && <span className={tabel === "langsung" ? "count" : "count netral"}>{langsungDana.length}</span>}
          </button>
        </div>
      )}
      <p className="note tab-catatan">
        {tabel === "pengadaan"
          ? "Setelah divalidasi Pejabat Pengadaan dan PPK, dokumen aslinya disetor ke keuangan dan divalidasi, lalu Pajak, Pencairan, dan Pengesahan."
          : "Setelah dicatat, dokumen aslinya disetor ke keuangan dan divalidasi, lalu Pajak, Pencairan, dan Pengesahan. Perjadin tidak lewat Pajak."}
      </p>

      {tabel === "langsung" ? (
        <TabelLangsung onPindahDana={gantiDana} />
      ) : (
        <>
      {lihatSaja && hakKw.danaSaya && <TabelLihatSaja dana={dana} milik={hakKw.danaSaya} peran={penggunaAktif.peran} onBuka={gantiDana} />}

      {dilanjutkan ? (
        <LanjutanSpk
          key={isian.ke}
          p={dilanjutkan}
          bawaan={isian.lanjut?.bawaan}
          onSelesai={setelahTerbit}
          onTutup={() => {
            barisBaru();
            // baris isiannya sudah kosong lagi; kembali ke paketnya di tabel
            setTimeout(() => document.querySelector(`[data-paket="${dilanjutkan.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
          }}
          onBarisBaru={() => barisBaru()}
          onUbahNd={() => ko.bukaForm({ jenis: "tahap", id: dilanjutkan.id, tahap: 1 })}
          onRincian={() => rincian(dilanjutkan)}
          onCetak={() => cetak(dilanjutkan)}
        />
      ) : bisaBaris && (
        <BarisIsian
          key={isian.ke}
          dana={dana}
          baris={isian.baris}
          unitAwal={isian.unit}
          onTerbit={setelahTerbit}
          onTersimpan={(unit) => {
            setTerbit(null);
            barisBaru(unit);
          }}
          onBatal={() => barisBaru()}
        />
      )}
      {terbit && (
        <p className="baris-terbit" role="status">
          <Icon name="check" />
          <span>
            <b>
              {NAMA_ALUR[terbit.alur]} {terbit.id}
            </b>{" "}
            {terbit.pekerjaan} · {rupiah(nilaiPaket(terbit))}. {terbit.tahap >= daftarTahap(terbit).length ? "Menunggu validasi Pejabat Pengadaan & PPK." : `Terbit sampai tahap ${terbit.tahap}.`}
          </span>
          {bisaUbah(paketTerbit ?? terbit) && (
            <button type="button" className="btn soft sm" onClick={() => ubah(paketTerbit ?? terbit)}>
              <Icon name="edit" />
              Ubah
            </button>
          )}
          <button type="button" className="btn soft sm" onClick={() => rincian(terbit)}>
            Lihat rincian
          </button>
          <button type="button" className="btn soft sm" onClick={() => cetak(terbit)}>
            <Icon name="print" />
            Cetak dokumen
          </button>
          <button type="button" className="ib-aksi" aria-label="Tutup pemberitahuan" title="Tutup" onClick={() => setTerbit(null)}>
            <Icon name="close" />
          </button>
        </p>
      )}
      <MenungguHps
        dana={dana}
        onTerbit={setelahTerbit}
        diubah={isian.baris?.id}
        onUbah={
          bisaBaris
            ? (b) => {
                setTerbit(null);
                barisBaru(b.isian.unit, b);
                keBarisIsian();
              }
            : undefined
        }
      />

      <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Kwitansi & SPK ${dana}`}>
        <div className="ph">
          <div>
            <h3>
              {posisi === "Semua" ? "Kwitansi & SPK" : NAMA_POSISI[posisi]} {dana}
            </h3>
            <p className="sub">
              {baris.length} paket · {rupiah(nilai(baris))}
            </p>
          </div>
          <div className="tbar filter-kegiatan">
            <Saring<Posisi | "Semua">
              label="Posisi"
              value={posisi}
              onChange={saring(setPosisi)}
              opsi={[{ value: "Semua", label: "Semua posisi" }, ...urutan.map((x) => ({ value: x, label: `${NAMA_POSISI[x]} · ${diPosisi(x).length}` }))]}
            />
            <Saring<FilterAlur>
              label="Jenis dokumen"
              value={alur}
              onChange={saring(setAlur)}
              opsi={[
                { value: "Semua", label: "Kwitansi & SPK" },
                { value: "Kwitansi", label: "Kwitansi saja" },
                { value: "Kontrak", label: "SPK saja" },
              ]}
            />
            {(hakKw.bisaPpk || hakKw.bisaPp) && (
              <Saring<"Semua" | "Saya">
                label="Tugas"
                value={saya}
                onChange={saring(setSaya)}
                opsi={[
                  { value: "Semua", label: "Semua paket" },
                  { value: "Saya", label: `Perlu tindakan saya · ${paketDana.filter(tugas).length}` },
                ]}
              />
            )}
            <SearchBox id="belanja-cari" value={cari} onChange={saring(setCari)} placeholder="Cari pekerjaan, nomor, penyedia" />
            {(adaFilter || posisi !== "Semua") && (
              <button
                type="button"
                className="btn soft sm"
                onClick={() => {
                  semuaPosisi();
                  setAlur("Semua");
                  setSaya("Semua");
                  setCari("");
                  hal.awal();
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
        <DiTabelLain jumlah={cocokLain} dana={lain} satuan="paket" onBuka={() => gantiDana(lain)} />
        <DiTahunLain tahun={tahunLain.xs.map((p) => p.tahun)} satuan={tahunLain.satuan} onGanti={hal.awal} />
        <div className="tw stack">
          <table className={`tabel-paket tabel-papan ${pakaiCentang ? "tabel-pilih" : ""}`}>
            <thead>
              <tr>
                {pakaiCentang && <KepalaCentang c={centang} />}
                <th>Paket Pekerjaan</th>
                <th>Penyedia</th>
                <th className="r">Nilai</th>
                <th>Posisi Dokumen</th>
                <th className="th-aksi">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {baris.length === 0 ? (
                <EmptyRow cols={5 + (pakaiCentang ? 1 : 0)}>
                  {paketDana.length > 0
                    ? `Tidak ada paket ${dana} yang cocok dengan filter.`
                    : `Belum ada paket ${dana} TA ${tahun}.${bisaBaris ? " Mulai dari baris isian di atas." : ""}`}
                </EmptyRow>
              ) : (
                hal.tampil.map((p) => {
                  const k = belanjaDari(p);
                  const aksi = berikut(p);
                  const cek = periksa(p);
                  return (
                    <tr key={p.id} data-paket={p.id} className={centang.ada(p) ? "dipilih" : undefined}>
                      {pakaiCentang && <SelCentang c={centang} p={p} />}
                      <td className="main">
                        <div className="act">
                          <span className="ai">
                            <Icon name={p.alur === "Kontrak" ? "contract" : "receipt"} />
                          </span>
                          <div>
                            <button type="button" className="tautan-paket" onClick={() => rincian(p)}>
                              {p.pekerjaan}
                            </button>
                            <span className="mak-keg">
                              <Badge tone={p.alur === "Kontrak" ? "p" : "i"}>{NAMA_ALUR[p.alur]}</Badge> {p.id}
                            </span>
                            <small>
                              {namaUnit(p.unit)} · ND {tanggal(p.nd.tanggal)}
                            </small>
                            {!k?.pengesahan && makBelumAda(p.mak) && <TandaMakBelumAda />}
                          </div>
                        </div>
                      </td>
                      <td data-label="Penyedia">{p.tahap >= 2 ? (namaPenyedia(p) ?? "—") : "—"}</td>
                      <td className="r num" data-label="Nilai">
                        <b>{rupiah(nilaiPaket(p))}</b>
                      </td>
                      <td data-label="Posisi Dokumen">
                        <PosisiPaket p={p} k={k} />
                      </td>
                      <td className="full sel-aksi">
                        <div className="aksi-baris">
                          {cek && (
                            <button type="button" className="btn acc sm" onClick={() => rincian(p)}>
                              {cek}
                            </button>
                          )}
                          {aksi && (
                            <button type="button" className="btn acc sm" onClick={aksi.buka}>
                              {aksi.label}
                            </button>
                          )}
                          <div className="ikon-aksi">
                            {bisaUbah(p) && (
                              <button type="button" className="ib-aksi" aria-label={`Ubah ${p.id}`} title={`Ubah ${p.id}`} onClick={() => ubah(p)}>
                                <Icon name="edit" />
                              </button>
                            )}
                            {k && <TombolPerubahan k={k} />}
                            <button type="button" className="ib-aksi" aria-label={`Rincian ${p.id}`} title={`Rincian ${p.id}`} onClick={() => rincian(p)}>
                              <Icon name="eye" />
                            </button>
                            <button type="button" className="ib-aksi" aria-label={`Cetak dokumen ${p.id}`} title={`Cetak dokumen ${p.id}`} onClick={() => cetak(p)}>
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
        </>
      )}

      {catat && (
        <FormBelanja
          langsung
          danaAwal={dana}
          onClose={() => setCatat(false)}
          onSaved={(d) => {
            setCatat(false);
            // catatan baru langsung terlihat di tabelnya
            if ((d === "RM" || d === "BLU") && d !== dana) gantiDana(d);
            setTabel("langsung");
          }}
        />
      )}
      {kw.jendela}
      {ko.jendela}
      {dataSaya && <FormDataPejabat id={penggunaAktif.id} onClose={() => setDataSaya(false)} />}
    </>
  );
}

/** Bilah tahap + keterangan: tahap yang sudah terbit, yang berikutnya beserta pelakunya, atau status belanjanya */
function PosisiPaket({ p, k }: { p: Paket; k?: Kegiatan }) {
  const tahap = daftarTahap(p);
  const selesai = p.tahap >= tahap.length;
  const pos = posisiPaket(p, k);
  const tone: Tone = pos === "Dikerjakan" ? "i" : pos === "Validasi" ? (p.validasi?.kembali ? "b" : "w") : TONE_BELANJA[pos];
  const lanjut = selesai ? null : tahap[p.tahap];
  return (
    <div className="posisi-paket">
      <span className="bilah-tahap" role="img" aria-label={`Tahap ${p.tahap} dari ${tahap.length}`}>
        {tahap.map((t) => (
          <i key={t.tahap} className={t.tahap <= p.tahap ? "isi" : ""} title={`${t.tahap}. ${t.nama}`} />
        ))}
      </span>
      <Status tone={tone}>{selesai ? (pos === "Validasi" ? "Dokumen lengkap" : NAMA_POSISI[pos]) : `Tahap ${p.tahap} dari ${tahap.length} · ${tahap[p.tahap - 1].singkat}`}</Status>
      {pos === "Validasi" ? (
        <StatusValidasi p={p} />
      ) : lanjut ? (
        <span className="posisi-ket">
          Berikutnya {p.alur === "Kontrak" && `${kelompokSpk(lanjut.tahap).nama}: `}
          <b>{lanjut.nama}</b> ({lanjut.pelaku})
        </span>
      ) : (
        <span className="posisi-ket">
          <span className="mono">{p.pengajuanId}</span>
          {k?.pengesahan ? ` · ${k.pengesahan.nomor}` : k?.pencairan ? ` · ${k.pencairan.nomor}` : k && ` · di menu ${menungguDi(k)}`}
          {k?.status === "Menunggu dokumen" && ` · ${sebutSetor(k)}`}
        </span>
      )}
      {k && <TandaPerubahan k={k} />}
    </div>
  );
}
