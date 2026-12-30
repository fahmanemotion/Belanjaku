"use client";

/**
 * Rekap berceklist — dipakai bersama modul Pencairan dan Pengesahan.
 *
 * Alur kegiatan (dokumen belanja):
 *   Belanja    : bagian pengadaan mencatat kegiatan                                  → Belum dicairkan
 *   Pencairan  : Operator Pencairan mencentang kegiatan yang dibayarkan ke penyedia /
 *                pihak ketiga (ceklist bar) lalu klik "Cairkan". Kegiatan hilang dari
 *                Daftar Pencairan, pindah ke Riwayat Pencairan, dan masuk Daftar Pengesahan → Dicairkan
 *   Pengesahan : Operator Pengesahan mencentang kegiatan yang sudah dicairkan lalu klik
 *                "Sahkan". Kegiatan pindah ke Riwayat Pengesahan                        → Disahkan
 *   Belanja RM : tidak dicentang di Daftar Pencairan — begitu dicatat dianggap sudah dicairkan, langsung tampil di
 *                Riwayat Pencairan RM ("Pencairan otomatis") dan masuk Daftar Pengesahan. Saat disahkan, database
 *                membuat rekap pencairan RM otomatis yang tanggal & No. dokumennya mengikuti pengesahan.
 * Administrator boleh mencairkan maupun mengesahkan. Operator Pencairan dan Operator Pengesahan
 * masing-masing hanya satu akun aktif.
 *
 * Riwayat menampilkan tabel rekapan (Uraian "Pencairan 01", tanggal, sumber dana, nominal); tombol aksi
 * "Lihat daftar" mengganti tabel itu dengan daftar kegiatan yang sudah dicairkan / disahkan pada rekap tersebut.
 *
 * Sisa anggaran MAK di FA Detail tidak membatasi saat belanja dicatat; batasnya berlaku saat "Sahkan":
 * total kegiatan per MAK ≤ sisa FA Detail tahun dokumen − kegiatan yang sudah disahkan tetapi belum termasuk realisasinya
 * (form Sahkan menampilkan rinciannya lewat RPC cek_anggaran_pengesahan, database memeriksa ulang).
 *
 * Setiap "Cairkan"/"Sahkan" membentuk rekap bernomor (CAIR-… / SAH-…). Satu rekap berisi satu
 * sumber dana. Tabel dipisah per sumber dana (tombol RM | BLU): Daftar dan Riwayat hanya berisi kegiatan /
 * rekap dana yang dipilih, dan yang dicentang di tabel itu menjadi satu rekap untuk dana tersebut.
 * Rekap yang keliru dapat dibatalkan (wajib alasan) sehingga kegiatannya kembali ke daftar.
 * Database (RPC buat_rekap_* / batal_rekap_*) memeriksa ulang semua aturan ini.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import CetakKegiatan from "@/components/CetakKegiatan";
import FormBelanja, { KonfirmasiHapus } from "@/components/FormBelanja";
import Icon, { type IconName } from "@/components/Icon";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { useMakBelumAda, useMakTahun } from "@/components/usePokTahun";
import { Badge, BadgeDana, DiTabelLain, EmptyRow, Field, Modal, PageHead, Paginasi, PilihDana, Saring, SearchBox, Status, useHalaman, type Tone } from "@/components/ui";
import type { Izin } from "@/lib/akses";
import {
  BULAN_12,
  DAFTAR_DANA,
  JENIS_BELANJA,
  JENIS_DOKUMEN,
  JENIS_PENCAIRAN,
  NAMA_DANA,
  adalahLangsung,
  cairOtomatis,
  diTahun,
  infoJenisDokumen,
  jenisBelanjaDariAkun,
  jumlah,
  sudahDicairkan,
  tahunTanggal,
  type Dana,
} from "@/lib/data";
import { desimal, hariIni, rupiah, rupiahSingkat, tanggal, tanggalJam } from "@/lib/format";
import type { AnggaranMak, JenisDokumen, JenisPencairan, JenisRekap, Kegiatan, Rekap } from "@/lib/types";
import { buatXlsx } from "@/lib/xlsx";
import { PesanGanda } from "@/components/IsianDokumen";
import { referensiGanda } from "@/lib/pengadaan";

type Tampilan = "daftar" | "riwayat";
type FilterDok = "Semua" | JenisDokumen;
type FilterBayar = "Semua" | JenisPencairan;

/** Warna badge mekanisme pembayaran (LS · GU · TUP) */
export const TONE_JENIS_BAYAR: Record<JenisPencairan, Tone> = { LS: "i", GU: "w", TUP: "p" };

interface Konfig {
  judul: string;
  subjudul: string;
  izin: Izin;
  ikon: IconName;
  /** label tombol aksi */
  tombol: string;
  /** kata kerja pasif: dicairkan / disahkan */
  kata: string;
  /** nama proses: pencairan / pengesahan */
  proses: string;
  daftar: string;
  riwayat: string;
  /** siapa yang boleh membuat rekap (untuk peran yang hanya melihat) */
  pelaku: string;
  labelTanggal: string;
  labelRef: string;
  refSingkat: string;
  contohRef: string;
  contohCatatan: string;
  kosong: string;
}

const KONFIG: Record<JenisRekap, Konfig> = {
  pencairan: {
    judul: "Pencairan",
    subjudul: "Belanja dari pengadaan serta honorarium, gaji, remunerasi, perjadin & invoice yang dicatat langsung di sini. Centang kegiatan, lalu cairkan sekaligus.",
    izin: "pencairan.rekap",
    ikon: "wallet",
    tombol: "Cairkan",
    kata: "dicairkan",
    proses: "pencairan",
    daftar: "Daftar Pencairan",
    riwayat: "Riwayat Pencairan",
    pelaku: "Pencairan dilakukan oleh Bendahara Pengeluaran, Bendahara Pengeluaran Pembantu, Operator Pencairan, atau Administrator.",
    labelTanggal: "Tanggal pencairan",
    labelRef: "No. Dokumen (opsional)",
    refSingkat: "No. Dokumen",
    contohRef: "mis. Pencairan.BLU 01/DES/PIP.MKS-2026",
    contohCatatan: "mis. Pencairan Honor BLU Des / Pencairan BLU Barang Des",
    kosong: "Belum ada kegiatan {dana} yang menunggu dicairkan. Kegiatan masuk dari menu Belanja setelah divalidasi, atau dicatat langsung di sini (honorarium, gaji, remunerasi, perjadin & invoice).",
  },
  pengesahan: {
    judul: "Pengesahan",
    subjudul: "Kegiatan yang sudah dicairkan dan menunggu disahkan (belanja RM masuk langsung setelah dicatat). Centang kegiatan, lalu sahkan sekaligus.",
    izin: "pengesahan.sahkan",
    ikon: "stamp",
    tombol: "Sahkan",
    kata: "disahkan",
    proses: "pengesahan",
    daftar: "Daftar Pengesahan",
    riwayat: "Riwayat Pengesahan",
    pelaku: "Pengesahan dilakukan oleh Bendahara Pengeluaran, Bendahara Pengeluaran Pembantu, Operator Pengesahan, atau Administrator.",
    labelTanggal: "Tanggal pengesahan",
    labelRef: "No. dokumen pengesahan (opsional)",
    refSingkat: "No. dokumen pengesahan",
    contohRef: "mis. SP3B BLU / SP2B / SPM GU Nihil",
    contohCatatan: "mis. Pengesahan belanja BLU bulan Oktober",
    kosong: "Belum ada kegiatan {dana} yang menunggu disahkan. Kegiatan masuk ke sini setelah dicairkan di modul Pencairan (belanja RM langsung setelah dicatat).",
  },
};

const jml = (n: number) => desimal(n, 0);
/** Uraian rekap untuk tabel riwayat: CAIR-2026-0001 → "Pencairan 01", SAH-2026-0012 → "Pengesahan 12" */
export function labelRekap(r: Pick<Rekap, "nomor" | "jenisRekap">): string {
  if (r.nomor === NOMOR_OTOMATIS) return "Pencairan otomatis";
  const urut = Number(r.nomor.split("-").pop());
  return `${r.jenisRekap === "pencairan" ? "Pencairan" : "Pengesahan"} ${Number.isFinite(urut) ? String(urut).padStart(2, "0") : r.nomor}`;
}
const totalNilai = (xs: Kegiatan[]) => jumlah(xs.map((k) => k.nilai));
/** Nomor semu baris "Pencairan otomatis" di Riwayat Pencairan RM: belanja RM yang belum disahkan (belum punya rekap) */
const NOMOR_OTOMATIS = "OTOMATIS";
/** Belanja RM yang dicairkan otomatis dan menunggu pengesahan (rekap pencairannya baru dibuat saat disahkan) */
const tungguOtomatis = (k: Kegiatan) => cairOtomatis(k.dana) && !k.pencairan && !k.pengesahan;
const lawan = (d: Dana): Dana => (d === "RM" ? "BLU" : "RM");

/* =========================================================
   Halaman modul
   ========================================================= */
