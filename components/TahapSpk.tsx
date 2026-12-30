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
 *  - LanjutanSpk  : melanjutkan atau mengubah SPK yang sudah tersimpan. Kelompok yang tersimpan terkunci sampai tombol Ubah-nya
 *                   ditekan (sejak v103); perubahannya disimpan bersama kelompok berikutnya, atau sendiri lewat Simpan Perubahan.
 */
import { useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { PesanGanda, Sel, TombolKolom } from "@/components/IsianDokumen";
import { useStore } from "@/components/StoreProvider";
import { InputTanggal, useEsc } from "@/components/ui";
import { CatatanKembali, labelUbah, pesanDiubah } from "@/components/ValidasiPaket";
import { rupiah, tanggal as tglIndo } from "@/lib/format";
import { bentukNomor, dendaHari, nilaiPaket, nomorGanda, nomorOtomatis, totalNego } from "@/lib/pengadaan";
import {
  KELOMPOK_SPK,
  TANPA_NOMOR,
  akhirKontrak,
  dokumenBaris,
  gabungKetikan,
  hariTerlambat,
  isianPaket,
  kelompokSpk,
  ketikTanggal,
  ketikanDari,
  ketikanLanjutan,
  nomorBaris,
  nomorTercatat,
  nomorTersimpan,
  periksaDokumen,
  rencanaSpk,
  sampaiTahap,
  tahapDiubah,
  tahapLanjutan,
  tanggalBawaan,
  tanggalDokumen,
  tanggalManual,
  tanggalSemua,
  tanpaKetikan,
  tanpaTerlambat,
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
  /** dokumen yang sudah tersimpan dan tidak sedang diubah: hanya ditampilkan */
  terkunci?: (d: DokumenBaris) => boolean;
}

/** Pasangan kolom Tanggal (atas) & No. (bawah) untuk beberapa dokumen */
export function KolomDokumen({ dokumen, isian: { x, nomor, manual, merah, ganda, onTanggal, onNomor, onCara, onJam, terkunci } }: { dokumen: DokumenBaris[]; isian: IsianKolom }) {
  const tgl = tanggalSemua(x);
  const selesai = akhirKontrak(x);
  return dokumen.map((d) => {
    const n = nomor[d.kunci];
    const disusun = typeof d.pola === "function";
    const tetap = !!terkunci?.(d);
    const nama = d.kolom ?? d.nama;
    /** tanggalnya diisi sendiri; bisa dikembalikan ke tanggal otomatis */
    const sendiri = !tetap && tanggalManual(x, d.kunci);
    return (
      <div key={d.kunci} className={`bi-pasang${tetap ? " bi-tetap" : ""}${sendiri ? " bi-sendiri" : ""}`}>
        <Sel nama="tgl" label={`Tgl ${nama}`} salah={merah(`tgl-${d.kunci}`)}>
          <InputTanggal
            value={tgl[d.kunci] ?? ""}
            min={(d.min && tgl[d.min]) || undefined}
            // batas yang masih otomatis ikut bergeser, jadi tidak membatasi pilihan
            max={(d.maks && x.tanggalLain[d.maks]) || (d.dalamKontrak && !x.terlambat && selesai) || undefined}
            title={d.nama}
            readOnly={tetap}
            onChange={(iso) => onTanggal(d.kunci, iso)}
          />
          {sendiri && (
            <button type="button" className="bi-ulang" title={`Kembali ke tanggal otomatis: ${tglIndo(tanggalBawaan(x, d.kunci))}`} aria-label={`Kembalikan tanggal ${d.nama} ke otomatis`} onClick={() => onTanggal(d.kunci, tanggalBawaan(x, d.kunci))}>
              <Icon name="undo" />
            </button>
          )}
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

type KunciKelompok = (typeof KELOMPOK_SPK)[number]["kunci"];
const kelompokDokumen = (kunci: string): KunciKelompok => kelompokSpk(dokumenBaris("Kontrak").find((d) => d.kunci === kunci)?.tahap ?? 1).kunci;
const akhirKelompok = (g: KunciKelompok) => KELOMPOK_SPK.find((x) => x.kunci === g)?.sampai ?? 7;

/** Tanggal rencana SPK di Undangan, di kepala kelompok Persiapan */
export function RencanaSpk({ x, salah, onUbah }: { x: IsianBaris; salah: boolean; onUbah: (iso: string) => void }) {
  return (
    <label className={`bi-rencana${salah ? " salah" : ""}`} title="Tanggal SPK yang tercetak di jadwal Undangan. Bawaannya sama dengan Tgl SPK.">
      Rencana SPK di Undangan
      <InputTanggal value={rencanaSpk(x)} min={tanggalDokumen(x, "bahpl") || undefined} onChange={onUbah} />
    </label>
  );
}

/** Pilihan di kepala kelompok Pembayaran: serah terimanya memang melewati kontrak */
export function PilihTerlambat({ nyala, tetap, onUbah }: { nyala: boolean; tetap?: boolean; onUbah: (nyala: boolean) => void }) {
  return (
    <label className={`bi-rencana bi-telat${nyala ? " nyala" : ""}`} title="Nyalakan bila barang/pekerjaan diserahkan setelah hari terakhir kontrak. Tanggalnya diisi yang sebenarnya, dan dendanya dihitung.">
      <input type="checkbox" checked={nyala} disabled={tetap} onChange={(e) => onUbah(e.target.checked)} />
      Terlambat
    </label>
  );
}

/** Keterangan di bawah kolom SPK: pola tanggal, hari terakhir kontrak, keterlambatan, dan batas akhir tahun. `nilai` = nilai SPK tanpa PPN */
export function KetTanggalSpk({ x, nilai }: { x: IsianBaris; nilai?: number }) {
  const selesai = akhirKontrak(x);
  const telat = hariTerlambat(x);
  const tahun = x.tanggal.slice(0, 4);
  const batas = `${tahun}-12-31`;
  if (!x.tanggal) return null;
  return (
    <>
      <p>
        Tanggal terisi otomatis mengikuti Tgl ND dan bisa diubah langsung di kolomnya; tanda <Icon name="undo" /> mengembalikannya ke tanggal otomatis.
      </p>
      {selesai && (
        <p>
          Hari terakhir kontrak <b>{tglIndo(selesai)}</b> ({x.jangka} hari sejak Surat Pesanan).{" "}
          {x.terlambat ? "Isi Tgl BA Pemeriksaan dan BAST yang sebenarnya; tanggal pembayaran lainnya mengikuti." : "Tanggal dokumen pembayaran boleh lebih awal, tetapi tidak boleh melewatinya."}
        </p>
      )}
      {telat > 0 && (
        <p className="teks-peringatan">
          BAST terlambat {telat} hari.{" "}
          {nilai ? `Denda ${rupiah(dendaHari(nilai, telat))} (1‰ per hari dari nilai SPK tanpa PPN) dicetak di BA Pembayaran dan disetor ke kas negara.` : "Dendanya 1‰ per hari dari nilai SPK tanpa PPN, dihitung setelah HPS-nya ada."}
        </p>
      )}
      {(selesai > batas || tanggalDokumen(x, "sp") === batas) && <p className="teks-peringatan">Tanggal otomatis berhenti di {tglIndo(batas)}, karena semua dokumen harus bertanggal di tahun anggaran {tahun}.</p>}
    </>
  );
}

/** Kolom dokumen SPK dalam tiga kelompok; tiap kelompok punya tombol Simpan, dan Ubah setelah tersimpan */
export function KelompokSpk({
  isian,
  sampai,
  proses,
  onSimpan,
  diPersiapan,
  diPembayaran,
  tersimpan = 0,
  ubahan,
}: {
  isian: IsianKolom;
  /** tahap terakhir yang bisa disimpan (6 bila data KPA & DIPA belum diisi) */
  sampai: number;
  proses: boolean;
  /** simpan semua yang belum tersimpan sampai tahap ini */
  onSimpan: (sampai: number) => void;
  /** isian di kepala kelompok Persiapan */
  diPersiapan?: ReactNode;
  /** isian di kepala kelompok Pembayaran */
  diPembayaran?: ReactNode;
  /** tahap terakhir yang sudah tersimpan */
  tersimpan?: number;
  /** mengubah kelompok yang sudah tersimpan */
  ubahan?: { sedang: KunciKelompok[]; onUbah: (k: KunciKelompok) => void; onBatal: (k: KunciKelompok) => void; onSimpan: () => void; label: string };
}) {
  return (
    <div className="bi-tahapan">
      {KELOMPOK_SPK.map((g, i) => {
        const akhir = Math.min(g.sampai, sampai);
        const dokumen = dokumenBaris("Kontrak", akhir).filter((d) => d.kunci !== "nd" && d.tahap >= g.dari);
        const selesai = tersimpan >= akhir;
        /** sebagian atau seluruh dokumennya sudah tersimpan (Pembayaran bisa berhenti di BAPHP selama DIPA belum diisi) */
        const adaTersimpan = tersimpan >= g.dari;
        const sedang = !!ubahan?.sedang.includes(g.kunci);
        return (
          <section key={g.kunci} className={`bi-tahap bi-tahap-${g.kunci}${selesai && !sedang ? " selesai" : ""}${sedang ? " diubah" : ""}`} aria-label={`Tahap ${g.nama}`}>
            <header>
              <h4>
                <i>{selesai && !sedang ? <Icon name="check" /> : i + 1}</i>
                {g.nama}
              </h4>
              <small>{g.ket}</small>
              {g.kunci === "persiapan" && diPersiapan}
              {g.kunci === "pembayaran" && diPembayaran}
              <div className="bi-tombol">
                {selesai && !sedang && <span className="bi-tersimpan">Tersimpan</span>}
                {ubahan && adaTersimpan && !sedang && (
                  <button type="button" className="btn soft sm" disabled={proses} onClick={() => ubahan.onUbah(g.kunci)} aria-label={`Ubah ${g.nama}`}>
                    <Icon name="edit" />
                    Ubah
                  </button>
                )}
                {ubahan && sedang && (
                  <>
                    <button type="button" className="btn soft sm" disabled={proses} onClick={() => ubahan.onBatal(g.kunci)} aria-label={`Batal mengubah ${g.nama}`}>
                      Batal
                    </button>
                    <button type="button" className={`btn ${selesai ? "acc" : "soft"} sm`} disabled={proses} onClick={ubahan.onSimpan}>
                      {ubahan.label}
                    </button>
                  </>
                )}
                {!selesai && (
                  <button type="button" className="btn acc sm" disabled={proses} onClick={() => onSimpan(akhir)}>
                    Simpan {g.nama}
                  </button>
                )}
              </div>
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

/** Baris isian untuk SPK yang sudah tersimpan (minimal Persiapan) dan belum selesai divalidasi: melanjutkan tahapnya atau mengubahnya */
export function LanjutanSpk({
  p,
  bawaan,
  onSelesai,
  onTutup,
  onBarisBaru,
  onUbahNd,
  onRincian,
  onCetak,
}: {
  p: Paket;
  /** yang sudah diketik di baris isian untuk tahap berikutnya */
  bawaan?: KetikanDokumen;
  /** tahap terakhirnya baru saja tersimpan */
  onSelesai: (p: Paket) => void;
  /** Batal / Tutup / Esc: kembali ke tabel */
  onTutup: () => void;
  onBarisBaru: () => void;
  onUbahNd: () => void;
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
  /** kelompok tersimpan yang sedang diubah, dan isiannya selain tanggal & nomor */
  const [sedang, setSedang] = useState<KunciKelompok[]>([]);
  const [lain, setLain] = useState<Partial<Pick<IsianBaris, "masukJam" | "rencanaSpk">>>({});
  /** kelompok yang isiannya diketik dan belum disimpan */
  const [diketik, setDiketik] = useState<KunciKelompok[]>(() => (bawaan ? Object.keys({ ...bawaan.nomorLain, ...bawaan.tanggalLain }).map(kelompokDokumen) : []));
  const tandaiKetik = (g: KunciKelompok) => setDiketik((xs) => (xs.includes(g) ? xs : [...xs, g]));
  /** sudah ada yang tersimpan sejak baris ini dibuka: tidak ada lagi yang dibatalkan, tinggal ditutup */
  const [pernahSimpan, setPernahSimpan] = useState(!!bawaan);

  const sampai = Math.max(p.tahap, sampaiTahap("Kontrak", p.tahun, pengaturanDokumen));
  const lengkap = p.tahap >= sampai;
  const diubah = (d: DokumenBaris) => d.kunci !== "nd" && d.tahap <= p.tahap && sedang.includes(kelompokSpk(d.tahap).kunci);
  /** dokumen satu kelompok yang sudah tersimpan */
  const tersimpanDi = (g: KunciKelompok) => dokumenBaris("Kontrak", p.tahap).filter((d) => d.kunci !== "nd" && kelompokSpk(d.tahap).kunci === g);
  const x: IsianBaris = { ...isianPaket(p, k, diubah), ...(sedang.includes("persiapan") ? lain : {}) };
  const nomor = { ...nomorBaris(x, otomatis), ...nomorTersimpan(p, diubah) };
  const terbuka = dokumenBaris("Kontrak", sampai).filter((d) => d.tahap > p.tahap || diubah(d));
  const bastTerbuka = terbuka.some((d) => d.kunci === "bast");
  const manual = k.manual.filter((kunci) => k.nomorLain[kunci] !== undefined && terbuka.some((d) => d.kunci === kunci));
  const ganda = nomorGanda(nomorTercatat("Kontrak", nomor, terbuka), nomorDipakai, p.tahun, p, "Kontrak");
  const periksa = (target: number) => {
    const s = periksaDokumen(x, p.tahap, target, otomatis, nomorDipakai, p, diubah);
    if (s || !sedang.includes("persiapan")) return s;
    if (x.masukJam.trim().length < 3) return { pesan: "Isi jam pemasukan penawaran", di: ["jam"] };
    const r = rencanaSpk(x);
    return r < tanggalDokumen(x, "bahpl") ? { pesan: `Rencana SPK (${tglIndo(r)}) tidak boleh sebelum BAHPL (${tglIndo(tanggalDokumen(x, "bahpl"))})`, di: ["rencana"] } : null;
  };
  const salah = ditandai ? periksa(ditandai) : null;
  const merah = (nama: string) => !!salah?.di.includes(nama);
  const janggal = terbuka.map((d) => manual.includes(d.kunci) && typeof d.pola === "function" && bentukNomor(nomor[d.kunci].ketik, tanggalDokumen(x, d.kunci))).find(Boolean);
  const penyedia = referensi.penyedia.find((y) => y.id === p.penyediaId)?.nama;

  const ubahKelompok = (g: KunciKelompok) => {
    setDitandai(0);
    if (g === "persiapan") setLain({});
    setK((v) => gabungKetikan(tanpaKetikan(v, tersimpanDi(g)), ketikanDari(p, otomatis, tersimpanDi(g))));
    setSedang((xs) => [...xs, g]);
  };
  const batalUbah = (g: KunciKelompok) => {
    setDitandai(0);
    setK((v) => tanpaKetikan(v, tersimpanDi(g)));
    setSedang((xs) => xs.filter((y) => y !== g));
    setDiketik((xs) => xs.filter((y) => y !== g));
  };
  // Esc: menutup tahap yang sedang diubah, lalu barisnya. Yang sudah diketik tidak dibuang diam-diam (sama dengan jendela form).
  useEsc(() => {
    if (proses) return;
    if (diketik.length) toast("Ada isian yang belum disimpan. Klik Batal untuk membuangnya.");
    else if (sedang.length) sedang.forEach(batalUbah);
    else onTutup();
  });
  /** simpan yang sedang diubah, beserta tahap berikutnya sampai `target` bila ada */
  const simpan = async (target: number = p.tahap) => {
    if (proses) return;
    const s = periksa(target);
    if (s) {
      setDitandai(target);
      return toast(s.pesan);
    }
    const tahapUbah = [...new Set(terbuka.filter(diubah).map((d) => d.tahap))];
    const lanjut = target > p.tahap ? tahapLanjutan(x, p.tahap, target, otomatis) : [];
    setProses(true);
    try {
      const r = await lanjutkanBelanja(p.id, p.tahap + 1, lanjut, tahapDiubah(p, x, tahapUbah, otomatis));
      if (!r) return;
      setDitandai(0);
      const tersimpan = terbuka.filter(diubah);
      setK((v) => tanpaKetikan(v, tersimpan));
      setSedang([]);
      setDiketik((xs) => xs.filter((g) => !sedang.includes(g) && r.paket.tahap < akhirKelompok(g)));
      setPernahSimpan(true);
      if (!lanjut.length) return toast(p.validasi?.kembali && r.berubah ? pesanDiubah(p, r, "dokumen SPK") : r.berubah ? `SPK ${p.id}: perubahan tersimpan${r.ikut}` : "Belum ada perubahan untuk disimpan");
      toast(pesanTersimpan(r.paket));
      if (r.paket.tahap >= sampai) onSelesai(r.paket);
    } finally {
      setProses(false);
    }
  };
  const ganti = (kunci: string, ketik: boolean) => {
    tandaiKetik(kelompokDokumen(kunci));
    const lain = manualTerakhir("Kontrak").filter((d) => d !== kunci);
    ingatManual("Kontrak", ketik ? [...lain, kunci] : lain);
    setK((v) => {
      const { [kunci]: lama, ...sisa } = v.nomorLain;
      const xs = v.manual.filter((d) => d !== kunci);
      return ketik ? { ...v, manual: [...xs, kunci], nomorLain: lama ? v.nomorLain : sisa } : { ...v, manual: xs };
    });
  };

  return (
    <section className="panel baris-isian" aria-label={`${lengkap ? "Ubah" : "Lanjutkan"} SPK ${p.id}`} aria-busy={proses}>
      <div className="ph">
        <div>
          <h3>
            SPK {p.id} · {lengkap ? "sudah tersimpan" : `tahap ${kelompokSpk(p.tahap + 1).nama}`}
          </h3>
          <p className="sub">
            {p.pekerjaan} · {penyedia ?? "—"} · {rupiah(nilaiPaket(p))}
          </p>
        </div>
        <div className="aksi-lanjutan">
          <button type="button" className="btn soft sm" onClick={onUbahNd} disabled={proses}>
            <Icon name="edit" />
            Ubah Nota Dinas & HPS
          </button>
          <button type="button" className="btn soft sm" onClick={onRincian}>
            Lihat rincian
          </button>
          <button type="button" className="btn soft sm" onClick={onCetak}>
            <Icon name="print" />
            Cetak dokumen
          </button>
          <button type="button" className="btn soft sm" onClick={onBarisBaru} disabled={proses}>
            <Icon name="plus" />
            Baris baru
          </button>
          <button type="button" className="btn soft sm" onClick={onTutup} disabled={proses} title={`${pernahSimpan ? "Tutup" : "Batal, tidak ada yang berubah"} dan kembali ke tabel (Esc)`}>
            <Icon name="close" />
            {pernahSimpan ? "Tutup" : "Batal"}
          </button>
        </div>
      </div>
      <CatatanKembali p={p} />
      <KelompokSpk
        isian={{
          x,
          nomor,
          manual: k.manual,
          merah,
          ganda: Object.fromEntries(ganda.map((g) => [g.jenis, g.singkat])),
          onTanggal: (kunci, v) => {
            tandaiKetik(kelompokDokumen(kunci));
            setK((y) => ({ ...y, tanggalLain: ketikTanggal(x, y.tanggalLain, kunci, v) }));
          },
          onNomor: (kunci, v) => {
            tandaiKetik(kelompokDokumen(kunci));
            setK((y) => ({ ...y, nomorLain: { ...y.nomorLain, [kunci]: v } }));
          },
          onCara: ganti,
          onJam: (masukJam) => {
            tandaiKetik("persiapan");
            setLain((v) => ({ ...v, masukJam }));
          },
          terkunci: (d) => d.tahap <= p.tahap && !diubah(d),
        }}
        sampai={sampai}
        proses={proses}
        onSimpan={(t) => void simpan(t)}
        tersimpan={p.tahap}
        ubahan={{ sedang, onUbah: ubahKelompok, onBatal: batalUbah, onSimpan: () => void simpan(), label: labelUbah(p) }}
        diPersiapan={sedang.includes("persiapan") && (
          <RencanaSpk
            x={x}
            salah={merah("rencana")}
            onUbah={(rencana) => {
              tandaiKetik("persiapan");
              setLain((v) => ({ ...v, rencanaSpk: rencana }));
            }}
          />
        )}
        diPembayaran={
          (bastTerbuka || x.terlambat) && (
            <PilihTerlambat
              nyala={!!x.terlambat}
              tetap={!bastTerbuka}
              onUbah={(nyala) => {
                tandaiKetik("pembayaran");
                setK((v) => ({ ...v, terlambat: nyala, tanggalLain: nyala ? v.tanggalLain : tanpaTerlambat(x, v.tanggalLain) }));
              }}
            />
          )
        }
      />
      <div className="bi-ket">
        <p>
          Klik Ubah di tahap yang sudah tersimpan untuk memperbaiki tanggal dan nomornya; beberapa tahap boleh diubah sekaligus. Penyedia dan harga diubah lewat Lihat rincian.
          {lengkap ? " Setelah diubah, paket ini divalidasi ulang." : " Tahap berikutnya bisa disimpan sekarang atau dilanjutkan nanti dari tabel di bawah."}
        </p>
        <KetTanggalSpk x={x} nilai={totalNego(p).jumlah} />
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
