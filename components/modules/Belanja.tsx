"use client";

/**
 * Modul Belanja — papan alur dokumen Kwitansi & SPK (sejak v83).
 * Satu tabel per sumber dana berisi semua paket dari menu Kwitansi dan Kontrak: posisi tahapnya, status validasi sampai pengesahan,
 * dan tombol untuk mengerjakan tahap berikutnya. Jendela, form, dan hak aksesnya milik kedua menu itu (useJendelaKwitansi &
 * useJendelaKontrak), jadi aturannya sama di mana pun dikerjakan.
 *
 * Dokumen baru dibuat lewat Buat Kwitansi, Buat SPK, atau Isian Cepat (semua tahap dalam satu form); semuanya tetap divalidasi
 * Pejabat Pengadaan & PPK sebelum masuk Pencairan. Honorarium, gaji, remunerasi & perjadin tidak ada di sini: dicatat dan dipantau
 * di menu Pencairan dan Dashboard.
 */
import { useMemo, useState } from "react";
import Icon from "@/components/Icon";
import IsianCepat from "@/components/IsianCepat";
import { AKSI_TAHAP, useHakKontrak, useJendelaKontrak } from "@/components/modules/Kontrak";
import { useHakPaket, useJendelaKwitansi } from "@/components/modules/Pengadaan";
import PilihTahun, { DiTahunLain } from "@/components/PilihTahun";
import { useStore } from "@/components/StoreProvider";
import { TandaMakBelumAda } from "@/components/TandaMak";
import { useMakBelumAda } from "@/components/usePokTahun";
import { BarValidasi, KepalaCentang, SelCentang, StatusValidasi, useCentangValidasi } from "@/components/ValidasiPaket";
import {
  Badge,
  DiTabelLain,
  EmptyRow,
  PageHead,
  Paginasi,
  PilihDana,
  Saring,
  SearchBox,
  Status,
  TONE_BELANJA,
  TabelLihatSaja,
  useHalaman,
  type Tone,
} from "@/components/ui";
import { adalahLangsung, cairOtomatis, diTahun, sudahDicairkan, tujuanBelanja, type Dana } from "@/lib/data";
import { rupiah, rupiahSingkat, tanggal } from "@/lib/format";
import { TAHAP, TAHAP_KONTRAK, belumTervalidasi, dokumenTahap, nilaiPaket } from "@/lib/pengadaan";
import type { Kegiatan, Paket, StatusBelanja, TahapKontrak, TahapPaket } from "@/lib/types";

/** Posisi paket di alur: dokumen dikerjakan → divalidasi → menjadi dokumen belanja (status belanjanya) */
type Posisi = "Dikerjakan" | "Validasi" | StatusBelanja;
type FilterAlur = "Semua" | Paket["alur"];

const daftarTahap = (p: Paket) => (p.alur === "Kontrak" ? TAHAP_KONTRAK : TAHAP);
const NAMA_ALUR: Record<Paket["alur"], string> = { Kwitansi: "Kwitansi", Kontrak: "SPK" };

function posisiPaket(p: Paket, k?: Kegiatan): Posisi {
  if (belumTervalidasi(p)) return "Validasi";
  if (!p.pengajuanId) return "Dikerjakan";
  if (k?.pengesahan) return "Disahkan";
  return cairOtomatis(p.dana) || (k && sudahDicairkan(k)) ? "Dicairkan" : "Belum dicairkan";
}

const KARTU: Record<Posisi, { nama: string; ket: string }> = {
  Dikerjakan: { nama: "Dokumen dikerjakan", ket: "Tahapnya belum lengkap" },
  Validasi: { nama: "Menunggu validasi", ket: "Pejabat Pengadaan & PPK" },
  "Belum dicairkan": { nama: "Menunggu pencairan", ket: "Sudah di Daftar Pencairan" },
  Dicairkan: { nama: "Dicairkan", ket: "Menunggu pengesahan" },
  Disahkan: { nama: "Disahkan", ket: "Selesai" },
};