export default function RekapBelanja({ jenis }: { jenis: JenisRekap }) {
  const K = KONFIG[jenis];
  const cair = jenis === "pencairan";
  const { kegiatan: kegiatanSemua, rekap, boleh, danaAktif: dana, pilihDana, tahunAktif: tahun } = useStore();
  // Pencairan: Operator Pencairan; Pengesahan: Operator Pengesahan; Bendahara Pengeluaran (& Pembantu) dan Administrator: keduanya
  const bisa = boleh(K.izin);

  // Hanya kegiatan tahun anggaran terpilih (menurut tanggal dokumen), jadi satu rekap selalu berisi satu tahun anggaran
  const kegiatan = useMemo(() => kegiatanSemua.filter((k) => diTahun(k.tanggal, tahun)), [kegiatanSemua, tahun]);
  /** Tahun kegiatan yang masih menunggu di luar tahun terpilih — diberitahukan agar tidak terlewat */
  const menungguTahunLain = useMemo(
    () =>
      kegiatanSemua
        .filter((k) => !diTahun(k.tanggal, tahun) && (cair ? !sudahDicairkan(k) : sudahDicairkan(k) && !k.pengesahan))
        .map((k) => tahunTanggal(k.tanggal)),
    [kegiatanSemua, tahun, cair],
  );
  // Pencairan: belum dicairkan. Pengesahan: sudah dicairkan, belum disahkan. (kedua sumber dana)
  const menungguSemua = useMemo(() => {
    // Belanja RM dianggap sudah dicairkan: tidak pernah menunggu di Daftar Pencairan, langsung menunggu pengesahan
    const xs = kegiatan.filter((k) => (cair ? !sudahDicairkan(k) : sudahDicairkan(k) && !k.pengesahan));
    // Pengesahan: kegiatan dari rekap pencairan yang sama diletakkan berdekatan
    return cair ? xs : [...xs].sort((a, b) => (b.pencairan?.nomor ?? "").localeCompare(a.pencairan?.nomor ?? "") || a.id.localeCompare(b.id));
  }, [kegiatan, cair]);
  /** nomor rekap → tahun anggaran kegiatan di dalamnya (dokumen 2026 yang diproses Januari 2027 tetap TA 2026) */
  const tahunRekap = useMemo(() => {
    const peta = new Map<string, Set<number>>();
    for (const k of kegiatanSemua) {
      const nomor = cair ? k.pencairan?.nomor : k.pengesahan?.nomor;
      if (nomor) peta.set(nomor, (peta.get(nomor) ?? new Set<number>()).add(tahunTanggal(k.tanggal)));
    }
    return peta;
  }, [kegiatanSemua, cair]);
  const rekapSemua = useMemo(
    () => rekap.filter((r) => r.jenisRekap === jenis && (tahunRekap.get(r.nomor)?.has(tahun) ?? diTahun(r.tanggal, tahun))).sort((a, b) => b.dibuatPada.localeCompare(a.dibuatPada) || b.nomor.localeCompare(a.nomor)),
    [rekap, jenis, tahun, tahunRekap],
  );
  const rekapTahunLain = useMemo(() => {
    const tampil = new Set(rekapSemua.map((r) => r.nomor));
    return rekap.filter((r) => r.jenisRekap === jenis && !tampil.has(r.nomor)).map((r) => ({ r, tahun: Math.max(...(tahunRekap.get(r.nomor) ?? [tahunTanggal(r.tanggal)])) }));
  }, [rekap, jenis, rekapSemua, tahunRekap]);
  // Tabel per sumber dana
  const menunggu = useMemo(() => menungguSemua.filter((k) => k.dana === dana), [menungguSemua, dana]);
  const daftarRekap = useMemo(() => rekapSemua.filter((r) => r.dana === dana), [rekapSemua, dana]);
  const kegDana = useMemo(() => kegiatan.filter((k) => k.dana === dana), [kegiatan, dana]);

  /** Pencairan RM: tidak ada yang dicentang — Riwayat Pencairan RM langsung dibuka */
  const otomatis = cair && cairOtomatis(dana);
  const [tampilan, setTampilan] = useState<Tampilan>(otomatis ? "riwayat" : "daftar");
  /** Tampilan yang dibuka saat memilih tabel dana. Pencairan: RM → Riwayat (otomatis), BLU → Daftar (yang menunggu dicairkan);
      Pengesahan: tetap di tampilan yang sedang dibuka. */
  const tampilanUntuk = (d: Dana): Tampilan => (!cair || d === dana ? tampilan : cairOtomatis(d) ? "riwayat" : "daftar");
  const gantiDana = (d: Dana) => {
    pilihDana(d);
    setTampilan(tampilanUntuk(d));
  };
  /** Pencairan RM: belanja RM yang dicairkan otomatis dan belum disahkan (baris "Pencairan otomatis" di Riwayat) */
  const otomatisTunggu = useMemo(() => (otomatis ? kegiatan.filter(tungguOtomatis) : []), [otomatis, kegiatan]);
  const [dipilih, setDipilih] = useState<string[]>([]);
  /** salinan kegiatan terpilih saat form dibuka */
  const [isiForm, setIsiForm] = useState<Kegiatan[] | null>(null);
  /** nomor rekap yang baru dibuat (disorot di Riwayat) */
  const [baru, setBaru] = useState<string[]>([]);
  /** Honorarium, gaji, remunerasi, perjadin & invoice: dicatat langsung dari menu Pencairan, tanpa paket pengadaan */
  const bisaLangsung = cair && boleh("belanja.langsung");
  const [catat, setCatat] = useState(false);

  // Centang berlaku per tabel: hanya kegiatan dana yang sedang dibuka yang ikut dicairkan/disahkan.
  // Centang di tabel dana lain tetap tersimpan; yang sudah tidak menunggu (diproses pengguna lain) diabaikan.
  const terpilih = useMemo(() => {
    const s = new Set(dipilih);
    return menunggu.filter((k) => s.has(k.id));
  }, [menunggu, dipilih]);

  // Ringkasan dana yang dipilih: alur belum dicairkan → dicairkan → disahkan
  const belumCair = kegDana.filter((k) => !sudahDicairkan(k));
  const sudahCair = kegDana.filter(sudahDicairkan);
  const tungguSah = kegDana.filter((k) => sudahDicairkan(k) && !k.pengesahan);
  const sudahSah = kegDana.filter((k) => k.pengesahan);
  const kartu = cair
    ? [
        otomatis
          ? { lbl: "Dicairkan otomatis · RM", xs: otomatisTunggu, note: `${jml(otomatisTunggu.length)} kegiatan · tanggal & nomor mengikuti pengesahan` }
          : { lbl: `Menunggu pencairan · ${dana}`, xs: menunggu, note: `${jml(menunggu.length)} kegiatan` },
        { lbl: "Sudah dicairkan", xs: sudahCair, note: `${jml(sudahCair.length)} kegiatan · ${jml(daftarRekap.length)} rekap` },
        { lbl: "Menunggu pengesahan", xs: tungguSah, note: `${jml(tungguSah.length)} kegiatan` },
        { lbl: "Disahkan", xs: sudahSah, note: `${jml(sudahSah.length)} kegiatan` },
      ]
    : [
        { lbl: `Menunggu pengesahan · ${dana}`, xs: menunggu, note: `${jml(menunggu.length)} kegiatan` },
        { lbl: "Sudah disahkan", xs: sudahSah, note: `${jml(sudahSah.length)} kegiatan · ${jml(daftarRekap.length)} rekap` },
        cairOtomatis(dana)
          ? { lbl: "Dicairkan otomatis", xs: tungguSah.filter((k) => !k.pencairan), note: "belanja RM langsung dari pencatatan" }
          : { lbl: "Belum dicairkan", xs: belumCair, note: `${jml(belumCair.length)} kegiatan di Daftar Pencairan` },
        { lbl: `Masuk Pencairan · ${dana}`, xs: kegDana, note: `${jml(kegDana.length)} kegiatan` },
      ];

  // Ringkasan di tombol RM | BLU mengikuti tampilan yang akan dibuka: Daftar → menunggu, Riwayat → rekap
  const infoDana = (d: Dana) => {
    if (tampilanUntuk(d) === "daftar") {
      const xs = menungguSemua.filter((k) => k.dana === d);
      return `${jml(xs.length)} menunggu · ${rupiahSingkat(totalNilai(xs))}`;
    }
    const rs = rekapSemua.filter((r) => r.dana === d);
    const ot = cair && cairOtomatis(d) ? kegiatan.filter(tungguOtomatis) : [];
    return `${jml(rs.length)} rekap${ot.length ? ` + ${jml(ot.length)} otomatis` : ""} · ${rupiahSingkat(jumlah(rs.map((r) => r.total)) + totalNilai(ot))}`;
  };

  return (
    <>
      <PageHead
        title={K.judul}
        subtitle={K.subjudul}
        actions={
          <>
            <PilihTahun />
            {bisaLangsung && (
              <button type="button" className="btn acc" onClick={() => setCatat(true)}>
                <Icon name="plus" />
                Catat Honor, Gaji, Perjadin &amp; Invoice
              </button>
            )}
          </>
        }
      />

      <DiTahunLain tahun={menungguTahunLain} satuan={`kegiatan menunggu ${K.kata}`} />

      <PilihDana value={dana} onChange={gantiDana} info={{ RM: infoDana("RM"), BLU: infoDana("BLU") }} />

      <div className="stats">
        {kartu.map((c, i) => (
          <div className={`stat ${i === 0 ? "hot" : ""}`} key={c.lbl}>
            <div className="lbl">{c.lbl}</div>
            <div className="big num">{rupiahSingkat(totalNilai(c.xs))}</div>
            <div className="note">{c.note}</div>
          </div>
        ))}
      </div>

      {/* Pindah tabel: Daftar (belum diproses) ⇄ Riwayat (sudah diproses) */}
      <div className="tab-tampilan" role="group" aria-label={`Tabel ${K.judul.toLowerCase()}`}>
        <button type="button" className={tampilan === "daftar" ? "on" : ""} aria-pressed={tampilan === "daftar"} onClick={() => setTampilan("daftar")}>
          <Icon name={K.ikon} />
          <span className="tab-teks">
            <b>
              {K.daftar} {dana}
            </b>
            <small>
              {otomatis ? "otomatis — langsung ke Riwayat" : `${jml(menunggu.length)} menunggu ${K.proses} · ${rupiahSingkat(totalNilai(menunggu))}`}
            </small>
          </span>
          {menunggu.length > 0 && <span className="count">{jml(menunggu.length)}</span>}
        </button>
        <button type="button" className={tampilan === "riwayat" ? "on" : ""} aria-pressed={tampilan === "riwayat"} onClick={() => setTampilan("riwayat")}>
          <Icon name="history" />
          <span className="tab-teks">
            <b>
              {K.riwayat} {dana}
            </b>
            <small>
              {jml(daftarRekap.length)} rekap{otomatisTunggu.length > 0 && ` + ${jml(otomatisTunggu.length)} otomatis`} ·{" "}
              {rupiahSingkat(jumlah(daftarRekap.map((r) => r.total)) + totalNilai(otomatisTunggu))}
            </small>
          </span>
          {daftarRekap.length + otomatisTunggu.length > 0 && <span className="count netral">{jml(daftarRekap.length + otomatisTunggu.length)}</span>}
        </button>
      </div>
      <p className="note tab-catatan">
        {otomatis
          ? "Belanja RM tidak perlu dicentang di Daftar Pencairan: begitu dicatat dianggap sudah dicairkan, langsung tampil di Riwayat Pencairan RM dan masuk Daftar Pengesahan. Tanggal & nomor pencairannya mengikuti pengesahan."
          : cair
            ? "Kegiatan yang sudah dicairkan pindah ke Riwayat Pencairan dan masuk Daftar Pengesahan — tidak muncul lagi di Daftar Pencairan."
            : cairOtomatis(dana)
              ? "Belanja RM masuk ke sini langsung setelah dicatat (dicairkan otomatis). Saat disahkan, rekap pencairan RM dibuat otomatis mengikuti tanggal & nomor pengesahan."
              : "Kegiatan yang sudah disahkan pindah ke Riwayat Pengesahan — tidak muncul lagi di Daftar Pengesahan."}
      </p>

      {tampilan === "daftar" ? (
        <DaftarRekap
          jenis={jenis}
          dana={dana}
          menunggu={menunggu}
          menungguLain={menungguSemua.filter((k) => k.dana !== dana)}
          onPindahDana={gantiDana}
          bisa={bisa}
          dipilih={dipilih}
          setDipilih={setDipilih}
          terpilih={terpilih}
          onRekap={() => setIsiForm(terpilih)}
        />
      ) : (
        <RiwayatRekap
          jenis={jenis}
          dana={dana}
          daftar={daftarRekap}
          daftarLain={rekapSemua.filter((r) => r.dana !== dana)}
          tahunLain={rekapTahunLain}
          otomatis={otomatisTunggu}
          // pencarian di Riwayat cocok di tabel dana lain: tetap di Riwayat
          onPindahDana={pilihDana}
          bisa={bisa}
          baru={baru}
        />
      )}

      {catat && (
        <FormBelanja
          langsung
          danaAwal={dana}
          onClose={() => setCatat(false)}
          onSaved={(d) => {
            setCatat(false);
            // catatan baru langsung terlihat: BLU di Daftar Pencairan, RM di Riwayat (pencairan otomatis)
            if (d !== "RM" && d !== "BLU") return;
            if (d !== dana) pilihDana(d);
            setTampilan(cairOtomatis(d) ? "riwayat" : "daftar");
          }}
        />
      )}

      {isiForm && (
        <FormRekap
          jenis={jenis}
          isi={isiForm}
          onClose={() => setIsiForm(null)}
          onSelesai={(hasil) => {
            // hanya centang kegiatan yang sudah diproses yang dilepas; centang di tabel dana lain tetap
            const selesai = new Set(isiForm.map((k) => k.id));
            setDipilih((xs) => xs.filter((id) => !selesai.has(id)));
            setIsiForm(null);
            setBaru(hasil.map((r) => r.nomor));
            setTampilan("riwayat");
          }}
        />
      )}
    </>
  );
}

