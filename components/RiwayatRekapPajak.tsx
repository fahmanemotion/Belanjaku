"use client";

/**
 * Riwayat Rekap Pajak (menu Pajak): pajak yang sudah dibayar, satu baris untuk satu rekap (PJK-2026-0001) yang terbentuk saat "Bayar Pajak".
 * Baris diklik → daftar kegiatan di dalamnya. Tanggal bayar, No. billing / NTPN & catatannya bisa dilengkapi (izin pajak.kelola).
 * Kegiatan yang salah dilepas satu per satu lewat tombol Batal (v132): kembali ke Rekap Pajak, hitungan pajak & Pencairannya tetap.
 * Kegiatan juga keluar bila tahap Pajak dibuka lewat pengajuan perubahan. Rekap yang tidak berisi lagi hilang sendiri.
 */
import { useState } from "react";
import Icon from "@/components/Icon";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import { RincianPajak, namaBulan, pajakBaris, perJenisPajak, useIsianBayar, type Baris } from "@/components/RekapPajak";
import { useStore } from "@/components/StoreProvider";
import { DiTabelLain, EmptyRow, Field, Modal, Paginasi, Saring, SearchBox, Status, useHalaman } from "@/components/ui";
import type { Dana } from "@/lib/data";
import { rupiah, tanggal, tanggalJam } from "@/lib/format";
import type { RekapPajak } from "@/lib/types";

/** Satu rekap yang sudah dibayar beserta kegiatannya */
export interface RekapBayar {
  r: RekapPajak;
  isi: Baris[];
}
const pajakRekap = ({ r }: RekapBayar) => r.ppn + r.pph;
export const totalRekap = (xs: RekapBayar[]) => xs.reduce((s, x) => s + pajakRekap(x), 0);
const bulanBayar = ({ r }: RekapBayar) => r.tanggal.slice(0, 7);

const TombolUbah = ({ r, onClick }: { r: RekapPajak; onClick: () => void }) => (
  <button type="button" className="ib-aksi" aria-label={`Ubah data bayar ${r.nomor}`} title={`Ubah tanggal bayar atau No. billing / NTPN ${r.nomor}`} onClick={onClick}>
    <Icon name="edit" />
  </button>
);

