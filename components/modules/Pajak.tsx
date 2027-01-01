"use client";

/**
 * Modul Pajak — antara Validasi dan Pencairan, empat tabel per sumber dana (RM | BLU). Perjadin tidak masuk.
 *  - Daftar Belanja: semua kegiatan yang dokumen aslinya sudah divalidasi beserta nilai brutonya. Operator Pajak memeriksa hitungannya (ikon pensil:
 *    jendela Atur pajak kegiatan, sudah terisi menurut aturan), mencentang, lalu Validasi. Sejak itu nilai & pajaknya terkunci dan
 *    kegiatannya maju ke Pencairan (RM dicairkan otomatis, jadi langsung ke Pengesahan).
 *  - Blj Sdh Hitung Pajak: semua yang sudah divalidasi.
 *  - Rekap Pajak & Riwayat Rekap Pajak: catatan bendahara, pajak yang belum dibayar dan rekap yang sudah dibayar (components/RekapPajak.tsx,
 *    components/RiwayatRekapPajak.tsx). Hanya penanda, tidak menahan Pencairan.
 * Hitungan & dasar hukumnya ada di lib/pajak.ts. Mengatur dan memvalidasi hanya untuk izin pajak.kelola; peran lain melihat.
 */
import { useMemo, useState } from "react";
import Combobox from "@/components/Combobox";
import Icon from "@/components/Icon";
import { TombolKolom } from "@/components/IsianDokumen";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { TabelPerubahan, TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { DiTabelLain, EmptyRow, Field, InputDesimal, InputRupiah, Modal, PageHead, Paginasi, PilihDana, Saring, SearchBox, useHalaman } from "@/components/ui";
import { JENIS_BERPAJAK, RincianPajak, TabelPajak, bruto, jumlahBaris, pajakBaris, type Baris, type IsiTabel } from "@/components/RekapPajak";
import RiwayatRekapPajak, { totalRekap, type RekapBayar } from "@/components/RiwayatRekapPajak";
import { usePajak } from "@/components/usePajak";
import { diTahun, menungguDi, nomorDokumen, tahunTanggal, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat } from "@/lib/format";
import {
  GOLONGAN_PPH21,
  INFO_PPH,
  JENIS_PPH,
  hitungPajak,
  isiValidasi,
  jenisPphKelompok,
  kategoriPph21,
  kelompokHonor,
  labelPph,
  namaKelompok,
  namaPph,
  persen,
  persenPph21,
  tarifAwal,
  type AturanPajak,
  type HasilPajak,
  type IsianPajak,
  type JenisPph,
  type KelompokPajak,
  type KeteranganPajak,
} from "@/lib/pajak";
import type { JenisDokumen, Kegiatan } from "@/lib/types";

type FilterCara = "Semua" | HasilPajak["cara"];
type Tampilan = "daftar" | "riwayat" | "rekap" | "dibayar";

export default function Pajak() {
  const { kegiatan, danaAktif: dana, pilihDana, tahunAktif: tahun, namaUnit, rekapPajak } = useStore();
  const { hitung } = usePajak();
  const [tampilan, setTampilan] = useState<Tampilan>("daftar");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";

  const semua = useMemo(() => kegiatan.filter((k) => k.jenisDokumen !== "Perjadin" && (k.pajak || menungguDi(k) === "Pajak")), [kegiatan]);
  const baris = useMemo<Baris[]>(() => semua.filter((k) => diTahun(k.tanggal, tahun)).map((k) => ({ k, h: hitung(k) })), [semua, tahun, hitung]);
  const menunggu = useMemo(() => baris.filter((b) => !b.k.pajak), [baris]);
  /** sudah divalidasi, terbaru di atas */
  const divalidasi = useMemo(() => baris.filter((b) => b.k.pajak).sort((a, b) => b.k.pajak!.pada.localeCompare(a.k.pajak!.pada)), [baris]);
  const didana = (xs: Baris[], d: Dana) => xs.filter((b) => b.k.dana === d);
  const tunggu = didana(menunggu, dana);
  const riwayat = didana(divalidasi, dana);
  /** yang dipotong pajaknya saja, sudah dan belum dibayar */
  const rekap = riwayat.filter((b) => b.h.pajak > 0);
  const belum = (xs: Baris[]) => xs.filter((b) => b.h.pajak > 0 && !b.k.bayarPajak);
  const belumBayar = belum(riwayat);
  /** rekap yang sudah dibayar mengikuti tahun anggaran kegiatannya, walaupun dibayar tahun berikutnya */
  const rekapBayar = useMemo<RekapBayar[]>(
    () => rekapPajak.map((r) => ({ r, isi: divalidasi.filter((b) => b.k.bayarPajak?.nomor === r.nomor) })).filter((x) => x.isi.length > 0),
    [rekapPajak, divalidasi],
  );
  const rekapDana = (d: Dana) => rekapBayar.filter((x) => x.r.dana === d);
  const dibayar = rekapDana(dana);
  const perPph = JENIS_PPH.map((j) => ({ j, n: jumlahBaris(rekap.filter((b) => b.h.pphJenis === j), (b) => b.h.pph) })).filter((x) => x.n > 0);

  const cari = (q: string) => (k: Kegiatan) => !q || [k.id, k.uraian, k.noDokumen, k.penyedia, k.mak, namaUnit(k.unit), k.pencairan?.nomor ?? "", k.bayarPajak?.nomor ?? ""].join(" ").toLowerCase().includes(q);
  const infoDana = (d: Dana) => {
    const xs = didana(menunggu, d);
    return `${xs.length} menunggu validasi · ${rupiahSingkat(bruto(xs))}`;
  };
  const tahunLain = semua.filter((k) => !k.pajak && !diTahun(k.tanggal, tahun)).map((k) => tahunTanggal(k.tanggal));

  return (
    <>
      <PageHead
        title="Pajak"
        subtitle="Hitung dan validasi pajak setiap kegiatan sebelum dicairkan. Perjadin tidak kena pajak, jadi langsung ke Pencairan."
        actions={<PilihTahun />}
      />

      <DiTahunLain tahun={tahunLain} satuan="kegiatan menunggu validasi pajak" />

      <PilihDana value={dana} onChange={pilihDana} info={{ RM: infoDana("RM"), BLU: infoDana("BLU") }} />

      <div className="stats">
        <div className="stat hot">
          <div className="lbl">Menunggu validasi · {dana}</div>
          <div className="big num">{rupiahSingkat(bruto(tunggu))}</div>
          <div className="note">{tunggu.length} kegiatan, nilai bruto</div>
        </div>
        <div className="stat">
          <div className="lbl">PPN dipotong</div>
          <div className="big num">{rupiahSingkat(jumlahBaris(rekap, (b) => b.h.ppn))}</div>
          <div className="note">{rekap.filter((b) => b.h.ppn > 0).length} kegiatan</div>
        </div>
        <div className="stat">
          <div className="lbl">PPh dipotong</div>
          <div className="big num">{rupiahSingkat(jumlahBaris(rekap, (b) => b.h.pph))}</div>
          <div className="note">{perPph.length ? perPph.map((x) => `${namaPph(x.j)} ${rupiahSingkat(x.n)}`).join(" · ") : "Belum ada potongan"}</div>
        </div>
        <div className="stat">
          <div className="lbl">Total pajak</div>
          <div className="big num">{rupiahSingkat(pajakBaris(rekap))}</div>
          <div className="note">
            Sudah dibayar {rupiahSingkat(totalRekap(dibayar))} · belum {rupiahSingkat(pajakBaris(belumBayar))}
          </div>
        </div>
      </div>

      <TabelPerubahan tahap={["Pajak"]} />

      {/* Pindah tabel: Daftar Belanja (belum divalidasi) → Blj Sdh Hitung Pajak (sudah divalidasi); Rekap Pajak (belum dibayar) → Riwayat Rekap Pajak */}
      <div className="tab-tampilan empat" role="group" aria-label="Tabel pajak">
        {(
          [
            { id: "daftar", ikon: "percent", judul: `Daftar Belanja ${dana}`, ket: `${tunggu.length} menunggu validasi · bruto ${rupiahSingkat(bruto(tunggu))}`, n: tunggu.length },
            { id: "riwayat", ikon: "history", judul: `Blj Sdh Hitung Pajak ${dana}`, ket: `${riwayat.length} sudah divalidasi · bruto ${rupiahSingkat(bruto(riwayat))}`, n: 0 },
            { id: "rekap", ikon: "wallet", judul: `Rekap Pajak ${dana}`, ket: `${belumBayar.length} belum dibayar · ${rupiahSingkat(pajakBaris(belumBayar))}`, n: belumBayar.length },
            { id: "dibayar", ikon: "check", judul: `Riwayat Rekap Pajak ${dana}`, ket: `${dibayar.length} rekap dibayar · ${rupiahSingkat(totalRekap(dibayar))}`, n: 0 },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            className={tampilan === t.id ? "on" : ""}
            aria-pressed={tampilan === t.id}
            onClick={() => setTampilan(t.id)}
          >
            <Icon name={t.ikon} />
            <span className="tab-teks">
              <b>{t.judul}</b>
              <small>{t.ket}</small>
            </span>
            {t.n > 0 && <span className="count">{t.n}</span>}
          </button>
        ))}
      </div>
      <p className="note tab-catatan">
        {tampilan === "daftar"
          ? `Kegiatan yang divalidasi langsung masuk Blj Sdh Hitung Pajak dan ${dana === "RM" ? "Pengesahan (RM dicairkan otomatis)" : "Daftar Pencairan"}.`
          : tampilan === "riwayat"
            ? "Semua kegiatan yang pajaknya sudah divalidasi, termasuk yang tidak dipotong."
            : tampilan === "rekap"
              ? "Catatan bendahara: pajak yang belum dibayar. Setelah Bayar Pajak, kegiatannya pindah ke Riwayat Rekap Pajak. Tidak menahan Pencairan."
              : "Catatan bendahara: pajak yang sudah dibayar, satu baris untuk satu rekap. Klik barisnya untuk melihat kegiatannya."}
      </p>

      {tampilan === "daftar" ? (
        <DaftarBelanja key={`d${dana}${tahun}`} baris={tunggu} barisLain={didana(menunggu, lain)} cocokCari={cari} />
      ) : tampilan === "dibayar" ? (
        <RiwayatRekapPajak key={`b${dana}${tahun}`} daftar={dibayar} daftarLain={rekapDana(lain)} />
      ) : (
        <TabelPajak
          key={`${tampilan}${dana}${tahun}`}
          catatan={tampilan === "rekap"}
          baris={tampilan === "rekap" ? belumBayar : riwayat}
          barisLain={tampilan === "rekap" ? belum(didana(divalidasi, lain)) : didana(divalidasi, lain)}
          cocokCari={cari}
          onDibayar={() => setTampilan("dibayar")}
        />
      )}
    </>
  );
}

/* ---------- Daftar Belanja: nilai bruto semua kegiatan yang masuk, dihitung lalu divalidasi ---------- */
function DaftarBelanja({ baris, barisLain, cocokCari }: IsiTabel) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, penggunaAktif, boleh } = useStore();
  const { aturan, keterangan } = usePajak();
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [cara, setCara] = useState<FilterCara>("Semua");
  const [cari, setCari] = useState("");
  const [atur, setAtur] = useState<string | null>(null);
  const [dipilih, setDipilih] = useState<string[]>([]);
  const [divalidasi, setDivalidasi] = useState<Baris[] | null>(null);
  const bisa = boleh("pajak.kelola");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";

  const cocok = ({ k, h }: Baris) => (jenis === "Semua" || k.jenisDokumen === jenis) && (cara === "Semua" || h.cara === cara) && cocokCari(cari.trim().toLowerCase())(k);
  const tampil = baris.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = jenis !== "Semua" || cara !== "Semua" || cari !== "";
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const reset = () => {
    setJenis("Semua");
    setCara("Semua");
    setCari("");
    hal.awal();
  };
  const belum = baris.filter((b) => b.h.cara === "belum").length;
  /** yang pajaknya belum diisi, atau perubahannya masih berjalan, belum bisa divalidasi */
  const siap = ({ k, h }: Baris) => h.cara !== "belum" && !h.periksa && !k.perubahan;
  const siapHal = hal.tampil.filter(siap);
  const terpilih = baris.filter((b) => dipilih.includes(b.k.id) && siap(b));
  const pilih = new Set(terpilih.map((b) => b.k.id));
  const semuaHal = siapHal.length > 0 && siapHal.every((b) => pilih.has(b.k.id));
  const toggle = (id: string) => setDipilih((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const toggleHal = () => setDipilih((xs) => (semuaHal ? xs.filter((x) => !siapHal.some((b) => b.k.id === x)) : [...new Set([...xs, ...siapHal.map((b) => b.k.id)])]));
  const diatur = atur ? baris.find((b) => b.k.id === atur) : undefined;
  const kolom = kolomKegiatan(true) + 3 + (bisa ? 1 : 0);

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Daftar Belanja ${dana}`}>
      <div className="ph">
        <div>
          <h3>Daftar Belanja {dana}</h3>
          <p className="sub">
            {tampil.length} kegiatan menunggu validasi pajak · bruto {rupiah(bruto(tampil))}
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
          <Saring<FilterCara>
            label="Cara potong"
            value={cara}
            onChange={saring(setCara)}
            opsi={[
              { value: "Semua", label: "Aturan & manual" },
              { value: "aturan", label: "Mengikuti aturan" },
              { value: "manual", label: "Ditulis manual" },
              { value: "belum", label: `Belum diisi · ${belum}` },
            ]}
          />
          <SearchBox id="pajak-cari" value={cari} onChange={saring(setCari)} placeholder="Cari uraian, nomor, penyedia" />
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
          {bisa ? "Ikon pensil untuk mengubah pajaknya. Bila sudah benar, centang lalu klik Validasi." : "Anda dapat melihat hitungan pajaknya."}
        </span>
      </p>
      {belum > 0 && (
        <p className="grafik-kosong pajak-belum" role="status">
          <Icon name="info" />
          <span>
            {belum} kegiatan {dana} belum diisi pajaknya, jadi belum bisa divalidasi.
          </span>
          {cara !== "belum" && (
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                reset();
                setCara("belum");
              }}
            >
              Tampilkan
            </button>
          )}
        </p>
      )}
      <DiTabelLain jumlah={adaFilter ? barisLain.filter(cocok).length : 0} dana={lain} satuan="kegiatan" onBuka={() => pilihDana(lain)} />
      <div className="tw stack">
        <table className={`tabel-kegiatan tabel-pajak ${bisa ? "tabel-pilih" : ""}`}>
          <thead>
            <tr>
              {bisa && (
                <th className="pick">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua kegiatan yang siap divalidasi di halaman ini"
                    checked={semuaHal}
                    ref={(el) => {
                      if (el) el.indeterminate = !semuaHal && siapHal.some((b) => pilih.has(b.k.id));
                    }}
                    onChange={toggleHal}
                    disabled={siapHal.length === 0}
                  />
                </th>
              )}
              <KepalaKegiatan tanpaDana nilai="Nilai Bruto" />
              <th className="r">Pajak</th>
              <th className="r">Total Netto</th>
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 ? (
              <EmptyRow cols={kolom}>
                {baris.length ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.` : `Tidak ada kegiatan ${dana} TA ${tahun} yang menunggu validasi pajak. Kegiatan masuk ke sini setelah dokumen aslinya divalidasi di menu Validasi.`}
              </EmptyRow>
            ) : (
              hal.tampil.map((b) => {
                const { k, h } = b;
                return (
                  <tr key={k.id} className={pilih.has(k.id) ? "dipilih" : undefined}>
                    {bisa && (
                      <td className="pick">
                        <input
                          type="checkbox"
                          checked={pilih.has(k.id)}
                          disabled={!siap(b)}
                          title={siap(b) ? undefined : k.perubahan ? "Perubahannya masih berjalan" : "Isi atau periksa pajaknya dulu"}
                          onChange={() => toggle(k.id)}
                          aria-label={`Pilih ${k.id} ${k.uraian} untuk divalidasi`}
                        />
                      </td>
                    )}
                    <SelKegiatan k={k} tanpaDana />
                    <td className="r num" data-label="Pajak">
                      <RincianPajak h={h} />
                    </td>
                    <td className="r num" data-label="Total Netto">
                      <b>{rupiah(h.netto)}</b>
                      <TandaPerubahan k={k} />
                    </td>
                    <td className="full sel-aksi">
                      <div className="aksi-baris">
                        <div className="ikon-aksi">
                          {bisa && !k.perubahan && (
                            <button type="button" className="ib-aksi" aria-label={`Atur pajak ${k.id}`} title={`Atur pajak ${k.id}`} onClick={() => setAtur(k.id)}>
                              <Icon name="edit" />
                            </button>
                          )}
                          <TombolPerubahan k={k} />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {tampil.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={kolomKegiatan(true) - 1 + (bisa ? 1 : 0)}>Total {tampil.length} kegiatan</td>
                <td className="r num">{rupiah(bruto(tampil))}</td>
                <td className="r num">{rupiah(pajakBaris(tampil))}</td>
                <td className="r num">{rupiah(bruto(tampil) - pajakBaris(tampil))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {bisa && (
        <div className={`pickbar ${terpilih.length ? "aktif" : ""}`}>
          <div>
            <b>{terpilih.length ? `${terpilih.length} kegiatan ${dana} dipilih` : `Belum ada kegiatan ${dana} dipilih`}</b>
            <span className="num">
              {terpilih.length ? `Pajak ${rupiah(pajakBaris(terpilih))} · netto ${rupiah(bruto(terpilih) - pajakBaris(terpilih))}` : "Centang kegiatan yang pajaknya sudah benar"}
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
            <button type="button" className="btn acc sm" disabled={terpilih.length === 0} onClick={() => setDivalidasi(terpilih)}>
              <Icon name="check" />
              Validasi
            </button>
          </div>
        </div>
      )}

      {diatur && <FormPajak key={diatur.k.id} k={diatur.k} h={diatur.h} aturan={aturan(tahun)} ket={keterangan(diatur.k)} onClose={() => setAtur(null)} />}
      {divalidasi && (
        <KonfirmasiPajak
          isi={divalidasi}
          onClose={() => setDivalidasi(null)}
          onSelesai={() => {
            setDivalidasi(null);
            setDipilih([]);
          }}
        />
      )}
    </section>
  );
}

/** Pemeriksaan terakhir sebelum potongannya dikunci */
function KonfirmasiPajak({ isi, onClose, onSelesai }: { isi: Baris[]; onClose: () => void; onSelesai: () => void }) {
  const { validasiPajak, toast } = useStore();
  const tujuan = isi[0].k.dana === "RM" ? "Pengesahan (dicairkan otomatis)" : "Daftar Pencairan";
  return (
    <Modal
      title={isi.length === 1 ? `Validasi pajak ${isi[0].k.id}?` : `Validasi pajak ${isi.length} kegiatan?`}
      description={`Nilai kegiatan dan pajaknya dikunci, lalu masuk ${tujuan}. Setelah ini hanya bisa diubah lewat pengajuan perubahan.`}
      submitLabel="Validasi"
      nonaktif={isi.length > 200}
      onSubmit={async () => {
        const n = await validasiPajak(isi.map((b) => isiValidasi(b.k, b.h)));
        if (!n) return;
        toast(`Pajak ${n} kegiatan divalidasi · masuk ${tujuan}`);
        onSelesai();
      }}
      onClose={onClose}
    >
      <div className="full ringkas daftar-validasi">
        {isi.map(({ k, h }) => (
          <div key={k.id}>
            <span>
              <b>{k.uraian}</b>
              <small>
                <span className="mono">{k.id}</span> · bruto {rupiah(k.nilai)} · {h.pajak > 0 ? `pajak ${rupiah(h.pajak)}` : "tidak dipotong"}
              </small>
            </span>
            <b className="num">{rupiah(h.netto)}</b>
          </div>
        ))}
        <div className="total">
          <span>
            Total netto · pajak {rupiah(pajakBaris(isi))}
          </span>
          <b className="num">{rupiah(bruto(isi) - pajakBaris(isi))}</b>
        </div>
      </div>
      {isi.length > 200 && <p className="peringatan-isian">Paling banyak 200 kegiatan sekali validasi</p>}
    </Modal>
  );
}

const angka = (teks: string) => Number(teks) || 0;
/** 1.5 → "1.5" untuk InputDesimal; 0 dibiarkan kosong supaya tinggal diketik */
const isi = (n: number | undefined) => (n ? String(n) : "");
/** Pilihan jenis PPh menurut kelompok belanjanya. "PPh 21" tanpa kategori hanya untuk dokumen yang penerimanya beda kategori;
    honor dkk. yang tidak dipotong memakai tarif 0%, belanja penyedia memakai Tanpa PPh */
const opsiPph = (kelompok: KelompokPajak, campuran: boolean) => [
  ...(kelompokHonor(kelompok) ? [] : [{ value: "", label: "Tanpa PPh" }]),
  ...jenisPphKelompok(kelompok)
    .filter((j) => campuran || j !== "PPh 21")
    .map((j) => ({ value: j, label: j === "PPh 21" ? "PPh 21 campuran" : namaPph(j), keterangan: INFO_PPH[j].untuk })),
];

/** Potongan satu kegiatan: selalu terbuka siap ditulis, terisi yang sudah dicatat atau yang sesuai aturannya; bisa dikembalikan ke aturan */
function FormPajak({ k, h, aturan, ket, onClose }: { k: Kegiatan; h: HasilPajak; aturan: AturanPajak; ket: KeteranganPajak; onClose: () => void }) {
  const { simpanPajak, toast } = useStore();
  const ikut = aturan[h.kelompok].cara === "aturan";
  const [cara, setCara] = useState<"manual" | "aturan">("manual");
  const [ppn, setPpn] = useState(isi(h.ppnPersen));
  const campuran = kategoriPph21(ket.rincian).length > 1 || (h.cara === "manual" && h.pphJenis === "PPh 21");
  const honor = kelompokHonor(h.kelompok);
  const opsi = opsiPph(h.kelompok, campuran);
  /** null = belum dipilih, atau yang tercatat bukan untuk jenis dokumen ini */
  const [pph, setPph] = useState<JenisPph | "" | null>(opsi.some((o) => o.value === h.pphJenis) ? h.pphJenis : null);
  const [tulisRp, setTulisRp] = useState(h.pphPersen === undefined);
  const dalamRp = tulisRp || pph === "PPh 21"; // beda kategori = tidak ada satu persen
  const [persenPph, setPersenPph] = useState(h.cara === "belum" ? (h.pphJenis === "" ? "" : tarifAwal(h.pphJenis)) : h.pphPersen === undefined ? "" : String(h.pphPersen));
  const [nilaiPph, setNilaiPph] = useState(h.pphPersen === undefined ? String(h.pph) : "");

  const isian: IsianPajak = {
    ppnPersen: honor ? 0 : angka(ppn),
    pphJenis: pph ?? "",
    ...(!pph ? { pphPersen: 0 } : dalamRp ? { pphNilai: angka(nilaiPph) } : { pphPersen: angka(persenPph) }),
  };
  const hasil = hitungPajak(k, aturan, cara === "manual" ? isian : undefined, ket);
  const kosong = pph === null || (pph !== "" && (dalamRp ? nilaiPph : persenPph) === "");
  const salah =
    cara === "aturan"
      ? ""
      : isian.ppnPersen > 20
        ? "PPN paling besar 20%"
        : isian.pphPersen !== undefined && isian.pphPersen > 50
          ? `${namaPph(isian.pphJenis)} paling besar 50%`
          : hasil.pph > hasil.dpp
            ? `Nilai PPh melebihi nilai kegiatan${honor ? "" : " sebelum PPN"}`
            : "";
  // keterangan aturannya tetap tampil selama belum dicatat, supaya jelas asal isian awalnya
  const asal = cara === "aturan" ? hasil : h;
  const tarif = pph ? INFO_PPH[pph].tarif : [];
  const tarifDipilih = persenPph === "" ? undefined : tarif.find((t) => t.persen === angka(persenPph));

  const gantiPph = (v: JenisPph | "") => {
    setPph(v);
    if (v !== "") setPersenPph(tarifAwal(v));
  };

  const simpan = async () => {
    if (cara === "aturan" && h.cara !== "manual") return onClose();
    if (!(await simpanPajak(k.id, cara === "manual" ? isian : null))) return;
    toast(cara === "manual" ? `Pajak ${k.id} disimpan` : ikut ? `Pajak ${k.id} kembali mengikuti aturan` : `Pajak ${k.id} dikosongkan`);
    onClose();
  };

  return (
    <Modal title="Atur pajak kegiatan" description={[k.uraian, nomorDokumen(k)].filter(Boolean).join(" · ")} submitLabel="Simpan" onSubmit={simpan} onClose={onClose} nonaktif={salah !== "" || (cara === "manual" && kosong)}>
      <Field label="Cara potong" full>
        <Combobox
          label="Cara potong"
          tanpaPapanKetik
          value={cara}
          onChange={(v) => setCara(v as "manual" | "aturan")}
          opsi={[
            { value: "aturan", label: ikut ? `Ikuti aturan ${namaKelompok(h.kelompok)}` : "Kosongkan (isi nanti)" },
            { value: "manual", label: "Tulis manual" },
          ]}
        />
      </Field>
      {cara === "manual" && (
        <>
          {!honor && (
            <Field label="PPN (%)">
              <InputDesimal aria-label="PPN dalam persen" value={ppn} onChange={setPpn} desimal={2} maks={2} />
            </Field>
          )}
          <Field label="Jenis PPh" full={honor}>
            <Combobox label="Jenis PPh" tanpaPapanKetik placeholder="Pilih jenis PPh" value={pph ?? "belum"} onChange={(v) => gantiPph(v as JenisPph | "")} opsi={opsi} />
          </Field>
          {pph && !dalamRp && (
            <div className="isian-grup">
              <span className="kepala-isian">Tarif menurut aturan</span>
              <Combobox
                label="Tarif menurut aturan"
                tanpaPapanKetik
                placeholder={persenPph === "" ? "Pilih tarif" : "Persen ditulis sendiri"}
                value={tarifDipilih ? String(tarifDipilih.persen) : ""}
                onChange={setPersenPph}
                opsi={tarif.map((t) => ({ value: String(t.persen), label: persen(t.persen), keterangan: t.ket }))}
              />
            </div>
          )}
          {pph && (
            <div className={dalamRp ? "full isian-grup" : "isian-grup"}>
              <span className="kepala-isian">
                {/* kategorinya sudah terbaca di Jenis PPh */}
                {pph.startsWith("PPh 21") ? "PPh 21" : namaPph(pph)} {dalamRp ? "(Rp)" : "(%)"}
                {pph !== "PPh 21" && (
                  <TombolKolom
                    teks={dalamRp ? "Tulis dalam persen" : "Tulis dalam rupiah"}
                    ket={dalamRp ? `dihitung dari nilai ${honor ? "kegiatan" : "sebelum PPN"}` : "untuk potongan yang berbeda tiap orang"}
                    onClick={() => setTulisRp((v) => !v)}
                  />
                )}
              </span>
              {dalamRp ? (
                <InputRupiah aria-label={`${namaPph(pph)} dalam rupiah`} value={nilaiPph} onChange={setNilaiPph} maks={12} />
              ) : (
                <InputDesimal aria-label={`${namaPph(pph)} dalam persen`} value={persenPph} onChange={setPersenPph} desimal={2} maks={2} />
              )}
            </div>
          )}
          {pph && <p className="full isian-catatan">{INFO_PPH[pph].catatan}</p>}
        </>
      )}
      <div className="ringkas full" aria-label="Hitungan pajak">
        <div>
          <span>Nilai kegiatan</span>
          <b className="num">{rupiah(k.nilai)}</b>
        </div>
        {!honor && (
          <>
            <div>
              <span>Nilai sebelum PPN</span>
              <span className="num">{rupiah(hasil.dpp)}</span>
            </div>
            <div>
              <span>PPN {hasil.ppnPersen > 0 && persen(hasil.ppnPersen)}</span>
              <span className="num">{rupiah(hasil.ppn)}</span>
            </div>
          </>
        )}
        {/* honorarium: hitungan per golongan menurut aturan, asal isian awalnya */}
        {(asal.cara === "manual" ? undefined : ket.rincian)?.map((r) => {
          const p = persenPph21(r);
          return (
            <div key={r.gol} className="ringkas-gol">
              <span>
                {GOLONGAN_PPH21[r.gol].nama}
                {p !== undefined && ` ${persen(p)}`} · {r.orang} orang{r.bruto !== undefined && ` · honor ${rupiah(r.bruto)}`}
              </span>
              <span className="num">{r.pph === undefined ? "belum terhitung" : `PPh ${rupiah(r.pph)}`}</span>
            </div>
          );
        })}
        <div>
          <span>{hasil.pphJenis === "" || hasil.cara === "belum" || (cara === "manual" && kosong) ? "PPh" : labelPph(hasil)}</span>
          <span className="num">{rupiah(hasil.pph)}</span>
        </div>
        <div className="total">
          <span>Total netto</span>
          <b className="num">{rupiah(hasil.netto)}</b>
        </div>
      </div>
      {asal.catatan && (
        <p className="full isian-catatan">
          {asal.cara === "belum" ? "Belum bisa dihitung otomatis" : "Menurut aturan tidak dipotong"} karena {asal.catatan}.
        </p>
      )}
      {salah && <p className="peringatan-isian">{salah}</p>}
    </Modal>
  );
}
