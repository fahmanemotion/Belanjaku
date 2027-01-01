"use client";

/**
 * Outstanding Revisi MAK semua tahun anggaran (menu Perencanaan & lonceng; aturannya di lib/revisiMak.ts).
 * Setiap tahun dibandingkan dengan FA Detail tahun itu sendiri: FA Detail terbaru diambil dari store, tahun lain dimuat hanya bila masih ada
 * kegiatannya yang belum disahkan. FA Detail yang belum diunggah = semua MAK tahun itu belum ada.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { terapkanBlokir } from "@/lib/blokir";
import type { DataPok } from "@/lib/mak";
import { kegiatanRevisi, sisaPaguMak, tahunBelumSah, type KegiatanRevisi } from "@/lib/revisiMak";

export interface RevisiMak {
  /** hanya tahun yang punya kegiatan belum disahkan; tahun yang FA Detail-nya masih dimuat / gagal dimuat belum ada di sini */
  perTahun: Map<number, KegiatanRevisi[]>;
  /** tahun yang punya kegiatan belum disahkan */
  tahunKegiatan: number[];
}

export function useRevisiMak(aktif: boolean): RevisiMak {
  const { kegiatan, paket, barisBelanja, rekap, dataPok, dataPokFa, blokir, versiPok, muatPokTahun } = useStore();
  const data = useMemo(() => ({ kegiatan, paket, baris: barisBelanja }), [kegiatan, paket, barisBelanja]);
  const tahunKegiatan = useMemo(() => (aktif ? tahunBelumSah(data) : []), [aktif, data]);
  const tahunFa = dataPokFa?.sumber.tahun;
  const lain = tahunKegiatan.filter((t) => t !== tahunFa).join(",");
  // dimuat ulang setiap FA Detail baru diunggah (oleh siapa pun, tahun mana pun)
  const kunci = `${versiPok}|${tahunFa ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}`;
  const [muatan, setMuatan] = useState<Map<number, DataPok | null>>(() => new Map());
  useEffect(() => {
    if (!lain) return;
    let batal = false;
    for (const t of lain.split(",").map(Number))
      muatPokTahun(t, true).then(
        (d) => !batal && setMuatan((m) => new Map(m).set(t, d)),
        () => {}, // gagal dimuat: tahun itu tidak ditampilkan daripada keliru dianggap belum diunggah
      );
    return () => {
      batal = true;
    };
  }, [lain, kunci, muatPokTahun]);

  const perTahun = useMemo(() => {
    const hasil = new Map<number, KegiatanRevisi[]>();
    for (const t of tahunKegiatan) {
      const mentah = muatan.get(t);
      const pok = t === tahunFa ? dataPok : mentah && terapkanBlokir(mentah, blokir);
      if (pok !== undefined) hasil.set(t, kegiatanRevisi(data, t, pok ? sisaPaguMak(pok, t, kegiatan, rekap) : new Map()));
    }
    return hasil;
  }, [tahunKegiatan, muatan, tahunFa, dataPok, blokir, data, kegiatan, rekap]);
  return { perTahun, tahunKegiatan };
}
