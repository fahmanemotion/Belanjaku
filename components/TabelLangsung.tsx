"use client";

/**
 * Menu Belanja, tabel kedua: honorarium, gaji, remunerasi, perjadin & invoice yang dicatat bendahara atau Operator Pencairan tanpa paket
 * pengadaan (izin belanja.langsung), beserta posisinya di alur Belanja → Validasi → Pajak → Pencairan → Pengesahan. Kwitansi/Kontrak lama yang dulu
 * dicatat tanpa paket (sebelum v83) ikut tampil di sini.
 * Isinya diubah atau dihapus pencatatnya sebelum dokumen aslinya divalidasi; sesudah itu lewat pengajuan perubahan.
 */
import { useMemo, useState } from "react";
import CetakKegiatan from "@/components/CetakKegiatan";
import FormBelanja, { KonfirmasiHapus } from "@/components/FormBelanja";
import Icon from "@/components/Icon";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { useMakBelumAda } from "@/components/usePokTahun";
import { DiTabelLain, EmptyRow, Paginasi, Saring, SearchBox, Status, TONE_BELANJA, useHalaman } from "@/components/ui";
import { JENIS_DOKUMEN, STATUS_BELANJA, adalahLangsung, cairOtomatis, diTahun, sebutSetor, tahunTanggal, type Dana } from "@/lib/data";
import { rupiah, tanggal } from "@/lib/format";
import { NAMA_POSISI } from "@/lib/pengadaan";
import type { JenisDokumen, Kegiatan, StatusBelanja } from "@/lib/types";

