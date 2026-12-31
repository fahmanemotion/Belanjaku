"use client";

/** Penanda dokumen yang MAK-nya belum ada di FA Detail (tetap bisa dicairkan, belum bisa disahkan), dan yang pagunya kurang di Daftar Pengesahan */
import Icon from "@/components/Icon";
import { rupiah } from "@/lib/format";
import type { AnggaranMak } from "@/lib/types";

export const PESAN_MAK_BELUM_ADA = "Tetap bisa dicairkan, tetapi belum bisa disahkan sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK ini.";

/** Tanda kecil di tabel */
export function TandaMakBelumAda() {
  return (
    <span className="tanda-mak" title={PESAN_MAK_BELUM_ADA}>
      Belum ada di FA Detail
    </span>
  );
}

/** Daftar Pengesahan: `a` = hasil cek database untuk semua kegiatan MAK ini yang menunggu disahkan */
export function TandaPaguKurang({ nilai, a }: { nilai: number; a: AnggaranMak }) {
  const sisa = (a.sisaFa ?? 0) - a.terpakai;
  if (nilai > sisa)
    return (
      <span className="tanda-mak kurang" title={`Nilai kegiatan ${rupiah(nilai)}, sisa anggaran MAK ini ${rupiah(sisa)}. Belum bisa disahkan sampai pagunya ditambah lewat revisi FA Detail.`}>
        Pagu kurang {rupiah(nilai - sisa)}
      </span>
    );
  return (
    <span className="tanda-mak" title={`Sisa anggaran MAK ini ${rupiah(sisa)}, sedangkan ${a.jumlah} kegiatan yang menunggu berjumlah ${rupiah(a.usul)}. Bisa disahkan sebagian.`}>
      Pagu kurang {rupiah(a.usul - sisa)} untuk {a.jumlah} kegiatan MAK ini
    </span>
  );
}

/** Keterangan di atas rincian paket */
export function CatatanMakBelumAda() {
  return (
    <p className="grafik-kosong">
      <Icon name="info" />
      <span>MAK paket ini belum ada di FA Detail. {PESAN_MAK_BELUM_ADA}</span>
    </p>
  );
}
