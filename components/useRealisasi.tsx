"use client";

/**
 * Realisasi per bulan untuk Dashboard (grafik Target vs Realisasi & Target per Jenis Belanja):
 * realisasi SP2D di FA Detail yang diunggah bagian Perencanaan (RPC realisasi_fa_detail).
 * Diunggah berkali-kali dalam satu bulan tidak dijumlah dobel: yang dipakai hanya unggahan terakhir bulan itu.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import type { Dana, JenisBelanja } from "@/lib/data";
import type { RealisasiRentang, Rentang } from "@/lib/rentang";
import { realisasiFaBulanan, type HasilRealisasi, type RealisasiFa } from "@/lib/target";

/** Saringan sumber dana & jenis belanja */
export type CocokRealisasi = (dana: Dana, jenis: JenisBelanja) => boolean;

export interface Realisasi {
  hitung: (tahun: number, cocok: CocokRealisasi) => HasilRealisasi;
  /** tahun yang punya FA Detail */
  tahunFa: number[];
  /** FA Detail sedang dimuat / gagal dimuat */
  memuat: boolean;
  galat?: string;
}

/** berganti setiap FA Detail baru diunggah (oleh siapa pun) */
function useVersiFa(): string {
  const { versiPok, dataPokFa } = useStore();
  return `${versiPok}|${dataPokFa?.sumber.tahun ?? ""}|${dataPokFa?.sumber.diunggah ?? ""}`;
}

export function useRealisasi(): Realisasi {
  const { muatRealisasiFa } = useStore();
  const [fa, setFa] = useState<{ data: RealisasiFa[] | null; galat?: string }>({ data: null });
  const kunci = useVersiFa();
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

  const hitung = useCallback<Realisasi["hitung"]>((tahun, cocok) => realisasiFaBulanan(fa.data ?? [], tahun, cocok), [fa.data]);
  const tahunFa = useMemo(() => [...new Set((fa.data ?? []).map((x) => x.tahun))], [fa.data]);
  return { hitung, tahunFa, memuat: !fa.data && !fa.galat, galat: fa.galat };
}

/** Realisasi FA Detail satu rentang tanggal. Hanya meminta data bila rentangnya dipilih; null = tanpa rentang. */
export function useRealisasiRentang(tahun: number, rentang: Rentang | null): { memuat: boolean; data?: RealisasiRentang; galat?: string } | null {
  const { muatRealisasiRentang } = useStore();
  const versi = useVersiFa();
  const { dari = "", sampai = "" } = rentang ?? {};
  const kunci = dari && `${tahun}|${dari}|${sampai}|${versi}`;
  const [hasil, setHasil] = useState<{ kunci: string; data?: RealisasiRentang; galat?: string } | null>(null);
  useEffect(() => {
    if (!kunci) return;
    let batal = false;
    muatRealisasiRentang(tahun, { dari, sampai }).then(
      (data) => !batal && setHasil({ kunci, data }),
      (e: Error) => !batal && setHasil({ kunci, galat: e.message }),
    );
    return () => {
      batal = true;
    };
  }, [kunci, tahun, dari, sampai, muatRealisasiRentang]);
  if (!kunci) return null;
  return hasil?.kunci === kunci ? { memuat: false, data: hasil.data, galat: hasil.galat } : { memuat: true };
}
