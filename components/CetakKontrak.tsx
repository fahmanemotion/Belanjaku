"use client";

/**
 * Pratinjau & cetak dokumen alur Kontrak (SPK), kertas A4 — format mengikuti berkas contoh
 * pengadaan langsung dengan SPK yang dipakai PPK: Nota Dinas HPS s.d. Kwitansi, BA Pembayaran, dan Daftar Kelengkapan SPK.
 * Dokumen yang tersedia mengikuti tahap paket (tahap 1 → Nota Dinas & HPS, …, tahap 7 → dokumen pembayaran).
 * Setelah dokumen pembayaran terbit, data penyedia, pejabat, serta KPA & DIPA diambil dari arsip paket (salinan saat
 * terbit); sebelumnya KPA & DIPA diambil dari Referensi → KPA & DIPA (tabel pengaturan_dokumen) tahun anggaran paket.
 * Kop, kaki, tanda tangan, dan tabel memakai komponen bersama dari CetakPengadaan.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { useStore } from "./StoreProvider";
import { INSTANSI, KOSONG, LEBAR_A4, Kaki, Kop, Kv, Rp, RpSatuan, Ttd, TtdDua, barisItem, bawahPejabat, bawahPenyedia, browserChromium } from "./CetakPengadaan";
import {
  KELENGKAPAN_PENAWARAN,
  TAHAP_KONTRAK,
  angka,
  angkaHarga,
  angkaKata,
  angkaVolume,
  barisSpesifikasi,
  dataPejabat,
  dataPenyedia,
  dendaTerlambat,
  hariTanggalKata,
  kurangPejabat,
  kurangPenyedia,
  namaHari,
  nilaiBaris,
  nipCetak,
  nomorItem,
  pisahJudul,
  tanggalSelesai,
  tanggalSk,
  tanggalSurat,
  terbilangRupiah,
  totalHps,
  totalNego,
  totalTawar,
  type Total,
} from "@/lib/pengadaan";
import type { DataKontrak, DataPejabat, DataPenyedia, ItemPaket, Paket, PengaturanDokumen, Pengguna, RefPenyedia, TahapKontrak } from "@/lib/types";

const ALAMAT = "Jalan Salodong Kelurahan Untia Kecamatan Biringkanaya Kota Makassar";
const ALAMAT_PENDEK = "Jalan Salodong Kelurahan Untia Kota Makassar";
const TELEPON = "(0411) 3616975 / (0411) 3616974";
const WEBSITE = "www.pipmakassar.ac.id";
const PIP = "PIP Makassar";

type KodeKontrak =
  | "nd" | "hps"
  | "ldp" | "jadwal" | "spek" | "dkh" | "und"
  | "tterima" | "sph" | "spekPeny" | "dkhPeny"
  | "bapp" | "baep" | "baktn" | "lampBaktn" | "bahpl"
  | "spk" | "ssuk" | "sp" | "ttDok"
  | "bapb" | "lampBapb" | "bast" | "lampBast" | "bsthp" | "ttBarang"
  | "mohon" | "resume" | "bayar" | "kw" | "kwPeny" | "cek";

/** Urutan dokumen mengikuti berkas contoh; tahap = tahap paket saat dokumen itu terbit */
export const DOKUMEN: { kode: KodeKontrak; nama: string; tahap: TahapKontrak }[] = [
  { kode: "nd", nama: "Nota Dinas", tahap: 1 },
  { kode: "hps", nama: "HPS", tahap: 1 },
  { kode: "jadwal", nama: "Jadwal Pengadaan", tahap: 2 },
  { kode: "ldp", nama: "Lembar Data Pengadaan", tahap: 2 },
  { kode: "spek", nama: "Spesifikasi Teknis", tahap: 2 },
  { kode: "dkh", nama: "Daftar Kuantitas & Harga", tahap: 2 },
  { kode: "und", nama: "Undangan", tahap: 2 },
  { kode: "tterima", nama: "Tanda Terima Penawaran", tahap: 3 },
  { kode: "sph", nama: "Surat Penawaran", tahap: 3 },
  { kode: "spekPeny", nama: "Spesifikasi (penyedia)", tahap: 3 },
  { kode: "dkhPeny", nama: "Daftar Harga (penyedia)", tahap: 3 },
  { kode: "bapp", nama: "BA Pembukaan", tahap: 4 },
  { kode: "baep", nama: "BA Evaluasi", tahap: 4 },
  { kode: "baktn", nama: "BA Klarifikasi & Negosiasi", tahap: 4 },
  { kode: "lampBaktn", nama: "Lampiran BA Negosiasi", tahap: 4 },
  { kode: "bahpl", nama: "BAHPL", tahap: 4 },
  { kode: "spk", nama: "SPK", tahap: 5 },
  { kode: "ssuk", nama: "Syarat Umum SPK", tahap: 5 },
  { kode: "sp", nama: "Surat Pesanan", tahap: 5 },
  { kode: "ttDok", nama: "Tanda Terima Dokumen", tahap: 5 },
  { kode: "bapb", nama: "BA Pemeriksaan", tahap: 6 },
  { kode: "lampBapb", nama: "Lampiran BA Pemeriksaan", tahap: 6 },
  { kode: "bast", nama: "BAST", tahap: 6 },
  { kode: "lampBast", nama: "Lampiran BAST", tahap: 6 },
  { kode: "bsthp", nama: "BA Serah Terima ke KPA", tahap: 6 },
  { kode: "ttBarang", nama: "Tanda Terima Barang", tahap: 6 },
  { kode: "mohon", nama: "Permintaan Pembayaran", tahap: 7 },
  { kode: "resume", nama: "Resume Kontrak", tahap: 7 },
  { kode: "bayar", nama: "BA Pembayaran", tahap: 7 },
  { kode: "kw", nama: "Kwitansi (KPA)", tahap: 7 },
  { kode: "kwPeny", nama: "Kwitansi Penyedia", tahap: 7 },
  { kode: "cek", nama: "Daftar Kelengkapan SPK", tahap: 7 },
];
/** Dokumen yang dicetak melintang (A4 landscape, lebar 297 mm ≈ 1123 px) */
const LANSKAP: KodeKontrak[] = ["jadwal", "lampBaktn"];
const LEBAR_A4_LANSKAP = 1123;
/** Dokumen yang mencetak data KPA / nomor DIPA */
const PAKAI_DIPA: KodeKontrak[] = ["ldp", "spk", "bsthp", "resume", "kw"];

export interface D {
  p: Paket;
  k: DataKontrak;
  ppk: DataPejabat;
  pp: DataPejabat;
  peny: DataPenyedia;
  kpa: DataPejabat;
  /** "SP DIPA- … tanggal 24 November 2025" */
  dipa: string;
  pembuat: string;
  hps: Total;
  tawar: Total;
  nego: Total;
}

