"use client";

/**
 * Kolom dokumen menu Belanja dan tiga tahap simpan SPK (sejak v99):
 *   Persiapan   : Dokumen Pengadaan s.d. BAHPL (bersama Nota Dinas & HPS)
 *   Pelaksanaan : SPK & Surat Pesanan
 *   Pembayaran  : BA Pemeriksaan s.d. Kuitansi
 *
 * Tombol Simpan satu kelompok menyimpan semua yang belum tersimpan sampai kelompok itu, jadi SPK juga bisa disimpan sekaligus.
 *  - KolomDokumen : pasangan kolom Tanggal & No. tiap dokumen, dipakai baris Kwitansi dan SPK.
 *  - KelompokSpk  : ketiga kelompok beserta tombol Simpannya.
 *  - LanjutanSpk  : melanjutkan SPK yang baru tersimpan sebagian; dokumen yang sudah tersimpan tampil tanpa bisa diubah.
 */
import { useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { PesanGanda, Sel, TombolKolom } from "@/components/IsianDokumen";
import { useStore } from "@/components/StoreProvider";
import { rupiah, tanggal as tglIndo } from "@/lib/format";
import { bentukNomor, nilaiPaket, nomorGanda, nomorOtomatis, tanggalSelesai } from "@/lib/pengadaan";
import {
  KELOMPOK_SPK,
  TANPA_NOMOR,
  dokumenBaris,
  isianPaket,
  kelompokSpk,
  ketikanLanjutan,
  nomorBaris,
  nomorTercatat,
  nomorTersimpan,
  periksaDokumen,
  sampaiTahap,
  tahapLanjutan,
  tanggalDokumen,
  type DokumenBaris,
  type IsianBaris,
  type KetikanDokumen,
  type NomorBaris,
} from "@/lib/satuBaris";
import type { Paket } from "@/lib/types";

/** kolom nomor yang terakhir ditulis manual, supaya tidak dipilih ulang di tiap baris */
const KUNCI_NOMOR: Record<Paket["alur"], string> = { Kwitansi: "belanjaku:kolom-manual-kw", Kontrak: "belanjaku:kolom-manual-spk" };
export const manualTerakhir = (alur: Paket["alur"]): string[] => {
  try {
    const xs = (window.localStorage.getItem(KUNCI_NOMOR[alur]) ?? "").split(",");
    return dokumenBaris(alur).filter((d) => typeof d.pola === "function" && xs.includes(d.kunci)).map((d) => d.kunci);
  } catch {
    return [];
  }
};
export const ingatManual = (alur: Paket["alur"], xs: string[]) => {
  try {
    window.localStorage.setItem(KUNCI_NOMOR[alur], xs.join(","));
  } catch {
    /* penyimpanan peramban dimatikan: pilihannya hanya berlaku di halaman ini */
  }
};

/** Tombol Otomatis / Tulis manual satu kolom nomor; begitu manual, kursornya langsung di kolom itu */
export function CaraNomor({ manual, nama, onCara }: { manual: boolean; nama: string; onCara: (ketik: boolean) => void }) {
  return manual ? (
    <TombolKolom teks="Otomatis" ket={`nomor ${nama} disusun aplikasi dari bulan, tanggal, dan nomor urut`} onClick={() => onCara(false)} />
  ) : (
    <TombolKolom
      teks="Tulis manual"
      ket={`ketik nomor ${nama} sendiri`}
      onClick={(e) => {
        onCara(true);
        e.currentTarget.closest("label")?.querySelector("input")?.focus();
      }}
    />
  );
}

export interface IsianKolom {
  x: IsianBaris;
  nomor: Record<string, NomorBaris>;
  /** kunci kolom nomor yang sedang bisa diketik */
  manual: string[];
  merah: (nama: string) => boolean;
  /** kunci dokumen → keterangan singkat nomornya yang ganda */
  ganda?: Record<string, string>;
  onTanggal: (kunci: string, iso: string) => void;
  onNomor: (kunci: string, isi: string) => void;
  onCara: (kunci: string, ketik: boolean) => void;
  /** jam pemasukan penawaran, di bawah tanggal batasnya */
  onJam?: (jam: string) => void;
  /** tahap terakhir yang sudah tersimpan: dokumennya hanya ditampilkan */
  tersimpan?: number;
}

/** Pasangan kolom Tanggal (atas) & No. (bawah) untuk beberapa dokumen */
export function KolomDokumen({ dokumen, isian: { x, nomor, manual, merah, ganda, onTanggal, onNomor, onCara, onJam, tersimpan = 0 } }: { dokumen: DokumenBaris[]; isian: IsianKolom }) {
  return dokumen.map((d) => {
    const n = nomor[d.kunci];
    const disusun = typeof d.pola === "function";
    const tetap = d.tahap <= tersimpan;
    const nama = d.kolom ?? d.nama;
    return (
      <div key={d.kunci} className={`bi-pasang${tetap ? " bi-tetap" : ""}`}>
        <Sel nama="tgl" label={`Tgl ${nama}`} salah={merah(`tgl-${d.kunci}`)}>
          <input
            type="date"
            value={tanggalDokumen(x, d.kunci)}
            min={(d.min && tanggalDokumen(x, d.min)) || undefined}
            max={(d.maks && tanggalDokumen(x, d.maks)) || undefined}
            title={d.nama}
            readOnly={tetap}
            onChange={(e) => onTanggal(d.kunci, e.target.value)}
          />
        </Sel>
        {n ? (
          <Sel nama="no" label={`No. ${nama}`} salah={merah(`no-${d.kunci}`)} pesan={ganda?.[d.kunci]} aksi={disusun && !tetap && <CaraNomor manual={manual.includes(d.kunci)} nama={d.nama} onCara={(ketik) => onCara(d.kunci, ketik)} />}>
            <input
              className="mono"
              value={n.ketik}
              readOnly={tetap || (disusun && !manual.includes(d.kunci))}
              onChange={(e) => onNomor(d.kunci, e.target.value)}
              placeholder={disusun ? "ketik" : d.opsional ? "boleh kosong" : TANPA_NOMOR}
              title={n.lengkap || (d.opsional ? `Nomor surat ${d.nama} dari penyedia` : undefined)}
              aria-invalid={merah(`no-${d.kunci}`) || !!ganda?.[d.kunci] || undefined}
              spellCheck={false}
              autoComplete="off"
            />
          </Sel>
        ) : (
          <Sel nama="no" label="Jam pemasukan" salah={merah("jam")}>
            <input value={x.masukJam} readOnly={tetap || !onJam} onChange={(e) => onJam?.(e.target.value)} />
          </Sel>
        )}
      </div>
    );
  });
}

/** Kolom dokumen SPK dalam tiga kelompok; tiap kelompok punya tombol Simpan */
export function KelompokSpk({
  isian,
  sampai,
  proses,
  onSimpan,
  diPersiapan,
}: {
  isian: IsianKolom;
  /** tahap terakhir yang bisa disimpan (6 bila data KPA & DIPA belum diisi) */
  sampai: number;
  proses: boolean;
  /** simpan semua yang belum tersimpan sampai tahap ini */
  onSimpan: (sampai: number) => void;
  /** isian di kepala kelompok Persiapan */
  diPersiapan?: ReactNode;
}) {
  const tersimpan = isian.tersimpan ?? 0;
  return (
    <div className="bi-tahapan">
      {KELOMPOK_SPK.map((g, i) => {
        const akhir = Math.min(g.sampai, sampai);
        const dokumen = dokumenBaris("Kontrak", akhir).filter((d) => d.kunci !== "nd" && d.tahap >= g.dari);
        const selesai = tersimpan >= akhir;
        return (
          <section key={g.kunci} className={`bi-tahap bi-tahap-${g.kunci}${selesai ? " selesai" : ""}`} aria-label={`Tahap ${g.nama}`}>
            <header>
              <h4>
                <i>{selesai ? <Icon name="check" /> : i + 1}</i>
                {g.nama}
              </h4>
              <small>{g.ket}</small>
              {i === 0 && diPersiapan}
              {selesai ? (
                <span className="bi-tersimpan">Tersimpan</span>
              ) : (
                <button type="button" className="btn acc sm" disabled={proses} onClick={() => onSimpan(akhir)}>
                  Simpan {g.nama}
                </button>
              )}
            </header>
            <div className={`bi-baris bi-dok bi-dok-spk bi-kolom-${dokumen.length}`} role="group" aria-label={`Tanggal & nomor dokumen ${g.nama}`}>
              <KolomDokumen dokumen={dokumen} isian={isian} />
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Baris isian untuk SPK yang sudah tersimpan sampai Persiapan atau Pelaksanaan */
export function LanjutanSpk({
  p,
  bawaan,
  onSelesai,
  onTutup,
  onRincian,
  onCetak,
}: {
  p: Paket;
  /** yang sudah diketik di baris isian untuk tahap berikutnya */
  bawaan?: KetikanDokumen;
  /** tidak ada lagi yang bisa disimpan di sini */
  onSelesai: (p: Paket) => void;
  onTutup: () => void;
  onRincian: () => void;
  onCetak: () => void;
}) {
  const { nomorDipakai, pengaturanDokumen, referensi, lanjutkanBelanja, toast } = useStore();
  const otomatis = (t: string) => nomorOtomatis(nomorDipakai, p.dana, t, p.id, "Kontrak");
  const [k, setK] = useState<KetikanDokumen>(() => {
    const awal = ketikanLanjutan(p, otomatis, bawaan);
    return { ...awal, manual: [...new Set([...awal.manual, ...manualTerakhir("Kontrak")])] };
  });
  /** tahap terakhir yang pernah dicoba simpan: isiannya yang belum benar ditandai merah */
  const [ditandai, setDitandai] = useState(0);
  const [proses, setProses] = useState(false);

  const sampai = sampaiTahap("Kontrak", p.tahun, pengaturanDokumen);
  const x = isianPaket(p, k);
  const nomor = { ...nomorBaris(x, otomatis), ...nomorTersimpan(p) };
  const belum = dokumenBaris("Kontrak", sampai).filter((d) => d.tahap > p.tahap);
  const manual = k.manual.filter((kunci) => k.nomorLain[kunci] !== undefined && belum.some((d) => d.kunci === kunci));
  const ganda = nomorGanda(nomorTercatat("Kontrak", nomor, sampai, p.tahap), nomorDipakai, p.tahun, p, "Kontrak");
  const salah = ditandai > p.tahap ? periksaDokumen(x, p.tahap, ditandai, otomatis, nomorDipakai, p) : null;
  const merah = (nama: string) => !!salah?.di.includes(nama);
  const selesai = p.kontrak?.spk && p.tahap >= 5 ? p.kontrak.spk.selesai : tanggalSelesai(tanggalDokumen(x, "sp"), Number(x.jangka));
  const bast = tanggalDokumen(x, "bast");
  const janggal = belum.map((d) => manual.includes(d.kunci) && typeof d.pola === "function" && bentukNomor(nomor[d.kunci].ketik, tanggalDokumen(x, d.kunci))).find(Boolean);
  const penyedia = referensi.penyedia.find((y) => y.id === p.penyediaId)?.nama;

  const simpan = async (target: number) => {
    if (proses) return;
    const s = periksaDokumen(x, p.tahap, target, otomatis, nomorDipakai, p);
    if (s) {
      setDitandai(target);
      return toast(s.pesan);
    }
    setProses(true);
    try {
      const r = await lanjutkanBelanja(p.id, p.tahap + 1, tahapLanjutan(x, p.tahap, target, otomatis));
      if (!r) return;
      setDitandai(0);
      toast(pesanTersimpan(r.paket));
      if (r.paket.tahap >= sampai) onSelesai(r.paket);
    } finally {
      setProses(false);
    }
  };
  const ganti = (kunci: string, ketik: boolean) => {
    const lain = manualTerakhir("Kontrak").filter((d) => d !== kunci);
    ingatManual("Kontrak", ketik ? [...lain, kunci] : lain);
    setK((v) => {
      const { [kunci]: lama, ...sisa } = v.nomorLain;
      const xs = v.manual.filter((d) => d !== kunci);
      return ketik ? { ...v, manual: [...xs, kunci], nomorLain: lama ? v.nomorLain : sisa } : { ...v, manual: xs };
    });
  };

  return (
    <section className="panel baris-isian" aria-label={`Lanjutkan SPK ${p.id}`} aria-busy={proses}>
      <div className="ph">
        <div>
          <h3>
            SPK {p.id} · tahap {kelompokSpk(p.tahap + 1).nama}
          </h3>
          <p className="sub">
            {p.pekerjaan} · {penyedia ?? "—"} · {rupiah(nilaiPaket(p))}
          </p>
        </div>
        <div className="aksi-lanjutan">
          <button type="button" className="btn soft sm" onClick={onRincian}>
            Lihat rincian
          </button>
          <button type="button" className="btn soft sm" onClick={onCetak}>
            <Icon name="print" />
            Cetak dokumen
          </button>
          <button type="button" className="btn soft sm" onClick={onTutup} disabled={proses}>
            <Icon name="plus" />
            Baris baru
          </button>
        </div>
      </div>
      <KelompokSpk
        isian={{
          x,
          nomor,
          manual: k.manual,
          merah,
          ganda: Object.fromEntries(ganda.map((g) => [g.jenis, g.singkat])),
          onTanggal: (kunci, v) => setK((y) => ({ ...y, tanggalLain: { ...y.tanggalLain, [kunci]: v } })),
          onNomor: (kunci, v) => setK((y) => ({ ...y, nomorLain: { ...y.nomorLain, [kunci]: v } })),
          onCara: ganti,
          tersimpan: p.tahap,
        }}
        sampai={sampai}
        proses={proses}
        onSimpan={(t) => void simpan(t)}
      />
      <div className="bi-ket">
        <p>Dokumen yang sudah tersimpan diperbaiki lewat Lihat rincian. Tahap berikutnya bisa disimpan sekarang atau dilanjutkan nanti dari tabel di bawah.</p>
        <p>
          {selesai && (
            <>
              Pekerjaan selesai paling lambat <b>{tglIndo(selesai)}</b> ({x.jangka} hari sejak Surat Pesanan).
            </>
          )}
        </p>
        {selesai && bast > selesai && <p className="teks-peringatan">BAST melewati batas penyelesaian: denda keterlambatannya dicetak di BA Pembayaran.</p>}
        {sampai < 7 && <p className="teks-peringatan">Data KPA & DIPA TA {p.tahun} belum diisi, jadi BA Pembayaran dan Kuitansi belum bisa disimpan. Administrator mengisinya di Referensi.</p>}
        <PesanGanda pesan={ganda.map((g) => g.pesan)} />
        {janggal && <p className="teks-peringatan">{janggal}</p>}
      </div>
    </section>
  );
}

/** Pemberitahuan setelah satu SPK tersimpan */
export function pesanTersimpan(p: Paket): string {
  if (p.tahap >= 7) return `SPK ${p.id} lengkap · menunggu validasi Pejabat Pengadaan & PPK`;
  if (p.tahap === 6) return `SPK ${p.id} tersimpan · dokumen pembayaran menunggu data KPA & DIPA`;
  return `SPK ${p.id}: ${kelompokSpk(p.tahap).nama} tersimpan · berikutnya ${kelompokSpk(p.tahap + 1).nama}`;
}
