"use client";

import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import FormPengaturanDokumen from "@/components/FormPengaturanDokumen";
import Icon from "@/components/Icon";
import { TombolKolom } from "@/components/IsianDokumen";
import { useStore, type JenisReferensi } from "@/components/StoreProvider";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import { Badge, EmptyRow, Field, InputNpwp, Modal, PageHead, Paginasi, SearchBox, Status, Tabs, useHalaman, type Tone } from "@/components/ui";
import { GOLONGAN_NARASUMBER, POLA_KODE_UNIT, STATUS_PEGAWAI, kodeUnitBerikut, labelJenisAkun } from "@/lib/data";
import { formatNpwp, npwpLengkap, rapikanNpwp, tanggal } from "@/lib/format";
import { OPSI_JNS_PKR } from "@/lib/pengadaan";
import {
  KOLOM_IMPOR,
  LABEL_IMPOR,
  bacaImporReferensi,
  bisaDiimpor,
  buatDraftReferensi,
  namaBerkasDraft,
  type HasilBacaImpor,
  type JenisImpor,
} from "@/lib/imporReferensi";
import type { RefAkun, RefDana, RefPenerima, RefPenyedia, RefUnit } from "@/lib/types";
import { simpanBerkas } from "@/lib/xlsx";

type Jenis = JenisReferensi;
type Baris = RefAkun | RefUnit | RefPenyedia | RefPenerima | RefDana;
/** tab "kpa": data KPA & DIPA per tahun anggaran (dicetak di dokumen Kontrak), tampil dengan tabelnya sendiri */
type Tab = Jenis | "kpa";

const TAB: { value: Tab; label: string }[] = [
  { value: "akun", label: "Akun Belanja" },
  { value: "unit", label: "Unit Kerja" },
  { value: "penyedia", label: "Penyedia" },
  { value: "pegawai", label: "Nominatif Pegawai" },
  { value: "narasumber", label: "Narasumber" },
  { value: "dana", label: "Sumber Dana" },
  { value: "kpa", label: "KPA & DIPA" },
];

const KOLOM: Record<Jenis, string[]> = {
  akun: ["Kode Akun", "Uraian", "Jenis Belanja"],
  unit: ["Kode", "Unit Kerja", "Penanggung Jawab"],
  penyedia: ["Nama Penyedia", "Pimpinan", "Bidang", "JNS PKR", "Kota", "Status"],
  pegawai: ["Nama Pegawai", "Status Pegawai", "Golongan", "Jabatan", "Rekening", "Status"],
  narasumber: ["Nama Narasumber", "Golongan", "Instansi", "Jabatan", "Rekening", "Status"],
  dana: ["Kode", "Sumber Dana", "Warna"],
};

/** Sebutan satu data di judul jendela Tambah / Ubah / Hapus */
const SEBUTAN: Record<Jenis, string> = { akun: "Akun Belanja", unit: "Unit Kerja", penyedia: "Penyedia", pegawai: "Pegawai", narasumber: "Narasumber", dana: "Sumber Dana" };

/** Satuan di keterangan paginasi ("Menampilkan 1–20 dari 312 akun") */
const SATUAN: Record<Jenis, string> = { akun: "akun", unit: "unit kerja", penyedia: "penyedia", pegawai: "pegawai", narasumber: "narasumber", dana: "sumber dana" };

/** Pegawai & narasumber: berisi data pribadi, jadi tabnya hanya tampil bagi peran yang mengelolanya (izin referensi.penerima) */
const adalahOrang = (j: Tab) => j === "pegawai" || j === "narasumber";
/** Penyedia, pegawai & narasumber dikenali dari id-nya (bukan kode) dan bisa dinonaktifkan */
const adalahPihak = (j: Jenis) => j === "penyedia" || adalahOrang(j);

const TONE_PEGAWAI: Record<string, Tone> = { PNS: "i", PPPK: "p", "Pegawai BLU": "g" };

