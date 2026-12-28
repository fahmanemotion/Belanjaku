"use client";

import { useMemo, useState } from "react";
import CetakKegiatan from "@/components/CetakKegiatan";
import FormBelanja, { KonfirmasiHapus } from "@/components/FormBelanja";
import Icon, { type IconName } from "@/components/Icon";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { DiTabelLain, EmptyRow, PageHead, Paginasi, PilihDana, Saring, SearchBox, Status, Tabs, useHalaman, type Tone } from "@/components/ui";
import { STATUS_BELANJA, adalahLangsung, diTahun, tahunTanggal, type Dana } from "@/lib/data";
import { rupiahSingkat, tanggal } from "@/lib/format";
import type { Kegiatan, StatusBelanja } from "@/lib/types";

export const TONE_BELANJA: Record<StatusBelanja, Tone> = {
  "Belum dicairkan": "w",
  Dicairkan: "i",
  Disahkan: "g",
};

type Filter = "Semua" | StatusBelanja;
type FilterPencatat = "Semua" | "Saya";

/**
 * Modul Belanja — dipakai bagian pengadaan barang/jasa untuk mencatat dokumen belanja (Kwitansi & Kontrak)
 * kebutuhan unit kerja secara terpusat (boleh oleh beberapa operator sekaligus).
 * Dokumen BLU yang tersimpan langsung masuk Daftar Pencairan; dokumen RM dianggap sudah dicairkan (Riwayat Pencairan RM)
 * dan langsung masuk Daftar Pengesahan. Honorarium, gaji, remunerasi & perjadin dicatat bendahara dari menu Pencairan. Status berikutnya mengikuti rekap pencairan dan pengesahan oleh bagian keuangan.
 * Tabel dipisah per sumber dana: tombol RM | BLU memindah tabel, kartu ringkasan ikut sumber dana yang dipilih.
 */
