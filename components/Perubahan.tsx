"use client";

/**
 * Pengajuan perubahan (aturannya di lib/perubahan.ts), dipakai menu Belanja, Validasi, Pajak, Pencairan, dan Pengesahan:
 *   TombolPerubahan : ikon di baris kegiatan yang sudah maju → jendela alasan beserta jalur mundurnya
 *   TandaPerubahan  : keterangan di baris selama perubahannya berjalan
 *   TabelPerubahan  : pengajuan yang menunggu tindakan di menu itu (buka tahap, tolak, perbaiki)
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import FormBelanja, { KonfirmasiHapus } from "@/components/FormBelanja";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { Badge, BadgeDana, Field, Modal, Paginasi, Status, useHalaman } from "@/components/ui";
import { adalahLangsung, diTahun, infoJenisDokumen } from "@/lib/data";
import { rupiah, tanggalJam } from "@/lib/format";
import { PEMBUKA, bisaAjukan, caraTutup, jalurMundur, pemegangTahap, sebutTahap, tahapTerakhir } from "@/lib/perubahan";
import type { Kegiatan, TahapAlur } from "@/lib/types";

/** Hak pengguna ini atas pengajuan perubahan satu kegiatan */
export function useHakPerubahan() {
  // tahun yang sudah lewat: tidak ada yang bisa diajukan, dibuka, atau ditutup
  const { penggunaAktif: u, boleh, paket, tahunTerkunci } = useStore();
  const paketnya = (k: Kegiatan) => (k.paketId ? paket.find((p) => p.id === k.paketId) : undefined);
  return {
    ajukan: (k: Kegiatan) => !tahunTerkunci && bisaAjukan(k, u, boleh, paketnya(k)),
    buka: (k: Kegiatan) => !tahunTerkunci && k.perubahan?.status === "Berjalan" && pemegangTahap(k, tahapTerakhir(k), u, boleh, paketnya(k)),
    tutup: (k: Kegiatan) => (tahunTerkunci ? null : caraTutup(k, u, boleh, paketnya(k))),
  };
}

/** Pengesahan → Pencairan → Pajak → Validasi Dokumen → Belanja; yang sudah dibuka bertanda centang, yang ditunggu ditebalkan */
function Jalur({ k, dari }: { k: Kegiatan; dari?: TahapAlur }) {
  const dibuka = new Set((k.perubahan?.langkah ?? []).map((x) => x.tahap));
  const kini = k.perubahan ? tahapTerakhir(k) : undefined;
  return (
    <ol className="jalur-mundur">
      {jalurMundur(k, dari ?? k.perubahan?.dari).map((t) => (
        <li key={t} className={dibuka.has(t) ? "lewat" : t === kini ? "kini" : undefined}>
          {dibuka.has(t) && <Icon name="check" />}
          {sebutTahap(t)}
        </li>
      ))}
    </ol>
  );
}

export function TandaPerubahan({ k }: { k: Kegiatan }) {
  if (!k.perubahan) return null;
  return (
    <span className="status-rekap tanda-perubahan" title={k.perubahan.alasan}>
      {k.perubahan.status === "Diperbaiki" ? "Dibuka untuk diperbaiki" : `Perubahan diajukan, menunggu dibuka di ${sebutTahap(tahapTerakhir(k))}`}
    </span>
  );
}

export function TombolPerubahan({ k, teks = false }: { k: Kegiatan; /** tombol bertulisan (di rincian paket), bukan ikon di baris tabel */ teks?: boolean }) {
  const hak = useHakPerubahan();
  const [buka, setBuka] = useState(false);
  if (!hak.ajukan(k)) return null;
  return (
    <>
      <button type="button" className={teks ? "btn soft sm" : "ib-aksi"} aria-label={`Ajukan perubahan ${k.id}`} title={`Ajukan perubahan ${k.id}`} onClick={() => setBuka(true)}>
        <Icon name="undo" />
        {teks && "Ajukan perubahan"}
      </button>
      {buka && <FormAjukan k={k} onClose={() => setBuka(false)} />}
    </>
  );
}

