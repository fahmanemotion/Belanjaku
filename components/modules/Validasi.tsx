"use client";

/**
 * Modul Validasi — antara Belanja dan Pajak, dua tabel per sumber dana (RM | BLU), semua jenis dokumen termasuk Perjadin.
 *  - Daftar Dokumen: kegiatan yang dokumen aslinya belum divalidasi. Validator Dokumen menekan Periksa (satu kegiatan) atau mencentang
 *    beberapa lalu Periksa Dokumen, dan menjawab dua hal: dokumen aslinya sudah disetor ke keuangan (boleh disimpan dulu), dan isinya
 *    sesuai dengan data di aplikasi. Setelah keduanya, kegiatannya maju ke Pajak; Perjadin langsung ke Pencairan.
 *  - Riwayat Validasi: yang sudah divalidasi beserta posisinya sekarang.
 * Yang tidak sesuai dikembalikan lewat pengajuan perubahan (components/Perubahan.tsx). Memeriksa hanya untuk izin dokumen.validasi (Validator Dokumen, kedua bendahara, Administrator); peran
 * lain melihat. Validasi PPK & Pejabat Pengadaan atas paketnya tetap di menu Belanja (components/ValidasiPaket.tsx).
 */
import { useMemo, useState } from "react";
import Icon from "@/components/Icon";
import { KepalaKegiatan, SelKegiatan, kolomKegiatan } from "@/components/KolomKegiatan";
import { FormAjukan, TabelPerubahan, TandaPerubahan, TombolPerubahan, useHakPerubahan } from "@/components/Perubahan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { DiTabelLain, EmptyRow, Field, Modal, PageHead, Paginasi, PilihDana, Saring, SearchBox, Status, TONE_BELANJA, useHalaman } from "@/components/ui";
import { JENIS_DOKUMEN, STATUS_BELANJA, cairOtomatis, diTahun, memakaiPenerima, menungguDi, nomorDokumen, tahunTanggal, type Dana } from "@/lib/data";
import { hariIni, rupiah, rupiahSingkat, tanggal, tanggalJam } from "@/lib/format";
import { NAMA_POSISI } from "@/lib/pengadaan";
import { daftarDokumen } from "@/lib/satuBaris";
import type { JenisDokumen, Kegiatan, StatusBelanja } from "@/lib/types";

const jumlah = (xs: Kegiatan[]) => xs.reduce((s, k) => s + k.nilai, 0);
const MAKS = 200;
type Setor = "Semua" | "belum" | "sudah";
interface Isi {
  baris: Kegiatan[];
  /** tabel sumber dana lainnya, untuk petunjuk bila yang dicari ada di sana */
  barisLain: Kegiatan[];
  cocokCari: (q: string) => (k: Kegiatan) => boolean;
}

/** Tanda dokumen aslinya sudah atau belum disetor ke keuangan */
function StatusSetor({ k }: { k: Kegiatan }) {
  return (
    <span className="status-bayar">
      {k.setor ? <Status tone="i">Sudah disetor</Status> : <Status tone="w">Belum disetor</Status>}
      {k.setor && (
        <small>
          {tanggal(k.setor.tanggal)}
          {k.setor.penyetor && ` · ${k.setor.penyetor}`}
        </small>
      )}
    </span>
  );
}

