"use client";

/**
 * Validasi tahap akhir Kwitansi & Kontrak — dipakai bersama kedua modul.
 *
 * Dokumen boleh dikerjakan Operator Pengadaan atau PPK / Pejabat Pengadaan sendiri. Setelah lengkap, Pejabat Pengadaan dan PPK
 * paket itu mencentangnya (satu per satu atau semua) lalu Validasi; setelah keduanya, paket masuk menu Validasi.
 * Yang keliru dikembalikan dengan catatan dan harus disimpan ulang sebelum bisa divalidasi. Database memeriksa ulang semuanya.
 */
import { useState } from "react";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { Field, Modal } from "@/components/ui";
import { TandaPerubahan, TombolPerubahan } from "@/components/Perubahan";
import { TUJUAN_VALIDASI, type Dana } from "@/lib/data";
import { rupiah, tanggalJam } from "@/lib/format";
import { NAMA_BAGIAN, belumTervalidasi, nilaiPaket, sebutBagian, sisaValidasi, validasiSaya } from "@/lib/pengadaan";
import type { BagianValidasi, Kegiatan, Paket } from "@/lib/types";

/** Keterangan di kolom Tahap: apa yang ditunggu paket yang dokumennya sudah lengkap */
export function StatusValidasi({ p }: { p: Paket }) {
  const kembali = p.validasi?.kembali;
  if (kembali)
    return (
      <span className="status-rekap validasi-kembali" title={kembali.catatan}>
        Dikembalikan {kembali.peran}: {kembali.catatan}
      </span>
    );
  return <span className="status-rekap validasi-tunggu">Menunggu validasi {sebutBagian(sisaValidasi(p))}</span>;
}

/** Catatan perbaikan di atas rincian paket; tetap tampil selama operator mundur ke tahap sebelumnya */
export function CatatanKembali({ p }: { p: Paket }) {
  const { infoPengguna } = useStore();
  const k = p.validasi?.kembali;
  if (!k || p.pengajuanId) return null;
  return (
    <p className="peringatan-data" role="status">
      <Icon name="undo" />
      <span>
        <b>Perlu diperbaiki:</b> {k.catatan}{" "}
        <small>
          ({k.peran} · {infoPengguna(k.oleh).nama}, {tanggalJam(k.pada)})
        </small>
      </span>
    </p>
  );
}

/* ---------- Mengubah tahap yang sudah tersimpan (sejak v103) ---------- */
/** semua dokumennya sudah tersimpan, tinggal divalidasi */
const lengkap = (p: Paket) => p.tahap >= (p.alur === "Kontrak" ? 7 : 4);

/** Tulisan tombol simpan saat mengubah tahap yang sudah tersimpan */
export const labelUbah = (p: Paket) => (p.validasi?.kembali && lengkap(p) ? "Simpan & Ajukan Ulang" : "Simpan Perubahan");

/** Pemberitahuan setelah satu tahap diubah; `ikut` = isian tahap lain yang menyesuaikan */
export const pesanDiubah = (p: Paket, r: { paket: Paket; ikut: string }, apa: string) =>
  p.validasi?.kembali && lengkap(r.paket) && !r.paket.validasi?.kembali
    ? `${p.id}: diajukan ulang${r.ikut} · menunggu validasi ${sebutBagian(sisaValidasi(r.paket))}`
    : `${p.id}: ${apa} diperbarui${r.ikut}`;

/** Akibat mengubah satu tahap, di dalam formnya; hanya tampil bila ada tahap sesudahnya atau dokumennya sudah lengkap */
export function CatatanUbah({ p, harga }: { p: Paket; /** harga tahap berikutnya yang ikut berubah */ harga?: string }) {
  if (!lengkap(p) && !harga) return null;
  return (
    <p className="full peringatan-isian netral">
      {harga && `${harga} yang tadinya sama ikut berubah; yang berbeda tetap. `}
      {lengkap(p) && "Dokumen lain tidak perlu dibatalkan. Setelah disimpan, paket ini divalidasi ulang oleh Pejabat Pengadaan dan PPK."}
    </p>
  );
}

/** Di bawah tahap akhir paket yang sudah divalidasi: dokumennya terkunci, hanya terbuka lewat pengajuan perubahan */
export function CatatanTerkunci({ p, k }: { p: Paket; k?: Kegiatan }) {
  if (!p.pengajuanId) return null;
  return (
    <div className="tahap-tunggu terkunci">
      <span>Sudah divalidasi, jadi dokumennya terkunci. Bila ada yang harus diubah, ajukan perubahan; tahapnya dibuka satu per satu dari yang terakhir.</span>
      {k && <TandaPerubahan k={k} />}
      {k && <TombolPerubahan k={k} teks />}
    </div>
  );
}