export default function Belanja() {
  const {
    paket: semuaPaket,
    kegiatan,
    penggunaAktif,
    referensi,
    infoPengguna,
    namaUnit,
    danaAktif: dana,
    pilihDana,
    tahunAktif: tahun,
    pilihTahun,
  } = useStore();
  const hakKw = useHakPaket();
  const hakKo = useHakKontrak();
  const makBelumAda = useMakBelumAda(tahun);
  const [posisi, setPosisi] = useState<Posisi | "Semua">("Semua");
  const [alur, setAlur] = useState<FilterAlur>("Semua");
  const [saya, setSaya] = useState<"Semua" | "Saya">("Semua");
  const [cari, setCari] = useState("");
  const [cepat, setCepat] = useState(false);
  const semuaPosisi = () => setPosisi("Semua");
  const kw = useJendelaKwitansi(semuaPosisi);
  const ko = useJendelaKontrak(semuaPosisi);

  const lain: Dana = dana === "RM" ? "BLU" : "RM";
  const lihatSaja = hakKw.danaSaya !== null && hakKw.danaSaya !== dana;
  const bisaBuat = hakKw.bisaPpk && !lihatSaja;
  /** Isian Cepat mengisi bagian PPK dan Pejabat Pengadaan sekaligus */
  const bisaCepat = bisaBuat && hakKw.bisaPp;

  const paket = useMemo(() => semuaPaket.filter((p) => p.tahun === tahun), [semuaPaket, tahun]);
  const paketDana = useMemo(() => paket.filter((p) => p.dana === dana), [paket, dana]);
  const belanjaDari = useMemo(() => {
    const peta = new Map(kegiatan.map((k) => [k.id, k]));
    return (p: Paket) => (p.pengajuanId ? peta.get(p.pengajuanId) : undefined);
  }, [kegiatan]);
  const namaPenyedia = (p: Paket) => p.arsip?.penyedia?.nama ?? referensi.penyedia.find((x) => x.id === p.penyediaId)?.nama;

  /** Tindakan berikutnya yang menjadi tugas pengguna ini, dengan form yang sama seperti di menunya */
  const berikut = (p: Paket): { label: string; buka: () => void } | null => {
    if (p.alur === "Kontrak") {
      const t = hakKo.berikut(p);
      return t && { label: AKSI_TAHAP[t], buka: () => ko.bukaForm({ jenis: "tahap", id: p.id, tahap: t }) };
    }
    const b = hakKw.berikut(p);
    return b && { label: b.label, buka: () => kw.bukaForm(b.jenis, p.id) };
  };
  const periksa = (p: Paket) => hakKw.periksa(p); // aturan validasi & perbaikan sama untuk kedua alur
  const tugas = (p: Paket) => berikut(p) !== null || periksa(p) !== null;
  const rincian = (p: Paket) => (p.alur === "Kontrak" ? ko : kw).rincian(p.id);
  const cetak = (p: Paket) => (p.alur === "Kontrak" ? ko.cetak(p.id, p.tahap as TahapKontrak) : kw.cetak(p.id, dokumenTahap(p.tahap as TahapPaket)));

  const q = cari.trim().toLowerCase();
  const cocok = (p: Paket) =>
    (alur === "Semua" || p.alur === alur) &&
    (saya === "Semua" || tugas(p)) &&
    (!q ||
      [
        p.id,
        p.pekerjaan,
        p.mak,
        p.nd.nomor,
        p.sp?.nomor,
        p.kwitansi?.nomor,
        p.kontrak?.undangan?.nomor,
        p.kontrak?.spk?.nomor,
        p.pengajuanId,
        namaPenyedia(p),
        namaUnit(p.unit),
        infoPengguna(p.ppkId).nama,
        p.ppId ? infoPengguna(p.ppId).nama : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q));
  const tersaring = paketDana.filter(cocok);
  const diPosisi = (x: Posisi) => tersaring.filter((p) => posisiPaket(p, belanjaDari(p)) === x);
  const terlihat = posisi === "Semua" ? tersaring : diPosisi(posisi);
  // yang menunggu validasi atau perbaikan dari pengguna ini di urutan teratas
  const baris = [...terlihat.filter((p) => periksa(p)), ...terlihat.filter((p) => !periksa(p))];
  const hal = useHalaman(baris);
  // centang hanya untuk baris yang tampil di halaman ini, jadi tidak ada paket tersembunyi yang ikut divalidasi
  const centang = useCentangValidasi(hal.tampil);
  const pakaiCentang = centang.siap.length > 0;
  const saring =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      hal.awal();
    };
  const gantiDana = (d: Dana) => {
    pilihDana(d);
    // kartu "Menunggu pencairan" tidak ada di tabel RM (dicairkan otomatis)
    if (cairOtomatis(d) && posisi === "Belum dicairkan") semuaPosisi();
    hal.awal();
  };

  const adaFilter = alur !== "Semua" || saya !== "Semua" || cari !== "";
  const cocokLain = adaFilter ? paket.filter((p) => p.dana === lain && cocok(p)).length : 0;
  // Tahun lain: hasil pencarian, paket yang menunggu tindakan saya, atau semua paket bila tahun ini masih kosong
  const paketLain = semuaPaket.filter((p) => p.tahun !== tahun);
  const tugasLain = paketLain.filter(tugas);
  const tahunLain = adaFilter
    ? { xs: paketLain.filter(cocok), satuan: "paket yang cocok" }
    : tugasLain.length
      ? { xs: tugasLain, satuan: "paket yang perlu tindakan Anda" }
      : { xs: paket.length === 0 ? paketLain : [], satuan: "paket" };
  const nilai = (xs: Paket[]) => xs.reduce((s, p) => s + nilaiPaket(p), 0);
  const infoDana = (d: Dana) => {
    const xs = paket.filter((p) => p.dana === d);
    return `${xs.length} paket · ${rupiahSingkat(nilai(xs))}`;
  };
  const tugasDana = (d: Dana) => paket.filter((p) => p.dana === d && tugas(p)).length;
  /** Kwitansi/Kontrak yang dulu dicatat langsung tanpa paket (sebelum v83); tidak punya tahap, jadi hanya diberitahukan */
  const tanpaPaket = kegiatan.filter((k) => k.dana === dana && diTahun(k.tanggal, tahun) && !k.paketId && !adalahLangsung(k.jenisDokumen)).length;

  const urutan = (["Dikerjakan", "Validasi", "Belum dicairkan", "Dicairkan", "Disahkan"] as Posisi[]).filter((x) => x !== "Belum dicairkan" || !cairOtomatis(dana));
  const keterangan = hakKw.operator
    ? `Anda mengerjakan semua tahap Kwitansi & SPK. Paket baru mengikuti tabel yang dibuka (sekarang ${dana}).`
    : hakKw.bisaPpk || hakKw.bisaPp
      ? "Tombol di kolom Aksi hanya muncul untuk tahap yang menjadi bagian Anda."
      : "Anda dapat memantau posisi dan mencetak dokumennya.";

  return (
    <>
      <PageHead
        title="Belanja"
        subtitle="Papan alur dokumen Kwitansi dan SPK: lihat posisi setiap paket, lalu kerjakan tahap berikutnya langsung dari sini. Honorarium, gaji, remunerasi & perjadin ada di menu Pencairan."
        actions={
          <>
            <PilihTahun onGanti={hal.awal} />
            {bisaCepat && (
              <button type="button" className="btn soft" onClick={() => setCepat(true)}>
                <Icon name="bolt" />
                Isian Cepat
              </button>
            )}
            {bisaBuat && (
              <>
                <button type="button" className="btn acc" onClick={() => kw.bukaForm("nd")}>
                  <Icon name="plus" />
                  Buat Kwitansi
                </button>
                <button type="button" className="btn acc" onClick={() => ko.bukaForm({ jenis: "nd" })}>
                  <Icon name="plus" />
                  Buat SPK
                </button>
              </>
            )}
          </>
        }
      />

      <PilihDana
        value={dana}
        onChange={gantiDana}
        info={{ RM: infoDana("RM"), BLU: infoDana("BLU") }}
        tugas={hakKw.bisaPpk || hakKw.bisaPp ? { RM: tugasDana("RM"), BLU: tugasDana("BLU") } : undefined}
        milik={hakKw.danaSaya}
      />
      {lihatSaja && hakKw.danaSaya && <TabelLihatSaja dana={dana} milik={hakKw.danaSaya} peran={penggunaAktif.peran} onBuka={gantiDana} />}

      <ol className="alur-paket alur-posisi" aria-label={`Posisi paket ${dana}`}>
        {urutan.map((x, i) => {
          const xs = diPosisi(x);
          const aktif = posisi === x;
          const kembali = x === "Validasi" ? xs.filter((p) => p.validasi?.kembali).length : 0;
          return (
            <li key={x}>
              <button type="button" className={`alur-kartu ${aktif ? "on" : ""}`} aria-pressed={aktif} onClick={() => saring(setPosisi)(aktif ? "Semua" : x)}>
                <span className="alur-no">{i + 1}</span>
                <span className="alur-isi">
                  <b>{KARTU[x].nama}</b>
                  <span className="alur-angka num">
                    {xs.length} paket · {rupiahSingkat(nilai(xs))}
                  </span>
                  <span className="alur-catatan">{kembali ? `${kembali} dikembalikan untuk diperbaiki` : KARTU[x].ket}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <section className="panel ada-paginasi" ref={hal.ref} aria-label={`Papan alur ${dana}`}>
        <div className="ph">
          <div>
            <h3>
              {posisi === "Semua" ? "Semua paket" : KARTU[posisi].nama} {dana}
            </h3>
            <p className="sub">
              {baris.length} paket · {rupiah(nilai(baris))}
            </p>
          </div>
          <div className="tbar filter-kegiatan">
            <Saring<FilterAlur>
              label="Jenis dokumen"
              value={alur}
              onChange={saring(setAlur)}
              opsi={[
                { value: "Semua", label: "Kwitansi & SPK" },
                { value: "Kwitansi", label: "Kwitansi saja" },
                { value: "Kontrak", label: "SPK saja" },
              ]}
            />
            {(hakKw.bisaPpk || hakKw.bisaPp) && (
              <Saring<"Semua" | "Saya">
                label="Tugas"
                value={saya}
                onChange={saring(setSaya)}
                opsi={[
                  { value: "Semua", label: "Semua paket" },
                  { value: "Saya", label: `Perlu tindakan saya · ${paketDana.filter(tugas).length}` },
                ]}
              />
            )}
            <SearchBox id="belanja-cari" value={cari} onChange={saring(setCari)} placeholder="Cari pekerjaan, nomor, penyedia" />
            {(adaFilter || posisi !== "Semua") && (
              <button
                type="button"
                className="btn soft sm"
                onClick={() => {
                  semuaPosisi();
                  setAlur("Semua");
                  setSaya("Semua");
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
            Masuk sebagai <b>{penggunaAktif.nama}</b> ({penggunaAktif.peran}) · {keterangan}
          </span>
        </p>
        <DiTabelLain jumlah={cocokLain} dana={lain} satuan="paket" onBuka={() => gantiDana(lain)} />
        <DiTahunLain tahun={tahunLain.xs.map((p) => p.tahun)} satuan={tahunLain.satuan} onGanti={hal.awal} />
        {tanpaPaket > 0 && (
          <p className="grafik-kosong">
            <Icon name="info" />
            <span>
              {tanpaPaket} dokumen {dana} dulu dicatat langsung tanpa tahap, jadi tidak tampil di papan ini. Lihat di {cairOtomatis(dana) ? "Pengesahan" : "Pencairan"} atau tabel Kegiatan di
              Dashboard.
            </span>
          </p>
        )}
        <div className="tw stack">
          <table className={`tabel-paket tabel-papan ${pakaiCentang ? "tabel-pilih" : ""}`}>
            <thead>
              <tr>
                {pakaiCentang && <KepalaCentang c={centang} />}
                <th>Paket Pekerjaan</th>
                <th>Penyedia</th>
                <th className="r">Nilai</th>
                <th>Posisi Dokumen</th>
                <th className="th-aksi">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {baris.length === 0 ? (
                <EmptyRow cols={5 + (pakaiCentang ? 1 : 0)}>
                  {paketDana.length > 0
                    ? `Tidak ada paket ${dana} yang cocok dengan filter.`
                    : bisaBuat
                      ? `Belum ada paket ${dana} TA ${tahun}. Mulai dari Buat Kwitansi atau Buat SPK.`
                      : `Belum ada paket ${dana} TA ${tahun}.`}
                </EmptyRow>
              ) : (
                hal.tampil.map((p) => {
                  const k = belanjaDari(p);
                  const aksi = berikut(p);
                  const cek = periksa(p);
                  return (
                    <tr key={p.id} className={centang.ada(p) ? "dipilih" : undefined}>
                      {pakaiCentang && <SelCentang c={centang} p={p} />}
                      <td className="main">
                        <div className="act">
                          <span className="ai">
                            <Icon name={p.alur === "Kontrak" ? "contract" : "receipt"} />
                          </span>
                          <div>
                            <button type="button" className="tautan-paket" onClick={() => rincian(p)}>
                              {p.pekerjaan}
                            </button>
                            <span className="mak-keg">
                              <Badge tone={p.alur === "Kontrak" ? "p" : "i"}>{NAMA_ALUR[p.alur]}</Badge> {p.id}
                            </span>
                            <small>
                              {namaUnit(p.unit)} · ND {tanggal(p.nd.tanggal)}
                            </small>
                            {!k?.pengesahan && makBelumAda(p.mak) && <TandaMakBelumAda />}
                          </div>
                        </div>
                      </td>
                      <td data-label="Penyedia">{p.tahap >= 2 ? (namaPenyedia(p) ?? "—") : "—"}</td>
                      <td className="r num" data-label="Nilai">
                        <b>{rupiah(nilaiPaket(p))}</b>
                      </td>
                      <td data-label="Posisi Dokumen">
                        <PosisiPaket p={p} k={k} />
                      </td>
                      <td className="full sel-aksi">
                        <div className="aksi-baris">
                          {cek && (
                            <button type="button" className="btn acc sm" onClick={() => rincian(p)}>
                              {cek}
                            </button>
                          )}
                          {aksi && (
                            <button type="button" className="btn acc sm" onClick={aksi.buka}>
                              {aksi.label}
                            </button>
                          )}
                          <div className="ikon-aksi">
                            <button type="button" className="ib-aksi" aria-label={`Rincian ${p.id}`} title={`Rincian ${p.id}`} onClick={() => rincian(p)}>
                              <Icon name="eye" />
                            </button>
                            <button type="button" className="ib-aksi" aria-label={`Cetak dokumen ${p.id}`} title={`Cetak dokumen ${p.id}`} onClick={() => cetak(p)}>
                              <Icon name="print" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="paket" onPindah={hal.pindah} />
        <BarValidasi c={centang} dana={dana} satuan="paket" />
      </section>

      {kw.jendela}
      {ko.jendela}
      {cepat && (
        <IsianCepat
          danaAwal={dana}
          onClose={() => setCepat(false)}
          onSelesai={(p) => {
            setCepat(false);
            semuaPosisi();
            hal.awal();
            // paket tampil di tabel sumber dana & tahun anggarannya, langsung dibuka untuk diperiksa
            if (p.tahun !== tahun) pilihTahun(p.tahun);
            if (p.dana !== dana && (p.dana === "RM" || p.dana === "BLU")) pilihDana(p.dana);
            rincian(p);
          }}
        />
      )}
    </>
  );
}

/** Bilah tahap + keterangan: tahap yang sudah terbit, yang berikutnya beserta pelakunya, atau status belanjanya */
function PosisiPaket({ p, k }: { p: Paket; k?: Kegiatan }) {
  const tahap = daftarTahap(p);
  const selesai = p.tahap >= tahap.length;
  const pos = posisiPaket(p, k);
  const tone: Tone = pos === "Dikerjakan" ? "i" : pos === "Validasi" ? (p.validasi?.kembali ? "b" : "w") : TONE_BELANJA[pos];
  const lanjut = selesai ? null : tahap[p.tahap];
  return (
    <div className="posisi-paket">
      <span className="bilah-tahap" role="img" aria-label={`Tahap ${p.tahap} dari ${tahap.length}`}>
        {tahap.map((t) => (
          <i key={t.tahap} className={t.tahap <= p.tahap ? "isi" : ""} title={`${t.tahap}. ${t.nama}`} />
        ))}
      </span>
      <Status tone={tone}>{selesai ? (pos === "Validasi" ? "Dokumen lengkap" : pos) : `Tahap ${p.tahap} dari ${tahap.length} · ${tahap[p.tahap - 1].singkat}`}</Status>
      {pos === "Validasi" ? (
        <StatusValidasi p={p} />
      ) : lanjut ? (
        <span className="posisi-ket">
          Berikutnya <b>{lanjut.nama}</b> ({lanjut.pelaku})
        </span>
      ) : (
        <span className="posisi-ket">
          <span className="mono">{p.pengajuanId}</span>
          {k?.pengesahan ? ` · ${k.pengesahan.nomor}` : k?.pencairan ? ` · ${k.pencairan.nomor}` : ` · ${tujuanBelanja(p.dana)}`}
        </span>
      )}
    </div>
  );
}
