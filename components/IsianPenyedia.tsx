"use client";

/**
 * Isian penyedia: pilih dari Referensi atau tulis penyedia baru, lalu lengkapi data yang dicetak di dokumen.
 * Dipakai Surat Pesanan (Kwitansi), Undangan (Kontrak), dan baris isian di menu Belanja. Data yang diisi ikut tersimpan di Referensi.
 */
import { useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import { useStore } from "@/components/StoreProvider";
import { Field, InputNpwp } from "@/components/ui";
import { dataPenyedia, kurangPenyedia, salahPenyedia } from "@/lib/pengadaan";
import type { DataPenyedia } from "@/lib/types";

const PENYEDIA_BARU = "__baru";
const penyediaKosong = (): DataPenyedia => ({ nama: "", pimpinan: "", jabatan: "Direktur", alamat: "", kota: "Makassar", npwp: "", bank: "", rekening: "" });

/** `idAwal`: penyedia paket yang sedang diubah (tetap bisa dipilih walaupun sudah tidak aktif); `dataAwal`: datanya bila belum tersimpan di Referensi */
export function useIsianPenyedia(idAwal?: string, dataAwal?: DataPenyedia) {
  const { referensi } = useStore();
  const dari = (id?: string) => dataPenyedia(referensi.penyedia.find((x) => x.id === id)) ?? penyediaKosong();
  const [pilih, setPilih] = useState(idAwal ?? (dataAwal ? PENYEDIA_BARU : ""));
  const [d, setD] = useState<DataPenyedia>(() => dataAwal ?? dari(idAwal));
  const baru = pilih === PENYEDIA_BARU;
  const opsi: OpsiCombo[] = [
    ...referensi.penyedia.filter((x) => x.aktif || x.id === idAwal).map((x) => ({ value: x.id, label: x.aktif ? x.nama : `${x.nama} (tidak aktif)` })),
    { value: PENYEDIA_BARU, label: "+ Penyedia baru (belum ada di Referensi)", tetap: true },
  ];
  /** keliru ketik diketahui sebelum dikirim */
  const salah =
    baru && referensi.penyedia.some((x) => x.nama.trim().toLowerCase() === d.nama.trim().toLowerCase())
      ? `Penyedia ${d.nama.trim()} sudah ada di Referensi. Pilih dari daftar penyedia.`
      : salahPenyedia(d);
  return {
    pilih,
    d,
    baru,
    opsi,
    ganti: (id: string) => {
      setPilih(id);
      setD(dari(id));
    },
    isi: (k: keyof DataPenyedia) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value })),
    /** datanya berbeda dari Referensi (penyedia baru, atau ada yang dilengkapi di sini) */
    diubah: baru || (!!pilih && JSON.stringify(d) !== JSON.stringify(dari(pilih))),
    /** isian yang belum lengkap, untuk pesan "Lengkapi …" */
    kurang: [!pilih && "penyedia", baru && !d.nama.trim() && "nama penyedia", ...(pilih ? kurangPenyedia(d) : [])],
    /** pesan bila isiannya lengkap tetapi keliru */
    salah,
    kirim: { ...d, id: baru ? undefined : pilih } as DataPenyedia,
  };
}

export default function IsianPenyedia({
  isian,
  label = "Penyedia",
  dataSaja = false,
}: {
  isian: ReturnType<typeof useIsianPenyedia>;
  label?: string;
  /** pilihan penyedianya sudah ada di tempat lain (baris isian di menu Belanja) */
  dataSaja?: boolean;
}) {
  const { pilih, d, baru, opsi, ganti, isi } = isian;
  return (
    <>
      {!dataSaja && (
        <Field label={label} full>
          <Combobox value={pilih} onChange={ganti} opsi={opsi} placeholder="Pilih penyedia" teksCari="Cari penyedia…" />
        </Field>
      )}
      {pilih && (
        <>
          {baru && (
            <Field label="Nama penyedia" full>
              <input value={d.nama} onChange={isi("nama")} placeholder="mis. CV. NAMA PENYEDIA" />
            </Field>
          )}
          <Field label="Nama pimpinan">
            <input value={d.pimpinan} onChange={isi("pimpinan")} placeholder="Nama direktur/pimpinan" />
          </Field>
          <Field label="Jabatan pimpinan">
            <input value={d.jabatan} onChange={isi("jabatan")} placeholder="Direktur" />
          </Field>
          <Field label="Alamat" full>
            <input value={d.alamat} onChange={isi("alamat")} placeholder="mis. JL. Contoh Raya Blok A No. 1" />
          </Field>
          <Field label="Kota">
            <input value={d.kota} onChange={isi("kota")} />
          </Field>
          <Field label="NPWP">
            <InputNpwp value={d.npwp} onChange={(npwp) => isi("npwp")({ target: { value: npwp } })} />
          </Field>
          <Field label="Bank">
            <input value={d.bank} onChange={isi("bank")} placeholder="BANK BNI" />
          </Field>
          <Field label="No. rekening">
            <input value={d.rekening} onChange={isi("rekening")} className="mono" inputMode="numeric" />
          </Field>
        </>
      )}
    </>
  );
}