/* ---------- Ceklist di tabel ---------- */
/** Centang untuk baris yang tampil dan bisa divalidasi pengguna ini; pindah tabel atau saringan tidak ikut membawa centang tersembunyi */
export function useCentangValidasi(baris: Paket[]) {
  const { penggunaAktif, boleh } = useStore();
  const [dipilih, setDipilih] = useState<string[]>([]);
  const siap = boleh("pengadaan.validasi") ? baris.filter((p) => validasiSaya(p, penggunaAktif).length > 0) : [];
  const terpilih = siap.filter((p) => dipilih.includes(p.id));
  return {
    siap,
    terpilih,
    bisa: (p: Paket) => siap.some((x) => x.id === p.id),
    ada: (p: Paket) => terpilih.some((x) => x.id === p.id),
    ubah: (p: Paket) => setDipilih((xs) => (xs.includes(p.id) ? xs.filter((x) => x !== p.id) : [...xs, p.id])),
    semua: () => setDipilih(siap.map((p) => p.id)),
    kosongkan: () => setDipilih([]),
  };
}
type Centang = ReturnType<typeof useCentangValidasi>;

export function KepalaCentang({ c }: { c: Centang }) {
  const semua = c.siap.length > 0 && c.terpilih.length === c.siap.length;
  return (
    <th className="pick">
      <input
        type="checkbox"
        aria-label="Pilih semua paket yang menunggu validasi Anda"
        checked={semua}
        ref={(el) => {
          if (el) el.indeterminate = !semua && c.terpilih.length > 0;
        }}
        onChange={semua ? c.kosongkan : c.semua}
      />
    </th>
  );
}

export function SelCentang({ c, p }: { c: Centang; p: Paket }) {
  return (
    <td className="pick">
      {c.bisa(p) && <input type="checkbox" checked={c.ada(p)} onChange={() => c.ubah(p)} aria-label={`Pilih ${p.id} ${p.pekerjaan} untuk divalidasi`} />}
    </td>
  );
}

/** Bar di bawah tabel; hanya tampil bila ada paket yang menunggu validasi pengguna ini */
export function BarValidasi({ c, dana, satuan }: { c: Centang; dana: Dana; satuan: string }) {
  const [isi, setIsi] = useState<Paket[] | null>(null);
  const n = c.terpilih.length;
  return (
    <>
      {c.siap.length > 0 && (
        <div className={`pickbar ${n ? "aktif" : ""}`}>
          <div>
            <b>{n ? `${n} ${satuan} ${dana} dipilih` : `${c.siap.length} ${satuan} ${dana} menunggu validasi Anda`}</b>
            <span className="num">{n ? rupiah(c.terpilih.reduce((s, p) => s + nilaiPaket(p), 0)) : "Periksa dokumennya, centang, lalu klik Validasi"}</span>
          </div>
          <div className="tbar">
            {n > 0 ? (
              <button type="button" className="btn soft sm" onClick={c.kosongkan}>
                Batal pilih
              </button>
            ) : (
              <button type="button" className="btn soft sm" onClick={c.semua}>
                Pilih semua ({c.siap.length})
              </button>
            )}
            <button type="button" className="btn acc sm" disabled={!n} onClick={() => setIsi(c.terpilih)}>
              <Icon name="check" />
              Validasi
            </button>
          </div>
        </div>
      )}
      {isi && (
        <KonfirmasiValidasi
          isi={isi}
          onClose={() => setIsi(null)}
          onSelesai={() => {
            setIsi(null);
            c.kosongkan();
          }}
        />
      )}
    </>
  );
}

function KonfirmasiValidasi({ isi, onClose, onSelesai }: { isi: Paket[]; onClose: () => void; onSelesai: () => void }) {
  const { penggunaAktif, validasiPaket, toast } = useStore();
  const admin = penggunaAktif.peran === "Administrator";
  /** yang masih ditunggu sesudah pengguna ini memvalidasi; kosong = langsung masuk menu Validasi */
  const sesudah = (p: Paket): BagianValidasi[] => sisaValidasi(p).filter((b) => !validasiSaya(p, penggunaAktif).includes(b));
  return (
    <Modal
      title={isi.length === 1 ? `Validasi ${isi[0].id}?` : `Validasi ${isi.length} paket?`}
      description={`Pastikan isi dokumennya sudah benar. Setelah divalidasi Pejabat Pengadaan dan PPK, paket masuk ${TUJUAN_VALIDASI}.${admin ? " Sebagai Administrator, Anda memvalidasi semua bagian yang tersisa." : ""}`}
      submitLabel="Ya, dokumennya benar"
      onSubmit={async () => {
        const r = await validasiPaket(isi.map((p) => p.id));
        if (!r) return;
        const tunggu = r.paket.length - r.masuk;
        toast([r.masuk > 0 && `${r.masuk} paket masuk ${TUJUAN_VALIDASI}`, tunggu > 0 && `${tunggu} paket divalidasi, menunggu ${sebutBagian(sisaValidasi(r.paket.find((p) => !p.pengajuanId)!))}`].filter(Boolean).join(" · "));
        onSelesai();
      }}
      onClose={onClose}
    >
      <div className="full ringkas daftar-validasi">
        {isi.map((p) => (
          <div key={p.id}>
            <span>
              <b>{p.pekerjaan}</b>
              <small>
                <span className="mono">{p.id}</span> · {sesudah(p).length ? `lalu menunggu ${sebutBagian(sesudah(p))}` : `langsung masuk ${TUJUAN_VALIDASI}`}
              </small>
            </span>
            <b className="num">{rupiah(nilaiPaket(p))}</b>
          </div>
        ))}
        {isi.length > 1 && (
          <div className="total">
            <span>Total {isi.length} paket</span>
            <b>{rupiah(isi.reduce((s, p) => s + nilaiPaket(p), 0))}</b>
          </div>
        )}
      </div>
    </Modal>
  );
}

