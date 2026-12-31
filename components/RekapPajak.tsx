"use client";

/**
 * Menu Pajak setelah divalidasi: dua tabel per sumber dana dari kegiatan yang sama.
 *  - Riwayat Pajak: semua kegiatan yang pajaknya sudah divalidasi (termasuk yang tidak dipotong), dengan nilai bruto, pajak, netto, dan posisinya.
 *  - Rekap Pajak: catatan bendahara, pajak mana yang sudah dan belum dibayar. Hanya yang dipotong, tanpa bruto & netto. Yang belum dibayar
 *    dicentang lalu "Bayar Pajak": hasilnya satu rekap (PJK-2026-0001) dengan tanggal bayar; No. billing / NTPN boleh menyusul.
 * Bayar hanya penanda (keputusan user, v129): tidak menahan Pencairan maupun Pengesahan. Database (buat_rekap_pajak, ubah_rekap_pajak) menghitung
 * ulang pajaknya dan memeriksa aturan yang sama; kegiatan keluar dari rekapnya bila tahap Pajak dibuka lewat pengajuan perubahan.
 */
import { useState } from "react";
import Icon from "@/components/Icon";
import { PesanGanda } from "@/components/IsianDokumen";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import { useStore } from "@/components/StoreProvider";
import { Badge, DiTabelLain, EmptyRow, Field, Modal, Paginasi, Saring, SearchBox, Status, TONE_BELANJA, useHalaman, type Tone } from "@/components/ui";
import { JENIS_DOKUMEN, NAMA_BULAN, type Dana } from "@/lib/data";
import { hariIni, rupiah, tanggal, tanggalJam } from "@/lib/format";
import { JENIS_PPH, labelPph, namaPph, persen, type HasilPajak } from "@/lib/pajak";
import { NAMA_POSISI, referensiGanda } from "@/lib/pengadaan";
import type { JenisDokumen, Kegiatan, RekapPajak } from "@/lib/types";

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

/** "Semua", "belum", "sudah", atau nomor satu rekap (PJK-…) */
const cocokBayar = (k: Kegiatan, s: string) => (s === "Semua" ? true : s === "belum" ? !k.bayarPajak : s === "sudah" ? !!k.bayarPajak : k.bayarPajak?.nomor === s);
/** Bulan pajaknya divalidasi (YYYY-MM), yaitu saat pajaknya dipotong */
const bulanPajak = (k: Kegiatan) => (k.pajak?.pada ?? k.tanggal).slice(0, 7);
const namaBulan = (b: string) => `${NAMA_BULAN[Number(b.slice(5)) - 1]} ${b.slice(0, 4)}`;

