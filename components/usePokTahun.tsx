"use client";

/**
 * Kertas Kerja POK (FA Detail) menurut tahun anggaran.
 *  - usePokTahun  : FA Detail satu tahun tertentu (Dashboard, Perencanaan, Blokir Anggaran)
 *  - useMakTahun  : daftar MAK untuk dokumen menurut tahun tanggalnya — sama dengan aturan database
 *                   (app.sisa_mak): FA Detail tahun dokumen; bila belum diunggah, FA Detail tahun terbaru
 *  - CatatanMakTahun : keterangan di bawah isian MAK bila tahun dokumen berbeda / MAK tidak ada di tahun itu
 *  - useMakBelumAda : penanda MAK yang belum ada di FA Detail (belum bisa disahkan sebelum revisinya diunggah)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { terapkanBlokir } from "@/lib/blokir";
import { susunBarisPok, susunDaftarMak, type BarisPok, type DataPok, type InfoMak } from "@/lib/mak";

export interface PokTahun {
  memuat: boolean;
  dataPok: DataPok | null;
  /** FA Detail apa adanya dari SAKTI (sebelum blokir manual diterapkan) */
  dataFa: DataPok | null;
  daftarMak: InfoMak[];
  barisPok: BarisPok[];
}

/** FA Detail tahun terpilih: FA aktif di store bila tahunnya sama, selain itu dimuat dari database (blokir manual ikut diterapkan) */
export function usePokTahun(tahun: number): PokTahun {
  const { dataPok, dataPokFa, daftarMak, barisPok, blokir, muatPokTahun, versiPok } = useStore();
  const sama = dataPokFa?.sumber.tahun === tahun;
  // dimuat ulang bila FA Detail baru diunggah, termasuk untuk tahun selain yang terbaru (versiPok)
  const kunci = `${tahun}|${dataPokFa?.sumber.tahun ?? ""}|${dataPokFa?.sumber.file ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}|${versiPok}`;
  const [hasil, setHasil] = useState<{ kunci: string; data: DataPok | null } | null>(null);
  useEffect(() => {
    if (sama) return;
    let batal = false;
    muatPokTahun(tahun).then((data) => !batal && setHasil({ kunci, data }));
    return () => {
      batal = true;
    };
  }, [sama, tahun, kunci, muatPokTahun]);
  const mentah = !sama && hasil?.kunci === kunci ? hasil.data : null;
  const dataLain = useMemo(() => (mentah ? terapkanBlokir(mentah, blokir) : null), [mentah, blokir]);
  const makLain = useMemo(() => (dataLain ? susunDaftarMak(dataLain) : []), [dataLain]);
  const barisLain = useMemo(() => (dataLain ? susunBarisPok(dataLain, makLain) : []), [dataLain, makLain]);
  if (sama) return { memuat: false, dataPok, dataFa: dataPokFa, daftarMak, barisPok };
  return { memuat: hasil?.kunci !== kunci, dataPok: dataLain, dataFa: mentah, daftarMak: makLain, barisPok: barisLain };
}

export interface MakTahun {
  memuat: boolean;
  daftarMak: InfoMak[];
  /** tahun dokumen (dari tanggalnya) */
  tahun?: number;
  /** tahun FA Detail yang daftar MAK-nya dipakai */
  tahunFa?: number;
  /** tahun FA Detail terbaru */
  tahunTerbaru?: number;
}

/** Daftar MAK untuk dokumen bertanggal `tanggal` (ISO). Tanggal kosong / belum lengkap → FA Detail tahun terbaru. */
export function useMakTahun(tanggal: string | undefined): MakTahun {
  const { dataPokFa, daftarMak } = useStore();
  const tahunTerbaru = dataPokFa?.sumber.tahun;
  // tahun yang sedang diketik di isian tanggal (0002, 0020, 0202) diabaikan
  const t = Number((tanggal ?? "").slice(0, 4));
  const tahun = t >= 2020 && t <= 2100 ? t : tahunTerbaru;
  const pok = usePokTahun(tahun ?? 0);
  if (pok.memuat || pok.dataPok) return { memuat: pok.memuat, daftarMak: pok.daftarMak, tahun, tahunFa: tahun, tahunTerbaru };
  return { memuat: false, daftarMak, tahun, tahunFa: tahunTerbaru, tahunTerbaru };
}

/**
 * Pemeriksa "MAK ini belum ada di FA Detail tahun …" — sama dengan syarat pengesahan di database.
 * Selama FA Detail tahun itu dimuat atau belum diunggah sama sekali, jawabannya false (ada keterangan tersendiri untuk itu).
 */
export function useMakBelumAda(tahun: number): (mak: string) => boolean {
  const { dataPok, daftarMak } = usePokTahun(tahun);
  const ada = useMemo(() => (dataPok ? new Set(daftarMak.map((m) => m.kode)) : null), [dataPok, daftarMak]);
  return useCallback((mak: string) => !!ada && !ada.has(mak), [ada]);
}

/** Peringatan (tidak memblokir) di bawah isian MAK */
export function CatatanMakTahun({ mak, info }: { mak: string; info: MakTahun }) {
  const { memuat, tahun, tahunFa, tahunTerbaru, daftarMak } = info;
  if (!tahun || !tahunFa) return null;
  if (memuat) return <small className="isian-catatan">Memuat MAK TA {tahun}…</small>;
  if (tahun !== tahunFa)
    return (
      <small className="isian-catatan teks-peringatan">
        FA Detail TA {tahun} belum diunggah, jadi daftar MAK memakai TA {tahunFa}. Dokumen ini baru bisa disahkan setelah FA Detail TA {tahun} diunggah.
      </small>
    );
  if (mak && !daftarMak.some((m) => m.kode === mak))
    return <small className="isian-catatan teks-peringatan">MAK ini tidak ada di FA Detail TA {tahun}. Pilih MAK lain atau periksa tanggalnya.</small>;
  if (tahun !== tahunTerbaru)
    return (
      <small className="isian-catatan">
        Dokumen TA {tahun}: memakai MAK dan pagu TA {tahun}, tampil di Dashboard tahun {tahun}.
      </small>
    );
  return null;
}
