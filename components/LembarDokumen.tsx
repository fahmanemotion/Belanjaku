"use client";

/**
 * Tumpukan lembar A4 di jendela cetak Kwitansi & Kontrak.
 * React menggambar tiap dokumen utuh di wadah tak terlihat (.dok-sumber); lib/lembar.ts membaginya menjadi lembar A4 yang
 * tampil di layar dan ikut tercetak. Kop & kaki halaman hanya ada di lembar pertama tiap dokumen.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { susunLembar } from "@/lib/lembar";

/**
 * Margin halaman 0 (jaraknya memakai padding lembar, lihat .dok-hal di globals.css): browser hanya mencetak tanggal, judul,
 * alamat situs, dan nomor halaman bila ada ruang margin, jadi tulisan itu tidak ikut tercetak.
 */
const HALAMAN_CETAK = "@page { size: A4; margin: 0; } @page lanskap { size: A4 landscape; margin: 0; }";

export default function LembarDokumen({ skala, children }: { skala: number; children: ReactNode }) {
  const sumber = useRef<HTMLDivElement>(null);
  const tumpuk = useRef<HTMLDivElement>(null);
  const terakhir = useRef("");

  // dibagi ulang hanya bila isi dokumennya berubah, bukan saat ukuran layar berubah
  useLayoutEffect(() => {
    if (!sumber.current || !tumpuk.current) return;
    const isi = sumber.current.innerHTML;
    if (isi === terakhir.current) return;
    terakhir.current = isi;
    tumpuk.current.replaceChildren(...susunLembar(sumber.current));
  });

  return (
    <>
      <style>{HALAMAN_CETAK}</style>
      <div className="dok-sumber" ref={sumber} aria-hidden="true">
        {children}
      </div>
      <div className="dok-tumpuk" ref={tumpuk} style={{ zoom: skala }} />
    </>
  );
}