/** `catatan` = Rekap Pajak (catatan bendahara); selain itu Riwayat Pajak */
export function TabelPajak({ baris: semua, barisLain, cocokCari, catatan = false }: IsiTabel & { catatan?: boolean }) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, infoPengguna, rekapPajak, boleh } = useStore();
  const bisa = catatan && boleh("pajak.kelola");
  /** Rekap Pajak: yang belum dibayar di atas */
  const baris = catatan ? [...semua.filter((b) => !b.k.bayarPajak), ...semua.filter((b) => b.k.bayarPajak)] : semua;
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [pajak, setPajak] = useState<FilterPajak>("Semua");
  const [bayar, setBayar] = useState("Semua");
  const [bulan, setBulan] = useState("Semua");
  const [cari, setCari] = useState("");
  const [dibayar, setDibayar] = useState<Baris[] | null>(null);
  /** nomor rekap yang data bayarnya sedang diubah */
  const [diubah, setDiubah] = useState<string | null>(null);
  const [dipilih, setDipilih] = useState<string[]>([]);
  const nama = catatan ? "Rekap Pajak" : "Riwayat Pajak";
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const rekapnya = (k: Kegiatan) => (k.bayarPajak ? rekapPajak.find((r) => r.nomor === k.bayarPajak!.nomor) : undefined);
  const q = cari.trim().toLowerCase();
  const cocok = ({ k, h }: Baris) =>
    (jenis === "Semua" || k.jenisDokumen === jenis) &&
    cocokPajak(h, pajak) &&
    cocokBayar(k, bayar) &&
    (bulan === "Semua" || bulanPajak(k) === bulan) &&
    (cocokCari(q)(k) || (catatan && !!rekapnya(k)?.referensi?.toLowerCase().includes(q)));
  const tampil = baris.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = jenis !== "Semua" || pajak !== "Semua" || bayar !== "Semua" || bulan !== "Semua" || cari !== "";
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  /** kolom sebelum angka: Uraian s.d. Akun */
  const depan = kolomKegiatan(true) - 1 + (bisa ? 1 : 0);
  /** sudah dibayar tidak bisa dibayar lagi; yang perubahannya masih berjalan menunggu selesai */
  const siap = ({ k }: Baris) => !k.bayarPajak && !k.perubahan;
  const siapHal = hal.tampil.filter(siap);
  const terpilih = baris.filter((b) => dipilih.includes(b.k.id) && siap(b));
  const pilih = new Set(terpilih.map((b) => b.k.id));
  const semuaHal = siapHal.length > 0 && siapHal.every((b) => pilih.has(b.k.id));
  const toggle = (id: string) => setDipilih((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const toggleHal = () => setDipilih((xs) => (semuaHal ? xs.filter((x) => !siapHal.some((b) => b.k.id === x)) : [...new Set([...xs, ...siapHal.map((b) => b.k.id)])]));
  const belum = tampil.filter((b) => !b.k.bayarPajak);
  /** yang dijumlahkan di bar bawah: yang dicentang, atau semua yang belum dibayar bila belum ada yang dicentang */
  const dijumlah = terpilih.length ? terpilih : belum;
  const rekapDipakai = catatan ? rekapPajak.filter((r) => baris.some((b) => b.k.bayarPajak?.nomor === r.nomor)) : [];
  const bulanAda = catatan ? [...new Set(baris.map((b) => bulanPajak(b.k)))].sort().reverse() : [];
  const rekapDiubah = diubah ? rekapPajak.find((r) => r.nomor === diubah) : undefined;

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`${nama} ${dana}`}>
      <div className="ph">
        <div>
          <h3>
            {nama} {dana}
          </h3>
          <p className="sub">
            {tampil.length} kegiatan · pajak {rupiah(pajakBaris(tampil))}
            {catatan && tampil.length > 0 && ` · belum dibayar ${rupiah(pajakBaris(belum))}`}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          {catatan && (
            <>
              <Saring
                label="Status bayar"
                value={bayar}
                onChange={saring(setBayar)}
                opsi={[
                  { value: "Semua", label: "Semua status bayar" },
                  { value: "belum", label: `Belum dibayar · ${baris.filter((b) => !b.k.bayarPajak).length}` },
                  { value: "sudah", label: `Sudah dibayar · ${baris.filter((b) => b.k.bayarPajak).length}` },
                  ...rekapDipakai.map((r) => ({ value: r.nomor, label: r.nomor, info: `${tanggal(r.tanggal)} · ${r.jumlah} kegiatan · ${rupiah(r.ppn + r.pph)}`, grup: "Rekap yang sudah dibayar" })),
                ]}
              />
              <Saring
                label="Bulan pajak"
                value={bulan}
                onChange={saring(setBulan)}
                opsi={[
                  { value: "Semua", label: "Semua bulan" },
                  ...bulanAda.map((b) => ({ value: b, label: `${namaBulan(b)} · ${baris.filter((x) => bulanPajak(x.k) === b).length}` })),
                ]}
              />
            </>
          )}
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
                setBayar("Semua");
                setBulan("Semua");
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
        <table className={`tabel-kegiatan tabel-pajak ${bisa ? "tabel-pilih" : ""}`}>
          <thead>
            <tr>
              {bisa && (
                <th className="pick">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua kegiatan yang belum dibayar di halaman ini"
                    checked={semuaHal}
                    ref={(el) => {
                      if (el) el.indeterminate = !semuaHal && siapHal.some((b) => pilih.has(b.k.id));
                    }}
                    onChange={toggleHal}
                    disabled={siapHal.length === 0}
                  />
                </th>
              )}
              <KepalaKegiatan tanpaDana tanpaNilai={catatan} nilai="Nilai Bruto" />
              <th className="r">Pajak</th>
              <th className={catatan ? undefined : "r"}>{catatan ? "Status Bayar" : "Total Netto"}</th>
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 ? (
              <EmptyRow cols={depan + (catatan ? 3 : 4)}>
                {adaFilter
                  ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.`
                  : `Belum ada ${catatan ? "kegiatan yang dipotong pajaknya" : "pajak yang divalidasi"} di ${dana} TA ${tahun}. Kegiatan masuk ke sini setelah pajaknya divalidasi di Daftar Kegiatan.`}
              </EmptyRow>
            ) : (
              hal.tampil.map(({ k, h }) => (
                <tr key={k.id} className={pilih.has(k.id) ? "dipilih" : undefined}>
                  {bisa && (
                    <td className="pick">
                      <input
                        type="checkbox"
                        checked={pilih.has(k.id)}
                        disabled={!siap({ k, h })}
                        title={k.bayarPajak ? "Pajaknya sudah dibayar" : k.perubahan ? "Perubahannya masih berjalan" : undefined}
                        onChange={() => toggle(k.id)}
                        aria-label={`Pilih ${k.id} ${k.uraian} untuk dibayar pajaknya`}
                      />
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
                    </span>
                  </td>
                  {catatan ? (
                    <td className="full" data-label="Status Bayar">
                      <span className="status-bayar">
                        {k.bayarPajak ? <Status tone="g">Sudah dibayar</Status> : <Status tone="w">Belum dibayar</Status>}
                        {k.bayarPajak && (
                          <small>
                            {tanggal(k.bayarPajak.tanggal)} · <span className="mono">{k.bayarPajak.nomor}</span>
                          </small>
                        )}
                        {rekapnya(k)?.referensi && <small>No. {rekapnya(k)!.referensi}</small>}
                        <TandaPerubahan k={k} />
                      </span>
                    </td>
                  ) : (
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
                        {bisa && k.bayarPajak && (
                          <button
                            type="button"
                            className="ib-aksi"
                            aria-label={`Ubah data bayar ${k.bayarPajak.nomor} untuk ${k.id}`}
                            title={`Ubah tanggal bayar atau No. billing / NTPN ${k.bayarPajak.nomor}`}
                            onClick={() => setDiubah(k.bayarPajak!.nomor)}
                          >
                            <Icon name="edit" />
                          </button>
                        )}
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
                {catatan ? <td /> : <td className="r num">{rupiah(bruto(tampil) - pajakBaris(tampil))}</td>}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {bisa && tampil.length > 0 && (
        <div className={`pickbar ${terpilih.length ? "aktif" : ""}`} role="group" aria-label="Bayar pajak">
          <div>
            <b>
              {dijumlah.length === 0
                ? "Pajak yang tampil sudah dibayar semua"
                : `${dijumlah.length} kegiatan ${dana} ${terpilih.length ? "dicentang" : "belum dibayar"} · pajak ${rupiah(pajakBaris(dijumlah))}`}
            </b>
            {dijumlah.length > 0 && (
              <span className="num">
                {perJenisPajak(dijumlah)
                  .map((x) => `${x.nama} ${rupiah(x.nilai)}`)
                  .join(" · ")}
              </span>
            )}
          </div>
          <div className="tbar">
            {terpilih.length > 0 ? (
              <button type="button" className="btn soft sm" onClick={() => setDipilih([])}>
                Hapus centang
              </button>
            ) : (
              tampil.some(siap) && (
                <button type="button" className="btn soft sm" onClick={() => setDipilih(tampil.filter(siap).map((b) => b.k.id))}>
                  Pilih semua ({tampil.filter(siap).length})
                </button>
              )
            )}
            <button type="button" className="btn acc sm" disabled={terpilih.length === 0} onClick={() => setDibayar(terpilih)}>
              <Icon name="percent" />
              Bayar Pajak
            </button>
          </div>
        </div>
      )}
      {dibayar && (
        <FormBayar
          isi={dibayar}
          onClose={() => setDibayar(null)}
          onSelesai={() => {
            setDibayar(null);
            setDipilih([]);
          }}
        />
      )}
      {rekapDiubah && <FormLengkapi r={rekapDiubah} isi={baris.filter((b) => b.k.bayarPajak?.nomor === rekapDiubah.nomor)} onClose={() => setDiubah(null)} />}
    </section>
  );
}

/** Tanggal bayar, kode billing / NTPN & catatan; `awal` = melengkapi rekap yang sudah ada */
function useIsianBayar(isi: Baris[], awal?: RekapPajak) {
  const { rekapPajak, toast } = useStore();
  /** pajak tidak dibayar sebelum dokumennya terbit */
  const min = isi.reduce((m, { k }) => (k.tanggal > m ? k.tanggal : m), "");
  const [tgl, setTgl] = useState(() => awal?.tanggal ?? (hariIni() < min ? min : hariIni()));
  const [referensi, setReferensi] = useState(awal?.referensi ?? "");
  const [catatan, setCatatan] = useState(awal?.catatan ?? "");
  const ganda = referensiGanda(referensi, tgl, rekapPajak.filter((r) => r.nomor !== awal?.nomor));
  return {
    kirim: { tanggal: tgl, referensi, catatan },
    /** true = isiannya boleh disimpan; selain itu alasannya sudah ditampilkan */
    periksa: () => {
      const salah = !tgl ? "Isi tanggal bayar" : tgl < min ? `Tanggal bayar tidak boleh sebelum tanggal dokumennya (${tanggal(min)})` : ganda;
      if (salah) toast(salah);
      return !salah;
    },
    kolom: (
      <>
        <Field label="Tanggal bayar">
          <input type="date" value={tgl} min={min || undefined} onChange={(e) => setTgl(e.target.value)} />
        </Field>
        <Field label="No. billing / NTPN (opsional)">
          <input value={referensi} maxLength={200} onChange={(e) => setReferensi(e.target.value)} placeholder="boleh diisi setelah dibayar" aria-invalid={!!ganda || undefined} />
          <PesanGanda pesan={ganda ? [ganda] : []} />
        </Field>
        <Field label="Catatan (opsional)" full>
          <textarea rows={2} maxLength={500} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. Setoran pajak masa Desember" />
        </Field>
      </>
    ),
  };
}

function FormBayar({ isi, onClose, onSelesai }: { isi: Baris[]; onClose: () => void; onSelesai: () => void }) {
  const { buatRekapPajak, toast } = useStore();
  const isian = useIsianBayar(isi);
  const dana = isi[0].k.dana;
  return (
    <Modal
      title={`Bayar pajak ${isi.length} kegiatan ${dana}`}
      description="Kegiatan terpilih ditandai sudah dibayar dan menjadi satu rekap. Ini catatan bendahara, tidak memengaruhi Pencairan."
      submitLabel="Bayar Pajak"
      nonaktif={isi.length > 200}
      onSubmit={async () => {
        if (!isian.periksa()) return;
        const r = await buatRekapPajak(isi.map((b) => b.k.id), pajakBaris(isi), isian.kirim);
        if (!r) return;
        toast(`Pajak ${r.jumlah} kegiatan ditandai sudah dibayar (${r.nomor})`);
        onSelesai();
      }}
      onClose={onClose}
    >
      {isian.kolom}
      <div className="full ringkas daftar-validasi" aria-label="Kegiatan yang dibayar pajaknya">
        {isi.map(({ k, h }) => (
          <div key={k.id}>
            <span>
              <b>{k.uraian}</b>
              <small>
                <span className="mono">{k.noDokumen}</span> · {k.penyedia}
              </small>
            </span>
            <b className="num">{rupiah(h.pajak)}</b>
          </div>
        ))}
      </div>
      <TotalJenis isi={isi} />
      {isi.length > 200 && <p className="peringatan-isian">Paling banyak 200 kegiatan dalam satu rekap</p>}
    </Modal>
  );
}

/** Total tiap jenis pajak, sesuai yang disetor */
const TotalJenis = ({ isi }: { isi: Baris[] }) => (
  <div className="full ringkas" aria-label="Total per jenis pajak">
    {perJenisPajak(isi).map((x) => (
      <div key={x.nama}>
        <span>{x.nama}</span>
        <span className="num">{rupiah(x.nilai)}</span>
      </div>
    ))}
    <div className="total">
      <span>Total pajak dibayar</span>
      <b className="num">{rupiah(pajakBaris(isi))}</b>
    </div>
  </div>
);

function FormLengkapi({ r, isi, onClose }: { r: RekapPajak; isi: Baris[]; onClose: () => void }) {
  const { ubahRekapPajak, toast } = useStore();
  const isian = useIsianBayar(isi, r);
  return (
    <Modal
      title={`Data bayar ${r.nomor}`}
      description={`Berlaku untuk seluruh rekapnya: ${r.jumlah} kegiatan · ${rupiah(r.ppn + r.pph)}`}
      submitLabel="Simpan"
      onSubmit={async () => {
        if (!isian.periksa() || !(await ubahRekapPajak(r.nomor, isian.kirim))) return;
        toast(`${r.nomor} disimpan`);
        onClose();
      }}
      onClose={onClose}
    >
      {isian.kolom}
    </Modal>
  );
}
