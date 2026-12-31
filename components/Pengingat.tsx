"use client";

/**
 * Lonceng pengingat di bilah atas. Isinya dihitung langsung dari datanya (tidak disimpan), jadi hilang sendiri setelah dikerjakan:
 *   PPK & Pejabat Pengadaan : paket yang menunggu validasinya, dan (tanpa angka) paket yang sedang dikerjakan
 *   Operator Pengadaan      : paket yang dikembalikan untuk diperbaiki, dan baris Belanja yang menunggu HPS
 *   Validator Dokumen       : kegiatan yang dokumen aslinya belum divalidasi
 *   Operator Pajak          : kegiatan yang menunggu validasi pajak
 *   Perencanaan             : kegiatan yang MAK-nya belum ada di FA Detail (Outstanding Revisi MAK)
 *   Semua petugas           : pengajuan perubahan yang tahapnya menjadi tugasnya, atau yang harus diperbaikinya
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "./Icon";
import { useStore } from "./StoreProvider";
import { useHakPerubahan } from "./Perubahan";
import { adalahOperator, danaPeran, menungguDi, tahunTanggal, type Dana } from "@/lib/data";
import { belumTervalidasi, validasiSaya } from "@/lib/pengadaan";
import { MENU_TAHAP, tahapTerakhir } from "@/lib/perubahan";
import { kegiatanRevisi } from "@/lib/revisiMak";
import type { BarisBelanja } from "@/lib/satuBaris";
import type { Kegiatan, Paket, Pengguna } from "@/lib/types";

type Jenis = "validasi" | "perbaiki" | "ubah" | "buka" | "dokumen" | "pajak" | "revisi" | "hps" | "jalan";
export interface ButirPengingat {
  kunci: string;
  jenis: Jenis;
  /** mis. Kwitansi, Kontrak, kegiatan */
  apa: string;
  ikon: IconName;
  href: string;
  dana: Dana;
  tahun: number;
  jumlah: number;
}
const TEKS: Record<Jenis, string> = {
  validasi: "menunggu validasi Anda",
  perbaiki: "dikembalikan, perlu diperbaiki",
  ubah: "dibuka untuk Anda perbaiki",
  buka: "diajukan perubahannya, menunggu Anda",
  dokumen: "menunggu validasi dokumen",
  pajak: "menunggu validasi pajak",
  revisi: "menunggu revisi MAK di FA Detail",
  hps: "menunggu upload HPS",
  jalan: "sedang dikerjakan",
};
const URUT: Jenis[] = ["validasi", "perbaiki", "ubah", "buka", "dokumen", "pajak", "revisi", "hps", "jalan"];
/** satu butir per jenis, sumber dana, dan tahun */
function kelompokkan(xs: Omit<ButirPengingat, "kunci" | "jumlah">[]): ButirPengingat[] {
  const peta = new Map<string, ButirPengingat>();
  for (const x of xs) {
    const kunci = [x.jenis, x.href, x.apa, x.dana, x.tahun].join("|");
    const b = peta.get(kunci);
    if (b) b.jumlah++;
    else peta.set(kunci, { ...x, kunci, jumlah: 1 });
  }
  return [...peta.values()].sort((a, b) => URUT.indexOf(a.jenis) - URUT.indexOf(b.jenis) || b.tahun - a.tahun || a.kunci.localeCompare(b.kunci));
}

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
  const butir = [
    ...paket.map((p) => ({ p, jenis: jenisUntuk(p) })),
    ...(admin || adalahOperator(u.peran) ? baris.map((p) => ({ p, jenis: "hps" as const })) : []),
  ];
  return kelompokkan(
    butir.flatMap(({ p, jenis }) =>
      jenis ? [{ jenis, apa: p.alur, ikon: jenis === "hps" ? "upload" : p.alur === "Kontrak" ? "contract" : "box", href: "/belanja", dana: p.dana as Dana, tahun: p.tahun }] : [],
    ),
  );
}

/** Kegiatan yang menunggu validasi dokumen atau pajak, dan pengajuan perubahan yang menunggu pengguna ini */
export function pengingatKegiatan(kegiatan: Kegiatan[], u: Pick<Pengguna, "id" | "peran">, bisaBuka: (k: Kegiatan) => boolean): ButirPengingat[] {
  const pajak = u.peran === "Operator Pajak" || u.peran === "Administrator";
  const dokumen = u.peran === "Validator Dokumen" || u.peran === "Administrator";
  return kelompokkan(
    kegiatan.flatMap((k): Omit<ButirPengingat, "kunci" | "jumlah">[] => {
      const dasar = { apa: "kegiatan", dana: k.dana as Dana, tahun: tahunTanggal(k.tanggal) };
      if (k.perubahan)
        return k.perubahan.status === "Diperbaiki"
          ? k.dibuatOleh === u.id
            ? [{ ...dasar, jenis: "ubah", ikon: "undo", href: "/belanja" }]
            : []
          : bisaBuka(k)
            ? [{ ...dasar, jenis: "buka", ikon: "undo", href: MENU_TAHAP[tahapTerakhir(k)] }]
            : [];
      const di = menungguDi(k);
      if (dokumen && di === "Validasi") return [{ ...dasar, jenis: "dokumen", ikon: "clipboard", href: "/validasi" }];
      return pajak && di === "Pajak" ? [{ ...dasar, jenis: "pajak", ikon: "percent", href: "/pajak" }] : [];
    }),
  );
}

/** Kegiatan yang MAK-nya di luar FA Detail aktif (tahun terbaru yang diunggah); hanya bagi yang bisa mengunggah revisinya */
export function pengingatRevisi(data: { kegiatan: Kegiatan[]; paket: Paket[]; baris: BarisBelanja[] }, tahunFa: number | undefined, kodeFa: string[]): ButirPengingat[] {
  if (!tahunFa) return [];
  const ada = new Set(kodeFa);
  return kelompokkan(kegiatanRevisi(data, tahunFa, (mak) => !ada.has(mak)).map((x) => ({ jenis: "revisi", apa: "kegiatan", ikon: "calendar", href: "/perencanaan", dana: x.dana, tahun: tahunFa })));
}

export default function Pengingat() {
  const { paket, kegiatan, barisBelanja, penggunaAktif, tahunAktif, pilihDana, pilihTahun, pilihTabelPerencanaan, dataPokFa, daftarMak, boleh } = useStore();
  const [buka, setBuka] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const hak = useHakPerubahan();
  const revisi = boleh("pok.unggah") ? pengingatRevisi({ kegiatan, paket, baris: barisBelanja }, dataPokFa?.sumber.tahun, daftarMak.map((m) => m.kode)) : [];
  const butir = [...pengingatKegiatan(kegiatan, penggunaAktif, hak.buka), ...revisi, ...susunPengingat(paket, penggunaAktif, barisBelanja)].sort((a, b) => URUT.indexOf(a.jenis) - URUT.indexOf(b.jenis));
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
              href={b.href}
              className={`pengingat-butir ${b.jenis}`}
              onClick={() => {
                pilihDana(b.dana);
                if (b.jenis === "revisi") pilihTabelPerencanaan("revisi");
                if (b.tahun !== tahunAktif) pilihTahun(b.tahun);
                setBuka(false);
              }}
            >
              <Icon name={b.ikon} />
              <span>
                <b>
                  {b.jumlah} {b.apa} {b.dana}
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
