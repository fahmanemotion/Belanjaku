"use client";

/**
 * Isian Cepat (menu Belanja) — satu form untuk mencatat paket Kwitansi atau SPK yang dokumennya sudah ada:
 * paket & HPS, penyedia, harga, lalu nomor & tanggal semua dokumen dalam satu tabel.
 *
 * Tiap tahap tetap disimpan lewat fungsi yang sama dengan form per tahap (simpan_nota_dinas, simpan_pesanan, … di database),
 * jadi aturan, riwayat aktivitas, dan validasi PPK & Pejabat Pengadaan tidak berubah. Semua isian diperiksa dulu sebelum tahap
 * pertama dikirim. Bila satu tahap ditolak database, tahap sebelumnya tetap tersimpan dan terkunci; pengguna memperbaiki lalu
 * menyimpan lagi, dan penyimpanan berlanjut dari tahap yang belum.
 *
 * Hanya untuk yang boleh mengerjakan semua tahap: Operator Pengadaan & Administrator.
 */
import { useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import Icon from "@/components/Icon";
import InputNomor, { nomorAwal, nomorLengkap, type NilaiNomor } from "@/components/InputNomor";
import IsianMak, { useIsianMak } from "@/components/IsianMak";
import IsianPenyedia, { useIsianPenyedia } from "@/components/IsianPenyedia";
import { useStore, type HasilPaket } from "@/components/StoreProvider";
import { TabelBeli, TabelHps, barisKosong, barisTerisi, itemDariBaris, pesanBarang, salahBarang, type BarisBarang } from "@/components/TabelBarang";
import { Field, InputRupiah, Modal } from "@/components/ui";
import { useMakTahun } from "@/components/usePokTahun";
import { PERAN_PPK, adalahOperator, akunSesuaiDana, peranPp, type Dana } from "@/lib/data";
import { rupiah, tanggal, tanggalBaru } from "@/lib/format";
import { akunDariMak } from "@/lib/mak";
import {
  ADA_BAWAAN,
  BATAS_KWITANSI,
  BATAS_SPK,
  KELENGKAPAN_PENAWARAN,
  TAHAP,
  TAHAP_KONTRAK,
  hitungTotal,
  lebihBatasKwitansi,
  nomorKembar,
  polaNomor,
  tambahHari,
  tanggalSelesai,
  type JenisNomor,
} from "@/lib/pengadaan";
import type { Paket, Peran } from "@/lib/types";

type Alur = "Kwitansi" | "Kontrak";

/** tanggal bawaan BA Pemeriksaan: batas selesai pekerjaan (Surat Pesanan + jangka waktu) */
const SELESAI = "@selesai";

/** Satu baris tabel Nomor & tanggal dokumen */
interface Dokumen {
  kunci: string;
  tahap: number;
  nama: string;
  /** pola nomor (Kwitansi); tanpa pola: nomor ditulis lengkap; "tanpa": dokumen tidak bernomor */
  nomor: JenisNomor | "bebas" | "opsional" | "tanpa";
  contoh?: string;
  /** tanggalnya sama dengan dokumen ini (tidak diisi sendiri) */
  sama?: string;
  /** tanggal bawaan mengikuti dokumen ini sampai diubah */
  ikut?: string;
  /** tidak boleh sebelum dokumen ini */
  min?: string;
  /** tidak boleh setelah dokumen ini */
  maks?: string;
}

const DOKUMEN_KWITANSI: Dokumen[] = [
  { kunci: "nd", tahap: 1, nama: "Nota Dinas", nomor: "nd" },
  { kunci: "sp", tahap: 2, nama: "Surat Pesanan", nomor: "sp", ikut: "nd", min: "nd" },
  { kunci: "nota", tahap: 3, nama: "Nota / Bukti Pembelian", nomor: "tanpa", ikut: "sp", min: "sp" },
  { kunci: "bap", tahap: 4, nama: "BAP (Pemeriksaan)", nomor: "bap", ikut: "nota", min: "nota" },
  { kunci: "bast", tahap: 4, nama: "BAST (Serah Terima)", nomor: "bast", ikut: "bap", min: "nota" },
  { kunci: "kw", tahap: 4, nama: "Kwitansi", nomor: "kw", ikut: "bast", min: "nota" },
];

/** Baris SPK bergantung pada tahap terakhir yang diisi: rencana jadwal hanya ditanyakan bila tanggal sebenarnya belum ada */
const dokumenSpk = (sampai: number): Dokumen[] => [
  { kunci: "nd", tahap: 1, nama: "Nota Dinas", nomor: "bebas", contoh: "PL.102/PPK/SPK/092528/PIP-MKS.2026" },
  { kunci: "dok", tahap: 2, nama: "Dokumen Pengadaan", nomor: "bebas", contoh: "PL.102/PP/092823/PIP.MKS-2026", ikut: "nd", min: "nd" },
  { kunci: "undangan", tahap: 2, nama: "Undangan", nomor: "bebas", contoh: "PL.102/PP/092824/PIP.MKS-2026", ikut: "dok", min: "dok" },
  { kunci: "masuk", tahap: 2, nama: "Batas pemasukan penawaran", nomor: "tanpa", ikut: "undangan", min: "undangan" },
  ...(sampai < 4 ? [{ kunci: "bapp", tahap: 2, nama: "Rencana pembukaan & evaluasi", nomor: "tanpa", ikut: "masuk", min: "masuk" } as Dokumen] : []),
  ...(sampai < 5 ? [{ kunci: "spk", tahap: 2, nama: "Rencana penandatanganan SPK", nomor: "tanpa", ikut: "bapp", min: "bapp" } as Dokumen] : []),
  { kunci: "penawaran", tahap: 3, nama: "Surat Penawaran penyedia", nomor: "bebas", contoh: "SP-NO.027/CV.SA/X/2026", ikut: "undangan", min: "undangan", maks: "masuk" },
  { kunci: "bapp", tahap: 4, nama: "BA Pembukaan Penawaran", nomor: "bebas", contoh: "PL.102/PP/BAPP/093010/PIP.MKS-2026", ikut: "masuk", min: "masuk" },
  { kunci: "baep", tahap: 4, nama: "BA Evaluasi Penawaran", nomor: "bebas", contoh: "PL.102/PP/BAEP/093011/PIP.MKS-2026", sama: "bapp" },
  { kunci: "baktn", tahap: 4, nama: "BA Klarifikasi & Negosiasi", nomor: "bebas", contoh: "PL.102/PP/BAKTN/093012/PIP.MKS-2026", sama: "bapp" },
  { kunci: "bahpl", tahap: 4, nama: "BAHPL", nomor: "bebas", contoh: "PL.102/PP/BAHPL/093013/PIP.MKS-2026", sama: "bapp" },
  { kunci: "spk", tahap: 5, nama: "SPK", nomor: "bebas", contoh: "PL.102/PPK/SPK/100138/PIP.MKS-2026", ikut: "bapp", min: "bapp" },
  { kunci: "sp", tahap: 5, nama: "Surat Pesanan (mulai kerja)", nomor: "bebas", contoh: "PL.102/PPK/SPK/100139/PIP.MKS-2026", ikut: "spk", min: "spk" },
  { kunci: "bap", tahap: 6, nama: "BA Pemeriksaan Barang", nomor: "bebas", contoh: "PL.102/BAPP/100802/PIP.MKS-2026", ikut: SELESAI, min: "sp" },
  { kunci: "bast", tahap: 6, nama: "BAST Barang/Pekerjaan", nomor: "bebas", contoh: "PL.102/BAST/100803/PIP.MKS-2026", ikut: "bap", min: "bap" },
  { kunci: "bsthp", tahap: 6, nama: "BA Serah Terima ke KPA", nomor: "bebas", contoh: "PL.102/PPK/BAST/100804/PIP.MKS-2026", ikut: "bast", min: "bast" },
  { kunci: "mohon", tahap: 7, nama: "Permohonan Pembayaran (dari penyedia)", nomor: "bebas", contoh: "PP-NO.030/X/2026", ikut: "bast", min: "bast" },
  { kunci: "bayar", tahap: 7, nama: "BA Pembayaran", nomor: "bebas", contoh: "PL.102/PPK/BAP/100805/PIP.MKS-2026", ikut: "mohon", min: "mohon" },
  { kunci: "kw", tahap: 7, nama: "SPTJB/Kuitansi (nomor opsional)", nomor: "opsional", contoh: "339", ikut: "mohon", min: "mohon" },
];
/** Harga per kunci baris barang, sehingga tidak tertukar saat baris disisipkan atau dihapus */
type PetaHarga = Record<number, string>;

export default function IsianCepat({
  danaAwal,
  onClose,
  onSelesai,
}: {
  /** sumber dana tabel yang sedang dibuka */
  danaAwal: Dana;
  onClose: () => void;
  /** semua tahap yang dipilih sudah tersimpan */
  onSelesai: (p: Paket) => void;
}) {
  const store = useStore();
  const { referensi, pengguna, penggunaAktif, kegiatan: belanja, paket: semuaPaket, pengaturanDokumen, tahunAktif, toast } = store;
  const [alur, setAlur] = useState<Alur>("Kwitansi");
  const spk = alur === "Kontrak";
  const daftarTahap = spk ? TAHAP_KONTRAK : TAHAP;
  const [sampaiPilih, setSampai] = useState(0);
  /** tahap terakhir yang diisi; bawaan semua tahap */
  const sampai = sampaiPilih || daftarTahap.length;
  /** paket yang sebagian tahapnya sudah tersimpan (penyimpanan terhenti di tengah) */
  const [tersimpan, setTersimpan] = useState<Paket | null>(null);
  const selesaiTahap = tersimpan?.tahap ?? 0;
  const [proses, setProses] = useState(0);

  /* ---------- paket & HPS ---------- */
  const [pekerjaan, setPekerjaan] = useState("");
  const [unit, setUnit] = useState("");
  const [dana, setDana] = useState<string>(danaAwal);
  const [ppkPilih, setPpk] = useState("");
  const [ppPilih, setPp] = useState("");
  const [ppn, setPpn] = useState(true);
  const [barang, setBarang] = useState<BarisBarang[]>(() => [barisKosong(), barisKosong(), barisKosong()]);
  const [coba, setCoba] = useState(0);
  /* ---------- khusus SPK ---------- */
  const [kegiatanIsi, setKegiatan] = useState<string | null>(null);
  const kegiatan = kegiatanIsi ?? pekerjaan;
  const [jenis, setJenis] = useState("Belanja Barang");
  const [pagu, setPagu] = useState("");
  const [jangka, setJangka] = useState("8");
  const [syarat, setSyarat] = useState("");
  const [berlaku, setBerlaku] = useState("12");
  const [masukJam, setMasukJam] = useState("09.00 - 15.00");
  const [bukaJam, setBukaJam] = useState("13.00");
  const [hariIsi, setHari] = useState<string | null>(null);
  const hari = hariIsi ?? jangka;
  const [ada, setAda] = useState<boolean[]>(ADA_BAWAAN);
  const [memenuhi, setMemenuhi] = useState(false);
  /* ---------- penyedia, harga, nomor & tanggal ---------- */
  const penyedia = useIsianPenyedia();
  const [batas, setBatas] = useState("7");
  const [samaHps, setSamaHps] = useState(true);
  const [samaTawar, setSamaTawar] = useState(true);
  const [petaTawar, setPetaTawar] = useState<PetaHarga>({});
  const [petaNego, setPetaNego] = useState<PetaHarga>({});
  const [ppnBeliIsi, setPpnBeli] = useState<boolean | null>(null);
  const [centang, setCentang] = useState(true);
  const [pola, setPola] = useState<Record<string, NilaiNomor>>({});
  const [bebas, setBebas] = useState<Record<string, string>>({});
  const [tglIsi, setTglIsi] = useState<Record<string, string>>({});

  const dokumen = (spk ? dokumenSpk(sampai) : DOKUMEN_KWITANSI).filter((d) => d.tahap <= sampai);
  const tgl = (kunci: string): string => {
    if (kunci === SELESAI) {
      const mulai = tgl("sp");
      const akhirTahun = `${mulai.slice(0, 4)}-12-31`; // semua dokumen paket harus di tahun anggaran yang sama
      const selesai = tanggalSelesai(mulai, Number(jangka)) || mulai;
      return mulai && selesai > akhirTahun ? akhirTahun : selesai;
    }
    const d = dokumen.find((x) => x.kunci === kunci);
    if (d?.sama) return tgl(d.sama);
    return tglIsi[kunci] ?? (d?.ikut ? tgl(d.ikut) : tanggalBaru(tahunAktif));
  };
  const nilaiPola = (d: Dokumen) => pola[d.kunci] ?? nomorAwal(d.nomor as JenisNomor);
  const nomor = (kunci: string): string => {
    const d = dokumen.find((x) => x.kunci === kunci);
    if (!d || d.nomor === "tanpa") return "";
    if (d.nomor === "bebas" || d.nomor === "opsional") return (bebas[kunci] ?? "").trim();
    return nomorLengkap(nilaiPola(d), polaNomor(d.nomor, dana, tgl(kunci)));
  };

  const makTahun = useMakTahun(tgl("nd"));
  const isianMak = useIsianMak(undefined, dana, makTahun);
  const calon = (peran: Peran) => pengguna.filter((u) => u.peran === peran && u.aktif && !u.dihapus);
  const danaSah = dana === "RM" || dana === "BLU";
  const daftarPpk = danaSah ? calon(PERAN_PPK[dana as Dana]) : [];
  const daftarPp = danaSah ? calon(peranPp(dana)) : [];
  const terpilih = (pilih: string, xs: { id: string }[]) => (xs.some((u) => u.id === pilih) ? pilih : xs.length === 1 ? xs[0].id : "");
  const ppkId = terpilih(ppkPilih, daftarPpk);
  const ppId = terpilih(ppPilih, daftarPp);

  /** Operator Pengadaan: sumber dana mengikuti tabel yang dibuka (sama dengan form Nota Dinas) */
  const danaTetap = adalahOperator(penggunaAktif.peran);
  const opsiDana: OpsiCombo[] = referensi.dana.filter((d) => (d.kode === "RM" || d.kode === "BLU") && (!danaTetap || d.kode === danaAwal)).map((d) => ({ value: d.kode, label: d.kode }));
  const opsiUnit: OpsiCombo[] = referensi.unit.map((u) => ({ value: u.kode, label: u.nama }));
  const gantiAlur = (a: Alur) => {
    setAlur(a);
    setSampai(0);
  };
  const gantiDana = (d: string) => {
    setDana(d);
    if (isianMak.mak && !akunSesuaiDana(akunDariMak(isianMak.mak), d)) isianMak.setMak("");
  };

  /* ---------- harga: HPS → pembelian/penawaran → negosiasi ---------- */
  const terisi = barang.filter(barisTerisi);
  const tabelSah = terisi.some((b) => !b.judul) && terisi.every((b) => salahBarang(b).length === 0);
  const item = tabelSah ? itemDariBaris(barang) : [];
  const hargaHps = terisi.map((b) => (b.judul ? "0" : b.harga));
  const hargaTawar = samaHps ? hargaHps : terisi.map((b, i) => petaTawar[b.kunci] ?? hargaHps[i]);
  const hargaNego = samaTawar ? hargaTawar : terisi.map((b, i) => petaNego[b.kunci] ?? hargaTawar[i]);
  const simpanPeta = (h: string[]) => Object.fromEntries(terisi.map((b, i) => [b.kunci, h[i]]));
  const ppnBeli = spk || samaHps ? ppn : (ppnBeliIsi ?? ppn);
  const total = (h: string[], pakaiPpn = ppn) => hitungTotal(item.map((x, i) => ({ jumlah: x.jumlah, hargaHps: x.hargaHps, harga: Number(h[i]) || 0 })), "harga", pakaiPpn).total;
  const nHps = total(hargaHps);
  const nTawar = total(hargaTawar, ppnBeli);
  const nNego = total(hargaNego);
  const nPagu = Number(pagu) || 0;
  const dipaAda = pengaturanDokumen.some((x) => x.tahun === Number(tgl("nd").slice(0, 4)) && x.dipaNomor && x.kpaNama);
  const perlu = (t: number) => t > selesaiTahap && t <= sampai;

  /** Pesan kesalahan pertama untuk tahap yang belum tersimpan; null bila semuanya siap dikirim */
  const periksa = (): string | null => {
    const kurang: (string | false)[] = [];
    if (perlu(1)) {
      kurang.push(!pekerjaan.trim() && "nama pekerjaan", !unit && "unit kerja", !dana && "sumber dana", ...isianMak.kurang, !ppkId && "PPK penanda tangan");
      if (spk)
        kurang.push(
          !kegiatan.trim() && "nama kegiatan",
          !jenis.trim() && "jenis pengadaan",
          !(nPagu > 0) && "pagu anggaran",
          syarat.trim().length < 3 && "bidang/sub bidang penyedia",
        );
    }
    if (perlu(2)) {
      kurang.push(!ppId && "Pejabat Pengadaan", ...penyedia.kurang);
      if (spk) kurang.push(masukJam.trim().length < 3 && "jam pemasukan penawaran");
    }
    if (spk && perlu(4)) kurang.push(bukaJam.trim().length < 3 && "jam pembukaan");
    const lengkapi = kurang.filter(Boolean);
    if (lengkapi.length) return `Lengkapi ${lengkapi.join(", ")}`;
    const diLuar = (v: string) => !(Number(v) >= 1 && Number(v) <= 365);
    if (spk && perlu(1) && diLuar(jangka)) return "Jangka waktu pelaksanaan harus 1–365 hari";
    if (spk && perlu(2) && diLuar(berlaku)) return "Masa berlaku penawaran harus 1–365 hari";
    if (!spk && perlu(2) && diLuar(batas)) return "Batas waktu pelaksanaan harus 1–365 hari";
    if (perlu(1)) {
      if (isianMak.salah) return isianMak.salah;
      const salahTabel = pesanBarang(barang);
      if (salahTabel) {
        setCoba((c) => c + 1);
        return salahTabel;
      }
      const lebih = spk ? null : lebihBatasKwitansi(nHps);
      if (lebih) return lebih;
      if (spk && nHps > nPagu) return `Total HPS ${rupiah(nHps)} melebihi pagu anggaran ${rupiah(nPagu)}`;
    }
    if (perlu(2) && penyedia.salah) return penyedia.salah;
    if (perlu(3) || (spk && perlu(4))) {
      const kosong = (h: string[]) => item.find((x, i) => !x.judul && !(Number(h[i]) > 0));
      const tanpaHarga = kosong(hargaTawar) ?? (spk && perlu(4) ? kosong(hargaNego) : undefined);
      if (tanpaHarga) return `Isi harga satuan ${tanpaHarga.uraian}`;
      if (nTawar > nHps) return `Total ${spk ? "penawaran" : "pembelian"} ${rupiah(nTawar)} melebihi HPS ${rupiah(nHps)}`;
      if (spk && perlu(4) && nNego > nTawar) return `Total negosiasi ${rupiah(nNego)} melebihi penawaran ${rupiah(nTawar)}`;
    }
    if (spk && perlu(3) && (!(Number(hari) >= 1) || Number(hari) > Number(jangka))) return `Waktu pelaksanaan yang ditawarkan 1–${jangka} hari kalender`;
    if (spk && perlu(4) && !memenuhi) return "Centang pernyataan bahwa penawaran memenuhi persyaratan";
    if (spk && perlu(7) && !dipaAda) return "Data KPA & DIPA tahun ini belum diisi, jadi dokumen pembayaran belum bisa disimpan. Pilih sampai tahap 6 dulu.";
    const tahun = tgl("nd").slice(0, 4);
    for (const d of dokumen) {
      if (!perlu(d.tahap)) continue;
      if (d.nomor !== "tanpa" && d.nomor !== "opsional" && nomor(d.kunci).length < 3) return `Isi nomor ${d.nama}`;
      if (nomor(d.kunci).length > (d.nomor === "opsional" ? 60 : 100)) return `Nomor ${d.nama} terlalu panjang`;
      if (d.sama) continue;
      if (!tgl(d.kunci)) return `Isi tanggal ${d.nama}`;
      if (tgl(d.kunci).slice(0, 4) !== tahun) return `Tanggal ${d.nama} harus pada tahun anggaran ${tahun}`;
      const acuan = (k: string) => dokumen.find((x) => x.kunci === k)?.nama ?? "";
      if (d.min && tgl(d.kunci) < tgl(d.min)) return `Tanggal ${d.nama} tidak boleh sebelum ${acuan(d.min)} (${tanggal(tgl(d.min))})`;
      if (d.maks && tgl(d.kunci) > tgl(d.maks)) return `Tanggal ${d.nama} melewati ${acuan(d.maks)} (${tanggal(tgl(d.maks))})`;
    }
    return null;
  };

  /** Kirim satu tahap lewat fungsi yang sama dengan form per tahapnya */
  const kirim = (t: number, id: string): Promise<HasilPaket> => {
    if (t === 1) {
      const nd = { pekerjaan: pekerjaan.trim(), unit, dana, ...isianMak.kirim, ndNomor: nomor("nd"), ndTanggal: tgl("nd"), ppn, item, ppkId };
      return spk
        ? store.simpanNdKontrak(null, { ...nd, kontrak: { kegiatan: kegiatan.trim(), jenis: jenis.trim(), pagu: nPagu, jangkaHari: Number(jangka), syarat: syarat.trim() } })
        : store.simpanNotaDinas(null, nd);
    }
    if (!spk) {
      if (t === 2) return store.simpanPesanan(id, { spNomor: nomor("sp"), spTanggal: tgl("sp"), batasHari: Number(batas), penyedia: penyedia.kirim, ppId });
      if (t === 3) return store.simpanPembelian(id, { notaTanggal: tgl("nota"), ppn: ppnBeli, harga: hargaTawar.map(Number) });
      return store.simpanKwitansi(id, {
        kwNomor: nomor("kw"),
        kwTanggal: tgl("kw"),
        bapNomor: nomor("bap"),
        bapTanggal: tgl("bap"),
        bastNomor: nomor("bast"),
        bastTanggal: tgl("bast"),
        centang,
      });
    }
    const isi: Record<number, () => Record<string, unknown>> = {
      2: () => ({
        dokNomor: nomor("dok"),
        dokTanggal: tgl("dok"),
        nomor: nomor("undangan"),
        tanggal: tgl("undangan"),
        masukTanggal: tgl("masuk"),
        masukJam: masukJam.trim(),
        bukaTanggal: tgl("bapp"),
        spkTanggal: tgl("spk"),
        berlakuHari: Number(berlaku),
        penyedia: penyedia.kirim,
        ppId,
      }),
      3: () => ({ nomor: nomor("penawaran"), tanggal: tgl("penawaran"), hari: Number(hari), harga: hargaTawar.map(Number) }),
      4: () => ({
        tanggal: tgl("bapp"),
        jam: bukaJam.trim(),
        bappNomor: nomor("bapp"),
        baepNomor: nomor("baep"),
        baktnNomor: nomor("baktn"),
        bahplNomor: nomor("bahpl"),
        ada,
        memenuhi,
        harga: hargaNego.map(Number),
      }),
      5: () => ({ nomor: nomor("spk"), tanggal: tgl("spk"), spNomor: nomor("sp"), spTanggal: tgl("sp") }),
      6: () => ({
        bapNomor: nomor("bap"),
        bapTanggal: tgl("bap"),
        centang,
        bastNomor: nomor("bast"),
        bastTanggal: tgl("bast"),
        bsthpNomor: nomor("bsthp"),
        bsthpTanggal: tgl("bsthp"),
      }),
      7: () => ({
        mohonNomor: nomor("mohon"),
        mohonTanggal: tgl("mohon"),
        kwNomor: nomor("kw"),
        kwTanggal: tgl("kw"),
        bapNomor: nomor("bayar"),
        bapTanggal: tgl("bayar"),
      }),
    };
    return store.simpanTahapKontrak(id, t, isi[t]());
  };

  const simpan = async () => {
    const pesan = periksa();
    if (pesan) return toast(pesan);
    let p = tersimpan;
    for (let t = selesaiTahap + 1; t <= sampai; t++) {
      setProses(t);
      const r = await kirim(t, p?.id ?? "");
      if (!r) return setProses(0); // pesan dari database sudah tampil; tahap sebelumnya tetap tersimpan
      p = r.paket;
      setTersimpan(p);
    }
    setProses(0);
    if (!p) return;
    toast(`${p.id} tersimpan · ${sampai === daftarTahap.length ? "menunggu validasi Pejabat Pengadaan & PPK" : `berikutnya ${daftarTahap[sampai].nama}`}`);
    onSelesai(p);
  };

  /* ---------- peringatan yang tidak menghalangi simpan ---------- */
  const nomorBelanja = nomor(spk ? "spk" : "kw");
  const kembar = nomorBelanja ? nomorKembar(nomorBelanja, belanja, semuaPaket, { paket: tersimpan?.id }) : null;
  const peringatan = [
    spk && nHps > 0 && nHps <= BATAS_KWITANSI && `Total HPS ${rupiah(nHps)} tidak lebih dari Rp50 juta: cukup memakai Kwitansi.`,
    spk && nHps > BATAS_SPK && `Total HPS ${rupiah(nHps)} di atas Rp200 juta: bentuk kontraknya surat perjanjian, bukan SPK. Pastikan sesuai ketentuan.`,
    isianMak.diFa && nHps > isianMak.diFa.sisa && `Total HPS melebihi sisa anggaran MAK di FA Detail (${rupiah(isianMak.diFa.sisa)}).`,
    kembar && `Nomor ${spk ? "SPK" : "kwitansi"} ini sudah dipakai ${kembar}. Periksa agar tidak tercatat dua kali.`,
    !spk && sampai >= 3 && Number(batas) > 0 && tgl("nota") > tambahHari(tgl("sp"), Number(batas)) && `Tanggal nota melewati batas Surat Pesanan (${tanggal(tambahHari(tgl("sp"), Number(batas)))}).`,
    !spk && sampai >= 4 && (tgl("kw") < tgl("bap") || tgl("kw") < tgl("bast")) && "Tanggal kwitansi lebih awal dari BAP/BAST. Biasanya sama atau setelah BAST.",
    spk && sampai >= 6 && tgl("bast") > tgl(SELESAI) && `BAST melewati batas penyelesaian (${tanggal(tgl(SELESAI))}); ada denda keterlambatan 1‰ per hari.`,
  ].filter(Boolean) as string[];

  const pejabat = (peran: Peran | string, id: string, xs: { id: string; nama: string }[], pilih: (id: string) => void) => (
    <Field label={`${peran} penanda tangan`}>
      <select value={id} onChange={(e) => pilih(e.target.value)}>
        <option value="">Pilih {peran}</option>
        {xs.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nama}
          </option>
        ))}
      </select>
      {xs.length === 0 && <small className="isian-catatan">Belum ada akun {peran} aktif. Tambahkan di modul Pengguna.</small>}
    </Field>
  );
  const hariIsian = (label: string, value: string, ganti: (v: string) => void) => (
    <Field label={label}>
      <input inputMode="numeric" className="num" value={value} onChange={(e) => ganti(e.target.value.replace(/\D/g, "").slice(0, 3))} />
    </Field>
  );
  const terkunci = (t: number) => selesaiTahap >= t;

  return (
    <Modal
      lebar="tabel"
      jaga={terisi.length > 0 || !!pekerjaan}
      title="Isian Cepat"
      description="Untuk paket yang dokumennya sudah ada dan tinggal dicatat. Semua tahap disimpan sekaligus, lalu tetap divalidasi Pejabat Pengadaan & PPK."
      submitLabel={tersimpan ? "Lanjutkan Simpan" : `Simpan ${spk ? "SPK" : "Kwitansi"}`}
      onSubmit={simpan}
      onClose={onClose}
    >
      <div className="full seg seg-dua" role="group" aria-label="Jenis dokumen">
        {(["Kwitansi", "Kontrak"] as Alur[]).map((a) => (
          <button
            key={a}
            type="button"
            className={a === alur ? "on" : ""}
            aria-pressed={a === alur}
            disabled={!!tersimpan}
            onClick={() => gantiAlur(a)}
          >
            {a === "Kwitansi" ? "Kwitansi (sampai Rp50 juta)" : "SPK (di atas Rp50 juta)"}
          </button>
        ))}
      </div>
      {tersimpan && (
        <p className="full unggah-galat" role="status">
          <Icon name="info" />
          <span>
            Tersimpan sebagai {tersimpan.id} sampai tahap {selesaiTahap} ({daftarTahap[selesaiTahap - 1].nama}). Perbaiki isian yang belum tersimpan, lalu klik Lanjutkan Simpan.
          </span>
        </p>
      )}

      <Field label="Dokumen yang dicatat sampai tahap" full>
        <select value={sampai} onChange={(e) => setSampai(Number(e.target.value))}>
          {daftarTahap.map((t) => (
            <option key={t.tahap} value={t.tahap} disabled={t.tahap <= selesaiTahap}>
              {t.tahap}. {t.nama}
              {t.tahap === daftarTahap.length ? " (lengkap)" : ""}
            </option>
          ))}
        </select>
        {sampai < daftarTahap.length && <small className="isian-catatan">Tahap sisanya dilanjutkan dari papan alur di menu Belanja.</small>}
      </Field>

      <fieldset className="full bagian" disabled={terkunci(1)}>
        <legend>Paket pekerjaan</legend>
        <Field label="Nama pekerjaan" full>
          <input value={pekerjaan} onChange={(e) => setPekerjaan(e.target.value)} placeholder="mis. Belanja Kebutuhan Sosialisasi Penawaran Kerjasama Yaitu Cinderamata" />
        </Field>
        {spk && (
          <>
            <Field label="Nama kegiatan" full>
              <input value={kegiatan} onChange={(e) => setKegiatan(e.target.value)} />
              <small className="isian-catatan">Mengikuti nama pekerjaan; ubah bila berbeda. Dicetak di Nota Dinas.</small>
            </Field>
            <Field label="Jenis pengadaan">
              <input value={jenis} onChange={(e) => setJenis(e.target.value)} placeholder="mis. Belanja Bahan" />
            </Field>
            <Field label="Nilai pagu anggaran (Rp)">
              <InputRupiah value={pagu} onChange={setPagu} />
            </Field>
            {hariIsian("Jangka waktu pelaksanaan (hari kalender)", jangka, setJangka)}
            <Field label="Bidang/sub bidang penyedia">
              <input value={syarat} onChange={(e) => setSyarat(e.target.value)} placeholder="mis. Perlengkapan Rumah Tangga Lainnya" />
            </Field>
          </>
        )}
        <Field label="Unit kerja pengguna">
          <Combobox value={unit} onChange={setUnit} opsi={opsiUnit} placeholder="Pilih unit kerja" />
        </Field>
        <Field label="Sumber dana">
          <Combobox value={dana} onChange={gantiDana} opsi={opsiDana} placeholder="Pilih RM atau BLU" />
        </Field>
        <IsianMak isian={isianMak} dana={dana} info={makTahun} />
        {pejabat(danaSah ? PERAN_PPK[dana as Dana] : "PPK", ppkId, daftarPpk, setPpk)}
      </fieldset>

      <fieldset className="full bagian" disabled={terkunci(1)}>
        <legend>Barang/jasa &amp; HPS</legend>
        <TabelHps nilai={barang} onChange={setBarang} ppn={ppn} onPpn={setPpn} coba={coba} onInfo={toast} />
        {!spk && nHps > BATAS_KWITANSI && (
          <p className="full unggah-galat" role="status">
            <Icon name="info" />
            <span>
              {lebihBatasKwitansi(nHps)}{" "}
              <button type="button" className="tautan" onClick={() => gantiAlur("Kontrak")}>
                Pindah ke SPK
              </button>{" "}
              (isian yang sudah ada tetap).
            </span>
          </p>
        )}
      </fieldset>

      {sampai >= 2 && (
        <fieldset className="full bagian" disabled={terkunci(2)}>
          <legend>{spk ? "Penyedia & jadwal pengadaan" : "Penyedia"}</legend>
          <IsianPenyedia isian={penyedia} />
          {pejabat(danaSah ? peranPp(dana) : "Pejabat Pengadaan", ppId, daftarPp, setPp)}
          {spk ? (
            <>
              {hariIsian("Masa berlaku penawaran (hari)", berlaku, setBerlaku)}
              <Field label="Jam pemasukan penawaran">
                <input value={masukJam} onChange={(e) => setMasukJam(e.target.value)} placeholder="09.00 - 15.00" />
              </Field>
            </>
          ) : (
            hariIsian("Dilaksanakan paling lambat (hari)", batas, setBatas)
          )}
        </fieldset>
      )}

      {sampai >= 3 && (
        <fieldset className="full bagian" disabled={terkunci(3)}>
          <legend>{spk ? "Harga penawaran" : "Harga pembelian"}</legend>
          <label className="full cek-baris">
            <input type="checkbox" checked={samaHps} onChange={(e) => setSamaHps(e.target.checked)} />
            {spk ? "Harga penawaran sama dengan harga HPS" : "Harga pembelian sama dengan harga HPS"}
          </label>
          {spk && hariIsian("Waktu pelaksanaan ditawarkan (hari)", hari, setHari)}
          {!samaHps &&
            (tabelSah ? (
              <TabelBeli
                item={item}
                harga={hargaTawar}
                onHarga={(h) => setPetaTawar(simpanPeta(h))}
                ppn={ppnBeli}
                onPpn={spk ? undefined : setPpnBeli}
                totalHps={nHps}
                onInfo={toast}
                {...(spk ? { judul: "Harga satuan sesuai surat penawaran", labelTotal: "TOTAL PENAWARAN", petunjuk: "sesuai surat penawaran (bawaan: harga HPS)" } : {})}
              />
            ) : (
              <p className="full isian-catatan">Lengkapi dulu tabel barang/jasa &amp; HPS di atas.</p>
            ))}
        </fieldset>
      )}

      {spk && sampai >= 4 && (
        <fieldset className="full bagian" disabled={terkunci(4)}>
          <legend>Evaluasi &amp; negosiasi</legend>
          <Field label="Jam pembukaan (WITA)">
            <input value={bukaJam} onChange={(e) => setBukaJam(e.target.value)} placeholder="13.00" />
          </Field>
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
          <label className="full cek-baris">
            <input type="checkbox" checked={samaTawar} onChange={(e) => setSamaTawar(e.target.checked)} />
            Harga hasil negosiasi sama dengan harga penawaran
          </label>
          {!samaTawar &&
            (tabelSah ? (
              <TabelBeli
                item={item}
                harga={hargaNego}
                onHarga={(h) => setPetaNego(simpanPeta(h))}
                ppn={ppn}
                totalHps={nTawar}
                onInfo={toast}
                judul="Harga satuan hasil klarifikasi & negosiasi"
                acuan={{ label: "Penawaran (Rp)", harga: hargaTawar.map(Number), nama: "penawaran" }}
                labelTotal="TOTAL NEGOSIASI"
                labelBanding="TOTAL PENAWARAN"
                petunjuk="hasil negosiasi (bawaan: harga penawaran)"
              />
            ) : (
              <p className="full isian-catatan">Lengkapi dulu tabel barang/jasa &amp; HPS di atas.</p>
            ))}
        </fieldset>
      )}

      <fieldset className="full bagian">
        <legend>Nomor &amp; tanggal dokumen</legend>
        <p className="full isian-catatan">Tanggal terisi mengikuti dokumen sebelumnya; ubah sesuai dokumen aslinya.</p>
        <div className="full tw stack">
          <table className="tabel-nomor">
            <thead>
              <tr>
                <th>Dokumen</th>
                <th>Nomor</th>
                <th>Tanggal</th>
              </tr>
            </thead>
            <tbody>
              {dokumen.map((d) => {
                const kunci = terkunci(d.tahap);
                return (
                  <tr key={d.kunci} className={kunci ? "terkunci" : undefined}>
                    <td className="main">
                      <b>{d.nama}</b>
                      <small>
                        Tahap {d.tahap}
                        {kunci ? " · tersimpan" : ""}
                      </small>
                    </td>
                    <td data-label="Nomor">
                      {d.nomor === "tanpa" ? (
                        <span className="note">Tanpa nomor</span>
                      ) : d.nomor === "bebas" || d.nomor === "opsional" ? (
                        <input
                          className="mono"
                          value={bebas[d.kunci] ?? ""}
                          onChange={(e) => setBebas((x) => ({ ...x, [d.kunci]: e.target.value }))}
                          placeholder={d.contoh}
                          aria-label={`Nomor ${d.nama}`}
                          disabled={kunci}
                          spellCheck={false}
                        />
                      ) : (
                        <InputNomor
                          ringkas
                          label={`Nomor ${d.nama}`}
                          jenis={d.nomor}
                          dana={dana}
                          tanggal={tgl(d.kunci)}
                          nilai={nilaiPola(d)}
                          onChange={(n) => setPola((x) => ({ ...x, [d.kunci]: n }))}
                          disabled={kunci}
                        />
                      )}
                    </td>
                    <td data-label="Tanggal">
                      {d.sama ? (
                        <span className="note">Sama dengan BA Pembukaan</span>
                      ) : (
                        <input
                          type="date"
                          value={tgl(d.kunci)}
                          min={d.min ? tgl(d.min) : undefined}
                          max={d.maks ? tgl(d.maks) : undefined}
                          onChange={(e) => setTglIsi((x) => ({ ...x, [d.kunci]: e.target.value }))}
                          aria-label={`Tanggal ${d.nama}`}
                          disabled={kunci}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sampai >= (spk ? 6 : 4) && (
          <label className="full cek-baris">
            <input type="checkbox" checked={centang} onChange={(e) => setCentang(e.target.checked)} />
            Beri tanda √ pada kolom Memenuhi di lampiran BA Pemeriksaan
          </label>
        )}
      </fieldset>

      {spk && sampai >= 7 && !dipaAda && (
        <p className="full unggah-galat">Data KPA &amp; DIPA tahun ini belum diisi, jadi tahap Dokumen Pembayaran belum bisa disimpan. Administrator mengisinya di Referensi → KPA &amp; DIPA.</p>
      )}
      {peringatan.map((x) => (
        <p key={x} className="full peringatan-isian">
          {x}
        </p>
      ))}
      {tabelSah && (
        <div className="full ringkas">
          <div>
            <span>Total HPS</span>
            <b>{rupiah(nHps)}</b>
          </div>
          {sampai >= 3 && (
            <div className={spk && sampai >= 4 ? undefined : "total"}>
              <span>{spk ? "Total penawaran" : "Nilai kwitansi"}</span>
              <b>{rupiah(nTawar)}</b>
            </div>
          )}
          {spk && sampai >= 4 && (
            <div className="total">
              <span>Nilai SPK</span>
              <b>{rupiah(nNego)}</b>
            </div>
          )}
        </div>
      )}
      <p className="full isian-catatan" role="status" aria-live="polite">
        {proses > 0 ? `Menyimpan tahap ${proses} dari ${sampai}…` : ""}
      </p>
    </Modal>
  );
}
