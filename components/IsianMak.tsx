"use client";

/**
 * Isian MAK pada Nota Dinas (menu Kwitansi & Kontrak).
 *  - Bawaan: pilih dari FA Detail tahun nota dinas.
 *  - Tulis manual: untuk kegiatan yang belum ada di kertas kerja. Paketnya tetap berjalan sampai dicairkan, tetapi
 *    pengesahan menolaknya sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK itu.
 * Database memeriksa ulang aturan yang sama (app.terima_mak_manual).
 */
import { useMemo, useState, type ReactNode } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import { useStore } from "@/components/StoreProvider";
import { Field } from "@/components/ui";
import { CatatanMakTahun, type MakTahun } from "@/components/usePokTahun";
import { akunSesuaiDana } from "@/lib/data";
import { akunDariMak, rapikanMak, salahMak } from "@/lib/mak";

/** `makAwal`: MAK paket yang sedang diubah; bila belum ada di FA Detail, isian langsung terbuka dalam mode manual */
export function useIsianMak(makAwal: string | undefined, dana: string, info: MakTahun, akunUraianAwal = "") {
  const { referensi } = useStore();
  const [mak, setMak] = useState(makAwal ?? "");
  const [pilihan, setPilihan] = useState<"daftar" | "manual" | null>(null);
  const [akunUraian, setAkunUraian] = useState(akunUraianAwal);
  const diFa = info.daftarMak.find((m) => m.kode === mak);
  const manual = pilihan ? pilihan === "manual" : !!makAwal && mak === makAwal && !info.memuat && !diFa;
  const akun = akunDariMak(mak);
  const salah = manual && mak ? salahMak(mak, dana) : null;
  /** akun yang belum ada di Referensi: namanya ditulis di sini lalu ikut ditambahkan */
  const akunBaru = manual && !!mak && !salah && !diFa && !referensi.akun.some((a) => a.kode === akun);
  return {
    mak,
    setMak,
    /** ketikan di mode manual (mode tetap manual walaupun isinya dihapus) */
    tulis: (teks: string) => {
      setPilihan("manual");
      setMak(rapikanMak(teks));
    },
    manual,
    akun,
    akunUraian,
    setAkunUraian,
    akunBaru,
    salah,
    diFa,
    pakaiManual: () => setPilihan("manual"),
    pakaiDaftar: () => {
      setPilihan("daftar");
      if (!diFa) setMak("");
    },
    /** isian yang belum lengkap, untuk pesan "Lengkapi …" */
    kurang: [!mak && "MAK", akunBaru && akunUraian.trim().length < 3 && `nama akun ${akun}`],
    kirim: { mak, makManual: manual && !diFa ? true : undefined, akunUraian: akunBaru ? akunUraian.trim() : undefined },
  };
}

export default function IsianMak({
  isian,
  dana,
  info,
  rinci,
}: {
  isian: ReturnType<typeof useIsianMak>;
  dana: string;
  info: MakTahun;
  /** keterangan MAK terpilih (pagu & sisa) */
  rinci?: ReactNode;
}) {
  const { namaAkun } = useStore();
  const { mak, manual, akun, akunBaru, salah, diFa } = isian;
  const opsi: OpsiCombo[] = useMemo(
    () => (dana ? info.daftarMak.filter((m) => akunSesuaiDana(m.akun, dana)).map((m) => ({ value: m.kode, label: m.kode, mono: true })) : []),
    [dana, info.daftarMak],
  );

  if (!manual)
    return (
      <div className="full isian-mak">
        <Field label="Mata Anggaran Kegiatan (MAK)">
          <Combobox
            value={mak}
            onChange={isian.setMak}
            opsi={opsi}
            disabled={!dana}
            placeholder={dana ? "Pilih MAK" : "Pilih sumber dana terlebih dahulu"}
            teksCari="Cari kode MAK…"
            kosong={`Tidak ada MAK ${dana} yang cocok`}
          />
          {rinci}
          <CatatanMakTahun mak={mak} info={info} />
        </Field>
        <small className="isian-catatan">
          Kegiatannya belum ada di kertas kerja?{" "}
          <button type="button" className="tautan" onClick={isian.pakaiManual} disabled={!dana}>
            Tulis MAK manual
          </button>
        </small>
      </div>
    );

  return (
    <div className="full isian-mak">
      <Field label="Mata Anggaran Kegiatan (MAK), ditulis manual">
        <input
          className="mono"
          value={mak}
          onChange={(e) => isian.tulis(e.target.value)}
          placeholder={`mis. 1975.DAB.002.051.A.${dana === "BLU" ? "525112" : "521211"}`}
          aria-invalid={!!salah || undefined}
          spellCheck={false}
          autoComplete="off"
        />
      </Field>
      {akunBaru && (
        <Field label={`Nama akun ${akun}`}>
          <input value={isian.akunUraian} maxLength={150} onChange={(e) => isian.setAkunUraian(e.target.value)} placeholder="mis. Belanja Barang Non Operasional Lainnya" />
          <small className="isian-catatan">Akun ini belum ada di Referensi dan akan ditambahkan dengan nama yang ditulis di sini.</small>
        </Field>
      )}
      {salah && <small className="isian-catatan teks-peringatan">{salah}</small>}
      {mak && !salah && diFa && (
        <small className="isian-catatan">
          MAK ini sudah ada di FA Detail TA {info.tahunFa}: {diFa.akunUraian}.
        </small>
      )}
      {mak && !salah && !diFa && !info.memuat && (
        <p className="peringatan-isian">
          MAK ini belum ada di FA Detail{info.tahunFa ? ` TA ${info.tahunFa}` : ""}
          {akunBaru ? "" : ` (akun ${akun} · ${namaAkun(akun)})`}. Paket tetap bisa diproses sampai dicairkan, tetapi <b>baru bisa disahkan</b> setelah Perencanaan
          mengunggah revisi FA Detail yang memuat MAK ini.
        </p>
      )}
      <small className="isian-catatan">
        Susunan kode: Kegiatan.KRO.RO.Komponen.Subkomponen.Akun{" "}
        <button type="button" className="tautan" onClick={isian.pakaiDaftar}>
          Pilih dari FA Detail
        </button>
      </small>
    </div>
  );
}