export default function Validasi() {
  const { kegiatan, danaAktif: dana, pilihDana, tahunAktif: tahun, namaUnit } = useStore();
  const [tampilan, setTampilan] = useState<"daftar" | "riwayat">("daftar");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";

  const semua = useMemo(() => kegiatan.filter((k) => k.dokumen || menungguDi(k) === "Validasi"), [kegiatan]);
  const baris = useMemo(() => semua.filter((k) => diTahun(k.tanggal, tahun)), [semua, tahun]);
  /** yang sudah disetor di atas: siap dicocokkan */
  const menunggu = useMemo(() => baris.filter((k) => !k.dokumen).sort((a, b) => Number(!a.setor) - Number(!b.setor)), [baris]);
  /** sudah divalidasi, terbaru di atas */
  const divalidasi = useMemo(() => baris.filter((k) => k.dokumen).sort((a, b) => b.dokumen!.pada.localeCompare(a.dokumen!.pada)), [baris]);
  const didana = (xs: Kegiatan[], d: Dana) => xs.filter((k) => k.dana === d);
  const tunggu = didana(menunggu, dana);
  const riwayat = didana(divalidasi, dana);
  const belum = tunggu.filter((k) => !k.setor);
  const disetor = tunggu.filter((k) => k.setor);

  const cari = (q: string) => (k: Kegiatan) => !q || [k.id, k.uraian, k.noDokumen, k.penyedia, k.mak, namaUnit(k.unit), k.setor?.penyetor ?? ""].join(" ").toLowerCase().includes(q);
  const infoDana = (d: Dana) => {
    const xs = didana(menunggu, d);
    return `${xs.length} menunggu validasi · ${rupiahSingkat(jumlah(xs))}`;
  };
  const tahunLain = semua.filter((k) => !k.dokumen && !diTahun(k.tanggal, tahun)).map((k) => tahunTanggal(k.tanggal));

  return (
    <>
      <PageHead title="Validasi" subtitle="Cocokkan dokumen asli yang disetor ke keuangan dengan data di aplikasi sebelum pajaknya dihitung." actions={<PilihTahun />} />

      <DiTahunLain tahun={tahunLain} satuan="kegiatan menunggu validasi dokumen" />

      <PilihDana value={dana} onChange={pilihDana} info={{ RM: infoDana("RM"), BLU: infoDana("BLU") }} />

      <div className="stats">
        {[
          { lbl: `Menunggu validasi · ${dana}`, xs: tunggu, ket: "semua yang belum divalidasi" },
          { lbl: "Belum disetor", xs: belum, ket: "dokumen aslinya belum di keuangan" },
          { lbl: "Siap dicocokkan", xs: disetor, ket: "dokumen aslinya sudah disetor" },
          { lbl: "Sudah divalidasi", xs: riwayat, ket: "dokumen aslinya sesuai" },
        ].map((s, i) => (
          <div key={s.lbl} className={i ? "stat" : "stat hot"}>
            <div className="lbl">{s.lbl}</div>
            <div className="big num">{rupiahSingkat(jumlah(s.xs))}</div>
            <div className="note">
              {s.xs.length} kegiatan, {s.ket}
            </div>
          </div>
        ))}
      </div>

      <TabelPerubahan tahap={["Validasi Dokumen"]} />

      <div className="tab-tampilan" role="group" aria-label="Tabel validasi">
        {(
          [
            { id: "daftar", ikon: "clipboard", judul: `Daftar Dokumen ${dana}`, ket: `${belum.length} belum disetor · ${disetor.length} siap dicocokkan`, n: tunggu.length },
            { id: "riwayat", ikon: "history", judul: `Riwayat Validasi ${dana}`, ket: `${riwayat.length} sudah divalidasi · ${rupiahSingkat(jumlah(riwayat))}`, n: 0 },
          ] as const
        ).map((t) => (
          <button key={t.id} type="button" className={tampilan === t.id ? "on" : ""} aria-pressed={tampilan === t.id} onClick={() => setTampilan(t.id)}>
            <Icon name={t.ikon} />
            <span className="tab-teks">
              <b>{t.judul}</b>
              <small>{t.ket}</small>
            </span>
            {t.n > 0 && <span className="count">{t.n}</span>}
          </button>
        ))}
      </div>
      <p className="note tab-catatan">
        {tampilan === "daftar"
          ? `Yang sesuai masuk menu Pajak. Perjadin tidak kena pajak, jadi langsung ke ${cairOtomatis(dana) ? "Pengesahan (RM dicairkan otomatis)" : "Daftar Pencairan"}.`
          : "Kegiatan yang dokumen aslinya sudah sesuai, beserta posisinya sekarang."}
      </p>

      {tampilan === "daftar" ? (
        <DaftarDokumen key={`d${dana}${tahun}`} baris={tunggu} barisLain={didana(menunggu, lain)} cocokCari={cari} />
      ) : (
        <RiwayatValidasi key={`r${dana}${tahun}`} baris={riwayat} barisLain={didana(divalidasi, lain)} cocokCari={cari} />
      )}
    </>
  );
}