export default function RiwayatRekapPajak({ daftar, daftarLain }: { daftar: RekapBayar[]; /** tabel sumber dana lain, untuk ajakan pindah saat mencari */ daftarLain: RekapBayar[] }) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, infoPengguna, boleh } = useStore();
  const [bulan, setBulan] = useState("Semua");
  const [cari, setCari] = useState("");
  /** nomor rekap yang daftar kegiatannya dibuka, dan yang data bayarnya sedang diubah */
  const [dibuka, setDibuka] = useState<string | null>(null);
  const [diubah, setDiubah] = useState<string | null>(null);
  const bisa = boleh("pajak.kelola");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const q = cari.trim().toLowerCase();
  const cocok = (x: RekapBayar) =>
    (bulan === "Semua" || bulanBayar(x) === bulan) &&
    (!q ||
      [x.r.nomor, x.r.referensi ?? "", x.r.catatan ?? "", infoPengguna(x.r.dibuatOleh).nama, ...x.isi.flatMap(({ k }) => [k.id, k.uraian, k.noDokumen, k.penyedia])]
        .join(" ")
        .toLowerCase()
        .includes(q));
  const tampil = daftar.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = bulan !== "Semua" || cari !== "";
  const saring = (set: (v: string) => void) => (v: string) => {
    set(v);
    hal.awal();
  };
  const bulanAda = [...new Set(daftar.map(bulanBayar))].sort().reverse();
  const terbuka = daftar.find((x) => x.r.nomor === dibuka);
  const lengkapi = daftar.find((x) => x.r.nomor === diubah);
  const jumlah = (f: (r: RekapPajak) => number) => tampil.reduce((s, x) => s + f(x.r), 0);

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Riwayat Rekap Pajak ${dana}`}>
      {terbuka ? (
        <IsiRekap key={terbuka.r.nomor} {...terbuka} bisa={bisa} onKembali={() => setDibuka(null)} onUbah={() => setDiubah(terbuka.r.nomor)} />
      ) : (
        <>
          <div className="ph">
            <div>
              <h3>Riwayat Rekap Pajak {dana}</h3>
              <p className="sub">
                {tampil.length} rekap · {jumlah((r) => r.jumlah)} kegiatan · pajak dibayar {rupiah(totalRekap(tampil))}
              </p>
            </div>
            <div className="tbar filter-kegiatan">
              <Saring
                label="Bulan bayar"
                value={bulan}
                onChange={saring(setBulan)}
                opsi={[
                  { value: "Semua", label: "Semua bulan bayar" },
                  ...bulanAda.map((b) => ({ value: b, label: `${namaBulan(b)} · ${daftar.filter((x) => bulanBayar(x) === b).length}` })),
                ]}
              />
              <SearchBox id="riwayat-rekap-pajak-cari" value={cari} onChange={saring(setCari)} placeholder="Cari rekap, NTPN, kegiatan" />
              {adaFilter && (
                <button
                  type="button"
                  className="btn soft sm"
                  onClick={() => {
                    setBulan("Semua");
                    setCari("");
                    hal.awal();
                  }}
                >
                  <Icon name="close" />
                  Reset
                </button>
              )}
            </div>
          </div>
          <DiTabelLain jumlah={adaFilter ? daftarLain.filter(cocok).length : 0} dana={lain} satuan="rekap" onBuka={() => pilihDana(lain)} />
          <div className="tw stack">
            <table className="tabel-rekap tabel-rekap-pajak">
              <thead>
                <tr>
                  <th>Rekap</th>
                  <th>Tgl. Bayar</th>
                  <th className="r">PPN</th>
                  <th className="r">PPh</th>
                  <th className="r">Total Pajak</th>
                  <th>No. Billing / NTPN</th>
                  <th className="r">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {tampil.length === 0 ? (
                  <EmptyRow cols={7}>
                    {adaFilter ? `Tidak ada rekap ${dana} yang cocok dengan filter.` : `Belum ada pajak ${dana} TA ${tahun} yang dibayar. Centang kegiatan di Rekap Pajak, lalu klik Bayar Pajak.`}
                  </EmptyRow>
                ) : (
                  hal.tampil.map(({ r, isi }) => (
                    <tr key={r.nomor} className="bisa-klik" onClick={() => setDibuka(r.nomor)}>
                      <td className="main">
                        <span className="uraian-rekap">
                          <b className="mono">{r.nomor}</b>
                          <small>
                            {r.jumlah} kegiatan · {isi[0]?.k.uraian}
                            {isi.length > 1 && `, ${isi[1].k.uraian}`}
                            {isi.length > 2 && `, dan ${isi.length - 2} lainnya`}
                          </small>
                          {r.catatan && <small>{r.catatan}</small>}
                        </span>
                      </td>
                      <td className="num" data-label="Tgl. Bayar">
                        {tanggal(r.tanggal)}
                        <small className="sub-ref">{infoPengguna(r.dibuatOleh).nama}</small>
                      </td>
                      <td className="r num" data-label="PPN">
                        {rupiah(r.ppn)}
                      </td>
                      <td className="r num" data-label="PPh">
                        {rupiah(r.pph)}
                        {perJenisPajak(isi)
                          .filter((x) => x.nama !== "PPN")
                          .map((x) => (
                            <small key={x.nama} className="sub-ref">
                              {x.nama} {rupiah(x.nilai)}
                            </small>
                          ))}
                      </td>
                      <td className="r num" data-label="Total Pajak">
                        <b>{rupiah(r.ppn + r.pph)}</b>
                      </td>
                      <td data-label="No. Billing / NTPN">{r.referensi ? <span className="mono">{r.referensi}</span> : <Status tone="w">Belum diisi</Status>}</td>
                      {/* tombolnya tidak ikut membuka baris */}
                      <td className="full sel-aksi" onClick={(e) => e.stopPropagation()}>
                        <div className="aksi-baris">
                          <div className="ikon-aksi">
                            <button type="button" className="ib-aksi" aria-label={`Lihat kegiatan ${r.nomor}`} title={`Lihat ${r.jumlah} kegiatan ${r.nomor}`} onClick={() => setDibuka(r.nomor)}>
                              <Icon name="eye" />
                            </button>
                            {bisa && <TombolUbah r={r} onClick={() => setDiubah(r.nomor)} />}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {tampil.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>Total {tampil.length} rekap</td>
                    <td className="r num">{rupiah(jumlah((r) => r.ppn))}</td>
                    <td className="r num">{rupiah(jumlah((r) => r.pph))}</td>
                    <td className="r num">{rupiah(totalRekap(tampil))}</td>
                    <td />
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="rekap" onPindah={hal.pindah} />
        </>
      )}
      {lengkapi && <FormLengkapi {...lengkapi} onClose={() => setDiubah(null)} />}
    </section>
  );
}

/** kolom sebelum Pajak: Uraian s.d. Akun, tanpa sumber dana & nilai */
const DEPAN = kolomKegiatan(true) - 1;

function IsiRekap({ r, isi, bisa, onKembali, onUbah }: RekapBayar & { bisa: boolean; onKembali: () => void; onUbah: () => void }) {
  const { infoPengguna } = useStore();
  const hal = useHalaman(isi, r.nomor);
  /** kegiatan yang tanda bayarnya akan dibatalkan */
  const [salah, setSalah] = useState<string | null>(null);
  const dibatalkan = isi.find((b) => b.k.id === salah);
  return (
    <>
      <div className="kembali-rekap">
        <button type="button" className="btn soft sm" onClick={onKembali}>
          <Icon name="chevron" className="kiri" />
          Kembali ke Riwayat Rekap Pajak
        </button>
      </div>
      <div className="ph">
        <div>
          <h3>Rekap pajak {r.nomor}</h3>
          <p className="sub">
            {r.jumlah} kegiatan {r.dana} · pajak dibayar {rupiah(r.ppn + r.pph)}
          </p>
        </div>
        {bisa && (
          <div className="tbar">
            <button type="button" className="btn soft sm" onClick={onUbah}>
              <Icon name="edit" />
              {r.referensi ? "Ubah data bayar" : "Isi billing / NTPN"}
            </button>
          </div>
        )}
      </div>
      <dl className="info-rekap-detail">
        <div>
          <dt>Tanggal bayar</dt>
          <dd>{tanggal(r.tanggal)}</dd>
        </div>
        <div>
          <dt>No. billing / NTPN</dt>
          <dd className={r.referensi ? "mono" : "kosong"}>{r.referensi ?? "belum diisi"}</dd>
        </div>
        {perJenisPajak(isi).map((x) => (
          <div key={x.nama}>
            <dt>{x.nama}</dt>
            <dd className="num">{rupiah(x.nilai)}</dd>
          </div>
        ))}
        <div>
          <dt>Dicatat oleh</dt>
          <dd>
            {infoPengguna(r.dibuatOleh).nama}
            <small>{tanggalJam(r.dibuatPada)}</small>
          </dd>
        </div>
        {r.catatan && (
          <div className="lebar">
            <dt>Catatan</dt>
            <dd>{r.catatan}</dd>
          </div>
        )}
      </dl>
      <section className="ada-paginasi" ref={hal.ref} aria-label={`Kegiatan ${r.nomor}`}>
        <div className="tw stack">
          <table className="tabel-kegiatan tabel-pajak">
            <thead>
              <tr>
                <KepalaKegiatan tanpaDana tanpaNilai />
                <th className="r">Pajak</th>
                <th className="th-aksi">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {hal.tampil.map(({ k, h }) => (
                <tr key={k.id}>
                  <SelKegiatan k={k} tanpaDana tanpaNilai />
                  <td className="r num" data-label="Pajak">
                    <span className="rincian-pajak">
                      <RincianPajak h={h} tetap />
                      <TandaPerubahan k={k} />
                    </span>
                  </td>
                  <td className="full sel-aksi">
                    <div className="aksi-baris aksi-sebaris">
                      {bisa && !k.perubahan && (
                        <button type="button" className="btn soft sm" aria-label={`Batalkan bayar pajak ${k.id}`} title="Salah masuk rekap: keluarkan kegiatan ini saja" onClick={() => setSalah(k.id)}>
                          Batal
                        </button>
                      )}
                      <div className="ikon-aksi">
                        <TombolPerubahan k={k} />
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={DEPAN}>Total {isi.length} kegiatan</td>
                <td className="r num">{rupiah(pajakBaris(isi))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={isi.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      </section>
      {dibatalkan && <KonfirmasiBatal r={r} isi={isi} b={dibatalkan} onClose={() => setSalah(null)} />}
    </>
  );
}

/** Melepas tanda bayar satu kegiatan yang salah; kegiatan lain di rekapnya tetap */
function KonfirmasiBatal({ r, isi, b: { k, h }, onClose }: RekapBayar & { b: Baris; onClose: () => void }) {
  const { batalBayarPajak, toast } = useStore();
  const [alasan, setAlasan] = useState("");
  const sisa = isi.filter((x) => x.k.id !== k.id);
  return (
    <Modal
      title={`Batalkan bayar pajak ${k.id}?`}
      description="Hanya kegiatan ini yang kembali ke Rekap Pajak sebagai belum dibayar. Hitungan pajak dan Pencairannya tidak berubah."
      submitLabel="Batalkan bayar"
      tutup="Tidak jadi"
      bahaya
      onSubmit={async () => {
        if (!(await batalBayarPajak(r.nomor, k.id, alasan))) return;
        toast(`${k.id} kembali ke Rekap Pajak, belum dibayar`);
        onClose();
      }}
      onClose={onClose}
    >
      <div className="full ringkas" aria-label="Akibat pembatalan">
        <div>
          <span>{k.uraian}</span>
          <b className="num">{rupiah(h.pajak)}</b>
        </div>
        <div className="total">
          <span>{sisa.length ? `Sisa ${r.nomor}: ${sisa.length} kegiatan` : `${r.nomor} ikut hilang karena tidak berisi lagi`}</span>
          <b className="num">{rupiah(pajakBaris(sisa))}</b>
        </div>
      </div>
      {r.referensi && sisa.length > 0 && (
        <p className="peringatan-isian">
          No. billing / NTPN rekap ini sudah diisi ({r.referensi}). Pastikan total sisanya sama dengan yang disetor.
        </p>
      )}
      <Field label="Alasan (opsional)" full>
        <input value={alasan} maxLength={500} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Salah centang" />
      </Field>
    </Modal>
  );
}

/** Melengkapi tanggal bayar, No. billing / NTPN & catatan satu rekap */
function FormLengkapi({ r, isi, onClose }: RekapBayar & { onClose: () => void }) {
  const { ubahRekapPajak, toast } = useStore();
  const isian = useIsianBayar(isi, r);
  return (
    <Modal
      title={`Data bayar ${r.nomor}`}
      description={`Berlaku untuk seluruh rekapnya: ${r.jumlah} kegiatan · ${rupiah(r.ppn + r.pph)}`}
      submitLabel="Simpan"
      onSubmit={async () => {
        if (!isian.periksa() || !(await ubahRekapPajak(r.nomor, isian.kirim))) return;
        toast(`${r.nomor} disimpan`);
        onClose();
      }}
      onClose={onClose}
    >
      {isian.kolom}
    </Modal>
  );
}
