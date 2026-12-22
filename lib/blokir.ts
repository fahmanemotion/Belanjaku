/**
 * BLOKIR ANGGARAN MANUAL (menu Perencanaan)
 * -----------------------------------------
 * Blokir diisi per detail (item) Kertas Kerja POK: KRO → RO → Komponen → Sub Komponen → Akun → Detail.
 * Disimpan per tahun anggaran × kode MAK × nomor item (tabel blokir_manual), jadi tetap berlaku setelah FA Detail diunggah ulang.
 * Blokir manual MENGGANTIKAN Lock Pagu FA Detail SAKTI untuk detail itu; detail lain tetap memakai Lock Pagu.
 * Rumus yang sama dipakai server (app.lock_efektif) untuk sisa anggaran saat pengesahan & validasi dokumen belanja.
 */
import type { BarisMakMentah, DataPok, ItemMentah } from "./mak";
import type { BlokirManual } from "./types";

/** Data POK dengan Lock Pagu item/MAK diganti blokir manual (hanya blokir tahun FA Detail itu & detail yang ada) */
export function terapkanBlokir(d: DataPok, blokir: BlokirManual[]): DataPok {
  const tahun = d.sumber.tahun;
  const berlaku = tahun ? blokir.filter((b) => b.tahun === tahun) : [];
  if (!berlaku.length) return d;
  const perMak = new Map<string, BlokirManual[]>();
  for (const b of berlaku) perMak.set(b.kodeMak, [...(perMak.get(b.kodeMak) ?? []), b]);

  const item = { ...d.item };
  const mak = d.mak.map((baris): BarisMakMentah => {
    const [kode, pagu, lock, realisasi] = baris;
    const bs = perMak.get(kode);
    if (!bs) return baris;
    const items = d.item[kode];
    if (!items?.length) {
      const b = bs.find((x) => x.noItem === "");
      return b ? [kode, pagu, b.nilai, realisasi] : baris;
    }
    let selisih = 0;
    const baru = items.slice();
    for (const b of bs) {
      if (!b.noItem) continue;
      const i = baru.findIndex(([no]) => no === b.noItem);
      if (i < 0) continue;
      const [no, uraian, paguItem, lockFa, realisasiItem] = baru[i];
      selisih += b.nilai - lockFa;
      baru[i] = [no, uraian, paguItem, b.nilai, realisasiItem];
    }
    item[kode] = baru;
    return [kode, pagu, lock + selisih, realisasi];
  });
  return { ...d, mak, item };
}

/** Kode sub komponen MAK: 1975.DAB.002.051.A.521211 → 1975.DAB.002.051.A */
const subKomponenDari = (kodeMak: string) => kodeMak.split(".").slice(0, 5).join(".");

export interface DetailPok {
  uraian: string;
  pagu: number;
  /** Lock Pagu FA Detail SAKTI (sebelum blokir manual) */
  lockFa: number;
  realisasi: number;
}

/** Detail (item, atau seluruh MAK bila tanpa rincian item) pada FA Detail apa adanya; null bila tidak ada */
export function detailFa(d: DataPok | null, kodeMak: string, noItem: string): DetailPok | null {
  if (!d) return null;
  const mak = d.mak.find(([k]) => k === kodeMak);
  if (!mak) return null;
  const items = d.item[kodeMak];
  if (!noItem) {
    if (items?.length) return null;
    return { uraian: d.uraian[subKomponenDari(kodeMak)] ?? kodeMak, pagu: mak[1], lockFa: mak[2], realisasi: mak[3] };
  }
  const it = items?.find(([no]) => no === noItem);
  return it ? { uraian: it[1], pagu: it[2], lockFa: it[3], realisasi: it[4] } : null;
}

/* =========================================================
   Pilihan bertingkat KRO → RO → Komponen → Sub Komponen → Akun → Detail
   ========================================================= */
export interface Opsi {
  kode: string;
  label: string;
  /** total pagu FA Detail di bawah pilihan ini */
  pagu: number;
  /** judul kelompok (KRO dikelompokkan per kegiatan) */
  grup?: string;
}

/** Jumlah segmen kode per tingkat pilihan */
export const TINGKAT = [
  { kunci: "kro", nama: "KRO", segmen: 2 },
  { kunci: "ro", nama: "RO", segmen: 3 },
  { kunci: "komponen", nama: "Komponen", segmen: 4 },
  { kunci: "sub", nama: "Sub Komponen", segmen: 5 },
  { kunci: "mak", nama: "Akun", segmen: 6 },
] as const;

/** Pilihan satu tingkat di bawah `induk` (induk "" = semua) beserta total pagunya, urut sesuai FA Detail */
export function opsiTingkat(d: DataPok, induk: string, segmen: number): Opsi[] {
  const hasil = new Map<string, Opsi>();
  for (const [kode, pagu] of d.mak) {
    if (induk && !kode.startsWith(`${induk}.`)) continue;
    const s = kode.split(".");
    const k = s.slice(0, segmen).join(".");
    const ada = hasil.get(k);
    if (ada) {
      ada.pagu += pagu;
      continue;
    }
    const akhir = s[segmen - 1];
    const label =
      segmen === 6
        ? `${akhir} · ${d.akun[akhir] ?? "-"}`
        : `${segmen === 2 ? k : akhir} · ${d.uraian[k] ?? "-"}`;
    hasil.set(k, { kode: k, label, pagu, grup: segmen === 2 ? `Kegiatan ${s[0]} · ${d.uraian[s[0]] ?? "-"}` : undefined });
  }
  return [...hasil.values()];
}

/** Pilihan detail item satu MAK; MAK tanpa rincian item → satu pilihan "seluruh MAK" (kode "") */
export function opsiDetail(d: DataPok, kodeMak: string): Opsi[] {
  const items: ItemMentah[] = d.item[kodeMak] ?? [];
  if (!items.length) {
    const m = d.mak.find(([k]) => k === kodeMak);
    return m ? [{ kode: "", label: "Seluruh MAK (FA Detail tanpa rincian item)", pagu: m[1] }] : [];
  }
  // nomor item ganda (jarang) cukup tampil sekali; blokir berlaku pada item pertama, sama dengan server
  const hasil = new Map<string, Opsi>();
  for (const [no, uraian, pagu] of items) if (!hasil.has(no)) hasil.set(no, { kode: no, label: `${no} · ${uraian}`, pagu });
  return [...hasil.values()];
}
