"use client";

/**
 * Baris isian menu Belanja: satu baris untuk satu kegiatan (Kwitansi atau SPK).
 *  - Kolom Tanggal & No. tiap dokumen langsung terlihat. Tanggal Kwitansi mengikuti baris ini sampai diubah; tanggal SPK
 *    diisi masing-masing.
 *  - Nomor dokumen : langsung terisi (bulan, tanggal, urut). Tulis manual membuka kolomnya untuk diketik; selama belum
 *    diketik, isinya tetap nomor otomatis. Pilihannya per kolom dan diingat di perangkat ini.
 *  - Tombol cara lain (Tulis manual, Rincian lain, Ketik manual) ada di atas kolomnya; untuk nomor dokumen lain di dalam selnya.
 *  - Dengan HPS    : semua tahap terbit sekaligus, lalu menunggu validasi Pejabat Pengadaan & PPK.
 *  - Tanpa HPS     : baris disimpan dulu; HPS diunggah kemudian dari daftar Menunggu HPS di menu Belanja, Kwitansi, atau Kontrak.
 *  - HPS > Rp50 juta: barisnya pindah ke SPK.
 * Susunan isian tiap tahap ada di lib/satuBaris.ts. Hanya untuk Operator Pengadaan & Administrator (bagian PPK dan Pejabat
 * Pengadaan terisi sekaligus).
 */
import { useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import Icon from "@/components/Icon";
import { Sel, TombolKolom } from "@/components/IsianDokumen";
import IsianPenyedia, { useIsianPenyedia } from "@/components/IsianPenyedia";
import { useIsianMak } from "@/components/IsianMak";
import JendelaHps, { TombolHps, banyakHps, hargaDariHps, type IsiHps } from "@/components/JendelaHps";
import { useStore } from "@/components/StoreProvider";
import { Field, InputRupiah } from "@/components/ui";
import { CatatanMakTahun, useMakTahun } from "@/components/usePokTahun";
import { PERAN_PPK, akunSesuaiDana, peranPp, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat, tanggal as tglIndo, tanggalBaru } from "@/lib/format";
import { akunDariMak } from "@/lib/mak";
import { BATAS_KWITANSI, BATAS_SPK, bentukNomor, dataPenyedia, kurangPenyedia, nomorGanda, nomorKembar, nomorOtomatis, tambahHari, tanggalSelesai } from "@/lib/pengadaan";
import {
  TANPA_NOMOR,
  dokumenBaris,
  kolomManual,
  nomorBaris,
  nomorTercatat,
  periksaBaris,
  periksaHarga,
  perluSpk,
  sampaiTahap,
  tahapBaris,
  tanggalDokumen,
  totalBaris,
  type BarisBelanja,
  type HargaBaris,
  type IsianBaris,
  type Salah,
} from "@/lib/satuBaris";
import type { DataPenyedia, Paket, Pengguna, RefPenyedia } from "@/lib/types";

type Alur = Paket["alur"];
/** kolom nomor yang terakhir ditulis manual, supaya tidak dipilih ulang di tiap baris */
const KUNCI_NOMOR: Record<Alur, string> = { Kwitansi: "belanjaku:kolom-manual-kw", Kontrak: "belanjaku:kolom-manual-spk" };
const manualTerakhir = (alur: Alur): string[] => {
  try {
    const xs = (window.localStorage.getItem(KUNCI_NOMOR[alur]) ?? "").split(",");
    return dokumenBaris(alur).filter((d) => typeof d.pola === "function" && xs.includes(d.kunci)).map((d) => d.kunci);
  } catch {
    return [];
  }
};
const NAMA_ALUR: Record<Alur, string> = { Kwitansi: "Kwitansi", Kontrak: "SPK" };

/** Yang diketik di baris; null = memakai bawaan */
interface Ketikan extends Omit<IsianBaris, "dana" | "mak" | "tanggal" | "nomor" | "jenis" | "syarat" | "manual" | "nomorManual"> {
  /** kolom nomor yang bisa diketik */
  manual: string[];
  tanggal: string | null;
  nomor: string | null;
  jenis: string | null;
  syarat: string | null;
}
const ketikanKosong = (unit = ""): Ketikan => ({
  alur: "Kwitansi",
  pekerjaan: "",
  unit,
  tanggal: null,
  nomor: null,
  manual: [],
  nomorLain: {},
  tanggalLain: {},
  ppkId: "",
  ppId: "",
  batas: "7",
  jenis: null,
  pagu: "",
  jangka: "8",
  syarat: null,
  berlaku: "12",
  masukJam: "09.00 - 15.00",
  bukaJam: "13.00",
  memenuhi: true,
});

const pejabatAktif = (pengguna: Pengguna[], peran: string) => pengguna.filter((u) => u.peran === peran && u.aktif && !u.dihapus);
/** pejabat yang dipilih; bila hanya ada satu, langsung terpakai */
const satuSatunya = (pilih: string, xs: { id: string }[]) => (xs.some((u) => u.id === pilih) ? pilih : xs.length === 1 ? xs[0].id : "");

/** Data penyedia terkini untuk satu baris: Referensi, kecuali penyedianya baru atau datanya dilengkapi di baris itu */
function penyediaBaris(x: IsianBaris, referensi: RefPenyedia[]): DataPenyedia | undefined {
  if (!x.penyedia) return dataPenyedia(referensi.find((p) => p.id === x.penyediaId));
  if (x.penyedia.id) return x.penyedia;
  // penyedia baru yang ternyata sudah ditambahkan lewat baris lain
  const ada = referensi.find((p) => p.nama.trim().toLowerCase() === x.penyedia!.nama.trim().toLowerCase());
  return ada ? dataPenyedia(ada) : x.penyedia;
}

/** Penerbitan satu baris; dipakai baris isian dan daftar Menunggu HPS */
function useTerbitkan() {
  const { terbitkanBelanja, referensi, pengaturanDokumen, nomorDipakai, toast } = useStore();
  const dipaAda = (tahun: number) => pengaturanDokumen.some((p) => p.tahun === tahun && p.dipaNomor && p.kpaNama);
  /** nomor yang dipakai kegiatan lain; `idBaris` = baris Menunggu HPS yang sedang dikerjakan */
  const lainnya = (idBaris?: string) => nomorDipakai.filter((n) => n.id !== idBaris);
  const otomatis = (x: IsianBaris, idBaris?: string) => (t: string) => nomorOtomatis(lainnya(idBaris), x.dana, t, undefined, x.alur);
  const siapkan = (x: IsianBaris, idBaris?: string) => {
    const penyedia = penyediaBaris(x, referensi.penyedia);
    const sampai = sampaiTahap(x.alur, dipaAda(Number(x.tanggal.slice(0, 4))));
    return { penyedia, sampai, salah: periksaBaris(x, penyedia, sampai, otomatis(x, idBaris), lainnya(idBaris)) };
  };
  return {
    siapkan,
    otomatis,
    terbitkan: async (x: IsianBaris, harga: HargaBaris, idBaris?: string): Promise<Paket | null> => {
      const { penyedia, sampai, salah } = siapkan(x, idBaris);
      const pesan = salah?.pesan ?? periksaHarga(x, harga);
      if (pesan || !penyedia) {
        toast(pesan ?? "Lengkapi penyedia");
        return null;
      }
      const r = await terbitkanBelanja(x.alur, tahapBaris(x, harga, penyedia, sampai, otomatis(x, idBaris)), idBaris);
      if (!r) return null;
      const lengkap = r.paket.alur === "Kwitansi" || r.paket.tahap >= 7;
      toast(`${NAMA_ALUR[r.paket.alur]} ${r.paket.id} terbit · ${lengkap ? "menunggu validasi Pejabat Pengadaan & PPK" : "dokumen pembayaran menunggu data KPA & DIPA"}`);
      return r.paket;
    },
  };
}

export default function BarisIsian({
  dana,
  baris,
  unitAwal,
  onTerbit,
  onTersimpan,
  onBatal,
}: {
  /** sumber dana tabel yang sedang dibuka */
  dana: Dana;
  /** baris Menunggu HPS yang sedang diubah */
  baris?: BarisBelanja;
  /** unit kerja baris sebelumnya, supaya tidak diisi berulang */
  unitAwal?: string;
  onTerbit: (p: Paket) => void;
  /** tersimpan tanpa HPS */
  onTersimpan: (unit: string) => void;
  onBatal: () => void;
}) {
  const { referensi, pengguna, kegiatan, paket, nomorDipakai, tahunAktif, simpanBarisBelanja, toast } = useStore();
  const { siapkan, terbitkan, otomatis } = useTerbitkan();
  const awal = baris?.isian;
  const [k, setK] = useState<Ketikan>(() =>
    awal
      ? { ...ketikanKosong(), ...awal, manual: kolomManual(awal), nomor: kolomManual(awal).includes("nd") ? awal.nomor : null }
      : { ...ketikanKosong(unitAwal), manual: manualTerakhir("Kwitansi") },
  );
  const ubah = (x: Partial<Ketikan>) => setK((v) => ({ ...v, ...x }));
  const [hps, setHps] = useState<IsiHps | null>(null);
  const [jendela, setJendela] = useState<{ berkas?: File } | null>(null);
  const [rincian, setRincian] = useState(false);
  /** sudah pernah dicoba simpan: isian yang belum benar ditandai merah */
  const [ditandai, setDitandai] = useState(false);
  const [proses, setProses] = useState(false);

  const tanggal = k.tanggal ?? tanggalBaru(tahunAktif);
  const makTahun = useMakTahun(tanggal);
  const mak = useIsianMak(awal?.mak, dana, makTahun, awal?.akunUraian);
  const penyedia = useIsianPenyedia(awal?.penyediaId, awal?.penyedia);
  const ppk = pejabatAktif(pengguna, PERAN_PPK[dana]);
  const pp = pejabatAktif(pengguna, peranPp(dana));
  const makCocok = mak.mak && (!mak.akun || mak.akun.length < 6 || akunSesuaiDana(mak.akun, dana)) ? mak.mak : "";
  const spk = k.alur === "Kontrak";
  /** bidang usaha dari SPK terakhir penyedia yang sama, atau dari Referensi */
  const syaratLama =
    paket.find((p) => p.alur === "Kontrak" && p.penyediaId === penyedia.pilih && p.kontrak?.nd?.syarat)?.kontrak?.nd?.syarat ??
    referensi.penyedia.find((p) => p.id === penyedia.pilih)?.bidang ??
    "";

  const dokumen = dokumenBaris(k.alur);
  const ketikanNomor = (kunci: string) => (kunci === "nd" ? k.nomor : k.nomorLain[kunci]) ?? null;
  /** nomor yang benar-benar diketik; kolom manual yang belum disentuh masih memakai nomor otomatis */
  const manual = k.manual.filter((kunci) => ketikanNomor(kunci) !== null);
  const x: IsianBaris = {
    ...k,
    // ketikan di kolom yang sudah dikembalikan ke Otomatis tidak ikut terpakai
    manual,
    nomor: manual.includes("nd") ? (k.nomor ?? "") : "",
    nomorLain: Object.fromEntries(Object.entries(k.nomorLain).filter(([kunci]) => manual.includes(kunci) || dokumen.some((d) => d.kunci === kunci && typeof d.pola !== "function"))),
    dana,
    mak: makCocok,
    makManual: mak.kirim.makManual,
    akunUraian: mak.kirim.akunUraian,
    penyediaId: penyedia.baru ? undefined : penyedia.pilih || undefined,
    penyedia: penyedia.pilih && penyedia.diubah ? penyedia.kirim : undefined,
    tanggal,
    jenis: k.jenis ?? (akunDariMak(makCocok).startsWith("53") ? "Belanja Modal" : "Belanja Barang"),
    syarat: k.syarat ?? syaratLama,
    ppkId: satuSatunya(k.ppkId, ppk),
    ppId: satuSatunya(k.ppId, pp),
  };
  const nomor = nomorBaris(x, otomatis(x, baris?.id));
  const harga = hps && hargaDariHps(hps);
  const total = harga && totalBaris(x.alur, harga);

  /** Isian selain HPS yang belum benar; null = tinggal HPS */
  const { salah: salahBaris, sampai } = siapkan(x, baris?.id);
  const salah: Salah | null =
    (penyedia.baru && !penyedia.d.nama.trim() && { pesan: "Isi nama penyedia", di: ["penyedia"] }) ||
    (penyedia.baru && !!penyedia.salah && !kurangPenyedia(penyedia.d).length && { pesan: penyedia.salah, di: ["penyedia"] }) ||
    (mak.akunBaru && mak.akunUraian.trim().length < 3 && { pesan: `Isi nama akun ${mak.akun}`, di: ["mak"] }) ||
    salahBaris;

  /** nomor & tanggal dokumen lain tidak dibawa: susunan dokumen Kwitansi dan SPK berbeda */
  const gantiAlur = (alur: Alur) => {
    ubah({ alur, nomor: null, nomorLain: {}, tanggalLain: {}, manual: manualTerakhir(alur) });
    setDitandai(false);
  };
  const gantiCaraNomor = (kunci: string, ketik: boolean) => {
    const xs = ketik ? [...k.manual.filter((d) => d !== kunci), kunci] : k.manual.filter((d) => d !== kunci);
    try {
      window.localStorage.setItem(KUNCI_NOMOR[k.alur], xs.join(","));
    } catch {
      /* penyimpanan peramban dimatikan: pilihannya hanya berlaku di halaman ini */
    }
    setDitandai(false);
    // ketikan sebelumnya dipakai lagi; bila tidak ada, dimulai dari nomor otomatis yang terlihat
    const { [kunci]: lama, ...lain } = k.nomorLain;
    ubah({ manual: xs, ...(ketik && kunci === "nd" ? { nomor: k.nomor || null } : ketik && !lama ? { nomorLain: lain } : {}) });
  };

  const kirim = async (h: HargaBaris | null) => {
    if (proses) return false;
    if (salah) {
      setDitandai(true);
      if (salah.di.includes("rincian")) setRincian(true);
      toast(salah.pesan);
      return false;
    }
    setProses(true);
    try {
      if (h) {
        const p = await terbitkan(x, h, baris?.id);
        if (p) onTerbit(p);
        return !!p;
      }
      const ok = await simpanBarisBelanja(baris?.id ?? null, x);
      if (ok) {
        toast("Baris tersimpan. Upload HPS-nya untuk menerbitkan dokumen.");
        onTersimpan(x.unit);
      }
      return ok;
    } finally {
      setProses(false);
    }
  };

  const pakaiHps = async (isi: IsiHps, h: HargaBaris) => {
    setHps(isi);
    if (perluSpk(x.alur, h)) {
      gantiAlur("Kontrak");
      setJendela(null);
      return toast("Total HPS di atas Rp50 juta: barisnya dipindah ke SPK. Lengkapi isian SPK, lalu Simpan.");
    }
    if (salah || (await kirim(h))) setJendela(null);
  };

  const opsiMak: OpsiCombo[] = makTahun.daftarMak
    .filter((m) => akunSesuaiDana(m.akun, dana))
    .map((m) => ({ value: m.kode, label: m.kode, mono: true, keterangan: `${m.akunUraian} · ${m.subKomponen.uraian}`, info: `sisa ${rupiahSingkat(m.sisa)}` }));
  const kembar = nomor[spk ? "spk" : "kw"]?.lengkap;
  const kembarDi = kembar && nomor.nd.ketik ? nomorKembar(kembar, kegiatan, paket, {}) : null;
  const ganda = manual.length ? nomorGanda(nomorTercatat(x.alur, nomor, sampai), nomorDipakai.filter((n) => n.id !== baris?.id), Number(tanggal.slice(0, 4)), undefined, x.alur) : null;
  const peringatan = [
    spk && total && total.hps <= BATAS_KWITANSI && `Total HPS ${rupiah(total.hps)} tidak lebih dari Rp50 juta: cukup memakai Kwitansi.`,
    spk && total && total.hps > BATAS_SPK && `Total HPS ${rupiah(total.hps)} di atas Rp200 juta: bentuk kontraknya surat perjanjian, bukan SPK. Pastikan sesuai ketentuan.`,
    mak.diFa && total && total.hps > mak.diFa.sisa && `Total HPS melebihi sisa anggaran MAK (${rupiah(mak.diFa.sisa)}).`,
    dokumen.map((d) => manual.includes(d.kunci) && typeof d.pola === "function" && bentukNomor(nomor[d.kunci].ketik, tanggalDokumen(x, d.kunci))).find(Boolean),
    kembarDi && !ganda && `Nomor ${spk ? "SPK" : "kwitansi"} ${kembar} sudah dipakai ${kembarDi}. Periksa agar tidak tercatat dua kali.`,
    !spk && Number(x.batas) > 0 && tanggalDokumen(x, "nota") > tambahHari(tanggalDokumen(x, "sp"), Number(x.batas)) && `Tanggal nota melewati batas Surat Pesanan (${tglIndo(tambahHari(tanggalDokumen(x, "sp"), Number(x.batas)))}).`,
    spk && sampai < 7 && `Data KPA & DIPA TA ${tanggal.slice(0, 4)} belum diisi, jadi dokumen pembayaran belum ikut terbit. Administrator mengisinya di Referensi.`,
  ].filter(Boolean) as string[];

  const isi = (kunci: "pekerjaan" | "nomor" | "syarat" | "jenis" | "masukJam" | "bukaJam") => (e: { target: { value: string } }) => ubah({ [kunci]: e.target.value });
  const isiHari = (kunci: "batas" | "jangka" | "berlaku") => (e: { target: { value: string } }) => ubah({ [kunci]: e.target.value.replace(/\D/g, "").slice(0, 3) });
  const isiNomor = (kunci: string, v: string) => (kunci === "nd" ? ubah({ nomor: v }) : ubah({ nomorLain: { ...k.nomorLain, [kunci]: v } }));
  const isiTanggal = (kunci: string, v: string) => (kunci === "nd" ? ubah({ tanggal: v }) : ubah({ tanggalLain: { ...k.tanggalLain, [kunci]: v } }));
  /** nomor kembar langsung ditandai, isian lain setelah dicoba simpan */
  const merah = (nama: string) => (ditandai && !!salah?.di.includes(nama)) || (!!ganda && nama === (ganda.jenis === "nd" ? "nomor" : `no-${ganda.jenis}`));
  const dataPenyediaTerbuka = !!penyedia.pilih && (penyedia.diubah || kurangPenyedia(penyedia.d).length > 0);
  const selesai = spk ? tanggalSelesai(tanggalDokumen(x, "sp"), Number(k.jangka)) : "";
  const pejabat = (label: string, id: string, xs: { id: string; nama: string }[], pilih: (id: string) => void) => (
    <Field label={`${label} penanda tangan`}>
      <select value={id} onChange={(e) => pilih(e.target.value)}>
        <option value="">Pilih {label}</option>
        {xs.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nama}
          </option>
        ))}
      </select>
      {xs.length === 0 && <small className="isian-catatan">Belum ada akun {label} aktif. Tambahkan di modul Pengguna.</small>}
    </Field>
  );

  /** tombol Otomatis / Tulis manual satu kolom nomor; begitu manual, kursornya langsung di kolom itu */
  const caraNomor = (kunci: string, nama: string) =>
    k.manual.includes(kunci) ? (
      <TombolKolom teks="Otomatis" ket={`nomor ${nama} disusun aplikasi dari bulan, tanggal, dan nomor urut`} onClick={() => gantiCaraNomor(kunci, false)} />
    ) : (
      <TombolKolom
        teks="Tulis manual"
        ket={`ketik nomor ${nama} sendiri`}
        onClick={(e) => {
          gantiCaraNomor(kunci, true);
          e.currentTarget.closest("label")?.querySelector("input")?.focus();
        }}
      />
    );

  /** di layar sempit, tombolnya pindah ke bawah kolom dokumen (lihat .bi-simpan di globals.css) */
  const tombolSimpan = (
    <div className="bi-sel bi-simpan">
      <button type="submit" className="btn acc" disabled={proses}>
        {proses ? "Menyimpan…" : "Simpan"}
      </button>
    </div>
  );

  return (
    <>
      <form
        className="panel baris-isian"
        aria-label={baris ? "Ubah baris belanja" : "Baris belanja baru"}
        aria-busy={proses}
        onSubmit={(e) => {
          e.preventDefault();
          void kirim(harga);
        }}
      >
        <div className="ph">
          <div>
            <h3>{baris ? "Ubah baris" : `Isi satu baris ${dana}`}</h3>
            <p className="sub">Satu baris untuk satu kegiatan. {spk ? "Tanggal tiap dokumen diisi masing-masing; ketujuh" : "Keempat"} tahapnya terbit sekaligus.</p>
          </div>
          {baris && (
            <button type="button" className="btn soft sm" onClick={onBatal} disabled={proses}>
              Batal ubah
            </button>
          )}
        </div>

        <div className="bi-baris bi-utama">
          <Sel nama="jenis" label="Dokumen">
            <Combobox
              value={k.alur}
              onChange={(alur) => alur !== k.alur && gantiAlur(alur as Alur)}
              opsi={[
                { value: "Kwitansi", label: "Kwitansi", keterangan: "sampai Rp50 juta" },
                { value: "Kontrak", label: "SPK", keterangan: "di atas Rp50 juta" },
              ]}
              tanpaPapanKetik
            />
          </Sel>
          <Sel nama="pekerjaan" label="Kegiatan" salah={merah("pekerjaan")}>
            <input value={k.pekerjaan} onChange={isi("pekerjaan")} placeholder="Nama pekerjaan / belanja" title={k.pekerjaan || undefined} aria-invalid={merah("pekerjaan") || undefined} />
          </Sel>
          <Sel nama="unit" label="Unit" salah={merah("unit")}>
            <Combobox value={k.unit} onChange={(unit) => ubah({ unit })} opsi={referensi.unit.map((u) => ({ value: u.kode, label: u.nama }))} placeholder="Pilih unit" />
          </Sel>
          <Sel
            nama="mak"
            label="MAK"
            salah={merah("mak")}
            aksi={
              mak.manual ? (
                <TombolKolom teks="Pilih dari FA" ket="pilih MAK dari daftar FA Detail" onClick={mak.pakaiDaftar} />
              ) : (
                <TombolKolom teks="Tulis manual" ket="untuk MAK yang belum ada di FA Detail" onClick={mak.pakaiManual} />
              )
            }
          >
            {mak.manual ? (
              <input
                className="mono"
                value={mak.mak}
                onChange={(e) => mak.tulis(e.target.value)}
                placeholder={`1975.DAB.002.051.A.${dana === "BLU" ? "525112" : "521211"}`}
                aria-invalid={!!mak.salah || undefined}
                spellCheck={false}
                autoComplete="off"
              />
            ) : (
              <Combobox value={makCocok} onChange={mak.setMak} opsi={opsiMak} placeholder="Ketik kode / nama" kosong={`Tidak ada MAK ${dana} yang cocok`} />
            )}
          </Sel>
          <Sel nama="penyedia" label="Penyedia" salah={merah("penyedia")}>
            <Combobox value={penyedia.pilih} onChange={penyedia.ganti} opsi={penyedia.opsi} placeholder="Pilih penyedia" />
          </Sel>
          <Sel
            nama="tanggal"
            label="Tgl ND"
            salah={merah("tanggal")}
            aksi={
              <TombolKolom
                teks={rincian ? "Tutup rincian" : "Rincian lain"}
                ket={spk ? "penanda tangan, jenis pengadaan, masa berlaku penawaran & jam pembukaan" : "penanda tangan & batas pelaksanaan"}
                buka={rincian}
                onClick={() => setRincian((v) => !v)}
              />
            }
          >
            <input type="date" value={tanggal} onChange={(e) => ubah({ tanggal: e.target.value })} />
          </Sel>
          <Sel nama="nomor" label="No. ND" salah={merah("nomor")} aksi={caraNomor("nd", "Nota Dinas")}>
            <input
              className="mono"
              value={nomor.nd.ketik}
              readOnly={!k.manual.includes("nd")}
              onChange={isi("nomor")}
              placeholder={otomatis(x, baris?.id)(tanggal)}
              title={nomor.nd.lengkap || undefined}
              spellCheck={false}
            />
          </Sel>
          <div className="bi-sel bi-hps">
            <span className="bi-label">HPS</span>
            {hps && total ? (
              <button type="button" className="bi-hps-isi" onClick={() => setJendela({})} title="Lihat atau ubah HPS">
                <b className="num">{rupiah(total.akhir)}</b>
                <small>{banyakHps(hps)} barang/jasa</small>
              </button>
            ) : (
              <>
                <TombolHps onPilih={(berkas) => setJendela({ berkas })} />
                <TombolKolom teks="Ketik manual" ket="isi HPS tanpa berkas" onClick={() => setJendela({})} />
              </>
            )}
          </div>
          {tombolSimpan}
        </div>

        {spk && (
          <div className="bi-baris bi-spk">
            <Sel nama="syarat" label="Bidang/sub bidang penyedia" salah={merah("syarat")}>
              <input value={x.syarat} onChange={isi("syarat")} placeholder="mis. Perlengkapan Rumah Tangga" />
            </Sel>
            <Sel nama="pagu" label="Pagu anggaran (Rp)">
              <InputRupiah value={k.pagu} onChange={(pagu) => ubah({ pagu })} placeholder={total ? `${rupiah(total.hps).replace(/^Rp\s?/, "")} (= HPS)` : "kosong = total HPS"} />
            </Sel>
            <Sel nama="jangka" label="Jangka (hari)" salah={merah("jangka")}>
              <input inputMode="numeric" className="num" value={k.jangka} onChange={isiHari("jangka")} />
            </Sel>
            <label className={`bi-sel bi-memenuhi${merah("memenuhi") ? " salah" : ""}`}>
              <input type="checkbox" checked={k.memenuhi} onChange={(e) => ubah({ memenuhi: e.target.checked })} />
              <span>Penawaran memenuhi persyaratan</span>
            </label>
          </div>
        )}

        <div className={`bi-baris bi-dok${spk ? " bi-dok-spk" : ""}`} role="group" aria-label="Tanggal & nomor dokumen lain">
          {dokumen
            .filter((d) => d.kunci !== "nd" && d.tahap <= sampai)
            .map((d) => {
              const n = nomor[d.kunci];
              const disusun = typeof d.pola === "function";
              return (
                <div key={d.kunci} className="bi-pasang">
                  <Sel nama="tgl" label={`Tgl ${d.kolom ?? d.nama}`} salah={merah(`tgl-${d.kunci}`)}>
                    <input
                      type="date"
                      value={tanggalDokumen(x, d.kunci)}
                      min={(d.min && tanggalDokumen(x, d.min)) || undefined}
                      max={(d.maks && tanggalDokumen(x, d.maks)) || undefined}
                      title={d.nama}
                      onChange={(e) => isiTanggal(d.kunci, e.target.value)}
                    />
                  </Sel>
                  {n ? (
                    <Sel nama="no" label={`No. ${d.kolom ?? d.nama}`} salah={merah(`no-${d.kunci}`)} aksi={disusun && caraNomor(d.kunci, d.nama)}>
                      <input
                        className="mono"
                        value={n.ketik}
                        readOnly={disusun && !k.manual.includes(d.kunci)}
                        onChange={(e) => isiNomor(d.kunci, e.target.value)}
                        placeholder={disusun ? "ketik" : TANPA_NOMOR}
                        title={n.lengkap || undefined}
                        aria-invalid={merah(`no-${d.kunci}`) || undefined}
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </Sel>
                  ) : (
                    <Sel nama="no" label="Jam pemasukan" salah={merah("jam")}>
                      <input value={k.masukJam} onChange={isi("masukJam")} />
                    </Sel>
                  )}
                </div>
              );
            })}
          {tombolSimpan}
        </div>

        <div className="bi-ket">
          <p className="bi-nomor">
            {nomor.nd.lengkap ? (
              <>
                {manual.includes("nd") ? "Nomor Nota Dinas" : "Nomor otomatis"}: <b className="mono">{nomor.nd.lengkap}</b>{" "}
                {spk ? "Tiap dokumen memakai kodenya sendiri, dan nomornya menyesuaikan begitu tanggalnya diisi." : "Dokumen lain memakai kode SP, NT, BAPP, BAST, dan KW."}
              </>
            ) : (
              "Ketik 6 angka tengahnya (bulan, tanggal, nomor urut), atau nomor lengkap bila polanya berbeda."
            )}
          </p>
          <p>
            {selesai && (
              <>
                Pekerjaan selesai paling lambat <b>{tglIndo(selesai)}</b> ({k.jangka} hari sejak Surat Pesanan).
              </>
            )}
          </p>
          <p>
            {mak.diFa && (
              <>
                MAK: {mak.diFa.akunUraian}, sisa <b className="num">{rupiah(mak.diFa.sisa)}</b>.{" "}
              </>
            )}
            {mak.manual && mak.mak && !mak.salah && !mak.diFa && !makTahun.memuat && "MAK ini belum ada di FA Detail: bisa dicairkan, tetapi baru bisa disahkan setelah revisinya diunggah."}
          </p>
          {mak.manual && mak.mak && mak.salah && <p className="teks-peringatan">{mak.salah}</p>}
          <CatatanMakTahun mak={mak.manual ? "" : makCocok} info={makTahun} />
          {ganda && <p className="teks-galat">{ganda.pesan}</p>}
          {peringatan.map((p) => (
            <p key={p} className="teks-peringatan">
              {p}
            </p>
          ))}
        </div>

        {mak.akunBaru && (
          <div className="form bi-tambahan">
            <Field label={`Nama akun ${mak.akun} (belum ada di Referensi)`} full>
              <input value={mak.akunUraian} maxLength={150} onChange={(e) => mak.setAkunUraian(e.target.value)} placeholder="mis. Belanja Barang Non Operasional Lainnya" />
            </Field>
          </div>
        )}
        {dataPenyediaTerbuka && (
          <div className="form bi-tambahan">
            <p className="full bi-judul">{penyedia.baru ? "Penyedia baru" : `Data ${penyedia.d.nama} yang dicetak di dokumen`}</p>
            <IsianPenyedia isian={penyedia} dataSaja />
          </div>
        )}
        {rincian && (
          <div className="form bi-tambahan">
            <p className="full bi-judul">{spk ? "Penanda tangan & isian lain" : "Penanda tangan & batas pelaksanaan"}</p>
            {pejabat(PERAN_PPK[dana], x.ppkId, ppk, (ppkId) => ubah({ ppkId }))}
            {pejabat(peranPp(dana), x.ppId, pp, (ppId) => ubah({ ppId }))}
            {spk ? (
              <>
                <Field label="Jenis pengadaan">
                  <input value={x.jenis} onChange={isi("jenis")} />
                </Field>
                <Field label="Masa berlaku penawaran (hari)">
                  <input inputMode="numeric" className="num" value={k.berlaku} onChange={isiHari("berlaku")} />
                </Field>
                <Field label="Jam pembukaan (WITA)">
                  <input value={k.bukaJam} onChange={isi("bukaJam")} />
                </Field>
              </>
            ) : (
              <Field label="Dilaksanakan paling lambat (hari)">
                <input inputMode="numeric" className="num" value={k.batas} onChange={isiHari("batas")} />
              </Field>
            )}
          </div>
        )}
      </form>
      {jendela && (
        <JendelaHps
          judul={k.pekerjaan}
          alur={k.alur}
          pagu={k.pagu}
          awal={hps}
          berkas={jendela.berkas}
          label={salah ? "Pakai HPS Ini" : "Simpan & Terbitkan"}
          onSimpan={pakaiHps}
          onClose={() => setJendela(null)}
        />
      )}
    </>
  );
}