/* =========================================================
   Daftar kegiatan yang menunggu (ceklist)
   ========================================================= */
function DaftarRekap({
  jenis,
  dana,
  menunggu,
  menungguLain,
  onPindahDana,
  bisa,
  dipilih,
  setDipilih,
  terpilih,
  onRekap,
}: {
  jenis: JenisRekap;
  dana: Dana;
  /** kegiatan dana ini yang menunggu */
  menunggu: Kegiatan[];
  /** kegiatan dana lain yang menunggu (untuk ajakan pindah tabel saat mencari) */
  menungguLain: Kegiatan[];
  onPindahDana: (d: Dana) => void;
  bisa: boolean;
  dipilih: string[];
  setDipilih: (ids: string[]) => void;
  terpilih: Kegiatan[];
  onRekap: () => void;
}) {
  const K = KONFIG[jenis];
  const cair = jenis === "pencairan";
  const { namaUnit, infoPengguna, penggunaAktif, izinUbah, tahunAktif: tahun } = useStore();
  const makBelumAda = useMakBelumAda(tahun);
  const [diedit, setDiedit] = useState<Kegiatan | null>(null);
  const [dihapus, setDihapus] = useState<Kegiatan | null>(null);
  const [dicetak, setDicetak] = useState<Kegiatan | null>(null);
  const [dok, setDok] = useState<FilterDok>("Semua");
  const [unit, setUnit] = useState("Semua");
  const [cari, setCari] = useState("");

  // Pilihan unit hanya unit yang punya kegiatan di tabel ini
  const opsiUnit = useMemo(
    () =>
      [...new Set(menunggu.map((k) => k.unit))]
        .map((u) => ({ value: u, label: namaUnit(u) }))
        .sort((a, b) => a.label.localeCompare(b.label, "id")),
    [menunggu, namaUnit],
  );
  const q = cari.trim().toLowerCase();
  const cocokCari = (k: Kegiatan) =>
    (dok === "Semua" || k.jenisDokumen === dok) &&
    (!q || [k.id, k.uraian, k.noDokumen, k.penyedia, k.akun, k.mak, namaUnit(k.unit), k.pencairan?.nomor ?? ""].join(" ").toLowerCase().includes(q));
  const baris = menunggu.filter((k) => (unit === "Semua" || k.unit === unit) && cocokCari(k));

  // 25 kegiatan per halaman; setiap filter berubah kembali ke halaman 1
  const hal = useHalaman(baris);
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  // Pindah tabel RM ⇄ BLU atau tahun anggaran: unit kerja (pilihannya beda per tabel) dan halaman kembali ke awal
  const tabel = `${dana}|${tahun}`;
  const [tabelTadi, setTabelTadi] = useState(tabel);
  if (tabelTadi !== tabel) {
    setTabelTadi(tabel);
    setUnit("Semua");
    hal.awal();
  }
  const adaFilter = dok !== "Semua" || unit !== "Semua" || cari !== "";
  // Hasil pencarian / jenis dokumen yang ada di tabel dana lain (saringan unit kerja tidak dibawa)
  const cocokLain = q || dok !== "Semua" ? menungguLain.filter(cocokCari).length : 0;
  const reset = () => {
    setDok("Semua");
    setUnit("Semua");
    setCari("");
    hal.awal();
  };

  const pilih = new Set(dipilih);
  const halIni = hal.tampil;
  const semuaHal = halIni.length > 0 && halIni.every((k) => pilih.has(k.id));
  const sebagianHal = !semuaHal && halIni.some((k) => pilih.has(k.id));
  const toggle = (id: string) => setDipilih(pilih.has(id) ? dipilih.filter((x) => x !== id) : [...dipilih, id]);
  const toggleHal = () =>
    setDipilih(semuaHal ? dipilih.filter((x) => !halIni.some((k) => k.id === x)) : [...new Set([...dipilih, ...halIni.map((k) => k.id)])]);

  const total = totalNilai(baris);
  const jmlBelumAda = menunggu.filter((k) => makBelumAda(k.mak)).length;
  const kolom = kolomKegiatan(true) + 1 + (bisa ? 1 : 0);
  const labelKolom = cair ? "Tgl. Dokumen" : "Pencairan";

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`${K.daftar} ${dana}`}>
      <div className="ph">
        <div>
          <h3>
            {K.daftar} {dana}
          </h3>
          <p className="sub">
            {jml(baris.length)} kegiatan {NAMA_DANA[dana]} menunggu {K.proses} · total {rupiah(total)}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<FilterDok>
            label="Jenis dokumen"
            value={dok}
            onChange={saring(setDok)}
            opsi={[{ value: "Semua", label: "Semua dokumen" }, ...JENIS_DOKUMEN.map((j) => ({ value: j.value, label: j.value }))]}
          />
          <Saring<string> label="Unit kerja" value={unit} onChange={saring(setUnit)} opsi={[{ value: "Semua", label: "Semua unit" }, ...opsiUnit]} />
          <SearchBox id={`${jenis}-cari`} value={cari} onChange={saring(setCari)} placeholder="Cari kegiatan, dokumen, penyedia" />
          {adaFilter && (
            <button type="button" className="btn soft sm" onClick={reset}>
              <Icon name="close" />
              Reset
            </button>
          )}
        </div>
      </div>

      <p className="info-akses">
        <Icon name="shield" />
        <span>
          Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) ·{" "}
          {bisa
            ? `Centang kegiatan ${dana} yang akan ${K.kata}, lalu klik ${K.tombol}; kegiatan yang dicentang menjadi satu rekap ${K.proses} ${dana}. Kegiatan yang sudah ${K.kata} pindah ke Riwayat${cair ? " dan masuk Daftar Pengesahan" : ""}.`
            : `Anda dapat melihat daftar dan riwayat. ${K.pelaku}`}
        </span>
      </p>
      <DiTabelLain jumlah={cocokLain} dana={lawan(dana)} satuan="kegiatan" onBuka={() => onPindahDana(lawan(dana))} />
      {jmlBelumAda > 0 && (
        <p className="grafik-kosong">
          <Icon name="info" />
          <span>
            {jml(jmlBelumAda)} kegiatan bertanda <b>Belum ada di FA Detail</b>.{" "}
            {cair
              ? "Tetap bisa dicairkan; pengesahannya menunggu revisi FA Detail dari Perencanaan."
              : "Belum bisa disahkan sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK-nya."}
          </span>
        </p>
      )}

      <div className="tw stack">
        <table className={`tabel-kegiatan ${bisa ? "tabel-pilih" : ""}`}>
          <thead>
            <tr>
              {bisa && (
                <th className="pick">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua kegiatan di halaman ini"
                    checked={semuaHal}
                    ref={(el) => {
                      if (el) el.indeterminate = sebagianHal;
                    }}
                    onChange={toggleHal}
                    disabled={halIni.length === 0}
                  />
                </th>
              )}
              <KepalaKegiatan tanpaDana />
              <th>{labelKolom}</th>
            </tr>
          </thead>
          <tbody>
            {baris.length === 0 ? (
              <EmptyRow cols={kolom}>
                {menunggu.length === 0
                  ? cair && cairOtomatis(dana)
                    ? "Belanja RM tidak dicentang di sini: begitu dicatat dianggap sudah dicairkan dan langsung tampil di Riwayat Pencairan RM, siap disahkan."
                    : K.kosong.replace("{dana}", `${dana} TA ${tahun}`)
                  : `Tidak ada kegiatan ${dana} yang cocok dengan filter.`}
              </EmptyRow>
            ) : (
              halIni.map((k) => {
                const cek = pilih.has(k.id);
                return (
                  <tr key={k.id} className={bisa ? `bisa ${cek ? "dipilih" : ""}` : undefined} onClick={bisa ? () => toggle(k.id) : undefined}>
                    {bisa && (
                      <td className="pick">
                        <input
                          type="checkbox"
                          checked={cek}
                          onChange={() => toggle(k.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Pilih ${k.id} ${k.uraian}`}
                        />
                      </td>
                    )}
                    <SelKegiatan k={k} tanpaDana makBelumAda={makBelumAda(k.mak)} />
                    <td data-label={labelKolom}>
                      {cair ? (
                        <>
                          <span className="num">{tanggal(k.tanggal)}</span>
                          <span className="oleh">oleh {infoPengguna(k.dibuatOleh).nama}</span>
                        </>
                      ) : (
                        <InfoPencairan k={k} />
                      )}
                      {/* catatan sendiri yang bukan dari paket (honorarium, gaji, remunerasi, perjadin & invoice): ubah / hapus langsung dari sini.
                          Baris bisa diklik, jadi klik di ikon ditahan. */}
                      <span className="ikon-aksi aksi-langsung" onClick={(e) => e.stopPropagation()}>
                        {izinUbah(k).boleh && (
                          <>
                            <button type="button" className="ib-aksi" aria-label={`Ubah ${k.id}`} title={`Ubah ${k.id}`} onClick={() => setDiedit(k)}>
                              <Icon name="edit" />
                            </button>
                            <button type="button" className="ib-aksi bahaya" aria-label={`Hapus ${k.id}`} title={`Hapus ${k.id}`} onClick={() => setDihapus(k)}>
                              <Icon name="trash" />
                            </button>
                          </>
                        )}
                        <TombolCetak k={k} onClick={() => setDicetak(k)} />
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={kolomKegiatan(true) - 1 + (bisa ? 1 : 0)}>
                  Total {jml(baris.length)} kegiatan {dana}
                  {hal.jumlahHalaman > 1 && <span className="note"> (semua halaman)</span>}
                </td>
                <td className="r num">{rupiah(total)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />

      {bisa && (
        <div className={`pickbar ${terpilih.length ? "aktif" : ""}`}>
          <div>
            <b>{terpilih.length ? `${jml(terpilih.length)} kegiatan ${dana} dipilih` : `Belum ada kegiatan ${dana} dipilih`}</b>
            <span className="num">{terpilih.length ? rupiah(totalNilai(terpilih)) : `Centang kegiatan yang akan ${K.kata}`}</span>
          </div>
          <div className="tbar">
            {terpilih.length > 0 ? (
              <button type="button" className="btn soft sm" onClick={() => setDipilih(dipilih.filter((id) => !menunggu.some((k) => k.id === id)))}>
                Batal pilih
              </button>
            ) : (
              baris.length > 0 && (
                <button type="button" className="btn soft sm" onClick={() => setDipilih([...new Set([...dipilih, ...baris.map((k) => k.id)])])}>
                  Pilih semua ({jml(baris.length)})
                </button>
              )
            )}
            <button type="button" className="btn acc sm" disabled={terpilih.length === 0} onClick={onRekap}>
              <Icon name={K.ikon} />
              {K.tombol}
            </button>
          </div>
        </div>
      )}

      {diedit && (
        <FormBelanja
          awal={diedit}
          langsung={adalahLangsung(diedit.jenisDokumen)}
          onClose={() => setDiedit(null)}
          onSaved={(d) => {
            setDiedit(null);
            if (d !== dana && (d === "RM" || d === "BLU")) onPindahDana(d);
          }}
        />
      )}
      {dihapus && <KonfirmasiHapus k={dihapus} onClose={() => setDihapus(null)} />}
      {dicetak && <CetakKegiatan k={dicetak} onClose={() => setDicetak(null)} />}
    </section>
  );
}

/** Cetak Lembar Dokumen Belanja satu kegiatan (semua jenis, termasuk honorarium, gaji, remunerasi, perjadin & invoice) */
function TombolCetak({ k, onClick }: { k: Kegiatan; onClick: () => void }) {
  return (
    <button type="button" className="ib-aksi" aria-label={`Cetak ${k.id}`} title={`Cetak lembar dokumen ${k.id}`} onClick={onClick}>
      <Icon name="print" />
    </button>
  );
}

/** Nomor, jenis, dan tanggal rekap pencairan sebuah kegiatan */
export function InfoPencairan({ k }: { k: Kegiatan }) {
  if (!k.pencairan && cairOtomatis(k.dana))
    return (
      <span className="info-rekap">
        <b className="judul-info-rekap">Pencairan otomatis</b>
        <span className="info-rekap-sub">{k.dana} · tanggal & nomor mengikuti pengesahan</span>
      </span>
    );
  if (!k.pencairan) return <span className="note">—</span>;
  return (
    <span className="info-rekap">
      <b className="judul-info-rekap">{labelRekap({ nomor: k.pencairan.nomor, jenisRekap: "pencairan" })}</b>
      <span className="info-rekap-sub">
        <span className="mono">{k.pencairan.nomor}</span>
        <Badge tone={TONE_JENIS_BAYAR[k.pencairan.jenis]}>{k.pencairan.jenis}</Badge>
        {tanggal(k.pencairan.tanggal)}
      </span>
    </span>
  );
}

/* =========================================================
   Form cairkan / sahkan (satu rekap per sumber dana)
   ========================================================= */
interface IsianDana {
  jenisBayar: JenisPencairan;
  referensi: string;
}

/** Hasil cek sisa anggaran di form Sahkan ("-" = form Cairkan, tidak diperiksa) */
type StatusAnggaran = { status: "-" } | { status: "memuat" } | { status: "siap"; data: AnggaranMak[] } | { status: "gagal"; pesan: string };
/** Sisa anggaran MAK = sisa di FA Detail tahun dokumen − kegiatan yang sudah disahkan tetapi belum termasuk realisasinya */
const sisaMak = (a: AnggaranMak) => (a.sisaFa ?? 0) - a.terpakai;
const cukup = (a: AnggaranMak) => a.ada && a.usul <= sisaMak(a);
/** MAK yang sama di tahun berbeda memakai pagu yang berbeda */
const kunciMak = (mak: string, tahun?: number | string) => (tahun ? `${mak}|${tahun}` : mak);

function FormRekap({
  jenis,
  isi,
  onClose,
  onSelesai,
}: {
  jenis: JenisRekap;
  isi: Kegiatan[];
  onClose: () => void;
  onSelesai: (hasil: Rekap[]) => void;
}) {
  const K = KONFIG[jenis];
  const cair = jenis === "pencairan";
  const { buatRekap, cekAnggaran, gantiMak, toast, kegiatan, boleh, rekap } = useStore();
  // Data terbaru kegiatan terpilih (MAK bisa diganti dari modal rincian saat pengesahan)
  const isiKini = useMemo(() => isi.map((k) => kegiatan.find((x) => x.id === k.id) ?? k), [isi, kegiatan]);
  const grup = DAFTAR_DANA.map((d) => ({ dana: d, isi: isiKini.filter((k) => k.dana === d) })).filter((g) => g.isi.length > 0);
  /** bertambah setiap kali MAK diganti → sisa anggaran diperiksa ulang */
  const [versi, setVersi] = useState(0);

  // Sahkan: sisa anggaran MAK (FA Detail aktif) diperiksa dulu; tombol terkunci bila ada MAK yang kurang
  const [anggaran, setAnggaran] = useState<StatusAnggaran>(cair ? { status: "-" } : { status: "memuat" });
  useEffect(() => {
    if (cair) return;
    let batal = false;
    void cekAnggaran(isi.map((k) => k.id)).then((h) => {
      if (!batal) setAnggaran(h.ok ? { status: "siap", data: h.data } : { status: "gagal", pesan: h.pesan });
    });
    return () => {
      batal = true;
    };
  }, [cair, isi, cekAnggaran, versi]);
  /** Ganti MAK satu kegiatan dari modal rincian, lalu periksa ulang sisa anggaran */
  const gantiMakKegiatan = async (id: string, mak: string, alasan?: string) => {
    const k = await gantiMak(id, mak, alasan);
    if (!k) return false;
    setAnggaran({ status: "memuat" });
    setVersi((v) => v + 1);
    toast(`MAK ${k.id} diganti ke ${k.mak}`);
    return true;
  };
  const kurang = anggaran.status === "siap" ? anggaran.data.filter((a) => !cukup(a)) : [];
  const terkunci = !cair && (anggaran.status === "memuat" || kurang.length > 0);
  const banyak = grup.length > 1;
  // Pengesahan tidak boleh bertanggal sebelum tanggal pencairan terakhir (belanja RM: tanggal dokumen) kegiatan terpilih
  const batasAwal = (k: Kegiatan) => [k.pencairan?.tanggal ?? "", cairOtomatis(k.dana) ? k.tanggal : ""].sort()[1];
  const minTanggal = cair ? "" : isiKini.reduce((m, k) => (batasAwal(k) > m ? batasAwal(k) : m), "");
  const [tgl, setTgl] = useState(() => {
    const h = hariIni();
    return minTanggal && h < minTanggal ? minTanggal : h;
  });
  // Jenis pembayaran pencairan selalu LS (langsung ke penyedia) — tampil sebagai keterangan saja
  const [isian, setIsian] = useState<Record<Dana, IsianDana>>(() => {
    const awal = {} as Record<Dana, IsianDana>;
    for (const d of DAFTAR_DANA) awal[d] = { jenisBayar: "LS", referensi: "" };
    return awal;
  });
  const [intip, setIntip] = useState(false);
  // Contoh isian mengikuti sumber dana & bulan dari tanggal pencairan, mis. "Pencairan.BLU 01/DES/PIP.MKS-2026"
  const [thnTgl, blnTgl] = (tgl || hariIni()).split("-").map(Number);
  const blnSingkat = BULAN_12[(blnTgl || 1) - 1];
  const contohRef = (d: Dana) => (cair ? `mis. Pencairan.${d} 01/${blnSingkat.toUpperCase()}/PIP.MKS-${thnTgl}` : K.contohRef);
  const danaContoh = banyak ? "RM/BLU" : grup[0].dana;
  const contohCatatan = cair ? `mis. Pencairan Honor ${danaContoh} ${blnSingkat} / Pencairan ${danaContoh} Barang ${blnSingkat}` : K.contohCatatan;
  const [catatan, setCatatan] = useState("");
  const atur = (d: Dana, ubah: Partial<IsianDana>) => setIsian((prev) => ({ ...prev, [d]: { ...prev[d], ...ubah } }));
  /** No. dokumen yang sudah dipakai rekap lain, atau sama dengan rekap sumber dana sebelumnya di form ini */
  const refGanda = (d: Dana) => {
    const i = grup.findIndex((g) => g.dana === d);
    const sebelum = grup.slice(0, i).map((g) => ({ nomor: `${g.dana} di atas`, referensi: isian[g.dana].referensi, tanggal: tgl }));
    return referensiGanda(isian[d].referensi, tgl, [...rekap, ...sebelum]);
  };

  const simpan = async () => {
    if (!tgl) {
      toast(`Isi ${K.labelTanggal.toLowerCase()}`);
      return;
    }
    const ganda = grup.map((g) => refGanda(g.dana)).find(Boolean);
    if (ganda) {
      toast(ganda);
      return;
    }
    if (minTanggal && tgl < minTanggal) {
      toast(`Tanggal pengesahan tidak boleh sebelum ${tanggal(minTanggal)} (tanggal pencairan, atau tanggal dokumen untuk belanja RM)`);
      return;
    }
    if (kurang.length > 0) {
      const tanpaFa = kurang.filter((a) => !a.ada).length;
      toast(tanpaFa > 0 ? `${jml(tanpaFa)} MAK belum ada di FA Detail, jadi belum bisa disahkan` : `Sisa anggaran tidak mencukupi untuk ${jml(kurang.length)} MAK`);
      return;
    }
    const hasil: Rekap[] = [];
    for (const g of grup) {
      const r = await buatRekap(
        jenis,
        g.isi.map((k) => k.id),
        { tanggal: tgl, jenisBayar: cair ? "LS" : undefined, referensi: isian[g.dana].referensi, catatan },
      );
      if (!r) break; // pesan galat sudah ditampilkan; rekap yang sudah terbentuk tetap tersimpan
      hasil.push(r);
    }
    if (hasil.length === 0) return;
    if (hasil.length === grup.length) {
      const n = jumlah(hasil.map((r) => r.jumlah));
      toast(`${jml(n)} kegiatan ${K.kata} · ${hasil.map((r) => `${labelRekap(r)} (${r.nomor})`).join(" dan ")}`);
    }
    onSelesai(hasil);
  };

  /** Keterangan saja: semua pencairan dibayar LS */
  const isianJenis = () => (
    <input className="isian-tetap" value="LS — Langsung ke penyedia" readOnly tabIndex={-1} aria-readonly="true" title="Pencairan selalu LS (langsung ke penyedia)" />
  );
  const isianRef = (d: Dana) => {
    const ganda = refGanda(d);
    return (
      <>
        <input value={isian[d].referensi} maxLength={100} onChange={(e) => atur(d, { referensi: e.target.value })} placeholder={contohRef(d)} aria-invalid={!!ganda || undefined} />
        <PesanGanda pesan={ganda ? [ganda] : []} />
      </>
    );
  };

  const judulForm = `${K.tombol} ${jml(isi.length)} kegiatan${banyak ? "" : ` ${grup[0].dana}`}`;
  // Sahkan belanja RM (dicairkan otomatis): rekap pencairannya dibuat mengikuti pengesahan ini
  const adaOtomatis = !cair && isiKini.some((k) => !k.pencairan && cairOtomatis(k.dana));
  const catatanOtomatis = adaOtomatis
    ? " Rekap pencairan RM dibuat otomatis dengan tanggal, No. dokumen, dan catatan yang sama, lalu tampil di Riwayat Pencairan RM."
    : "";
  return (
    <>
    <Modal
      title={judulForm}
      description={
        banyak
          ? `Kegiatan terpilih dibagi menjadi ${grup.length} rekap ${K.proses}, satu untuk setiap sumber dana. Setelah ${K.kata}, kegiatan pindah ke Riwayat${cair ? " dan masuk Daftar Pengesahan" : ""}.${catatanOtomatis}`
          : `Kegiatan terpilih menjadi satu rekap ${K.proses} dan pindah ke Riwayat${cair ? ", lalu masuk Daftar Pengesahan" : ""}.${catatanOtomatis}`
      }
      submitLabel={K.tombol}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={terkunci}
    >
      <Field label={K.labelTanggal} full={banyak}>
        <input type="date" value={tgl} min={minTanggal || undefined} onChange={(e) => setTgl(e.target.value)} />
      </Field>
      {!banyak &&
        (cair ? (
          <>
            <Field label="Jenis pembayaran">{isianJenis()}</Field>
            <Field label={K.labelRef} full>
              {isianRef(grup[0].dana)}
            </Field>
          </>
        ) : (
          <Field label={K.labelRef}>{isianRef(grup[0].dana)}</Field>
        ))}
      {banyak &&
        grup.map((g) => (
          <div className="full grup-rekap" key={g.dana}>
            <h4>
              <BadgeDana dana={g.dana} />
              <span>
                {jml(g.isi.length)} kegiatan · <b className="num">{rupiah(totalNilai(g.isi))}</b>
              </span>
            </h4>
            {cair && <Field label="Jenis pembayaran">{isianJenis()}</Field>}
            <Field label={K.labelRef} full={!cair}>
              {isianRef(g.dana)}
            </Field>
          </div>
        ))}
      <Field label="Catatan (opsional)" full>
        <textarea rows={2} maxLength={500} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder={contohCatatan} />
      </Field>
      <RingkasanJenis grup={grup} banyak={banyak} proses={K.proses} onIntip={() => setIntip(true)} />
      <CekAnggaran anggaran={anggaran} />
    </Modal>
    {/* di luar form Cairkan/Sahkan: lapisan modal tersendiri (tidak boleh ada form bersarang) */}
    {intip && (
      <RincianKegiatan
        judul={`Rincian ${K.proses} · ${jml(isi.length)} kegiatan${banyak ? "" : ` ${grup[0].dana}`}`}
        proses={K.proses}
        tanggalRekap={tgl}
        grup={grup}
        banyak={banyak}
        anggaran={cair ? undefined : anggaran}
        onGantiMak={!cair && boleh("pengesahan.sahkan") ? gantiMakKegiatan : undefined}
        onClose={() => setIntip(false)}
      />
    )}
    </>
  );
}

/* ---------- Ringkasan per jenis belanja (form Cairkan / Sahkan) ---------- */
const URUT_JENIS = ["Pegawai", "Barang", "Modal", "Lainnya"] as const;
const infoJenis = (j: string) =>
  JENIS_BELANJA.find((x) => x.kode === j) ?? { kode: j, nama: "Belanja Lainnya", akun: "", warna: "var(--muted)" };
/** Kelompokkan kegiatan per jenis belanja (dari kode akun) dengan urutan tetap Pegawai, Barang, Modal */
function perJenis(xs: Kegiatan[]) {
  const peta = new Map<string, Kegiatan[]>();
  for (const k of xs) {
    const j = jenisBelanjaDariAkun(k.akun) ?? "Lainnya";
    peta.set(j, [...(peta.get(j) ?? []), k]);
  }
  return URUT_JENIS.filter((j) => peta.has(j)).map((j) => ({ jenis: j, isi: peta.get(j)!, total: totalNilai(peta.get(j)!) }));
}

/**
 * Ringkas untuk pengguna & manajemen: total per jenis belanja (jumlah kegiatan, nilai, porsi dari total),
 * daftar kegiatan baru tampil lewat tombol "Intip rincian" dalam area bergulir agar modal tidak memanjang.
 */
function RingkasanJenis({
  grup,
  banyak,
  proses,
  onIntip,
}: {
  grup: { dana: Dana; isi: Kegiatan[] }[];
  banyak: boolean;
  proses: string;
  onIntip: () => void;
}) {
  const semua = grup.flatMap((g) => g.isi);
  const total = totalNilai(semua);

  return (
    <div className="full ringkas ringkas-jenis">
      {grup.map((g) => (
        <div key={g.dana} className="ringkas-grup">
          {banyak && (
            <div className="ringkas-kepala">
              <span>{NAMA_DANA[g.dana]}</span>
              <b className="num">{rupiah(totalNilai(g.isi))}</b>
            </div>
          )}
          {perJenis(g.isi).map((j) => {
            const info = infoJenis(j.jenis);
            const porsi = total ? (j.total / total) * 100 : 0;
            return (
              <div key={j.jenis} className="jenis-baris">
                <span className="jenis-nama">
                  <i style={{ background: info.warna }} aria-hidden="true" />
                  {info.nama}
                  <small>{jml(j.isi.length)} kegiatan</small>
                </span>
                <b className="num">{rupiah(j.total)}</b>
                <span className="jenis-bar" title={`${desimal(porsi)}% dari total ${proses}`}>
                  <i style={{ width: `${porsi}%`, background: info.warna }} />
                </span>
              </div>
            );
          })}
        </div>
      ))}
      <div className="total">
        <span>
          Total {proses} · {jml(semua.length)} kegiatan
        </span>
        <b className="num">{rupiah(total)}</b>
      </div>
      <button type="button" className="intip-rinci" onClick={onIntip}>
        <Icon name="eye" />
        Intip rincian {jml(semua.length)} kegiatan
      </button>
    </div>
  );
}

/**
 * Tabel lengkap kegiatan yang akan dicairkan/disahkan — modal besar di atas form.
 * Dikelompokkan per jenis belanja (subtotal), bisa dicari, dan diunduh ke Excel.
 * Pengesahan: kegiatan yang MAK-nya kekurangan sisa anggaran ditandai merah dan MAK-nya bisa langsung diganti.
 * Esc: tutup daftar pilihan MAK → batalkan ganti MAK → tutup modal ini (form di belakangnya tetap terbuka).
 */
function RincianKegiatan({
  judul,
  proses,
  tanggalRekap,
  grup,
  banyak,
  anggaran,
  onGantiMak,
  onClose,
}: {
  judul: string;
  proses: string;
  tanggalRekap: string;
  grup: { dana: Dana; isi: Kegiatan[] }[];
  banyak: boolean;
  /** hasil cek sisa anggaran per MAK (hanya pengesahan) */
  anggaran?: StatusAnggaran;
  /** ganti MAK satu kegiatan; true bila berhasil (hanya pemegang izin pengesahan.sahkan) */
  onGantiMak?: (id: string, mak: string, alasan?: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { namaUnit, namaAkun } = useStore();
  const [cari, setCari] = useState("");
  const [ubahId, setUbahId] = useState<string | null>(null);
  const [makBaru, setMakBaru] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  /** pilihan MAK pengganti dari FA Detail tahun dokumen yang sedang diganti */
  const { daftarMak, memuat: memuatMak } = useMakTahun(grup.flatMap((g) => g.isi).find((k) => k.id === ubahId)?.tanggal);
  const tutupRef = useRef(onClose);
  tutupRef.current = onClose;
  const ubahRef = useRef(ubahId);
  ubahRef.current = ubahId;
  const tombolTutup = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    tombolTutup.current?.focus();
    // fase capture + stopPropagation: Esc tidak sampai ke form Cairkan/Sahkan di belakang
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // daftar pilihan MAK sedang terbuka: biar Combobox yang menutupnya (ia menghentikan Esc sendiri)
      if (e.target instanceof Element && e.target.closest(".combo.buka")) return;
      e.stopPropagation();
      if (ubahRef.current) setUbahId(null);
      else tutupRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Sisa anggaran per MAK (pengesahan): kegiatan yang MAK-nya tidak cukup ditandai merah
  const petaAnggaran = anggaran?.status === "siap" ? new Map(anggaran.data.map((a) => [kunciMak(a.mak, a.tahun), a])) : null;
  const statusMak = (k: Kegiatan) => petaAnggaran?.get(kunciMak(k.mak, k.tanggal.slice(0, 4))) ?? petaAnggaran?.get(k.mak);
  const kurangKegiatan = (k: Kegiatan) => {
    const a = statusMak(k);
    return a ? !cukup(a) : false;
  };
  const makKurang = anggaran?.status === "siap" ? anggaran.data.filter((a) => !cukup(a)) : [];
  const makTanpaFa = makKurang.filter((a) => !a.ada).length;
  const opsiMak = (k: Kegiatan): OpsiCombo[] =>
    daftarMak
      .filter((m) => m.dana === k.dana && m.kode !== k.mak)
      .map((m) => ({ value: m.kode, label: m.kode, mono: true, keterangan: `${m.akunUraian} · ${m.subKomponen.uraian}`, info: `sisa ${rupiahSingkat(m.sisa)}` }));
  const simpanMak = async (k: Kegiatan) => {
    if (!onGantiMak || !makBaru) return;
    setMenyimpan(true);
    const a = statusMak(k);
    const alasan = !a || cukup(a) ? undefined : a.ada ? "Sisa anggaran MAK lama tidak mencukupi saat pengesahan" : "MAK lama belum ada di FA Detail saat pengesahan";
    const ok = await onGantiMak(k.id, makBaru, alasan);
    setMenyimpan(false);
    if (ok) setUbahId(null);
  };

  const semua = grup.flatMap((g) => g.isi);
  const total = totalNilai(semua);
  const q = cari.trim().toLowerCase();
  const cocok = (k: Kegiatan) =>
    !q || [k.uraian, k.noDokumen, k.jenisDokumen, namaUnit(k.unit), k.mak, k.penyedia, namaAkun(k.akun)].join(" ").toLowerCase().includes(q);
  const kelompok = grup.flatMap((g) =>
    perJenis(g.isi).map((j) => ({
      kunci: `${g.dana}-${j.jenis}`,
      label: `${banyak ? `${g.dana} · ` : ""}${infoJenis(j.jenis).nama}`,
      warna: infoJenis(j.jenis).warna,
      isi: j.isi.filter(cocok),
      jumlahSemua: j.isi.length,
    })),
  );
  const urut = kelompok.flatMap((x) => x.isi.map((k, i) => ({ k, no: i + 1, kunci: x.kunci })));
  const tampil = urut.length;
  const hal = useHalaman(urut, q);
  /** halaman tempat kegiatan bertanda merah berada, supaya tidak terlewat */
  const halamanKurang = [...new Set(urut.flatMap((x, i) => (kurangKegiatan(x.k) ? [Math.floor(i / hal.ukuran) + 1] : [])))];
  const KOLOM = 8;

  const unduh = () => {
    const kepala = ["No", "Tanggal", "Uraian Kegiatan", "No. Dokumen", "Jenis Dokumen", "Unit Kerja", "MAK", "Uraian Akun", "Penyedia / Penerima", "Jenis Belanja", "Sumber Dana", "Nilai"];
    let no = 0;
    const baris = grup.flatMap((g) =>
      perJenis(g.isi).flatMap((j) =>
        j.isi.map((k) => [++no, tanggal(k.tanggal), k.uraian, k.noDokumen, k.jenisDokumen, namaUnit(k.unit), k.mak, namaAkun(k.akun), k.penyedia, infoJenis(j.jenis).nama, k.dana, k.nilai]),
      ),
    );
    const blob = buatXlsx([
      {
        nama: "Rincian",
        lebar: [6, 14, 44, 28, 14, 28, 30, 30, 28, 18, 12, 16],
        baris: [kepala, ...baris, [null, null, `Total ${proses} · ${semua.length} kegiatan`, null, null, null, null, null, null, null, null, total]],
        judul: true,
        teks: [3, 6],
        tebal: [baris.length + 1],
      },
    ]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rincian-${proses}-${banyak ? "RM-BLU" : grup[0].dana}-${tanggalRekap}.xlsx`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal rincian-modal" role="dialog" aria-modal="true" aria-label={judul}>
        <div className="mhead">
          <h3>{judul}</h3>
          <button ref={tombolTutup} type="button" className="more" onClick={onClose} aria-label="Tutup">
            <Icon name="close" size={16} />
          </button>
        </div>
        <p>
          Tanggal {proses} {tanggal(tanggalRekap)} · total <b className="num">{rupiah(total)}</b>. Dikelompokkan per jenis belanja.
        </p>
        {anggaran?.status === "memuat" && <div className="rincian-info">Memeriksa sisa anggaran per MAK…</div>}
        {anggaran?.status === "gagal" && (
          <div className="rincian-peringatan" role="alert">
            <Icon name="info" />
            <span>Sisa anggaran tidak dapat diperiksa: {anggaran.pesan}</span>
          </div>
        )}
        {anggaran?.status === "siap" &&
          (makKurang.length > 0 ? (
            <div className="rincian-peringatan" role="alert">
              <Icon name="info" />
              <span>
                <b>{jml(semua.filter(kurangKegiatan).length)} kegiatan</b> memakai {jml(makKurang.length)} MAK yang{" "}
                {makTanpaFa === 0 ? "sisa anggarannya tidak mencukupi" : makTanpaFa === makKurang.length ? "belum ada di FA Detail" : "belum ada di FA Detail atau sisa anggarannya tidak mencukupi"}{" "}
                (ditandai merah{hal.jumlahHalaman > 1 && halamanKurang.length > 0 && `, di halaman ${halamanKurang.join(", ")}`}), sehingga belum bisa disahkan. {makTanpaFa > 0 && "Minta Perencanaan mengunggah revisi FA Detail yang memuat MAK itu. "}
                {onGantiMak ? "Ganti MAK-nya lewat tombol Ganti MAK, atau lepas centangnya dari Daftar Pengesahan." : "Lepas centangnya dari Daftar Pengesahan."}
              </span>
            </div>
          ) : (
            <div className="rincian-aman">
              <Icon name="check" />
              <span>Sisa anggaran semua MAK mencukupi.</span>
            </div>
          ))}
        <div className="rincian-atas">
          <div className="rincian-chip">
            {grup.flatMap((g) =>
              perJenis(g.isi).map((j) => (
                <span key={`${g.dana}-${j.jenis}`} className="chip-jenis">
                  <i style={{ background: infoJenis(j.jenis).warna }} aria-hidden="true" />
                  {banyak ? `${g.dana} · ` : ""}
                  {infoJenis(j.jenis).nama} <b className="num">{rupiah(j.total)}</b>
                </span>
              )),
            )}
          </div>
          <SearchBox id="rincian-cari" value={cari} onChange={setCari} placeholder="Cari uraian, no. dokumen, unit, penyedia" />
        </div>
        <section ref={hal.ref} aria-label="Daftar kegiatan">
        <div className="tw rincian-tw">
          <table className="rincian-tabel">
            <thead>
              <tr>
                <th className="r">No</th>
                <th>Uraian Kegiatan</th>
                <th>No. Dokumen · Tanggal</th>
                <th>Jenis Dokumen</th>
                <th>Unit Kerja</th>
                <th>MAK / Akun</th>
                <th>Penyedia / Penerima</th>
                <th className="r">Nilai</th>
              </tr>
            </thead>
            <tbody>
              {tampil === 0 && <EmptyRow cols={KOLOM}>Tidak ada kegiatan yang cocok dengan pencarian.</EmptyRow>}
              {kelompok
                .map((x) => ({ ...x, baris: hal.tampil.filter((b) => b.kunci === x.kunci) }))
                .filter((x) => x.baris.length > 0)
                .map((x) => (
                  <Fragment key={x.kunci}>
                    <tr className="rincian-grup">
                      <td colSpan={KOLOM}>
                        <i style={{ background: x.warna }} aria-hidden="true" />
                        {x.label} · {jml(x.jumlahSemua)} kegiatan
                      </td>
                    </tr>
                    {x.baris.map(({ k, no }) => {
                      const a = statusMak(k);
                      const kurang = a ? !cukup(a) : false;
                      return (
                        <Fragment key={k.id}>
                          <tr className={kurang ? "kurang" : undefined}>
                            <td className="r num">{no}</td>
                            <td className="rincian-uraian">{k.uraian}</td>
                            <td>
                              <span className="mono">{k.noDokumen || "-"}</span>
                              <small className="sub-ref">{tanggal(k.tanggal)}</small>
                            </td>
                            <td>
                              <Badge tone={infoJenisDokumen(k.jenisDokumen).tone}>{k.jenisDokumen}</Badge>
                            </td>
                            <td>{namaUnit(k.unit)}</td>
                            <td>
                              <span className="mono">{k.mak || k.akun}</span>
                              <small className="sub-ref">{namaAkun(k.akun)}</small>
                              {kurang && a && (
                                <small className="mak-kurang">
                                  {a.ada
                                    ? `Sisa ${rupiah(Math.max(0, sisaMak(a)))} · diusulkan ${rupiah(a.usul)} · kurang ${rupiah(a.usul - sisaMak(a))}`
                                    : "Belum ada di FA Detail"}
                                </small>
                              )}
                              {onGantiMak && ubahId !== k.id && (
                                <button
                                  type="button"
                                  className={`ganti-mak ${kurang ? "darurat" : ""}`}
                                  onClick={() => {
                                    setUbahId(k.id);
                                    setMakBaru("");
                                  }}
                                >
                                  <Icon name="edit" />
                                  Ganti MAK
                                </button>
                              )}
                            </td>
                            <td>{k.penyedia || "-"}</td>
                            <td className={`r num ${kurang ? "nilai-kurang" : ""}`}>
                              <b>{rupiah(k.nilai)}</b>
                              {kurang && <small className="sub-ref">{a?.ada ? "pagu kurang" : "tanpa pagu"}</small>}
                            </td>
                          </tr>
                          {onGantiMak && ubahId === k.id && (
                            <tr className="rincian-ganti">
                              <td colSpan={KOLOM}>
                                <div className="ganti-mak-isi">
                                  <span className="ganti-mak-judul">
                                    MAK baru untuk <b>{k.uraian}</b> · sumber dana {k.dana}
                                  </span>
                                  <div className="ganti-mak-combo">
                                    <Combobox
                                      value={makBaru}
                                      onChange={setMakBaru}
                                      opsi={opsiMak(k)}
                                      placeholder="Pilih MAK pengganti"
                                      teksCari="Cari kode MAK atau uraian akun…"
                                      kosong={memuatMak ? "Memuat MAK…" : `Tidak ada MAK ${k.dana} lain di Kertas Kerja POK`}
                                    />
                                  </div>
                                  <button type="button" className="btn soft sm" onClick={() => setUbahId(null)} disabled={menyimpan}>
                                    Batal
                                  </button>
                                  <button type="button" className="btn dark sm" onClick={() => simpanMak(k)} disabled={!makBaru || menyimpan}>
                                    {menyimpan ? "Menyimpan…" : "Simpan MAK"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {/* subtotal di akhir kelompoknya, jadi hanya di halaman terakhir kelompok itu */}
                    {x.baris.at(-1)?.no === x.isi.length && (
                      <tr className="rincian-sub">
                        <td colSpan={KOLOM - 1}>Subtotal {x.label}</td>
                        <td className="r num">{rupiah(totalNilai(x.isi))}</td>
                      </tr>
                    )}
                  </Fragment>
                ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={KOLOM - 1}>
                  Total {proses} · {jml(semua.length)} kegiatan
                  {q && ` (menampilkan ${jml(tampil)} hasil pencarian)`}
                </td>
                <td className="r num">{rupiah(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />}
        </section>
        <div className="mfoot">
          <button type="button" className="btn soft" onClick={unduh}>
            <Icon name="download" />
            Unduh Excel
          </button>
          <button type="button" className="btn dark" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Cek sisa anggaran per MAK (form Sahkan) ---------- */
function CekAnggaran({ anggaran }: { anggaran: StatusAnggaran }) {
  if (anggaran.status === "-") return null;
  // MAK yang kurang ditampilkan paling atas
  const data = anggaran.status === "siap" ? [...anggaran.data].sort((a, b) => Number(cukup(a)) - Number(cukup(b)) || a.mak.localeCompare(b.mak)) : [];
  const kurang = data.filter((a) => !cukup(a));
  const tanpaFa = [...new Set(data.filter((a) => a.faAda === false).map((a) => a.tahun))];
  /** FA Detail tahunnya ada, tetapi MAK ini belum tercantum (mis. ditulis manual di Kwitansi/Kontrak) */
  const belumAda = data.filter((a) => a.faAda !== false && !a.ada);
  const paguKurang = kurang.filter((a) => a.ada);
  return (
    <div className="full cek-anggaran" aria-live="polite">
      <div className="cek-anggaran-kepala">
        <b>Sisa anggaran per MAK</b>
        <span>FA Detail tahun dokumen dikurangi kegiatan yang sudah disahkan tetapi belum termasuk realisasinya</span>
      </div>
      {anggaran.status === "memuat" && <p className="cek-anggaran-info">Memeriksa sisa anggaran…</p>}
      {anggaran.status === "gagal" && (
        <p className="cek-anggaran-info">Sisa anggaran belum bisa ditampilkan ({anggaran.pesan}). Database tetap memeriksanya saat disahkan.</p>
      )}
      {data.length > 0 && (
        <ul className="daftar-anggaran">
          {data.map((a) => {
            const ok = cukup(a);
            const sisa = sisaMak(a);
            return (
              <li key={kunciMak(a.mak, a.tahun)} className={ok ? undefined : "kurang"}>
                <div className="da-kepala">
                  <span>
                    <span className="mono">{a.mak}</span>
                    {a.tahun ? ` · TA ${a.tahun}` : ""}
                  </span>
                  {a.faAda === false ? (
                    <Status tone="b">FA Detail TA {a.tahun} belum diunggah</Status>
                  ) : !a.ada ? (
                    <Status tone="b">Belum ada di FA Detail</Status>
                  ) : ok ? (
                    <Status tone="g">Cukup</Status>
                  ) : (
                    <Status tone="b">Kurang {rupiah(a.usul - sisa)}</Status>
                  )}
                </div>
                <div className="da-angka">
                  <span>
                    Akan disahkan <b className="num">{rupiah(a.usul)}</b> · {jml(a.jumlah)} kegiatan
                  </span>
                  {a.ada && (
                    <span>
                      Sisa anggaran <b className="num">{rupiah(sisa)}</b>
                    </span>
                  )}
                </div>
                {a.ada && a.terpakai > 0 && (
                  <small>
                    Sisa FA Detail {rupiah(a.sisaFa ?? 0)} − {rupiah(a.terpakai)} sudah disahkan, belum termasuk realisasi FA Detail
                  </small>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {kurang.length > 0 && (
        <p className="cek-anggaran-galat">
          <Icon name="lock" />
          <span>
            {tanpaFa.length > 0
              ? `FA Detail TA ${tanpaFa.join(", ")} belum diunggah, sehingga dokumen tahun itu belum bisa disahkan. Minta bagian Perencanaan mengunggahnya, atau hapus centang dokumennya. `
              : ""}
            {belumAda.length > 0 &&
              `${jml(belumAda.length)} MAK belum ada di FA Detail, sehingga belum bisa disahkan. Minta bagian Perencanaan merevisi kertas kerja dan mengunggah FA Detail terbaru, atau hapus centang kegiatannya. `}
            {paguKurang.length > 0 && (
              <>
                Sisa anggaran tidak mencukupi untuk {jml(paguKurang.length)} MAK, sehingga belum bisa disahkan. Buka{" "}
                <b>Intip rincian</b> untuk melihat kegiatannya dan mengganti MAK, hapus centang kegiatan pada MAK tersebut, atau unggah FA Detail terbaru.
              </>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

/* =========================================================
   Riwayat: tabel rekapan → tombol aksi menampilkan daftar kegiatan rekap tersebut
   ========================================================= */
function RiwayatRekap({
  jenis,
  dana,
  daftar,
  daftarLain,
  tahunLain,
  otomatis,
  onPindahDana,
  bisa,
  baru,
}: {
  jenis: JenisRekap;
  dana: Dana;
  /** rekap dana ini */
  daftar: Rekap[];
  /** rekap dana lain (untuk ajakan pindah tabel saat mencari) */
  daftarLain: Rekap[];
  /** rekap tahun anggaran lain (untuk ajakan pindah tahun saat mencari) */
  tahunLain: { r: Rekap; tahun: number }[];
  /** Pencairan RM: belanja yang dicairkan otomatis dan belum disahkan (baris "Pencairan otomatis" paling atas) */
  otomatis: Kegiatan[];
  onPindahDana: (d: Dana) => void;
  bisa: boolean;
  baru: string[];
}) {
  const K = KONFIG[jenis];
  const cair = jenis === "pencairan";
  const { kegiatan, infoPengguna, tahunAktif: tahun } = useStore();
  const [bayar, setBayar] = useState<FilterBayar>("Semua");
  const [cari, setCari] = useState("");
  /** nomor rekap yang sedang dibuka (tabel rekapan diganti daftar kegiatannya) */
  const [aktif, setAktif] = useState<string | null>(null);
  const [dibatalkan, setDibatalkan] = useState<Rekap | null>(null);

  // Kegiatan per nomor rekap
  const isi = useMemo(() => {
    const peta = new Map<string, Kegiatan[]>();
    for (const k of kegiatan) {
      const nomor = cair ? k.pencairan?.nomor : k.pengesahan?.nomor;
      if (!nomor) continue;
      if (!peta.has(nomor)) peta.set(nomor, []);
      peta.get(nomor)!.push(k);
    }
    for (const xs of peta.values()) xs.sort((a, b) => a.id.localeCompare(b.id));
    return peta;
  }, [kegiatan, cair]);

  const cocok = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (r: Rekap) =>
      (bayar === "Semua" || r.jenisBayar === bayar) &&
      (!q ||
        [
          labelRekap(r),
          r.nomor,
          r.referensi ?? "",
          r.catatan ?? "",
          infoPengguna(r.dibuatOleh).nama,
          ...(isi.get(r.nomor) ?? []).flatMap((k) => [k.id, k.uraian, k.noDokumen, k.penyedia]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q));
  }, [bayar, cari, isi, infoPengguna]);
  const baris = useMemo(() => daftar.filter(cocok), [daftar, cocok]);
  // Baris semu "Pencairan otomatis": belum punya nomor/tanggal — keduanya mengikuti pengesahan
  const rekapOtomatis = useMemo<Rekap | null>(
    () =>
      otomatis.length
        ? { nomor: NOMOR_OTOMATIS, jenisRekap: "pencairan", tanggal: "", dana, jenisBayar: "LS", jumlah: otomatis.length, total: totalNilai(otomatis), dibuatOleh: "", dibuatPada: "" }
        : null,
    [otomatis, dana],
  );
  const qOto = cari.trim().toLowerCase();
  const tampilOtomatis =
    rekapOtomatis !== null &&
    (bayar === "Semua" || bayar === "LS") &&
    (!qOto ||
      ["pencairan otomatis", "menunggu pengesahan", ...otomatis.flatMap((k) => [k.id, k.uraian, k.noDokumen, k.penyedia])].join(" ").toLowerCase().includes(qOto));

  const hal = useHalaman(baris);
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  // Pindah tabel RM ⇄ BLU atau tahun anggaran: kembali ke tabel rekapan halaman pertama
  const tabel = `${dana}|${tahun}`;
  const [tabelTadi, setTabelTadi] = useState(tabel);
  if (tabelTadi !== tabel) {
    setTabelTadi(tabel);
    setAktif(null);
    hal.awal();
  }
  const adaFilter = bayar !== "Semua" || cari !== "";
  const cocokLain = adaFilter ? daftarLain.filter(cocok).length : 0;
  const reset = () => {
    setBayar("Semua");
    setCari("");
    hal.awal();
  };
  /** Ganti tampilan: tabel rekapan ⇄ daftar kegiatan satu rekap (layar kembali ke judul panel) */
  const gantiTampilan = (nomor: string | null) => {
    setAktif(nomor);
    const el = hal.ref.current;
    if (el && el.getBoundingClientRect().top < 0) {
      const halus = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: halus ? "smooth" : "auto", block: "start" });
    }
  };

  const rekapAktif = aktif === NOMOR_OTOMATIS ? (rekapOtomatis ?? undefined) : aktif ? daftar.find((r) => r.nomor === aktif) : undefined;
  const labelTgl = cair ? "Tgl. Pencairan" : "Tgl. Pengesahan";
  const labelNominal = cair ? "Nominal Pencairan" : "Nominal Pengesahan";
  const total = jumlah(baris.map((r) => r.total));

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`${K.riwayat} ${dana}`}>
      {rekapAktif ? (
        <DetailRekap
          r={rekapAktif}
          jenis={jenis}
          dok={rekapAktif.nomor === NOMOR_OTOMATIS ? otomatis : (isi.get(rekapAktif.nomor) ?? [])}
          bisa={bisa}
          baru={baru.includes(rekapAktif.nomor)}
          onKembali={() => gantiTampilan(null)}
          onBatal={() => setDibatalkan(rekapAktif)}
        />
      ) : (
        <>
          <div className="ph">
            <div>
              <h3>
                {K.riwayat} {dana}
              </h3>
              <p className="sub">
                {jml(baris.length)} rekap {NAMA_DANA[dana]} · {jml(jumlah(baris.map((r) => r.jumlah)))} kegiatan · total {rupiah(total)}
                {tampilOtomatis && ` · ${jml(otomatis.length)} kegiatan dicairkan otomatis (${rupiah(totalNilai(otomatis))}) menunggu pengesahan`}
              </p>
            </div>
            <div className="tbar filter-kegiatan">
              {cair && (
                <Saring<FilterBayar>
                  label="Jenis pembayaran"
                  value={bayar}
                  onChange={saring(setBayar)}
                  opsi={[{ value: "Semua", label: "Semua jenis" }, ...JENIS_PENCAIRAN.map((j) => ({ value: j.value, label: j.value }))]}
                />
              )}
              <SearchBox id={`${jenis}-riwayat-cari`} value={cari} onChange={saring(setCari)} placeholder="Cari rekap atau kegiatan" />
              {adaFilter && (
                <button type="button" className="btn soft sm" onClick={reset}>
                  <Icon name="close" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <DiTabelLain jumlah={cocokLain} dana={lawan(dana)} satuan="rekap" onBuka={() => onPindahDana(lawan(dana))} />
          {adaFilter && <DiTahunLain tahun={tahunLain.filter((x) => cocok(x.r)).map((x) => x.tahun)} satuan="rekap yang cocok" />}
          <div className="tw stack">
            <table className="tabel-rekap">
              <thead>
                <tr>
                  <th>Uraian</th>
                  <th>{labelTgl}</th>
                  <th className="r">{labelNominal}</th>
                  <th className="r">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {tampilOtomatis && rekapOtomatis && hal.halaman === 1 && (
                  <tr className="bisa-klik baris-otomatis" onClick={() => gantiTampilan(NOMOR_OTOMATIS)}>
                    <td className="main">
                      <span className="uraian-rekap">
                        <span className="judul-rekap">
                          <b>Pencairan otomatis</b>
                          <span className="badge i">{dana}</span>
                        </span>
                        <small>
                          {jml(otomatis.length)} kegiatan · LS · dianggap sudah dicairkan saat dicatat, siap disahkan
                        </small>
                        <span className="status-rekap-baris">
                          <Status tone="w">Menunggu pengesahan</Status>
                        </span>
                      </span>
                    </td>
                    <td data-label={labelTgl}>
                      <span className="note">mengikuti pengesahan</span>
                    </td>
                    <td className="r num" data-label={labelNominal}>
                      <b>{rupiah(rekapOtomatis.total)}</b>
                    </td>
                    <td className="r aksi-rekap">
                      <button
                        type="button"
                        className="btn soft sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          gantiTampilan(NOMOR_OTOMATIS);
                        }}
                        aria-label="Lihat daftar kegiatan pencairan otomatis"
                      >
                        <Icon name="eye" />
                        Lihat daftar
                      </button>
                    </td>
                  </tr>
                )}
                {baris.length === 0 ? (
                  tampilOtomatis ? null : (
                  <EmptyRow cols={4}>
                    {daftar.length === 0
                      ? cair && cairOtomatis(dana)
                        ? `Belum ada belanja ${dana}. Belanja ${dana} yang dicatat otomatis tampil di sini sebagai Pencairan otomatis, siap disahkan.`
                        : `Belum ada rekap ${K.proses} ${dana}. Rekap terbentuk saat kegiatan di Daftar dicentang lalu ${K.kata}.`
                      : `Tidak ada rekap ${dana} yang cocok dengan filter.`}
                  </EmptyRow>
                  )
                ) : (
                  hal.tampil.map((r) => {
                    const dok = isi.get(r.nomor) ?? [];
                    const disahkan = cair ? dok.filter((k) => k.pengesahan).length : 0;
                    const sorot = baru.includes(r.nomor);
                    return (
                      <tr key={r.nomor} className={`bisa-klik ${sorot ? "baru" : ""}`} onClick={() => gantiTampilan(r.nomor)}>
                        <td className="main">
                          <span className="uraian-rekap">
                            <span className="judul-rekap">
                              <b>{labelRekap(r)}</b>
                              {sorot && <span className="badge g">Baru</span>}
                            </span>
                            <small>
                              <span className="mono">{r.nomor}</span> · {jml(r.jumlah)} kegiatan
                              {r.jenisBayar ? ` · ${r.jenisBayar}` : ""}
                              {r.referensi ? ` · No. ${r.referensi}` : ""}
                              {r.dariPengesahan ? ` · otomatis, mengikuti ${r.dariPengesahan}` : ""}
                            </small>
                            {cair && (
                              <span className="status-rekap-baris">
                                {dok.length > 0 && disahkan === dok.length ? (
                                  <Status tone="g">Disahkan semua</Status>
                                ) : disahkan > 0 ? (
                                  <Status tone="i">
                                    {jml(disahkan)}/{jml(dok.length)} disahkan
                                  </Status>
                                ) : (
                                  <Status tone="w">Menunggu pengesahan</Status>
                                )}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="num" data-label={labelTgl}>
                          {tanggal(r.tanggal)}
                        </td>
                        <td className="r num" data-label={labelNominal}>
                          <b>{rupiah(r.total)}</b>
                        </td>
                        <td className="r aksi-rekap">
                          <button
                            type="button"
                            className="btn soft sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              gantiTampilan(r.nomor);
                            }}
                            aria-label={`Lihat daftar kegiatan ${labelRekap(r)}`}
                          >
                            <Icon name="eye" />
                            Lihat daftar
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {baris.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>
                      Total {jml(baris.length)} rekap {dana}
                      {hal.jumlahHalaman > 1 && <span className="note"> (semua halaman)</span>}
                    </td>
                    <td className="r num">{rupiah(total)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="rekap" onPindah={hal.pindah} />
        </>
      )}

      {dibatalkan && (
        <KonfirmasiBatal
          r={dibatalkan}
          jenis={jenis}
          onClose={() => setDibatalkan(null)}
          onBatal={() => {
            setDibatalkan(null);
            gantiTampilan(null);
          }}
        />
      )}
    </section>
  );
}

/* ---------- Daftar kegiatan dalam satu rekap (menggantikan tabel rekapan) ---------- */
function DetailRekap({
  r,
  jenis,
  dok,
  bisa,
  baru,
  onKembali,
  onBatal,
}: {
  r: Rekap;
  jenis: JenisRekap;
  dok: Kegiatan[];
  bisa: boolean;
  baru: boolean;
  onKembali: () => void;
  onBatal: () => void;
}) {
  const K = KONFIG[jenis];
  const cair = jenis === "pencairan";
  const { infoPengguna, rekap } = useStore();
  const [dicetak, setDicetak] = useState<Kegiatan | null>(null);
  /** baris semu "Pencairan otomatis" (belanja RM yang belum disahkan): tanpa nomor, tanggal, dan tombol batal */
  const semu = r.nomor === NOMOR_OTOMATIS;
  // Rekap pencairan yang sebagian kegiatannya sudah disahkan tidak boleh dibatalkan
  const disahkan = cair ? dok.filter((k) => k.pengesahan) : [];
  const nomorSah = [...new Set(disahkan.map((k) => k.pengesahan!.nomor))];
  const terkunci = cair && disahkan.length > 0;
  // Pengesahan RM: rekap pencairan otomatis yang mengikutinya
  const cairIkut = cair ? undefined : rekap.find((x) => x.jenisRekap === "pencairan" && x.dariPengesahan === r.nomor);
  const kolomAkhir = cair ? "Pengesahan" : "Pencairan";
  const hal = useHalaman(dok, r.nomor);

  return (
    <>
      <div className="kembali-rekap">
        <button type="button" className="btn soft sm" onClick={onKembali}>
          <Icon name="chevron" className="kiri" />
          Kembali ke tabel rekapan
        </button>
      </div>
      <div className="ph">
        <div>
          <h3>
            {labelRekap(r)} {baru && <span className="badge g">Baru</span>}
          </h3>
          <p className="sub">
            {semu ? (
              <>
                Belanja {r.dana} yang dianggap sudah dicairkan saat dicatat dan menunggu pengesahan · {jml(r.jumlah)} kegiatan · total {rupiah(r.total)}
              </>
            ) : (
              <>
                Daftar kegiatan yang sudah {K.kata} · <span className="mono">{r.nomor}</span> · {jml(r.jumlah)} kegiatan · total {rupiah(r.total)}
              </>
            )}
          </p>
        </div>
        {bisa && !semu && (
          <button type="button" className="btn danger sm" disabled={terkunci} onClick={onBatal} title={terkunci ? "Batalkan rekap pengesahannya terlebih dahulu" : undefined}>
            <Icon name="close" />
            Batalkan rekap
          </button>
        )}
      </div>

      <dl className="info-rekap-detail">
        <div>
          <dt>{K.labelTanggal}</dt>
          <dd className={semu ? "kosong" : undefined}>{semu ? "mengikuti tanggal pengesahan" : tanggal(r.tanggal)}</dd>
        </div>
        <div>
          <dt>Sumber dana</dt>
          <dd>
            <BadgeDana dana={r.dana} /> {NAMA_DANA[r.dana as Dana] ?? r.dana}
          </dd>
        </div>
        {r.jenisBayar && (
          <div>
            <dt>Jenis pembayaran</dt>
            <dd>
              <Badge tone={TONE_JENIS_BAYAR[r.jenisBayar]}>{r.jenisBayar}</Badge>
            </dd>
          </div>
        )}
        <div>
          <dt>{K.refSingkat}</dt>
          <dd className={r.referensi ? "mono" : "kosong"}>{r.referensi ?? (semu ? "mengikuti No. dokumen pengesahan" : "—")}</dd>
        </div>
        {r.dariPengesahan && (
          <div>
            <dt>Mengikuti pengesahan</dt>
            <dd className="mono">{r.dariPengesahan}</dd>
          </div>
        )}
        {cairIkut && (
          <div>
            <dt>Rekap pencairan otomatis</dt>
            <dd className="mono">{cairIkut.nomor}</dd>
          </div>
        )}
        <div>
          <dt>Dibuat oleh</dt>
          <dd>
            {semu ? "Otomatis saat belanja dicatat" : infoPengguna(r.dibuatOleh).nama}
            {!semu && <small>{tanggalJam(r.dibuatPada)}</small>}
          </dd>
        </div>
        {r.catatan && (
          <div className="lebar">
            <dt>Catatan</dt>
            <dd>{r.catatan}</dd>
          </div>
        )}
      </dl>
      {semu && (
        <p className="info-akses">
          <Icon name="info" />
          <span>
            Belanja {r.dana} tidak dicentang di Daftar Pencairan. Kegiatan ini sudah masuk Daftar Pengesahan; saat disahkan, rekap pencairannya dibuat
            otomatis dengan tanggal dan No. dokumen pengesahan.
          </span>
        </p>
      )}
      {terkunci && (
        <p className="info-akses">
          <Icon name="lock" />
          <span>
            {r.dariPengesahan
              ? `Rekap ini dibuat otomatis mengikuti ${r.dariPengesahan}. Untuk membatalkannya, batalkan rekap pengesahan tersebut — rekap pencairan ini ikut terhapus.`
              : `Rekap ini tidak bisa dibatalkan karena sebagian kegiatannya sudah disahkan (${nomorSah.join(", ")}). Batalkan rekap pengesahannya terlebih dahulu.`}
          </span>
        </p>
      )}

      <section className="ada-paginasi" ref={hal.ref} aria-label="Kegiatan dalam rekap">
      <div className="tw stack">
        <table className="tabel-kegiatan">
          <thead>
            <tr>
              <KepalaKegiatan tanpaDana />
              <th>{kolomAkhir}</th>
            </tr>
          </thead>
          <tbody>
            {dok.length === 0 ? (
              <EmptyRow cols={kolomKegiatan(true) + 1}>Rincian kegiatan rekap ini tidak ditemukan.</EmptyRow>
            ) : (
              hal.tampil.map((k) => (
                <tr key={k.id}>
                  <SelKegiatan k={k} tanpaDana />
                  <td data-label={kolomAkhir}>
                    {cair ? (
                      k.pengesahan ? (
                        <span className="info-rekap">
                          <Status tone="g">Disahkan</Status>
                          <span className="info-rekap-sub">
                            <span className="mono">{k.pengesahan.nomor}</span> · {tanggal(k.pengesahan.tanggal)}
                          </span>
                        </span>
                      ) : (
                        <Status tone="w">Menunggu pengesahan</Status>
                      )
                    ) : (
                      <InfoPencairan k={k} />
                    )}
                    <span className="ikon-aksi aksi-langsung">
                      <TombolCetak k={k} onClick={() => setDicetak(k)} />
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {dok.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={kolomKegiatan(true) - 1}>
                  Total {jml(dok.length)} kegiatan
                  {hal.jumlahHalaman > 1 && <span className="note"> (semua halaman)</span>}
                </td>
                <td className="r num">{rupiah(totalNilai(dok))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={dok.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      </section>
      {dicetak && <CetakKegiatan k={dicetak} onClose={() => setDicetak(null)} />}
    </>
  );
}

/* ---------- Konfirmasi batal rekap (wajib alasan, tercatat di Riwayat Aktivitas) ---------- */
function KonfirmasiBatal({ r, jenis, onClose, onBatal }: { r: Rekap; jenis: JenisRekap; onClose: () => void; onBatal: () => void }) {
  const K = KONFIG[jenis];
  const { batalRekap, toast, rekap } = useStore();
  const [alasan, setAlasan] = useState("");
  const cairIkut = jenis === "pengesahan" ? rekap.find((x) => x.jenisRekap === "pencairan" && x.dariPengesahan === r.nomor) : undefined;

  return (
    <Modal
      title={`Batalkan ${labelRekap(r)}?`}
      description={`${jml(r.jumlah)} kegiatan dalam rekap ini kembali ke ${K.daftar}. Nomor ${r.nomor} tidak dipakai lagi; pembatalan dan alasannya tercatat di Riwayat Aktivitas.${
        cairIkut ? ` Rekap pencairan otomatis ${cairIkut.nomor} ikut dibatalkan; belanja RM-nya kembali ke baris Pencairan otomatis.` : ""
      }`}
      submitLabel="Batalkan rekap"
      bahaya
      onSubmit={async () => {
        if (alasan.trim().length < 5) {
          toast("Tuliskan alasan pembatalan (minimal 5 karakter)");
          return;
        }
        if (!(await batalRekap(jenis, r.nomor, alasan))) return;
        toast(`${labelRekap(r)} (${r.nomor}) dibatalkan · ${jml(r.jumlah)} kegiatan kembali ke ${K.daftar}`);
        onBatal();
      }}
      onClose={onClose}
    >
      <div className="full ringkas">
        <div>
          <span>Nomor rekap</span>
          <b className="mono">{r.nomor}</b>
        </div>
        <div>
          <span>Tanggal {K.proses}</span>
          <b>{tanggal(r.tanggal)}</b>
        </div>
        <div>
          <span>Sumber dana</span>
          <b>
            {r.dana}
            {r.jenisBayar ? ` · ${r.jenisBayar}` : ""}
          </b>
        </div>
        {r.referensi && (
          <div>
            <span>{K.refSingkat}</span>
            <b className="mono">{r.referensi}</b>
          </div>
        )}
        <div>
          <span>Jumlah kegiatan</span>
          <b>{jml(r.jumlah)}</b>
        </div>
        <div className="total">
          <span>Total</span>
          <b className="num">{rupiah(r.total)}</b>
        </div>
      </div>
      <Field label="Alasan pembatalan" full>
        <textarea rows={2} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Salah pilih kegiatan, SP2D belum terbit" />
      </Field>
    </Modal>
  );
}