export function FormAjukan({ k, tidakSesuai = false, onClose }: { k: Kegiatan; /** diajukan pemeriksa di menu Validasi karena dokumen aslinya berbeda */ tidakSesuai?: boolean; onClose: () => void }) {
  const { ajukanPerubahan, infoPengguna, toast } = useStore();
  const [alasan, setAlasan] = useState("");
  const tahap = tahapTerakhir(k);
  // Tombolnya berada di dalam sel tabel: jendelanya digambar di luar tabel agar tidak ikut gaya & lapisan selnya
  return createPortal(
    <div onClick={(e) => e.stopPropagation()}>
      <Modal
        title={tidakSesuai ? `Kembalikan ${k.id}?` : `Ajukan perubahan ${k.id}?`}
        description={
          tahap === "Belanja"
            ? `Kegiatan ini dikembalikan ke ${infoPengguna(k.dibuatOleh).nama} (pencatatnya) untuk diperbaiki.`
            : tidakSesuai
              ? "Dokumen aslinya tidak sesuai. PPK atau Pejabat Pengadaan membuka validasinya, lalu dokumennya diperbaiki di Belanja dan divalidasi ulang."
              : "Tahapnya dibuka satu per satu dari yang terakhir oleh petugasnya. Setelah diperbaiki, kegiatan ini maju lagi lewat semua tahap."
        }
        submitLabel={tidakSesuai ? "Kembalikan" : "Ajukan perubahan"}
        onSubmit={async () => {
          if (alasan.trim().length < 5) return toast("Tuliskan apa yang harus diubah (minimal 5 karakter)");
          const h = await ajukanPerubahan(k.id, alasan);
          if (!h) return;
          toast(tahap === "Belanja" ? `${k.id} dikembalikan ke pencatatnya` : `Perubahan ${k.id} diajukan, menunggu tahap ${sebutTahap(tahap)} dibuka`);
          onClose();
        }}
        onClose={onClose}
      >
        <div className="full ringkas">
          <div>
            <span>{k.uraian}</span>
            <b className="num">{rupiah(k.nilai)}</b>
          </div>
        </div>
        {jalurMundur(k, tahap).length > 1 && (
          <div className="full">
            <Jalur k={k} dari={tahap} />
          </div>
        )}
        <Field label={tidakSesuai ? "Yang tidak sesuai" : "Yang harus diubah"} full>
          <textarea rows={3} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder={tidakSesuai ? "mis. Kwitansi asli belum bertanda tangan, nilainya berbeda" : "mis. Nilai honor keliru, seharusnya untuk 2 orang"} />
        </Field>
      </Modal>
    </div>,
    document.body
  );
}

type Tindakan = { k: Kegiatan; jenis: "buka" | "tutup" | "ubah" | "hapus" };

