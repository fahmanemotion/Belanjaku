"use client";

/**
 * Menu Pajak setelah divalidasi: dua tabel per sumber dana dari kegiatan yang sama, keduanya hanya untuk dilihat.
 *  - Riwayat Pajak: semua kegiatan yang pajaknya sudah divalidasi (termasuk yang tidak dipotong), dengan nilai bruto, pajak, netto, dan posisinya.
 *  - Rekap Pajak: catatan bendahara untuk membayar pajak. Hanya yang dipotong, tanpa bruto & netto. Mencentang hanya menjumlahkan pajaknya
 *    per jenis (PPN, PPh 21, …); tidak ada yang disimpan.
 * Kegiatan masuk ke sini dan ke Pencairan begitu divalidasi, tanpa langkah bayar (keputusan user, v128). Rekap pembayaran v126 (tabel
 * rekap_pajak di database) tidak dipakai lagi.
 */
import { useState } from "react";
import Icon from "@/components/Icon";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import { useStore } from "@/components/StoreProvider";
import { Badge, DiTabelLain, EmptyRow, Paginasi, Saring, SearchBox, Status, TONE_BELANJA, useHalaman, type Tone } from "@/components/ui";
import { JENIS_DOKUMEN, type Dana } from "@/lib/data";
import { rupiah, tanggalJam } from "@/lib/format";
import { JENIS_PPH, labelPph, namaPph, persen, type HasilPajak } from "@/lib/pajak";
import { NAMA_POSISI } from "@/lib/pengadaan";
import type { JenisDokumen, Kegiatan } from "@/lib/types";

/** Satu kegiatan beserta hitungan pajaknya */
export interface Baris {
  k: Kegiatan;
  h: HasilPajak;
}
export interface IsiTabel {
  baris: Baris[];
  /** tabel sumber dana lain, untuk ajakan pindah saat mencari */
  barisLain: Baris[];
  cocokCari: (q: string) => (k: Kegiatan) => boolean;
}

export const jumlahBaris = (xs: Baris[], f: (b: Baris) => number) => xs.reduce((s, b) => s + f(b), 0);
export const bruto = (xs: Baris[]) => jumlahBaris(xs, (b) => b.k.nilai);
export const pajakBaris = (xs: Baris[]) => jumlahBaris(xs, (b) => b.h.pajak);
/** Total PPN dan tiap jenis PPh; yang nol tidak disebut */
const perJenisPajak = (xs: Baris[]) =>
  [
    { nama: "PPN", nilai: jumlahBaris(xs, (b) => b.h.ppn) },
    ...JENIS_PPH.map((j) => ({ nama: namaPph(j), nilai: jumlahBaris(xs.filter((b) => b.h.pphJenis === j), (b) => b.h.pph) })),
  ].filter((x) => x.nilai > 0);
export const JENIS_BERPAJAK = JENIS_DOKUMEN.filter((j) => j.value !== "Perjadin");

const CARA: Record<HasilPajak["cara"], { nama: string; tone: Tone }> = {
  aturan: { nama: "Aturan", tone: "" },
  manual: { nama: "Manual", tone: "i" },
  belum: { nama: "Belum diisi", tone: "w" },
};

/** Jumlah pajak satu kegiatan beserta rincian PPN & PPh-nya; `tetap` = sudah divalidasi, cara menghitungnya tidak ditampilkan lagi */
export function RincianPajak({ h, tetap = false }: { h: HasilPajak; tetap?: boolean }) {
  return (
    <span className="rincian-pajak">
      <b>{rupiah(h.pajak)}</b>
      {h.ppnPersen > 0 && (
        <small>
          PPN {persen(h.ppnPersen)} · {rupiah(h.ppn)}
        </small>
      )}
      {h.pphJenis !== "" && h.cara !== "belum" && (
        <small>
          {labelPph(h)} · {rupiah(h.pph)}
        </small>
      )}
      {!tetap && (
        <>
          <span title={h.catatan}>
            <Badge tone={CARA[h.cara].tone}>{CARA[h.cara].nama}</Badge>
          </span>
          {h.catatan && <small className="pajak-catatan">{h.catatan}</small>}
          {h.periksa && <small className="teks-peringatan">Nilai kegiatan berubah, periksa lagi PPh-nya</small>}
        </>
      )}
    </span>
  );
}