export default function Referensi() {
  const { referensi, boleh, toast } = useStore();
  const [tabAktif, setTabAktif] = useState<Tab>("akun");
  // Hanya Administrator yang menambah/mengubah data referensi, kecuali pegawai & narasumber (juga bendahara & Operator Pencairan); peran lain melihat saja
  const bisaKelola = boleh(adalahOrang(tabAktif) ? "referensi.penerima" : "referensi.kelola");
  const tab: Jenis = tabAktif === "kpa" ? "akun" : tabAktif;
  const [cari, setCari] = useState("");
  const [form, setForm] = useState<{ jenis: Jenis; awal?: Baris } | null>(null);
  const [akanHapus, setAkanHapus] = useState<{ jenis: Jenis; kode: string; label: string } | null>(null);
  /** hasil baca berkas Excel yang diunggah, menunggu konfirmasi */
  const [impor, setImpor] = useState<{ jenis: JenisImpor; nama: string; hasil: HasilBacaImpor } | null>(null);
  const [membaca, setMembaca] = useState(false);
  const berkasRef = useRef<HTMLInputElement>(null);

  /** Draft Excel: lembar isian (kolom Jenis Belanja berupa dropdown untuk akun) + petunjuk + data yang sudah ada */
  const unduhDraft = () => {
    if (!bisaDiimpor(tab)) return;
    simpanBerkas(buatDraftReferensi(tab, referensi), namaBerkasDraft(tab));
  };
  const bacaBerkas = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ""; // berkas yang sama bisa diunggah ulang setelah diperbaiki
    if (!f || !bisaDiimpor(tab)) return;
    setMembaca(true);
    const h = await bacaImporReferensi(tab, f, referensi);
    setMembaca(false);
    if ("galat" in h) return toast(h.galat);
    setImpor({ jenis: tab, nama: f.name, hasil: h });
  };

  const q = cari.toLowerCase();
  const cocok = (vals: (string | boolean)[]) => vals.join(" ").toLowerCase().includes(q);
  /** Tombol Ubah & Hapus per baris (khusus pemegang izin referensi.kelola) */
  const ubah = (awal: Baris, label: string) => {
    if (!bisaKelola) return null;
    const kode = adalahPihak(tab) ? (awal as RefPenyedia).id : (awal as RefAkun | RefUnit | RefDana).kode;
    // RM & BLU dipakai sistem (tabel RM/BLU di seluruh modul); database juga menolak
    const terkunci = tab === "dana" && (kode === "RM" || kode === "BLU");
    return (
      <td className="sel-aksi-ref">
        <button type="button" className="ib-aksi" aria-label={`Ubah ${label}`} title={`Ubah ${label}`} onClick={() => setForm({ jenis: tab, awal })}>
          <Icon name="edit" />
        </button>
        <button
          type="button"
          className={`ib-aksi bahaya ${terkunci ? "terkunci" : ""}`}
          aria-label={`Hapus ${label}`}
          title={terkunci ? `${label} dipakai sistem dan tidak bisa dihapus` : `Hapus ${label}`}
          disabled={terkunci}
          onClick={() => setAkanHapus({ jenis: tab, kode, label })}
        >
          <Icon name="trash" />
        </button>
      </td>
    );
  };

  let rows: ReactNode[] = [];
  if (tab === "akun")
    rows = referensi.akun.filter((r) => cocok([r.kode, r.uraian, r.jenis])).map((r) => (
      <tr key={r.kode}>
        <td className="mono" data-label="Kode Akun">{r.kode}</td>
        <td className="main"><b>{r.uraian}</b></td>
        <td data-label="Jenis Belanja"><Badge tone={r.jenis.startsWith("Modal") ? "i" : r.jenis.startsWith("Pegawai") ? "w" : ""}>{r.jenis}</Badge></td>
        {ubah(r, r.uraian)}
      </tr>
    ));
  if (tab === "unit")
    rows = referensi.unit.filter((r) => cocok([r.kode, r.nama, r.penanggungJawab])).map((r) => (
      <tr key={r.kode}>
        <td className="mono" data-label="Kode">{r.kode}</td>
        <td className="main"><b>{r.nama}</b></td>
        <td data-label="Penanggung Jawab">{r.penanggungJawab || "-"}</td>
        {ubah(r, r.nama)}
      </tr>
    ));
  if (tab === "penyedia")
    rows = referensi.penyedia.filter((r) => cocok([r.nama, r.bidang, r.kota, r.pimpinan, r.alamat, ...cariNpwp(r.npwp)])).map((r) => (
      <tr key={r.id}>
        <td className="main">
          <b>{r.nama}</b>
          {r.alamat && <small className="sub-ref">{r.alamat}</small>}
        </td>
        <td data-label="Pimpinan">
          {r.pimpinan || "-"}
          {r.pimpinan && r.jabatan && <small className="sub-ref">{r.jabatan}</small>}
        </td>
        <td data-label="Bidang">{r.bidang || "-"}</td>
        <td data-label="JNS PKR">{r.jnsPkr || "-"}</td>
        <td data-label="Kota">{r.kota || "-"}</td>
        <td data-label="Status"><Status tone={r.aktif ? "g" : "m"}>{r.aktif ? "Aktif" : "Tidak aktif"}</Status></td>
        {ubah(r, r.nama)}
      </tr>
    ));
  if (adalahOrang(tab))
    rows = referensi[tab === "pegawai" ? "pegawai" : "narasumber"].filter((r) => cocok([r.nama, r.nip, r.status, r.golongan, r.jabatan, r.instansi, r.bank, ...cariNpwp(r.npwp), r.rekening])).map((r) => (
      <tr key={r.id}>
        <td className="main">
          <b>{r.nama}</b>
          {r.nip && <small className="sub-ref">NIP {r.nip}</small>}
        </td>
        {tab === "pegawai" ? (
          <>
            <td data-label="Status Pegawai">{r.status ? <Badge tone={TONE_PEGAWAI[r.status] ?? ""}>{r.status}</Badge> : "-"}</td>
            <td data-label="Golongan">{r.golongan || "-"}</td>
          </>
        ) : (
          <>
            <td data-label="Golongan">{r.golongan || <span className="teks-peringatan">Belum diisi</span>}</td>
            <td data-label="Instansi">{r.instansi || "-"}</td>
          </>
        )}
        <td data-label="Jabatan">{r.jabatan || "-"}</td>
        <td data-label="Rekening">
          {r.rekening ? <span className="mono">{r.rekening}</span> : "-"}
          {r.bank && <small className="sub-ref">{r.bank}</small>}
        </td>
        <td data-label="Status"><Status tone={r.aktif ? "g" : "m"}>{r.aktif ? "Aktif" : "Tidak aktif"}</Status></td>
        {ubah(r, r.nama)}
      </tr>
    ));
  if (tab === "dana")
    rows = referensi.dana.filter((r) => cocok([r.kode, r.nama])).map((r) => (
      <tr key={r.kode}>
        <td className="mono" data-label="Kode">{r.kode}</td>
        <td className="main"><b>{r.nama}</b></td>
        <td data-label="Warna">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 14, height: 14, borderRadius: "50%", background: r.warna, flex: "none" }} />
            <span className="mono">{r.warna}</span>
          </span>
        </td>
        {ubah(r, r.nama)}
      </tr>
    ));

  const kolom = KOLOM[tab].length + (bisaKelola ? 1 : 0);
  const hal = useHalaman(rows);

  return (
    <>
      <PageHead
        title="Referensi"
        subtitle="Data acuan yang dipakai di seluruh modul: akun BAS, unit kerja, penyedia, pegawai, narasumber, sumber dana, serta KPA & DIPA untuk dokumen SPK."
      />

      <section className="panel ada-paginasi" ref={hal.ref}>
        <div className="ph">
          <Tabs<Tab>
            label="Jenis referensi"
            value={tabAktif}
            onChange={(t) => {
              setTabAktif(t);
              hal.awal();
            }}
            items={TAB.filter((t) => !adalahOrang(t.value) || boleh("referensi.penerima"))}
          />
          <div className="tbar" hidden={tabAktif === "kpa"}>
            <SearchBox
              id="ref-cari"
              value={cari}
              onChange={(v) => {
                setCari(v);
                hal.awal();
              }}
              placeholder="Cari referensi"
            />
            {bisaKelola && bisaDiimpor(tab) && (
              <>
                <button type="button" className="btn soft sm" onClick={unduhDraft} title={`Unduh draft Excel ${LABEL_IMPOR[tab]} untuk diisi`}>
                  <Icon name="download" />
                  Draft Excel
                </button>
                <button
                  type="button"
                  className="btn soft sm"
                  onClick={() => berkasRef.current?.click()}
                  disabled={membaca}
                  title={`Upload draft Excel ${LABEL_IMPOR[tab]} yang sudah diisi`}
                >
                  <Icon name="upload" />
                  {membaca ? "Membaca…" : "Upload Excel"}
                </button>
                <input
                  ref={berkasRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  hidden
                  onChange={bacaBerkas}
                />
              </>
            )}
            {bisaKelola && (
              <button type="button" className="btn dark sm" onClick={() => setForm({ jenis: tab })}>
                <Icon name="plus" />
                Tambah
              </button>
            )}
          </div>
        </div>
        {tabAktif === "kpa" ? (
          <TabelKpaDipa bisaKelola={bisaKelola} />
        ) : (
          <>
            {adalahPihak(tab) && (
              <p className="info-akses">
                <Icon name="info" />
                <span>
                  {tab === "penyedia"
                    ? "Dipakai di Kwitansi, SPK, dan Invoice (mis. penyedia listrik, air, dan internet)."
                    : `${tab === "pegawai" ? "Dipilih saat mencatat honorarium, gaji, remunerasi, dan perjadin" : "Dipilih saat mencatat honor narsum dan perjadin"} di menu Belanja. Berisi data pribadi: hanya terlihat oleh Administrator, bendahara, dan Operator Pencairan.`}
                </span>
              </p>
            )}
            <div className="tw stack">
              <table className="narrow">
                <thead>
                  <tr>
                    {KOLOM[tab].map((k) => <th key={k}>{k}</th>)}
                    {bisaKelola && <th className="r">Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? hal.tampil : <EmptyRow cols={kolom}>Tidak ada data yang cocok.</EmptyRow>}
                </tbody>
              </table>
            </div>
            <Paginasi
              halaman={hal.halaman}
              jumlahHalaman={hal.jumlahHalaman}
              total={rows.length}
              ukuran={hal.ukuran}
              satuan={SATUAN[tab]}
              onPindah={hal.pindah}
            />
          </>
        )}
      </section>

      {form && <FormReferensi jenis={form.jenis} awal={form.awal} onClose={() => setForm(null)} />}
      {akanHapus && <HapusReferensi {...akanHapus} onClose={() => setAkanHapus(null)} />}
      {impor && <PratinjauImpor {...impor} onClose={() => setImpor(null)} />}
    </>
  );
}