/** Saringan jenis dokumen yang dipakai kedua tabel */
const SaringJenis = ({ nilai, baris, onChange }: { nilai: JenisDokumen | "Semua"; baris: Kegiatan[]; onChange: (v: JenisDokumen | "Semua") => void }) => (
  <Saring<JenisDokumen | "Semua">
    label="Jenis dokumen"
    value={nilai}
    onChange={onChange}
    opsi={[
      { value: "Semua", label: "Semua jenis dokumen" },
      ...JENIS_DOKUMEN.map((j) => ({ value: j.value, label: `${j.value} · ${baris.filter((k) => k.jenisDokumen === j.value).length}` })),
    ]}
  />
);

/* ---------- Daftar Dokumen: belum divalidasi ---------- */
function DaftarDokumen({ baris, barisLain, cocokCari }: Isi) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, penggunaAktif, boleh } = useStore();
  const hak = useHakPerubahan();
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [setor, setSetor] = useState<Setor>("Semua");
  const [cari, setCari] = useState("");
  const [dipilih, setDipilih] = useState<string[]>([]);
  const [diperiksa, setDiperiksa] = useState<Kegiatan[] | null>(null);
  const [dikembalikan, setDikembalikan] = useState<Kegiatan | null>(null);
  const bisa = boleh("dokumen.validasi");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";

  const cocok = (k: Kegiatan) => (jenis === "Semua" || k.jenisDokumen === jenis) && (setor === "Semua" || (setor === "sudah") === Boolean(k.setor)) && cocokCari(cari.trim().toLowerCase())(k);
  const tampil = baris.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = jenis !== "Semua" || setor !== "Semua" || cari !== "";
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const siap = (k: Kegiatan) => !k.perubahan;
  const siapHal = hal.tampil.filter(siap);
  const terpilih = baris.filter((k) => dipilih.includes(k.id) && siap(k));
  const pilih = new Set(terpilih.map((k) => k.id));
  const semuaHal = siapHal.length > 0 && siapHal.every((k) => pilih.has(k.id));
  const toggle = (id: string) => setDipilih((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const toggleHal = () => setDipilih((xs) => (semuaHal ? xs.filter((x) => !siapHal.some((k) => k.id === x)) : [...new Set([...xs, ...siapHal.map((k) => k.id)])]));
  const kolom = kolomKegiatan(true) + 2 + (bisa ? 1 : 0);

  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Daftar dokumen ${dana}`}>
      <div className="ph">
        <div>
          <h3>Daftar Dokumen {dana}</h3>
          <p className="sub">
            {tampil.length} kegiatan menunggu validasi dokumen · {rupiah(jumlah(tampil))}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<Setor>
            label="Dokumen asli"
            value={setor}
            onChange={saring(setSetor)}
            opsi={[
              { value: "Semua", label: "Sudah & belum disetor" },
              { value: "belum", label: `Belum disetor · ${baris.filter((k) => !k.setor).length}` },
              { value: "sudah", label: `Sudah disetor · ${baris.filter((k) => k.setor).length}` },
            ]}
          />
          <SaringJenis nilai={jenis} baris={baris} onChange={saring(setJenis)} />
          <SearchBox id="validasi-cari" value={cari} onChange={saring(setCari)} placeholder="Cari uraian, nomor, penyedia" />
          {adaFilter && (
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                setJenis("Semua");
                setSetor("Semua");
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
      <p className="info-akses">
        <Icon name="shield" />
        <span>
          Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) ·{" "}
          {bisa ? "Klik Periksa, cocokkan dengan dokumen aslinya, lalu validasi. Yang tidak sesuai dikembalikan dengan alasannya." : "Diperiksa Validator Dokumen atau bendahara. Anda dapat memantau dokumen mana yang belum disetor."}
        </span>
      </p>
      <DiTabelLain jumlah={adaFilter ? barisLain.filter(cocok).length : 0} dana={lain} satuan="kegiatan" onBuka={() => pilihDana(lain)} />
      <div className="tw stack">
        <table className={`tabel-kegiatan tabel-validasi ${bisa ? "tabel-pilih" : ""}`}>
          <thead>
            <tr>
              {bisa && (
                <th className="pick">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua kegiatan di halaman ini"
                    checked={semuaHal}
                    ref={(el) => {
                      if (el) el.indeterminate = !semuaHal && siapHal.some((k) => pilih.has(k.id));
                    }}
                    onChange={toggleHal}
                    disabled={siapHal.length === 0}
                  />
                </th>
              )}
              <KepalaKegiatan tanpaDana />
              <th>Dokumen Asli</th>
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 ? (
              <EmptyRow cols={kolom}>
                {baris.length ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.` : `Tidak ada dokumen ${dana} TA ${tahun} yang menunggu validasi. Kegiatan masuk ke sini dari menu Belanja.`}
              </EmptyRow>
            ) : (
              hal.tampil.map((k) => (
                <tr key={k.id} className={pilih.has(k.id) ? "dipilih" : undefined}>
                  {bisa && (
                    <td className="pick">
                      <input
                        type="checkbox"
                        checked={pilih.has(k.id)}
                        disabled={!siap(k)}
                        title={siap(k) ? undefined : "Perubahannya masih berjalan"}
                        onChange={() => toggle(k.id)}
                        aria-label={`Pilih ${k.id} ${k.uraian} untuk diperiksa`}
                      />
                    </td>
                  )}
                  <SelKegiatan k={k} tanpaDana />
                  <td data-label="Dokumen Asli">
                    <StatusSetor k={k} />
                    <TandaPerubahan k={k} />
                  </td>
                  <td className="full sel-aksi">
                    <div className="aksi-baris">
                      {bisa && siap(k) && (
                        <button type="button" className="btn soft sm" aria-label={`Periksa ${k.id}`} onClick={() => setDiperiksa([k])}>
                          Periksa
                        </button>
                      )}
                      <div className="ikon-aksi">
                        {bisa && hak.ajukan(k) ? (
                          <button type="button" className="ib-aksi" aria-label={`Tidak sesuai ${k.id}`} title={`Tidak sesuai: kembalikan ${k.id} untuk diperbaiki`} onClick={() => setDikembalikan(k)}>
                            <Icon name="undo" />
                          </button>
                        ) : (
                          <TombolPerubahan k={k} />
                        )}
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
                <td colSpan={kolomKegiatan(true) - 1 + (bisa ? 1 : 0)}>Total {tampil.length} kegiatan</td>
                <td className="r num">{rupiah(jumlah(tampil))}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {bisa && (
        <div className={`pickbar ${terpilih.length ? "aktif" : ""}`}>
          <div>
            <b>{terpilih.length ? `${terpilih.length} kegiatan ${dana} dipilih` : `Belum ada kegiatan ${dana} dipilih`}</b>
            <span className="num">
              {terpilih.length ? `${terpilih.filter((k) => !k.setor).length} belum disetor · ${rupiah(jumlah(terpilih))}` : "Centang beberapa kegiatan bila dokumennya diperiksa sekaligus"}
            </span>
          </div>
          <div className="tbar">
            {terpilih.length > 0 && (
              <button type="button" className="btn soft sm" onClick={() => setDipilih([])}>
                Batal pilih
              </button>
            )}
            <button type="button" className="btn acc sm" disabled={terpilih.length === 0} onClick={() => setDiperiksa(terpilih)}>
              <Icon name="clipboard" />
              Periksa Dokumen
            </button>
          </div>
        </div>
      )}

      {diperiksa && (
        <FormPeriksa
          isi={diperiksa}
          onClose={() => setDiperiksa(null)}
          onSelesai={() => {
            setDiperiksa(null);
            setDipilih([]);
          }}
          onKembalikan={
            diperiksa.length === 1 && hak.ajukan(diperiksa[0])
              ? () => {
                  setDikembalikan(diperiksa[0]);
                  setDiperiksa(null);
                }
              : undefined
          }
        />
      )}
      {dikembalikan && <FormAjukan k={dikembalikan} tidakSesuai onClose={() => setDikembalikan(null)} />}
    </section>
  );
}

/** Dua pertanyaan untuk validator: sudah disetor? sesuai? Yang pertama boleh disimpan dulu, yang kedua memajukan kegiatannya */
function FormPeriksa({ isi, onClose, onSelesai, onKembalikan }: { isi: Kegiatan[]; onClose: () => void; onSelesai: () => void; /** hanya untuk satu kegiatan */ onKembalikan?: () => void }) {
  const { tandaiSetor, validasiDokumen, toast } = useStore();
  const satu = isi.length === 1 ? isi[0] : null;
  const belum = isi.filter((k) => !k.setor);
  /** yang tanggal setornya diisi di jendela ini; tanda yang sudah ada hanya diubah lewat Periksa satu kegiatan */
  const diisi = satu ? [satu] : belum;
  const paling = diisi.reduce((t, k) => (k.tanggal > t ? k.tanggal : t), "");
  const [sudah, setSudah] = useState(belum.length === 0);
  const [sesuai, setSesuai] = useState(false);
  const [tgl, setTgl] = useState(satu?.setor?.tanggal ?? (paling > hariIni() ? paling : hariIni()));
  const [penyetor, setPenyetor] = useState(satu?.setor?.penyetor ?? "");
  const setor = { tanggal: tgl, penyetor };
  /** tanda disetor yang sudah tersimpan diubah atau dilepas */
  const berubah = Boolean(satu?.setor) && (!sudah || tgl !== satu!.setor!.tanggal || penyetor.trim() !== (satu!.setor!.penyetor ?? ""));
  const perjadin = isi.filter((k) => k.jenisDokumen === "Perjadin").length;
  const lanjutPerjadin = cairOtomatis(isi[0].dana) ? "Pengesahan (dicairkan otomatis)" : "Daftar Pencairan";
  const tujuan = perjadin === isi.length ? lanjutPerjadin : perjadin ? `menu Pajak, ${perjadin} Perjadin ke ${lanjutPerjadin}` : "menu Pajak";

  return (
    <Modal
      title={satu ? `Periksa dokumen ${satu.id}` : `Periksa dokumen ${isi.length} kegiatan`}
      description="Cocokkan dokumen aslinya dengan data di bawah. Bila baru disetor dan belum sempat dicocokkan, simpan tanda disetornya dulu."
      submitLabel={sesuai ? "Validasi" : "Simpan"}
      nonaktif={isi.length > MAKS || (!sesuai && !berubah && (!sudah || belum.length === 0))}
      onSubmit={async () => {
        if (sudah && diisi.length > 0 && (!tgl || tgl < paling)) return toast(tgl ? `Tanggal disetor tidak boleh sebelum tanggal dokumennya (${tanggal(paling)})` : "Isi tanggal dokumennya disetor");
        // tanda disetor yang lama diperbaiki lebih dulu; yang belum bertanda disimpan bersama validasinya
        if (berubah || !sesuai) {
          if (!(await tandaiSetor(diisi.map((k) => k.id), sudah ? setor : null))) return;
          if (!sesuai) {
            toast(sudah ? `Dokumen asli ${diisi.length} kegiatan ditandai sudah disetor` : `Tanda disetor ${satu!.id} dibatalkan`);
            return onSelesai();
          }
        }
        const n = await validasiDokumen(isi, belum.length ? setor : null);
        if (!n) return;
        toast(`Dokumen ${n} kegiatan divalidasi · masuk ${tujuan}`);
        onSelesai();
      }}
      onClose={onClose}
    >
      {satu ? <DataDicocokkan k={satu} /> : <DaftarDicocokkan isi={isi} />}
      <div className="full cek-periksa">
        <label className="cek-baris">
          <input
            type="checkbox"
            checked={sudah}
            disabled={!satu && belum.length === 0}
            onChange={(e) => {
              setSudah(e.target.checked);
              if (!e.target.checked) setSesuai(false);
            }}
          />
          <span>
            <b>Dokumen asli sudah disetor ke keuangan</b>
            {!satu && belum.length > 0 && belum.length < isi.length && <small>{isi.length - belum.length} sudah bertanda; tanggal di bawah untuk {belum.length} lainnya</small>}
          </span>
        </label>
        {sudah && diisi.length > 0 && (
          <div className="kolom-setor">
            <Field label="Tanggal disetor">
              <input type="date" required min={paling} value={tgl} onChange={(e) => setTgl(e.target.value)} />
            </Field>
            <Field label="Diserahkan oleh (opsional)">
              <input type="text" maxLength={120} value={penyetor} onChange={(e) => setPenyetor(e.target.value)} placeholder="mis. nama staf unit kerja" />
            </Field>
          </div>
        )}
        <label className={`cek-baris ${sudah ? "" : "mati"}`}>
          <input type="checkbox" checked={sesuai} disabled={!sudah} onChange={(e) => setSesuai(e.target.checked)} />
          <span>
            <b>Isi dokumen asli sesuai dengan data di aplikasi</b>
            <small>Setelah divalidasi, isinya terkunci dan masuk {tujuan}.</small>
          </span>
        </label>
      </div>
      {onKembalikan && (
        <p className="full tidak-sesuai">
          Ada yang berbeda?{" "}
          <button type="button" className="btn soft sm" onClick={onKembalikan}>
            <Icon name="undo" />
            Tidak sesuai, kembalikan
          </button>
        </p>
      )}
      {isi.length > MAKS && <p className="peringatan-isian">Paling banyak {MAKS} kegiatan sekali periksa</p>}
    </Modal>
  );
}

/** Data satu kegiatan, dan untuk Kwitansi & SPK nomor serta tanggal setiap dokumennya */
function DataDicocokkan({ k }: { k: Kegiatan }) {
  const { paket, namaUnit } = useStore();
  const p = k.paketId ? paket.find((x) => x.id === k.paketId) : undefined;
  const dokumen = p ? daftarDokumen(p) : [];
  return (
    <>
      <div className="full ringkas data-cocok">
        {[
          ["Uraian", k.uraian],
          ["Jenis dokumen", k.jenisDokumen === "Kontrak" ? "SPK" : k.jenisDokumen],
          ...(nomorDokumen(k) ? [["No. dokumen", k.noDokumen]] : []),
          ["Tanggal dokumen", tanggal(k.tanggal)],
          [memakaiPenerima(k.jenisDokumen) ? "Penerima" : "Penyedia", k.penyedia],
          ...(k.unit ? [["Unit kerja", namaUnit(k.unit)]] : []),
          ["MAK", k.mak],
        ].map(([nama, isi]) => (
          <div key={nama}>
            <span>{nama}</span>
            <b>{isi}</b>
          </div>
        ))}
        <div className="total">
          <span>Nilai</span>
          <b className="num">{rupiah(k.nilai)}</b>
        </div>
      </div>
      {dokumen.length > 0 && (
        <div className="full tw dokumen-cocok">
          <table aria-label="Dokumen yang dicocokkan">
            <thead>
              <tr>
                <th>Dokumen ({dokumen.length})</th>
                <th>Nomor</th>
                <th>Tanggal</th>
              </tr>
            </thead>
            <tbody>
              {dokumen.map((d) => (
                <tr key={d.kunci}>
                  <td>{d.nama}</td>
                  <td className="mono">{d.nomor || "–"}</td>
                  <td>{d.tanggal ? tanggal(d.tanggal) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const DaftarDicocokkan = ({ isi }: { isi: Kegiatan[] }) => (
  <div className="full ringkas daftar-validasi" aria-label="Kegiatan yang diperiksa">
    {isi.map((k) => (
      <div key={k.id}>
        <span>
          <b>{k.uraian}</b>
          <small>
            {nomorDokumen(k) && <><span className="mono">{k.noDokumen}</span> · </>}{k.penyedia} · {k.setor ? `disetor ${tanggal(k.setor.tanggal)}` : "belum disetor"}
          </small>
        </span>
        <b className="num">{rupiah(k.nilai)}</b>
      </div>
    ))}
    <div className="total">
      <span>Total {isi.length} kegiatan</span>
      <b className="num">{rupiah(jumlah(isi))}</b>
    </div>
  </div>
);

/* ---------- Riwayat Validasi ---------- */
function RiwayatValidasi({ baris, barisLain, cocokCari }: Isi) {
  const { danaAktif: dana, pilihDana, tahunAktif: tahun, infoPengguna } = useStore();
  const [jenis, setJenis] = useState<JenisDokumen | "Semua">("Semua");
  const [posisi, setPosisi] = useState<StatusBelanja | "Semua">("Semua");
  const [cari, setCari] = useState("");
  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const cocok = (k: Kegiatan) => (jenis === "Semua" || k.jenisDokumen === jenis) && (posisi === "Semua" || k.status === posisi) && cocokCari(cari.trim().toLowerCase())(k);
  const tampil = baris.filter(cocok);
  const hal = useHalaman(tampil);
  const adaFilter = jenis !== "Semua" || posisi !== "Semua" || cari !== "";
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  return (
    <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Riwayat validasi ${dana}`}>
      <div className="ph">
        <div>
          <h3>Riwayat Validasi {dana}</h3>
          <p className="sub">
            {tampil.length} kegiatan · {rupiah(jumlah(tampil))}
          </p>
        </div>
        <div className="tbar filter-kegiatan">
          <Saring<StatusBelanja | "Semua">
            label="Posisi"
            value={posisi}
            onChange={saring(setPosisi)}
            opsi={[
              { value: "Semua", label: "Semua posisi" },
              ...STATUS_BELANJA.filter((s) => s !== "Diperbaiki" && s !== "Menunggu dokumen" && (s !== "Belum dicairkan" || !cairOtomatis(dana))).map((s) => ({
                value: s,
                label: `${NAMA_POSISI[s]} · ${baris.filter((k) => k.status === s).length}`,
              })),
            ]}
          />
          <SaringJenis nilai={jenis} baris={baris} onChange={saring(setJenis)} />
          <SearchBox id="riwayat-validasi-cari" value={cari} onChange={saring(setCari)} placeholder="Cari uraian, nomor, penyedia" />
          {adaFilter && (
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                setJenis("Semua");
                setPosisi("Semua");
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
      <DiTabelLain jumlah={adaFilter ? barisLain.filter(cocok).length : 0} dana={lain} satuan="kegiatan" onBuka={() => pilihDana(lain)} />
      <div className="tw stack">
        <table className="tabel-kegiatan tabel-validasi">
          <thead>
            <tr>
              <KepalaKegiatan tanpaDana />
              <th>Divalidasi</th>
              <th>Posisi</th>
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 ? (
              <EmptyRow cols={kolomKegiatan(true) + 3}>
                {baris.length ? `Tidak ada kegiatan ${dana} yang cocok dengan filter.` : `Belum ada dokumen ${dana} TA ${tahun} yang divalidasi.`}
              </EmptyRow>
            ) : (
              hal.tampil.map((k) => (
                <tr key={k.id}>
                  <SelKegiatan k={k} tanpaDana />
                  <td data-label="Divalidasi">
                    {infoPengguna(k.dokumen!.oleh).nama}
                    <small className="sub-ref">{tanggalJam(k.dokumen!.pada)}</small>
                    {k.setor && <small className="sub-ref">Disetor {tanggal(k.setor.tanggal)}</small>}
                  </td>
                  <td data-label="Posisi">
                    <Status tone={TONE_BELANJA[k.status]}>{NAMA_POSISI[k.status]}</Status>
                    <TandaPerubahan k={k} />
                  </td>
                  <td className="full sel-aksi">
                    <div className="aksi-baris">
                      <div className="ikon-aksi">
                        <TombolPerubahan k={k} />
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
                <td colSpan={kolomKegiatan(true) - 1}>Total {tampil.length} kegiatan</td>
                <td className="r num">{rupiah(jumlah(tampil))}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={tampil.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
    </section>
  );
}
