"use client";

/**
 * Pilihan tahun anggaran (TA) — SATU untuk seluruh aplikasi.
 * Memilih tahun di menu mana pun langsung berlaku di Dashboard, Perencanaan, Kwitansi, Kontrak, Belanja, Pencairan, Pengesahan,
 * dan KPA & DIPA di Referensi (tahunAktif di StoreProvider; diingat selama tab browser terbuka, kembali ke tahun berjalan setelah keluar).
 * Tahun yang sudah lewat hanya bisa dilihat, kecuali oleh Administrator (v157); tidak ada pemberitahuan tentang data di tahun lain.
 * Tahun belanja = tahun tanggal dokumennya, tahun paket = tahun nota dinasnya; sama dengan aturan pagu di database.
 */
import { useMemo } from "react";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { PilihCombo } from "@/components/ui";
import { kataTerkunci } from "@/lib/akses";
import { tahunBerjalan, tahunTanggal } from "@/lib/data";
import { pilihanTahun } from "@/lib/target";

export default function PilihTahun({ terkunci, onGanti }: { /** alasan tidak bisa ganti tahun, mis. ada isian yang belum disimpan */ terkunci?: string; onGanti?: () => void }) {
  const { tahunAktif, tahunTerkunci, pilihTahun, target, kegiatan, paket, pengaturanDokumen } = useStore();
  const tahunIni = tahunBerjalan();
  const opsi = useMemo(
    () =>
      pilihanTahun(tahunIni, [
        tahunAktif,
        ...target.filter((t) => t.nilai > 0).map((t) => t.tahun),
        ...kegiatan.map((k) => tahunTanggal(k.tanggal)),
        ...paket.map((p) => p.tahun),
        ...pengaturanDokumen.map((x) => x.tahun),
      ]),
    [tahunIni, tahunAktif, target, kegiatan, paket, pengaturanDokumen],
  );
  return (
    <PilihCombo
      label="Tahun anggaran"
      pas
      title={terkunci ?? (tahunTerkunci ? kataTerkunci(tahunAktif) : "Tahun anggaran — berlaku di semua menu")}
      kelas={`sel-bulan sel-tahun ${tahunAktif !== tahunIni ? "lain" : ""}`}
      ikon={<Icon name="calendar" />}
      value={String(tahunAktif)}
      disabled={!!terkunci}
      onChange={(t) => {
        pilihTahun(Number(t));
        onGanti?.();
      }}
      opsi={opsi.map((t) => ({ value: String(t), label: `TA ${t}` }))}
    />
  );
}
