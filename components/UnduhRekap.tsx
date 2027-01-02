"use client";

/**
 * Tombol Download di menu Belanja, Pencairan, dan Pengesahan: membuka jendela berisi pilihan sumber dana, jenis dokumen, status,
 * dan tanggal, lalu mengunduh rekapnya dalam bentuk Excel (satu lembar per sumber dana). Isinya disusun di lib/unduhRekap.ts.
 * Tahun anggarannya mengikuti pilihan tahun di menu.
 */
import { useMemo, useState } from "react";
import Combobox from "@/components/Combobox";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { Field, Modal } from "@/components/ui";
import { usePajak } from "@/components/usePajak";
import { DAFTAR_DANA, INSTANSI, NAMA_DANA, type Dana } from "@/lib/data";
import { rupiah } from "@/lib/format";
import { opsiPeriode } from "@/lib/rentang";
import { JUDUL_MENU, NAMA_ACUAN, lembarRekap, namaBerkasRekap, opsiJenis, opsiStatus, saringRekap, type AcuanTanggal, type MenuRekap, type SaringanRekap } from "@/lib/unduhRekap";
import { buatXlsx, simpanBerkas } from "@/lib/xlsx";

const SEMUA = "Semua";

export default function TombolUnduhRekap({ menu }: { menu: MenuRekap }) {
  const [buka, setBuka] = useState(false);
  return (
    <>
      <button type="button" className="btn soft" onClick={() => setBuka(true)} title={`Unduh rekap ${JUDUL_MENU[menu]} dalam bentuk Excel`}>
        <Icon name="download" />
        Download
      </button>
      {buka && <JendelaUnduh menu={menu} onClose={() => setBuka(false)} />}
    </>
  );
}

