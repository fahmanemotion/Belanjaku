"use client";

/**
 * Menu Pajak setelah divalidasi, dua tabel per sumber dana:
 *  - Rekap Pajak: kegiatan yang dipotong pajaknya dan belum dibayar, kolomnya sama dengan Daftar Kegiatan. Operator Pajak mencentang yang akan
 *    dibayar (ceklist bar), lalu "Bayar Pajak" membentuk satu rekap (PJK-…).
 *  - Riwayat Pembayaran: rekap yang sudah dibayar beserta daftar kegiatannya. Kode billing / NTPN boleh menyusul.
 * Membayar pajak tidak menahan Pencairan maupun Pengesahan. Isi rekap hanya berkurang lewat pengajuan perubahan (tahap Pajak dibuka).
 * Database (buat_rekap_pajak, ubah_rekap_pajak) menghitung ulang pajaknya dan memeriksa aturan yang sama.
 */
import { useMemo, useState } from "react";
import Icon from "@/components/Icon";
import { PesanGanda } from "@/components/IsianDokumen";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import { useStore } from "@/components/StoreProvider";
import { usePajak } from "@/components/usePajak";
import { Badge, BadgeDana, DiTabelLain, EmptyRow, Field, Modal, Paginasi, Saring, SearchBox, Status, TONE_BELANJA, useHalaman, type Tone } from "@/components/ui";
import { JENIS_DOKUMEN, NAMA_DANA, type Dana } from "@/lib/data";
import { hariIni, rupiah, tanggal, tanggalJam } from "@/lib/format";
import { JENIS_PPH, labelPph, namaPph, persen, type HasilPajak } from "@/lib/pajak";
import { NAMA_POSISI, referensiGanda } from "@/lib/pengadaan";
import type { JenisDokumen, Kegiatan, RekapPajak as Rekap } from "@/lib/types";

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
export const perJenisPajak = (xs: Baris[]) =>
  [
    { nama: "PPN", nilai: jumlahBaris(xs, (b) => b.h.ppn) },
    ...JENIS_PPH.map((j) => ({ nama: namaPph(j), nilai: jumlahBaris(xs.filter((b) => b.h.pphJenis === j), (b) => b.h.pph) })),
  ].filter((x) => x.nilai > 0);
export const JENIS_BERPAJAK = JENIS_DOKUMEN.filter((j) => j.value !== "Perjadin");
/** PJK-2026-0001 → "Pembayaran Pajak 01" */
export const labelRekapPajak = (nomor: string) => `Pembayaran Pajak ${String(Number(nomor.split("-").pop())).padStart(2, "0")}`;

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

/** Pajak, netto & posisi kegiatannya: kolom di kanan Nilai Bruto pada Rekap Pajak dan rincian rekapnya */
const SelPajak = ({ k, h }: Baris) => (
  <>
    <td className="r num" data-label="Pajak">
      <RincianPajak h={h} tetap />
    </td>
    <td className="r num" data-label="Total Netto">
      <span className="rincian-pajak">
        <b>{rupiah(h.netto)}</b>
        <Status tone={TONE_BELANJA[k.status]}>{NAMA_POSISI[k.status]}</Status>
        <TandaPerubahan k={k} />
      </span>
    </td>
    <td className="full sel-aksi">
      <div className="aksi-baris">
        <div className="ikon-aksi">
          <TombolPerubahan k={k} />
        </div>
      </div>
    </td>
  </>
);
const KepalaPajak = () => (
  <>
    <KepalaKegiatan tanpaDana nilai="Nilai Bruto" />
    <th className="r">Pajak</th>
    <th className="r">Total Netto</th>
    <th className="th-aksi">Aksi</th>
  </>
);
const KakiPajak = ({ isi, kolomDepan }: { isi: Baris[]; kolomDepan: number }) => (
  <tfoot>
    <tr>
      <td colSpan={kolomKegiatan(true) - 1 + kolomDepan}>Total {isi.length} kegiatan</td>
      <td className="r num">{rupiah(bruto(isi))}</td>
      <td className="r num">{rupiah(pajakBaris(isi))}</td>
      <td className="r num">{rupiah(bruto(isi) - pajakBaris(isi))}</td>
      <td />
    </tr>
  </tfoot>
);