/** Pengajuan yang sedang berada di salah satu `tahap`; tidak tampil bila kosong */
export function TabelPerubahan({ tahap, pantau = false }: { tahap: TahapAlur[]; /** hanya dilihat, tanpa tombol (hanyaPantau di lib/akses.ts) */ pantau?: boolean }) {
  const { kegiatan, tahunAktif: tahun, infoPengguna, izinUbah } = useStore();
  const hak = useHakPerubahan();
  const [aksi, setAksi] = useState<Tindakan | null>(null);
  const baris = kegiatan
    .filter((k) => k.perubahan && tahap.includes(tahapTerakhir(k)) && diTahun(k.tanggal, tahun))
    .sort((a, b) => a.perubahan!.pada.localeCompare(b.perubahan!.pada));
  const hal = useHalaman(baris, `${tahun}`);
  const selesai = () => setAksi(null);
  if (baris.length === 0 && !aksi) return null;
  return (
    <section className="panel ada-paginasi panel-perubahan" ref={hal.ref} aria-label="Pengajuan perubahan">
      <div className="ph">
        <div>
          <h3>Pengajuan Perubahan</h3>
          <p className="sub">{baris.length} kegiatan. Tahapnya dibuka satu per satu dari yang terakhir sampai kembali ke Belanja.</p>
        </div>
      </div>
      <div className="tw stack">
        <table className="tabel-perubahan">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Yang Harus Diubah</th>
              <th>Tahap yang Dibuka</th>
              <th className="r">Nilai</th>
              <th className="th-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {hal.tampil.map((k) => {
              const t = tahapTerakhir(k);
              const tutup = pantau ? null : hak.tutup(k);
              const ubah = !pantau && k.perubahan!.status === "Diperbaiki" && izinUbah(k).boleh;
              return (
                <tr key={k.id}>
                  <td className="main">
                    <div className="act">
                      <span className="ai">
                        <Icon name={infoJenisDokumen(k.jenisDokumen).ikon} />
                      </span>
                      <div>
                        {k.uraian}
                        <span className="mak-keg">
                          <Badge tone={infoJenisDokumen(k.jenisDokumen).tone}>{k.jenisDokumen}</Badge> <BadgeDana dana={k.dana} /> {k.id}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td data-label="Yang Harus Diubah">
                    {k.perubahan!.alasan}
                    <small className="sub-ref">
                      {infoPengguna(k.perubahan!.oleh).nama}, {tanggalJam(k.perubahan!.pada)}
                    </small>
                  </td>
                  <td data-label="Tahap yang Dibuka">
                    <Jalur k={k} />
                    {k.perubahan!.status === "Diperbaiki" ? <Status tone="b">Menunggu diperbaiki {infoPengguna(k.dibuatOleh).nama}</Status> : t !== "Belanja" && <Status tone="w">Menunggu {PEMBUKA[t].oleh}</Status>}
                  </td>
                  <td className="r num" data-label="Nilai">
                    <b>{rupiah(k.nilai)}</b>
                  </td>
                  <td className="full sel-aksi">
                    <div className="aksi-baris">
                      {!pantau && hak.buka(k) && (
                        <button type="button" className="btn acc sm" aria-label={`Buka tahap ${sebutTahap(t)} ${k.id}`} onClick={() => setAksi({ k, jenis: "buka" })}>
                          Buka tahap {sebutTahap(t)}
                        </button>
                      )}
                      {ubah && (
                        <button type="button" className="btn acc sm" aria-label={`Perbaiki ${k.id}`} onClick={() => setAksi({ k, jenis: "ubah" })}>
                          Perbaiki
                        </button>
                      )}
                      {tutup && (
                        <button type="button" className="btn soft sm" aria-label={`${tutup} perubahan ${k.id}`} onClick={() => setAksi({ k, jenis: "tutup" })}>
                          {tutup === "Selesai" ? "Tidak jadi diubah" : tutup}
                        </button>
                      )}
                      {ubah && (
                        <div className="ikon-aksi">
                          <button type="button" className="ib-aksi bahaya" aria-label={`Hapus ${k.id}`} title={`Hapus ${k.id}`} onClick={() => setAksi({ k, jenis: "hapus" })}>
                            <Icon name="trash" />
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={baris.length} ukuran={hal.ukuran} satuan="kegiatan" onPindah={hal.pindah} />
      {aksi?.jenis === "buka" && <KonfirmasiBuka k={aksi.k} onClose={selesai} />}
      {aksi?.jenis === "tutup" && <FormTutup k={aksi.k} cara={hak.tutup(aksi.k) ?? "Hentikan"} onClose={selesai} />}
      {aksi?.jenis === "ubah" && <FormBelanja awal={aksi.k} langsung={adalahLangsung(aksi.k.jenisDokumen)} onClose={selesai} onSaved={selesai} />}
      {aksi?.jenis === "hapus" && <KonfirmasiHapus k={aksi.k} onClose={selesai} />}
    </section>
  );
}

/** Akibat membuka tiap tahap, dibaca sebelum menekan tombolnya */
const akibat = (k: Kegiatan, t: TahapAlur): string => {
  switch (t) {
    case "Pengesahan":
      return `Kegiatan ini dikeluarkan dari ${k.pengesahan!.nomor}; jumlah dan total rekapnya dihitung ulang.${k.dana === "RM" ? " Rekap pencairan otomatisnya ikut menyesuaikan." : ""}`;
    case "Pencairan":
      return `Kegiatan ini dikeluarkan dari ${k.pencairan!.nomor}; jumlah dan total rekapnya dihitung ulang.`;
    case "Pajak":
      return `Validasi pajaknya dicabut. Pajaknya dihitung dan divalidasi lagi setelah kegiatannya diperbaiki.${
        k.bayarPajak ? ` Pajaknya sudah ditandai dibayar (${k.bayarPajak.nomor}); tanda itu ikut dilepas dan harus dibayar lagi di Rekap Pajak.` : ""
      }`;
    case "Validasi Dokumen":
      return "Validasi dokumen aslinya dicabut dan dokumennya dikembalikan. Setelah diperbaiki, dokumen aslinya disetor dan dicocokkan lagi.";
    default:
      return `Validasi PPK dan Pejabat Pengadaan dicabut dan ${k.id} ditarik. Paketnya kembali ke Belanja untuk diperbaiki, lalu divalidasi ulang.`;
  }
};

function KonfirmasiBuka({ k, onClose }: { k: Kegiatan; onClose: () => void }) {
  const { bukaPerubahan, toast } = useStore();
  const [t] = useState(() => tahapTerakhir(k));
  return (
    <Modal
      title={`Buka tahap ${sebutTahap(t)} untuk ${k.id}?`}
      description={akibat(k, t)}
      submitLabel={`Buka tahap ${sebutTahap(t)}`}
      onSubmit={async () => {
        const r = await bukaPerubahan(k.id, t);
        if (!r) return;
        const lalu = r.kegiatan ? tahapTerakhir(r.kegiatan) : "Belanja";
        toast(`Tahap ${sebutTahap(t)} ${k.id} dibuka, ${lalu === "Belanja" ? "sekarang diperbaiki di menu Belanja" : `lalu menunggu tahap ${sebutTahap(lalu)}`}`);
        onClose();
      }}
      onClose={onClose}
    >
      <div className="full ringkas">
        <div>
          <span>{k.uraian}</span>
          <b className="num">{rupiah(k.nilai)}</b>
        </div>
        <div>
          <span>Yang harus diubah</span>
          <b>{k.perubahan?.alasan}</b>
        </div>
      </div>
      <div className="full">
        <Jalur k={k} />
      </div>
    </Modal>
  );
}

function FormTutup({ k, cara, onClose }: { k: Kegiatan; cara: "Hentikan" | "Selesai" | "Tolak"; onClose: () => void }) {
  const { tutupPerubahan, toast } = useStore();
  const [alasan, setAlasan] = useState("");
  const maju = k.perubahan?.langkah.length ? " Tahap yang sudah dibuka harus dikerjakan lagi." : "";
  return (
    <Modal
      title={cara === "Tolak" ? `Tolak perubahan ${k.id}?` : cara === "Selesai" ? `${k.id} tidak jadi diubah?` : `Hentikan perubahan ${k.id}?`}
      description={`Kegiatan ini berjalan lagi dari tahapnya sekarang tanpa ada yang diubah.${maju}`}
      submitLabel={cara === "Tolak" ? "Tolak" : cara === "Selesai" ? "Tidak jadi diubah" : "Hentikan"}
      bahaya={cara === "Tolak"}
      onSubmit={async () => {
        if (alasan.trim().length < 5) return toast("Tuliskan alasannya (minimal 5 karakter)");
        if (!(await tutupPerubahan(k.id, alasan))) return;
        toast(`Perubahan ${k.id} ${cara === "Tolak" ? "ditolak" : "dihentikan"}`);
        onClose();
      }}
      onClose={onClose}
    >
      <Field label="Alasan" full>
        <textarea rows={2} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. Setelah dicek, nilainya sudah benar" />
      </Field>
    </Modal>
  );
}
