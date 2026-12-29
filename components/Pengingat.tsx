"use client";

/**
 * Lonceng pengingat di bilah atas. Isinya dihitung langsung dari data paket (tidak disimpan), jadi hilang sendiri setelah dikerjakan:
 *   PPK & Pejabat Pengadaan : paket yang menunggu validasinya, dan (tanpa angka) paket yang sedang dikerjakan
 *   Operator Pengadaan      : paket yang dikembalikan untuk diperbaiki, dan baris Belanja yang menunggu HPS
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { useStore } from "./StoreProvider";
import { adalahOperator, danaPeran, type Dana } from "@/lib/data";
import { belumTervalidasi, validasiSaya } from "@/lib/pengadaan";
import type { BarisBelanja } from "@/lib/satuBaris";
import type { Paket, Pengguna } from "@/lib/types";

type Jenis = "validasi" | "perbaiki" | "hps" | "jalan";
export interface ButirPengingat {
  kunci: string;
  jenis: Jenis;
  alur: Paket["alur"];
  dana: Dana;
  tahun: number;
  jumlah: number;
}
const TEKS: Record<Jenis, string> = { validasi: "menunggu validasi Anda", perbaiki: "dikembalikan, perlu diperbaiki", hps: "menunggu upload HPS", jalan: "sedang dikerjakan" };

export function susunPengingat(paket: Paket[], u: Pick<Pengguna, "id" | "peran">, baris: BarisBelanja[] = []): ButirPengingat[] {
  const admin = u.peran === "Administrator";
  const danaSaya = danaPeran(u.peran);
  const jenisUntuk = (p: Paket): Jenis | null => {
    if (p.pengajuanId || (p.dana !== "RM" && p.dana !== "BLU")) return null;
    if (validasiSaya(p, u).length > 0) return "validasi";
    const k = p.validasi?.kembali;
    if (k) return admin || adalahOperator(u.peran) || (p.ppkId === u.id && k.oleh !== u.id) ? "perbaiki" : null;
    // tahap 1 belum punya Pejabat Pengadaan: menjadi urusan semua Pejabat Pengadaan sumber dana itu
    const milik = p.ppkId === u.id || p.ppId === u.id || (danaSaya === p.dana && u.peran.startsWith("Pejabat") && p.tahap === 1);
    return milik && !belumTervalidasi(p) ? "jalan" : null;
  };
  const peta = new Map<string, ButirPengingat>();
  const butir = [
    ...paket.map((p) => ({ p, jenis: jenisUntuk(p) })),
    ...(admin || adalahOperator(u.peran) ? baris.map((p) => ({ p, jenis: "hps" as const })) : []),
  ];
  for (const { p, jenis } of butir) {
    if (!jenis) continue;
    const kunci = [jenis, p.alur, p.dana, p.tahun].join("|");
    const b = peta.get(kunci) ?? { kunci, jenis, alur: p.alur, dana: p.dana as Dana, tahun: p.tahun, jumlah: 0 };
    b.jumlah++;
    peta.set(kunci, b);
  }
  const urut: Jenis[] = ["validasi", "perbaiki", "hps", "jalan"];
  return [...peta.values()].sort((a, b) => urut.indexOf(a.jenis) - urut.indexOf(b.jenis) || b.tahun - a.tahun || a.kunci.localeCompare(b.kunci));
}

export default function Pengingat() {
  const { paket, barisBelanja, penggunaAktif, tahunAktif, pilihDana, pilihTahun } = useStore();
  const [buka, setBuka] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const butir = susunPengingat(paket, penggunaAktif, barisBelanja);
  const perlu = butir.filter((b) => b.jenis !== "jalan").reduce((s, b) => s + b.jumlah, 0);

  useEffect(() => {
    if (!buka) return;
    const klik = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setBuka(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBuka(false);
    document.addEventListener("mousedown", klik);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", klik);
      window.removeEventListener("keydown", esc);
    };
  }, [buka]);

  return (
    <div className="lonceng" ref={wrap}>
      <button
        type="button"
        className={`ibtn ${buka ? "on" : ""}`}
        title="Pengingat"
        aria-label={perlu ? `Pengingat, ${perlu} perlu tindakan` : "Pengingat"}
        aria-expanded={buka}
        onClick={() => setBuka((b) => !b)}
      >
        <Icon name="bell" />
        {perlu > 0 && <span className="lonceng-angka">{perlu > 99 ? "99+" : perlu}</span>}
      </button>
      {buka && (
        <div className="menu-akun menu-pengingat" role="region" aria-label="Pengingat">
          <b className="pengingat-judul">Pengingat</b>
          {butir.length === 0 && <p className="pengingat-kosong">Tidak ada yang menunggu Anda.</p>}
          {butir.map((b) => (
            <Link
              key={b.kunci}
              href={b.jenis === "hps" ? "/belanja" : b.alur === "Kontrak" ? "/kontrak" : "/pengadaan"}
              className={`pengingat-butir ${b.jenis}`}
              onClick={() => {
                pilihDana(b.dana);
                if (b.tahun !== tahunAktif) pilihTahun(b.tahun);
                setBuka(false);
              }}
            >
              <Icon name={b.jenis === "hps" ? "upload" : b.alur === "Kontrak" ? "contract" : "box"} />
              <span>
                <b>
                  {b.jumlah} {b.alur} {b.dana}
                </b>{" "}
                {TEKS[b.jenis]}
                {b.tahun !== tahunAktif && ` (TA ${b.tahun})`}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