/** "potong" = semua yang dipotong, "nihil" = divalidasi tetapi tidak dipotong (tidak ada yang dibayar) */
type FilterPajak = "potong" | "PPN" | "PPh 21" | "PPh 22" | "PPh 23" | "PPh 4(2)" | "nihil";
const PILIHAN_PAJAK: { value: FilterPajak; label: string }[] = [
  { value: "potong", label: "Semua yang dipotong" },
  { value: "PPN", label: "PPN" },
  { value: "PPh 21", label: "PPh 21" },
  { value: "PPh 22", label: "PPh 22" },
  { value: "PPh 23", label: "PPh 23" },
  { value: "PPh 4(2)", label: "PPh Final" },
  { value: "nihil", label: "Tidak dipotong" },
];
const cocokPajak = (h: HasilPajak, p: FilterPajak) =>
  // PPh 21 menaungi tiga kategorinya (PNS, Non PNS, Luar Negeri)
  p === "potong" ? h.pajak > 0 : p === "nihil" ? h.pajak === 0 : p === "PPN" ? h.ppn > 0 : h.pph > 0 && h.pphJenis.startsWith(p);

/* ---------- Rekap Pajak: yang belum dibayar, dicentang lalu dibayar dalam satu rekap ---------- */
export function RekapPajak({ baris, barisLain, cocokCari, onDibayar }: IsiTabel & { onDibayar: (r: Rekap) => void }) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, penggunaAktif, boleh } = useStore();
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [pajak, setPajak] = useState<FilterPajak>("potong");
  const [cari, setCari] = useState("");
  const [dipilih, setDipilih] = useState<string[]>([]);
  const [dibayar, setDibayar] = useState<Baris[] | null>(null);
  const bisa = boleh("pajak.kelola");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const cocok = ({ k, h }: Baris) => (jenis === "Semua" || k.jenisDokumen === jenis) && cocokPajak(h, pajak) && cocokCari(cari.trim().toLowerCase())(k);
  const tampil = baris.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = jenis !== "Semua" || pajak !== "potong" || cari !== "";
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const siap = ({ k, h }: Baris) => h.pajak > 0 && !k.perubahan;
  const siapHal = hal.tampil.filter(siap);
  const terpilih = baris.filter((b) => dipilih.includes(b.k.id) && siap(b));
  const pilih = new Set(terpilih.map((b) => b.k.id));
  const semuaHal = siapHal.length > 0 && siapHal.every((b) => pilih.has(b.k.id));
  const toggle = (id: string) => setDipilih((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const toggleHal = () => setDipilih((xs) => (semuaHal ? xs.filter((x) => !siapHal.some((b) => b.k.id === x)) : [...new Set([...xs, ...siapHal.map((b) => b.k.id)])]));

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Rekap pajak ${dana}`}>
      <div className="ph">
        <div>
          <h3>Rekap Pajak {dana}</h3>
          <p className="sub">
            {tampil.length} kegiatan belum dibayar · pajak {rupiah(pajakBaris(tampil))}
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
            opsi={PILIHAN_PAJAK.map((o) => ({ value: o.value, label: `${o.label} · ${baris.filter((b) => cocokPajak(b.h, o.value)).length}` }))}
          />
          <SearchBox id="rekap-pajak-cari" value={cari} onChange={saring(setCari)} placeholder="Cari uraian, nomor, penyedia" />
          {adaFilter && (
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                setJenis("Semua");
                setPajak("potong");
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
          Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) ·{" "}
          {bisa ? "Centang kegiatan yang pajaknya dibayar bersama, lalu klik Bayar Pajak." : "Anda dapat melihat pajak yang belum dibayar."}
        </span>
      </p>
      <DiTabelLain jumlah={adaFilter ? barisLain.filter(cocok).length : 0} dana={lain} satuan="kegiatan" onBuka={() => pilihDana(lain)} />
      <div className="tw stack">
        <table className={`tabel-kegiatan tabel-pajak ${bisa ? "tabel-pilih" : ""}`}>
          <thead>
            <tr>
              {bisa && (
                <th className="pick">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua kegiatan yang siap dibayar di halaman ini"
                    checked={semuaHal}
                    ref={(el) => {
                      if (el) el.indeterminate = !semuaHal && siapHal.some((b) => pilih.has(b.k.id));
                    }}
                    onChange={toggleHal}
                    disabled={siapHal.length === 0}
                  />
                </th>
              )}
              <KepalaPajak />
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 ? (
              <EmptyRow cols={kolomKegiatan(true) + 3 + (bisa ? 1 : 0)}>
                {adaFilter
                  ? `Tidak ada pajak ${dana} yang cocok dengan filter.`
                  : `Tidak ada pajak ${dana} TA ${tahun} yang belum dibayar. Kegiatan masuk ke sini setelah pajaknya divalidasi di Daftar Kegiatan.`}
              </EmptyRow>
            ) : (
              hal.tampil.map((b) => (
                <tr key={b.k.id} className={pilih.has(b.k.id) ? "dipilih" : undefined}>
                  {bisa && (
                    <td className="pick">
                      <input
                        type="checkbox"
                        checked={pilih.has(b.k.id)}
                        disabled={!siap(b)}
                        title={siap(b) ? undefined : b.k.perubahan ? "Perubahannya masih berjalan" : "Tidak dipotong pajak"}
                        onChange={() => toggle(b.k.id)}
                        aria-label={`Pilih ${b.k.id} ${b.k.uraian} untuk dibayar pajaknya`}
                      />
                    </td>
                  )}
                  <SelKegiatan k={b.k} tanpaDana />
                  <SelPajak {...b} />
                </tr>
              ))
            )}
          </tbody>
          {tampil.length > 0 && <KakiPajak isi={tampil} kolomDepan={bisa ? 1 : 0} />}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {bisa && (
        <div className={`pickbar ${terpilih.length ? "aktif" : ""}`}>
          <div>
            <b>{terpilih.length ? `${terpilih.length} kegiatan ${dana} dipilih · pajak ${rupiah(pajakBaris(terpilih))}` : `Belum ada kegiatan ${dana} dipilih`}</b>
            <span className="num">
              {terpilih.length
                ? perJenisPajak(terpilih)
                    .map((x) => `${x.nama} ${rupiah(x.nilai)}`)
                    .join(" · ")
                : "Centang kegiatan yang pajaknya dibayar dalam satu rekap"}
            </span>
          </div>
          <div className="tbar">
            {terpilih.length > 0 ? (
              <button type="button" className="btn soft sm" onClick={() => setDipilih([])}>
                Batal pilih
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
          onSelesai={(r) => {
            setDibayar(null);
            setDipilih([]);
            onDibayar(r);
          }}
        />
      )}
    </section>
  );
}

/** Tanggal bayar, kode billing / NTPN & catatan; `awal` = melengkapi rekap yang sudah ada */
function useIsianBayar(isi: Baris[], awal?: Rekap) {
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

function FormBayar({ isi, onClose, onSelesai }: { isi: Baris[]; onClose: () => void; onSelesai: (r: Rekap) => void }) {
  const { buatRekapPajak, toast } = useStore();
  const isian = useIsianBayar(isi);
  const dana = isi[0].k.dana;
  return (
    <Modal
      title={`Bayar pajak ${isi.length} kegiatan ${dana}`}
      description="Kegiatan terpilih menjadi satu rekap pembayaran pajak dan pindah ke Riwayat Pembayaran."
      submitLabel="Bayar Pajak"
      nonaktif={isi.length > 200}
      onSubmit={async () => {
        if (!isian.periksa()) return;
        const r = await buatRekapPajak(isi.map((b) => b.k.id), pajakBaris(isi), isian.kirim);
        if (!r) return;
        toast(`Pajak ${r.jumlah} kegiatan masuk ${labelRekapPajak(r.nomor)} (${r.nomor})`);
        onSelesai(r);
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
                <span className="mono">{k.noDokumen}</span> · {k.penyedia} · bruto {rupiah(k.nilai)}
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

/* ---------- Riwayat Pembayaran: rekap yang sudah dibayar ⇄ daftar kegiatannya ---------- */
export function RiwayatPajak({ daftar, daftarLain, aktif, onAktif }: { daftar: Rekap[]; daftarLain: Rekap[]; /** nomor rekap yang dibuka */ aktif: string | null; onAktif: (nomor: string | null) => void }) {
  const { kegiatan, danaAktif: dana, pilihDana, infoPengguna } = useStore();
  const { hitung } = usePajak();
  const [cari, setCari] = useState("");
  const isi = useMemo(() => {
    const peta = new Map<string, Baris[]>();
    for (const k of kegiatan) if (k.bayarPajak) peta.set(k.bayarPajak.nomor, [...(peta.get(k.bayarPajak.nomor) ?? []), { k, h: hitung(k) }]);
    return peta;
  }, [kegiatan, hitung]);
  const q = cari.trim().toLowerCase();
  const cocok = (r: Rekap) =>
    !q ||
    [labelRekapPajak(r.nomor), r.nomor, r.referensi ?? "", r.catatan ?? "", infoPengguna(r.dibuatOleh).nama, ...(isi.get(r.nomor) ?? []).flatMap(({ k }) => [k.id, k.uraian, k.noDokumen, k.penyedia])]
      .join(" ")
      .toLowerCase()
      .includes(q);
  const tampil = daftar.filter(cocok);
  const hal = useHalaman(tampil);
  const total = tampil.reduce((s, r) => s + r.ppn + r.pph, 0);
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const dibuka = aktif ? daftar.find((r) => r.nomor === aktif) : undefined;

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Riwayat pembayaran pajak ${dana}`}>
      {dibuka ? (
        <DetailRekapPajak key={dibuka.nomor} r={dibuka} isi={isi.get(dibuka.nomor) ?? []} onKembali={() => onAktif(null)} />
      ) : (
        <>
          <div className="ph">
            <div>
              <h3>Riwayat Pembayaran {dana}</h3>
              <p className="sub">
                {tampil.length} rekap · {tampil.reduce((s, r) => s + r.jumlah, 0)} kegiatan · pajak {rupiah(total)}
              </p>
            </div>
            <div className="tbar filter-kegiatan">
              <SearchBox
                id="riwayat-pajak-cari"
                value={cari}
                onChange={(v) => {
                  setCari(v);
                  hal.awal();
                }}
                placeholder="Cari rekap atau kegiatan"
              />
            </div>
          </div>
          <DiTabelLain jumlah={q ? daftarLain.filter(cocok).length : 0} dana={lain} satuan="rekap" onBuka={() => pilihDana(lain)} />
          <div className="tw stack">
            <table className="tabel-rekap">
              <thead>
                <tr>
                  <th>Uraian</th>
                  <th>Tgl. Bayar</th>
                  <th className="r">Pajak Dibayar</th>
                  <th className="r">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {tampil.length === 0 ? (
                  <EmptyRow cols={4}>{daftar.length ? `Tidak ada rekap ${dana} yang cocok dengan pencarian.` : `Belum ada pajak ${dana} yang dibayar. Rekap terbentuk saat kegiatan di Rekap Pajak dicentang lalu dibayar.`}</EmptyRow>
                ) : (
                  hal.tampil.map((r) => (
                    <tr key={r.nomor} className="bisa-klik" onClick={() => onAktif(r.nomor)}>
                      <td className="main">
                        <span className="uraian-rekap">
                          <span className="judul-rekap">
                            <b>{labelRekapPajak(r.nomor)}</b>
                          </span>
                          <small>
                            <span className="mono">{r.nomor}</span> · {r.jumlah} kegiatan
                            {r.referensi ? ` · No. ${r.referensi}` : ""}
                          </small>
                          <span className="status-rekap-baris">{r.referensi ? <Status tone="g">Sudah dibayar</Status> : <Status tone="w">Billing / NTPN belum diisi</Status>}</span>
                        </span>
                      </td>
                      <td className="num" data-label="Tgl. Bayar">
                        {tanggal(r.tanggal)}
                      </td>
                      <td className="r num" data-label="Pajak Dibayar">
                        <b>{rupiah(r.ppn + r.pph)}</b>
                        <small className="sub-ref">
                          PPN {rupiah(r.ppn)} · PPh {rupiah(r.pph)}
                        </small>
                      </td>
                      <td className="r aksi-rekap">
                        <button
                          type="button"
                          className="btn soft sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAktif(r.nomor);
                          }}
                          aria-label={`Lihat daftar kegiatan ${labelRekapPajak(r.nomor)}`}
                        >
                          <Icon name="eye" />
                          Lihat daftar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {tampil.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>
                      Total {tampil.length} rekap {dana}
                    </td>
                    <td className="r num">{rupiah(total)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="rekap" onPindah={hal.pindah} />
        </>
      )}
    </section>
  );
}

function DetailRekapPajak({ r, isi, onKembali }: { r: Rekap; isi: Baris[]; onKembali: () => void }) {
  const { infoPengguna, boleh } = useStore();
  const [lengkapi, setLengkapi] = useState(false);
  const hal = useHalaman(isi, r.nomor);
  return (
    <>
      <div className="kembali-rekap">
        <button type="button" className="btn soft sm" onClick={onKembali}>
          <Icon name="chevron" className="kiri" />
          Kembali ke Riwayat Pembayaran
        </button>
      </div>
      <div className="ph">
        <div>
          <h3>{labelRekapPajak(r.nomor)}</h3>
          <p className="sub">
            <span className="mono">{r.nomor}</span> · {r.jumlah} kegiatan · pajak dibayar {rupiah(r.ppn + r.pph)}
          </p>
        </div>
        {boleh("pajak.kelola") && (
          <div className="tbar">
            <button type="button" className="btn soft sm" onClick={() => setLengkapi(true)}>
              <Icon name="edit" />
              {r.referensi ? "Ubah data bayar" : "Isi billing / NTPN"}
            </button>
          </div>
        )}
      </div>
      <dl className="info-rekap-detail">
        <div>
          <dt>Tanggal bayar</dt>
          <dd>{tanggal(r.tanggal)}</dd>
        </div>
        <div>
          <dt>Sumber dana</dt>
          <dd>
            <BadgeDana dana={r.dana} /> {NAMA_DANA[r.dana as Dana] ?? r.dana}
          </dd>
        </div>
        <div>
          <dt>No. billing / NTPN</dt>
          <dd className={r.referensi ? "mono" : "kosong"}>{r.referensi ?? "belum diisi"}</dd>
        </div>
        {perJenisPajak(isi).map((x) => (
          <div key={x.nama}>
            <dt>{x.nama}</dt>
            <dd className="num">{rupiah(x.nilai)}</dd>
          </div>
        ))}
        <div>
          <dt>Dibuat oleh</dt>
          <dd>
            {infoPengguna(r.dibuatOleh).nama}
            <small>{tanggalJam(r.dibuatPada)}</small>
          </dd>
        </div>
        {r.catatan && (
          <div className="lebar">
            <dt>Catatan</dt>
            <dd>{r.catatan}</dd>
          </div>
        )}
      </dl>
      <section className="ada-paginasi" ref={hal.ref} aria-label="Kegiatan dalam rekap pajak">
        <div className="tw stack">
          <table className="tabel-kegiatan tabel-pajak">
            <thead>
              <tr>
                <KepalaPajak />
              </tr>
            </thead>
            <tbody>
              {isi.length === 0 ? (
                <EmptyRow cols={kolomKegiatan(true) + 3}>Rincian kegiatan rekap ini tidak ditemukan.</EmptyRow>
              ) : (
                hal.tampil.map((b) => (
                  <tr key={b.k.id}>
                    <SelKegiatan k={b.k} tanpaDana />
                    <SelPajak {...b} />
                  </tr>
                ))
              )}
            </tbody>
            {isi.length > 0 && <KakiPajak isi={isi} kolomDepan={0} />}
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={isi.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      </section>
      {lengkapi && <FormLengkapi r={r} isi={isi} onClose={() => setLengkapi(false)} />}
    </>
  );
}

function FormLengkapi({ r, isi, onClose }: { r: Rekap; isi: Baris[]; onClose: () => void }) {
  const { ubahRekapPajak, toast } = useStore();
  const isian = useIsianBayar(isi, r);
  return (
    <Modal
      title={`Data bayar ${labelRekapPajak(r.nomor)}`}
      description={`${r.nomor} · ${r.jumlah} kegiatan · ${rupiah(r.ppn + r.pph)}`}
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
