"use client";

/**
 * Isian penyedia: pilih dari Referensi atau tulis penyedia baru, lalu lengkapi data yang dicetak di dokumen.
 * Dipakai Surat Pesanan (Kwitansi), Undangan (Kontrak), dan Isian Cepat (menu Belanja). Data yang diisi ikut tersimpan di Referensi.
 */
import { useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import { useStore } from "@/components/StoreProvider";
import { Field } from "@/components/ui";
import { dataPenyedia, kurangPenyedia } from "@/lib/pengadaan";
import type { DataPenyedia } from "@/lib/types";

const PENYEDIA_BARU = "__baru";
const penyediaKosong = (): DataPenyedia => ({ nama: "", pimpinan: "", jabatan: "Direktur", alamat: "", kota: "Makassar", npwp: "", bank: "", rekening: "" });

/** `idAwal`: penyedia paket yang sedang diubah (tetap bisa dipilih walaupun sudah tidak aktif) */
export function useIsianPenyedia(idAwal?: string) {
  const { referensi } = useStore();
  const dari = (id?: string) => dataPenyedia(referensi.penyedia.find((x) => x.id === id)) ?? penyediaKosong();
  const [pilih, setPilih] = useState(idAwal ?? "");
  const [d, setD] = useState<DataPenyedia>(() => dari(idAwal));
  const baru = pilih === PENYEDIA_BARU;
  const opsi: OpsiCombo[] = [
    ...referensi.penyedia.filter((x) => x.aktif || x.id === idAwal).map((x) => ({ value: x.id, label: x.aktif ? x.nama : `${x.nama} (tidak aktif)` })),
    { value: PENYEDIA_BARU, label: "+ Penyedia baru (belum ada di Referensi)" },
  ];
  const digitNpwp = d.npwp.replace(/\D/g, "").length;
  /** batasnya sama dengan pemeriksaan database, supaya keliru ketik diketahui sebelum dikirim */
  const salah =
    baru && referensi.penyedia.some((x) => x.nama.trim().toLowerCase() === d.nama.trim().toLowerCase())
      ? `Penyedia ${d.nama.trim()} sudah ada di Referensi. Pilih dari daftar penyedia.`
      : d.alamat.trim().length < 5
        ? "Alamat penyedia minimal 5 karakter"
        : digitNpwp < 15 || digitNpwp > 16
          ? "NPWP penyedia harus 15 atau 16 digit"
          : !/^[0-9][0-9 .-]{4,39}$/.test(d.rekening.trim())
            ? "Nomor rekening penyedia hanya angka, minimal 5 digit"
            : null;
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
    /** isian yang belum lengkap, untuk pesan "Lengkapi …" */
    kurang: [!pilih && "penyedia", baru && !d.nama.trim() && "nama penyedia", ...(pilih ? kurangPenyedia(d) : [])],
    /** pesan bila isiannya lengkap tetapi keliru */
    salah,
    kirim: { ...d, id: baru ? undefined : pilih } as DataPenyedia,
  };
}

export default function IsianPenyedia({ isian, label = "Penyedia" }: { isian: ReturnType<typeof useIsianPenyedia>; label?: string }) {
  const { pilih, d, baru, opsi, ganti, isi } = isian;
  return (
    <>
      <Field label={label} full>
        <Combobox value={pilih} onChange={ganti} opsi={opsi} placeholder="Ketik untuk mencari penyedia" />
      </Field>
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
            <input value={d.npwp} onChange={isi("npwp")} className="mono" placeholder="15–16 digit" />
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
