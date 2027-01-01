"use client";

/**
 * Upload FA Detail (SAKTI) untuk memperbarui Kertas Kerja POK.
 * Berkas dibaca di browser (lib/faDetail.ts), ringkasan & hasil validasinya ditampilkan dulu,
 * baru diterapkan setelah pengguna menekan "Terapkan data".
 */
import { useState } from "react";
import Icon from "./Icon";
import { useStore } from "./StoreProvider";
import { Modal } from "./ui";
import { bacaPeriode, jumlah } from "@/lib/data";
import { bacaFaDetail, type HasilFa } from "@/lib/faDetail";
import { desimal, rupiah } from "@/lib/format";

export default function UnggahFaDetail({ onClose, onTersimpan }: { onClose: () => void; /** dipanggil dengan tahun anggaran berkas yang baru diterapkan */ onTersimpan?: (tahun: number) => void }) {
  const { terapkanPok, dataPokFa, muatPokTahun, kegiatan, rekap, toast } = useStore();
  const [membaca, setMembaca] = useState(false);
  const [hasil, setHasil] = useState<HasilFa | null>(null);
  const [berkas, setBerkas] = useState<File | null>(null);
  const [seret, setSeret] = useState(false);
  /** peringatan bila berkas tampak lebih lama dari FA Detail yang sedang dipakai */
  const [usang, setUsang] = useState<string | null>(null);

  const cekUsang = async (h: HasilFa): Promise<string | null> => {
    const p = h.ok ? bacaPeriode(h.ringkasan.periode) : null;
    if (!h.ok || !p) return null;
    const lama = dataPokFa?.sumber.tahun === p.tahun ? dataPokFa : await muatPokTahun(p.tahun);
    if (!lama) return null;
    const pl = bacaPeriode(lama.sumber.periode);
    if (pl && p.bulan < pl.bulan) return `Berkas ini periode ${h.ringkasan.periode}, lebih lama dari FA Detail yang sedang dipakai (${lama.sumber.periode}). Pagu dan realisasi akan mundur ke periode itu.`;
    // realisasi tidak bertambah padahal sudah ada pengesahan → berkas kemungkinan diunduh sebelum pengesahan
    // (dihitung menurut tahun dokumen, sama dengan database: dokumen 2026 yang disahkan Januari 2027 tetap memotong pagu 2026)
    const { diunggah } = lama.sumber;
    const rekapBaru = new Set(rekap.filter((r) => r.jenisRekap === "pengesahan" && !!diunggah && r.dibuatPada >= diunggah).map((r) => r.nomor));
    const sejak = kegiatan.filter((k) => k.pengesahan && rekapBaru.has(k.pengesahan.nomor) && k.tanggal.startsWith(`${p.tahun}-`));
    if (sejak.length && h.ringkasan.total.realisasi <= jumlah(lama.mak.map((m) => m[3])))
      return `Realisasi di berkas ini tidak bertambah, padahal ada ${sejak.length} dokumen TA ${p.tahun} (${rupiah(jumlah(sejak.map((k) => k.nilai)))}) yang disahkan sejak FA Detail terakhir diunggah. Pastikan berkas diunduh dari SAKTI setelah pengesahan itu; bila tidak, sisa anggaran akan tampak lebih besar dari sebenarnya.`;
    return null;
  };

  const baca = async (f?: File | null) => {
    if (!f) return;
    setMembaca(true);
    setHasil(null);
    setUsang(null);
    const h = await bacaFaDetail(f);
    setUsang(await cekUsang(h));
    setHasil(h);
    setBerkas(h.ok ? f : null);
    setMembaca(false);
  };

  const terapkan = async () => {
    if (!hasil?.ok) {
      toast(membaca ? "Tunggu, berkas masih dibaca" : "Pilih berkas FA Detail yang valid terlebih dahulu");
      return;
    }
    // data disimpan ke database; file asli diarsipkan di Supabase Storage
    if (await terapkanPok(hasil.data, berkas ?? undefined)) {
      const r = hasil.ringkasan;
      toast(`Kertas Kerja POK diperbarui · ${desimal(r.jumlahMak, 0)} MAK${r.jumlahItem ? ` · ${desimal(r.jumlahItem, 0)} item` : ""}`);
      const tahun = bacaPeriode(r.periode)?.tahun;
      if (tahun) onTersimpan?.(tahun);
      onClose();
    }
  };

  const r = hasil?.ok ? hasil.ringkasan : null;

  return (
    <Modal
      title="Upload FA Detail"
      description="Berkas Excel (.xlsx) dari SAKTI: Laporan FA Detail 16 Segmen basis SP2D (judulnya LAPORAN REALISASI SP2D), per Program sampai Akun atau Item. Basis akrual ditolak. Kertas Kerja POK untuk semua pengguna diganti dengan isi berkas ini. Boleh diunggah setiap hari: unggahan sebelumnya di bulan yang sama ditimpa."
      submitLabel="Terapkan data"
      onSubmit={terapkan}
      onClose={onClose}
    >
      <label
        className={`unggah-zona full ${seret ? "seret" : ""} ${r ? "ada" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setSeret(true);
        }}
        onDragLeave={() => setSeret(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSeret(false);
          baca(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            baca(e.target.files?.[0]);
            e.target.value = ""; // berkas yang sama bisa dipilih ulang
          }}
        />
        <span className="unggah-ikon">
          <Icon name={r ? "file" : "upload"} />
        </span>
        <b>{membaca ? "Membaca berkas…" : r ? r.file : "Pilih berkas atau seret ke sini"}</b>
        <small>{r ? "Klik untuk memilih berkas lain" : "Format .xlsx · FA Detail 16 Segmen basis SP2D dari SAKTI"}</small>
      </label>

      {hasil && !hasil.ok && (
        <p className="unggah-galat full" role="alert">
          <Icon name="info" />
          {hasil.pesan}
        </p>
      )}

      {r && (
        <>
          <div className="full ringkas unggah-ringkas">
            <div><span>Satuan kerja</span><b>{r.satker || "-"}</b></div>
            <div><span>Periode</span><b>{r.periode || "-"}</b></div>
            <div><span>Rincian</span><b>{r.tingkat === "item" ? `${desimal(r.jumlahMak, 0)} MAK · ${desimal(r.jumlahItem, 0)} item` : `${desimal(r.jumlahMak, 0)} MAK (tanpa item)`}</b></div>
            <div><span>Pagu</span><b className="num">{rupiah(r.total.pagu)}</b></div>
            <div><span>Realisasi</span><b className="num">{rupiah(r.total.realisasi)}</b></div>
            {r.total.lock > 0 && <div><span>Blokir</span><b className="num">{rupiah(r.total.lock)}</b></div>}
            <div className="total"><span>Sisa anggaran</span><b className="num">{rupiah(r.total.sisa)}</b></div>
          </div>

          <ul className="unggah-cek full" aria-label="Hasil validasi">
            <li className="ok">
              <Icon name="check" />
              Basis SP2D · {r.judul}
            </li>
            {usang && (
              <li className="warn">
                <Icon name="info" />
                {usang}
              </li>
            )}
            {r.totalLaporan && (
              <li className={r.totalCocok ? "ok" : "warn"}>
                <Icon name={r.totalCocok ? "check" : "info"} />
                {r.totalCocok
                  ? "Pagu, blokir, dan realisasi cocok dengan baris JUMLAH SELURUHNYA"
                  : `Total belum cocok dengan baris JUMLAH SELURUHNYA (laporan: pagu ${rupiah(r.totalLaporan.pagu)}, realisasi ${rupiah(r.totalLaporan.realisasi)}) — periksa kembali berkasnya`}
              </li>
            )}
            <li className="ok">
              <Icon name="check" />
              Sumber dana terisi dari kode akun: RM {desimal(r.makRm, 0)} MAK · BLU {desimal(r.makBlu, 0)} MAK
            </li>
            {r.tingkat === "item" && (
              <li className={r.itemTidakCocok ? "warn" : "ok"}>
                <Icon name={r.itemTidakCocok ? "info" : "check"} />
                {r.itemTidakCocok ? `${r.itemTidakCocok} akun: jumlah item tidak sama dengan nilai akunnya` : "Jumlah item sama dengan nilai setiap akun"}
              </li>
            )}
            {r.barisSambungan > 0 && (
              <li className="ok">
                <Icon name="check" />
                {r.barisSambungan} uraian yang terpotong pergantian halaman sudah digabung
              </li>
            )}
            {r.peringatan.map((p) => (
              <li key={p} className="warn">
                <Icon name="info" />
                {p}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
