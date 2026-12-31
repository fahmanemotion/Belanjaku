"use client";

/**
 * Modul Pajak — rekap pajak belanja yang sudah dicairkan, satu tabel per sumber dana (RM | BLU). Perjadin tidak masuk.
 *  - Kolom Pajak: PPN + PPh menurut aturan kelompoknya atau yang ditulis manual; Total Netto = nilai − pajak.
 *    Honor narasumber PPh 21, barang PPh 22, pemeliharaan & jasa PPh 23, konstruksi PPh Final.
 *  - Ikon pensil: jendela Atur pajak kegiatan, sudah terisi menurut aturan; Operator Pajak memeriksa, mengubah bila perlu, lalu menyimpan.
 *    Isinya mengikuti jenis dokumen: Honorarium, Gaji & Remunerasi hanya PPh 21 tanpa PPN; belanja penyedia PPN dan PPh 22, 23, atau Final.
 * Hitungan & dasar hukumnya ada di lib/pajak.ts. Ikonnya hanya untuk izin pajak.kelola; peran lain melihat rekapnya.
 */
import { useMemo, useState } from "react";
import Combobox from "@/components/Combobox";
import Icon from "@/components/Icon";
import { TombolKolom } from "@/components/IsianDokumen";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { Badge, DiTabelLain, EmptyRow, Field, InputDesimal, InputRupiah, Modal, PageHead, Paginasi, PilihDana, Saring, SearchBox, useHalaman, type Tone } from "@/components/ui";
import { JENIS_DOKUMEN, diTahun, tahunTanggal, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat } from "@/lib/format";
import {
  GOLONGAN_PPH21,
  INFO_PPH,
  JENIS_PPH,
  aturanTahun,
  hitungPajak,
  jenisPphKelompok,
  kategoriPph21,
  kelompokHonor,
  labelPph,
  masukRekapPajak,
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
interface Baris {
  k: Kegiatan;
  h: HasilPajak;
  ket: KeteranganPajak;
}

const CARA: Record<HasilPajak["cara"], { nama: string; tone: Tone }> = {
  aturan: { nama: "Aturan", tone: "" },
  manual: { nama: "Manual", tone: "i" },
  belum: { nama: "Belum diisi", tone: "w" },
};
const JENIS_BERPAJAK = JENIS_DOKUMEN.filter((j) => j.value !== "Perjadin");

const jumlah = (xs: Baris[], f: (b: Baris) => number) => xs.reduce((s, b) => s + f(b), 0);

export default function Pajak() {
  const { kegiatan, paket, pajakBelanja, aturanPajak, pph21Honor, referensi, danaAktif: dana, pilihDana, tahunAktif: tahun, namaUnit, penggunaAktif, boleh } = useStore();
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [cara, setCara] = useState<FilterCara>("Semua");
  const [cari, setCari] = useState("");
  const [atur, setAtur] = useState<string | null>(null);
  const bisaAtur = boleh("pajak.kelola");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";

  const petaPaket = useMemo(() => new Map(paket.map((p) => [p.id, p])), [paket]);
  const petaPajak = useMemo(() => new Map(pajakBelanja.map((p) => [p.id, p])), [pajakBelanja]);
  const petaHonor = useMemo(() => new Map(pph21Honor.map((p) => [p.id, p.rincian])), [pph21Honor]);
  const petaJns = useMemo(() => new Map(referensi.penyedia.map((p) => [p.id, p.jnsPkr])), [referensi.penyedia]);
  const berlaku = useMemo(() => aturanTahun(aturanPajak, tahun), [aturanPajak, tahun]);
  const semua = useMemo(() => kegiatan.filter(masukRekapPajak), [kegiatan]);
  const baris = useMemo<Baris[]>(
    () =>
      semua
        .filter((k) => diTahun(k.tanggal, tahun))
        .map((k) => {
          const ket: KeteranganPajak = {
            paket: k.paketId ? petaPaket.get(k.paketId) : undefined,
            jnsPenyedia: k.penyediaId ? petaJns.get(k.penyediaId) : undefined,
            rincian: petaHonor.get(k.id),
          };
          return { k, ket, h: hitungPajak(k, berlaku, petaPajak.get(k.id), ket) };
        }),
    [semua, tahun, berlaku, petaPajak, petaPaket, petaJns, petaHonor],
  );
  const barisDana = useMemo(() => baris.filter((b) => b.k.dana === dana), [baris, dana]);

  const q = cari.trim().toLowerCase();
  const cocokCari = (k: Kegiatan) => !q || [k.id, k.uraian, k.noDokumen, k.penyedia, k.mak, namaUnit(k.unit), k.pencairan?.nomor ?? ""].join(" ").toLowerCase().includes(q);
  const cocok = ({ k, h }: Baris) => (jenis === "Semua" || k.jenisDokumen === jenis) && (cara === "Semua" || h.cara === cara) && cocokCari(k);
  const tampil = barisDana.filter(cocok);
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
  const gantiDana = (d: Dana) => {
    pilihDana(d);
    hal.awal();
  };

  const bruto = jumlah(tampil, (b) => b.k.nilai);
  const ppn = jumlah(tampil, (b) => b.h.ppn);
  const pph = jumlah(tampil, (b) => b.h.pph);
  const perPph = JENIS_PPH.map((j) => ({ j, n: jumlah(tampil.filter((b) => b.h.pphJenis === j), (b) => b.h.pph) })).filter((x) => x.n > 0);
  const belum = barisDana.filter((b) => b.h.cara === "belum").length;
  const infoDana = (d: Dana) => {
    const xs = baris.filter((b) => b.k.dana === d);
    return `${xs.length} kegiatan · pajak ${rupiahSingkat(jumlah(xs, (b) => b.h.pajak))}`;
  };
  // tahun lain hanya diberitahukan bila tahun ini kosong atau ada yang dicari
  const tahunLain = q || baris.length === 0 ? semua.filter((k) => !diTahun(k.tanggal, tahun) && cocokCari(k)).map((k) => tahunTanggal(k.tanggal)) : [];
  const diatur = atur ? baris.find((b) => b.k.id === atur) : undefined;
  const kolom = kolomKegiatan(true) + 2 + (bisaAtur ? 1 : 0);

  return (
    <>
      <PageHead
        title="Pajak"
        subtitle="Rekap pajak semua belanja yang sudah dicairkan, kecuali Perjadin. Potongannya dicatat Operator Pajak per kegiatan."
        actions={<PilihTahun onGanti={hal.awal} />}
      />

      <PilihDana value={dana} onChange={gantiDana} info={{ RM: infoDana("RM"), BLU: infoDana("BLU") }} />

      <div className="stats">
        <div className="stat hot">
          <div className="lbl">Nilai belanja {dana}</div>
          <div className="big num">{rupiahSingkat(bruto)}</div>
          <div className="note">
            {tampil.length} kegiatan{adaFilter && " sesuai filter"}
          </div>
        </div>
        <div className="stat">
          <div className="lbl">PPN</div>
          <div className="big num">{rupiahSingkat(ppn)}</div>
          <div className="note">{tampil.filter((b) => b.h.ppn > 0).length} kegiatan dipotong</div>
        </div>
        <div className="stat">
          <div className="lbl">PPh</div>
          <div className="big num">{rupiahSingkat(pph)}</div>
          <div className="note">{perPph.length ? perPph.map((x) => `${namaPph(x.j)} ${rupiahSingkat(x.n)}`).join(" · ") : "Belum ada potongan"}</div>
        </div>
        <div className="stat">
          <div className="lbl">Total netto</div>
          <div className="big num">{rupiahSingkat(bruto - ppn - pph)}</div>
          <div className="note">Nilai belanja dikurangi pajak</div>
        </div>
      </div>

      <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Rekap pajak ${dana}`}>
        <div className="ph">
          <div>
            <h3>Rekap Pajak {dana}</h3>
            <p className="sub">
              {tampil.length} kegiatan · pajak {rupiah(ppn + pph)}
            </p>
          </div>
          <div className="tbar filter-kegiatan">
            <Saring<JenisDokumen | "Semua">
              label="Jenis dokumen"
              value={jenis}
              onChange={saring(setJenis)}
              opsi={[
                { value: "Semua", label: "Semua jenis dokumen" },
                ...JENIS_BERPAJAK.map((j) => ({ value: j.value, label: `${j.value} · ${barisDana.filter((b) => b.k.jenisDokumen === j.value).length}` })),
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
            Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) · {bisaAtur ? "Ikon pensil untuk mencatat pajak satu kegiatan." : "Anda dapat melihat rekap pajaknya."}
          </span>
        </p>
        {belum > 0 && (
          <p className="grafik-kosong pajak-belum" role="status">
            <Icon name="info" />
            <span>
              {belum} kegiatan {dana} belum diisi pajaknya dan masih dihitung Rp0.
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
        <DiTabelLain jumlah={adaFilter ? baris.filter((b) => b.k.dana === lain && cocok(b)).length : 0} dana={lain} satuan="kegiatan" onBuka={() => gantiDana(lain)} />
        <DiTahunLain tahun={tahunLain} satuan={q ? "kegiatan yang cocok" : "kegiatan yang sudah dicairkan"} onGanti={hal.awal} />
        <div className="tw stack">
          <table className="tabel-kegiatan tabel-pajak">
            <thead>
              <tr>
                <KepalaKegiatan tanpaDana />
                <th className="r">Pajak</th>
                <th className="r">Total Netto</th>
                {bisaAtur && <th className="th-aksi">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {tampil.length === 0 ? (
                <EmptyRow cols={kolom}>{barisDana.length ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.` : `Belum ada belanja ${dana} TA ${tahun} yang dicairkan.`}</EmptyRow>
              ) : (
                hal.tampil.map(({ k, h }) => (
                  <tr key={k.id}>
                    <SelKegiatan k={k} tanpaDana />
                    <td className="r num" data-label="Pajak">
                      <RincianPajak h={h} />
                    </td>
                    <td className="r num" data-label="Total Netto">
                      <b>{rupiah(h.netto)}</b>
                    </td>
                    {bisaAtur && (
                      <td className="full sel-aksi">
                        <div className="aksi-baris">
                          <div className="ikon-aksi">
                            <button type="button" className="ib-aksi" aria-label={`Atur pajak ${k.id}`} title={`Atur pajak ${k.id}`} onClick={() => setAtur(k.id)}>
                              <Icon name="edit" />
                            </button>
                          </div>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
            {tampil.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={kolomKegiatan(true) - 1}>Total {tampil.length} kegiatan</td>
                  <td className="r num">{rupiah(bruto)}</td>
                  <td className="r num">{rupiah(ppn + pph)}</td>
                  <td className="r num">{rupiah(bruto - ppn - pph)}</td>
                  {bisaAtur && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      </section>

      {diatur && <FormPajak key={diatur.k.id} k={diatur.k} h={diatur.h} aturan={berlaku} ket={diatur.ket} onClose={() => setAtur(null)} />}
    </>
  );
}

/** Jumlah pajak satu kegiatan beserta rincian PPN & PPh-nya */
function RincianPajak({ h }: { h: HasilPajak }) {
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
      <span title={h.catatan}>
        <Badge tone={CARA[h.cara].tone}>{CARA[h.cara].nama}</Badge>
      </span>
      {h.catatan && <small className="pajak-catatan">{h.catatan}</small>}
      {h.periksa && <small className="teks-peringatan">Nilai kegiatan berubah, periksa lagi PPh-nya</small>}
    </span>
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
    <Modal title="Atur pajak kegiatan" description={`${k.uraian} · ${k.noDokumen}`} submitLabel="Simpan" onSubmit={simpan} onClose={onClose} nonaktif={salah !== "" || (cara === "manual" && kosong)}>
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