/** Data KPA & DIPA per tahun anggaran (dicetak di SPK, Lembar Data Pengadaan, BA Serah Terima, Kwitansi Kontrak) */
function TabelKpaDipa({ bisaKelola }: { bisaKelola: boolean }) {
  const { pengaturanDokumen, tahunAktif: tahun } = useStore();
  const [ubah, setUbah] = useState<number | null>(null);
  const ada = (t: number) => pengaturanDokumen.some((x) => x.tahun === t);
  const adaTahunIni = ada(tahun);
  /** tahun berikutnya yang belum punya data */
  let tahunBaru = tahun + 1;
  while (ada(tahunBaru)) tahunBaru++;
  return (
    <>
      <p className="info-akses">
        <Icon name="info" />
        <span>
          Nomor &amp; tanggal DIPA serta nama KPA dicetak di dokumen Kontrak (SPK, Lembar Data Pengadaan, BA Serah Terima ke KPA, Kwitansi). Dokumen pembayaran Kontrak baru bisa
          diterbitkan setelah data tahun anggarannya diisi.
          {bisaKelola && !adaTahunIni && (
            <>
              {" "}
              <button type="button" className="tautan" onClick={() => setUbah(tahun)}>
                Isi data TA {tahun}
              </button>
            </>
          )}
        </span>
      </p>
      <div className="tw stack">
        <table className="narrow">
          <thead>
            <tr>
              <th>Tahun</th>
              <th>DIPA</th>
              <th>Kuasa Pengguna Anggaran</th>
              <th>Pembuat Dokumen</th>
              {bisaKelola && <th className="r">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {pengaturanDokumen.length === 0 ? (
              <EmptyRow cols={bisaKelola ? 5 : 4}>Belum ada data KPA &amp; DIPA.</EmptyRow>
            ) : (
              pengaturanDokumen.map((x) => (
                <tr key={x.tahun}>
                  <td className="main">
                    <b className="num">TA {x.tahun}</b>
                  </td>
                  <td data-label="DIPA">
                    <span className="mono">{x.dipaNomor}</span>
                    <div className="note">{x.dipaTanggal ? tanggal(x.dipaTanggal) : "—"}</div>
                  </td>
                  <td data-label="KPA">
                    <b>{x.kpaNama}</b>
                    <div className="note">{[x.kpaPangkat, x.kpaNip && `NIP ${x.kpaNip}`].filter(Boolean).join(" · ") || "—"}</div>
                  </td>
                  <td data-label="Pembuat Dokumen">{x.pembuatNama || "—"}</td>
                  {bisaKelola && (
                    <td className="r">
                      <button type="button" className="btn soft sm" onClick={() => setUbah(x.tahun)}>
                        <Icon name="edit" />
                        Ubah
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {bisaKelola && adaTahunIni && (
        <div className="tbar kpa-tambah">
          <button type="button" className="btn dark sm" onClick={() => setUbah(tahunBaru)}>
            <Icon name="plus" />
            Tambah data TA {tahunBaru}
          </button>
        </div>
      )}
      {ubah !== null && <FormPengaturanDokumen tahun={ubah} onClose={() => setUbah(null)} />}
    </>
  );
}

/** Pratinjau berkas Excel yang diunggah: data baru, yang sudah ada (dilewati), dan baris yang perlu diperbaiki */
function PratinjauImpor({ jenis, nama, hasil, onClose }: { jenis: JenisImpor; nama: string; hasil: HasilBacaImpor; onClose: () => void }) {
  const { imporReferensi, toast } = useStore();
  const label = LABEL_IMPOR[jenis];
  const kolom = KOLOM_IMPOR[jenis].slice(0, jenis === "penyedia" ? 4 : jenis === "pegawai" ? 5 : 3);
  const { siap, sudahAda, salah } = hasil;
  const hal = useHalaman(siap);

  const simpan = async () => {
    const r = await imporReferensi(jenis, siap);
    if (!r) return;
    const bagian = [`${r.ditambah} data ${label} ditambahkan`];
    if (r.dilewati.length) bagian.push(`${r.dilewati.length} sudah ada (dilewati)`);
    if (r.gagal.length) bagian.push(`${r.gagal.length} gagal (${r.gagal.slice(0, 3).map((g) => `baris ${g.baris ?? "?"}`).join(", ")})`);
    toast(bagian.join(" · "));
    onClose();
  };

  return (
    <Modal
      lebar
      title={`Upload ${label}`}
      description={`Pratinjau berkas ${nama}. Hanya data baru yang ditambahkan; data yang sudah ada tidak diubah.`}
      submitLabel={siap.length ? `Tambahkan ${siap.length} data` : "Tidak ada data baru"}
      onSubmit={simpan}
      onClose={onClose}
      nonaktif={siap.length === 0}
    >
      <div className="full impor-ringkas">
        <Badge tone="g">{siap.length} siap ditambahkan</Badge>
        <Badge>{sudahAda.length} sudah ada · dilewati</Badge>
        <Badge tone={salah.length ? "b" : ""}>{salah.length} perlu diperbaiki</Badge>
      </div>
      {salah.length > 0 && (
        <div className="full">
          <p className="hint">
            <b>Baris berikut tidak ikut disimpan.</b> Perbaiki di Excel lalu upload ulang (baris yang sudah masuk akan otomatis dilewati).
          </p>
          <ul className="impor-salah">
            {salah.slice(0, 50).map((x) => (
              <li key={x.baris}>
                <b>Baris {x.baris}</b> — {x.pesan}
              </li>
            ))}
          </ul>
          {salah.length > 50 && <p className="note">… dan {salah.length - 50} baris lainnya</p>}
        </div>
      )}
      {siap.length > 0 && (
        <section className="full" ref={hal.ref} aria-label="Data yang akan ditambahkan">
        <div className="tw impor-tabel">
          <table className="narrow">
            <thead>
              <tr>
                <th className="r">Baris</th>
                {kolom.map((k) => (
                  <th key={k.kunci}>{k.judul}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hal.tampil.map((r) => (
                <tr key={r.baris}>
                  <td className="r num">{r.baris}</td>
                  {kolom.map((k) => (
                    <td key={k.kunci} className={k.teks ? "mono" : undefined}>
                      {r[k.kunci] || "-"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={siap.length} ukuran={hal.ukuran} satuan="data" onPindah={hal.pindah} />}
        </section>
      )}
      {sudahAda.length > 0 && (
        <p className="hint">
          Sudah ada (dilewati): {sudahAda.slice(0, 8).map((x) => x.label).join(", ")}
          {sudahAda.length > 8 ? `, dan ${sudahAda.length - 8} lainnya` : ""}
        </p>
      )}
    </Modal>
  );
}

/** Konfirmasi hapus satu data referensi. Database menolak bila data masih dipakai dokumen, dengan pesan jumlah pemakaiannya. */
function HapusReferensi({ jenis, kode, label, onClose }: { jenis: Jenis; kode: string; label: string; onClose: () => void }) {
  const { hapusReferensi, toast } = useStore();
  const judul = SEBUTAN[jenis];

  const hapus = async () => {
    if (!(await hapusReferensi(jenis, kode))) return; // alasan penolakan tampil sebagai notifikasi
    toast(`${judul} "${label}" dihapus`);
    onClose();
  };

  return (
    <Modal
      title={`Hapus ${judul}`}
      description={`"${label}" akan dihapus permanen dari Referensi dan tercatat di Riwayat Aktivitas. Data yang sudah dipakai dokumen belanja, paket pengadaan, atau POK Detail tidak bisa dihapus agar riwayat tetap utuh.`}
      submitLabel="Hapus"
      onSubmit={hapus}
      onClose={onClose}
      bahaya
    >
      <div className="full ringkas">
        <div>
          <span>{adalahPihak(jenis) ? judul : "Kode"}</span>
          <b className={adalahPihak(jenis) ? undefined : "mono"}>{adalahPihak(jenis) ? label : kode}</b>
        </div>
        {!adalahPihak(jenis) && (
          <div>
            <span>Nama</span>
            <b>{label}</b>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Isian form per jenis referensi; kunci = nama kolom yang dikirim ke database */
const ISIAN: Record<Jenis, { kunci: string; label: string; contoh?: string; kode?: boolean; opsional?: boolean; lebar?: boolean; /** kotak pilihan */ pilihan?: OpsiCombo[] }[]> = {
  akun: [
    { kunci: "kode", label: "Kode akun (6 digit)", contoh: "521211", kode: true },
    { kunci: "uraian", label: "Uraian", contoh: "Belanja Bahan" },
  ],
  unit: [
    { kunci: "kode", label: "Kode unit", contoh: "UK09", kode: true },
    { kunci: "nama", label: "Nama unit kerja" },
    { kunci: "penanggungJawab", label: "Penanggung jawab", contoh: "Kepala Unit", opsional: true },
  ],
  penyedia: [
    { kunci: "nama", label: "Nama penyedia", contoh: "CV …", lebar: true },
    { kunci: "pimpinan", label: "Nama pimpinan", contoh: "dicetak di dokumen pengadaan", opsional: true },
    { kunci: "jabatan", label: "Jabatan pimpinan", contoh: "Direktur", opsional: true },
    { kunci: "alamat", label: "Alamat", opsional: true, lebar: true },
    { kunci: "bidang", label: "Bidang usaha", opsional: true },
    { kunci: "jnsPkr", label: "JNS PKR", opsional: true, pilihan: OPSI_JNS_PKR },
    { kunci: "kota", label: "Kota", opsional: true },
    { kunci: "npwp", label: "NPWP", opsional: true },
    { kunci: "bank", label: "Bank", contoh: "BANK BNI", opsional: true },
    { kunci: "rekening", label: "No. rekening", opsional: true },
  ],
  pegawai: [
    { kunci: "nama", label: "Nama pegawai", contoh: "nama lengkap dan gelar", lebar: true },
    { kunci: "nip", label: "NIP", contoh: "18 angka", opsional: true },
    { kunci: "status", label: "Status pegawai", opsional: true, pilihan: STATUS_PEGAWAI.map((x) => ({ value: x, label: x })) },
    { kunci: "golongan", label: "Golongan", contoh: "mis. Penata (III/c)", opsional: true },
    { kunci: "jabatan", label: "Jabatan", contoh: "mis. Dosen", opsional: true },
    { kunci: "npwp", label: "NPWP", opsional: true, lebar: true },
    { kunci: "bank", label: "Bank", contoh: "BANK BNI", opsional: true },
    { kunci: "rekening", label: "No. rekening", opsional: true },
  ],
  narasumber: [
    { kunci: "nama", label: "Nama narasumber", contoh: "nama lengkap dan gelar", lebar: true },
    { kunci: "golongan", label: "Golongan (untuk PPh 21)", pilihan: GOLONGAN_NARASUMBER },
    { kunci: "instansi", label: "Instansi", contoh: "asal narasumber", opsional: true },
    { kunci: "jabatan", label: "Jabatan", contoh: "mis. Praktisi, Dosen", opsional: true },
    { kunci: "npwp", label: "NPWP", opsional: true, lebar: true },
    { kunci: "bank", label: "Bank", contoh: "BANK BNI", opsional: true },
    { kunci: "rekening", label: "No. rekening", opsional: true },
  ],
  dana: [
    { kunci: "kode", label: "Kode", contoh: "PNBP", kode: true },
    { kunci: "nama", label: "Nama sumber dana" },
    { kunci: "warna", label: "Warna (hex, mis. #3a6fd9)", contoh: "#3a6fd9" },
  ],
};

/** NPWP bisa dicari dengan atau tanpa pemisahnya */
const cariNpwp = (npwp: string) => [npwp, formatNpwp(npwp), npwp.replace(/\D/g, "")];

function nilaiAwal(jenis: Jenis, awal?: Baris): Record<string, string> {
  if (!awal) return Object.fromEntries(ISIAN[jenis].map((f) => [f.kunci, ""]));
  return Object.fromEntries(
    ISIAN[jenis].map((f) => {
      const isi = String((awal as unknown as Record<string, unknown>)[f.kunci] ?? "");
      return [f.kunci, f.kunci === "npwp" ? rapikanNpwp(isi) : isi];
    }),
  );
}

function FormReferensi({ jenis, awal, onClose }: { jenis: Jenis; awal?: Baris; onClose: () => void }) {
  const { referensi, simpanReferensi, toast } = useStore();
  const isian = ISIAN[jenis];
  const [nilai, setNilai] = useState<Record<string, string>>(() => nilaiAwal(jenis, awal));
  const [aktif, setAktif] = useState(adalahPihak(jenis) && awal ? (awal as RefPenyedia).aktif : true);
  const label = SEBUTAN[jenis];
  // Unit kerja baru: kodenya melanjutkan unit terakhir, dihitung dari daftar terbaru selama jendelanya terbuka, dan tetap bisa ditulis sendiri
  const [kodeManual, setKodeManual] = useState(false);
  const berkodeOtomatis = jenis === "unit" && !awal;
  const kodeOtomatis = berkodeOtomatis ? kodeUnitBerikut(referensi.unit.map((u) => u.kode)) : "";
  const kodeUnit = kodeManual ? (nilai.kode ?? "").trim() : kodeOtomatis;
  const pemilikKode = berkodeOtomatis && kodeManual ? referensi.unit.find((u) => u.kode === kodeUnit) : undefined;
  const masalahKode = pemilikKode
    ? `Kode ${kodeUnit} sudah dipakai ${pemilikKode.nama}`
    : kodeManual && kodeUnit && !POLA_KODE_UNIT.test(kodeUnit)
      ? "Kode unit 2–12 karakter: huruf, angka, atau tanda hubung, tanpa spasi"
      : null;
  // kode akun → jenis belanja & sumber dana langsung terlihat
  const infoAkun = jenis === "akun" && /^\d{6}$/.test(nilai.kode ?? "") ? labelJenisAkun(nilai.kode) : null;

  const simpan = async () => {
    const v: Record<string, string> = Object.fromEntries(Object.entries(nilai).map(([k, x]) => [k, x.trim()]));
    if (berkodeOtomatis) v.kode = kodeUnit;
    const wajib = isian.filter((f) => !f.opsional);
    if (wajib.some((f) => !v[f.kunci])) {
      toast(`Lengkapi ${wajib.filter((f) => !v[f.kunci]).map((f) => f.label.replace(/^[A-Z](?=[a-z])/, (h) => h.toLowerCase())).join(", ")}`);
      return;
    }
    if (jenis === "akun" && !/^\d{6}$/.test(v.kode)) return toast("Kode akun harus 6 digit angka");
    if (masalahKode) return toast(masalahKode);
    const kembar = jenis === "unit" ? referensi.unit.find((u) => u.nama.toLowerCase() === v.nama.toLowerCase() && u.kode !== (awal as RefUnit | undefined)?.kode) : undefined;
    if (kembar) return toast(`Nama unit kerja sudah dipakai ${kembar.kode}`);
    if (v.npwp && !npwpLengkap(v.npwp)) return toast(`NPWP harus 16 angka (NPWP lama 15 angka), yang ditulis baru ${v.npwp.replace(/\D/g, "").length}`);
    if (jenis === "dana" && !/^#[0-9a-fA-F]{6}$/.test(v.warna)) return toast("Warna harus format hex #RRGGBB");
    const data: Record<string, string | boolean> = adalahPihak(jenis) ? { ...v, aktif } : v;
    const kunci = awal ? (adalahPihak(jenis) ? (awal as RefPenyedia).id : v.kode) : undefined;
    if (!(await simpanReferensi(jenis, data, kunci))) return;
    toast(awal ? "Perubahan referensi tersimpan" : berkodeOtomatis ? `Unit kerja tersimpan dengan kode ${v.kode}` : "Referensi tersimpan");
    onClose();
  };

  return (
    <Modal
      title={`${awal ? "Ubah" : "Tambah"} ${label}`}
      description={awal ? "Perubahan langsung dipakai di seluruh modul dan tercatat di Riwayat Aktivitas." : "Data baru langsung bisa dipilih di formulir pencatatan."}
      submitLabel={awal ? "Simpan Perubahan" : "Simpan"}
      onSubmit={simpan}
      onClose={onClose}
    >
      {isian.map((f, i) => f.kunci === "kode" && berkodeOtomatis ? (
        <label key={f.kunci} className="kolom-kode">
          Kode unit
          <input
            className="mono"
            value={kodeManual ? nilai.kode ?? "" : kodeOtomatis}
            readOnly={!kodeManual}
            data-terisi={kodeManual ? undefined : ""}
            onChange={(e) => setNilai((n) => ({ ...n, kode: e.target.value.toUpperCase() }))}
            placeholder={`mis. ${kodeOtomatis}`}
            maxLength={12}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={Boolean(masalahKode)}
          />
          {masalahKode && <small className="isian-catatan teks-peringatan" role="alert">{masalahKode}</small>}
          {kodeManual ? (
            <TombolKolom teks="Otomatis" ket="kode melanjutkan unit terakhir" onClick={() => setKodeManual(false)} />
          ) : (
            <TombolKolom
              teks="Tulis manual"
              ket="ketik kode unit sendiri"
              onClick={(e) => {
                setNilai((n) => ({ ...n, kode: n.kode || kodeOtomatis }));
                setKodeManual(true);
                const kolom = e.currentTarget.closest("label")?.querySelector("input");
                kolom?.focus();
                kolom?.select();
              }}
            />
          )}
        </label>
      ) : (
        <Field key={f.kunci} label={f.label} full={adalahPihak(jenis) ? Boolean(f.lebar) : i === 1 || isian.length === 2}>
          {f.pilihan ? (
            <Combobox
              value={nilai[f.kunci] ?? ""}
              onChange={(v) => setNilai((n) => ({ ...n, [f.kunci]: v }))}
              opsi={[{ value: "", label: "Belum diisi" }, ...f.pilihan]}
              tanpaPapanKetik
            />
          ) : f.kunci === "npwp" ? (
            <InputNpwp value={nilai.npwp ?? ""} onChange={(npwp) => setNilai((n) => ({ ...n, npwp }))} />
          ) : (
          <input
            value={nilai[f.kunci] ?? ""}
            onChange={(e) => setNilai((n) => ({ ...n, [f.kunci]: f.kode ? e.target.value.toUpperCase() : e.target.value }))}
            placeholder={f.contoh}
            disabled={Boolean(awal && f.kode)}
            title={awal && f.kode ? "Kode tidak dapat diubah" : undefined}
            className={f.kode ? "mono" : undefined}
          />
          )}
        </Field>
      ))}
      {infoAkun && <p className="hint">Jenis belanja & sumber dana: <b>{infoAkun}</b> (ditentukan dari kode akun)</p>}
      {adalahPihak(jenis) && awal && (
        <Field label="Status" full>
          <Combobox
            value={aktif ? "aktif" : "nonaktif"}
            onChange={(v) => setAktif(v === "aktif")}
            opsi={[
              { value: "aktif", label: "Aktif — muncul di formulir pengajuan" },
              { value: "nonaktif", label: "Tidak aktif — disembunyikan dari formulir" },
            ]}
            tanpaPapanKetik
          />
        </Field>
      )}
    </Modal>
  );
}
