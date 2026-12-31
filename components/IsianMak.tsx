"use client";

/**
 * Isian MAK: Nota Dinas Kwitansi & SPK, dan pencatatan honorarium, gaji, remunerasi, perjadin & invoice.
 *  - Bawaan: pilih dari FA Detail tahun dokumennya; `akun` mempersempit pilihannya (akunJenis di lib/data.ts).
 *  - Tulis manual: untuk kegiatan yang belum ada di kertas kerja. Kegiatannya tetap berjalan sampai dicairkan, tetapi
 *    pengesahan menolaknya sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK itu.
 * Database memeriksa ulang aturan yang sama (app.terima_mak_manual).
 */
import { useMemo, useState, type ReactNode } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import { TombolKolom } from "@/components/IsianDokumen";
import { useStore } from "@/components/StoreProvider";
import { Field } from "@/components/ui";
import { CatatanMakTahun, type MakTahun } from "@/components/usePokTahun";
import { KEGUNAAN_AKUN, akunSesuaiDana } from "@/lib/data";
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

const NAMA_ISIAN = "Mata Anggaran Kegiatan (MAK)";

export default function IsianMak({
  isian,
  dana,
  info,
  akun: akunJenis,
  rinci,
}: {
  isian: ReturnType<typeof useIsianMak>;
  dana: string;
  info: MakTahun;
  /** hanya MAK dengan akun ini yang ditawarkan; kosong = semua akun sumber dananya */
  akun?: string[];
  /** keterangan MAK terpilih (pagu & sisa) */
  rinci?: ReactNode;
}) {
  const { namaAkun } = useStore();
  const { mak, manual, akun, akunBaru, salah, diFa } = isian;
  const opsi: OpsiCombo[] = useMemo(() => {
    if (!dana) return [];
    // MAK yang sudah tersimpan tetap terbaca walaupun akunnya di luar pilihan
    const boleh = info.daftarMak.filter((m) => akunSesuaiDana(m.akun, dana) && (!akunJenis || akunJenis.includes(m.akun) || m.kode === mak));
    if (!akunJenis || akunJenis.length < 2) return boleh.map((m) => ({ value: m.kode, label: m.kode, mono: true }));
    // akunnya lebih dari satu: dikelompokkan per akun, urut seperti di akunJenis; akun lain paling bawah
    const urutan = (a: string) => (akunJenis.includes(a) ? akunJenis.indexOf(a) : akunJenis.length);
    return boleh
      .sort((a, b) => urutan(a.akun) - urutan(b.akun))
      .map((m) => ({ value: m.kode, label: m.kode, mono: true, grup: `${m.akun} · ${KEGUNAAN_AKUN[m.akun] ?? namaAkun(m.akun)}` }));
  }, [dana, info.daftarMak, akunJenis, mak, namaAkun]);

  if (!manual)
    return (
      <div className="full isian-grup">
        <span className="kepala-isian">
          {NAMA_ISIAN}
          {dana && <TombolKolom teks="Tulis manual" ket="untuk MAK yang belum ada di FA Detail" onClick={isian.pakaiManual} />}
        </span>
        <Combobox
          label={NAMA_ISIAN}
          value={mak}
          onChange={isian.setMak}
          opsi={opsi}
          disabled={!dana}
          placeholder={dana ? "Pilih MAK" : "Pilih sumber dana terlebih dahulu"}
          teksCari="Cari kode MAK…"
          kosong={`Tidak ada MAK ${dana} yang cocok`}
        />
        {rinci}
        {dana && akunJenis && (
          <small className="isian-catatan">
            Pilihannya hanya akun {akunJenis.join(", ")}. Akun lain lewat Tulis manual.
          </small>
        )}
        <CatatanMakTahun mak={mak} info={info} />
      </div>
    );

  return (
    <div className="full isian-grup">
      <span className="kepala-isian">
        {NAMA_ISIAN}
        <TombolKolom teks="Pilih dari FA" ket="pilih MAK dari daftar FA Detail" onClick={isian.pakaiDaftar} />
      </span>
      <input
        className="mono"
        aria-label={NAMA_ISIAN}
        value={mak}
        onChange={(e) => isian.tulis(e.target.value)}
        placeholder={`mis. 1975.DAB.002.051.A.${akunJenis?.[0] ?? (dana === "BLU" ? "525112" : "521211")}`}
        aria-invalid={!!salah || undefined}
        spellCheck={false}
        autoComplete="off"
      />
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
          {akunBaru ? "" : ` (akun ${akun} · ${namaAkun(akun)})`}. Kegiatannya tetap bisa diproses sampai dicairkan, tetapi <b>baru bisa disahkan</b> setelah
          Perencanaan mengunggah revisi FA Detail yang memuat MAK ini.
        </p>
      )}
      <small className="isian-catatan">Susunan kode: Kegiatan.KRO.RO.Komponen.Subkomponen.Akun</small>
    </div>
  );
}
