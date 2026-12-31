"use client";

import { useEffect, useRef, useState } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { Badge, EmptyRow, Field, Modal, PageHead, Paginasi, Saring, SearchBox, Status, useHalaman, type Tone } from "@/components/ui";
import { AKSES } from "@/lib/akses";
import { PERAN, PERAN_SATU_AKUN, adalahPengelola, adalahPp, adalahPpk } from "@/lib/data";
import { inisial, tanggalJam } from "@/lib/format";
import { ATURAN_SANDI, buatSandiSementara, cekSandi, type StatusSandi } from "@/lib/sandi";
import type { Peran, Pengguna as TPengguna } from "@/lib/types";

/** Warna badge per peran: admin biru, pengadaan netral, validator biru, pencairan hijau, pengesahan & pajak ungu, pejabat pemantau kuning */
const TONE_PERAN: Record<Peran, Tone> = {
  Administrator: "i",
  Perencanaan: "g",
  "Operator Pengadaan": "",
  "Validator Dokumen": "i",
  "Operator Pencairan": "g",
  "Operator Pengesahan": "p",
  "Operator Pajak": "p",
  "Bendahara Pengeluaran": "g",
  "Bendahara Pengeluaran Pembantu": "g",
  "Pejabat Pengadaan RM": "w",
  "Pejabat Pengadaan BLU": "w",
  "PPK RM": "w",
  "PPK BLU": "w",
  Manajemen: "",
};

/**
 * Pengguna hanya dibedakan menurut peran (tidak terikat unit kerja).
 * Operator Pencairan & Operator Pengesahan hanya boleh satu akun aktif; peran lain boleh banyak akun.
 * PPK & Pejabat Pengadaan menyimpan data penanda tangan (NIP, pangkat, SK penunjukan) untuk dokumen pengadaan.
 */
const satuAkun = (r: Peran) => PERAN_SATU_AKUN.includes(r);
const penandaTangan = (r: Peran) => adalahPpk(r) || adalahPp(r);
/** Pemegang aktif peran satu-akun selain `kecuali` (untuk menandai pilihan peran yang sudah terisi) */
const pemegang = (daftar: TPengguna[], r: Peran, kecuali?: string) =>
  satuAkun(r) ? daftar.find((u) => u.peran === r && u.aktif && !u.dihapus && u.id !== kecuali) : undefined;

