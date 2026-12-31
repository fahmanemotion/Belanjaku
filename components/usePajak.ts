"use client";

/** Hitungan pajak tiap kegiatan, dipakai bersama menu Pajak, Pencairan, dan rekap Excel-nya supaya angkanya selalu sama. */
import { useMemo } from "react";
import { useStore } from "@/components/StoreProvider";
import { tahunTanggal } from "@/lib/data";
import { aturanTahun, hitungPajak, type AturanPajak, type HasilPajak, type KeteranganPajak } from "@/lib/pajak";
import type { Kegiatan } from "@/lib/types";

export function usePajak() {
  const { paket, pajakBelanja, aturanPajak, pph21Honor, referensi } = useStore();
  return useMemo(() => {
    const petaPaket = new Map(paket.map((p) => [p.id, p]));
    const petaPajak = new Map(pajakBelanja.map((p) => [p.id, p]));
    const petaHonor = new Map(pph21Honor.map((p) => [p.id, p.rincian]));
    const petaJns = new Map(referensi.penyedia.map((p) => [p.id, p.jnsPkr]));
    const petaAturan = new Map<number, AturanPajak>();
    const aturan = (tahun: number) => {
      const a = petaAturan.get(tahun) ?? aturanTahun(aturanPajak, tahun);
      petaAturan.set(tahun, a);
      return a;
    };
    const keterangan = (k: Kegiatan): KeteranganPajak => ({
      paket: k.paketId ? petaPaket.get(k.paketId) : undefined,
      jnsPenyedia: k.penyediaId ? petaJns.get(k.penyediaId) : undefined,
      rincian: petaHonor.get(k.id),
    });
    const hitung = (k: Kegiatan): HasilPajak => hitungPajak(k, aturan(tahunTanggal(k.tanggal)), petaPajak.get(k.id), keterangan(k));
    return {
      aturan,
      keterangan,
      hitung,
      /** pajak yang sudah divalidasi, yaitu yang benar-benar dipotong; Perjadin dan yang belum divalidasi Rp0 */
      potongan: (k: Kegiatan): number => (k.pajak && petaPajak.has(k.id) ? hitung(k).pajak : 0),
    };
  }, [paket, pajakBelanja, aturanPajak, pph21Honor, referensi.penyedia]);
}
