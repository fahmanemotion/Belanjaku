"use client";

/**
 * Formulir catat / ubah dokumen belanja dan konfirmasi hapusnya (menu Pencairan & Pengesahan).
 *   `langsung`      : honorarium, gaji, remunerasi, perjadin & invoice, tanpa paket pengadaan (izin belanja.langsung);
 *                     penerimanya dari Referensi → Penerima, khusus invoice dari Referensi → Penyedia
 *   tanpa `langsung`: hanya untuk mengubah Kwitansi/Kontrak lama yang dicatat sebelum v83 tanpa paket; yang baru selalu lewat
 *                     tahap Kwitansi / SPK (menu Belanja, Kwitansi, Kontrak)
 */
import { useMemo, useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import { useStore } from "@/components/StoreProvider";
import { CatatanMakTahun, useMakTahun } from "@/components/usePokTahun";
import { Field, InputRupiah, Modal } from "@/components/ui";
import { JENIS_DOKUMEN, adalahLangsung, akunSesuaiDana, cairOtomatis, infoJenisDokumen, memakaiPenerima, tahunTanggal, type Dana } from "@/lib/data";
import { rupiah, tanggalBaru, terbilang } from "@/lib/format";
import { akunDariMak } from "@/lib/mak";
import { PesanGanda } from "@/components/IsianDokumen";
import { BATAS_KWITANSI, nomorBelanjaGanda } from "@/lib/pengadaan";
import type { JenisDokumen, Kegiatan, SumberDana } from "@/lib/types";

/** Penerima bawaan pencatatan langsung: daftar nominatif (dari data awal Referensi → Penerima) */
const PENERIMA_NOMINATIF = "daftar nominatif pegawai";

/* ---------- Konfirmasi hapus (wajib alasan, tercatat di Riwayat Aktivitas) ---------- */
export function KonfirmasiHapus({ k, onClose }: { k: Kegiatan; onClose: () => void }) {
  const { hapusKegiatan, namaAkun, toast } = useStore();
  const [alasan, setAlasan] = useState("");

  return (
    <Modal
      title={`Hapus ${k.id}?`}
      description="Dokumen akan hilang dari daftar belanja serta daftar pencairan/pengesahan. Isi dokumen dan alasan penghapusan tetap tersimpan di Riwayat Aktivitas."
      submitLabel="Hapus dokumen"
      bahaya
      onSubmit={async () => {
        if (alasan.trim().length < 5) {
          toast("Tuliskan alasan penghapusan (minimal 5 karakter)");
          return;
        }
        if (!(await hapusKegiatan(k.id, alasan))) return;
        toast(`${k.id} dihapus`);
        onClose();
      }}
      onClose={onClose}
    >
      <div className="full ringkas">
        <div><span>Uraian</span><b>{k.uraian}</b></div>
        <div><span>{k.jenisDokumen}</span><b className="mono">{k.noDokumen}</b></div>
        <div><span>MAK</span><b className="mono">{k.mak}</b></div>
        <div><span>Akun</span><b>{k.akun} {namaAkun(k.akun)}</b></div>
        <div><span>Status</span><b>{k.status}</b></div>
        <div className="total"><span>Nilai</span><b>{rupiah(k.nilai)}</b></div>
      </div>
      <Field label="Alasan penghapusan" full>
        <textarea rows={2} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Terinput dua kali, yang dipakai BLJ-2026-0408" />
      </Field>
    </Modal>
  );
}

/* ---------- Form catat dokumen belanja / ubah dokumen ---------- */
export default function FormBelanja({
  awal,
  danaAwal,
  langsung = false,
  onClose,
  onSaved,
}: {
  awal?: Kegiatan;
  /** dokumen baru: sumber dana tabel yang sedang dibuka */
  danaAwal?: Dana;
  /** hanya honorarium, gaji, remunerasi, perjadin & invoice */
  langsung?: boolean;
  onClose: () => void;
  /** dipanggil dengan sumber dana dokumen yang tersimpan */
  onSaved: (dana: SumberDana) => void;
}) {
  const { referensi, nomorDipakai, tambahKegiatan, editKegiatan, boleh, tahunAktif, pilihTahun, toast } = useStore();
  const [uraian, setUraian] = useState(awal?.uraian ?? "");
  const [jenisDokumen, setJenisDokumen] = useState<JenisDokumen | "">(awal?.jenisDokumen ?? (langsung ? "Honorarium" : "Kwitansi"));
  const [noDokumen, setNoDokumen] = useState(awal?.noDokumen ?? "");
  /** honorarium dkk.: daftar Penerima (bawaan daftar nominatif); Invoice, Kwitansi & Kontrak: daftar Penyedia */
  const kePenerima = memakaiPenerima(jenisDokumen);
  const pihakBawaan = (penerima: boolean) =>
    penerima ? (referensi.penerima.find((p) => p.aktif && p.nama.trim().toLowerCase() === PENERIMA_NOMINATIF)?.id ?? "") : "";
  const [penyedia, setPenyedia] = useState(awal?.penyediaId ?? pihakBawaan(langsung));
  const gantiJenis = (v: string) => {
    setJenisDokumen(v as JenisDokumen);
    if (memakaiPenerima(v) !== kePenerima) setPenyedia(pihakBawaan(memakaiPenerima(v)));
  };
  const [unit, setUnit] = useState(awal?.unit ?? "");
  const [dana, setDana] = useState<SumberDana | "">(awal?.dana ?? danaAwal ?? "");
  const [mak, setMak] = useState(awal?.mak ?? "");
  const [nilai, setNilai] = useState(awal ? String(awal.nilai) : "");
  const [tgl, setTgl] = useState(awal?.tanggal ?? tanggalBaru(tahunAktif));
  const [catatan, setCatatan] = useState("");

  /* ---------- pilihan combobox: cukup nama / kode, tanpa keterangan tambahan ---------- */
  const opsiDokumen: OpsiCombo[] = JENIS_DOKUMEN.filter((j) => (adalahLangsung(j.value) ? boleh("belanja.langsung") : !langsung)).map((j) => ({ value: j.value, label: j.value }));
  const daftarPihak = kePenerima ? referensi.penerima : referensi.penyedia;
  // yang nonaktif tetap tampil bila sudah dipakai dokumen ini (agar namanya terbaca, lalu bisa diganti)
  const opsiPenyedia: OpsiCombo[] = daftarPihak
    .filter((p) => p.aktif || p.id === awal?.penyediaId)
    .map((p) => ({ value: p.id, label: p.aktif ? p.nama : `${p.nama} (tidak aktif)` }));
  const opsiUnit: OpsiCombo[] = referensi.unit.map((u) => ({ value: u.kode, label: u.nama }));
  const opsiDana: OpsiCombo[] = referensi.dana
    .filter((d) => d.kode === "RM" || d.kode === "BLU")
    .map((d) => ({ value: d.kode, label: d.kode }));

  // MAK dari DIPA tahun dokumen (urutan sesuai DIPA), hanya yang akunnya sesuai sumber dana
  const makTahun = useMakTahun(tgl);
  const { daftarMak } = makTahun;
  const opsiMak: OpsiCombo[] = useMemo(
    () => (dana ? daftarMak.filter((m) => akunSesuaiDana(m.akun, dana)).map((m) => ({ value: m.kode, label: m.kode, mono: true })) : []),
    [dana, daftarMak],
  );
  // Nilai tidak dibatasi sisa anggaran MAK (sisa anggaran baru berlaku saat pengesahan)
  const n = Number(nilai);
  const kalimatNilai = n > 0 ? terbilang(n) : "";
  // nomor yang sudah dipakai dokumen lain langsung diperingatkan dan tidak bisa disimpan
  const ganda = nomorBelanjaGanda({ noDokumen, jenisDokumen, penyediaId: penyedia, tanggal: tgl }, nomorDipakai, awal);

  const gantiDana = (d: string) => {
    setDana(d as SumberDana);
    // MAK lama dikosongkan bila akunnya tidak sesuai sumber dana baru
    if (mak && !akunSesuaiDana(akunDariMak(mak), d)) setMak("");
  };

  const simpan = async () => {
    const kurang = [
      !uraian.trim() && "uraian kegiatan",
      !jenisDokumen && "jenis dokumen",
      !noDokumen.trim() && "nomor dokumen",
      !penyedia && (kePenerima ? "penerima" : "penyedia"),
      !unit && "unit kerja",
      !dana && "sumber dana",
      !mak && "Mata Anggaran Kegiatan",
      !(n > 0) && "nilai",
    ].filter(Boolean);
    if (kurang.length) {
      toast(`Lengkapi ${kurang.join(", ")}`);
      return;
    }
    if (!akunSesuaiDana(akunDariMak(mak), dana)) {
      toast(`MAK ${mak} tidak sesuai untuk sumber dana ${dana}`);
      return;
    }
    if (ganda) return toast(ganda);
    const data = {
      uraian: uraian.trim(),
      unit,
      dana: dana as SumberDana,
      mak,
      akun: akunDariMak(mak),
      jenisDokumen: jenisDokumen as JenisDokumen,
      noDokumen: noDokumen.trim(),
      penyediaId: penyedia,
      penyedia: daftarPihak.find((p) => p.id === penyedia)?.nama ?? "",
      nilai: n,
      tanggal: tgl,
    };
    if (awal) {
      const hasil = await editKegiatan(awal.id, data, catatan);
      if (!hasil) return;
      if (hasil.berubah === 0) {
        toast("Belum ada perubahan untuk disimpan");
        return;
      }
      toast(`${awal.id}: ${hasil.berubah} kolom diubah`);
    } else {
      const baru = await tambahKegiatan(data);
      if (!baru) return;
      toast(
        cairOtomatis(data.dana)
          ? `${baru.id} tersimpan di tabel ${data.dana} · dicairkan otomatis dan masuk Daftar Pengesahan`
          : `${baru.id} tersimpan di tabel ${data.dana} dan masuk Daftar Pencairan`,
      );
    }
    // dokumen tersimpan langsung terlihat: tahun anggaran mengikuti tanggal dokumennya
    if (tahunTanggal(data.tanggal) !== tahunAktif) pilihTahun(tahunTanggal(data.tanggal));
    onSaved(data.dana);
  };

  return (
    <Modal
      title={awal ? `Ubah ${awal.id}` : langsung ? "Catat Honor, Gaji, Remunerasi, Perjadin & Invoice" : "Catat Dokumen Belanja"}
      description={
        awal
          ? "Dokumen masih bisa diubah selama belum dicairkan (RM: belum disahkan). Setiap perubahan tercatat di Riwayat Aktivitas beserta nilai sebelum dan sesudahnya."
          : langsung
            ? "Dicatat langsung tanpa paket pengadaan dan tanpa validasi PPK & Pejabat Pengadaan. Setelah disimpan, dokumen BLU masuk Daftar Pencairan, sedangkan dokumen RM dianggap sudah dicairkan dan langsung masuk Daftar Pengesahan. Hanya Anda yang dapat mengubah atau menghapusnya selama belum diproses."
            : "Isi rincian dokumen belanja kebutuhan unit kerja. Setelah disimpan, dokumen BLU masuk Daftar Pencairan, sedangkan dokumen RM dianggap sudah dicairkan dan langsung masuk Daftar Pengesahan. Hanya Anda yang dapat mengubah atau menghapusnya selama belum dicairkan (RM: belum disahkan)."
      }
      submitLabel={awal ? "Simpan Perubahan" : "Simpan Dokumen"}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Field label="Uraian kegiatan" full>
        <input value={uraian} onChange={(e) => setUraian(e.target.value)} placeholder={
            !langsung
              ? "mis. Pengadaan bahan praktik Diklat BST"
              : jenisDokumen === "Perjadin"
                ? "mis. Perjalanan dinas konsultasi anggaran ke Jakarta, 2 orang"
                : jenisDokumen === "Invoice"
                  ? "mis. Tagihan listrik kampus bulan Januari"
                  : "mis. Honorarium mengajar dosen bulan Januari"
          } />
      </Field>
      <Field label="Jenis dokumen">
        <Combobox value={jenisDokumen} onChange={gantiJenis} opsi={opsiDokumen} placeholder="Pilih jenis dokumen" />
      </Field>
      <Field label="No. dokumen">
        <input value={noDokumen} onChange={(e) => setNoDokumen(e.target.value)} placeholder={infoJenisDokumen(jenisDokumen || "Kwitansi").contohNo} aria-invalid={!!ganda || undefined} />
      </Field>
      <PesanGanda pesan={ganda ? [ganda] : []} />
      <Field label={kePenerima ? "Penerima" : "Penyedia"} full>
        <Combobox value={penyedia} onChange={setPenyedia} opsi={opsiPenyedia} placeholder={`Pilih ${kePenerima ? "penerima" : "penyedia"}`} teksCari={`Cari ${kePenerima ? "penerima" : "penyedia"}…`} />
        {kePenerima && (
          <small className="isian-catatan">
            Untuk banyak orang pilih daftar nominatif; rincian per orang tetap di lampiran dokumennya. Penerima baru ditambahkan di Referensi → Penerima.
          </small>
        )}
        {jenisDokumen === "Invoice" && <small className="isian-catatan">Penyedia listrik, air, atau internet yang belum ada ditambahkan Administrator di Referensi → Penyedia.</small>}
      </Field>
      <Field label="Unit kerja">
        <Combobox value={unit} onChange={setUnit} opsi={opsiUnit} placeholder="Pilih unit kerja" teksCari="Cari unit kerja…" />
      </Field>
      <Field label="Sumber dana">
        <Combobox value={dana} onChange={gantiDana} opsi={opsiDana} placeholder="Pilih RM atau BLU" />
      </Field>
      <Field label="Mata Anggaran Kegiatan (MAK)" full>
        <Combobox
          value={mak}
          onChange={setMak}
          opsi={opsiMak}
          disabled={!dana}
          placeholder={dana ? "Pilih MAK" : "Pilih sumber dana terlebih dahulu"}
          teksCari="Cari kode MAK…"
          kosong={`Tidak ada MAK ${dana} yang cocok`}
        />
        <CatatanMakTahun mak={mak} info={makTahun} />
      </Field>
      <Field label="Nilai (Rp)">
        <InputRupiah value={nilai} onChange={setNilai} />
        {kePenerima && jenisDokumen !== "Perjadin" && <small className="isian-catatan">Isi jumlah bruto (sebelum potongan pajak).</small>}
        {jenisDokumen === "Invoice" && <small className="isian-catatan">Isi jumlah total yang ditagihkan.</small>}
        {kalimatNilai && <small className="isian-catatan">{kalimatNilai.charAt(0).toUpperCase() + kalimatNilai.slice(1)}</small>}
        {jenisDokumen === "Kwitansi" && n > BATAS_KWITANSI && (
          <small className="isian-catatan teks-peringatan">Kuitansi paling banyak Rp50 juta; di atasnya memakai Kontrak (SPK) lewat menu Kontrak.</small>
        )}
      </Field>
      <Field label="Tanggal dokumen">
        <input type="date" value={tgl} onChange={(e) => setTgl(e.target.value)} />
      </Field>
      {awal && (
        <Field label="Catatan perubahan (opsional)" full>
          <textarea rows={2} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. Penyesuaian harga sesuai penawaran akhir" />
        </Field>
      )}
    </Modal>
  );
}
