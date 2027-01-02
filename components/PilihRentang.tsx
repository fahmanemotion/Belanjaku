"use client";

/**
 * Filter rentang tanggal Dashboard: pilihan cepat (hari ini, 7 hari terakhir, bulan, triwulan) atau tanggal sendiri lewat jendela kecil.
 * Aturan tanggalnya di lib/rentang.ts.
 */
import { useMemo, useState } from "react";
import { Field, Modal, PilihCombo } from "@/components/ui";
import { hariIni } from "@/lib/format";
import { SEMUA_TANGGAL, opsiRentang, pilihanSendiri, rentangPilihan, teksRentang, type PilihanRentang, type Rentang } from "@/lib/rentang";

const SENDIRI = "sendiri";

export default function PilihRentang({ tahun, pilihan, onGanti }: { tahun: number; pilihan: PilihanRentang; onGanti: (p: PilihanRentang) => void }) {
  const [buka, setBuka] = useState(false);
  const kini = hariIni();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `kini`: pilihan "Hari ini" ikut berganti bila halaman terbuka melewati tengah malam
  const cepat = useMemo(() => opsiRentang(tahun), [tahun, kini]);
  const aktif = rentangPilihan(pilihan, tahun);
  const adaDiDaftar = cepat.some((o) => o.value === pilihan);

  return (
    <>
      <PilihCombo<string>
        label="Rentang tanggal"
        pas
        title="Rentang tanggal kegiatan dan realisasi FA Detail"
        kelas={`sel-bulan sel-bulan-saja sel-rentang ${aktif ? "aktif" : ""}`}
        // tanggal sendiri tidak ada di daftar: yang tampil di kotak langsung tanggalnya
        value={!aktif ? SEMUA_TANGGAL : adaDiDaftar ? pilihan : teksRentang(aktif)}
        onChange={(v) => (v === SENDIRI ? setBuka(true) : onGanti(v))}
        opsi={[
          { value: SEMUA_TANGGAL, label: "Semua tanggal" },
          { value: SENDIRI, label: "Pilih tanggal sendiri…", info: aktif && !adaDiDaftar ? teksRentang(aktif) : undefined },
          ...cepat.map((o) => ({ value: o.value, label: o.label, grup: o.grup, tampil: teksRentang(o) })),
        ]}
      />
      {buka && (
        <JendelaRentang
          tahun={tahun}
          awal={aktif ?? { dari: kini.startsWith(`${tahun}-`) ? `${kini.slice(0, 8)}01` : `${tahun}-01-01`, sampai: kini.startsWith(`${tahun}-`) ? kini : `${tahun}-12-31` }}
          onClose={() => setBuka(false)}
          onPilih={(r) => {
            onGanti(pilihanSendiri(r));
            setBuka(false);
          }}
        />
      )}
    </>
  );
}

function JendelaRentang({ tahun, awal, onPilih, onClose }: { tahun: number; awal: Rentang; onPilih: (r: Rentang) => void; onClose: () => void }) {
  const [dari, setDari] = useState(awal.dari);
  const [sampai, setSampai] = useState(awal.sampai);
  const batas = { min: `${tahun}-01-01`, max: `${tahun}-12-31` };
  const lengkap = dari !== "" && sampai !== "";
  const diLuar = [dari, sampai].some((t) => t !== "" && (t < batas.min || t > batas.max));
  const salah = diLuar ? `Tanggalnya harus di tahun anggaran ${tahun}. Untuk tahun lain, ganti dulu pilihan TA.` : lengkap && dari > sampai ? "Tanggal awal tidak boleh setelah tanggal akhir." : "";

  return (
    <Modal
      title="Rentang Tanggal"
      description={`Pilih tanggal awal dan akhir di tahun anggaran ${tahun}.`}
      submitLabel="Terapkan"
      onSubmit={() => onPilih({ dari, sampai })}
      onClose={onClose}
      nonaktif={!lengkap || salah !== ""}
    >
      <Field label="Dari tanggal">
        <input type="date" {...batas} value={dari} onChange={(e) => setDari(e.target.value)} />
      </Field>
      <Field label="Sampai tanggal">
        <input type="date" {...batas} value={sampai} onChange={(e) => setSampai(e.target.value)} />
      </Field>
      {salah ? (
        <p className="peringatan-isian" role="alert">
          {salah}
        </p>
      ) : (
        <p className="peringatan-isian netral">
          Berlaku untuk kartu Belanja BLU &amp; RM, Kegiatan Belanja, Kegiatan Unit (tanggal Nota Dinas atau dokumennya), dan realisasi di kartu Pagu Belanja. Grafik dan target tetap per bulan.
        </p>
      )}
    </Modal>
  );
}