export default function Pengguna() {
  const { pengguna: semua, penggunaAktif, toggleAktifPengguna, hapusPengguna, muatStatusSandi, toast } = useStore();
  /** Akun yang sedang masuk — tidak boleh menonaktifkan atau menghapus dirinya sendiri */
  const ID_AKUN_SAYA = penggunaAktif.id;
  const [akanDihapus, setAkanDihapus] = useState<TPengguna | null>(null);
  const [akanDiedit, setAkanDiedit] = useState<TPengguna | null>(null);
  const [akanReset, setAkanReset] = useState<TPengguna | null>(null);
  const [akanLihat, setAkanLihat] = useState<TPengguna | null>(null);
  /** status kata sandi per pengguna (bisa dilihat / diganti sendiri / menunggu ganti) */
  const [statusSandi, setStatusSandi] = useState<Record<string, StatusSandi>>({});
  const segarkanStatusSandi = async () => {
    const s = await muatStatusSandi();
    if (s) setStatusSandi(Object.fromEntries(s.map((x) => [x.id, x])));
  };
  // dimuat saat modul dibuka dan saat jumlah pengguna berubah (tambah / hapus)
  useEffect(() => {
    segarkanStatusSandi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semua.length]);
  const [cari, setCari] = useState("");
  const [peran, setPeran] = useState<"Semua" | Peran>("Semua");
  const [status, setStatus] = useState<"Semua" | "aktif" | "nonaktif">("Semua");
  const [tambah, setTambah] = useState(false);
  const [proses, setProses] = useState<string | null>(null);

  // profil yang sudah dihapus hanya disimpan untuk riwayat, tidak ditampilkan di sini
  const pengguna = semua.filter((u) => !u.dihapus);
  const q = cari.trim().toLowerCase();
  const daftar = pengguna.filter(
    (u) =>
      (peran === "Semua" || u.peran === peran) &&
      (status === "Semua" || u.aktif === (status === "aktif")) &&
      `${u.nama} ${u.email} ${u.nip ?? ""}`.toLowerCase().includes(q),
  );
  const hal = useHalaman(daftar);
  const adaFilter = Boolean(q) || peran !== "Semua" || status !== "Semua";
  const jumlahAktif = pengguna.filter((u) => u.aktif).length;
  const jumlahNonaktif = pengguna.length - jumlahAktif;
  /** "2 akun", "belum ada akun", atau "1 akun · 1 nonaktif" (angka utama = akun aktif) */
  const jumlahPeran = (r: Peran) => {
    const milik = pengguna.filter((u) => u.peran === r);
    const nyala = milik.filter((u) => u.aktif).length;
    if (!milik.length) return "belum ada akun";
    return `${nyala} akun${milik.length > nyala ? ` · ${milik.length - nyala} nonaktif` : ""}`;
  };

  return (
    <>
      <PageHead
        title="Pengguna"
        subtitle="Kelola akun dan peran pengelola keuangan yang dapat mengakses aplikasi."
        actions={
          <button type="button" className="btn acc" onClick={() => setTambah(true)}>
            <Icon name="plus" />
            Tambah Pengguna
          </button>
        }
      />

      <section className="panel ada-paginasi" ref={hal.ref}>
        <div className="ph">
          <div>
            <h3>Daftar pengguna</h3>
            <p className="sub">
              {jumlahAktif} akun aktif{jumlahNonaktif > 0 ? ` · ${jumlahNonaktif} nonaktif` : ""}
              {adaFilter ? ` · ${daftar.length} sesuai filter` : ""}
            </p>
          </div>
          <div className="tbar filter-kegiatan">
            <Saring<"Semua" | Peran>
              label="Peran"
              value={peran}
              onChange={(v) => { setPeran(v); hal.awal(); }}
              opsi={[{ value: "Semua", label: "Semua peran" }, ...PERAN.map((r) => ({ value: r, label: r, info: jumlahPeran(r) }))]}
            />
            <Saring<"Semua" | "aktif" | "nonaktif">
              label="Status akun"
              value={status}
              onChange={(v) => { setStatus(v); hal.awal(); }}
              opsi={[
                { value: "Semua", label: "Semua status" },
                { value: "aktif", label: "Aktif" },
                { value: "nonaktif", label: "Nonaktif" },
              ]}
            />
            <SearchBox id="user-cari" value={cari} onChange={(v) => { setCari(v); hal.awal(); }} placeholder="Cari nama, email, atau NIP" />
          </div>
        </div>
        {peran !== "Semua" && (
          <p className="info-akses">
            <Icon name="info" />
            <span>
              <b>{peran}</b>: {AKSES[peran]?.tugas}
              {satuAkun(peran) ? " · hanya boleh 1 akun aktif" : ""}
            </span>
          </p>
        )}
        <div className="tw stack">
          <table className="tabel-pengguna">
            <thead>
              <tr>
                <th>Pengguna</th>
                <th>Peran</th>
                <th>NIP &amp; Pangkat</th>
                <th>Kata Sandi</th>
                <th>Status</th>
                <th className="r">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {hal.tampil.map((u) => {
                const saya = u.id === ID_AKUN_SAYA;
                const sandi = statusSandi[u.id];
                return (
                  <tr key={u.id} className={u.aktif ? undefined : "nonaktif"}>
                    <td className="main">
                      <div className="sel-orang">
                        <span className="av" aria-hidden="true">{inisial(u.nama)}</span>
                        <div>
                          <b>{u.nama}</b>
                          {saya && <span className="tanda-saya">Akun Anda</span>}
                          <div className="note">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Peran" className="full">
                      <span title={AKSES[u.peran]?.tugas}>
                        <Badge tone={TONE_PERAN[u.peran] ?? ""}>{u.peran}</Badge>
                      </span>
                    </td>
                    <td data-label="NIP & Pangkat">
                      <DataPejabat u={u} />
                    </td>
                    <td data-label="Kata Sandi" className="full">
                      <div className="sel-sandi">
                        <KeteranganSandi s={sandi} saya={saya} />
                        <span className="ikon-aksi">
                          <button
                            type="button"
                            className="ib-aksi"
                            onClick={() => setAkanLihat(u)}
                            disabled={saya || !sandi?.bisaDilihat}
                            title={
                              saya
                                ? "Kata sandi Anda sendiri tidak ditampilkan"
                                : sandi?.bisaDilihat
                                  ? `Lihat kata sandi ${u.nama}`
                                  : "Kata sandi lama belum tersimpan — ubah kata sandinya lebih dulu agar bisa dilihat"
                            }
                            aria-label={`Lihat kata sandi ${u.nama}`}
                          >
                            <Icon name="eye" />
                          </button>
                          <button
                            type="button"
                            className="ib-aksi"
                            onClick={() => setAkanReset(u)}
                            disabled={saya}
                            title={saya ? "Ganti kata sandi Anda lewat menu akun" : `Ubah kata sandi ${u.nama}`}
                            aria-label={`Ubah kata sandi ${u.nama}`}
                          >
                            <Icon name="lock" />
                          </button>
                        </span>
                      </div>
                    </td>
                    <td data-label="Status" className="sel-status">
                      <Status tone={u.aktif ? "g" : "m"}>{u.aktif ? "Aktif" : "Nonaktif"}</Status>
                    </td>
                    <td className="aksi-pengguna full">
                      <div>
                        <button
                          type="button"
                          className="btn soft sm"
                          disabled={saya || proses === u.id}
                          title={saya ? "Akun Anda sendiri tidak bisa dinonaktifkan" : undefined}
                          aria-label={`${u.aktif ? "Nonaktifkan" : "Aktifkan"} ${u.nama}`}
                          onClick={async () => {
                            setProses(u.id);
                            if (await toggleAktifPengguna(u.id)) toast(`${u.nama} ${u.aktif ? "dinonaktifkan" : "diaktifkan"}`);
                            setProses(null);
                          }}
                        >
                          {proses === u.id ? "Memproses…" : u.aktif ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button type="button" className="ib-aksi" onClick={() => setAkanDiedit(u)} title={`Edit data ${u.nama}`} aria-label={`Edit data ${u.nama}`}>
                          <Icon name="edit" />
                        </button>
                        <button
                          type="button"
                          className="ib-aksi bahaya"
                          onClick={() => setAkanDihapus(u)}
                          disabled={saya}
                          title={saya ? "Akun Anda sendiri tidak bisa dihapus" : `Hapus ${u.nama}`}
                          aria-label={`Hapus ${u.nama}`}
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {daftar.length === 0 && <EmptyRow cols={6}>Tidak ada pengguna yang cocok.</EmptyRow>}
            </tbody>
          </table>
        </div>
        <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={daftar.length} ukuran={hal.ukuran} satuan="pengguna" onPindah={hal.pindah} />
      </section>

      {tambah && <FormPengguna onClose={() => setTambah(false)} />}
      {akanDiedit && <FormPengguna awal={akanDiedit} onClose={() => setAkanDiedit(null)} />}
      {akanReset && (
        <AturUlangSandi
          u={akanReset}
          onClose={() => {
            setAkanReset(null);
            segarkanStatusSandi();
          }}
        />
      )}
      {akanLihat && (
        <LihatSandi
          u={akanLihat}
          onClose={() => setAkanLihat(null)}
          onUbah={() => {
            setAkanReset(akanLihat);
            setAkanLihat(null);
          }}
        />
      )}

      {akanDihapus && (
        <Modal
          title="Hapus pengguna?"
          description="Akun login pengguna ini dihapus sehingga tidak bisa lagi masuk ke Belanjaku. Data belanja dan riwayat aktivitasnya tetap tersimpan."
          submitLabel="Hapus pengguna"
          bahaya
          onSubmit={async () => {
            if (!(await hapusPengguna(akanDihapus.id))) return;
            toast(`${akanDihapus.nama} dihapus`);
            setAkanDihapus(null);
          }}
          onClose={() => setAkanDihapus(null)}
        >
          <div className="full ringkas">
            <div><span>Nama</span><b>{akanDihapus.nama}</b></div>
            <div><span>Email</span><b>{akanDihapus.email}</b></div>
            <div><span>Peran</span><b>{akanDihapus.peran}</b></div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Form tambah pengguna; bila `awal` diisi, form menjadi form edit */
function FormPengguna({ onClose, awal }: { onClose: () => void; awal?: TPengguna }) {
  const { pengguna, penggunaAktif, tambahPengguna, ubahPengguna, simpanDataPejabat, toast } = useStore();
  const ID_AKUN_SAYA = penggunaAktif.id;
  const modeEdit = Boolean(awal);
  const akunSendiri = awal?.id === ID_AKUN_SAYA;
  const [nama, setNama] = useState(awal?.nama ?? "");
  const [email, setEmail] = useState(awal?.email ?? "");
  const [peran, setPeran] = useState<Peran>(awal?.peran ?? "Operator Pengadaan");
  const [aktif, setAktif] = useState(awal?.aktif ?? true);
  // Peran satu-akun yang sudah dipegang akun aktif lain tidak bisa dipilih untuk akun aktif
  // (akun nonaktif boleh disiapkan lebih dulu sebagai pengganti)
  const terisi = pemegang(pengguna, peran, awal?.id);
  const opsiPeran: OpsiCombo[] = PERAN.map((r) => {
    const lain = pemegang(pengguna, r, awal?.id);
    return {
      value: r,
      label: r,
      info: lain ? `sudah dipakai ${lain.nama}` : satuAkun(r) ? "hanya 1 akun aktif" : undefined,
      mati: Boolean(lain) && aktif && r !== awal?.peran,
    };
  });
  const [sandi, setSandi] = useState(() => (awal ? "" : buatSandiSementara()));
  // data penanda tangan dokumen pengadaan (PPK & Pejabat Pengadaan)
  const [nip, setNip] = useState(awal?.nip ?? "");
  const [pangkat, setPangkat] = useState(awal?.pangkat ?? "");
  const [skNomor, setSkNomor] = useState(awal?.skNomor ?? "");
  const [skTanggal, setSkTanggal] = useState(awal?.skTanggal ?? "");
  const pejabat = penandaTangan(peran);
  /** NIP & pangkat: penanda tangan dokumen dan pengelola anggaran lain; SK hanya penanda tangan */
  const pakaiNip = pejabat || adalahPengelola(peran);
  const dataPejabat = {
    nip: nip.trim(),
    pangkat: pangkat.trim(),
    skNomor: pejabat ? skNomor.trim() : awal?.skNomor ?? "",
    skTanggal: pejabat ? skTanggal : awal?.skTanggal ?? "",
  };
  const pejabatBerubah =
    pakaiNip &&
    (dataPejabat.nip !== (awal?.nip ?? "") ||
      dataPejabat.pangkat !== (awal?.pangkat ?? "") ||
      dataPejabat.skNomor !== (awal?.skNomor ?? "") ||
      dataPejabat.skTanggal !== (awal?.skTanggal ?? ""));

  const simpan = async () => {
    const em = email.trim().toLowerCase();
    if (!nama.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) {
      toast("Isi nama dan email dinas yang valid");
      return;
    }
    if (pengguna.some((u) => !u.dihapus && u.email.toLowerCase() === em && u.id !== awal?.id)) {
      toast("Email ini sudah dipakai pengguna lain");
      return;
    }
    if (terisi && aktif) {
      toast(`Peran ${peran} hanya boleh satu akun aktif dan saat ini dipakai ${terisi.nama}`);
      return;
    }
    if (pakaiNip && dataPejabat.nip && (!/^[\d ]+$/.test(dataPejabat.nip) || dataPejabat.nip.replace(/\s/g, "").length !== 18)) {
      toast("NIP harus 18 digit angka (boleh berspasi)");
      return;
    }
    if (awal) {
      const berubah =
        nama.trim() !== awal.nama || em !== awal.email || peran !== awal.peran || aktif !== awal.aktif;
      if (berubah && !(await ubahPengguna(awal.id, { nama: nama.trim(), email: em, peran, aktif }))) return;
      if (pejabatBerubah && !(await simpanDataPejabat(awal.id, dataPejabat))) return;
      toast(berubah || pejabatBerubah ? `Data ${nama.trim()} diperbarui` : "Belum ada perubahan untuk disimpan");
    } else {
      const salah = cekSandi(sandi);
      if (salah) {
        toast(`Kata sandi awal: ${salah}`);
        return;
      }
      const baru = await tambahPengguna({ nama: nama.trim(), email: em, peran, sandi });
      if (!baru) return;
      if (pejabatBerubah && !(await simpanDataPejabat(baru.id, dataPejabat))) {
        toast(`Pengguna ditambahkan (kata sandi awal: ${sandi}), tetapi data penanda tangan gagal disimpan`);
        onClose();
        return;
      }
      toast(`Pengguna ditambahkan · kata sandi awal: ${sandi}`);
    }
    onClose();
  };

  return (
    <Modal
      title={modeEdit ? "Edit Pengguna" : "Tambah Pengguna"}
      description={
        modeEdit
          ? "Ubah data lalu simpan. Perubahan peran langsung mengubah hak akses pengguna."
          : "Akun login dibuat dengan kata sandi awal di bawah. Sampaikan kepada pengguna dan minta ia menggantinya lewat menu akun."
      }
      submitLabel={modeEdit ? "Simpan Perubahan" : "Simpan Pengguna"}
      onSubmit={simpan}
      onClose={onClose}
    >
      <Field label="Nama lengkap" full>
        <input value={nama} onChange={(e) => setNama(e.target.value)} required />
      </Field>
      <Field label="Email dinas" full>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@pipmakassar.ac.id" required />
      </Field>
      <Field label="Peran" full>
        <Combobox value={peran} onChange={(v) => setPeran(v as Peran)} opsi={opsiPeran} disabled={akunSendiri} placeholder="Pilih peran" teksCari="Cari peran…" kosong="Tidak ada peran yang cocok" />
        <small className="isian-catatan">
          {AKSES[peran]?.tugas}
          {satuAkun(peran) ? " · peran ini hanya boleh satu akun aktif" : ""}
        </small>
      </Field>
      {!modeEdit && (
        <Field label="Kata sandi awal" full>
          <span className="isian-tombol">
            <input value={sandi} onChange={(e) => setSandi(e.target.value)} autoComplete="off" spellCheck={false} className="mono" />
            <button type="button" className="btn soft sm" onClick={() => setSandi(buatSandiSementara())}>
              Acak
            </button>
          </span>
        </Field>
      )}
      {pakaiNip && (
        <>
          <p className="hint">{pejabat ? "Data penanda tangan — dicetak di bawah nama pada dokumen pengadaan." : "Data pengelola anggaran (boleh diisi nanti)."}</p>
          <Field label="NIP">
            <input value={nip} onChange={(e) => setNip(e.target.value)} className="mono" inputMode="numeric" placeholder="18 digit, boleh berspasi" />
          </Field>
          <Field label="Pangkat/golongan">
            <input value={pangkat} onChange={(e) => setPangkat(e.target.value)} placeholder="mis. Penata (III/c)" />
          </Field>
          {pejabat && (
            <>
              <Field label={`No. SK penunjukan ${adalahPpk(peran) ? "PPK" : "Pejabat Pengadaan"}`}>
                <input value={skNomor} onChange={(e) => setSkNomor(e.target.value)} placeholder="mis. SK-PIP.Mks 258 Tahun 2025" />
              </Field>
              <Field label="Tanggal SK">
                <input type="date" value={skTanggal} onChange={(e) => setSkTanggal(e.target.value)} />
              </Field>
            </>
          )}
        </>
      )}
      {modeEdit && (
        <Field label="Status akun" full>
          <Combobox
            value={aktif ? "aktif" : "nonaktif"}
            onChange={(v) => setAktif(v === "aktif")}
            opsi={[
              { value: "aktif", label: "Aktif" },
              { value: "nonaktif", label: "Nonaktif" },
            ]}
            disabled={akunSendiri}
            tanpaPapanKetik
          />
        </Field>
      )}
      {akunSendiri && <p className="hint">Peran dan status akun Anda sendiri tidak bisa diubah dari sini.</p>}
    </Modal>
  );
}

/** Isi kolom NIP & Pangkat: penanda tangan dokumen dan pengelola anggaran; peran lain tidak memerlukannya */
function DataPejabat({ u }: { u: TPengguna }) {
  if (!penandaTangan(u.peran) && !adalahPengelola(u.peran)) return <span className="note">—</span>;
  return (
    <>
      {u.nip ? <span className="mono nip">{u.nip}</span> : <span className="kurang">NIP belum diisi</span>}
      {u.pangkat && <div className="note">{u.pangkat}</div>}
      {penandaTangan(u.peran) && !u.skNomor && <div className="kurang">SK belum diisi</div>}
    </>
  );
}

/** Keterangan kata sandi di kolom Kata Sandi: siapa yang mengatur dan kapan */
function KeteranganSandi({ s, saya }: { s?: StatusSandi; saya: boolean }) {
  if (saya) return <span className="note">Ganti lewat menu akun</span>;
  if (!s) return <span className="note">—</span>;
  if (!s.bisaDilihat) {
    return (
      <div>
        {s.menungguGanti ? "Belum dibuat" : "Belum tersimpan"}
        <div className="note">{s.menungguGanti ? "Menunggu pengguna" : "Ubah agar bisa dilihat"}</div>
      </div>
    );
  }
  return (
    <div>
      {s.digantiPenggunaPada ? "Dibuat sendiri" : `Diatur ${s.diaturOleh ?? "Administrator"}`}
      {s.diaturPada && <div className="note">{tanggalJam(s.diaturPada)}</div>}
      {s.menungguGanti && <div className="kurang">Menunggu diganti</div>}
    </div>
  );
}

/** Kata sandi dalam isian baca-saja + tombol Salin */
function TampilSandi({ label, sandi }: { label: string; sandi: string }) {
  const [tersalin, setTersalin] = useState(false);
  const salin = async () => {
    try {
      await navigator.clipboard.writeText(sandi);
      setTersalin(true);
    } catch {
      setTersalin(false);
    }
  };
  return (
    <Field label={label} full>
      <span className="isian-tombol">
        <input value={sandi} readOnly autoComplete="off" spellCheck={false} className="mono" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn soft sm" onClick={salin}>
          {tersalin ? "Tersalin" : "Salin"}
        </button>
      </span>
    </Field>
  );
}

const RingkasAkun = ({ u }: { u: TPengguna }) => (
  <div className="full ringkas">
    <div><span>Nama</span><b>{u.nama}</b></div>
    <div><span>Email</span><b>{u.email}</b></div>
  </div>
);

/**
 * Administrator mengubah kata sandi pengguna lain secara langsung: diketik sendiri atau acak.
 * Sandi disimpan terenkripsi sehingga bisa dilihat lagi lewat ikon mata. Bila "wajib ganti" dicentang,
 * pengguna harus membuat kata sandi baru saat masuk — kata sandi barunya juga tersimpan dan bisa dilihat.
 */
function AturUlangSandi({ u, onClose }: { u: TPengguna; onClose: () => void }) {
  const { aturUlangSandi, toast } = useStore();
  const [sandi, setSandi] = useState(buatSandiSementara);
  const [wajibGanti, setWajibGanti] = useState(false);
  const [hasil, setHasil] = useState<{ sandi: string; tersimpan: boolean } | null>(null);

  const simpan = async () => {
    const salah = cekSandi(sandi);
    if (salah) return toast(salah);
    const h = await aturUlangSandi(u.id, { sandi, wajibGanti });
    if (h) setHasil(h);
  };

  if (hasil) {
    return (
      <Modal
        title="Kata Sandi Diubah"
        description={
          wajibGanti
            ? `Serahkan kata sandi ini langsung kepada ${u.nama}. Saat masuk, ${u.nama} wajib membuat kata sandi baru; kata sandi baru itu juga bisa Anda lihat lewat ikon mata.`
            : `${u.nama} sekarang masuk dengan kata sandi ini. Serahkan langsung (jangan lewat grup chat).`
        }
        submitLabel="Selesai"
        onSubmit={onClose}
        onClose={onClose}
        jaga
      >
        <RingkasAkun u={u} />
        <TampilSandi label="Kata sandi baru" sandi={hasil.sandi} />
        <p className="hint">
          {hasil.tersimpan
            ? "Kata sandi ini bisa Anda lihat lagi kapan saja lewat ikon mata di tabel pengguna."
            : "Catatan: salinan kata sandi gagal disimpan, jadi tidak bisa dilihat lagi nanti. Catat sekarang."}
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Ubah Kata Sandi"
      description={`Kata sandi lama ${u.nama} langsung tidak berlaku. Ketik kata sandi baru atau pakai yang acak. ${ATURAN_SANDI}`}
      submitLabel="Simpan Kata Sandi"
      onSubmit={simpan}
      onClose={onClose}
      bahaya
    >
      <RingkasAkun u={u} />
      <Field label="Kata sandi baru" full>
        <span className="isian-tombol">
          <input value={sandi} onChange={(e) => setSandi(e.target.value)} autoComplete="off" spellCheck={false} className="mono" />
          <button type="button" className="btn soft sm" onClick={() => setSandi(buatSandiSementara())}>
            Acak
          </button>
        </span>
      </Field>
      <label className="full cek-baris">
        <input type="checkbox" checked={wajibGanti} onChange={(e) => setWajibGanti(e.target.checked)} />
        Wajib membuat kata sandi baru saat masuk berikutnya
      </label>
      <p className="hint">
        {wajibGanti
          ? "Pengguna membuat kata sandi barunya sendiri saat masuk; kata sandi baru itu tetap bisa Anda lihat dan ubah."
          : "Pengguna memakai kata sandi ini sampai ia atau Administrator menggantinya. Anda bisa melihatnya lagi kapan saja."}
      </p>
    </Modal>
  );
}

/** Administrator melihat kata sandi terbaru pengguna (setiap kali dilihat tercatat di Riwayat Aktivitas) */
function LihatSandi({ u, onClose, onUbah }: { u: TPengguna; onClose: () => void; onUbah: () => void }) {
  const { lihatSandi } = useStore();
  const [hasil, setHasil] = useState<Awaited<ReturnType<typeof lihatSandi>> | null>(null);
  const diminta = useRef(false);

  useEffect(() => {
    if (diminta.current) return; // cegah permintaan ganda (React Strict Mode) → riwayat tercatat sekali
    diminta.current = true;
    lihatSandi(u.id).then(setHasil);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [u.id]);

  return (
    <Modal
      title="Lihat Kata Sandi"
      description="Kata sandi terbaru pengguna ini. Setiap kali dilihat tercatat di Riwayat Aktivitas."
      submitLabel="Ubah Kata Sandi"
      onSubmit={onUbah}
      onClose={onClose}
      nonaktif={hasil === null}
    >
      <RingkasAkun u={u} />
      {hasil === null && <p className="hint">Memuat…</p>}
      {hasil?.ok === false && <p className="hint">{hasil.pesan}</p>}
      {hasil?.ok && (
        <>
          <TampilSandi label="Kata sandi" sandi={hasil.sandi} />
          {hasil.diaturPada && (
            <p className="hint">
              {hasil.olehPengguna ? "Dibuat sendiri oleh pengguna" : "Diatur Administrator"} · {tanggalJam(hasil.diaturPada)}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
