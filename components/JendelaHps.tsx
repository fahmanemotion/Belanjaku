"use client";

/**
 * Jendela HPS satu kegiatan (menu Belanja, dari baris yang disimpan tanpa HPS).
 * Berkas yang dipilih langsung dibaca; tabelnya bisa diperiksa dan diperbaiki sebelum dipakai. Harga pembelian, penawaran, dan
 * negosiasi sama dengan HPS kecuali tandanya dilepas di sini.
 */
import { useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { TabelBeli, TabelHps, barisKosong, barisTerisi, itemDariBaris, pesanBarang, salahBarang, type BarisBarang } from "@/components/TabelBarang";
import { Modal } from "@/components/ui";
import { TERIMA_HPS } from "@/lib/bacaHps";
import type { Dana } from "@/lib/data";
import { rupiah } from "@/lib/format";
import { banyakBarang, lebihBatasSpk } from "@/lib/pengadaan";
import { periksaHarga, perluSpk, totalBaris, type HargaBaris } from "@/lib/satuBaris";
import type { Paket } from "@/lib/types";

/** Harga per kunci baris barang, sehingga tidak tertukar saat baris disisipkan atau dihapus; null = sama dengan acuannya */
type PetaHarga = Record<number, string>;
export interface IsiHps {
  barang: BarisBarang[];
  ppn: boolean;
  ppnBeli: boolean | null;
  tawar: PetaHarga | null;
  nego: PetaHarga | null;
}
const hpsKosong = (): IsiHps => ({ barang: [barisKosong(), barisKosong(), barisKosong()], ppn: true, ppnBeli: null, tawar: null, nego: null });

/** Isi jendela → barang & harga tiap tahap; null bila tabelnya belum benar */
export function hargaDariHps(isi: IsiHps): HargaBaris | null {
  const terisi = isi.barang.filter(barisTerisi);
  if (!terisi.some((b) => !b.judul) || terisi.some((b) => salahBarang(b).length > 0)) return null;
  const hps = terisi.map((b) => (b.judul ? "0" : b.harga));
  const tawar = terisi.map((b, i) => isi.tawar?.[b.kunci] ?? hps[i]);
  const nego = terisi.map((b, i) => isi.nego?.[b.kunci] ?? tawar[i]);
  return { item: itemDariBaris(isi.barang), ppn: isi.ppn, ppnBeli: isi.tawar ? (isi.ppnBeli ?? isi.ppn) : isi.ppn, tawar: tawar.map(Number), nego: nego.map(Number) };
}

/** "12 barang/jasa" untuk ringkasan di baris */
export const banyakHps = (isi: IsiHps) => banyakBarang(isi.barang.filter(barisTerisi));

/** Tombol pilih berkas HPS */
export function TombolHps({ onPilih, label = "Upload HPS", nama, kelas = "soft" }: { onPilih: (file: File) => void; label?: string; /** nama kegiatan, untuk pembaca layar */ nama?: string; kelas?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={TERIMA_HPS}
        hidden
        aria-label={nama ? `Berkas HPS ${nama}` : "Berkas HPS"}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // berkas yang sama bisa dipilih lagi
          if (f) onPilih(f);
        }}
      />
      <button type="button" className={`btn ${kelas} sm`} onClick={() => ref.current?.click()} title="Berkas Excel (.xlsx) atau PDF cetakan Excel">
        <Icon name="upload" />
        {label}
      </button>
    </>
  );
}

