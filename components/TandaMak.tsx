"use client";

/** Penanda dokumen yang MAK-nya belum ada di FA Detail: tetap bisa dicairkan, belum bisa disahkan */
import Icon from "@/components/Icon";

export const PESAN_MAK_BELUM_ADA = "Tetap bisa dicairkan, tetapi belum bisa disahkan sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK ini.";

/** Tanda kecil di tabel */
export function TandaMakBelumAda() {
  return (
    <span className="tanda-mak" title={PESAN_MAK_BELUM_ADA}>
      Belum ada di FA Detail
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
