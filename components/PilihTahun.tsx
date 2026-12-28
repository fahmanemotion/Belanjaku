"use client";

/**
 * Pilihan tahun anggaran (TA) — SATU untuk seluruh aplikasi.
 * Memilih tahun di menu mana pun langsung berlaku di Dashboard, Perencanaan, Pengadaan, Kontrak, Belanja, Pencairan, Pengesahan,
 * dan KPA & DIPA di Referensi (tahunAktif di StoreProvider; diingat selama tab browser terbuka, kembali ke tahun berjalan setelah keluar).
 * Tahun belanja = tahun tanggal dokumennya, tahun paket = tahun nota dinasnya; sama dengan aturan pagu di database.
 */
import { useMemo } from "react";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { tahunBerjalan, tahunTanggal } from "@/lib/data";
import { pilihanTahun } from "@/lib/target";

export default function PilihTahun({ terkunci, onGanti }: { /** alasan tidak bisa ganti tahun, mis. ada isian yang belum disimpan */ terkunci?: string; onGanti?: () => void }) {
  const { tahunAktif, pilihTahun, target, kegiatan, paket, pengaturanDokumen } = useStore();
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
    <label className={`sel sel-bulan sel-tahun ${tahunAktif !== tahunIni ? "lain" : ""}`} title={terkunci ?? "Tahun anggaran — berlaku di semua menu"}>
      <Icon name="calendar" />
      <span className="sr">Tahun anggaran</span>
      <select
        value={tahunAktif}
        disabled={!!terkunci}
        onChange={(e) => {
          pilihTahun(Number(e.target.value));
          onGanti?.();
        }}
      >
        {opsi.map((t) => (
          <option key={t} value={t}>
            TA {t}
            {t === tahunIni ? " (berjalan)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Pemberitahuan: data yang perlu diketahui ada di tahun anggaran lain (agar tidak terlewat karena tabel hanya berisi satu tahun) */
export function DiTahunLain({ tahun, satuan, onGanti }: { /** tahun tiap data di luar tahun terpilih */ tahun: number[]; /** mis. "kegiatan menunggu dicairkan" */ satuan: string; onGanti?: () => void }) {
  const { tahunAktif, pilihTahun } = useStore();
  const hitung = new Map<number, number>();
  for (const t of tahun) if (t !== tahunAktif) hitung.set(t, (hitung.get(t) ?? 0) + 1);
  if (hitung.size === 0) return null;
  const rinci = [...hitung].sort((a, b) => b[0] - a[0]);
  return (
    <p className="di-tabel-lain di-tahun-lain" role="status">
      <Icon name="calendar" />
      <span>
        Tabel ini hanya berisi TA {tahunAktif}. Ada {rinci.map(([t, n]) => `${n} ${satuan} di TA ${t}`).join(" dan ")}.
      </span>
      {rinci.map(([t]) => (
        <button
          key={t}
          type="button"
          className="btn soft sm"
          onClick={() => {
            pilihTahun(t);
            onGanti?.();
          }}
        >
          Buka TA {t}
        </button>
      ))}
    </p>
  );
}
