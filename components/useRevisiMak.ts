"use client";

/**
 * Outstanding Revisi MAK satu tahun anggaran (aturannya di lib/revisiMak.ts). Menu Perencanaan: tahun yang dipilih; lonceng: tahun berjalan saja,
 * karena yang direvisi adalah FA Detail tahun berjalan (v145). Kegiatan dibandingkan dengan FA Detail tahunnya sendiri: yang terbaru diambil dari
 * store, tahun lain dimuat hanya bila masih ada kegiatannya yang belum disahkan. Belum diunggah = semua MAK tahun itu belum ada.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { terapkanBlokir } from "@/lib/blokir";
import type { DataPok } from "@/lib/mak";
import { adaBelumSah, kegiatanRevisi, sisaPaguMak, type KegiatanRevisi } from "@/lib/revisiMak";

export interface RevisiMak {
  daftar: KegiatanRevisi[];
  /** ada kegiatan tahun itu yang belum disahkan */
  adaKegiatan: boolean;
  /** false = FA Detail tahun itu masih dimuat atau gagal dimuat, jadi daftarnya belum bisa ditentukan */
  siap: boolean;
}

export function useRevisiMak(aktif: boolean, tahun: number): RevisiMak {
  const { kegiatan, paket, barisBelanja, rekap, dataPok, dataPokFa, blokir, versiPok, muatPokTahun } = useStore();
  const data = useMemo(() => ({ kegiatan, paket, baris: barisBelanja }), [kegiatan, paket, barisBelanja]);
  const adaKegiatan = useMemo(() => aktif && adaBelumSah(data, tahun), [aktif, data, tahun]);
  const tahunFa = dataPokFa?.sumber.tahun;
  const perluMuat = adaKegiatan && tahun !== tahunFa;
  // dimuat ulang setiap FA Detail baru diunggah (oleh siapa pun, tahun mana pun)
  const kunci = `${versiPok}|${tahunFa ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}`;
  const [muatan, setMuatan] = useState<Map<number, DataPok | null>>(() => new Map());
  useEffect(() => {
    if (!perluMuat) return;
    let batal = false;
    muatPokTahun(tahun, true).then(
      (d) => !batal && setMuatan((m) => new Map(m).set(tahun, d)),
      () => {}, // gagal dimuat: daftarnya dikosongkan daripada keliru dianggap belum diunggah
    );
    return () => {
      batal = true;
    };
  }, [perluMuat, tahun, kunci, muatPokTahun]);

  return useMemo(() => {
    const mentah = muatan.get(tahun);
    const pok = tahun === tahunFa ? dataPok : mentah && terapkanBlokir(mentah, blokir);
    const siap = pok !== undefined;
    return { daftar: adaKegiatan && siap ? kegiatanRevisi(data, tahun, pok ? sisaPaguMak(pok, tahun, kegiatan, rekap) : new Map()) : [], adaKegiatan, siap };
  }, [adaKegiatan, muatan, tahun, tahunFa, dataPok, blokir, data, kegiatan, rekap]);
}
