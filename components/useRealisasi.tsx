"use client";

/**
 * Realisasi per bulan untuk Dashboard (grafik Target vs Realisasi & Target per Jenis Belanja) menurut dasar yang dipilih:
 *   fa          : realisasi SP2D di FA Detail yang diunggah (bawaan; RPC realisasi_fa_detail)
 *   pencairan   : kegiatan Belanjaku menurut tanggal pencairan
 *   pengesahan  : kegiatan Belanjaku menurut tanggal pengesahan
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { jenisBelanjaDariAkun, type Dana, type JenisBelanja } from "@/lib/data";
import { realisasiBulanan, realisasiFaBulanan, type DasarRealisasi, type HasilRealisasi, type RealisasiFa } from "@/lib/target";

/** Saringan sumber dana & jenis belanja */
export type CocokRealisasi = (dana: Dana, jenis: JenisBelanja | null) => boolean;

export interface Realisasi {
  hitung: (tahun: number, cocok: CocokRealisasi) => HasilRealisasi;
  /** tahun yang punya FA Detail (kosong bila dasarnya kegiatan) */
  tahunFa: number[];
  /** FA Detail sedang dimuat / gagal dimuat (hanya dasar "fa") */
  memuat: boolean;
  galat?: string;
}

export function useRealisasi(dasar: DasarRealisasi): Realisasi {
  const { kegiatan, muatRealisasiFa, versiPok, dataPokFa } = useStore();
  const [fa, setFa] = useState<{ data: RealisasiFa[] | null; galat?: string }>({ data: null });
  // dimuat ulang setiap FA Detail baru diunggah (oleh siapa pun)
  const kunci = `${versiPok}|${dataPokFa?.sumber.tahun ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}`;
  useEffect(() => {
    let batal = false;
    muatRealisasiFa().then(
      (data) => !batal && setFa({ data }),
      (e: Error) => !batal && setFa((x) => ({ data: x.data, galat: e.message })),
    );
    return () => {
      batal = true;
    };
  }, [muatRealisasiFa, kunci]);

  const hitung = useCallback<Realisasi["hitung"]>(
    (tahun, cocok) =>
      dasar === "fa"
        ? realisasiFaBulanan(fa.data ?? [], tahun, cocok)
        : { nilai: realisasiBulanan(kegiatan, tahun, dasar, (k) => cocok(k.dana as Dana, jenisBelanjaDariAkun(k.akun))), sampai: 12, gabung: [] },
    [dasar, fa.data, kegiatan],
  );
  const tahunFa = useMemo(() => (dasar === "fa" ? [...new Set((fa.data ?? []).map((x) => x.tahun))] : []), [dasar, fa.data]);
  return { hitung, tahunFa, memuat: dasar === "fa" && !fa.data && !fa.galat, galat: dasar === "fa" ? fa.galat : undefined };
}