export default function TabelLangsung({ onPindahDana }: { onPindahDana: (d: Dana) => void }) {
  const { kegiatan, danaAktif: dana, tahunAktif: tahun, penggunaAktif, boleh, izinUbah, infoPengguna, namaUnit } = useStore();
  const makBelumAda = useMakBelumAda(tahun);
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [posisi, setPosisi] = useState<StatusBelanja | "Semua">("Semua");
  const [cari, setCari] = useState("");
  const [aksi, setAksi] = useState<{ k: Kegiatan; jenis: "ubah" | "hapus" | "cetak" } | null>(null);
  const lain: Dana = dana === "RM" ? "BLU" : "RM";

  const semua = useMemo(() => kegiatan.filter((k) => !k.paketId), [kegiatan]);
  const isi = useMemo(() => semua.filter((k) => k.dana === dana && diTahun(k.tanggal, tahun)), [semua, dana, tahun]);
  const q = cari.trim().toLowerCase();
  const cocok = (k: Kegiatan) =>
    (jenis === "Semua" || k.jenisDokumen === jenis) &&
    (posisi === "Semua" || k.status === posisi) &&
    (!q || [k.id, k.uraian, k.noDokumen, k.penyedia, k.mak, namaUnit(k.unit), k.pencairan?.nomor ?? "", k.pengesahan?.nomor ?? ""].join(" ").toLowerCase().includes(q));
  const baris = isi.filter(cocok);
  const hal = useHalaman(baris, `${dana}|${tahun}`);
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const adaFilter = jenis !== "Semua" || posisi !== "Semua" || cari !== "";
  const jenisAda = JENIS_DOKUMEN.filter((j) => adalahLangsung(j.value) || isi.some((k) => k.jenisDokumen === j.value));
  const total = baris.reduce((s, k) => s + k.nilai, 0);
  const tutup = () => setAksi(null);

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Honor, gaji, perjadin & invoice ${dana}`}>
      <div className="ph">
        <div>
          <h3>Honor, Gaji, Remunerasi, Perjadin &amp; Invoice {dana}</h3>
          <p className="sub">
            {baris.length} kegiatan · {rupiah(total)}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<StatusBelanja | "Semua">
            label="Posisi"
            value={posisi}
            onChange={saring(setPosisi)}
            opsi={[
              { value: "Semua", label: "Semua posisi" },
              // belanja RM dicairkan otomatis, jadi tidak pernah menunggu pencairan
              ...STATUS_BELANJA.filter((x) => x !== "Belum dicairkan" || !cairOtomatis(dana)).map((x) => ({ value: x, label: `${NAMA_POSISI[x]} · ${isi.filter((k) => k.status === x).length}` })),
            ]}
          />
          <Saring<JenisDokumen | "Semua">
            label="Jenis dokumen"
            value={jenis}
            onChange={saring(setJenis)}
            opsi={[{ value: "Semua", label: "Semua jenis dokumen" }, ...jenisAda.map((j) => ({ value: j.value, label: `${j.value} · ${isi.filter((k) => k.jenisDokumen === j.value).length}` }))]}
          />
          <SearchBox id="langsung-cari" value={cari} onChange={saring(setCari)} placeholder="Cari kegiatan, nomor, penerima" />
          {adaFilter && (
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                setJenis("Semua");
                setPosisi("Semua");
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
          {boleh("belanja.langsung")
            ? "Catatan Anda bisa diubah atau dihapus sampai dokumen aslinya divalidasi. Serahkan dokumen aslinya ke keuangan."
            : "Dicatat bendahara atau Operator Pencairan. Anda dapat memantau posisinya."}
        </span>
      </p>
      <DiTabelLain jumlah={adaFilter ? semua.filter((k) => k.dana === lain && diTahun(k.tanggal, tahun) && cocok(k)).length : 0} dana={lain} satuan="kegiatan" onBuka={() => onPindahDana(lain)} />
      <DiTahunLain tahun={adaFilter || isi.length === 0 ? semua.filter((k) => k.dana === dana && !diTahun(k.tanggal, tahun) && cocok(k)).map((k) => tahunTanggal(k.tanggal)) : []} satuan="kegiatan" onGanti={hal.awal} />
      <div className="tw stack">
        <table className="tabel-kegiatan tabel-langsung">
          <thead>
            <tr>
              <KepalaKegiatan tanpaDana nilai="Nilai Bruto" />
              <th>Posisi</th>
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {baris.length === 0 ? (
              <EmptyRow cols={kolomKegiatan(true) + 2}>
                {isi.length
                  ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.`
                  : `Belum ada honorarium, gaji, remunerasi, perjadin, atau invoice ${dana} TA ${tahun}.${boleh("belanja.langsung") ? " Klik Catat Honor, Gaji, Perjadin & Invoice di atas untuk menambah." : ""}`}
              </EmptyRow>
            ) : (
              hal.tampil.map((k) => (
                <tr key={k.id} data-kegiatan={k.id}>
                  <SelKegiatan k={k} tanpaDana makBelumAda={!k.pengesahan && makBelumAda(k.mak)} />
                  <td data-label="Posisi">
                    <Status tone={TONE_BELANJA[k.status]}>{NAMA_POSISI[k.status]}</Status>
                    <span className="oleh">
                      {k.pengesahan?.nomor ?? k.pencairan?.nomor ?? `${tanggal(k.tanggal)}, ${infoPengguna(k.dibuatOleh).nama}`}
                    </span>
                    {k.status === "Menunggu dokumen" && <span className="oleh">{sebutSetor(k)}</span>}
                    {k.status !== "Diperbaiki" && <TandaPerubahan k={k} />}
                  </td>
                  <td className="full sel-aksi">
                    <div className="aksi-baris">
                      <div className="ikon-aksi">
                        {izinUbah(k).boleh && (
                          <>
                            <button type="button" className="ib-aksi" aria-label={`Ubah ${k.id}`} title={`Ubah ${k.id}`} onClick={() => setAksi({ k, jenis: "ubah" })}>
                              <Icon name="edit" />
                            </button>
                            <button type="button" className="ib-aksi bahaya" aria-label={`Hapus ${k.id}`} title={`Hapus ${k.id}`} onClick={() => setAksi({ k, jenis: "hapus" })}>
                              <Icon name="trash" />
                            </button>
                          </>
                        )}
                        <TombolPerubahan k={k} />
                        <button type="button" className="ib-aksi" aria-label={`Cetak ${k.id}`} title={`Cetak lembar dokumen ${k.id}`} onClick={() => setAksi({ k, jenis: "cetak" })}>
                          <Icon name="print" />
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {baris.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={kolomKegiatan(true) - 1}>Total {baris.length} kegiatan</td>
                <td className="r num">{rupiah(total)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {aksi?.jenis === "ubah" && (
        <FormBelanja
          awal={aksi.k}
          langsung={adalahLangsung(aksi.k.jenisDokumen)}
          onClose={tutup}
          onSaved={(d) => {
            tutup();
            if (d === lain) onPindahDana(lain);
          }}
        />
      )}
      {aksi?.jenis === "hapus" && <KonfirmasiHapus k={aksi.k} onClose={tutup} />}
      {aksi?.jenis === "cetak" && <CetakKegiatan k={aksi.k} onClose={tutup} />}
    </section>
  );
}