export default function JendelaHps({
  judul,
  alur,
  dana,
  pagu = "",
  awal,
  berkas,
  label,
  onSimpan,
  onClose,
}: {
  /** nama kegiatan */
  judul: string;
  alur: Paket["alur"];
  dana: Dana;
  /** pagu SPK (digit); kosong = sama dengan total HPS */
  pagu?: string;
  awal?: IsiHps | null;
  /** berkas yang baru dipilih: langsung dibaca saat jendela terbuka */
  berkas?: File;
  label: string;
  onSimpan: (isi: IsiHps, harga: HargaBaris) => void | Promise<void>;
  onClose: () => void;
}) {
  const { toast } = useStore();
  const [isi, setIsi] = useState<IsiHps>(() => awal ?? hpsKosong());
  const [coba, setCoba] = useState(0);
  const ubah = (x: Partial<IsiHps>) => setIsi((v) => ({ ...v, ...x }));
  const spk = alur === "Kontrak";
  const harga = hargaDariHps(isi);
  const n = harga && totalBaris(alur, harga);
  const lebihSpk = n ? lebihBatasSpk(dana, n.hps) : null;
  const terisi = isi.barang.filter(barisTerisi);
  const peta = (h: string[]): PetaHarga => Object.fromEntries(terisi.map((b, i) => [b.kunci, h[i]]));
  /** harga yang tampil di tabel: teks yang sedang diketik (mis. "12."), atau harga acuannya */
  const teksHarga = (p: PetaHarga, acuan: number[]) => terisi.map((b, i) => p[b.kunci] ?? String(acuan[i]));

  const simpan = async () => {
    const salah = pesanBarang(isi.barang);
    if (salah || !harga) {
      setCoba((c) => c + 1);
      return toast(salah ?? "Periksa lagi tabel HPS");
    }
    // Kwitansi di atas Rp50 juta diteruskan: pemanggilnya yang memindahkan barisnya ke SPK atau menolaknya. Di atas batas SPK selalu ditolak
    const lain = lebihSpk ?? (perluSpk(alur, harga) ? null : periksaHarga({ alur, dana, pagu }, harga));
    if (lain) return toast(lain);
    await onSimpan(isi, harga);
  };

  return (
    <Modal
      lebar="tabel"
      jaga={terisi.length > 0}
      title={judul.trim() ? `HPS ${judul.trim()}` : "HPS"}
      description="Upload berkas Excel atau PDF, lalu periksa hasilnya. Jumlah, PPN, dan total dihitung aplikasi."
      submitLabel={label}
      onSubmit={simpan}
      onClose={onClose}
    >
      <TabelHps nilai={isi.barang} onChange={(barang) => ubah({ barang })} ppn={isi.ppn} onPpn={(ppn) => ubah({ ppn })} coba={coba} onInfo={toast} berkasAwal={berkas} />
      {harga && n && (lebihSpk || perluSpk(alur, harga)) && (
        <p className="full unggah-galat" role="status">
          <Icon name="info" />
          <span>{lebihSpk ?? `Total HPS ${rupiah(n.hps)} di atas Rp50 juta, jadi kegiatan ini memakai SPK, bukan Kwitansi.`}</span>
        </p>
      )}
      <label className="full cek-baris">
        <input
          type="checkbox"
          checked={!isi.tawar}
          disabled={!harga}
          onChange={(e) => ubah(e.target.checked ? { tawar: null, ppnBeli: null } : { tawar: harga ? peta(harga.tawar.map(String)) : null })}
        />
        {spk ? "Harga penawaran sama dengan HPS" : "Harga pembelian sama dengan HPS"}
      </label>
      {isi.tawar && harga && n && (
        <TabelBeli
          item={harga.item}
          harga={teksHarga(isi.tawar, harga.tawar)}
          onHarga={(h) => ubah({ tawar: peta(h) })}
          ppn={spk ? isi.ppn : harga.ppnBeli}
          onPpn={spk ? undefined : (ppnBeli) => ubah({ ppnBeli })}
          totalHps={n.hps}
          onInfo={toast}
          {...(spk ? { judul: "Harga satuan sesuai surat penawaran", labelTotal: "TOTAL PENAWARAN", petunjuk: "sesuai surat penawaran (bawaan: harga HPS)" } : {})}
        />
      )}
      {spk && (
        <label className="full cek-baris">
          <input
            type="checkbox"
            checked={!isi.nego}
            disabled={!harga}
            onChange={(e) => ubah({ nego: e.target.checked || !harga ? null : peta(harga.nego.map(String)) })}
          />
          Harga hasil negosiasi sama dengan harga penawaran
        </label>
      )}
      {spk && isi.nego && harga && n && (
        <TabelBeli
          item={harga.item}
          harga={teksHarga(isi.nego, harga.nego)}
          onHarga={(h) => ubah({ nego: peta(h) })}
          ppn={isi.ppn}
          totalHps={n.tawar}
          onInfo={toast}
          judul="Harga satuan hasil klarifikasi & negosiasi"
          acuan={{ label: "Penawaran (Rp)", harga: harga.tawar, nama: "penawaran" }}
          labelTotal="TOTAL NEGOSIASI"
          labelBanding="TOTAL PENAWARAN"
          petunjuk="hasil negosiasi (bawaan: harga penawaran)"
        />
      )}
      {n && (
        <div className="full ringkas">
          <div>
            <span>Total HPS</span>
            <b>{rupiah(n.hps)}</b>
          </div>
          <div className="total">
            <span>{spk ? "Nilai SPK" : "Nilai kwitansi"}</span>
            <b>{rupiah(n.akhir)}</b>
          </div>
        </div>
      )}
    </Modal>
  );
}
