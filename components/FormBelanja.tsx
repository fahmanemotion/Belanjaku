"use client";

/**
 * Formulir catat / ubah dokumen belanja dan konfirmasi hapusnya (menu Belanja).
 *   `langsung`      : honorarium, honor narsum, gaji, remunerasi, perjadin & invoice, tanpa paket pengadaan (izin belanja.langsung);
 *                     penerimanya per nama dari Referensi → Nominatif Pegawai & Narasumber (components/IsianPenerima.tsx),
 *                     khusus invoice dari Referensi → Penyedia. Honor Narsum & Invoice tidak memakai unit kerja (v135),
 *                     dan hanya Invoice yang memakai nomor dokumen (v147)
 *   tanpa `langsung`: hanya untuk mengubah Kwitansi/Kontrak lama yang dicatat sebelum v83 tanpa paket; yang baru selalu lewat
 *                     tahap Kwitansi / SPK di menu Belanja
 */
import { useEffect, useMemo, useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import IsianMak, { useIsianMak } from "@/components/IsianMak";
import IsianPenerima, { hitungPenerima, type PilihanPenerima } from "@/components/IsianPenerima";
import { useStore, type KegiatanBaru } from "@/components/StoreProvider";
import { useMakTahun } from "@/components/usePokTahun";
import { Field, InputRupiah, Modal } from "@/components/ui";
import { JENIS_DOKUMEN, TANPA_NOMOR, adalahLangsung, akunJenis, akunSesuaiDana, infoJenisDokumen, memakaiNomor, memakaiPenerima, memakaiUnit, nomorDokumen, tahunTanggal, type Dana } from "@/lib/data";
import { rupiah, tanggalBaru, terbilang } from "@/lib/format";
import { akunDariMak } from "@/lib/mak";
import { PesanGanda } from "@/components/IsianDokumen";
import { BATAS_KWITANSI, nomorBelanjaGanda } from "@/lib/pengadaan";
import type { JenisDokumen, Kegiatan, SumberDana } from "@/lib/types";

/* ---------- Konfirmasi hapus (wajib alasan, tercatat di Riwayat Aktivitas) ---------- */
export function KonfirmasiHapus({ k, onClose }: { k: Kegiatan; onClose: () => void }) {
  const { hapusKegiatan, namaAkun, toast } = useStore();
  const [alasan, setAlasan] = useState("");

  return (
    <Modal
      title={`Hapus ${k.id}?`}
      description="Dokumen akan hilang dari menu Belanja dan Pajak. Isi dokumen dan alasan penghapusan tetap tersimpan di Riwayat Aktivitas."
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
        <div><span>{k.jenisDokumen}</span><b className="mono">{nomorDokumen(k) || "tanpa nomor"}</b></div>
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
  const { referensi, nomorDipakai, tambahKegiatan, editKegiatan, penerimaDokumen, boleh, tahunAktif, pilihTahun, toast } = useStore();
  const [uraian, setUraian] = useState(awal?.uraian ?? "");
  const [jenisDokumen, setJenisDokumen] = useState<JenisDokumen | "">(awal?.jenisDokumen ?? (langsung ? "Honorarium" : "Kwitansi"));
  const [isianNomor, setIsianNomor] = useState(awal && memakaiNomor(awal.jenisDokumen) ? nomorDokumen(awal) : "");
  const denganNomor = memakaiNomor(jenisDokumen);
  /** nomor honor dkk. yang telanjur dicatat sebelum v147 tidak ikut terhapus saat dokumennya diubah */
  const noDokumen = denganNomor ? isianNomor.trim() : awal && !memakaiNomor(awal.jenisDokumen) ? awal.noDokumen : TANPA_NOMOR;
  /** honorarium dkk.: pegawai & narasumber; Invoice, Kwitansi & Kontrak: satu penyedia */
  const kePenerima = memakaiPenerima(jenisDokumen);
  const [penyedia, setPenyedia] = useState(awal?.penyediaId ?? "");
  const [penerima, setPenerima] = useState<PilihanPenerima>({});
  /** penerima dokumen yang sedang diubah: dimuat dari database; null = belum, "gagal" = tidak bisa dimuat */
  const [penerimaAwal, setPenerimaAwal] = useState<PilihanPenerima | "gagal" | null>(memakaiPenerima(awal?.jenisDokumen) ? null : {});
  const muatPenerima = async (id: string) => {
    setPenerimaAwal(null);
    const r = await penerimaDokumen(id);
    if (!r) return setPenerimaAwal("gagal");
    const isi = Object.fromEntries(r.map((x) => [x.id, x.nilai ? String(x.nilai) : ""]));
    setPenerimaAwal(isi);
    setPenerima(isi);
  };
  useEffect(() => {
    if (awal && memakaiPenerima(awal.jenisDokumen)) muatPenerima(awal.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const daftarPenerima = useMemo(() => hitungPenerima(penerima, jenisDokumen, referensi), [penerima, jenisDokumen, referensi]);
  const [unit, setUnit] = useState(awal?.unit ?? "");
  const denganUnit = memakaiUnit(jenisDokumen);
  const [dana, setDana] = useState<SumberDana | "">(awal?.dana ?? danaAwal ?? "");
  /** dokumen baru: sumber dananya selalu mengikuti tabel yang sedang dibuka, supaya tidak salah pilih (v135) */
  const danaTetap = !awal && !!danaAwal;
  const [nilai, setNilai] = useState(awal ? String(awal.nilai) : "");
  const [tgl, setTgl] = useState(awal?.tanggal ?? tanggalBaru(tahunAktif));
  const [catatan, setCatatan] = useState("");

  /* ---------- pilihan combobox: cukup nama / kode, tanpa keterangan tambahan ---------- */
  const opsiDokumen: OpsiCombo[] = JENIS_DOKUMEN.filter((j) => (adalahLangsung(j.value) ? boleh("belanja.langsung") : !langsung)).map((j) => ({ value: j.value, label: j.value }));
  // yang nonaktif tetap tampil bila sudah dipakai dokumen ini (agar namanya terbaca, lalu bisa diganti)
  const opsiPenyedia: OpsiCombo[] = referensi.penyedia
    .filter((p) => p.aktif || p.id === awal?.penyediaId)
    .map((p) => ({ value: p.id, label: p.aktif ? p.nama : `${p.nama} (tidak aktif)` }));
  const opsiUnit: OpsiCombo[] = referensi.unit.map((u) => ({ value: u.kode, label: u.nama }));
  const opsiDana: OpsiCombo[] = referensi.dana
    .filter((d) => d.kode === "RM" || d.kode === "BLU")
    .map((d) => ({ value: d.kode, label: d.kode }));

  // MAK dari FA Detail tahun dokumen, hanya akun yang dipakai jenis dokumen & sumber dananya; atau ditulis manual
  const makTahun = useMakTahun(tgl);
  const isianMak = useIsianMak(awal?.mak, dana, makTahun);
  const { mak } = isianMak;
  /** MAK yang dipilih dari daftar dikosongkan bila akunnya di luar pilihan jenis dokumen & sumber dana yang baru */
  const sesuaikanMak = (jenis: string, d: string) => {
    const akun = akunDariMak(mak);
    if (mak && !isianMak.manual && !(akunSesuaiDana(akun, d) && (akunJenis(jenis, d)?.includes(akun) ?? true))) isianMak.setMak("");
  };
  // Nilai tidak dibatasi sisa anggaran MAK (sisa anggaran baru berlaku saat pengesahan)
  const { dirinci } = daftarPenerima;
  const n = kePenerima && dirinci ? daftarPenerima.total : Number(nilai);
  const kalimatNilai = n > 0 ? terbilang(n) : "";
  // nomor yang sudah dipakai dokumen lain langsung diperingatkan dan tidak bisa disimpan
  const ganda = nomorBelanjaGanda({ noDokumen, jenisDokumen, penyediaId: penyedia, tanggal: tgl }, nomorDipakai, awal);

  const gantiDana = (d: string) => {
    setDana(d as SumberDana);
    sesuaikanMak(jenisDokumen, d);
  };

  const simpan = async () => {
    if (kePenerima && (penerimaAwal === null || penerimaAwal === "gagal")) return toast("Daftar penerima dokumen ini belum dimuat");
    const { orang, terisi } = daftarPenerima;
    const kurang = [
      !uraian.trim() && "uraian kegiatan",
      !jenisDokumen && "jenis dokumen",
      !noDokumen && "nomor dokumen",
      kePenerima ? orang.length === 0 && "penerima" : !penyedia && "penyedia",
      denganUnit && !unit && "unit kerja",
      !dana && "sumber dana",
      ...isianMak.kurang,
      !(n > 0) && "nilai",
    ].filter(Boolean);
    if (kurang.length) {
      toast(`Lengkapi ${kurang.join(", ")}`);
      return;
    }
    if (isianMak.salah) return toast(isianMak.salah);
    if (!akunSesuaiDana(akunDariMak(mak), dana)) {
      toast(`MAK ${mak} tidak sesuai untuk sumber dana ${dana}`);
      return;
    }
    if (kePenerima && dirinci && terisi < orang.length) return toast(`${orang.length - terisi} penerima belum diisi jumlahnya`);
    if (ganda) return toast(ganda);
    const data: KegiatanBaru = {
      uraian: uraian.trim(),
      unit: denganUnit ? unit : "",
      dana: dana as SumberDana,
      ...isianMak.kirim,
      akun: akunDariMak(mak),
      jenisDokumen: jenisDokumen as JenisDokumen,
      noDokumen,
      ...(kePenerima ? { penerima: orang.map((o) => (dirinci ? { id: o.id, nilai: Number(penerima[o.id]) } : { id: o.id })) } : { penyediaId: penyedia }),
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
      toast(`${baru.id} tersimpan di tabel ${data.dana} dan masuk menu Validasi`);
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
          ? "Dokumen masih bisa diubah selama dokumen aslinya belum divalidasi. Setiap perubahan tercatat di Riwayat Aktivitas beserta nilai sebelum dan sesudahnya."
          : langsung
            ? "Dicatat langsung tanpa paket pengadaan dan tanpa validasi PPK & Pejabat Pengadaan. Setelah disimpan, dokumen masuk menu Validasi untuk dicocokkan dengan aslinya, lalu Pajak dan Pencairan (Perjadin tidak lewat Pajak). Hanya Anda yang dapat mengubah atau menghapusnya sebelum dokumen aslinya divalidasi."
            : "Isi rincian dokumen belanja kebutuhan unit kerja. Setelah disimpan, dokumen masuk menu Validasi. Hanya Anda yang dapat mengubah atau menghapusnya sebelum dokumen aslinya divalidasi."
      }
      submitLabel={awal ? "Simpan Perubahan" : "Simpan Dokumen"}
      onSubmit={simpan}
      onClose={onClose}
      lebar={langsung || memakaiPenerima(awal?.jenisDokumen)}
      jaga={daftarPenerima.orang.length > 1}
      nonaktif={kePenerima && penerimaAwal === null}
    >
      <Field label="Uraian kegiatan" full>
        <input value={uraian} onChange={(e) => setUraian(e.target.value)} placeholder={
            !langsung
              ? "mis. Pengadaan bahan praktik Diklat BST"
              : jenisDokumen === "Perjadin"
                ? "mis. Perjalanan dinas konsultasi anggaran ke Jakarta, 2 orang"
                : jenisDokumen === "Invoice"
                  ? "mis. Tagihan listrik kampus bulan Januari"
                  : jenisDokumen === "Honor Narsum"
                    ? "mis. Honor narasumber kuliah umum keselamatan pelayaran"
                    : "mis. Honorarium mengajar dosen bulan Januari"
          } />
      </Field>
      <Field label="Jenis dokumen" full={!denganNomor}>
        <Combobox
          value={jenisDokumen}
          onChange={(v) => {
            setJenisDokumen(v as JenisDokumen);
            sesuaikanMak(v, dana);
          }}
          opsi={opsiDokumen}
          placeholder="Pilih jenis dokumen"
        />
      </Field>
      {denganNomor && (
        <Field label="No. dokumen">
          <input value={isianNomor} onChange={(e) => setIsianNomor(e.target.value)} placeholder={infoJenisDokumen(jenisDokumen || "Kwitansi").contohNo} aria-invalid={!!ganda || undefined} />
        </Field>
      )}
      <PesanGanda pesan={ganda ? [ganda] : []} />
      {kePenerima ? (
        penerimaAwal === null ? (
          <p className="full isian-catatan">Memuat daftar penerima…</p>
        ) : penerimaAwal === "gagal" ? (
          <p className="full isian-catatan teks-peringatan">
            Daftar penerima dokumen ini gagal dimuat.{" "}
            <button type="button" className="bi-aksi" onClick={() => muatPenerima(awal!.id)}>
              Coba lagi
            </button>
          </p>
        ) : (
          <>
            {awal && memakaiPenerima(awal.jenisDokumen) && Object.keys(penerimaAwal).length === 0 && (
              <p className="full isian-catatan">
                Penerima yang tercatat sebelumnya: <b>{awal.penyedia}</b>. Pilih nama penerimanya di bawah.
              </p>
            )}
            <IsianPenerima jenis={jenisDokumen} pilihan={penerima} awal={penerimaAwal} onChange={setPenerima} />
          </>
        )
      ) : (
        <Field label="Penyedia" full>
          <Combobox value={penyedia} onChange={setPenyedia} opsi={opsiPenyedia} placeholder="Pilih penyedia" teksCari="Cari penyedia…" />
          {jenisDokumen === "Invoice" && <small className="isian-catatan">Penyedia listrik, air, atau internet yang belum ada ditambahkan Administrator di Referensi → Penyedia.</small>}
        </Field>
      )}
      {denganUnit && (
        <Field label="Unit kerja">
          <Combobox value={unit} onChange={setUnit} opsi={opsiUnit} placeholder="Pilih unit kerja" teksCari="Cari unit kerja…" />
        </Field>
      )}
      <Field label="Sumber dana" full={!denganUnit}>
        {danaTetap ? (
          <>
            <input className="isian-tetap tegas" value={dana} readOnly tabIndex={-1} title={`Mengikuti tabel ${dana} yang sedang dibuka`} />
            <small className="isian-catatan">Mengikuti tabel {dana} yang sedang dibuka.</small>
          </>
        ) : (
          <Combobox value={dana} onChange={gantiDana} opsi={opsiDana} placeholder="Pilih RM atau BLU" />
        )}
      </Field>
      <IsianMak isian={isianMak} dana={dana} info={makTahun} akun={akunJenis(jenisDokumen, dana)} />
      <Field label="Nilai (Rp)">
        {kePenerima && dirinci ? (
          <input className="isian-tetap" value={rupiah(n).replace(/^Rp\s*/, "")} readOnly tabIndex={-1} title="Jumlah semua penerima di atas" />
        ) : (
          <InputRupiah value={nilai} onChange={setNilai} />
        )}
        {kePenerima && dirinci && <small className="isian-catatan">Terjumlah sendiri dari daftar penerima.</small>}
        {kePenerima && jenisDokumen !== "Perjadin" && <small className="isian-catatan">Isi jumlah bruto (sebelum potongan pajak).</small>}
        {jenisDokumen === "Invoice" && <small className="isian-catatan">Isi jumlah total yang ditagihkan.</small>}
        {kalimatNilai && <small className="isian-catatan">{kalimatNilai.charAt(0).toUpperCase() + kalimatNilai.slice(1)}</small>}
        {jenisDokumen === "Kwitansi" && n > BATAS_KWITANSI && (
          <small className="isian-catatan teks-peringatan">Kuitansi paling banyak Rp50 juta; di atasnya memakai SPK lewat menu Belanja.</small>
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