type FilterPajak = "Semua" | "PPN" | "PPh 21" | "PPh 22" | "PPh 23" | "PPh 4(2)" | "nihil";
const PILIHAN_PAJAK: { value: FilterPajak; label: string }[] = [
  { value: "Semua", label: "Semua jenis pajak" },
  { value: "PPN", label: "PPN" },
  { value: "PPh 21", label: "PPh 21" },
  { value: "PPh 22", label: "PPh 22" },
  { value: "PPh 23", label: "PPh 23" },
  { value: "PPh 4(2)", label: "PPh Final" },
  { value: "nihil", label: "Tidak dipotong" },
];
const cocokPajak = (h: HasilPajak, p: FilterPajak) =>
  // PPh 21 menaungi tiga kategorinya (PNS, Non PNS, Luar Negeri)
  p === "Semua" ? true : p === "nihil" ? h.pajak === 0 : p === "PPN" ? h.ppn > 0 : h.pph > 0 && h.pphJenis.startsWith(p);

/** `catatan` = Rekap Pajak (catatan bendahara); selain itu Riwayat Pajak */
export function TabelPajak({ baris, barisLain, cocokCari, catatan = false }: IsiTabel & { catatan?: boolean }) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, infoPengguna } = useStore();
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [pajak, setPajak] = useState<FilterPajak>("Semua");
  const [cari, setCari] = useState("");
  const [dipilih, setDipilih] = useState<string[]>([]);
  const nama = catatan ? "Rekap Pajak" : "Riwayat Pajak";
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const cocok = ({ k, h }: Baris) => (jenis === "Semua" || k.jenisDokumen === jenis) && cocokPajak(h, pajak) && cocokCari(cari.trim().toLowerCase())(k);
  const tampil = baris.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = jenis !== "Semua" || pajak !== "Semua" || cari !== "";
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  /** kolom sebelum angka: Uraian s.d. Akun */
  const depan = kolomKegiatan(true) - 1 + (catatan ? 1 : 0);
  const terpilih = baris.filter((b) => dipilih.includes(b.k.id));
  const pilih = new Set(terpilih.map((b) => b.k.id));
  const semuaHal = hal.tampil.length > 0 && hal.tampil.every((b) => pilih.has(b.k.id));
  const toggle = (id: string) => setDipilih((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const toggleHal = () => setDipilih((xs) => (semuaHal ? xs.filter((x) => !hal.tampil.some((b) => b.k.id === x)) : [...new Set([...xs, ...hal.tampil.map((b) => b.k.id)])]));
  /** yang dijumlahkan di bar bawah: yang dicentang, atau semua yang tampil bila belum ada yang dicentang */
  const dijumlah = terpilih.length ? terpilih : tampil;

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`${nama} ${dana}`}>
      <div className="ph">
        <div>
          <h3>
            {nama} {dana}
          </h3>
          <p className="sub">
            {tampil.length} kegiatan · pajak {rupiah(pajakBaris(tampil))}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<JenisDokumen | "Semua">
            label="Jenis dokumen"
            value={jenis}
            onChange={saring(setJenis)}
            opsi={[
              { value: "Semua", label: "Semua jenis dokumen" },
              ...JENIS_BERPAJAK.map((j) => ({ value: j.value, label: `${j.value} · ${baris.filter((b) => b.k.jenisDokumen === j.value).length}` })),
            ]}
          />
          <Saring<FilterPajak>
            label="Jenis pajak"
            value={pajak}
            onChange={saring(setPajak)}
            opsi={PILIHAN_PAJAK.filter((o) => !catatan || o.value !== "nihil").map((o) => ({
              value: o.value,
              label: o.value === "Semua" ? o.label : `${o.label} · ${baris.filter((b) => cocokPajak(b.h, o.value)).length}`,
            }))}
          />
          <SearchBox id={catatan ? "rekap-pajak-cari" : "riwayat-pajak-cari"} value={cari} onChange={saring(setCari)} placeholder="Cari uraian, nomor, penyedia" />
          {adaFilter && (
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                setJenis("Semua");
                setPajak("Semua");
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
      <DiTabelLain jumlah={adaFilter ? barisLain.filter(cocok).length : 0} dana={lain} satuan="kegiatan" onBuka={() => pilihDana(lain)} />
      <div className="tw stack">
        <table className={`tabel-kegiatan tabel-pajak ${catatan ? "tabel-pilih" : ""}`}>
          <thead>
            <tr>
              {catatan && (
                <th className="pick">
                  <input
                    type="checkbox"
                    aria-label="Jumlahkan semua kegiatan di halaman ini"
                    checked={semuaHal}
                    ref={(el) => {
                      if (el) el.indeterminate = !semuaHal && hal.tampil.some((b) => pilih.has(b.k.id));
                    }}
                    onChange={toggleHal}
                    disabled={hal.tampil.length === 0}
                  />
                </th>
              )}
              <KepalaKegiatan tanpaDana tanpaNilai={catatan} nilai="Nilai Bruto" />
              <th className="r">Pajak</th>
              {!catatan && <th className="r">Total Netto</th>}
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 ? (
              <EmptyRow cols={depan + (catatan ? 2 : 4)}>
                {adaFilter
                  ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.`
                  : `Belum ada ${catatan ? "kegiatan yang dipotong pajaknya" : "pajak yang divalidasi"} di ${dana} TA ${tahun}. Kegiatan masuk ke sini setelah pajaknya divalidasi di Daftar Kegiatan.`}
              </EmptyRow>
            ) : (
              hal.tampil.map(({ k, h }) => (
                <tr key={k.id} className={pilih.has(k.id) ? "dipilih" : undefined}>
                  {catatan && (
                    <td className="pick">
                      <input type="checkbox" checked={pilih.has(k.id)} onChange={() => toggle(k.id)} aria-label={`Jumlahkan pajak ${k.id} ${k.uraian}`} />
                    </td>
                  )}
                  <SelKegiatan k={k} tanpaDana tanpaNilai={catatan} />
                  <td className="r num" data-label="Pajak">
                    <span className="rincian-pajak">
                      <RincianPajak h={h} tetap />
                      {!catatan && k.pajak && (
                        <small className="pajak-catatan">
                          Divalidasi {infoPengguna(k.pajak.oleh).nama}, {tanggalJam(k.pajak.pada)}
                        </small>
                      )}
                      {catatan && <TandaPerubahan k={k} />}
                    </span>
                  </td>
                  {!catatan && (
                    <td className="r num" data-label="Total Netto">
                      <span className="rincian-pajak">
                        <b>{rupiah(h.netto)}</b>
                        <Status tone={TONE_BELANJA[k.status]}>{NAMA_POSISI[k.status]}</Status>
                        <TandaPerubahan k={k} />
                      </span>
                    </td>
                  )}
                  <td className="full sel-aksi">
                    <div className="aksi-baris">
                      <div className="ikon-aksi">
                        <TombolPerubahan k={k} />
                      </div>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {tampil.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={depan}>Total {tampil.length} kegiatan</td>
                {!catatan && <td className="r num">{rupiah(bruto(tampil))}</td>}
                <td className="r num">{rupiah(pajakBaris(tampil))}</td>
                {!catatan && <td className="r num">{rupiah(bruto(tampil) - pajakBaris(tampil))}</td>}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {catatan && dijumlah.length > 0 && (
        <div className={`pickbar ${terpilih.length ? "aktif" : ""}`} role="group" aria-label="Jumlah pajak untuk dibayar">
          <div>
            <b>
              {terpilih.length ? `${terpilih.length} kegiatan ${dana} dicentang` : `Semua ${tampil.length} kegiatan ${dana}`} · pajak {rupiah(pajakBaris(dijumlah))}
            </b>
            <span className="num">
              {perJenisPajak(dijumlah)
                .map((x) => `${x.nama} ${rupiah(x.nilai)}`)
                .join(" · ")}
            </span>
          </div>
          {terpilih.length > 0 && (
            <div className="tbar">
              <button type="button" className="btn soft sm" onClick={() => setDipilih([])}>
                Hapus centang
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