function FormKembalikan({ p, onClose }: { p: Paket; onClose: () => void }) {
  const { kembalikanPaket, toast } = useStore();
  const [catatan, setCatatan] = useState("");
  return (
    <Modal
      title={`Kembalikan ${p.id}?`}
      description="Dokumen dikembalikan untuk diperbaiki. Validasi yang sudah ada gugur, dan paket harus divalidasi lagi setelah disimpan ulang."
      submitLabel="Kembalikan"
      bahaya
      onSubmit={async () => {
        if (catatan.trim().length < 5) return toast("Tuliskan apa yang harus diperbaiki (minimal 5 karakter)");
        if (!(await kembalikanPaket(p.id, catatan))) return;
        toast(`${p.id} dikembalikan untuk diperbaiki`);
        onClose();
      }}
      onClose={onClose}
    >
      <Field label="Yang harus diperbaiki" full>
        <textarea rows={3} maxLength={500} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. Tanggal BAST belum sesuai" />
      </Field>
    </Modal>
  );
}

/* ---------- Langkah terakhir di rincian paket ---------- */
export function LangkahValidasi({ no, p }: { no: number; p: Paket }) {
  const { penggunaAktif, boleh, infoPengguna } = useStore();
  const [form, setForm] = useState<"validasi" | "kembali" | null>(null);
  const tunggu = belumTervalidasi(p);
  const saya = boleh("pengadaan.validasi") ? validasiSaya(p, penggunaAktif) : [];
  // pejabat yang sudah memvalidasi pun masih bisa mengembalikan selama paket belum masuk menu Validasi
  const bisaKembali = boleh("pengadaan.validasi") && tunggu && !p.validasi?.kembali && (penggunaAktif.peran === "Administrator" || p.ppkId === penggunaAktif.id || p.ppId === penggunaAktif.id);
  const status = p.pengajuanId ? "selesai" : tunggu ? "berjalan" : "belum";
  const baris = (b: BagianValidasi, id?: string) => {
    const v = p.validasi?.[b];
    return (
      <div>
        <dt>{NAMA_BAGIAN[b]}</dt>
        <dd>
          {v ? (
            <>
              <b className="validasi-ya">Sudah divalidasi</b> · {infoPengguna(v.oleh).nama}, {tanggalJam(v.pada)}
            </>
          ) : (
            <>Menunggu {id ? infoPengguna(id).nama : ""}</>
          )}
        </dd>
      </div>
    );
  };
  return (
    <li className={`langkah ${status}`}>
      <span className="langkah-no" aria-hidden="true">
        {status === "selesai" ? <Icon name="check" /> : no}
      </span>
      <div className="langkah-isi">
        <div className="langkah-kepala">
          <b>Validasi</b>
          <small>Pejabat Pengadaan &amp; PPK</small>
          <span className="sr">{status === "selesai" ? "selesai" : status === "berjalan" ? "tahap berikutnya" : "belum"}</span>
        </div>
        {p.pengajuanId && !p.validasi?.ppk ? (
          <p className="tahap-tunggu">Dokumen belanjanya terbit sebelum ada aturan validasi.</p>
        ) : p.validasi?.kembali ? (
          <p className="tahap-tunggu">Dikembalikan {p.validasi.kembali.peran}. Divalidasi lagi setelah dokumennya diperbaiki dan disimpan ulang.</p>
        ) : p.pengajuanId || tunggu ? (
          <dl className="rinci">
            {baris("pp", p.ppId)}
            {baris("ppk", p.ppkId)}
          </dl>
        ) : (
          <p className="tahap-tunggu">Setelah dokumennya lengkap, Pejabat Pengadaan dan PPK memeriksa lalu memvalidasi; paket kemudian masuk {TUJUAN_VALIDASI}.</p>
        )}
        {(saya.length > 0 || bisaKembali) && (
          <div className="tahap-aksi">
            {saya.length > 0 && (
              <button type="button" className="btn acc sm" onClick={() => setForm("validasi")}>
                <Icon name="check" />
                Validasi
              </button>
            )}
            {bisaKembali && (
              <button type="button" className="btn danger sm" onClick={() => setForm("kembali")}>
                Kembalikan
              </button>
            )}
          </div>
        )}
      </div>
      {form === "validasi" && <KonfirmasiValidasi isi={[p]} onClose={() => setForm(null)} onSelesai={() => setForm(null)} />}
      {form === "kembali" && <FormKembalikan p={p} onClose={() => setForm(null)} />}
    </li>
  );
}
