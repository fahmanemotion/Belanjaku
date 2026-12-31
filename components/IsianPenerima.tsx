"use client";

/**
 * Penerima honorarium, gaji, remunerasi & perjadin di formulir catat / ubah (components/FormBelanja.tsx).
 * Orangnya dipilih per nama dari Referensi → Nominatif Pegawai dan Narasumber; jumlah per orang boleh dirinci:
 *   semua jumlah diisi  → nilai dokumen = jumlahnya
 *   semua dikosongkan   → nilai dokumen ditulis sendiri, rinciannya tetap di lampiran
 *   sebagian saja       → belum bisa disimpan
 * Honorarium, gaji & remunerasi hanya untuk pegawai, Honor Narsum hanya untuk narasumber, perjadin boleh keduanya (v135).
 * Database memeriksa hal yang sama (app.periksa_penerima).
 */
import { useMemo } from "react";
import Combobox, { type OpsiCombo } from "@/components/Combobox";
import Icon from "@/components/Icon";
import { useStore } from "@/components/StoreProvider";
import { InputRupiah, Paginasi, useHalaman } from "@/components/ui";
import { STATUS_PEGAWAI, bolehNarasumber, bolehPegawai } from "@/lib/data";
import { rupiah } from "@/lib/format";
import type { RefPenerima, Referensi } from "@/lib/types";

/** Orang yang dipilih: id → jumlah (digit; "" = belum diisi) */
export type PilihanPenerima = Record<string, string>;

/** Penerima yang berlaku untuk jenis dokumen itu, urut pegawai lalu narasumber menurut nama, beserta hitungan jumlahnya */
export function hitungPenerima(pilihan: PilihanPenerima, jenis: string, ref: Referensi) {
  const orang = [...(bolehPegawai(jenis) ? ref.pegawai : []), ...(bolehNarasumber(jenis) ? ref.narasumber : [])].filter((o) => o.id in pilihan);
  // satu orang: jumlahnya sama dengan nilai dokumen, jadi tidak perlu dirinci
  const terisi = orang.length > 1 ? orang.filter((o) => pilihan[o.id]).length : 0;
  return { orang, terisi, dirinci: terisi > 0, total: terisi ? orang.reduce((s, o) => s + Number(pilihan[o.id] || 0), 0) : 0 };
}

/** Keterangan di bawah nama; NIP membedakan dua orang yang namanya sama */
const ketOrang = (o: RefPenerima) => [o.nip && `NIP ${o.nip}`, o.golongan, o.jabatan, o.instansi].filter(Boolean).join(" · ");