export default function Belanja() {
  const { kegiatan: kegiatanSemua, tahunAktif: tahun, izinUbah, infoPengguna, penggunaAktif, boleh, namaUnit, toast, danaAktif: dana, pilihDana } = useStore();
  const [filter, setFilter] = useState<Filter>("Semua");
  const [pencatat, setPencatat] = useState<FilterPencatat>("Semua");
  const [cari, setCari] = useState("");
  const [formBaru, setFormBaru] = useState(false);
  const [diedit, setDiedit] = useState<Kegiatan | null>(null);
  const [dihapus, setDihapus] = useState<Kegiatan | null>(null);
  const [dicetak, setDicetak] = useState<Kegiatan | null>(null);

  const bisaBuat = boleh("belanja.buat");
  /** bendahara & Operator Pencairan: honorarium, gaji, remunerasi & perjadin dicatat dari menu Pencairan; di sini hanya ubah / hapus catatannya */
  const bisaLangsung = !bisaBuat && boleh("belanja.langsung");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  // Hanya dokumen tahun anggaran terpilih (menurut tanggal dokumen)
  const kegiatan = useMemo(() => kegiatanSemua.filter((k) => diTahun(k.tanggal, tahun)), [kegiatanSemua, tahun]);
  // Semua peran melihat seluruh dokumen belanja (pengguna tidak terikat unit kerja); tabel per sumber dana
  const perDana = useMemo(() => ({ RM: kegiatan.filter((k) => k.dana === "RM"), BLU: kegiatan.filter((k) => k.dana === "BLU") }), [kegiatan]);
  const terlihat = perDana[dana];
  const dengan = (s: StatusBelanja) => terlihat.filter((k) => k.status === s);
  const nilai = (xs: Kegiatan[]) => xs.reduce((a, k) => a + k.nilai, 0);

  // Saringan status, pencatat, dan pencarian — sama untuk tabel RM maupun BLU
  const cocok = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (k: Kegiatan) =>
      (filter === "Semua" || k.status === filter) &&
      (pencatat === "Semua" || k.dibuatOleh === penggunaAktif.id) &&
      (!q ||
        [k.id, k.uraian, k.noDokumen, k.penyedia, k.akun, k.mak, namaUnit(k.unit), k.pencairan?.nomor ?? "", k.pengesahan?.nomor ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(q));
  }, [filter, pencatat, cari, penggunaAktif.id, namaUnit]);
  const baris = useMemo(() => terlihat.filter(cocok), [terlihat, cocok]);

  // 20 dokumen per halaman; setiap filter berubah kembali ke halaman 1
  const hal = useHalaman(baris);
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const adaFilter = pencatat !== "Semua" || cari !== "";
  // Hasil pencarian / saringan yang ada di tabel sumber dana lain
  const cocokLain = adaFilter ? perDana[lain].filter(cocok).length : 0;
  // Tahun lain: hasil pencarian / saringan, atau seluruh dokumennya bila tahun ini masih kosong
  const tahunLain = (adaFilter ? kegiatanSemua.filter(cocok) : kegiatan.length === 0 ? kegiatanSemua : []).filter((k) => !diTahun(k.tanggal, tahun)).map((k) => tahunTanggal(k.tanggal));
  const reset = () => {
    setPencatat("Semua");
    setCari("");
    hal.awal();
  };
  const gantiDana = (d: Dana) => {
    pilihDana(d);
    hal.awal();
  };

  /** Ikon edit · hapus · cetak. Edit & hapus hanya untuk pencatat dokumen selama belum dicairkan. */
  const ikonAksi = (k: Kegiatan) => {
    const izin = izinUbah(k);
    const kunci = izin.boleh ? undefined : izin.alasan;
    return (
      <div className="ikon-aksi">
        {(bisaBuat || (bisaLangsung && adalahLangsung(k.jenisDokumen) && k.dibuatOleh === penggunaAktif.id)) && (
          <>
            <TombolIkon ikon="edit" label={`Edit ${k.id}`} kunci={kunci} onClick={() => (kunci ? toast(kunci) : setDiedit(k))} />
            <TombolIkon ikon="trash" label={`Hapus ${k.id}`} kunci={kunci} bahaya onClick={() => (kunci ? toast(kunci) : setDihapus(k))} />
          </>
        )}
        <TombolIkon ikon="print" label={`Cetak ${k.id}`} onClick={() => setDicetak(k)} />
      </div>
    );
  };

  // Keterangan hak akses di atas tabel
  const keterangan = [
    bisaBuat
      ? `Catat dokumen belanja untuk unit kerja mana pun${boleh("belanja.langsung") ? "" : " (Kwitansi & Kontrak; honorarium, gaji, remunerasi & perjadin dicatat bendahara dari menu Pencairan)"}; edit & hapus hanya untuk dokumen catatan Anda yang belum dicairkan (RM: belum disahkan).`
      : bisaLangsung
        ? "Honorarium, gaji, remunerasi & perjadin Anda catat dari menu Pencairan (tombol Catat Honor, Gaji & Perjadin); catatan Anda bisa diubah atau dihapus di sini selama belum diproses."
        : "Anda dapat melihat dan mencetak seluruh dokumen belanja.",
  ].filter(Boolean);

  return (
    <>
      <PageHead
        title="Belanja"
        subtitle="Seluruh dokumen belanja: dari menu Kwitansi & Kontrak, catatan bagian pengadaan, serta honorarium, gaji, remunerasi & perjadin dari bendahara. Dokumen BLU langsung masuk Daftar Pencairan; dokumen RM dianggap sudah dicairkan dan langsung siap disahkan."
        actions={
          <>
            <PilihTahun onGanti={hal.awal} />
            {bisaBuat && (
              <button type="button" className="btn acc" onClick={() => setFormBaru(true)}>
                <Icon name="plus" />
                Catat Belanja
              </button>
            )}
          </>
        }
      />

      <PilihDana
        value={dana}
        onChange={gantiDana}
        info={{
          RM: `${perDana.RM.length} dokumen · ${rupiahSingkat(nilai(perDana.RM))}`,
          BLU: `${perDana.BLU.length} dokumen · ${rupiahSingkat(nilai(perDana.BLU))}`,
        }}
      />

      <div className="stats">
        <div className="stat hot">
          <div className="lbl">Total tercatat · {dana} · TA {tahun}</div>
          <div className="big num">{rupiahSingkat(nilai(terlihat))}</div>
          <div className="note">{terlihat.length} dokumen belanja</div>
        </div>
        {STATUS_BELANJA.map((s) => (
          <div className="stat" key={s}>
            <div className="lbl">{s}</div>
            <div className="big num">{dengan(s).length}</div>
            <div className="note">{rupiahSingkat(nilai(dengan(s)))}</div>
          </div>
        ))}
      </div>

      <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Tabel belanja ${dana}`}>
        <div className="ph">
          <Tabs<Filter>
            label="Filter status"
            value={filter}
            onChange={saring(setFilter)}
            items={[
              { value: "Semua", label: `Semua · ${terlihat.length}` },
              ...STATUS_BELANJA.map((s) => ({ value: s, label: `${s} · ${dengan(s).length}` })),
            ]}
          />
          <div className="tbar filter-kegiatan">
            {(bisaBuat || bisaLangsung) && (
              <Saring<FilterPencatat>
                label="Pencatat"
                value={pencatat}
                onChange={saring(setPencatat)}
                opsi={[
                  { value: "Semua", label: "Semua pencatat" },
                  { value: "Saya", label: "Catatan saya" },
                ]}
              />
            )}
            <SearchBox id="belanja-cari" value={cari} onChange={saring(setCari)} placeholder="Cari kegiatan, dokumen, penyedia" />
            {adaFilter && (
              <button type="button" className="btn soft sm" onClick={reset}>
                <Icon name="close" />
                Reset
              </button>
            )}
          </div>
        </div>
        <p className="info-akses">
          <Icon name="shield" />
          <span>
            Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) · {keterangan.join(" ")}
          </span>
        </p>
        <DiTabelLain jumlah={cocokLain} dana={lain} satuan="dokumen" onBuka={() => gantiDana(lain)} />
        <DiTahunLain tahun={tahunLain} satuan={adaFilter ? "dokumen yang cocok" : "dokumen belanja"} onGanti={hal.awal} />
        <div className="tw stack">
          <table className="tabel-kegiatan">
            <thead>
              <tr>
                <KepalaKegiatan tanpaDana />
                <th>Status</th>
                <th className="th-aksi">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {baris.length === 0 ? (
                <EmptyRow cols={kolomKegiatan(true) + 2}>
                  {terlihat.length === 0
                    ? bisaBuat
                      ? `Belum ada dokumen belanja ${dana} TA ${tahun}. Klik Catat Belanja untuk mencatat dokumen.`
                      : `Belum ada dokumen belanja ${dana} TA ${tahun} yang dicatat.`
                    : `Tidak ada dokumen ${dana} yang cocok dengan filter.`}
                </EmptyRow>
              ) : (
                hal.tampil.map((k) => {
                  const milikSaya = k.dibuatOleh === penggunaAktif.id;
                  const rekap = k.pengesahan ?? k.pencairan;
                  return (
                    <tr key={k.id}>
                      <SelKegiatan k={k} tanpaDana />
                      <td data-label="Status">
                        <Status tone={TONE_BELANJA[k.status]}>{k.status}</Status>
                        {rekap && (
                          <span className="status-rekap mono" title={`${k.pengesahan ? "Rekap pengesahan" : "Rekap pencairan"} · ${tanggal(rekap.tanggal)}`}>
                            {rekap.nomor}
                          </span>
                        )}
                        <span className={`oleh ${milikSaya ? "saya" : ""}`}>dicatat {milikSaya ? "Anda" : infoPengguna(k.dibuatOleh).nama}</span>
                        {k.paketId && (
                          <span className="oleh" title="Dokumen dari menu Kwitansi/Kontrak; diubah atau dibatalkan lewat paketnya">
                            dari paket <span className="mono">{k.paketId}</span>
                          </span>
                        )}
                      </td>
                      <td className="full sel-aksi">
                        <div className="aksi-baris">{ikonAksi(k)}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="dokumen" onPindah={hal.pindah} />
      </section>

      {formBaru && (
        <FormBelanja
          danaAwal={dana}
          onClose={() => setFormBaru(false)}
          onSaved={(d) => {
            setFilter("Semua");
            // dokumen baru tampil di tabel sumber dananya
            if (d !== dana && (d === "RM" || d === "BLU")) pilihDana(d);
            hal.awal();
            setFormBaru(false);
          }}
        />
      )}
      {diedit && (
        <FormBelanja
          awal={diedit}
          langsung={bisaLangsung}
          onClose={() => setDiedit(null)}
          onSaved={(d) => {
            if (d !== dana && (d === "RM" || d === "BLU")) pilihDana(d);
            setDiedit(null);
          }}
        />
      )}
      {dihapus && <KonfirmasiHapus k={dihapus} onClose={() => setDihapus(null)} />}
      {dicetak && <CetakKegiatan k={dicetak} onClose={() => setDicetak(null)} />}
    </>
  );
}

/* ---------- Tombol ikon di kolom Aksi ---------- */
function TombolIkon({
  ikon,
  label,
  onClick,
  kunci,
  bahaya = false,
}: {
  ikon: IconName;
  label: string;
  onClick: () => void;
  /** alasan terkunci; bila diisi tombol tampil redup dan klik hanya menampilkan alasannya */
  kunci?: string;
  bahaya?: boolean;
}) {
  return (
    <button
      type="button"
      className={`ib-aksi ${bahaya ? "bahaya" : ""} ${kunci ? "terkunci" : ""}`}
      aria-label={label}
      aria-disabled={kunci ? true : undefined}
      title={kunci ?? label}
      onClick={onClick}
    >
      <Icon name={ikon} />
      {kunci && (
        <span className="gembok" aria-hidden="true">
          <Icon name="lock" />
        </span>
      )}
    </button>
  );
}
