"use client";

/**
 * Keluar otomatis setelah beberapa menit tanpa aktivitas, dengan hitung mundur 30 detik sebelumnya.
 * Aktivitas = gerak mouse, klik, ketikan, gulir, dan sentuhan di tab Belanjaku mana pun (lib/sesiDiam.ts).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { BATAS_DIAM, MENIT_DIAM, PERINGATAN_DIAM, lamaDiam, sudahHabis, tandaiAktif } from "@/lib/sesiDiam";

const TANDA_AKTIF = ["pointermove", "pointerdown", "keydown", "wheel", "touchmove", "input"] as const;

export default function KeluarOtomatis({ onHabis }: { onHabis: () => void }) {
  /** sisa detik saat peringatan tampil; null = tidak ada peringatan */
  const [sisa, setSisa] = useState<number | null>(null);
  const memperingatkan = useRef(false);
  const selesai = useRef(false);
  const habisRef = useRef(onHabis);
  habisRef.current = onHabis;
  const tombol = useRef<HTMLButtonElement>(null);
  const fokusSemula = useRef<HTMLElement | null>(null);

  const periksa = useCallback(() => {
    if (selesai.current) return;
    const tersisa = BATAS_DIAM - (lamaDiam() ?? BATAS_DIAM);
    if (tersisa <= 0) {
      selesai.current = true;
      memperingatkan.current = true;
      setSisa(0);
      habisRef.current();
      return;
    }
    memperingatkan.current = tersisa <= PERINGATAN_DIAM;
    setSisa(memperingatkan.current ? Math.ceil(tersisa / 1000) : null);
  }, []);

  const lanjut = useCallback(() => {
    if (selesai.current) return;
    if (!sudahHabis()) tandaiAktif();
    periksa();
  }, [periksa]);

  useEffect(() => {
    let dicatat = 0;
    let posisi = "";
    const aktif = (e: Event) => {
      if (selesai.current) return;
      if (memperingatkan.current) {
        // selama peringatan, tombol keyboard apa pun berarti "tetap masuk" dan tidak diteruskan ke isian di bawahnya
        if (e.type === "keydown") {
          e.preventDefault();
          e.stopImmediatePropagation();
          lanjut();
        }
        return;
      }
      if (e.type === "pointermove") {
        // browser juga mengirim gerak palsu saat halaman berubah di bawah mouse yang diam
        const { screenX, screenY } = e as PointerEvent;
        const p = `${screenX},${screenY}`;
        if (p === posisi) return;
        const pertama = posisi === "";
        posisi = p;
        if (pertama) return;
      }
      const kini = Date.now();
      if (kini >= dicatat && kini - dicatat < 1000) return;
      dicatat = kini;
      // komputer baru bangun dari tidur: gerakan pertama tidak menghidupkan lagi sesi yang sudah habis
      if (sudahHabis()) periksa();
      else tandaiAktif();
    };
    TANDA_AKTIF.forEach((t) => window.addEventListener(t, aktif, { capture: true, passive: t !== "keydown" }));
    const jam = setInterval(periksa, 1000);
    document.addEventListener("visibilitychange", periksa);
    window.addEventListener("focus", periksa);
    periksa();
    return () => {
      TANDA_AKTIF.forEach((t) => window.removeEventListener(t, aktif, { capture: true }));
      clearInterval(jam);
      document.removeEventListener("visibilitychange", periksa);
      window.removeEventListener("focus", periksa);
    };
  }, [periksa, lanjut]);

  // Fokus pindah ke tombol saat peringatan tampil, lalu kembali ke isian semula
  const tampil = sisa !== null;
  useEffect(() => {
    if (!tampil) return;
    fokusSemula.current = document.activeElement as HTMLElement | null;
    tombol.current?.focus();
    return () => fokusSemula.current?.focus?.();
  }, [tampil]);

  if (sisa === null) return null;
  return (
    <div className="diam" onClick={lanjut}>
      <div className="diam-kartu" role="alertdialog" aria-modal="true" aria-labelledby="diam-judul" aria-describedby="diam-isi">
        <span className="diam-ikon">
          <Icon name="lock" />
        </span>
        <h2 id="diam-judul">{sisa > 0 ? "Masih di sini?" : "Keluar otomatis"}</h2>
        {sisa > 0 ? (
          <p id="diam-isi">
            Anda akan keluar otomatis dalam <b className="num">{sisa} detik</b> karena tidak ada aktivitas. Isian yang belum disimpan akan hilang.
          </p>
        ) : (
          <p id="diam-isi">Tidak ada aktivitas selama {MENIT_DIAM} menit.</p>
        )}
        <button ref={tombol} type="button" className="btn acc" disabled={sisa === 0}>
          {sisa > 0 ? "Tetap masuk" : "Keluar…"}
        </button>
      </div>
    </div>
  );
}
