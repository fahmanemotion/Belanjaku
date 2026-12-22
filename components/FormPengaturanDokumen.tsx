"use client";

/**
 * Data KPA & DIPA per tahun anggaran (tabel pengaturan_dokumen). Dicetak di dokumen alur Kontrak:
 * SPK & Lembar Data Pengadaan (nomor & tanggal DIPA), BA Serah Terima ke KPA, Kwitansi "Setuju dibayar",
 * dan Daftar Kelengkapan SPK (pembuat dokumen). Dokumen pembayaran Kontrak baru bisa diterbitkan setelah diisi.
 */
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { Field, Modal } from "@/components/ui";

export default function FormPengaturanDokumen({ tahun: tahunAwal, onClose }: { tahun: number; onClose: () => void }) {
  const { pengaturanDokumen, simpanPengaturanDokumen, toast } = useStore();
  const [tahun, setTahun] = useState(String(tahunAwal));
  const awal = pengaturanDokumen.find((x) => x.tahun === Number(tahun));
  const [isi, setIsi] = useState(() => ({
    dipaNomor: awal?.dipaNomor ?? "",
    dipaTanggal: awal?.dipaTanggal ?? "",
    kpaNama: awal?.kpaNama ?? "",
    kpaPangkat: awal?.kpaPangkat ?? "",
    kpaNip: awal?.kpaNip ?? "",
    pembuatNama: awal?.pembuatNama ?? "",
  }));
  const ubah = (k: keyof typeof isi) => (e: { target: { value: string } }) => setIsi((x) => ({ ...x, [k]: e.target.value }));
  /** ganti tahun → isian mengikuti data tahun itu (bila ada) */
  const gantiTahun = (t: string) => {
    setTahun(t);
    const d = pengaturanDokumen.find((x) => x.tahun === Number(t));
    if (d) setIsi({ dipaNomor: d.dipaNomor, dipaTanggal: d.dipaTanggal, kpaNama: d.kpaNama, kpaPangkat: d.kpaPangkat, kpaNip: d.kpaNip, pembuatNama: d.pembuatNama });
  };

  return (
    <Modal
      title="Data KPA & DIPA"
      description="Dicetak di dokumen Kontrak (SPK, Lembar Data Pengadaan, BA Serah Terima ke KPA, Kwitansi). Dokumen pembayaran Kontrak baru bisa diterbitkan setelah data tahun anggarannya diisi."
      submitLabel="Simpan"
      onSubmit={async () => {
        const t = Number(tahun);
        const nip = isi.kpaNip.replace(/\s/g, "");
        const kurang = [
          !(t >= 2000 && t <= 2100) && "tahun anggaran",
          isi.dipaNomor.trim().length < 5 && "nomor DIPA",
          !isi.dipaTanggal && "tanggal DIPA",
          isi.kpaNama.trim().length < 3 && "nama KPA",
        ].filter(Boolean);
        if (kurang.length) return toast(`Lengkapi ${kurang.join(", ")}`);
        if (nip && (!/^[\d ]+$/.test(isi.kpaNip) || nip.length !== 18)) return toast("NIP KPA harus 18 digit angka (boleh berspasi)");
        const r = await simpanPengaturanDokumen(t, isi);
        if (!r) return;
        toast(r.berubah ? `Data KPA & DIPA TA ${t} tersimpan` : "Belum ada perubahan untuk disimpan");
        if (r.berubah) onClose();
      }}
      onClose={onClose}
    >
      <Field label="Tahun anggaran">
        <input className="num" inputMode="numeric" value={tahun} onChange={(e) => gantiTahun(e.target.value.replace(/\D/g, "").slice(0, 4))} />
      </Field>
      <Field label="Tanggal DIPA">
        <input type="date" value={isi.dipaTanggal} onChange={ubah("dipaTanggal")} />
      </Field>
      <Field label="Nomor DIPA" full>
        <input value={isi.dipaNomor} onChange={ubah("dipaNomor")} className="mono" placeholder="mis. SP DIPA-022.12.1.xxxxxx/2026" />
      </Field>
      <Field label="Nama KPA (Direktur)" full>
        <input value={isi.kpaNama} onChange={ubah("kpaNama")} placeholder="Nama Direktur selaku KPA" />
      </Field>
      <Field label="Pangkat/golongan KPA">
        <input value={isi.kpaPangkat} onChange={ubah("kpaPangkat")} placeholder="mis. Pembina (IV/a)" />
      </Field>
      <Field label="NIP KPA">
        <input value={isi.kpaNip} onChange={ubah("kpaNip")} className="mono" inputMode="numeric" placeholder="18 digit, boleh berspasi" />
      </Field>
      <Field label="Pembuat dokumen (opsional)" full>
        <input value={isi.pembuatNama} onChange={ubah("pembuatNama")} placeholder="Nama di Daftar Kelengkapan Dokumen SPK" />
      </Field>
    </Modal>
  );
}
