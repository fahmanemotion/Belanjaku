"use client";

/**
 * Ganti kata sandi akun sendiri (kata sandi lama diperiksa ulang di server).
 * `wajib`: kata sandi baru saja diatur ulang Administrator — form tidak bisa ditutup kecuali keluar,
 * dan isian "kata sandi lama" diisi kata sandi sementara yang diterima dari Administrator.
 */
import { useState } from "react";
import { ATURAN_SANDI, cekSandi } from "@/lib/sandi";
import { useStore } from "./StoreProvider";
import { Field, Modal } from "./ui";

export default function GantiSandi({ onClose, wajib = false }: { onClose: () => void; wajib?: boolean }) {
  const { gantiSandi, toast } = useStore();
  const [lama, setLama] = useState("");
  const [baru, setBaru] = useState("");
  const [ulang, setUlang] = useState("");

  const simpan = async () => {
    if (!lama || !baru) return toast(wajib ? "Isi kata sandi sementara dan kata sandi baru" : "Isi kata sandi lama dan kata sandi baru");
    const salah = cekSandi(baru);
    if (salah) return toast(salah);
    if (baru !== ulang) return toast("Ulangi kata sandi baru dengan tepat");
    if (baru === lama) return toast("Kata sandi baru harus berbeda dari kata sandi lama");
    const h = await gantiSandi(lama, baru);
    if (!h.ok) return toast(h.pesan);
    toast("Kata sandi berhasil diganti");
    if (!wajib) onClose();
  };

  return (
    <Modal
      title={wajib ? "Buat Kata Sandi Baru" : "Ganti Kata Sandi"}
      description={
        (wajib
          ? `Kata sandi akun ini baru diatur ulang Administrator. Masukkan kata sandi sementara yang Anda terima, lalu buat kata sandi baru sebelum melanjutkan. ${ATURAN_SANDI} Pilih Batal untuk keluar.`
          : ATURAN_SANDI) + " Kata sandi akun Belanjaku dapat dilihat Administrator, jadi jangan pakai kata sandi yang sama dengan email atau akun pribadi Anda."
      }
      submitLabel="Simpan Kata Sandi"
      onSubmit={simpan}
      onClose={onClose}
      jaga={wajib}
    >
      <Field label={wajib ? "Kata sandi sementara dari Administrator" : "Kata sandi lama"} full>
        <input type="password" autoComplete="current-password" value={lama} onChange={(e) => setLama(e.target.value)} />
      </Field>
      <Field label="Kata sandi baru">
        <input type="password" autoComplete="new-password" value={baru} onChange={(e) => setBaru(e.target.value)} />
      </Field>
      <Field label="Ulangi kata sandi baru">
        <input type="password" autoComplete="new-password" value={ulang} onChange={(e) => setUlang(e.target.value)} />
      </Field>
    </Modal>
  );
}
