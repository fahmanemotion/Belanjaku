"use client";

/**
 * BLOKIR ANGGARAN MANUAL — bagian menu Perencanaan
 * Pilih KRO → RO → Komponen → Sub Komponen → Akun → Detail (tingkat yang pilihannya hanya satu terpilih otomatis; bila sumber
 * dana dipilih, semua tingkat hanya menampilkan yang punya akun dana itu),
 * lalu isi nilai blokir dan keterangannya. Blokir manual menggantikan Lock Pagu FA Detail untuk detail itu,
 * sehingga sisa anggaran (Dashboard, Kertas Kerja POK, pengesahan) ikut berkurang. Diisi Perencanaan / Administrator.
 */
import { useMemo, useRef, useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { EmptyRow, InputRupiah, Modal, Paginasi, Saring, useHalaman } from "@/components/ui";
import type { PokTahun } from "@/components/usePokTahun";
import { TINGKAT, detailFa, opsiDetail, opsiTingkat, type Opsi } from "@/lib/blokir";
import { akunSesuaiDana, jumlah, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat, tanggalJam } from "@/lib/format";
import { akunDariMak, type DataPok } from "@/lib/mak";
import type { BlokirManual } from "@/lib/types";

const URUT = ["kro", "ro", "komponen", "sub", "mak", "item"] as const;
type Kunci = (typeof URUT)[number];
type Pilihan = Record<Kunci, string>;
const KOSONG: Pilihan = { kro: "", ro: "", komponen: "", sub: "", mak: "", item: "" };
/** nilai pilihan detail untuk "seluruh MAK" (MAK tanpa rincian item; disimpan sebagai no_item "") */
const SELURUH_MAK = "*";

/** Pilihan efektif tiap tingkat: pilihan pengguna bila masih valid, atau otomatis bila hanya ada satu pilihan */
function susunPilihan(d: DataPok | null, pilih: Pilihan) {
  const nilai: Pilihan = { ...KOSONG };
  const opsi = {} as Record<Kunci, Opsi[]>;
  let induk = "";
  let lanjut = Boolean(d);
  for (const t of TINGKAT) {
    const o = lanjut && d ? opsiTingkat(d, induk, t.segmen) : [];
    opsi[t.kunci] = o;
    const v = o.some((x) => x.kode === pilih[t.kunci]) ? pilih[t.kunci] : o.length === 1 ? o[0].kode : "";
    nilai[t.kunci] = v;
    lanjut = lanjut && v !== "";
    induk = v;
  }
  const detail = d && nilai.mak ? opsiDetail(d, nilai.mak).map((x) => ({ ...x, kode: x.kode || SELURUH_MAK })) : [];
  opsi.item = detail;
  nilai.item = detail.some((x) => x.kode === pilih.item) ? pilih.item : detail.length === 1 ? detail[0].kode : "";
  return { nilai, opsi };
}

const labelDetail = (b: Pick<BlokirManual, "kodeMak" | "noItem">) => `${b.kodeMak}${b.noItem ? ` #${b.noItem}` : ""}`;

/** Pilihan tingkat → isi Combobox: label berkode, pagu di kanan, KRO dikelompokkan per kegiatan */
const keCombo = (o: Opsi): OpsiCombo => ({ value: o.kode, label: o.label, info: rupiahSingkat(o.pagu), grup: o.grup });

/** Teks kotak pilihan: jumlah pilihan, atau tingkat di atasnya yang perlu dipilih dulu */
const tempatTeks = (nama: string, n: number, induk?: string) =>
  n ? `Pilih ${nama} (${n} pilihan)` : induk ? `Pilih ${induk} dulu` : "Tidak ada pilihan";

export default function BlokirAnggaran({ tahun, pok }: { /** tahun anggaran terpilih */ tahun: number; pok: PokTahun }) {
  const { dataPok, dataFa: dataPokFa } = pok;
  const { blokir, boleh, simpanBlokir, infoPengguna, toast } = useStore();
  const bisaIsi = boleh("target.kelola");
  const formRef = useRef<HTMLDivElement>(null);

  const [pilih, setPilih] = useState<Pilihan>(KOSONG);
  const [dana, setDana] = useState<"Semua" | Dana>("Semua");
  /** FA Detail yang akunnya sesuai sumber dana terpilih */
  const faDana = useMemo(
    () => (dataPokFa && dana !== "Semua" ? { ...dataPokFa, mak: dataPokFa.mak.filter(([kode]) => akunSesuaiDana(akunDariMak(kode), dana)) } : dataPokFa),
    [dataPokFa, dana],
  );
  const { nilai: sel, opsi } = useMemo(() => susunPilihan(faDana, pilih), [faDana, pilih]);
  const noItem = sel.item === SELURUH_MAK ? "" : sel.item;
  const adaDetail = sel.mak !== "" && sel.item !== "";
  const fa = adaDetail ? detailFa(dataPokFa, sel.mak, noItem) : null;
  const tersimpan = adaDetail ? blokir.find((b) => b.tahun === tahun && b.kodeMak === sel.mak && b.noItem === noItem) : undefined;

  // Isian nilai & keterangan mengikuti detail terpilih (terisi blokir tersimpan bila ada) sampai pengguna mengetik
  const kunciDetail = `${tahun}|${sel.mak}|${sel.item}`;
  const [ketikan, setKetikan] = useState<{ kunci: string; nilai: string; ket: string } | null>(null);
  const isian =
    ketikan?.kunci === kunciDetail ? ketikan : { kunci: kunciDetail, nilai: tersimpan ? String(tersimpan.nilai) : "", ket: tersimpan?.keterangan ?? "" };
  const ubahIsian = (x: Partial<{ nilai: string; ket: string }>) => setKetikan({ ...isian, ...x });
  const [menyimpan, setMenyimpan] = useState(false);
  const [akanHapus, setAkanHapus] = useState<BlokirManual | null>(null);

  const pilihTingkat = (k: Kunci, v: string) => {
    const i = URUT.indexOf(k);
    setPilih((prev) => Object.fromEntries(URUT.map((u, j) => [u, j < i ? sel[u] || prev[u] : j === i ? v : ""])) as Pilihan);
  };
  const ubah = (b: BlokirManual) => {
    const s = b.kodeMak.split(".");
    if (dana !== "Semua" && !akunSesuaiDana(akunDariMak(b.kodeMak), dana)) setDana("Semua");
    setPilih({
      kro: s.slice(0, 2).join("."),
      ro: s.slice(0, 3).join("."),
      komponen: s.slice(0, 4).join("."),
      sub: s.slice(0, 5).join("."),
      mak: b.kodeMak,
      item: b.noItem || SELURUH_MAK,
    });
    setKetikan(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const angka = Number(isian.nilai || 0);
  const galat = !fa
    ? ""
    : angka <= 0
      ? "Isi nilai blokir lebih dari Rp0."
      : angka > fa.pagu
        ? `Blokir melebihi pagu detail ${rupiah(fa.pagu)}.`
        : "";
  const peringatan = fa && !galat && angka > fa.pagu - fa.realisasi ? "Blokir melebihi pagu yang belum terealisasi — sisa anggaran detail ini menjadi minus." : "";
  const berubah = !tersimpan || tersimpan.nilai !== angka || tersimpan.keterangan !== isian.ket.trim();
  /** blokir yang dipakai menghitung sisa: isian yang valid, atau blokir yang berlaku sekarang */
  const blokirHitung = fa ? (isian.nilai && !galat ? angka : (tersimpan?.nilai ?? fa.lockFa)) : 0;
  const sisaSetelah = fa ? fa.pagu - blokirHitung - fa.realisasi : 0;

  const simpan = async () => {
    if (!fa || galat) return;
    setMenyimpan(true);
    const r = await simpanBlokir({ tahun, kodeMak: sel.mak, noItem, nilai: angka, keterangan: isian.ket });
    setMenyimpan(false);
    if (!r) return;
    setKetikan(null);
    toast(r.berubah ? `Blokir ${rupiah(angka)} tersimpan untuk ${fa.uraian}` : "Belum ada perubahan untuk disimpan");
  };

  const daftar = useMemo(
    () =>
      blokir
        .filter((b) => b.tahun === tahun)
        .map((b) => ({ ...b, fa: detailFa(dataPokFa, b.kodeMak, b.noItem) }))
        .sort((a, b) => a.kodeMak.localeCompare(b.kodeMak) || a.noItem.localeCompare(b.noItem)),
    [blokir, tahun, dataPokFa],
  );
  const hal = useHalaman(daftar, String(tahun));
  const totalManual = jumlah(daftar.filter((b) => b.fa).map((b) => b.nilai));
  const totalBlokir = jumlah((dataPok?.mak ?? []).map((m) => m[2]));

  if (!dataPokFa) {
    return (
      <section className="panel" aria-label="Blokir anggaran">
        <div className="ph">
          <div>
            <h3>Blokir Anggaran · input manual per detail</h3>
            <p className="sub">
              {pok.memuat ? `Memuat FA Detail TA ${tahun}…` : `Upload FA Detail TA ${tahun} terlebih dahulu; blokir dipilih dari KRO sampai detail item FA Detail.`}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" aria-label="Blokir anggaran">
      <div className="ph">
        <div>
          <h3>Blokir Anggaran · input manual per detail</h3>
          <p className="sub">
            TA {tahun} · FA Detail {dataPokFa.sumber.periode || "-"} · total blokir <b className="num">{rupiah(totalBlokir)}</b>
            {daftar.length > 0 && ` · ${daftar.length} detail diblokir manual (${rupiah(totalManual)})`}
          </p>
        </div>
      </div>

      {bisaIsi && (
        <div className="blokir-form" ref={formRef}>
          <div className="blokir-kepala">
            <b>Pilih detail anggaran yang diblokir</b>
            <Saring<"Semua" | Dana>
              label="Sumber dana"
              value={dana}
              onChange={(d) => {
                setDana(d);
                setKetikan(null);
              }}
              opsi={[
                { value: "Semua", label: "Semua dana" },
                { value: "RM", label: "RM" },
                { value: "BLU", label: "BLU" },
              ]}
            />
            {sel.kro && (
              <button
                type="button"
                className="btn soft sm"
                onClick={() => {
                  setPilih(KOSONG);
                  setKetikan(null);
                }}
              >
                Ulangi pilihan
              </button>
            )}
          </div>
          <div className="form blokir-pilih">
            {TINGKAT.map((t, i) => (
              <label key={t.kunci}>
                {t.nama}
                <Combobox
                  value={sel[t.kunci]}
                  onChange={(v) => pilihTingkat(t.kunci, v)}
                  opsi={opsi[t.kunci].map(keCombo)}
                  placeholder={tempatTeks(t.nama, opsi[t.kunci].length, TINGKAT[i - 1]?.nama)}
                  disabled={!opsi[t.kunci].length}
                  kosong={`${t.nama} tidak ditemukan`}
                />
              </label>
            ))}
            <label>
              Detail
              <Combobox
                value={sel.item}
                onChange={(v) => pilihTingkat("item", v)}
                opsi={opsi.item.map(keCombo)}
                placeholder={tempatTeks("detail", opsi.item.length, "Akun")}
                disabled={!opsi.item.length}
                kosong="Detail tidak ditemukan"
              />
            </label>
          </div>

          {fa ? (
            <div className="blokir-detail">
              <div className="blokir-angka">
                <div>
                  <span>Detail</span>
                  <b>{fa.uraian}</b>
                  <small className="mono">{labelDetail({ kodeMak: sel.mak, noItem })}</small>
                </div>
                <div>
                  <span>Pagu detail</span>
                  <b className="num">{rupiah(fa.pagu)}</b>
                </div>
                <div>
                  <span>Lock Pagu SAKTI</span>
                  <b className="num">{rupiah(fa.lockFa)}</b>
                </div>
                <div>
                  <span>Realisasi</span>
                  <b className="num">{rupiah(fa.realisasi)}</b>
                </div>
                <div>
                  <span>Sisa setelah blokir</span>
                  <b className={`num ${sisaSetelah < 0 ? "bad" : "good"}`}>{rupiah(sisaSetelah)}</b>
                </div>
              </div>
              <div className="form blokir-isi">
                <label>
                  Nilai blokir (Rp)
                  <InputRupiah value={isian.nilai} onChange={(d) => ubahIsian({ nilai: d })} aria-label="Nilai blokir" aria-invalid={Boolean(isian.nilai) && Boolean(galat)} />
                </label>
                <label>
                  Keterangan
                  <input
                    value={isian.ket}
                    maxLength={300}
                    placeholder="mis. Blokir efisiensi belanja (surat …)"
                    onChange={(e) => ubahIsian({ ket: e.target.value })}
                  />
                </label>
                <div className="blokir-tombol">
                  <button type="button" className="btn soft sm" onClick={() => ubahIsian({ nilai: String(fa.pagu - fa.realisasi > 0 ? fa.pagu - fa.realisasi : 0) })}>
                    Blokir semua sisa
                  </button>
                  {tersimpan && (
                    <button type="button" className="btn danger sm" onClick={() => setAkanHapus(tersimpan)}>
                      <Icon name="trash" />
                      Lepas blokir
                    </button>
                  )}
                  <button type="button" className="btn acc" onClick={simpan} disabled={menyimpan || Boolean(galat) || !berubah}>
                    <Icon name="check" />
                    {menyimpan ? "Menyimpan…" : tersimpan ? "Simpan Perubahan" : "Simpan Blokir"}
                  </button>
                </div>
              </div>
              {isian.nilai && galat ? (
                <p className="blokir-pesan bad">{galat}</p>
              ) : peringatan ? (
                <p className="blokir-pesan">{peringatan}</p>
              ) : (
                <p className="note">
                  {tersimpan
                    ? `Blokir manual ${rupiah(tersimpan.nilai)} sudah tercatat ${tanggalJam(tersimpan.diubah)} oleh ${tersimpan.diubahOleh ? infoPengguna(tersimpan.diubahOleh).nama : "-"}.`
                    : "Blokir manual menggantikan Lock Pagu SAKTI untuk detail ini dan mengurangi sisa anggarannya."}
                </p>
              )}
            </div>
          ) : (
            <p className="note blokir-petunjuk">
              Pilih KRO, lalu RO, Komponen, Sub Komponen, Akun, sampai Detail; tiap daftar bisa dicari dengan kode atau nama. Tingkat yang pilihannya hanya satu terisi
              otomatis.
            </p>
          )}
        </div>
      )}

      <section className="ada-paginasi" ref={hal.ref} aria-label="Daftar blokir manual">
      <div className="tw">
        <table className="narrow blokir-tabel">
          <thead>
            <tr>
              <th>MAK / Detail</th>
              <th className="r">Pagu detail</th>
              <th className="r">Blokir</th>
              <th>Keterangan</th>
              <th>Diubah</th>
              {bisaIsi && <th className="r">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {daftar.length ? (
              hal.tampil.map((b) => (
                <tr key={`${b.kodeMak}#${b.noItem}`}>
                  <td>
                    <b>{b.fa?.uraian ?? (b.uraian || "-")}</b>
                    <small className="mono">{labelDetail(b)}</small>
                    {!b.fa && <span className="badge w">Tidak ada di FA Detail aktif · tidak berlaku</span>}
                  </td>
                  <td className="r num">{b.fa ? rupiah(b.fa.pagu) : "—"}</td>
                  <td className="r num">
                    <b>{rupiah(b.nilai)}</b>
                  </td>
                  <td className="blokir-ket">{b.keterangan || "-"}</td>
                  <td>
                    {tanggalJam(b.diubah)}
                    <small>{b.diubahOleh ? infoPengguna(b.diubahOleh).nama : "-"}</small>
                  </td>
                  {bisaIsi && (
                    <td className="sel-aksi-ref">
                      <button type="button" className="ib-aksi" aria-label={`Ubah blokir ${labelDetail(b)}`} title="Ubah blokir" onClick={() => ubah(b)}>
                        <Icon name="edit" />
                      </button>
                      <button type="button" className="ib-aksi bahaya" aria-label={`Lepas blokir ${labelDetail(b)}`} title="Lepas blokir" onClick={() => setAkanHapus(b)}>
                        <Icon name="trash" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            ) : (
              <EmptyRow cols={bisaIsi ? 6 : 5}>Belum ada blokir manual untuk TA {tahun}.</EmptyRow>
            )}
          </tbody>
        </table>
      </div>
      {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={daftar.length} ukuran={hal.ukuran} satuan="detail" onPindah={hal.pindah} />}
      </section>

      {akanHapus && <LepasBlokir b={akanHapus} onClose={() => setAkanHapus(null)} />}
    </section>
  );
}

function LepasBlokir({ b, onClose }: { b: BlokirManual; onClose: () => void }) {
  const { hapusBlokir, toast } = useStore();
  const lepas = async () => {
    if (!(await hapusBlokir(b.tahun, b.kodeMak, b.noItem))) return;
    toast(`Blokir ${labelDetail(b)} dilepas`);
    onClose();
  };
  return (
    <Modal
      title="Lepas blokir anggaran"
      description="Blokir manual detail ini dihapus; blokirnya kembali mengikuti Lock Pagu FA Detail SAKTI. Tercatat di Riwayat Aktivitas."
      submitLabel="Lepas blokir"
      onSubmit={lepas}
      onClose={onClose}
      bahaya
    >
      <div className="full ringkas">
        <div>
          <span>Detail</span>
          <b>{b.uraian || "-"}</b>
        </div>
        <div>
          <span>MAK</span>
          <b className="mono">{labelDetail(b)}</b>
        </div>
        <div className="total">
          <span>Blokir</span>
          <b className="num">{rupiah(b.nilai)}</b>
        </div>
      </div>
    </Modal>
  );
}