function JendelaUnduh({ menu, onClose }: { menu: MenuRekap; onClose: () => void }) {
  const { paket, kegiatan, rekap, barisBelanja, referensi, namaUnit, namaAkun, danaAktif, tahunAktif: tahun, toast } = useStore();
  const { potongan } = usePajak();
  const jenisAda = opsiJenis();
  const periodeAda = useMemo(() => opsiPeriode(tahun), [tahun]);
  const [dana, setDana] = useState<Dana | typeof SEMUA>(danaAktif);
  const [jenis, setJenis] = useState<string[]>(jenisAda.map((j) => j.value));
  const [status, setStatus] = useState(SEMUA);
  const [acuanDipilih, setAcuan] = useState<AcuanTanggal>("proses");
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");

  const belanja = menu === "belanja";
  // yang masih menunggu belum punya tanggal pencairan / pengesahan, jadi disaring menurut tanggal dokumennya
  const acuanTetap = !belanja && status === "Tunggu";
  const saringan: SaringanRekap = { dana: dana === SEMUA ? DAFTAR_DANA : [dana], jenis, status, acuan: acuanTetap ? "dokumen" : acuanDipilih, dari, sampai };
  const hasil = saringRekap(menu, saringan, {
    tahun,
    paket,
    kegiatan,
    rekap,
    namaUnit,
    namaAkun,
    potongan,
    namaPenyedia: (id) => referensi.penyedia.find((x) => x.id === id)?.nama,
  });

  const satuan = "kegiatan";
  const banyak = hasil.reduce((n, h) => n + h.baris.length, 0);
  const tanpaTanggal = hasil.reduce((n, h) => n + h.tanpaTanggal, 0);
  const terbalik = dari !== "" && sampai !== "" && dari > sampai;
  const menungguHps = belanja ? barisBelanja.filter((b) => b.tahun === tahun && jenis.includes(b.alur) && saringan.dana.includes(b.dana as Dana)).length : 0;
  const periode = periodeAda.find((p) => p.dari === dari && p.sampai === sampai);
  const semuaJenis = jenis.length === jenisAda.length;
  const teksJenis = semuaJenis ? "Semua jenis dokumen" : jenis.length === 1 ? (jenisAda.find((j) => j.value === jenis[0])?.label ?? "") : jenis.length ? `${jenis.length} jenis dokumen` : "";
  const gantiJenis = (v: string) => {
    if (v === SEMUA) return setJenis(semuaJenis ? [] : jenisAda.map((j) => j.value));
    setJenis(jenis.includes(v) ? jenis.filter((x) => x !== v) : [...jenis, v]);
  };

  const unduh = () => {
    simpanBerkas(buatXlsx(lembarRekap(menu, saringan, tahun, hasil, INSTANSI)), namaBerkasRekap(menu, saringan, tahun));
    toast(`Rekap ${JUDUL_MENU[menu]} diunduh: ${banyak} ${satuan}`);
    onClose();
  };

  return (
    <Modal
      title={`Download Rekap ${JUDUL_MENU[menu]}`}
      description={`Tabel Excel tahun anggaran ${tahun}, satu lembar per sumber dana.`}
      submitLabel="Download Excel"
      onSubmit={unduh}
      onClose={onClose}
      nonaktif={banyak === 0 || terbalik}
    >
      <Field label="Sumber dana">
        <Combobox
          value={dana}
          onChange={(v) => setDana(v as Dana | typeof SEMUA)}
          opsi={[...DAFTAR_DANA.map((d) => ({ value: d as string, label: `${d} (${NAMA_DANA[d]})` })), { value: SEMUA, label: "RM dan BLU" }]}
          tanpaPapanKetik
        />
      </Field>
      <Field label="Jenis dokumen">
        <Combobox
          value={teksJenis}
          dipilih={[...(semuaJenis ? [SEMUA] : []), ...jenis]}
          onChange={gantiJenis}
          opsi={[{ value: SEMUA, label: "Semua jenis dokumen" }, ...jenisAda]}
          placeholder="Pilih jenis dokumen"
          tanpaPapanKetik
        />
      </Field>
      <Field label="Status">
        <Combobox value={status} onChange={setStatus} opsi={[{ value: SEMUA, label: "Semua status" }, ...opsiStatus(menu)]} tanpaPapanKetik />
      </Field>
      {!belanja && (
        <Field label="Tanggal yang dipakai">
          <Combobox
            value={saringan.acuan}
            onChange={(v) => setAcuan(v as AcuanTanggal)}
            opsi={(["proses", "dokumen"] as const).map((a) => ({ value: a, label: NAMA_ACUAN[menu][a] }))}
            disabled={acuanTetap}
            tanpaPapanKetik
          />
        </Field>
      )}
      <Field label={belanja ? "Periode nota dinas / dokumen" : "Periode"} full={!belanja}>
        <Combobox
          value={periode?.value ?? "Tanggal pilihan sendiri"}
          onChange={(v) => {
            const p = periodeAda.find((x) => x.value === v);
            if (!p) return;
            setDari(p.dari);
            setSampai(p.sampai);
          }}
          opsi={periodeAda}
          tanpaPapanKetik
        />
      </Field>
      <Field label="Dari tanggal">
        <input type="date" value={dari} onChange={(e) => setDari(e.target.value)} />
      </Field>
      <Field label="Sampai tanggal">
        <input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} />
      </Field>

      {terbalik ? (
        <p className="peringatan-isian" role="alert">
          Tanggal awal tidak boleh setelah tanggal akhir.
        </p>
      ) : (
        <div className="peringatan-isian netral unduh-isi" role="status">
          {hasil.map((h) => (
            <div key={h.dana}>
              <span>
                {JUDUL_MENU[menu]} {h.dana}
              </span>
              <span>
                {h.baris.length} {satuan}
              </span>
              <b className="num">{rupiah(h.total)}</b>
            </div>
          ))}
          {banyak === 0 && <small>{jenis.length === 0 ? "Pilih minimal satu jenis dokumen." : "Tidak ada data yang cocok dengan pilihan ini."}</small>}
          {tanpaTanggal > 0 && (
            <small>
              {tanpaTanggal} kegiatan tidak ikut karena belum punya {NAMA_ACUAN[menu][saringan.acuan].toLowerCase()}. Pilih “{NAMA_ACUAN[menu].dokumen}” bila ingin menyertakannya.
            </small>
          )}
          {menungguHps > 0 && <small>{menungguHps} catatan yang masih menunggu HPS tidak ikut karena nilainya belum ada.</small>}
        </div>
      )}
    </Modal>
  );
}