export default function CetakKontrak({ p, tahap, onClose }: { p: Paket; tahap?: TahapKontrak; onClose: () => void }) {
  const { pengguna, referensi, pengaturanDokumen, catatCetakPaket } = useStore();
  const tersedia = DOKUMEN.filter((x) => x.tahap <= p.tahap);
  const [pilih, setPilih] = useState<KodeKontrak[]>(() => {
    const awal = tahap ? tersedia.filter((x) => x.tahap === tahap) : [];
    return (awal.length ? awal : tersedia).map((x) => x.kode);
  });
  const [siap, setSiap] = useState(false);
  const [skala, setSkala] = useState(1);
  const [chromium] = useState(browserChromium);
  const isiRef = useRef<HTMLDivElement>(null);
  // pratinjau diperkecil mengikuti halaman terlebar yang dipilih (melintang lebih lebar dari tegak)
  const lebarHal = pilih.some((x) => LANSKAP.includes(x)) ? LEBAR_A4_LANSKAP : LEBAR_A4;

  useEffect(() => {
    setSiap(true);
    document.body.classList.add("ada-cetak");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("ada-cetak");
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const el = isiRef.current;
    if (!el) return;
    const ukur = () => setSkala(Math.min(1, (el.clientWidth - 24) / lebarHal));
    ukur();
    const ro = new ResizeObserver(ukur);
    ro.observe(el);
    return () => ro.disconnect();
  }, [siap, lebarHal]);

  if (!siap) return null;

  // setelah dokumen pembayaran terbit: salinan KPA & DIPA di arsip paket (cetak ulang tidak berubah bila Referensi diganti)
  const atur = p.arsip?.pengaturan ?? pengaturanDokumen.find((x) => x.tahun === p.tahun);
  const d = susunData(p, pengguna, referensi.penyedia, atur);
  const dicetak = DOKUMEN.filter((x) => pilih.includes(x.kode));
  const pakaiPp = dicetak.some((x) => x.tahap >= 2 && x.tahap <= 4);
  const pakaiPenyedia = dicetak.some((x) => x.tahap >= 2);
  const kurangPpk = kurangPejabat(d.ppk, dicetak.some((x) => x.kode === "bapb" || x.kode === "bayar"));
  const kurangPp = kurangPejabat(d.pp, false).concat(pilih.includes("bahpl") && !d.pp.skNomor ? ["nomor SK (dicetak di BAHPL)"] : []);
  const catatan = [
    kurangPpk.length > 0 && `PPK belum mengisi ${kurangPpk.join(", ")}`,
    pakaiPp && kurangPp.length > 0 && `Pejabat Pengadaan belum mengisi ${kurangPp.join(", ")}`,
    pakaiPenyedia && kurangPenyedia(d.peny).length > 0 && `data penyedia belum lengkap (${kurangPenyedia(d.peny).join(", ")})`,
    pilih.some((x) => PAKAI_DIPA.includes(x)) && !atur?.dipaNomor && `data KPA & DIPA TA ${p.tahun} belum diisi (Referensi → KPA & DIPA)`,
  ].filter(Boolean) as string[];

  const ganti = (kd: KodeKontrak) => setPilih((xs) => (xs.includes(kd) ? xs.filter((x) => x !== kd) : [...xs, kd]));
  const cetak = async () => {
    if (!dicetak.length) return;
    catatCetakPaket(p, dicetak.map((x) => x.nama));
    const belum = Array.from(isiRef.current?.querySelectorAll("img") ?? []).filter((g) => !g.complete);
    if (belum.length) await Promise.all(belum.map((g) => g.decode().catch(() => undefined)));
    window.print();
  };

  return createPortal(
    <div className={`pratinjau pratinjau-dok${chromium ? " tanpa-header-browser" : ""}`} role="dialog" aria-modal="true" aria-label={`Pratinjau dokumen ${p.id}`}>
      {/* Jadwal & Lampiran BA Negosiasi dicetak melintang (halaman bernama "lanskap"), seperti berkas contoh */}
      <style>{`@page { size: A4; margin: 12mm 15mm 12mm 18mm; } @page lanskap { size: A4 landscape; margin: 12mm 15mm; }${chromium ? " @page :first { margin-top: 0; margin-bottom: 0; } @page lanskap:first { margin-top: 0; margin-bottom: 0; }" : ""}`}</style>
      <div className="pratinjau-bar">
        <div>
          <b>Dokumen kontrak</b>
          <span>
            {p.id} · {dicetak.length} dokumen · kertas A4
          </span>
        </div>
        <div className="tbar">
          <button type="button" className="btn soft sm" onClick={onClose}>
            Tutup
          </button>
          <button type="button" className="btn acc sm" onClick={cetak} disabled={!dicetak.length}>
            <Icon name="print" />
            Cetak
          </button>
        </div>
        <div className="pilih-dok" role="group" aria-label="Dokumen yang dicetak">
          {TAHAP_KONTRAK.filter((t) => t.tahap <= p.tahap).map((t) => (
            <Fragment key={t.tahap}>
              <button
                type="button"
                className="chip-dok grup"
                title={`Pilih/lepas semua dokumen tahap ${t.tahap}`}
                onClick={() => {
                  const kode = tersedia.filter((x) => x.tahap === t.tahap).map((x) => x.kode);
                  const semua = kode.every((x) => pilih.includes(x));
                  setPilih((xs) => (semua ? xs.filter((x) => !kode.includes(x)) : [...new Set([...xs, ...kode])]));
                }}
              >
                {t.tahap}. {t.singkat}
              </button>
              {tersedia
                .filter((x) => x.tahap === t.tahap)
                .map((x) => (
                  <button key={x.kode} type="button" className={`chip-dok ${pilih.includes(x.kode) ? "on" : ""}`} aria-pressed={pilih.includes(x.kode)} onClick={() => ganti(x.kode)}>
                    {pilih.includes(x.kode) && <Icon name="check" />}
                    {x.nama}
                  </button>
                ))}
            </Fragment>
          ))}
          <button type="button" className="chip-dok semua" onClick={() => setPilih(pilih.length === tersedia.length ? [] : tersedia.map((x) => x.kode))}>
            {pilih.length === tersedia.length ? "Kosongkan" : "Pilih semua"}
          </button>
        </div>
        {catatan.length > 0 && (
          <p className="pratinjau-catatan">
            <Icon name="info" />
            <span>{catatan.join(" · ")}. Bagian itu tercetak titik-titik.</span>
          </p>
        )}
      </div>

      <div className="pratinjau-isi" ref={isiRef} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        {dicetak.length === 0 ? (
          <p className="pratinjau-kosong">Pilih dokumen yang akan dicetak.</p>
        ) : (
          <div className="dok-tumpuk" style={{ zoom: skala }}>
            {dicetak.map((x) => (
              <Fragment key={x.kode}>{HALAMAN[x.kode](d)}</Fragment>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Data cetak: arsip paket (setelah dokumen pembayaran terbit) atau data terkini; KPA & DIPA dari pengaturan tahun paket */
export function susunData(p: Paket, pengguna: Pengguna[], penyedia: RefPenyedia[], aturTerkini?: PengaturanDokumen): D {
  const atur = p.arsip?.pengaturan ?? aturTerkini;
  return {
    p,
    k: p.kontrak ?? {},
    ppk: p.arsip?.ppk ?? dataPejabat(pengguna.find((u) => u.id === p.ppkId)) ?? { nama: KOSONG },
    pp: p.arsip?.pp ?? (p.tahap >= 2 ? dataPejabat(pengguna.find((u) => u.id === p.ppId)) : undefined) ?? { nama: KOSONG },
    peny: p.arsip?.penyedia ??
      dataPenyedia(penyedia.find((x) => x.id === p.penyediaId)) ?? { nama: KOSONG, pimpinan: "", jabatan: "", alamat: "", kota: "", npwp: "", bank: "", rekening: "" },
    kpa: { nama: atur?.kpaNama || KOSONG, pangkat: atur?.kpaPangkat || undefined, nip: atur?.kpaNip || undefined },
    dipa: atur?.dipaNomor ? `${atur.dipaNomor} tanggal ${tanggalSk(atur.dipaTanggal)}` : KOSONG,
    pembuat: atur?.pembuatNama ?? "",
    hps: totalHps(p),
    tawar: totalTawar(p),
    nego: totalNego(p),
  };
}

/* =====================================================================
   Bagian bersama
   ===================================================================== */
const tgl = (iso?: string) => tanggalSurat(iso);
const kosong = (n: number) => Array.from({ length: n }, (_, i) => <td key={i} />);
const danaKata = (p: Paket) => (p.dana === "RM" ? "Rupiah Murni" : "Badan Layanan Umum");
const skPp = (pp: DataPejabat) => (pp.skNomor ? ` Nomor ${pp.skNomor} tanggal ${tanggalSk(pp.skTanggal)}` : "");

function Judul({ teks, nomor }: { teks: ReactNode; nomor?: string }) {
  return (
    <>
      <p className="tengah judul-ba">{teks}</p>
      {nomor !== undefined && (
        <p className="tengah">
          Nomor : {nomor || KOSONG}
        </p>
      )}
    </>
  );
}

/** Kop surat penyedia (tanpa logo): nama perusahaan & alamat */
function KopPenyedia({ peny }: { peny: DataPenyedia }) {
  return (
    <div className="kt-kop-peny">
      <b>{peny.nama}</b>
      <span>
        {peny.alamat || KOSONG}
        {peny.kota ? `, ${peny.kota}` : ""}
      </span>
    </div>
  );
}

/** "Rp      98.867.700" selebar kolom isian */
function Uang({ n }: { n: number }) {
  return (
    <span className="kt-uang">
      <span>Rp</span>
      <span>{angka(n)}</span>
    </span>
  );
}

/** Baris Total / PPN / Jumlah di bawah tabel barang */
function barisTotal(t: Total, ppn: boolean, kolomKosong: number, label: [string, string, string] = ["Total", "Ppn 11 %", "Jumlah"], sesudah = 0) {
  const baris = (nama: string, n: number, tebal = false) => (
    <tr className={`baris-total${tebal ? " kt-tebal" : ""}`}>
      {kolomKosong > 0 && <td colSpan={kolomKosong} className="kt-tanpa-garis" />}
      <td>{nama}</td>
      <td>
        <Rp n={n} />
      </td>
      {sesudah > 0 && <td colSpan={sesudah} />}
    </tr>
  );
  return (
    <>
      {baris(label[0], t.jumlah)}
      {ppn && baris(label[1], t.ppn)}
      {baris(label[2], t.total, true)}
    </>
  );
}

/** Kalimat pembuka berita acara Pejabat Pengadaan */
function pembukaPp(d: D) {
  return `Pejabat Pengadaan ${PIP} Tahun Anggaran ${d.p.tahun}, yang ditetapkan dengan Surat Keputusan Direktur ${INSTANSI}${skPp(d.pp)}, yang selanjutnya dalam Berita Acara ini disebut Pejabat Pengadaan Barang dan Jasa ${INSTANSI} Tahun Anggaran ${d.p.tahun}`;
}

const ttdPp = (d: D, atas: ReactNode[] = []) => ({ atas: [...atas, "PEJABAT PENGADAAN", INSTANSI], nama: d.pp.nama, bawah: bawahPejabat(d.pp) });
const ttdPpk = (d: D, atas: ReactNode[] = []) => ({ atas: [...atas, "PEJABAT PEMBUAT KOMITMEN"], nama: d.ppk.nama, bawah: bawahPejabat(d.ppk) });
const ttdPeny = (d: D, atas: ReactNode[] = []) => ({ atas: [...atas, d.peny.nama], nama: d.peny.pimpinan, bawah: bawahPenyedia(d.peny) });

/** Tabel barang sederhana: No · Nama Barang · Volume · Satuan + kolom tambahan */
function TabelBarang({ item, kepala, isi, lebar, kelas = "" }: { item: ItemPaket[]; kepala: ReactNode[]; isi: (x: ItemPaket, no: string) => ReactNode[]; lebar: string[]; kelas?: string }) {
  return (
    <table className={`dok-tabel tabel-blok ${kelas}`}>
      <colgroup>
        {lebar.map((w, i) => (
          <col key={i} style={w ? { width: w } : undefined} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {kepala.map((h, i) => (
            <th key={i}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr className="blok-jarak">{kosong(lebar.length)}</tr>
        {barisItem(item, isi, lebar.length - 2)}
        <tr className="blok-jarak blok-akhir">{kosong(lebar.length)}</tr>
      </tbody>
    </table>
  );
}

/* =====================================================================
   Tahap 1 — Nota Dinas HPS & HPS
   ===================================================================== */
function NotaDinas(d: D) {
  const { p, k } = d;
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <div className="kt-surat-atas">
        <Kv
          className="kt-kv-surat"
          baris={[
            ["Nomor", p.nd.nomor],
            ["Sifat", "Segera"],
            ["Lampiran", "1 (Satu) Bundel"],
            ["Perihal", p.pekerjaan],
          ]}
        />
        <div className="kt-surat-kanan">
          <p className="kanan">{tgl(p.nd.tanggal)}</p>
          <div className="kt-kepada">
            <p>Kepada</p>
            <p>Yth. Pejabat Pengadaan</p>
            <p>{INSTANSI}</p>
            <p className="jarak">Di</p>
            <p>Tempat</p>
          </div>
        </div>
      </div>
      <ol className="kt-butir jarak">
        <li>
          <span>1</span>
          <div>
            Memperhatikan
            <ol className="kt-butir">
              <li>
                <span>a.</span>
                <div className="rata">Peraturan Presiden Nomor 46 Tahun 2025 tentang Perubahan atas Peraturan Presiden Nomor 16 Tahun 2018 tentang Pengadaan Barang/Jasa Pemerintah;</div>
              </li>
              <li>
                <span>b.</span>
                <div className="rata">Peraturan Lembaga Kebijakan Pengadaan Barang/Jasa Pemerintah Nomor 12 Tahun 2021 tentang Pedoman Pelaksanaan Pengadaan Barang/Jasa Pemerintah Melalui Penyedia;</div>
              </li>
              <li>
                <span>c.</span>
                <div className="rata">Daftar Isian Pelaksanaan Anggaran (DIPA) {INSTANSI} Tahun Anggaran {p.tahun}</div>
              </li>
            </ol>
          </div>
        </li>
        <li>
          <span>2</span>
          <div className="rata">
            Terkait butir 1 (satu), bersama ini diminta kepada Pejabat Pengadaan {INSTANSI} agar segera melaksanakan proses pengadaan Barang Dan Jasa untuk paket pekerjaan sebagai berikut :
            <Kv
              className="kt-kv-paket jarak"
              baris={[
                ["Nama Kegiatan", k.nd?.kegiatan || KOSONG],
                ["Kode Akun Kegiatan", p.mak],
                ["Nama Pekerjaan", p.pekerjaan],
                ["Jenis Pengadaan", k.nd?.jenis || KOSONG],
                ["Nilai Pagu Anggaran", <Uang key="p" n={k.nd?.pagu ?? 0} />],
                ["Nilai HPS", <Uang key="h" n={d.hps.total} />],
                ["Jangka Waktu Pelaksanaan", <i key="j">{k.nd ? `${angkaKata(k.nd.jangkaHari)} Hari Kalender` : KOSONG}</i>],
                ["Metode Pengadaan", "Pengadaan Langsung"],
                ["Jenis Kontrak", "Harga Satuan"],
              ]}
            />
          </div>
        </li>
        <li>
          <span>3</span>
          <div className="rata">Untuk data dukung dalam penyusunan dokumen pengadaan, bersama ini dilampirkan dokumen berupa : Harga Perkiraan Sendiri,</div>
        </li>
        <li>
          <span>4</span>
          <div>Demikian disampaikan, atas perhatian dan kerjasama yang baik diucapkan terimakasih.</div>
        </li>
      </ol>
      <div className="ttd-kanan">
        <Ttd {...ttdPpk(d)} />
      </div>
      <div className="kt-tembusan">
        <p>Tembusan :</p>
        <p>- Direktur {PIP} selaku KPA</p>
      </div>
      <Kaki />
    </section>
  );
}

function Hps(d: D) {
  const { p } = d;
  return (
    <section className="dok-hal">
      <p className="tengah tebal">HPS (HARGA PERKIRAAN SENDIRI)</p>
      <p className="tengah tebal">{p.pekerjaan}</p>
      <table className="dok-tabel kt-tabel-harga jarak">
        <colgroup>
          <col style={{ width: "5%" }} />
          <col />
          <col style={{ width: "9%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "19%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>Uraian</th>
            <th colSpan={2}>Volume</th>
            <th>Harga / Pax</th>
            <th>Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {barisItem(p.item, (x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, angkaHarga(x.hargaHps), <Rp key="j" n={nilaiBaris(x.jumlah, x.hargaHps)} />], 4)}
          {barisTotal(d.hps, p.ppn, 4)}
        </tbody>
      </table>
      <p className="kt-terbilang jarak">
        <i>Terbilang</i>
        <span>:</span>
        <i>{terbilangRupiah(d.hps.total)}</i>
      </p>
      <div className="ttd-kanan">
        <Ttd {...ttdPpk(d, [`Makassar, ${tgl(p.nd.tanggal)}`])} />
      </div>
    </section>
  );
}

/* =====================================================================
   Tahap 2 — Dokumen pengadaan & undangan (Pejabat Pengadaan)
   ===================================================================== */
function Jadwal(d: D) {
  const { p, k } = d;
  const u = k.undangan;
  const jangka = k.nd?.jangkaHari ?? 0;
  const buka = k.evaluasi?.tanggal ?? u?.bukaTanggal ?? "";
  const mulai = k.spk?.spTanggal ?? u?.spkTanggal ?? "";
  const baris: [string, string][] = [
    ["Dokumen Pengadaan", u?.dokTanggal ?? ""],
    ["Undangan/Permintaan Penawaran", u?.tanggal ?? ""],
    ["Surat Penawaran (Rekanan)", k.penawaran?.tanggal ?? u?.masukTanggal ?? ""],
    ["BA. Pembukaan Penawaran", buka],
    ["B.A. Evaluasi Dokumen Penawaran", buka],
    ["BA. Klarifikasi Teknis dan Negosiasi", buka],
    ["B A H P L", buka],
    ["Surat Perintah Kerja (SPK) / Surat Pesanan", k.spk?.tanggal ?? u?.spkTanggal ?? ""],
  ];
  const kolom = [...new Set(baris.map((b) => b[1]).filter(Boolean))].sort();
  return (
    <section className="dok-hal dok-arial lanskap">
      <div className="tengah tebal">
        <p>Jadwal Pengadaan Langsung</p>
        <p>{p.pekerjaan}</p>
        <p>{INSTANSI}</p>
        <p>Tahun Anggaran {p.tahun}</p>
      </div>
      <table className="dok-tabel kt-jadwal jarak">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col style={{ width: "34%" }} />
          {kolom.map((c) => (
            <col key={c} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>NO.</th>
            <th rowSpan={2}>URAIAN KEGIATAN</th>
            <th colSpan={Math.max(1, kolom.length)}>TIME SCHEDULE</th>
          </tr>
          <tr>
            {kolom.map((c) => (
              <th key={c} className="kecil">
                {tgl(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {baris.map(([nama, t], i) => (
            <tr key={nama}>
              <td className="tengah">{i + 1}</td>
              <td>{nama}</td>
              {kolom.map((c) => (
                <td key={c} className={c === t ? "kt-arsir" : undefined} />
              ))}
            </tr>
          ))}
          <tr>
            <td className="tengah">9</td>
            <td>Pelaksanaan Pekerjaan</td>
            <td colSpan={Math.max(1, kolom.length)} className="tengah">
              {tgl(mulai)} S/D {tgl(tanggalSelesai(mulai, jangka))}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="ttd-kanan">
        <Ttd {...ttdPp(d, [`Makassar, ${tgl(p.nd.tanggal)}`])} />
      </div>
    </section>
  );
}

function LembarData(d: D) {
  const { p, k } = d;
  const bagian: [string, string, ReactNode][] = [
    [
      "A.",
      "LINGKUP PEKERJAAN",
      <ol key="a" className="kt-butir">
        <li><span>1</span><div>Pejabat Pengadaan :<br />Pejabat Pengadaan {INSTANSI}</div></li>
        <li><span>2</span><div>Alamat <i>Pejabat Pengadaan:</i><br />Jalan Salodong Kelurahan Untia<br />Kecamatan Biringkanaya Kota Makassar</div></li>
        <li><span>3</span><div>Website : <u>{WEBSITE}</u></div></li>
        <li><span>4</span><div>Nama paket pekerjaan :<br />{p.pekerjaan}</div></li>
        <li><span>5</span><div>Uraian singkat pekerjaan:<br />{p.pekerjaan}</div></li>
        <li><span>6</span><div>Jangka waktu penyelesaian pekerjaan:<br />{k.nd ? `${angkaKata(k.nd.jangkaHari)} Hari Kalender` : KOSONG}</div></li>
      </ol>,
    ],
    ["B", "SUMBER DANA", <div key="b">Pekerjaan ini dibiayai dari sumber pendanaan :<br />{d.dipa}</div>],
    ["C", "MASA BERLAKUNYA PENAWARAN", <div key="c">Masa berlaku surat penawaran :<br />{k.undangan?.berlakuHari ?? "…"} hari kalender</div>],
    ["D", "DOKUMEN PENAWARAN", <div key="d">Bagian Pekerjaan yang Disubkontrakkan_<b>Tidak Ada</b>.</div>],
    [
      "E",
      "SYARAT PENYEDIA",
      <ol key="e" className="kt-butir">
        <li><span>1</span><div className="rata">{k.nd?.syarat || KOSONG}, TDP, Akta Pendirian, Pajak</div></li>
        <li>
          <span>2</span>
          <div className="rata">
            Mempunyai pengalaman pekerjaan dalam kurun waktu 4 (empat) tahun terakhir, kecuali bagi perusahaan baru (baru berdiri 3 tahun), baik di lingkungan pemerintah maupun swasta termasuk pengalaman subkontrak;
          </div>
        </li>
      </ol>,
    ],
  ];
  return (
    <section className="dok-hal">
      <p className="tengah tebal">LEMBAR DATA PENGADAAN</p>
      <table className="kt-ldp jarak">
        <tbody>
          {bagian.map(([no, judul, isi]) => (
            <tr key={no}>
              <td>{no}</td>
              <td>{judul}</td>
              <td>{isi}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function KotakSpesifikasi({ item }: { item: ItemPaket[] }) {
  const nomor = nomorItem(item);
  return (
    <div className="kt-kotak-spek jarak">
      <p className="tengah">● Spesifikasi :</p>
      <table>
        <colgroup>
          <col style={{ width: "6%" }} />
          <col />
          <col style={{ width: "12%" }} />
          <col style={{ width: "12%" }} />
        </colgroup>
        <tbody>
          {item.map((x, i) => (
            <Fragment key={i}>
              <tr className={x.judul ? "baris-judul" : undefined}>
                <td>{nomor[i]}</td>
                <td>{x.judul ? pisahJudul(x.uraian).teks : x.uraian}</td>
                <td className="kanan">{!x.judul && angkaVolume(x.jumlah)}</td>
                <td className="kt-satuan">{x.satuan}</td>
              </tr>
              {x.spesifikasi.map((s, j) => (
                <tr key={j}>
                  <td />
                  <td colSpan={3}>{barisSpesifikasi(s)}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Spesifikasi(d: D) {
  return (
    <section className="dok-hal">
      <p className="tengah">SPESIFIKASI TEKNIS</p>
      <KotakSpesifikasi item={d.p.item} />
    </section>
  );
}

/** Daftar kuantitas & harga; harga kosong (diisi penyedia) sampai penawaran tercatat */
function TabelDkh({ item, harga, total, ppn }: { item: ItemPaket[]; harga: (x: ItemPaket) => number | undefined; total?: Total; ppn: boolean }) {
  return (
    <table className="dok-tabel tabel-blok kt-tabel-harga jarak">
      <colgroup>
        <col style={{ width: "6%" }} />
        <col />
        <col style={{ width: "9%" }} />
        <col style={{ width: "8%" }} />
        <col style={{ width: "16%" }} />
        <col style={{ width: "19%" }} />
      </colgroup>
      <thead>
        <tr>
          <th>NO</th>
          <th>NAMA BARANG</th>
          <th colSpan={2}>VOLUME</th>
          <th>Harga Satuan</th>
          <th>Jumlah</th>
        </tr>
      </thead>
      <tbody>
        <tr className="blok-jarak">{kosong(6)}</tr>
        {barisItem(
          item,
          (x, no) => {
            const h = harga(x);
            return [no, x.uraian, angkaVolume(x.jumlah), x.satuan, h ? <RpSatuan key="h" n={h} /> : "", h ? <Rp key="j" n={nilaiBaris(x.jumlah, h)} /> : ""];
          },
          4,
        )}
        <tr className="blok-jarak blok-akhir">{kosong(6)}</tr>
        {total && barisTotal(total, ppn, 4, ["TOTAL", "PPN 11%", "JUMLAH"])}
      </tbody>
    </table>
  );
}

function DaftarKuantitas(d: D) {
  const ada = d.p.tahap >= 3;
  return (
    <section className="dok-hal">
      <p className="tengah">DAFTAR KUANTITAS DAN HARGA</p>
      <TabelDkh item={d.p.item} harga={(x) => (ada ? x.hargaTawar : undefined)} ppn={d.p.ppn} />
    </section>
  );
}

function Undangan(d: D) {
  const { p, k, peny } = d;
  const u = k.undangan;
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <div className="kt-surat-atas">
        <Kv
          className="kt-kv-surat"
          baris={[
            ["Nomor", u?.nomor],
            ["Lampiran", "1 ( satu ) berkas"],
          ]}
        />
        <p className="kanan">Makassar, {tgl(u?.tanggal)}</p>
      </div>
      <div className="jarak">
        <p>Kepada Yth.</p>
        <p>{peny.nama}</p>
        <p>{peny.alamat || KOSONG}</p>
        <p>Di _</p>
        <p className="kt-kota">
          <u>{(peny.kota || "Makassar").toUpperCase()}</u>
        </p>
      </div>
      <Kv className="kt-kv-surat jarak" baris={[["Perihal", p.pekerjaan]]} />
      <p className="rata jarak">Dengan ini Saudara kami undang untuk mengikuti proses Pengadaan Langsung Paket pekerjaan Pengadaan Barang sebagai berikut :</p>
      <ol className="kt-butir">
        <li>
          <span>1.</span>
          <div>
            Paket Pekerjaan
            <Kv
              className="kt-kv-paket kt-kv-sedang"
              baris={[
                ["Nama paket pekerjaan", p.pekerjaan],
                ["Lingkup pekerjaan", p.pekerjaan],
                ["Nilai total HPS", <Uang key="h" n={d.hps.total} />],
                [
                  "Sumber pendanaan",
                  <>
                    DIPA {INSTANSI} T.A {p.tahun}
                    <br />
                    Kode Akun : {p.mak}
                  </>,
                ],
              ]}
            />
          </div>
        </li>
        <li>
          <span>2.</span>
          <div>
            Pelaksanaan Pengadaan
            <Kv
              className="kt-kv-paket kt-kv-sedang"
              baris={[
                ["Tempat dan Alamat", `Ruang Pejabat Pengadaan, ${INSTANSI}, ${ALAMAT}`],
                ["Telepon/Fax", TELEPON],
                ["Website", <u key="w">{WEBSITE}</u>],
              ]}
            />
          </div>
        </li>
      </ol>
      <p className="rata jarak">Saudara diminta untuk memasukkan penawaran administrasi, teknis dan harga, secara langsung sesuai dengan jadwal pelaksanaan sebagai berikut :</p>
      <table className="dok-tabel kt-tabel-jadwal">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col />
          <col style={{ width: "30%" }} />
          <col style={{ width: "17%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>Kegiatan</th>
            <th>Hari/Tanggal</th>
            <th>Waktu</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>a.</td>
            <td>Pemasukan Dokumen Penawaran</td>
            <td>{namaHari(u?.masukTanggal)} {tgl(u?.masukTanggal)}</td>
            <td>{u?.masukJam}</td>
          </tr>
          <tr>
            <td>b.</td>
            <td>Pembukaan Dokumen Penawaran, Evaluasi, Klarifikasi Teknis dan Negosiasi Harga</td>
            <td>{namaHari(u?.bukaTanggal)} {tgl(u?.bukaTanggal)}</td>
            <td className="kt-arsir" />
          </tr>
          <tr>
            <td>c.</td>
            <td>Penandatanganan SPK</td>
            <td>{namaHari(u?.spkTanggal)} {tgl(u?.spkTanggal)}</td>
            <td className="kt-arsir" />
          </tr>
        </tbody>
      </table>
      <p className="rata jarak">
        Apabila Saudara membutuhkan keterangan dan penjelasan lebih lanjut, dapat menghubungi sesuai alamat tersebut di atas sampai dengan batas akhir pemasukan Dokumen Penawaran.
      </p>
      <p>Demikian disampaikan untuk diketahui.</p>
      <div className="ttd-kanan">
        <Ttd {...ttdPp(d)} />
      </div>
      <Kaki />
    </section>
  );
}

/* =====================================================================
   Tahap 3 — Penawaran penyedia
   ===================================================================== */
function TandaTerimaPenawaran(d: D) {
  const w = d.k.penawaran;
  return (
    <section className="dok-hal ada-kaki">
      <Kop />
      <Judul teks="TANDA TERIMA PEMASUKAN PENAWARAN" />
      <Kv className="kt-kv-surat jarak" baris={[["Hari / Tanggal", `${namaHari(w?.tanggal)} / ${tgl(w?.tanggal)}`]]} />
      <p className="jarak">Pejabat Pengadaan {INSTANSI}</p>
      <table className="dok-tabel kt-tabel-ttd">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col style={{ width: "47%" }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>NAMA</th>
            <th>TANDA TANGAN</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="tengah">1</td>
            <td className="tengah">{d.pp.nama}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <p className="jarak">Penyedia Barang / Jasa</p>
      <table className="dok-tabel kt-tabel-ttd">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col style={{ width: "40%" }} />
          <col style={{ width: "23%" }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>NAMA</th>
            <th>PERUSAHAAN</th>
            <th>TANDA TANGAN</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="tengah">1</td>
            <td className="tengah">{d.peny.pimpinan || KOSONG}</td>
            <td className="tengah">{d.peny.nama}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <Kaki />
    </section>
  );
}

function SuratPenawaran(d: D) {
  const { p, k, peny } = d;
  const w = k.penawaran;
  const berlaku = k.undangan?.berlakuHari ?? 0;
  return (
    <section className="dok-hal">
      <KopPenyedia peny={peny} />
      <div className="kt-surat-atas">
        <Kv
          className="kt-kv-surat"
          baris={[
            ["Nomor", w?.nomor],
            ["Lampiran", "1 (Satu) Lembar"],
            ["Perihal", p.pekerjaan],
          ]}
        />
        <p className="kanan">Makassar, {tgl(w?.tanggal)}</p>
      </div>
      <div className="jarak">
        <p>Kepada Yth.:</p>
        <p>Pejabat Pengadaan Barang dan Jasa pada {INSTANSI}</p>
        <p>di</p>
        <p className="kt-tempat">MAKASSAR</p>
      </div>
      <p className="rata menjorok jarak">
        Sehubungan dengan Undangan Pengadaan Langsung nomor : {k.undangan?.nomor} tanggal {tgl(k.undangan?.tanggal)} dan setelah kami pelajari dengan seksama Dokumen
        Pengadaan, dengan ini kami mengajukan penawaran untuk pekerjaan {p.pekerjaan} T.A. {p.tahun} sebesar :
      </p>
      <p className="kt-nilai">
        <i>Rp {angka(d.tawar.total)}</i>
        <i>{terbilangRupiah(d.tawar.total)}</i>
      </p>
      <p className="rata menjorok jarak">Penawaran ini sudah memperhatikan ketentuan dan persyaratan yang tercantum dalam Dokumen Pengadaan Langsung untuk melaksanakan pekerjaan tersebut di atas.</p>
      <p className="rata menjorok jarak">Kami akan melaksanakan pekerjaan tersebut dalam jangka waktu pelaksanaan pekerjaan selama {w?.hari ?? "…"} hari kalender</p>
      <p className="rata menjorok jarak">
        Penawaran ini berlaku selama {berlaku ? angkaKata(berlaku).toLowerCase() : "…"} hari kalender sejak tanggal surat penawaran ini. Surat Penawaran beserta lampirannya kami
        sampaikan sebanyak 1 ( satu ) rangkap dokumen asli.
      </p>
      <p className="rata menjorok jarak">Dengan disampaikannya Surat Penawaran ini, maka kami menyatakan sanggup dan akan tunduk pada semua ketentuan yang tercantum dalam Dokumen Pengadaan.</p>
      <div className="ttd-kanan">
        <Ttd {...ttdPeny(d)} />
      </div>
    </section>
  );
}

function SpesifikasiPenyedia(d: D) {
  return (
    <section className="dok-hal">
      <KopPenyedia peny={d.peny} />
      <p className="tengah">SPESIFIKASI TEKNIS</p>
      <KotakSpesifikasi item={d.p.item} />
      <div className="ttd-kanan">
        <Ttd {...ttdPeny(d, [`Makassar, ${tgl(d.k.penawaran?.tanggal)}`])} />
      </div>
    </section>
  );
}

function DaftarHargaPenyedia(d: D) {
  return (
    <section className="dok-hal">
      <KopPenyedia peny={d.peny} />
      <p className="tengah">DAFTAR KUANTITAS DAN HARGA</p>
      <TabelDkh item={d.p.item} harga={(x) => x.hargaTawar} total={d.tawar} ppn={d.p.ppn} />
      <div className="ttd-kanan">
        <Ttd {...ttdPeny(d, [`Makassar, ${tgl(d.k.penawaran?.tanggal)}`])} />
      </div>
    </section>
  );
}

/* =====================================================================
   Tahap 4 — Evaluasi, negosiasi & BAHPL
   ===================================================================== */
function BaPembukaan(d: D) {
  const { p, k, peny } = d;
  const e = k.evaluasi;
  const ht = hariTanggalKata(e?.tanggal);
  const ada = e?.ada ?? [];
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA PEMBUKAAN DOKUMEN PENAWARAN" nomor={e?.bappNomor} />
      <p className="rata jarak">
        Pada hari ini {ht.hari} tanggal {ht.tanggal} pukul {e?.jam ?? "…"} Wita bertempat di Ruang Pejabat Pengadaan {INSTANSI}, {pembukaPp(d)}, telah mengadakan Pembukaan
        Dokumen Penawaran untuk Paket : {p.pekerjaan}
      </p>
      <p className="jarak">Dalam Pembukaan Dokumen Penawaran diperoleh hasil sebagai berikut :</p>
      <Kv
        className="ba-kv"
        baris={[
          ["Nama Penyedia", peny.nama],
          ["Alamat", `${peny.alamat || KOSONG}${peny.kota ? ` ${peny.kota}` : ""}`],
        ]}
      />
      <table className="dok-tabel kt-tabel-cek">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col style={{ width: "50%" }} />
          <col style={{ width: "16%" }} />
          <col style={{ width: "14%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>Uraian</th>
            <th>Ada</th>
            <th>Tidak</th>
          </tr>
        </thead>
        <tbody>
          {KELENGKAPAN_PENAWARAN.map((nama, i) => (
            <tr key={nama}>
              <td className="tengah">{i + 1}</td>
              <td>{nama}</td>
              <td className="tengah kt-centang">{ada[i] ? "√" : "-"}</td>
              <td className="tengah kt-centang">{ada[i] ? "-" : "√"}</td>
            </tr>
          ))}
          <tr>
            <td className="tengah">7</td>
            <td>Nilai Penawaran</td>
            <td colSpan={2}>
              <Rp n={d.tawar.total} />
            </td>
          </tr>
        </tbody>
      </table>
      <p className="kt-catatan-kecil">* Diisi dengan tanda ( √ )</p>
      <p className="rata jarak">Demikian Berita Acara ini dibuat dengan penuh tanggung jawab untuk dapat dipergunakan sebagaimana mestinya.</p>
      <div className="ttd-kanan">
        <Ttd {...ttdPp(d)} />
      </div>
      <Kaki />
    </section>
  );
}

function BaEvaluasi(d: D) {
  const { p, k, peny } = d;
  const ht = hariTanggalKata(k.evaluasi?.tanggal);
  const m = k.evaluasi?.memenuhi !== false;
  const M = m ? "M" : "TM";
  // Evaluasi harga dihitung dari penawaran & HPS
  const kurang80 = d.tawar.total < d.hps.total * 0.8;
  const satuanLebih = p.item.some((x) => (x.hargaTawar ?? 0) > x.hargaHps * 1.1);
  const lebihHps = d.tawar.total > d.hps.total;
  const yt = (b: boolean) => (b ? "Ya" : "Tidak");
  const tabel = ({ kepala, isi, judul }: { judul: string; kepala: string[]; isi: string[] }) => (
    <>
      <p className="jarak">{judul}</p>
      <table className="dok-tabel kt-tabel-eval">
        <thead>
          <tr>
            <th>No.</th>
            <th>Nama Perusahaan</th>
            {kepala.map((h) => (
              <th key={h} className="kecil">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="tengah">1.</td>
            <td>{peny.nama}</td>
            {isi.map((x, i) => (
              <td key={i} className="tengah miring">
                {x}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </>
  );
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA EVALUASI PENAWARAN DAN KUALIFIKASI" nomor={k.evaluasi?.baepNomor} />
      <p className="rata jarak">
        Pada hari ini {ht.hari} tanggal {ht.tanggal} bertempat di Ruang Pejabat Pengadaan {INSTANSI}, {pembukaPp(d)}, telah mengadakan Evaluasi Dokumen Penawaran untuk Paket :{" "}
        {p.pekerjaan} dengan uraian sebagai berikut :
      </p>
      {tabel({ judul: "Evaluasi Dokumen Penawaran", kepala: ["Administrasi", "Teknis", "Harga", "Keterangan (Lulus/Gugur)", "Catatan Evaluasi"], isi: [m ? "MPA" : "TMPA", m ? "MPT" : "TMPT", m ? "MKH" : "TMPH", m ? "L" : "G", "-"] })}
      <div className="kt-legenda miring">
        <p>Keterangan :</p>
        <p>MPA : Memenuhi Persyaratan Administrasi</p>
        <p>MPT : Memenuhi Persyaratan Teknis</p>
        <p>MKH : Memenuhi Kewajaran Harga</p>
        <p>TMPA : Tidak Memenuhi Persyaratan Administrasi</p>
        <p>TMPT : Tidak Memenuhi Persyaratan Teknis</p>
        <p>TMPH : Tidak Memenuhi Kewajaran Harga</p>
      </div>
      {tabel({ judul: "A. Evaluasi Administrasi", kepala: [
          "Surat Penawaran ditandatangani oleh pihak sebagaimana ketentuan 6.2",
          "Mencantumkan Penawaran Harga",
          "Jangka waktu berlakunya surat penawaran tidak kurang dari waktu sebagaimana tercantum dalam LDP",
          "Jangka Waktu pelaksanaan pekerjaan yang ditawarkan tidak melebihi jangka waktu sebagaimana tercantum dalam LDP",
          "Bertanggal",
          "Hasil Evaluasi",
          "Keterangan",
        ], isi: [M, M, M, M, M, M, M] })}
      {tabel({ judul: "B. Evaluasi Teknis", kepala: ["Surat Penawaran ditandatangani oleh pihak sebagaimana ketentuan 6.2", "Mencantumkan Penawaran Harga", "Jangka waktu berlakunya surat penawaran tidak kurang dari waktu sebagaimana tercantum dalam LDP", "Hasil Evaluasi", "Ket."], isi: [M, M, M, M, M] })}
      {tabel({ judul: "C. Evaluasi Harga", kepala: ["Harga Penawaran < 80% HPS (Ya/Tidak)", "Harga Satuan Penawaran > 110% HPS (Ya/Tidak)", "Harga Penawaran Terkoreksi > Nilai Total HPS (Ya/Tidak)", "Catatan Evaluasi", "Ket."], isi: [yt(kurang80), yt(satuanLebih), yt(lebihHps), M, M] })}
      {tabel({ judul: "D. Evaluasi Kualifikasi", kepala: ["SIUP", "SITU", "TDP", "Akta", "NPWP", "Lap. Pajak Tahunan", "Lap. Bulanan /SKF", "Data Pengalaman", "Data Pek. yg sedang dilaksanakan", "Catatan Evaluasi", "Ket."], isi: [M, M, M, M, M, M, M, M, M, M, M] })}
      <div className="kt-legenda miring">
        <p>Keterangan :</p>
        <p>M : Memenuhi</p>
        <p>TM : Tidak memenuhi</p>
      </div>
      <p className="jarak">Demikian Berita Acara ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
      <div className="ttd-kanan">
        <Ttd {...ttdPp(d)} />
      </div>
      <Kaki />
    </section>
  );
}

function BaNegosiasi(d: D) {
  const { p, k, peny } = d;
  const ht = hariTanggalKata(k.evaluasi?.tanggal);
  const ppnTeks = p.ppn ? "(termasuk PPN 11%)" : "(tanpa PPN)";
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA KLARIFIKASI TEKNIS DAN NEGOSIASI HARGA" nomor={k.evaluasi?.baktnNomor} />
      <Kv
        className="kt-kv-ba jarak"
        baris={[
          ["SATUAN KERJA", INSTANSI],
          ["PEKERJAAN", p.pekerjaan],
          ["LOKASI", "Makassar"],
          ["SUMBER DANA", `DIPA ${danaKata(p).toUpperCase()}`],
          ["TAHUN ANGGARAN", p.tahun],
          ["PAGU ANGGARAN", <Uang key="p" n={k.nd?.pagu ?? 0} />],
          ["HPS", <Uang key="h" n={d.hps.total} />],
          ["BIDANG/SUB.BIDANG", k.nd?.syarat || KOSONG],
        ]}
      />
      <p className="rata jarak">
        Pada hari ini {ht.hari} tanggal {ht.tanggal} bertempat di Ruang Pejabat Pengadaan {INSTANSI}, {pembukaPp(d)}, telah mengadakan Klarifikasi Teknis dan Negosiasi Harga
        terhadap penawaran pekerjaan tersebut di atas dengan kesepakatan sebagai berikut :
      </p>
      <ol className="kt-butir jarak">
        <li>
          <span>I.</span>
          <div>
            DASAR EVALUASI
            <ol className="kt-butir">
              <li><span>1.</span><div>Peraturan Presiden Republik Indonesia Nomor 12 Tahun 2021 tentang Pengadaan Barang dan Jasa beserta petunjuk teknisnya.</div></li>
              <li><span>2.</span><div>Harga Perkiraan Sendiri yaitu <Uang n={d.hps.total} /></div></li>
              <li>
                <span>3.</span>
                <div>
                  Penawaran Harga {peny.nama}
                  <Kv baris={[["Nomor", k.penawaran?.nomor], ["Tanggal", tgl(k.penawaran?.tanggal)]]} className="kt-kv-sempit" />
                </div>
              </li>
            </ol>
          </div>
        </li>
        <li>
          <span>II.</span>
          <div>
            EVALUASI KLARIFIKASI TEKNIS DAN BIAYA
            <ol className="kt-butir">
              <li>
                <span>2.1</span>
                <div className="rata">
                  Klarifikasi dilakukan untuk memperoleh kemantapan dan kejelasan Teknis dan Biaya dengan memperhatikan kesesuaian antara Bobot Pekerjaan dan Tenaga Ahli yang ditugaskan
                  dengan mempertimbangkan pula dengan kebutuhan perangkat/fasilitas pendukung yang profesional guna pencapaian hasil kerja yang optimal.
                  <br />
                  Aspek-aspek Teknis yang diklarifikasi :<br />
                  1. Cara Penanganan Pekerjaan
                  <br />
                  2. Jadwal Pelaksanaan
                  <br />
                  3. Fasilitas Penunjang
                </div>
              </li>
              <li>
                <span>2.2</span>
                <div className="rata">
                  Negosiasi dilakukan untuk memperoleh kesepakatan biaya yang efisien dan efektif dengan tetap memperhatikan hasil yang dicapai sesuai dengan penawaran teknis yang
                  diajukan Penyedia Jasa.
                  <br />
                  Aspek-aspek yang dinegosiasikan terutama :<br />
                  1. Kesesuaian spesifikasi dengan biaya
                  <br />
                  2. Volume kegiatan
                  <br />
                  3. Biaya satuan dibandingkan dengan biaya yang berlaku dipasaran/kewajaran harga.
                </div>
              </li>
            </ol>
          </div>
        </li>
        <li>
          <span>III.</span>
          <div>
            HASIL NEGOSIASI
            <table className="kt-hasil">
              <tbody>
                {(
                  [
                    ["1. Biaya berdasarkan HPS", d.hps.total],
                    ["2. Penawaran Harga", d.tawar.total],
                    ["3. Perhitungan bersama Hasil Negosiasi", d.nego.total],
                  ] as [string, number][]
                ).map(([l, n]) => (
                  <tr key={l}>
                    <td>{l}</td>
                    <td className="miring">{ppnTeks}</td>
                    <td>=</td>
                    <td>
                      <Uang n={n} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </li>
      </ol>
      <p className="jarak">KESIMPULAN</p>
      <p className="rata">
        Sebagai hasil Klarifikasi Teknis dan Negosiasi harga penawaran yang telah disetujui bersama antara Peserta Pengadaan tersebut di bawah ini dan Pejabat Pengadaan {PIP} untuk
        pekerjaan tersebut diatas, berkesimpulan bahwa hasil negosiasi merupakan harga yang bisa dipertanggungjawabkan dan memenuhi syarat. Maka Pejabat Pengadaan {PIP} mengusulkan
        Penyedia <i>{p.pekerjaan}</i> melalui Pengadaan Langsung pekerjaan tersebut diatas, adalah sebagai berikut :
      </p>
      <Kv
        className="kt-kv-paket"
        baris={[
          ["- Nama Perusahaan", peny.nama],
          ["- Alamat", `${peny.alamat || KOSONG}${peny.kota ? `, ${peny.kota}` : ""}`],
          ["- NPWP", peny.npwp || KOSONG],
          [
            "- Harga Negosiasi",
            <>
              <Uang n={d.nego.total} />
              <br />
              <i>{terbilangRupiah(d.nego.total)}</i>
              {p.ppn && (
                <>
                  <br />
                  <i>Sudah termasuk Pajak Penambahan Nilai (PPN) 11%.</i>
                </>
              )}
            </>,
          ],
        ]}
      />
      <p className="jarak">Demikian Berita Acara ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
      <TtdDua kiri={ttdPeny(d, ["Penyedia"])} kanan={ttdPp(d)} />
      <Kaki />
    </section>
  );
}

function LampiranNegosiasi(d: D) {
  const { p, k } = d;
  const baris = (nama: string, a: number, b: number, tebal = false) => (
    <tr className={`baris-total${tebal ? " kt-tebal" : ""}`}>
      <td colSpan={4} className="kt-tanpa-garis" />
      <td>{nama}</td>
      <td>
        <Rp n={a} />
      </td>
      <td>{nama}</td>
      <td>
        <Rp n={b} />
      </td>
    </tr>
  );
  return (
    <section className="dok-hal lanskap">
      <p>Lampiran B.A. Klarifikasi Teknis dan Negosiasi</p>
      <Kv
        className="lamp-kv"
        baris={[
          ["Nomor", k.evaluasi?.baktnNomor],
          ["Tanggal", tgl(k.evaluasi?.tanggal)],
        ]}
      />
      <table className="dok-tabel kt-tabel-harga kt-kecil">
        <colgroup>
          <col style={{ width: "5%" }} />
          <col />
          <col style={{ width: "7%" }} />
          <col style={{ width: "6%" }} />
          <col style={{ width: "12.5%" }} />
          <col style={{ width: "14.5%" }} />
          <col style={{ width: "12.5%" }} />
          <col style={{ width: "14.5%" }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>No.</th>
            <th rowSpan={2}>Uraian</th>
            <th rowSpan={2} colSpan={2}>
              Volume
            </th>
            <th colSpan={2}>Harga penawaran</th>
            <th colSpan={2}>Harga Negosiasi</th>
          </tr>
          <tr>
            <th>Harga Satuan</th>
            <th>Jumlah</th>
            <th>Harga Satuan</th>
            <th>Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {barisItem(
            p.item,
            (x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, <RpSatuan key="a" n={x.hargaTawar ?? 0} />, <Rp key="b" n={nilaiBaris(x.jumlah, x.hargaTawar ?? 0)} />, <RpSatuan key="c" n={x.harga ?? 0} />, <Rp key="d" n={nilaiBaris(x.jumlah, x.harga ?? 0)} />],
            6,
          )}
          {baris("Total", d.tawar.jumlah, d.nego.jumlah)}
          {p.ppn && baris("Ppn 11 %", d.tawar.ppn, d.nego.ppn)}
          {baris("Jumlah", d.tawar.total, d.nego.total, true)}
        </tbody>
      </table>
      <TtdDua kiri={ttdPeny(d, ["Penyedia"])} kanan={ttdPp(d)} />
    </section>
  );
}

function Bahpl(d: D) {
  const { p, k, peny } = d;
  const ht = hariTanggalKata(k.evaluasi?.tanggal);
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA HASIL PENGADAAN LANGSUNG" />
      <p className="tengah tebal">( BAHPL )</p>
      <p className="tengah">Nomor : {k.evaluasi?.bahplNomor || KOSONG}</p>
      <Kv
        className="kt-kv-ba jarak"
        baris={[
          ["Nama Satker", INSTANSI],
          ["Sumber Dana", `DIPA ${INSTANSI} T.A ${p.tahun}`],
          ["Tahun Anggaran", p.tahun],
        ]}
      />
      <p className="rata jarak">
        Pada hari ini {ht.hari} tanggal {ht.tanggal} kami yang bertanda tangan di bawah ini Pejabat Pengadaan Barang dan Jasa pada {INSTANSI} berdasarkan Keputusan Direktur{" "}
        {INSTANSI}, Nomor. {d.pp.skNomor || KOSONG} Tanggal {tanggalSk(d.pp.skTanggal)}, telah melaksanakan Proses Pengadaan Langsung mulai dari tanggal{" "}
        {tgl(k.undangan?.dokTanggal)} s/d {tgl(k.evaluasi?.tanggal)} dan dapat disimpulkan sebagai berikut :
      </p>
      <p className="jarak">A. Nama Penyedia Barang/Jasa dan Harga Penawaran/Penawaran Terkoreksi sebagai berikut :</p>
      <table className="dok-tabel kt-tabel-ringkas">
        <thead>
          <tr>
            <th>Penawar</th>
            <th>Harga Penawaran</th>
            <th>Penawaran Terkoreksi</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="tengah">{peny.nama}</td>
            <td>
              <Rp n={d.tawar.total} />
            </td>
            <td>
              <Rp n={d.tawar.total} />
            </td>
            <td />
          </tr>
        </tbody>
      </table>
      <p className="jarak">B. Metode Pengadaan Langsung</p>
      <p className="kt-menjorok">Metode Pengadaan Langsung yang digunakan berdasarkan Perpres No. 12 Tahun 2021</p>
      <p className="jarak">C. Unsur-unsur</p>
      <p className="kt-menjorok">Klarifikasi Teknis dan Negosiasi Harga/Biaya</p>
      <table className="dok-tabel kt-tabel-ringkas">
        <thead>
          <tr>
            <th>Penawar</th>
            <th>Penawaran Terkoreksi</th>
            <th>Negosiasi</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="tengah">{peny.nama}</td>
            <td>
              <Rp n={d.tawar.total} />
            </td>
            <td>
              <Rp n={d.nego.total} />
            </td>
          </tr>
        </tbody>
      </table>
      <p className="jarak">D. Rumusan yang digunakan</p>
      <p className="kt-menjorok">Rumusan yang digunakan adalah yang menguntungkan bagi Negara</p>
      <p className="jarak">E. Penetapan Calon Penyedia</p>
      <p className="kt-menjorok rata">Berdasarkan hasil Pengadaan Langsung, maka Pejabat Pengadaan berkesimpulan untuk memutuskan Penyedia Barang/Jasa tersebut dibawah ini sebagai Calon Penyedia :</p>
      <p className="kt-menjorok">CALON PENYEDIA</p>
      <Kv
        className="kt-kv-paket kt-menjorok"
        baris={[
          ["Nama Penyedia", peny.nama],
          ["Alamat", `${peny.alamat || KOSONG}${peny.kota ? ` ${peny.kota}` : ""}`],
          ["N.P.W.P.", peny.npwp || KOSONG],
          ["Harga Negosiasi", <Uang key="n" n={d.nego.total} />],
        ]}
      />
      <p className="rata jarak">Demikian Berita Acara Hasil Pengadaan Langsung ini diperbuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
      <div className="ttd-kanan">
        <Ttd {...ttdPp(d)} />
      </div>
      <Kaki />
    </section>
  );
}

/* =====================================================================
   Tahap 5 — SPK, Syarat Umum, Surat Pesanan, Tanda Terima Dokumen
   ===================================================================== */
function Spk(d: D) {
  const { p, k, peny } = d;
  const s = k.spk;
  const jangka = k.nd?.jangkaHari ?? 0;
  return (
    <section className="dok-hal kt-padat">
      <Kop />
      <table className="kt-spk">
        <colgroup>
          <col style={{ width: "40%" }} />
          <col />
        </colgroup>
        <tbody>
          <tr>
            <td rowSpan={2} className="kt-spk-judul">
              SURAT PERINTAH KERJA (SPK)
            </td>
            <td>
              SATUAN KERJA : POLITEKNIK ILMU PELAYARAN MAKASSAR
              <br />
              BADAN PENGEMBANGAN SDM PERHUBUNGAN
              <br />
              KEMENTERIAN PERHUBUNGAN
            </td>
          </tr>
          <tr>
            <td>
              NOMOR DAN TANGGAL SPK : {s?.nomor}
              <br />
              TANGGAL {tgl(s?.tanggal)}
            </td>
          </tr>
          <tr>
            <td rowSpan={3} className="tengah kt-tengah-v">
              PAKET PEKERJAAN : {p.pekerjaan}
            </td>
            <td>
              NOMOR DAN TANGGAL SURAT UNDANGAN PENGADAAN LANGSUNG : {k.undangan?.nomor} TANGGAL {tgl(k.undangan?.tanggal)}
            </td>
          </tr>
          <tr>
            <td>
              NOMOR DAN TANGGAL BERITA ACARA HASIL PENGADAAN LANGSUNG : {k.evaluasi?.bahplNomor} TANGGAL {tgl(k.evaluasi?.tanggal)}
            </td>
          </tr>
          <tr>
            <td>SPK ini mulai berlaku efektif terhitung sejak tanggal diterbitkannya SP dan penyelesaian keseluruhan pekerjaan sebagaimana diatur dalam SPK ini.</td>
          </tr>
          <tr>
            <td colSpan={2}>
              SUMBER DANA : Dibebankan dalam DIPA Nomor : {d.dipa} Tahun Anggaran {p.tahun} untuk mata anggaran kegiatan {p.mak}
            </td>
          </tr>
          <tr>
            <td colSpan={2}>
              WAKTU PELAKSANAAN PEKERJAAN : {angkaKata(jangka)} Hari Kalender mulai tanggal {tgl(s?.spTanggal)} S/D {tgl(s?.selesai)}
            </td>
          </tr>
          <tr>
            <td colSpan={2} className="kt-spk-isi">
              <table className="dok-tabel kt-tabel-harga">
                <colgroup>
                  <col style={{ width: "6%" }} />
                  <col />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "17%" }} />
                  <col style={{ width: "18%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>No.</th>
                    <th>Uraian</th>
                    <th>Kuantitas</th>
                    <th>Satuan Ukuran</th>
                    <th>Harga Satuan (Rp.)</th>
                    <th>Total (Rp.)</th>
                  </tr>
                </thead>
                <tbody>
                  {barisItem(p.item, (x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, <RpSatuan key="h" n={x.harga ?? 0} />, <Rp key="j" n={nilaiBaris(x.jumlah, x.harga ?? 0)} />], 4)}
                  {barisTotal(d.nego, p.ppn, 4, ["Jumlah", "PPN 11 %", "Nilai"])}
                  <tr>
                    <td colSpan={6} className="miring">
                      TERBILANG : {terbilangRupiah(d.nego.total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
      <table className="kt-spk jarak-kecil">
        <tbody>
          <tr>
            <td colSpan={2}>
              <b>INSTRUKSI KEPADA PENYEDIA</b> :
              <ol className="kt-butir">
                <li>
                  <span>1</span>
                  <div className="rata">
                    Pembayaran Prestasi Pekerjaan Pengadaan Barang dilakukan sekaligus sesuai dengan volume pekerjaan yang telah dikerjakan yang dinyatakan dengan Berita Acara
                    Penelitian/Pemeriksaan Hasil Pekerjaan oleh Panitia Penerima Hasil Pekerjaan {INSTANSI} dan Berita Acara Serah Terima Barang/Hasil Pekerjaan antara Pihak PPK dengan
                    Pihak Penyedia dan dibayarkan melalui Kantor Pelayanan Perbendaharaan Negara (KPPN) Makassar I, kepada :
                    <br />
                    <br />
                    {peny.bank || KOSONG} dengan nomor rekening : No. Rek: {peny.rekening || KOSONG} atas nama {peny.nama}, NPWP {peny.npwp || KOSONG}
                  </div>
                </li>
                <li>
                  <span>2</span>
                  <div className="rata">
                    Penagihan hanya dapat dilakukan setelah penyelesaian pekerjaan yang diperintahkan dalam SPK ini dan dibuktikan dengan Berita Acara Serah Terima. Jika pekerjaan tidak
                    dapat diselesaikan dalam jangka waktu pelaksanaan pekerjaan karena kesalahan atau kelalaian Penyedia maka Penyedia berkewajiban untuk membayar denda sebesar 1/1000
                    (satu per seribu) dari nilai Kontrak atau bagian Kontrak untuk setiap hari keterlambatan dan disetorkan ke kas negara.
                  </div>
                </li>
              </ol>
            </td>
          </tr>
          <tr>
            <td className="tengah">
              <Ttd atas={["Untuk dan atas nama", INSTANSI.toUpperCase(), "PEJABAT PEMBUAT KOMITMEN"]} nama={d.ppk.nama} bawah={bawahPejabat(d.ppk)} />
            </td>
            <td className="tengah">
              <Ttd atas={["Untuk dan atas nama Penyedia", peny.nama, ""]} nama={peny.pimpinan} bawah={bawahPenyedia(peny)} />
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

type Butir = string | { t: string; sub: string[] };
const SSUK: [string, Butir[]][] = [
  ["LINGKUP PEKERJAAN", ["Penyedia yang ditunjuk berkewajiban untuk menyelesaikan pekerjaan dalam jangka waktu yang ditentukan sesuai dengan volume, spesifikasi teknis dan harga yang tercantum dalam SPK."]],
  ["HUKUM YANG BERLAKU", ["Keabsahan, interpretasi, dan pelaksanaan SPK ini didasarkan kepada hukum Republik Indonesia."]],
  [
    "HARGA SPK",
    [
      "Pejabat Penandatangan Kontrak membayar kepada penyedia sebesar harga SPK.",
      "Harga SPK telah memperhitungkan keuntungan, beban pajak dan biaya overhead serta biaya asuransi (apabila dipersyaratkan).",
      "Rincian harga SPK sesuai dengan rincian yang tercantum dalam daftar kuantitas dan harga.",
    ],
  ],
  [
    "HAK KEPEMILIKAN",
    [
      "Pejabat Penandatangan Kontrak berhak atas kepemilikan semua barang/bahan yang terkait langsung atau disediakan sehubungan dengan jasa yang diberikan oleh penyedia kepada Pejabat Penandatangan Kontrak. Jika diminta oleh Pejabat Penandatangan Kontrak maka penyedia berkewajiban untuk membantu secara optimal pengalihan hak kepemilikan tersebut kepada Pejabat Penandatangan Kontrak sesuai dengan hukum yang berlaku.",
      "Hak kepemilikan atas peralatan dan barang/bahan yang disediakan oleh Pejabat Penandatangan Kontrak tetap pada Pejabat Penandatangan Kontrak, dan semua peralatan tersebut harus dikembalikan kepada Pejabat Penandatangan Kontrak pada saat SPK berakhir atau jika tidak diperlukan lagi oleh penyedia. Semua peralatan tersebut harus dikembalikan dalam kondisi yang sama pada saat diberikan kepada penyedia dengan pengecualian keausan akibat pemakaian yang wajar.",
    ],
  ],
  [
    "CACAT MUTU",
    [
      "Pejabat Penandatangan Kontrak akan memeriksa setiap hasil pekerjaan penyedia dan memberitahukan secara tertulis penyedia atas setiap cacat mutu yang ditemukan. Pejabat Penandatangan Kontrak dapat memerintahkan penyedia untuk menguji pekerjaan yang dianggap oleh Pejabat Penandatangan Kontrak mengandung cacat mutu. Penyedia bertanggung jawab atas cacat mutu selama masa garansi.",
    ],
  ],
  [
    "PERPAJAKAN",
    ["Penyedia berkewajiban untuk membayar semua pajak, bea, retribusi, dan pungutan lain yang sah yang dibebankan oleh hukum yang berlaku atas pelaksanaan SPK. Semua pengeluaran perpajakan ini dianggap telah termasuk dalam harga SPK."],
  ],
  [
    "HAK DAN KEWAJIBAN PEJABAT PENANDATANGAN KONTRAK",
    [
      "Penyedia dilarang untuk mengalihkan dan/atau mensubkontrakkan sebagian atau seluruh pekerjaan. Pengalihan seluruh pekerjaan hanya diperbolehkan dalam hal pergantian nama penyedia, baik sebagai akibat peleburan (merger) atau akibat lainnya.",
    ],
  ],
  [
    "JADWAL",
    [
      "SPK ini berlaku efektif pada tanggal penandatanganan oleh para pihak atau pada tanggal yang ditetapkan dalam Surat Perintah Pengiriman.",
      "Waktu pelaksanaan SPK adalah sejak tanggal mulai kerja yang tercantum dalam Surat Perintah Pengiriman.",
      "Penyedia harus menyelesaikan pekerjaan sesuai jadwal yang ditentukan.",
      "Apabila penyedia tidak dapat menyelesaikan pekerjaan sesuai jadwal karena keadaan diluar pengendaliannya dan penyedia telah melaporkan kejadian tersebut kepada Pejabat Penandatangan Kontrak, maka Pejabat Penandatangan Kontrak dapat melakukan penjadwalan kembali pelaksanaan tugas penyedia dengan adendum SPK.",
    ],
  ],
  [
    "ASURANSI",
    [
      {
        t: "Apabila dipersyaratkan, penyedia wajib menyediakan asuransi sejak Surat Perintah Pengiriman sampai dengan tanggal selesainya pemeliharaan untuk:",
        sub: [
          "Semua barang dan peralatan yang mempunyai risiko tinggi terjadinya kecelakaan, pelaksanaan pekerjaan, serta pekerja untuk pelaksanaan pekerjaan, atas segala risiko terhadap kecelakaan, kerusakan, kehilangan, serta risiko lain yang tidak dapat diduga;",
          "Pihak ketiga sebagai akibat kecelakaan di tempat kerjanya; dan",
        ],
      },
      "Besarnya asuransi sudah diperhitungkan dalam penawaran dan termasuk dalam harga SPK.",
    ],
  ],
  [
    "PENANGGUNGAN DAN RISIKO",
    [
      {
        t: "Penyedia berkewajiban untuk melindungi, membebaskan, dan menanggung tanpa batas Pejabat Penandatangan Kontrak beserta instansinya terhadap semua bentuk tuntutan, tanggung jawab, kewajiban, kehilangan, kerugian, denda, gugatan atau tuntutan hukum, proses pemeriksaan hukum, dan biaya yang dikenakan terhadap Pejabat Penandatangan Kontrak beserta instansinya (kecuali kerugian yang mendasari tuntutan tersebut disebabkan kesalahan atau kelalaian berat Pejabat Penandatangan Kontrak) sehubungan dengan klaim yang timbul dari hal-hal berikut terhitung sejak tanggal mulai kerja sampai dengan tanggal penandatanganan berita acara penyerahan akhir:",
        sub: [
          "Kehilangan atau kerusakan peralatan dan harta benda penyedia dan Personel;",
          "Cidera tubuh, sakit atau kematian Personel; dan/atau",
          "Kehilangan atau kerusakan harta benda, cidera tubuh, sakit atau kematian pihak lain.",
        ],
      },
      "Terhitung sejak tanggal mulai kerja sampai dengan tanggal penandatanganan berita acara serah terima, semua risiko kehilangan atau kerusakan hasil pekerjaan ini merupakan risiko penyedia, kecuali kerugian atau kerusakan tersebut diakibatkan oleh kesalahan atau kelalaian Pejabat Penandatangan Kontrak.",
      "Pertanggungan asuransi yang dimiliki oleh penyedia tidak membatasi kewajiban penanggungan dalam syarat ini.",
      "Kehilangan atau kerusakan terhadap hasil pekerjaan sejak tanggal mulai kerja sampai batas akhir garansi, harus diperbaiki, diganti atau dilengkapi oleh penyedia atas tanggungannya sendiri jika kehilangan atau kerusakan tersebut terjadi akibat tindakan atau kelalaian penyedia.",
    ],
  ],
  [
    "PENGAWASAN DAN PEMERIKSAAN",
    [
      "SPK ini berlaku efektif pada tanggal penandatanganan oleh para pihak sampai dengan Tanggal Penyerahan Akhir Pekerjaan dan hak dan kewajiban Para Pihak yang terdapat dalam SPK sudah terpenuhi;",
      "Masa Pelaksanaan dihitung sejak Tanggal Mulai Kerja yang tercantum dalam SPMK sampai dengan Tanggal Penyerahan Pertama Pekerjaan;",
      "Masa Pemeliharaan dihitung sejak Tanggal Penyerahan Pertama Pekerjaan sampai dengan Tanggal Penyerahan Akhir Pekerjaan;",
      "Paling lambat 7 (tujuh) hari kalender sejak diterbitkannya SPMK dan sebelum pelaksanaan pekerjaan, Pejabat Penandatangan Kontrak bersama dengan Penyedia, unsur perancangan, dan unsur pengawasan, harus sudah menyelenggarakan rapat persiapan pelaksanaan kontrak;",
      "Hasil rapat persiapan pelaksanaan Kontrak dituangkan dalam Berita Acara Rapat Persiapan Pelaksanaan Kontrak;",
      "Pada tahap awal pelaksanaan kontrak, Pejabat Penandatangan Kontrak dan Pengawas Pekerjaan bersama-sama dengan Penyedia melakukan pengukuran dan pemeriksaan detail terhadap kondisi lokasi pekerjaan untuk setiap rencana mata pembayaran, Tenaga Kerja Konstruksi, dan Peralatan Utama (Mutual Check 0%);",
      "Hasil pemeriksaan bersama dituangkan dalam Berita Acara. Apabila dalam pengukuran/pemeriksaan bersama mengakibatkan perubahan isi kontrak, maka harus dituangkan dalam adendum SPK;",
      "Penyedia harus menyelesaikan pekerjaan sesuai jadwal yang ditentukan;",
      "Apabila penyedia tidak dapat menyelesaikan pekerjaan sesuai jadwal karena keadaan diluar pengendaliannya dan penyedia telah melaporkan kejadian tersebut kepada Pejabat Penandatangan Kontrak, maka Pejabat Penandatangan Kontrak dapat melakukan penjadwalan kembali pelaksanaan tugas penyedia dengan adendum SPK.",
    ],
  ],
  [
    "PENGUJIAN",
    [
      "Jika Pejabat Penandatangan Kontrak atau Pengawas Pekerjaan memerintahkan penyedia untuk melakukan pengujian Cacat Mutu yang tidak tercantum dalam Spesifikasi Teknis dan Gambar, dan hasil uji coba menunjukkan adanya Cacat Mutu maka penyedia berkewajiban untuk menanggung biaya pengujian tersebut. Jika tidak ditemukan adanya Cacat Mutu maka uji coba tersebut dianggap sebagai Peristiwa Kompensasi.",
    ],
  ],
  [
    "LAPORAN HASIL PEKERJAAN",
    [
      "Pemeriksaan pekerjaan dilakukan selama pelaksanaan Kontrak terhadap kemajuan pekerjaan dalam rangka pengawasan kualitas dan waktu pelaksanaan pekerjaan. Hasil pemeriksaan pekerjaan dituangkan dalam laporan kemajuan hasil pekerjaan.",
      "Untuk merekam pelaksanaan pekerjaan, Pejabat Penandatangan Kontrak dapat menugaskan Pengawas Pekerjaan dan/atau tim teknis membuat foto-foto dokumentasi pelaksanaan pekerjaan di lokasi pekerjaan.",
    ],
  ],
  [
    "WAKTU PENYELESAIAN PEKERJAAN",
    [
      "Kecuali SPK diputuskan lebih awal, penyedia berkewajiban untuk memulai pelaksanaan pekerjaan pada tanggal mulai kerja, dan melaksanakan pekerjaan sesuai dengan program mutu, serta menyelesaikan pekerjaan selambat-lambatnya pada tanggal penyelesaian yang ditetapkan dalam surat perintah pengiriman.",
      "Jika pekerjaan tidak selesai pada tanggal penyelesaian disebabkan karena kesalahan atau kelalaian penyedia maka penyedia dikenakan sanksi berupa denda keterlambatan.",
      "Jika keterlambatan tersebut disebabkan oleh Peristiwa Kompensasi maka Pejabat Penandatangan Kontrak memberikan tambahan perpanjangan waktu penyelesaian pekerjaan.",
      "Tanggal penyelesaian yang dimaksud dalam ketentuan ini adalah tanggal penyelesaian semua pekerjaan.",
    ],
  ],
  [
    "SERAH TERIMA PEKERJAAN",
    [
      "Setelah pekerjaan selesai 100% (seratus persen), penyedia mengajukan permintaan secara tertulis kepada Pejabat Penandatangan Kontrak untuk penyerahan pekerjaan.",
      "Jaminan bebas cacat mutu ini berlaku selama masa garansi berlaku.",
      "Pejabat Penandatangan Kontrak akan menyampaikan pemberitahuan cacat mutu kepada Penyedia segera setelah ditemukan cacat mutu tersebut selama masa garansi berlaku.",
      "Apabila terdapat kekurangan-kekurangan dan/atau cacat hasil pekerjaan, penyedia wajib memperbaiki/menyelesaikannya, atas perintah Pejabat Penandatangan Kontrak.",
      "Pejabat Penandatangan Kontrak menerima hasil pekerjaan setelah seluruh hasil pekerjaan dilaksanakan sesuai dengan ketentuan SPK.",
      "Pembayaran dilakukan sebesar 100% (seratus persen) dari harga SPK dan penyedia harus menyerahkan Sertifikat Garansi.",
    ],
  ],
  [
    "JAMINAN BEBAS CACAT MUTU/GARANSI",
    [
      "Penyedia dengan jaminan pabrikan dari produsen pabrikan (jika ada) berkewajiban untuk menjamin bahwa selama penggunaan secara wajar, Barang tidak mengandung cacat mutu yang disebabkan oleh tindakan atau kelalaian Penyedia, atau cacat mutu akibat desain, bahan, dan cara kerja.",
      "Jaminan bebas cacat mutu ini berlaku selama masa garansi berlaku.",
      "Pejabat Penandatangan Kontrak akan menyampaikan pemberitahuan cacat mutu kepada Penyedia segera setelah ditemukan cacat mutu tersebut selama masa garansi berlaku.",
      "Terhadap pemberitahuan cacat mutu oleh Pejabat Penandatangan Kontrak, Penyedia berkewajiban untuk memperbaiki, mengganti, dan/atau melengkapi Barang dalam jangka waktu sesuai dengan syarat dan ketentuan dalam Sertifikat Garansi.",
      "Jika Penyedia tidak memperbaiki, mengganti, atau melengkapi Barang akibat cacat mutu dalam jangka waktu sesuai dengan syarat dan ketentuan dalam Sertifikat Garansi, Pejabat Penandatangan Kontrak akan menghitung biaya perbaikan yang diperlukan, dan Pejabat Penandatangan Kontrak secara langsung atau melalui pihak ketiga yang ditunjuk oleh Pejabat Penandatangan Kontrak akan melakukan perbaikan tersebut. Penyedia berkewajiban untuk membayar biaya perbaikan atau penggantian tersebut sesuai dengan klaim yang diajukan secara tertulis oleh Pejabat Penandatangan Kontrak.",
      "Selain kewajiban penggantian biaya, Penyedia yang lalai memperbaiki cacat mutu dikenakan Sanksi Daftar Hitam.",
    ],
  ],
  [
    "PERUBAHAN SPK",
    [
      "SPK hanya dapat diubah melalui adendum SPK.",
      {
        t: "Perubahan SPK dapat dilaksanakan dalam hal terdapat perbedaan antara kondisi lapangan pada saat pelaksanaan dengan SPK dan disetujui oleh para pihak, meliputi:",
        sub: [
          "Menambah atau mengurangi volume yang tercantum dalam SPK;",
          "Menambah dan/atau mengurangi jenis kegiatan;",
          "Mengubah spesifikasi teknis sesuai dengan kondisi lapangan; dan/atau",
          "Mengubah jadwal pelaksanaan pekerjaan.",
        ],
      },
      "Untuk kepentingan perubahan SPK, Pejabat Penandatangan Kontrak dapat dibantu Pejabat Peneliti Pelaksanaan Kontrak.",
    ],
  ],
  [
    "PERISTIWA KOMPENSASI",
    [
      {
        t: "Peristiwa Kompensasi dapat diberikan kepada penyedia dalam hal sebagai berikut:",
        sub: [
          "Pejabat Penandatangan Kontrak mengubah jadwal yang dapat mempengaruhi pelaksanaan pekerjaan;",
          "Keterlambatan pembayaran kepada penyedia;",
          "Pejabat Penandatangan Kontrak tidak memberikan gambar-gambar, spesifikasi dan/atau instruksi sesuai jadwal yang dibutuhkan;",
          "Penyedia belum bisa masuk ke lokasi sesuai jadwal;",
          "Pejabat Penandatangan Kontrak menginstruksikan kepada pihak penyedia untuk melakukan pengujian tambahan yang setelah dilaksanakan pengujian ternyata tidak ditemukan kerusakan/kegagalan/penyimpangan;",
          "Pejabat Penandatangan Kontrak memerintahkan penundaan pelaksanaan pekerjaan;",
          "Pejabat Penandatangan Kontrak memerintahkan untuk mengatasi kondisi tertentu yang tidak dapat diduga sebelumnya dan disebabkan oleh Pejabat Penandatangan Kontrak;",
          "Ketentuan lain dalam SPK.",
        ],
      },
      "Jika Peristiwa Kompensasi mengakibatkan pengeluaran tambahan dan/atau keterlambatan penyelesaian pekerjaan maka Pejabat Penandatangan Kontrak berkewajiban untuk membayar ganti rugi dan/atau memberikan perpanjangan waktu penyelesaian pekerjaan.",
      "Ganti rugi hanya dapat dibayarkan jika berdasarkan data penunjang dan perhitungan kompensasi yang diajukan oleh penyedia kepada Pejabat Penandatangan Kontrak, dapat dibuktikan kerugian nyata akibat Peristiwa Kompensasi.",
      "Perpanjangan waktu penyelesaian pekerjaan hanya dapat diberikan jika berdasarkan data penunjang dan perhitungan kompensasi yang diajukan oleh penyedia kepada Pejabat Penandatangan Kontrak, dapat dibuktikan perlunya tambahan waktu akibat Peristiwa Kompensasi.",
      "Penyedia tidak berhak atas ganti rugi dan/atau perpanjangan waktu penyelesaian pekerjaan jika penyedia gagal atau lalai untuk memberikan peringatan dini dalam mengantisipasi atau mengatasi dampak Peristiwa Kompensasi.",
    ],
  ],
  [
    "PERPANJANGAN WAKTU",
    [
      "Jika terjadi Peristiwa Kompensasi sehingga penyelesaian pekerjaan akan melampaui tanggal penyelesaian maka penyedia berhak untuk meminta perpanjangan tanggal penyelesaian berdasarkan data penunjang. Pejabat Penandatangan Kontrak berdasarkan pertimbangan Pengawas Pekerjaan memperpanjang tanggal penyelesaian pekerjaan secara tertulis. Perpanjangan tanggal penyelesaian harus dilakukan melalui adendum SPK.",
      "Pejabat Penandatangan Kontrak dapat menyetujui perpanjangan waktu pelaksanaan setelah melakukan penelitian terhadap usulan tertulis yang diajukan oleh penyedia.",
    ],
  ],
  [
    "PENGHENTIAN DAN PEMUTUSAN SPK",
    [
      "Penghentian SPK dapat dilakukan karena terjadi Keadaan Kahar.",
      "Dalam hal SPK dihentikan, Pejabat Penandatangan Kontrak wajib membayar kepada penyedia sesuai dengan prestasi pekerjaan yang telah dicapai.",
      "Pemutusan SPK dapat dilakukan oleh pihak Pejabat Penandatangan Kontrak atau pihak penyedia.",
      {
        t: "Menyimpang dari Pasal 1266 dan 1267 Kitab Undang-Undang Hukum Perdata, pemutusan SPK melalui pemberitahuan tertulis dapat dilakukan apabila:",
        sub: [
          "Penyedia terbukti melakukan KKN, kecurangan dan/atau pemalsuan dalam proses Pengadaan yang diputuskan oleh instansi yang berwenang;",
          "Pengaduan tentang penyimpangan prosedur, dugaan KKN dan/atau pelanggaran persaingan sehat dalam pelaksanaan pengadaan dinyatakan benar oleh instansi yang berwenang;",
          "Penyedia lalai/cidera janji dalam melaksanakan kewajibannya dan tidak memperbaiki kelalaiannya dalam jangka waktu yang telah ditetapkan;",
          "Penyedia tanpa persetujuan Pejabat Penandatangan Kontrak, tidak memulai pelaksanaan pekerjaan;",
          "Penyedia menghentikan pekerjaan dan penghentian ini tidak tercantum dalam program mutu serta tanpa persetujuan Pejabat Penandatangan Kontrak;",
          "Penyedia berada dalam keadaan pailit;",
          "Penyedia gagal memperbaiki kinerja setelah mendapat Surat Peringatan sebanyak 3 (tiga) kali;",
          "Penyedia selama Masa SPK gagal memperbaiki Cacat Mutu dalam jangka waktu yang ditetapkan oleh Pejabat Penandatangan Kontrak;",
          "Pejabat Penandatangan Kontrak memerintahkan penyedia untuk menunda pelaksanaan atau kelanjutan pekerjaan, dan perintah tersebut tidak ditarik selama 28 (dua puluh delapan) hari; dan/atau",
          "Pejabat Penandatangan Kontrak tidak menerbitkan surat perintah pembayaran untuk pembayaran tagihan angsuran sesuai dengan yang disepakati sebagaimana tercantum dalam SPK.",
        ],
      },
      {
        t: "Dalam hal pemutusan SPK dilakukan karena kesalahan penyedia:",
        sub: [
          "Sisa uang muka harus dilunasi oleh Penyedia atau Jaminan Uang Muka dicairkan (apabila diberikan);",
          "Penyedia membayar denda keterlambatan (apabila ada); dan/atau",
          "Penyedia dikenakan Sanksi Daftar Hitam.",
        ],
      },
      "Dalam hal pemutusan SPK dilakukan karena Pejabat Penandatangan Kontrak terlibat penyimpangan prosedur, melakukan KKN dan/atau pelanggaran persaingan sehat dalam pelaksanaan pengadaan, maka Pejabat Penandatangan Kontrak dikenakan sanksi berdasarkan peraturan perundang-undangan.",
    ],
  ],
  [
    "PEMBAYARAN",
    [
      {
        t: "Pembayaran prestasi hasil pekerjaan yang disepakati dilakukan oleh Pejabat Penandatangan Kontrak, dengan ketentuan:",
        sub: [
          "Penyedia telah mengajukan tagihan disertai laporan kemajuan hasil pekerjaan;",
          "Pembayaran dilakukan dengan pembayaran secara sekaligus;",
          "Pembayaran harus dipotong denda (apabila ada), dan pajak;",
        ],
      },
      "Pembayaran terakhir hanya dilakukan setelah pekerjaan selesai 100% (seratus persen) dan Berita Acara Serah Terima ditandatangani.",
      "Pejabat Penandatangan Kontrak dalam kurun waktu 7 (tujuh) hari kerja setelah pengajuan permintaan pembayaran dari penyedia harus sudah mengajukan surat permintaan pembayaran kepada Pejabat Penandatangan Surat Perintah Membayar (PPSPM).",
      "Bila terdapat ketidaksesuaian dalam perhitungan angsuran, tidak akan menjadi alasan untuk menunda pembayaran. Pejabat Penandatangan Kontrak dapat meminta penyedia untuk menyampaikan perhitungan prestasi sementara dengan mengesampingkan hal-hal yang sedang menjadi perselisihan.",
    ],
  ],
  [
    "DENDA",
    [
      "Jika pekerjaan tidak dapat diselesaikan dalam jangka waktu pelaksanaan pekerjaan karena kesalahan atau kelalaian Penyedia maka Penyedia berkewajiban untuk membayar denda kepada Pejabat Penandatangan Kontrak sebesar 1/1000 (satu permil) dari nilai SPK (tidak termasuk PPN) untuk setiap hari keterlambatan atau 1/1000 (satu permil) dari nilai bagian SPK yang tercantum dalam SPK (tidak termasuk PPN).",
      "Pejabat Penandatangan Kontrak mengenakan Denda dengan memotong pembayaran prestasi pekerjaan penyedia. Pembayaran Denda tidak mengurangi tanggung jawab kontraktual penyedia.",
    ],
  ],
  [
    "PENYELESAIAN PERSELISIHAN",
    [
      "Pejabat Penandatangan Kontrak dan penyedia berkewajiban untuk berupaya sungguh-sungguh menyelesaikan secara damai semua perselisihan yang timbul dari atau berhubungan dengan SPK ini atau interpretasinya selama atau setelah pelaksanaan pekerjaan. Jika perselisihan tidak dapat diselesaikan secara musyawarah maka perselisihan akan diselesaikan melalui Layanan Penyelesaian Sengketa, arbitrase atau Pengadilan Negeri.",
    ],
  ],
  [
    "LARANGAN PEMBERIAN KOMISI",
    [
      "Penyedia menjamin bahwa tidak satu pun personel satuan kerja Pejabat Penandatangan Kontrak telah atau akan menerima komisi atau keuntungan tidak sah lainnya baik langsung maupun tidak langsung dari SPK ini. Penyedia menyetujui bahwa pelanggaran syarat ini merupakan pelanggaran yang mendasar terhadap SPK ini.",
    ],
  ],
];
const HURUF = "abcdefghijklmnopqrstuvwxyz";

function SyaratUmum(d: D) {
  return (
    <section className="dok-hal dok-arial kt-ssuk">
      <p className="tengah">
        <u>SYARAT UMUM</u>
      </p>
      <p className="tengah">SURAT PERINTAH KERJA (SPK)</p>
      <p className="tengah">{d.p.pekerjaan}</p>
      <p className="tengah">{d.k.spk?.nomor}</p>
      <div className="kt-ssuk-kotak">
        {SSUK.map(([judul, butir], i) => (
          <div key={judul} className="kt-ssuk-pasal">
            <p className="tebal">
              {i + 1}
              <span className="sela-kecil" />
              {judul}
            </p>
            {butir.length === 1 && typeof butir[0] === "string" ? (
              <p className="rata kt-ssuk-isi">{butir[0]}</p>
            ) : (
              <ol className="kt-butir kt-ssuk-isi">
                {butir.map((b, j) => (
                  <li key={j}>
                    <span>{HURUF[j]}.</span>
                    <div className="rata">
                      {typeof b === "string" ? b : b.t}
                      {typeof b !== "string" && (
                        <ol className="kt-butir">
                          {b.sub.map((s, n) => (
                            <li key={n}>
                              <span>{n + 1})</span>
                              <div>{s}</div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
        <div className="kt-paraf" aria-label="Kotak paraf">
          <span />
          <span />
        </div>
      </div>
    </section>
  );
}

function SuratPesanan(d: D) {
  const { p, k, peny } = d;
  const s = k.spk;
  const jangka = k.nd?.jangkaHari ?? 0;
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="SURAT PESANAN (SP)" nomor={s?.spNomor} />
      <p className="tengah kt-kecil">Paket Pekerjaan : {p.pekerjaan}</p>
      <p className="jarak">Yang bertanda tangan di bawah ini :</p>
      <Kv
        className="ba-kv jarak-kecil"
        baris={[
          ["Nama", <b key="n">{d.ppk.nama}</b>],
          ["Jabatan", "PEJABAT PEMBUAT KOMITMEN"],
          ["Alamat", ALAMAT_PENDEK],
        ]}
      />
      <p>selanjutnya disebut sebagai Pejabat Pembuat Komitmen ;</p>
      <p className="rata jarak">
        berdasarkan Surat Perintah Kerja (SPK) {p.pekerjaan} nomor : {s?.nomor} tanggal {tgl(s?.tanggal)}, bersama ini memerintahkan :
      </p>
      <Kv
        className="ba-kv jarak-kecil"
        baris={[
          ["Penyedia", peny.nama],
          ["Alamat", `${peny.alamat || KOSONG}${peny.kota ? `, ${peny.kota}` : ""}`],
        ]}
      />
      <p className="jarak-kecil">yang dalam hal ini diwakili oleh : {peny.pimpinan || KOSONG}</p>
      <p>selanjutnya disebut sebagai Penyedia Barang ;</p>
      <p className="jarak">untuk mengirimkan barang dengan memperhatikan ketentuan-ketentuan sebagai berikut :</p>
      <ol className="kt-butir">
        <li>
          <span>1.</span>
          <div>
            <u>Rincian Barang :</u>
            <TabelBarang
              item={p.item}
              kelas="kt-tabel-harga"
              kepala={["No.", "Jenis Barang", "Volume", "", "Harga Satuan", "Total Harga"]}
              lebar={["6%", "", "8%", "7%", "17%", "19%"]}
              isi={(x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, <RpSatuan key="h" n={x.harga ?? 0} />, <Rp key="j" n={nilaiBaris(x.jumlah, x.harga ?? 0)} />]}
            />
          </div>
        </li>
        <li>
          <span>2.</span>
          <div>
            <u>Tanggal Barang Diterima :</u> {tgl(s?.selesai)}
          </div>
        </li>
        <li>
          <span>3.</span>
          <div>
            <u>Syarat-syarat pekerjaan :</u> sesuai dengan persyaratan dan ketentuan Kontrak;
          </div>
        </li>
        <li>
          <span>4.</span>
          <div>
            Waktu penyelesaian : selama {angkaKata(jangka)} Hari Kalender dan pekerjaan harus sudah selesai pada tanggal {tgl(s?.selesai)}
          </div>
        </li>
        <li>
          <span>5.</span>
          <div>
            <u>Alamat pengiriman barang :</u> {ALAMAT_PENDEK}
          </div>
        </li>
        <li>
          <span>6.</span>
          <div className="rata">
            <u>Denda</u> : Terhadap setiap hari keterlambatan penyelesaian pekerjaan Penyedia Jasa akan dikenakan Denda Keterlambatan sebesar 1/1000 (satu per seribu) dari nilai
            Kontrak atau bagian Kontrak untuk setiap hari keterlambatan dan disetorkan ke kas negara.
          </div>
        </li>
      </ol>
      <TtdDua
        kiri={{ atas: ["", "Untuk dan atas nama", INSTANSI.toUpperCase(), "PEJABAT PEMBUAT KOMITMEN"], nama: d.ppk.nama, bawah: bawahPejabat(d.ppk) }}
        kanan={{ atas: [`Makassar, ${tgl(s?.spTanggal)}`, "Menerima dan Menyetujui :", "Untuk dan atas nama", peny.nama], nama: peny.pimpinan, bawah: bawahPenyedia(peny) }}
      />
      <Kaki />
    </section>
  );
}

function TandaTerimaDokumen(d: D) {
  const { p, k } = d;
  const s = k.spk;
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="TANDA TERIMA DOKUMEN" />
      <table className="dok-tabel kt-tabel-dokumen jarak">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col style={{ width: "36%" }} />
          <col />
          <col style={{ width: "12%" }} />
          <col style={{ width: "7%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>Nama Barang / Isi Surat</th>
            <th>No. Surat</th>
            <th>Banyaknya</th>
            <th>Ket</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              [`Surat Perintah Kerja (SPK) ${p.pekerjaan}`, s?.nomor ?? "", "1 Rangkap"],
              [`Surat Pesanan ${p.pekerjaan}`, s?.spNomor ?? "", "1 Rangkap"],
              [`Syarat - syarat Umum Kontrak (SSUK) SPK ${p.pekerjaan}`, "", ""],
            ] as [string, string, string][]
          ).map(([a, b, c], i) => (
            <tr key={i}>
              <td className="tengah">{i + 1}</td>
              <td>{a}</td>
              <td className="tengah">{b}</td>
              <td>{c}</td>
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <TtdDua
        kiri={{ atas: ["", "Yang Menerima"], nama: d.peny.pimpinan, bawah: bawahPenyedia(d.peny) }}
        kanan={{ atas: [`Makassar, ${tgl(s?.tanggal)}`, "Yang Menyerahkan"], nama: d.ppk.nama, bawah: ["PEJABAT PEMBUAT KOMITMEN"] }}
      />
      <Kaki />
    </section>
  );
}

/* =====================================================================
   Tahap 6 — Pemeriksaan, BAST, serah terima ke KPA, tanda terima barang
   ===================================================================== */
const pemeriksa = (p: Paket) => `Belanja ${p.dana === "RM" ? "Rupiah Murni" : "BLU"}/Pemeriksa Hasil Pekerjaan`;

function BaPemeriksaan(d: D) {
  const { p, k, peny, ppk } = d;
  const t = k.terima;
  const ht = hariTanggalKata(t?.bapTanggal);
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA PEMERIKSAAN BARANG" nomor={t?.bapNomor} />
      <p className="rata jarak">
        Pada Hari ini {ht.hari} tanggal {ht.tanggal} berdasarkan Surat Keputusan Direktur {INSTANSI} Nomor : {ppk.skNomor || KOSONG} {tanggalSk(ppk.skTanggal)} menerangkan
        dengan sebenarnya bahwa telah melakukan penelitian dan pemeriksaan hasil Pekerjaan {p.pekerjaan} pada {INSTANSI} yang dilaksanakan oleh :
      </p>
      <Kv
        className="kt-kv-ba jarak"
        baris={[
          ["Penyedia Barang/Jasa", peny.nama],
          ["Alamat", `${peny.alamat || KOSONG}${peny.kota ? `, ${peny.kota}` : ""}`],
        ]}
      />
      <p className="rata jarak">
        berdasarkan Surat Perintah Kerja Nomor : {k.spk?.nomor} tanggal : {tgl(k.spk?.tanggal)} tentang pelaksanaan pekerjaan {p.pekerjaan} pada {INSTANSI}.
      </p>
      <p className="rata jarak">Berdasarkan hasil penelitian dan pemeriksaan, pekerjaan telah dilaksanakan dengan baik dan pekerjaan telah diterima dalam keadaan baik dan lengkap seluruhnya</p>
      <p className="jarak">Adapun hasil penelitian dan pemeriksaan adalah sebagaimana terlampir.</p>
      <p className="rata jarak">Demikian Berita Acara ini dibuat dengan sebenarnya untuk diketahui dan dipergunakan sebagaimana mestinya.</p>
      <div className="kt-dibuat">
        <Kv
          baris={[
            ["Dibuat di", "Makassar"],
            ["Pada Tanggal", tgl(t?.bapTanggal)],
          ]}
        />
      </div>
      <TtdDua
        kiri={{ atas: ["PENYEDIA BARANG/JASA", peny.nama], nama: peny.pimpinan, bawah: bawahPenyedia(peny) }}
        kanan={{ atas: ["PEJABAT PEMBUAT KOMITMEN", pemeriksa(p)], nama: ppk.nama, bawah: [`NIP. ${nipCetak(ppk.nip)}`] }}
      />
      <Kaki />
    </section>
  );
}

function LampiranPemeriksaan(d: D) {
  const { p, k, peny, ppk } = d;
  const t = k.terima;
  return (
    <section className="dok-hal">
      <p>Lampiran B.A. Pemeriksaan Barang</p>
      <Kv
        className="lamp-kv"
        baris={[
          ["Nomor", t?.bapNomor],
          ["Tanggal", tgl(t?.bapTanggal)],
        ]}
      />
      <table className="dok-tabel tabel-blok tabel-lamp-bap">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col />
          <col style={{ width: "9%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "15%" }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>No.</th>
            <th rowSpan={2}>Nama Barang</th>
            <th rowSpan={2} colSpan={2}>
              Volume
            </th>
            <th colSpan={2}>Kondisi</th>
          </tr>
          <tr>
            <th>Memenuhi</th>
            <th>Tidak Memenuhi</th>
          </tr>
        </thead>
        <tbody>
          <tr className="blok-jarak">{kosong(6)}</tr>
          {barisItem(p.item, (x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, t?.centang ? "√" : "", ""], 4)}
          <tr className="blok-jarak blok-akhir">{kosong(6)}</tr>
        </tbody>
      </table>
      <TtdDua
        kiri={{ atas: ["", "PENYEDIA BARANG/JASA", peny.nama], nama: peny.pimpinan, bawah: bawahPenyedia(peny) }}
        kanan={{ atas: [`Makassar, ${tgl(t?.bapTanggal)}`, "PEJABAT PEMBUAT KOMITMEN", pemeriksa(p)], nama: ppk.nama, bawah: [`NIP. ${nipCetak(ppk.nip)}`] }}
      />
    </section>
  );
}

const PASAL_BAST = [
  (pekerjaan: string) => `PIHAK KEDUA menyerahkan kepada PIHAK PERTAMA hasil pekerjaan : ${pekerjaan}`,
  () => "PIHAK PERTAMA menerima barang/hasil pekerjaan tersebut diatas dari PIHAK KEDUA, dan menyatakan pekerjaan tersebut telah dilaksanakan dengan baik dan barang telah diterima dalam keadaan baik, baru dan lengkap seluruhnya.",
  () => "Daftar lampiran Barang/hasil Pekerjaan lengkap yang ditanda tangani oleh PIHAK PERTAMA dan PIHAK KEDUA merupakan bagian yang tidak terpisahkan dalam Berita Acara ini.",
  () => "Berita Acara Serah Terima Barang/ Hasil Pekerjaan ini akan ditinjau kembali apabila kemudian hari ternyata terdapat kekeliruan.",
];

function Bast(d: D) {
  const { p, k, peny, ppk } = d;
  const t = k.terima;
  const ht = hariTanggalKata(t?.bastTanggal);
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA SERAH TERIMA BARANG / HASIL PEKERJAAN" nomor={t?.bastNomor} />
      <p className="rata jarak">
        Pada hari ini {ht.hari} tanggal {ht.tanggal} masing – masing yang bertanda tangan di bawah ini :
      </p>
      <table className="dok-kv bast-pihak jarak">
        <tbody>
          <tr><td>I.</td><td>N a m a</td><td>:</td><td>{ppk.nama}</td></tr>
          <tr><td /><td>NIP</td><td>:</td><td>{nipCetak(ppk.nip)}</td></tr>
          <tr><td /><td>Jabatan</td><td>:</td><td>PEJABAT PEMBUAT KOMITMEN</td></tr>
          <tr><td /><td colSpan={3}>Dalam hal ini yang berhak menerima dan mengeluarkan hasil Pekerjaan,</td></tr>
          <tr><td /><td colSpan={3}>Selanjutnya disebut sebagai <b>PIHAK PERTAMA</b>.</td></tr>
          <tr><td>II.</td><td>N a m a</td><td>:</td><td>{peny.pimpinan || KOSONG}</td></tr>
          <tr><td /><td>Jabatan</td><td>:</td><td>{peny.jabatan || "Direktur"} {peny.nama}</td></tr>
          <tr className="sela-baris"><td colSpan={4} /></tr>
          <tr><td /><td>Alamat</td><td>:</td><td>{peny.alamat || KOSONG}{peny.kota ? `, ${peny.kota}` : ""}</td></tr>
          <tr className="sela-baris"><td colSpan={4} /></tr>
          <tr><td /><td colSpan={3}>Untuk selanjutnya disebut sebagai <b>PIHAK KEDUA</b></td></tr>
        </tbody>
      </table>
      <p className="rata jarak">
        Kedua belah pihak menyetujui untuk menerima/menyerahkan barang–barang sesuai Surat Perintah Kerja Nomor : {k.spk?.nomor} tanggal : {tgl(k.spk?.tanggal)}, sebagaimana diatur
        dalam ketentuan-ketentuan sebagai berikut :
      </p>
      {PASAL_BAST.map((f, i) => (
        <Fragment key={i}>
          <p className="tengah jarak-kecil">PASAL {i + 1}</p>
          <p className="rata">{f(p.pekerjaan)}</p>
        </Fragment>
      ))}
      <TtdDua kiri={{ atas: ["", "PIHAK PERTAMA"], nama: ppk.nama, bawah: bawahPejabat(ppk) }} kanan={{ atas: [`Makassar, ${tgl(t?.bastTanggal)}`, "PIHAK KEDUA"], nama: peny.pimpinan, bawah: bawahPenyedia(peny) }} />
      <Kaki />
    </section>
  );
}

function LampiranBast(d: D) {
  const { p, k, peny, ppk } = d;
  const t = k.terima;
  return (
    <section className="dok-hal">
      <p>Lampiran B.A. Serah Terima Barang/Hasil Pekerjaan</p>
      <Kv
        className="lamp-kv"
        baris={[
          ["Nomor", t?.bastNomor],
          ["Tanggal", tgl(t?.bastTanggal)],
        ]}
      />
      <TabelBarang
        item={p.item}
        kepala={["No.", "Nama Barang", "Volume", "", "Keterangan"]}
        lebar={["6%", "", "10%", "9%", "22%"]}
        isi={(x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, x.ket]}
      />
      <TtdDua kiri={{ atas: ["", "PIHAK PERTAMA"], nama: ppk.nama, bawah: bawahPejabat(ppk) }} kanan={{ atas: [`Makassar, ${tgl(t?.bastTanggal)}`, "PIHAK KEDUA"], nama: peny.pimpinan, bawah: bawahPenyedia(peny) }} />
    </section>
  );
}

function SerahTerimaKpa(d: D) {
  const { p, k, ppk, kpa } = d;
  const t = k.terima;
  const ht = hariTanggalKata(t?.bsthpTanggal);
  const alamat = (
    <>
      {INSTANSI}
      <br />
      {ALAMAT.replace(" Kota", ",  Kota")}
    </>
  );
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA SERAH TERIMA HASIL PEKERJAAN" nomor={t?.bsthpNomor} />
      <p className="rata jarak">
        Pada hari ini {ht.hari} tanggal {ht.tanggal} masing – masing yang bertanda tangan di bawah ini :
      </p>
      <ol className="kt-butir jarak">
        <li>
          <span>I.</span>
          <div>
            Dari Pihak PPK
            <Kv className="kt-kv-pihak" baris={[["N a m a", ppk.nama], ["Jabatan", "PEJABAT PEMBUAT KOMITMEN"], ["Alamat", alamat]]} />
          </div>
        </li>
        <li>
          <span>II.</span>
          <div>
            Dari Pihak PA/KPA
            <Kv className="kt-kv-pihak" baris={[["N a m a", kpa.nama], ["Jabatan", "PA/KPA"], ["Alamat", alamat]]} />
          </div>
        </li>
      </ol>
      <Kv className="kt-kv-pihak jarak" baris={[["Nomor DIPA/DPA", d.dipa]]} />
      <p className="rata jarak">
        Dengan ini Pihak PPK telah menyerahkan Dokumen Administrasi Hasil Pekerjaan untuk Paket Pekerjaan {p.pekerjaan} sesuai Surat Perjanjian/SPK Nomor : {k.spk?.nomor} tanggal :{" "}
        {tgl(k.spk?.tanggal)} kepada Pihak PA/KPA
      </p>
      <p className="rata jarak">
        Berdasarkan Surat Perintah Kerja : Nomor : {k.spk?.nomor} Tanggal {tgl(k.spk?.tanggal)}, maka dilakukan Penyerahan serah terima dari PPK ke PA/KPA
      </p>
      <p className="rata jarak">Demikian Berita Serah Terima ini dibuat dengan sebenarnya dalam rangkap 3 (Tiga) untuk dipergunakan sebagaimana mestinya</p>
      <TtdDua kiri={{ atas: ["PIHAK PPK"], nama: ppk.nama, bawah: bawahPejabat(ppk) }} kanan={{ atas: ["PIHAK PA/KPA"], nama: kpa.nama, bawah: bawahPejabat(kpa) }} />
      <Kaki />
    </section>
  );
}

function TandaTerimaBarang(d: D) {
  const { p, k, ppk } = d;
  return (
    <section className="dok-hal">
      <p className="tengah">TANDA TERIMA BARANG</p>
      <p className="tengah">{p.pekerjaan}</p>
      <TabelBarang
        item={p.item}
        kepala={["No", "Nama Barang", "Volume", "Satuan", "Keterangan"]}
        lebar={["6%", "", "10%", "12%", "17%"]}
        isi={(x, no) => [no, x.uraian, angkaVolume(x.jumlah), x.satuan, x.ket]}
      />
      <TtdDua
        kiri={{ atas: ["", "PIHAK PERTAMA", ""], nama: ppk.nama, bawah: bawahPejabat(ppk) }}
        kanan={{ atas: [`Makassar, ${tgl(k.terima?.bastTanggal)}`, "PIHAK KEDUA", "UNIT PENGGUNA"], nama: "", bawah: [] }}
      />
    </section>
  );
}

/* =====================================================================
   Tahap 7 — Dokumen pembayaran
   ===================================================================== */
function PermintaanPembayaran(d: D) {
  const { p, k, peny } = d;
  const b = k.bayar;
  return (
    <section className="dok-hal">
      <KopPenyedia peny={peny} />
      <Kv
        className="kt-kv-surat"
        baris={[
          ["Nomor", b?.mohonNomor],
          ["Lampiran", ""],
        ]}
      />
      <div className="jarak">
        <p>Kepada Yth.:</p>
        <p>Pejabat Pembuat Komitmen pada {PIP}</p>
        <p>di</p>
        <p className="kt-tempat">MAKASSAR</p>
      </div>
      <p className="jarak">Dengan Hormat,</p>
      <p className="rata menjorok jarak">
        Mengacu dari Surat Perintah Kerja nomor : {k.spk?.nomor} tanggal {tgl(k.spk?.tanggal)} dan Berita Acara Serah Terima Pekerjaan (B.A.S.T) nomor : {k.terima?.bastNomor} tanggal :{" "}
        {tgl(k.terima?.bastTanggal)} Pekerjaan {k.nd?.jenis ?? ""} ({p.pekerjaan}) maka dengan ini kami mengajukan permohonan pembayaran sekaligus (100%).
      </p>
      <p className="menjorok jarak">
        Jumlah uang yang dibayarkan sebesar <b className="sela-kiri">Rp {angka(d.nego.total)}</b>
      </p>
      <p className="miring">{terbilangRupiah(d.nego.total)}</p>
      <p className="rata menjorok jarak">
        Agar kiranya tagihan tersebut dapat dibayarkan kepada kami melalui {peny.bank || KOSONG} dengan nomor rekening No. Rek: {peny.rekening || KOSONG}
      </p>
      <p className="menjorok jarak">Demikian surat permohonan ini , Atas perhatiannya kami ucapkan terima kasih.</p>
      <div className="ttd-kanan">
        <Ttd {...ttdPeny(d, [`Makassar, ${tgl(b?.mohonTanggal)}`])} />
      </div>
    </section>
  );
}

function ResumeKontrak(d: D) {
  const { p, k, peny } = d;
  const b = k.bayar;
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="RESUME KONTRAK" />
      <p className="jarak">Untuk Kegiatan yang dananya berasal dari {danaKata(p)}:</p>
      <table className="dok-kv kt-resume">
        <tbody>
          {(
            [
              ["Nomor dan Tanggal DIPA", d.dipa],
              ["Kegiatan/MAK", p.mak],
              ["Nomor dan Tanggal SPK", `${k.spk?.nomor ?? ""} tanggal, ${tgl(k.spk?.tanggal)}`],
              ["Nama Perusahaan", peny.nama],
              ["Alamat Kontraktor", `${peny.alamat || KOSONG}${peny.kota ? `, ${peny.kota}` : ""}`],
              [
                "Nilai SPK",
                <>
                  <Uang n={d.nego.total} />
                  <br />
                  <i>{terbilangRupiah(d.nego.total)}</i>
                </>,
              ],
              ["Uraian dan Volume Pekerjaan", p.pekerjaan],
              [
                "Cara Pembayaran",
                <>
                  Dibayarkan sekaligus setelah Pekerjaan Mencapai 100 % selesai dan disertai dengan Berita Acara, dibayarkan melalui
                  <br />
                  {peny.bank || KOSONG} Nomor rekening No. Rek: {peny.rekening || KOSONG}
                </>,
              ],
              ["Jangka Waktu Pelaksanaan", `Tanggal, ${tgl(k.spk?.spTanggal)} sampai tanggal, ${tgl(k.spk?.selesai)}`],
              ["Tanggal Penyelesaian Pekerjaan", `Tanggal, ${tgl(k.terima?.bastTanggal)}`],
              ["Ketentuan Sanksi", "Dikenakan denda 1/1000 (satu perseribu) dari nilai Kontrak atau bagian Kontrak untuk setiap hari keterlambatan dan disetorkan ke kas negara."],
              ["N P W P", peny.npwp || KOSONG],
              ["Metode Pengadaan", "Pengadaan Langsung"],
            ] as [string, ReactNode][]
          ).map(([a, b2], i) => (
            <tr key={a}>
              <td>{i + 1}.</td>
              <td>{a}</td>
              <td>:</td>
              <td className="rata">{b2}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ttd-kanan">
        <Ttd {...ttdPpk(d, [`Makassar, ${tgl(b?.bapTanggal)}`])} />
      </div>
      <Kaki />
    </section>
  );
}

function BaPembayaran(d: D) {
  const { p, k, peny, ppk } = d;
  const b = k.bayar;
  const ht = hariTanggalKata(b?.bapTanggal);
  const denda = k.terima ? dendaTerlambat(p, k.terima.bastTanggal) : { hari: 0, denda: 0 };
  return (
    <section className="dok-hal ada-kaki kt-padat">
      <Kop />
      <Judul teks="BERITA ACARA PEMBAYARAN" nomor={b?.bapNomor} />
      <p className="rata jarak">
        Pada Hari ini {ht.hari} tanggal {ht.tanggal} yang bertanda tangan di bawah ini :
      </p>
      <ol className="kt-butir jarak-kecil">
        <li>
          <span>1.</span>
          <div>
            <Kv className="kt-kv-pihak" baris={[["Nama", ppk.nama], ["N I P", `NIP. ${nipCetak(ppk.nip)}`], ["Jabatan", "PEJABAT PEMBUAT KOMITMEN"]]} />
            <p className="rata">
              Berdasarkan Surat Direktur Ilmu Pelayaran Makassar Nomor : {ppk.skNomor || KOSONG} {tanggalSk(ppk.skTanggal)} untuk selanjutnya di dalam Berita Acara disebut sebagai
              PIHAK PERTAMA.
            </p>
          </div>
        </li>
        <li>
          <span>2.</span>
          <div>
            <Kv
              className="kt-kv-pihak"
              baris={[
                ["Nama", peny.pimpinan || KOSONG],
                ["Jabatan", `${peny.jabatan || "Direktur"} ${peny.nama}`],
                ["Alamat", `${peny.alamat || KOSONG}${peny.kota ? `, ${peny.kota}` : ""}`],
                ["NPWP", peny.npwp || KOSONG],
              ]}
            />
            <p>
              Untuk selanjutnya di dalam Berita Acara Pembayaran ini disebut sebagai : <b>PIHAK KEDUA</b>
            </p>
          </div>
        </li>
      </ol>
      <p className="jarak-kecil">Kedua belah pihak berdasarkan</p>
      <table className="dok-kv kt-resume">
        <tbody>
          <tr><td>1</td><td>a. Kontrak Pelaksanaan</td><td>:</td><td>{k.spk?.nomor}</td></tr>
          <tr><td /><td>b. Nilai Kontrak</td><td>:</td><td><Uang n={d.nego.total} /></td></tr>
          <tr><td /><td>c. Pekerjaan</td><td>:</td><td className="rata">{p.pekerjaan}</td></tr>
          <tr><td /><td>d. Pengguna Jasa</td><td>:</td><td>{INSTANSI}</td></tr>
          <tr><td>2</td><td>Permohonan Pembayaran Nomor</td><td>:</td><td>{b?.mohonNomor}</td></tr>
          <tr><td>3</td><td>Berita Acara Pemeriksaan Nomor</td><td>:</td><td>{k.terima?.bapNomor}</td></tr>
          <tr><td>4</td><td>Berita Acara Serah Terima Nomor</td><td>:</td><td>{k.terima?.bastNomor}</td></tr>
          <tr>
            <td>5</td>
            <td colSpan={3} className="rata">
              Berdasarkan Surat Perjanjian (Kontrak) tersebut diatas, maka PIHAK KEDUA berhak menerima pembayaran dari PIHAK PERTAMA sebesar = Rp {angka(d.nego.total)}
              <br />
              <i>{terbilangRupiah(d.nego.total)}</i>
            </td>
          </tr>
        </tbody>
      </table>
      <table className="kt-hasil kt-bayar jarak-kecil">
        <tbody>
          <tr><td>Nilai Kontrak sebesar</td><td /><td /></tr>
          <tr><td>- Pembayaran pada BAP ini</td><td>=</td><td><Uang n={d.nego.total} /></td></tr>
          <tr className="kt-garis-bawah"><td>- Sisa Kontrak</td><td>=</td><td><Uang n={d.nego.total} /></td></tr>
          <tr><td /><td>=</td><td><span className="kt-uang"><span>Rp</span><span>NIHIL</span></span></td></tr>
          {denda.hari > 0 && (
            <tr><td>- Denda keterlambatan {denda.hari} hari (disetor ke kas negara)</td><td>=</td><td><Uang n={denda.denda} /></td></tr>
          )}
        </tbody>
      </table>
      <p className="rata jarak-kecil">
        Dan apabila dikemudian hari terjadi kelebihan pembayaran maka pihak kedua berkewajiban mengembalikan kelebihan pembayaran kepada Pejabat Pembuat Komitmen {INSTANSI} untuk disetor
        ke Kas Negara
      </p>
      <p>Demikian Berita Acara ini dibuat untuk dapat dipergunakan seperlunya.</p>
      <TtdDua kiri={ttdPeny(d, ["PIHAK KEDUA"])} kanan={ttdPpk(d, ["PIHAK PERTAMA"])} />
      <Kaki />
    </section>
  );
}

function KwitansiKontrak(d: D, denganKpa: boolean) {
  const { p, k, peny, kpa } = d;
  const b = k.bayar;
  const untuk = `${denganKpa ? "" : "Pekerjaan "}${p.pekerjaan}${denganKpa ? "," : ""} pada ${INSTANSI}, sesuai Surat Perintah Kerja No. ${k.spk?.nomor ?? KOSONG} Tanggal, ${tgl(k.spk?.tanggal)}`;
  return (
    <section className="dok-hal">
      <p className="tengah kt-judul-kw">
        {denganKpa ? "K W I T A N S I" : <u>K W I T A N S I</u>}
      </p>
      {b?.kwNomor && <p className="tengah kt-kecil">Nomor : {b.kwNomor}</p>}
      <Kv
        className="kt-kv-kw jarak"
        baris={[
          ["Sudah terima dari", `Pejabat Pembuat Komitmen ${INSTANSI}`],
          ["Terbilang", <i key="t">{terbilangRupiah(d.nego.total)}</i>],
          ["Untuk Pembayaran", <span key="u" className="rata">{untuk}</span>],
        ]}
      />
      <div className="kt-banyak jarak">
        <span>Banyaknya Uang</span>
        <span>:</span>
        <span className="kt-kotak-uang">
          <i>Rp</i>
          <i>{angka(d.nego.total)}</i>
        </span>
      </div>
      {denganKpa ? (
        <TtdDua
          kiri={{ atas: ["", "Setuju dibayar :", "KUASA PENGGUNA ANGGARAN", ""], nama: kpa.nama, bawah: bawahPejabat(kpa) }}
          kanan={{ atas: [`Makassar, ${tgl(b?.kwTanggal)}`, "Yang Menerima", peny.nama, <small key="m" className="kt-materai">Materai</small>], nama: peny.pimpinan, bawah: bawahPenyedia(peny) }}
        />
      ) : (
        <div className="ttd-kanan">
          <Ttd atas={[`Makassar, ${tgl(b?.kwTanggal)}`, "Yang Menerima", peny.nama]} nama={peny.pimpinan} bawah={bawahPenyedia(peny)} />
        </div>
      )}
    </section>
  );
}

function DaftarKelengkapan(d: D) {
  const daftar = [
    "KWITANSI DIREKTUR",
    "SURAT PERINTAH KERJA",
    "BERITA ACARA PEMERIKSAAN BARANG",
    "LAMPIRAN BERITA ACARA PEMERIKSAAN BARANG",
    "BERITA ACARA SERAH TERIMA BARANG",
    "LAMPIRAN BERITA ACARA SERAH TERIMA BARANG",
    "SURAT PEMBAYARAN KEPADA PIP",
  ];
  return (
    <section className="dok-hal dok-arial">
      <p>DOKUMEN SPK : {d.p.pekerjaan}</p>
      <table className="dok-tabel kt-tabel-cek kt-kelengkapan jarak">
        <colgroup>
          <col style={{ width: "7%" }} />
          <col />
          <col style={{ width: "11%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "11%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>NO</th>
            <th>URAIAN</th>
            <th>ADA</th>
            <th>TIDAK ADA</th>
            <th>KET</th>
          </tr>
        </thead>
        <tbody>
          {daftar.map((x, i) => (
            <tr key={x}>
              <td className="tengah">{i + 1}</td>
              <td>{x}</td>
              <td />
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ttd-kanan">
        <Ttd atas={["PEMBUAT DOKUMEN"]} nama={d.pembuat} bawah={[]} />
      </div>
    </section>
  );
}

export const HALAMAN: Record<KodeKontrak, (d: D) => ReactNode> = {
  nd: (d) => NotaDinas(d),
  hps: (d) => Hps(d),
  jadwal: (d) => Jadwal(d),
  ldp: (d) => LembarData(d),
  spek: (d) => Spesifikasi(d),
  dkh: (d) => DaftarKuantitas(d),
  und: (d) => Undangan(d),
  tterima: (d) => TandaTerimaPenawaran(d),
  sph: (d) => SuratPenawaran(d),
  spekPeny: (d) => SpesifikasiPenyedia(d),
  dkhPeny: (d) => DaftarHargaPenyedia(d),
  bapp: (d) => BaPembukaan(d),
  baep: (d) => BaEvaluasi(d),
  baktn: (d) => BaNegosiasi(d),
  lampBaktn: (d) => LampiranNegosiasi(d),
  bahpl: (d) => Bahpl(d),
  spk: (d) => Spk(d),
  ssuk: (d) => SyaratUmum(d),
  sp: (d) => SuratPesanan(d),
  ttDok: (d) => TandaTerimaDokumen(d),
  bapb: (d) => BaPemeriksaan(d),
  lampBapb: (d) => LampiranPemeriksaan(d),
  bast: (d) => Bast(d),
  lampBast: (d) => LampiranBast(d),
  bsthp: (d) => SerahTerimaKpa(d),
  ttBarang: (d) => TandaTerimaBarang(d),
  mohon: (d) => PermintaanPembayaran(d),
  resume: (d) => ResumeKontrak(d),
  bayar: (d) => BaPembayaran(d),
  kw: (d) => KwitansiKontrak(d, true),
  kwPeny: (d) => KwitansiKontrak(d, false),
  cek: (d) => DaftarKelengkapan(d),
};