export default function IsianPenerima({ jenis, pilihan, awal, onChange }: { jenis: string; pilihan: PilihanPenerima; /** penerima yang sudah tersimpan di dokumen ini (boleh tetap dipakai walau sudah tidak aktif) */ awal: PilihanPenerima; onChange: (p: PilihanPenerima) => void }) {
  const { referensi } = useStore();
  const denganPegawai = bolehPegawai(jenis);
  const denganNarasumber = bolehNarasumber(jenis);
  const { orang, terisi, dirinci, total } = useMemo(() => hitungPenerima(pilihan, jenis, referensi), [pilihan, jenis, referensi]);
  const hal = useHalaman(orang);
  /** pilihan dari daftar yang tidak dipakai jenis dokumen ini (jenisnya diganti setelah memilih) */
  const pegawaiDitinggal = denganPegawai ? 0 : referensi.pegawai.filter((o) => o.id in pilihan).length;
  const narsumDitinggal = denganNarasumber ? 0 : referensi.narasumber.filter((o) => o.id in pilihan).length;

  const bisaDipilih = (o: RefPenerima) => o.aktif || o.id in awal;
  const opsi = (daftar: RefPenerima[]): OpsiCombo[] => {
    const banyakNama = new Map<string, number>();
    for (const o of daftar) banyakNama.set(o.nama.toLowerCase(), (banyakNama.get(o.nama.toLowerCase()) ?? 0) + 1);
    return daftar.filter(bisaDipilih).map((o) => ({
      value: o.id,
      label: o.aktif ? o.nama : `${o.nama} (tidak aktif)`,
      info: banyakNama.get(o.nama.toLowerCase())! > 1 ? o.nip : undefined,
    }));
  };
  const balik = (id: string) => {
    const baru = { ...pilihan };
    if (id in baru) delete baru[id];
    else baru[id] = "";
    onChange(baru);
  };
  const tambah = (daftar: RefPenerima[]) => onChange({ ...Object.fromEntries(daftar.map((o) => [o.id, ""])), ...pilihan });
  const kosongkan = () => onChange({});

  const pegawaiAktif = referensi.pegawai.filter((o) => o.aktif);
  /** pilih sekaligus: semua pegawai, atau per status bila statusnya lebih dari satu */
  const perStatus = STATUS_PEGAWAI.map((s) => ({ nama: s, isi: pegawaiAktif.filter((o) => o.status === s) })).filter((g) => g.isi.length > 0);
  const sekaligus = [{ nama: "Semua pegawai", isi: pegawaiAktif }, ...(perStatus.length > 1 || (perStatus[0]?.isi.length ?? 0) < pegawaiAktif.length ? perStatus : [])];
  const terpilih = (daftar: RefPenerima[]) => daftar.filter((o) => o.id in pilihan);
  const ringkas = (daftar: RefPenerima[], satuan: string) => {
    const n = terpilih(daftar);
    return n.length === 0 ? "" : n.length === 1 ? n[0].nama : `${n.length} ${satuan} dipilih`;
  };
  const pertama = orang.find((o) => pilihan[o.id]);

  return (
    <div className="full isian-penerima">
      <div className={denganPegawai && denganNarasumber ? "penerima-pilih dua" : "penerima-pilih"}>
        {denganPegawai && (
          <div className="penerima-kolom">
            <span className="kepala-isian">
              <b>Pegawai</b>
            </span>
            <Combobox
              label="Pegawai"
              value={ringkas(referensi.pegawai, "pegawai")}
              dipilih={Object.keys(pilihan)}
              onChange={balik}
              opsi={opsi(referensi.pegawai)}
              placeholder={referensi.pegawai.length ? "Pilih pegawai" : "Daftar pegawai masih kosong"}
              teksCari="Cari nama pegawai…"
              disabled={referensi.pegawai.length === 0}
            />
          </div>
        )}
        {denganNarasumber && (
          <div className="penerima-kolom">
            <span className="kepala-isian">
              <b>Narasumber</b>
            </span>
            <Combobox
              label="Narasumber"
              value={ringkas(referensi.narasumber, "narasumber")}
              dipilih={Object.keys(pilihan)}
              onChange={balik}
              opsi={opsi(referensi.narasumber)}
              placeholder={referensi.narasumber.length ? "Pilih narasumber" : "Daftar narasumber masih kosong"}
              teksCari="Cari nama narasumber…"
              disabled={referensi.narasumber.length === 0}
            />
          </div>
        )}
      </div>
      {denganPegawai && pegawaiAktif.length > 1 && (
        <div className="penerima-cepat">
          <span>Pilih sekaligus:</span>
          {sekaligus.map((g) => (
            <button key={g.nama} type="button" className="bi-aksi" onClick={() => tambah(g.isi)}>
              {g.nama} ({g.isi.length})
            </button>
          ))}
        </div>
      )}
      {denganPegawai && referensi.pegawai.length === 0 && (
        <small className="isian-catatan">
          Isi daftar pegawainya dulu di menu Referensi, tab <b>Nominatif Pegawai</b> (Tambah atau Upload Excel).
        </small>
      )}
      {denganNarasumber && referensi.narasumber.length === 0 && (
        <small className="isian-catatan">
          Isi daftar narasumbernya dulu di menu Referensi, tab <b>Narasumber</b> (Tambah).
        </small>
      )}
      {(narsumDitinggal > 0 || pegawaiDitinggal > 0) && (
        <small className="isian-catatan teks-peringatan">
          {narsumDitinggal || pegawaiDitinggal} {narsumDitinggal ? "narasumber" : "pegawai"} yang tadi dipilih tidak ikut: {jenis} hanya untuk {narsumDitinggal ? "pegawai" : "narasumber"}.
        </small>
      )}

      {orang.length > 0 && (
        <section ref={hal.ref} aria-label="Penerima yang dipilih">
          <div className="penerima-kepala">
            <b>{orang.length} penerima</b>
            {orang.length > 1 && pertama && terisi < orang.length && (
              <button type="button" className="bi-aksi" onClick={() => onChange({ ...pilihan, ...Object.fromEntries(orang.map((o) => [o.id, pilihan[o.id] || pilihan[pertama.id]])) })}>
                Isi yang kosong dengan {rupiah(Number(pilihan[pertama.id]))}
              </button>
            )}
            {dirinci && (
              <button type="button" className="bi-aksi" onClick={() => onChange({ ...pilihan, ...Object.fromEntries(orang.map((o) => [o.id, ""])) })}>
                Kosongkan jumlah
              </button>
            )}
            <button type="button" className="bi-aksi" onClick={kosongkan}>
              Hapus semua
            </button>
          </div>
          <div className="tw penerima-tabel">
            <table className="narrow">
              <thead>
                <tr>
                  <th className="r">No</th>
                  <th>Nama</th>
                  {orang.length > 1 && <th className="r">Jumlah (Rp)</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {hal.tampil.map((o, i) => (
                  <tr key={o.id}>
                    <td className="r num">{(hal.halaman - 1) * hal.ukuran + i + 1}</td>
                    <td>
                      <b>{o.nama}</b>
                      {ketOrang(o) && <small className="sub-ref">{ketOrang(o)}</small>}
                    </td>
                    {orang.length > 1 && (
                      <td className="penerima-jumlah">
                        <InputRupiah
                          value={pilihan[o.id]}
                          onChange={(v) => onChange({ ...pilihan, [o.id]: v })}
                          aria-label={`Jumlah ${o.nama}`}
                          aria-invalid={(dirinci && !pilihan[o.id]) || undefined}
                        />
                      </td>
                    )}
                    <td className="r">
                      <button type="button" className="ib-aksi bahaya" aria-label={`Keluarkan ${o.nama}`} title={`Keluarkan ${o.nama}`} onClick={() => balik(o.id)}>
                        <Icon name="trash" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {dirinci && (
                <tfoot>
                  <tr>
                    <td />
                    <td>
                      <b>Total</b>
                    </td>
                    <td className="r num">
                      <b>{rupiah(total)}</b>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {hal.jumlahHalaman > 1 && <Paginasi halaman={hal.halaman} jumlahHalaman={hal.jumlahHalaman} total={orang.length} ukuran={hal.ukuran} satuan="penerima" onPindah={hal.pindah} />}
          {orang.length > 1 && (
            <small className={`isian-catatan ${dirinci && terisi < orang.length ? "teks-peringatan" : ""}`}>
              {dirinci && terisi < orang.length
                ? `${orang.length - terisi} penerima belum diisi jumlahnya. Isi semuanya, atau kosongkan semua.`
                : "Jumlah per orang boleh dikosongkan bila rinciannya cukup di lampiran dokumen; bila diisi, nilai dokumen terjumlah sendiri."}
            </small>
          )}
        </section>
      )}
    </div>
  );
}