/** Baris yang sudah tersimpan dan tinggal menunggu HPS; tampil di menu Belanja, Kwitansi, dan Kontrak */
export function MenungguHps({
  dana,
  alur,
  onTerbit,
  onUbah,
  diubah,
}: {
  dana: Dana;
  /** hanya jenis ini (menu Kwitansi / Kontrak); kosong = keduanya */
  alur?: Alur;
  onTerbit: (p: Paket) => void;
  /** buka baris di atas untuk diubah (hanya menu Belanja) */
  onUbah?: (b: BarisBelanja) => void;
  /** id baris yang sedang diubah */
  diubah?: string;
}) {
  const { barisBelanja, tahunAktif, boleh, referensi, namaUnit, infoPengguna, hapusBarisBelanja, toast } = useStore();
  const { terbitkan, siapkan } = useTerbitkan();
  const [buka, setBuka] = useState<{ b: BarisBelanja; berkas?: File } | null>(null);
  const [hapus, setHapus] = useState<string | null>(null);
  const bisa = boleh("pengadaan.ppk") && boleh("pengadaan.pp");
  const xs = barisBelanja.filter((b) => b.dana === dana && b.tahun === tahunAktif && (!alur || b.alur === alur));
  if (!xs.length) return null;

  const simpan = async (_: IsiHps, h: HargaBaris) => {
    if (!buka) return;
    if (perluSpk(buka.b.alur, h)) return toast("Total HPS di atas Rp50 juta harus memakai SPK. Di menu Belanja, klik Ubah pada baris ini lalu pilih SPK.");
    const salah = siapkan(buka.b.isian, buka.b.id).salah;
    if (salah) return toast(`${salah.pesan}. Perbaiki lewat tombol Ubah di menu Belanja.`);
    const p = await terbitkan(buka.b.isian, h, buka.b.id);
    if (!p) return;
    setBuka(null);
    onTerbit(p);
  };

  return (
    <section className="panel tunggu-hps" aria-label="Menunggu HPS">
      <div className="ph">
        <div>
          <h3>Menunggu HPS · {xs.length}</h3>
          <p className="sub">{bisa ? "Isian barisnya sudah lengkap. Dokumennya terbit begitu HPS diunggah." : "Menunggu Operator Pengadaan mengunggah HPS."}</p>
        </div>
      </div>
      <ul className="daftar-hps">
        {xs.map((b) => (
          <li key={b.id} className={b.id === diubah ? "diubah" : undefined}>
            <div>
              <b>{b.pekerjaan}</b>
              <small>
                {NAMA_ALUR[b.alur]} · {namaUnit(b.isian.unit)} · {penyediaBaris(b.isian, referensi.penyedia)?.nama ?? "—"} · {tglIndo(b.isian.tanggal)} · {b.isian.nomor ? `No. ${b.isian.nomor}` : "nomor otomatis"} · oleh{" "}
                {infoPengguna(b.dibuatOleh).nama}
              </small>
            </div>
            {bisa && (
              <div className="aksi-baris">
                {hapus === b.id ? (
                  <>
                    <span className="note">Hapus baris ini?</span>
                    <button
                      type="button"
                      className="btn danger-solid sm"
                      onClick={async () => {
                        if (await hapusBarisBelanja(b.id)) toast("Baris dihapus");
                        setHapus(null);
                      }}
                    >
                      Hapus
                    </button>
                    <button type="button" className="btn soft sm" onClick={() => setHapus(null)}>
                      Batal
                    </button>
                  </>
                ) : (
                  <>
                    <TombolHps kelas="acc" nama={b.pekerjaan} onPilih={(berkas) => setBuka({ b, berkas })} />
                    <button type="button" className="btn soft sm" onClick={() => setBuka({ b })}>
                      Ketik HPS
                    </button>
                    <div className="ikon-aksi">
                      {onUbah && (
                        <button type="button" className="ib-aksi" aria-label={`Ubah baris ${b.pekerjaan}`} title="Ubah baris" onClick={() => onUbah(b)}>
                          <Icon name="edit" />
                        </button>
                      )}
                      <button type="button" className="ib-aksi bahaya" aria-label={`Hapus baris ${b.pekerjaan}`} title="Hapus baris" onClick={() => setHapus(b.id)}>
                        <Icon name="trash" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {buka && (
        <JendelaHps judul={buka.b.pekerjaan} alur={buka.b.alur} pagu={buka.b.isian.pagu} berkas={buka.berkas} label="Simpan & Terbitkan" onSimpan={simpan} onClose={() => setBuka(null)} />
      )}
    </section>
  );
}
