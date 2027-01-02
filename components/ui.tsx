"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ClipboardReact,
  type FormEvent,
  type InputHTMLAttributes,
  type KeyboardEvent as KeyboardReact,
  type ReactNode,
} from "react";
import Combobox from "./Combobox";
import Icon from "./Icon";
import { DAFTAR_DANA, NAMA_DANA, type Dana } from "@/lib/data";
import { desimal, formatNpwp } from "@/lib/format";
import { bulatkan } from "@/lib/pengadaan";
import { angkaDari } from "@/lib/tempelExcel";
import type { StatusBelanja } from "@/lib/types";

/* ---------- Judul halaman ---------- */
export function PageHead({ title, subtitle, actions }: { title: ReactNode; subtitle: string; actions?: ReactNode }) {
  return (
    <div className="head">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {actions && <div className="tbar">{actions}</div>}
    </div>
  );
}

/* ---------- Status & badge ---------- */
export type Tone = "g" | "w" | "b" | "i" | "m" | "p" | "";

/** Warna status dokumen belanja, sama di semua menu */
export const TONE_BELANJA: Record<StatusBelanja, Tone> = { Diperbaiki: "b", "Menunggu dokumen": "w", "Menunggu pajak": "w", "Belum dicairkan": "w", Dicairkan: "i", Disahkan: "g" };

export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`st ${tone}`}>{children}</span>;
}

export function Badge({ tone = "", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

/* ---------- Badge sumber dana ----------
   Warna tetap per dana agar langsung terbedakan di semua tabel:
   RM gelap, BLU oranye — sama dengan kartu RM & BLU di Dashboard dan warna di Referensi. */
export function BadgeDana({ dana }: { dana: string }) {
  const kelas = dana === "RM" ? "dana-rm" : dana === "BLU" ? "dana-blu" : "";
  return (
    <span className={`badge dana ${kelas}`} title={NAMA_DANA[dana as Dana]}>
      {dana}
    </span>
  );
}

/* ---------- Tombol tabel per sumber dana (RM | BLU) ----------
   Tabel Pengadaan, Belanja, Pencairan, dan Pengesahan dipisah per sumber dana. Tombol ini memindah tabel;
   pilihannya sama di keempat modul (danaAktif di StoreProvider). Warna sama dengan BadgeDana. */
export function PilihDana({
  value,
  onChange,
  info,
  tugas,
  milik = null,
}: {
  value: Dana;
  onChange: (d: Dana) => void;
  /** ringkasan di bawah nama dana, mis. "9 dokumen · Rp123,9 jt" */
  info: Record<Dana, ReactNode>;
  /** jumlah yang menunggu tindakan pengguna di tiap tabel (tampil sebagai lencana bila > 0) */
  tugas?: Partial<Record<Dana, number>>;
  /** sumber dana milik peran pengguna; tabel dana lainnya diberi tanda "Lihat saja". null = tidak dibatasi */
  milik?: Dana | null;
}) {
  return (
    <div className="pilih-dana" role="group" aria-label="Tabel sumber dana">
      {DAFTAR_DANA.map((d) => {
        const on = d === value;
        return (
          <button
            key={d}
            type="button"
            className={`${d === "RM" ? "rm" : "blu"} ${on ? "on" : ""}`}
            aria-pressed={on}
            title={on ? `Tabel ${d} sedang ditampilkan` : `Pindah ke tabel ${d}`}
            onClick={() => onChange(d)}
          >
            <span className="pd-kode">{d}</span>
            <span className="pd-teks">
              <b>
                Tabel {d}{" "}
                {milik && d !== milik ? (
                  <span className="pd-lihat">
                    <Icon name="eye" /> Lihat saja
                  </span>
                ) : (
                  <span className="pd-nama">· {NAMA_DANA[d]}</span>
                )}
              </b>
              <small>{info[d]}</small>
            </span>
            {(tugas?.[d] ?? 0) > 0 && (
              <span className="count" title={`${tugas?.[d]} menunggu tindakan Anda di tabel ${d}`}>
                {tugas?.[d]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Keterangan di tabel sumber dana yang bukan milik peran pengguna (PPK / Pejabat Pengadaan) */
export function TabelLihatSaja({ dana, milik, peran, onBuka }: { dana: Dana; milik: Dana; peran: string; onBuka: (d: Dana) => void }) {
  return (
    <p className="di-tabel-lain" role="status">
      <Icon name="eye" />
      <span>
        Tabel {dana} hanya untuk dilihat dan dicetak. Sebagai {peran}, Anda membuat, mengubah, dan menghapus dokumen di tabel {milik}.
      </span>
      <button type="button" className="btn soft sm" onClick={() => onBuka(milik)}>
        Buka tabel {milik}
      </button>
    </p>
  );
}

/** Ajakan pindah tabel bila hasil saringan/pencarian ada di tabel sumber dana lain */
export function DiTabelLain({ jumlah, dana, satuan, onBuka }: { jumlah: number; dana: Dana; satuan: string; onBuka: () => void }) {
  if (jumlah <= 0) return null;
  return (
    <p className="di-tabel-lain" role="status">
      <Icon name="info" />
      <span>
        {jumlah} {satuan} yang cocok ada di tabel {dana}.
      </span>
      <button type="button" className="btn soft sm" onClick={onBuka}>
        Buka tabel {dana}
      </button>
    </p>
  );
}

/* ---------- Kolom pencarian ---------- */
export function SearchBox({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search" htmlFor={id}>
      <Icon name="search" />
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

/* ---------- Tab pill ---------- */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={it.value === value}
          className={it.value === value ? "on" : ""}
          onClick={() => onChange(it.value)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Modal dengan form ---------- */
export function Modal({
  title,
  description,
  submitLabel,
  onSubmit,
  onClose,
  children,
  bahaya = false,
  nonaktif = false,
  lebar = false,
  jaga = false,
  tutup = "Batal",
}: {
  title: string;
  description: string;
  submitLabel: string;
  /** boleh async: selama berjalan tombol simpan terkunci agar data tidak terkirim dua kali */
  onSubmit: () => void | Promise<void>;
  onClose: () => void;
  children: ReactNode;
  /** tombol konfirmasi berwarna merah untuk tindakan yang tidak bisa dibatalkan */
  bahaya?: boolean;
  /** kunci tombol simpan (alasannya ditampilkan di isi form) */
  nonaktif?: boolean;
  /** modal lebar untuk form panjang; "tabel" untuk form berisi tabel barang/jasa bergaya Excel */
  lebar?: boolean | "tabel";
  /**
   * Isian sudah diubah: Esc dan klik di luar form tidak menutup form (tutup lewat Batal/×) agar isian tidak hilang.
   * Form lebar "tabel" otomatis terjaga begitu ada yang diketik.
   */
  jaga?: boolean;
  /** tulisan tombol yang menutup tanpa menyimpan; diganti bila tindakannya sendiri bernama batal */
  tutup?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [sedang, setSedang] = useState(false);
  const [disentuh, setDisentuh] = useState(false);
  const terjaga = jaga || (lebar === "tabel" && disentuh);
  const tutupRef = useRef(onClose);
  tutupRef.current = onClose;

  // Fokus ke isian pertama hanya sekali saat modal dibuka; kolom yang diisi aplikasi (data-terisi) dilewati
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("input:not([type=file]):not([data-terisi]),select,textarea")?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sedang && !terjaga && tutupRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sedang, terjaga]);

  const handle = async (e: FormEvent) => {
    e.preventDefault();
    if (sedang || nonaktif) return;
    setSedang(true);
    try {
      await onSubmit();
    } finally {
      setSedang(false);
    }
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && !sedang && !terjaga && onClose()}>
      <form
        ref={formRef}
        className={`modal ${lebar ? "lebar" : ""} ${lebar === "tabel" ? "tabel" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-busy={sedang}
        onSubmit={handle}
        onInput={lebar === "tabel" && !disentuh ? () => setDisentuh(true) : undefined}
      >
        <div className="mhead">
          <h3>{title}</h3>
          <button type="button" className="more" onClick={onClose} aria-label="Tutup" disabled={sedang}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <p>{description}</p>
        <div className="form">{children}</div>
        <div className="mfoot">
          <button type="button" className="btn soft" onClick={onClose} disabled={sedang}>
            {tutup}
          </button>
          <button type="submit" className={`btn ${bahaya ? "danger-solid" : "dark"}`} disabled={sedang || nonaktif}>
            {sedang ? "Menyimpan…" : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Esc untuk bagian halaman (bukan jendela): diabaikan selama ada jendela, pratinjau cetak, atau daftar pilihan yang terbuka */
export function useEsc(saatEsc: () => void) {
  const ref = useRef(saatEsc);
  ref.current = saatEsc;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('.scrim, .pratinjau, [aria-expanded="true"]') && ref.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/* ---------- Dialog tampilan (bukan form), mis. rincian paket ---------- */
export function Dialog({
  title,
  subtitle,
  onClose,
  children,
  aksi,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** tombol di kanan judul */
  aksi?: ReactNode;
}) {
  const tutupRef = useRef(onClose);
  tutupRef.current = onClose;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    // Esc hanya menutup dialog paling atas (form di atas dialog menangani Esc-nya sendiri)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".pratinjau")) return;
      const semua = document.querySelectorAll(".scrim");
      if (semua[semua.length - 1] === ref.current?.parentElement) tutupRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="modal lebar dialog" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}>
        <div className="mhead">
          <div className="dialog-judul">
            <h3>{title}</h3>
            {subtitle && <div className="dialog-sub">{subtitle}</div>}
          </div>
          <div className="dialog-aksi">
            {aksi}
            <button type="button" className="more" onClick={onClose} aria-label="Tutup">
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, full, children }: { label: string; full?: boolean; children: ReactNode }) {
  return (
    <label className={full ? "full" : undefined}>
      {label}
      {children}
    </label>
  );
}

/* ---------- Isian rupiah: tampil 5.000.000 saat diketik; yang disimpan hanya digit ---------- */
const MAKS_DIGIT_RUPIAH = 15;
const titikRibuan = (digit: string) => digit.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Teks → digit nilai rupiah (tanpa nol di depan, maksimal `maks` digit) */
const digitRupiah = (teks: string, maks = MAKS_DIGIT_RUPIAH) => teks.replace(/\D/g, "").replace(/^0+/, "").slice(0, maks);
/**
 * Teks dari clipboard ("Rp 5.000.000,00", "5,000,000.00") → digit saja. Desimal 1–2 angka di akhir dibuang
 * karena nilai belanja selalu bilangan bulat.
 */
export const digitTempel = (teks: string) => teks.replace(/[^\d.,]/g, "").replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "");

/** Posisi kursor di teks berformat tepat setelah digit ke-`kiri` */
function posisiSetelahDigit(teks: string, kiri: number): number {
  if (kiri <= 0) return 0;
  let n = 0;
  for (let i = 0; i < teks.length; i++) if (teks[i] >= "0" && teks[i] <= "9" && ++n === kiri) return i + 1;
  return teks.length;
}

/**
 * Kolom tanggal yang terisi otomatis bila dikosongkan. Selama tanggalnya baru diketik sebagian (browser mengirim nilai kosong),
 * kolomnya tidak ditimpa tanggal otomatis; tanggal otomatis tampil begitu kolomnya ditinggalkan.
 */
export function InputTanggal({ value, onChange, ...atribut }: { value: string; onChange: (iso: string) => void } & Pick<InputHTMLAttributes<HTMLInputElement>, "min" | "max" | "title" | "readOnly">) {
  const [sebagian, setSebagian] = useState(false);
  return (
    <input
      type="date"
      {...atribut}
      value={sebagian ? "" : value}
      onChange={(e) => {
        setSebagian(!e.target.value);
        onChange(e.target.value);
      }}
      onBlur={() => setSebagian(false)}
    />
  );
}

export function InputRupiah({
  value,
  onChange,
  placeholder = "0",
  maks = MAKS_DIGIT_RUPIAH,
  ...atribut
}: {
  value: string;
  onChange: (digit: string) => void;
  placeholder?: string;
  /** jumlah digit maksimal (bawaan 15) */
  maks?: number;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "aria-label" | "aria-invalid" | "id" | "title">) {
  const ref = useRef<HTMLInputElement>(null);
  const kursor = useRef<number | null>(null);
  const tampil = titikRibuan(value);

  // Setelah titik ribuan disusun ulang, kursor dikembalikan ke posisi digit yang sama
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && kursor.current !== null && document.activeElement === el) el.setSelectionRange(kursor.current, kursor.current);
    kursor.current = null;
  }, [tampil]);

  const terapkan = (teks: string, posisi: number) => {
    const digit = digitRupiah(teks, maks);
    const semua = teks.replace(/\D/g, "");
    const nolDepan = semua.length - semua.replace(/^0+/, "").length;
    const kiri = Math.min(Math.max(0, teks.slice(0, posisi).replace(/\D/g, "").length - nolDepan), digit.length);
    const p = posisiSetelahDigit(titikRibuan(digit), kiri);
    if (digit === value) {
      // nilai tidak berubah (mis. mengetik huruf/titik): tampilan dikembalikan, kursor tetap di tempatnya
      kursor.current = null;
      requestAnimationFrame(() => {
        const el = ref.current;
        if (el && document.activeElement === el) el.setSelectionRange(p, p);
      });
    } else {
      kursor.current = p;
    }
    onChange(digit);
  };

  // Backspace/Delete tepat di samping titik ribuan menghapus digit di sebelahnya, bukan titiknya saja
  const onKeyDown = (e: KeyboardReact<HTMLInputElement>) => {
    const el = e.currentTarget;
    const s = el.selectionStart ?? 0;
    if (s !== el.selectionEnd) return;
    if (e.key === "Backspace" && s >= 2 && el.value[s - 1] === ".") {
      e.preventDefault();
      terapkan(el.value.slice(0, s - 2) + el.value.slice(s - 1), s - 2);
    } else if (e.key === "Delete" && el.value[s] === "." && s + 1 < el.value.length) {
      e.preventDefault();
      terapkan(el.value.slice(0, s + 1) + el.value.slice(s + 2), s);
    }
  };

  const onPaste = (e: ClipboardReact<HTMLInputElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const s = el.selectionStart ?? el.value.length;
    const akhir = el.selectionEnd ?? s;
    const tempel = digitTempel(e.clipboardData.getData("text"));
    terapkan(el.value.slice(0, s) + tempel + el.value.slice(akhir), s + tempel.length);
  };

  return (
    <input
      {...atribut}
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className="isian-rupiah num"
      value={tampil}
      placeholder={placeholder}
      onChange={(e) => terapkan(e.target.value, e.target.selectionStart ?? e.target.value.length)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
    />
  );
}

/* ---------- Isian NPWP: pemisahnya muncul sendiri saat diketik, 001.234.567.8-901.000 ---------- */
export function InputNpwp({ value, onChange, ...atribut }: { value: string; onChange: (npwp: string) => void } & Pick<InputHTMLAttributes<HTMLInputElement>, "aria-label" | "id">) {
  const ref = useRef<HTMLInputElement>(null);
  const kursor = useRef<number | null>(null);
  const tampil = formatNpwp(value);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && kursor.current !== null && document.activeElement === el) el.setSelectionRange(kursor.current, kursor.current);
    kursor.current = null;
  }, [tampil]);

  const terapkan = (teks: string, posisi: number) => {
    const baru = formatNpwp(teks);
    const p = posisiSetelahDigit(baru, teks.slice(0, posisi).replace(/\D/g, "").length);
    if (baru === tampil) {
      // yang diketik bukan angka, atau angkanya sudah 16: tampilan & kursor tetap
      requestAnimationFrame(() => {
        const el = ref.current;
        if (el && document.activeElement === el) el.setSelectionRange(p, p);
      });
    } else kursor.current = p;
    onChange(baru);
  };

  // Backspace/Delete tepat di samping pemisah menghapus angka di sebelahnya, bukan pemisahnya saja
  const onKeyDown = (e: KeyboardReact<HTMLInputElement>) => {
    const el = e.currentTarget;
    const s = el.selectionStart ?? 0;
    if (s !== el.selectionEnd) return;
    if (e.key === "Backspace" && s >= 2 && /\D/.test(el.value[s - 1])) {
      e.preventDefault();
      terapkan(el.value.slice(0, s - 2) + el.value.slice(s), s - 2);
    } else if (e.key === "Delete" && s + 1 < el.value.length && /\D/.test(el.value[s])) {
      e.preventDefault();
      terapkan(el.value.slice(0, s) + el.value.slice(s + 2), s);
    }
  };

  return (
    <input
      {...atribut}
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className="mono"
      value={tampil}
      placeholder="001.234.567.8-901.000"
      onChange={(e) => terapkan(e.target.value, e.target.selectionStart ?? e.target.value.length)}
      onKeyDown={onKeyDown}
    />
  );
}

/* ---------- Isian angka pecahan (volume, harga satuan): tampil 143,255 · 1.250,5 ---------- */
/** nilai tersimpan ("143.255", boleh "143." saat diketik) → tampilan "143,255" */
const tampilDesimal = (nilai: string) => {
  const [b, p] = nilai.split(".");
  return titikRibuan(b) + (p === undefined ? "" : `,${p}`);
};
/** tampilan → nilai tersimpan: koma pertama = koma desimal, titik ribuan & karakter lain dibuang */
const nilaiDesimal = (teks: string, maks: number, desimal: number) => {
  const [b, ...sisa] = teks.replace(/[^\d,]/g, "").split(",");
  const bulat = b.replace(/^0+(?=\d)/, "").slice(0, maks);
  return sisa.length ? `${bulat || "0"}.${sisa.join("").slice(0, desimal)}` : bulat;
};
const berarti = (teks: string) => teks.replace(/[^\d,]/g, "").length;

/**
 * Isian angka yang boleh pecahan. Nilai disimpan dengan titik ("143.255"), ditampilkan gaya Indonesia ("143,255").
 * Koma maupun titik di papan ketik angka menjadi koma desimal; titik ribuan muncul sendiri.
 */
export function InputDesimal({
  value,
  onChange,
  desimal,
  maks = MAKS_DIGIT_RUPIAH,
  placeholder = "0",
  ...atribut
}: {
  value: string;
  onChange: (nilai: string) => void;
  /** angka di belakang koma paling banyak */
  desimal: number;
  /** angka di depan koma paling banyak */
  maks?: number;
  placeholder?: string;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "aria-label" | "aria-invalid" | "id" | "title">) {
  const ref = useRef<HTMLInputElement>(null);
  const kursor = useRef<number | null>(null);
  const [fokus, setFokus] = useState(false);
  // di luar pengetikan "143," dan "143,50" dirapikan menjadi 143 dan 143,5
  const tampil = tampilDesimal(!fokus && value.includes(".") ? value.replace(/\.?0*$/, "") || "0" : value);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && kursor.current !== null && document.activeElement === el) el.setSelectionRange(kursor.current, kursor.current);
    kursor.current = null;
  }, [tampil]);

  /** kursor diletakkan sesudah `kiri` karakter berarti (angka & koma) */
  const letak = (teks: string, kiri: number) => {
    let n = 0;
    if (kiri <= 0) return 0;
    for (let i = 0; i < teks.length; i++) if (teks[i] !== "." && ++n === kiri) return i + 1;
    return teks.length;
  };
  const terapkan = (teks: string, posisi: number) => {
    const nilai = nilaiDesimal(teks, maks, desimal);
    const baru = tampilDesimal(nilai);
    // nol di depan yang dibuang / ditambahkan ("007" → 7, ",5" → 0,5) menggeser kursor
    const depan = (s: string) => s.replace(/[^\d,]/g, "").split(",")[0].length;
    const buang = Math.max(0, depan(teks) - depan(baru) - Math.max(0, depan(teks) - maks));
    const tambah = depan(teks) === 0 && nilai.includes(".") ? 1 : 0;
    const p = letak(baru, berarti(teks.slice(0, posisi)) - buang + tambah);
    if (nilai === value) {
      kursor.current = null;
      requestAnimationFrame(() => {
        const el = ref.current;
        if (el && document.activeElement === el) el.setSelectionRange(p, p);
      });
    } else kursor.current = p;
    onChange(nilai);
  };
  const onKeyDown = (e: KeyboardReact<HTMLInputElement>) => {
    const el = e.currentTarget;
    const s = el.selectionStart ?? 0;
    if (s !== el.selectionEnd) return;
    if (e.key === "Backspace" && s >= 2 && el.value[s - 1] === ".") {
      e.preventDefault();
      terapkan(el.value.slice(0, s - 2) + el.value.slice(s - 1), s - 2);
    } else if (e.key === "Delete" && el.value[s] === "." && s + 1 < el.value.length) {
      e.preventDefault();
      terapkan(el.value.slice(0, s + 1) + el.value.slice(s + 2), s);
    }
  };
  const onPaste = (e: ClipboardReact<HTMLInputElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const s = el.selectionStart ?? el.value.length;
    const akhir = el.selectionEnd ?? s;
    const teks = e.clipboardData.getData("text").trim();
    const n = angkaDari(teks);
    // seluruh isi diganti: "1,250.50" / "1.250,50" dibaca utuh; selain itu angkanya disisipkan di kursor
    if (n !== null && n >= 0 && s === 0 && akhir === el.value.length) return terapkan(tampilDesimal(String(bulatkan(n, desimal))), Infinity);
    const tempel = digitTempel(teks);
    terapkan(el.value.slice(0, s) + tempel + el.value.slice(akhir), s + tempel.length);
  };

  return (
    <input
      {...atribut}
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className="isian-rupiah num"
      value={tampil}
      placeholder={placeholder}
      onFocus={() => setFokus(true)}
      onBlur={() => setFokus(false)}
      onChange={(e) => {
        const p = e.target.selectionStart ?? e.target.value.length;
        // titik yang diketik = koma desimal (titik ribuan muncul sendiri)
        const titik = (e.nativeEvent as InputEvent | undefined)?.data === "." && p > 0;
        terapkan(titik ? `${e.target.value.slice(0, p - 1)},${e.target.value.slice(p)}` : e.target.value, p);
      }}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
    />
  );
}

/* ---------- Pilihan ringkas model combobox: filter, tahun, bulan, judul tabel ---------- */
/** Lebarnya mengikuti pilihan terpanjang (data-ukur, lihat .sel-combo di globals.css), jadi tidak berubah saat pilihannya diganti */
export function PilihCombo<T extends string>({
  label,
  value,
  onChange,
  opsi,
  kelas = "",
  ikon,
  title,
  disabled,
  pas,
  ulang = false,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  /** `info` = keterangan kecil di kanan pilihan saat daftarnya dibuka; `grup` = judul kelompok pilihan; `tampil` = tulisan di kotaknya */
  opsi: { value: T; label: string; info?: string; grup?: string; tampil?: string }[];
  kelas?: string;
  ikon?: ReactNode;
  title?: string;
  disabled?: boolean;
  /** lebar kotak mengikuti pilihan yang sedang tampil, bukan pilihan terpanjang (tahun & bulan di judul halaman, judul tabel Dashboard) */
  pas?: boolean;
  /** pilihan yang sudah terpilih bisa diklik lagi, mis. "Pilih tanggal sendiri…" untuk mengganti tanggalnya */
  ulang?: boolean;
}) {
  const terpilih = opsi.find((o) => o.value === value);
  const ukur = (pas && (terpilih?.tampil ?? terpilih?.label)) || opsi.reduce((a, o) => (o.label.length > a.length ? o.label : a), "");
  return (
    <span className={`sel sel-combo ${kelas}`} data-ukur={ukur} title={title}>
      {ikon}
      <Combobox label={label} value={value} onChange={(v) => (ulang || v !== value) && onChange(v as T)} opsi={opsi} disabled={disabled} tanpaPapanKetik={opsi.length <= 12} />
    </span>
  );
}

/* ---------- Penyaring ringkas (nilai "Semua" = tidak menyaring) ---------- */
export function Saring<T extends string>({
  label,
  value,
  onChange,
  opsi,
  pas,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  opsi: { value: T; label: string; info?: string; grup?: string }[];
  /** lebar mengikuti pilihan yang tampil; untuk pilihan yang namanya bisa sangat panjang, mis. unit kerja */
  pas?: boolean;
}) {
  return <PilihCombo label={label} value={value} onChange={onChange} opsi={opsi} pas={pas} kelas={`saring ${value !== "Semua" ? "aktif" : ""}`} />;
}

/* ---------- Pagination tabel ---------- */
export const BARIS_PER_HALAMAN = 25;

/**
 * Membagi baris tabel per halaman (25 baris) agar daftar tidak memanjang ke bawah.
 * Halaman kembali ke 1 saat filter berubah: panggil `awal()`, atau isi `kunci` dengan gabungan nilai filternya.
 * Halaman otomatis disesuaikan bila jumlah baris berkurang.
 * Pasang `ref` di panel tabel agar layar kembali ke judul tabel saat pindah halaman.
 */
export function useHalaman<T>(baris: T[], kunci = "") {
  const hal = useNomorHalaman(baris.length, kunci);
  const { halaman, ukuran } = hal;
  const tampil = useMemo(() => baris.slice((halaman - 1) * ukuran, halaman * ukuran), [baris, halaman, ukuran]);
  return { ...hal, tampil };
}

/** Nomor halaman saja, untuk tabel yang barisnya dikirim database per halaman (Riwayat Aktivitas); `total` = jumlah seluruh baris */
export function useNomorHalaman(total: number, kunci = "") {
  const ukuran = BARIS_PER_HALAMAN;
  const [halaman, setHalaman] = useState(1);
  const [kunciLama, setKunciLama] = useState(kunci);
  if (kunci !== kunciLama) {
    setKunciLama(kunci);
    setHalaman(1);
  }
  const ref = useRef<HTMLElement>(null);
  const jumlahHalaman = Math.max(1, Math.ceil(total / ukuran));
  const aktif = Math.min(halaman, jumlahHalaman);
  const pindah = (h: number) => {
    setHalaman(Math.min(Math.max(1, h), jumlahHalaman));
    const el = ref.current;
    // tabel yang digulir di dalam kotaknya sendiri (mis. di jendela) kembali ke baris pertama
    el?.querySelector(".tw")?.scrollTo?.({ top: 0 });
    if (el && el.getBoundingClientRect().top < 0) {
      const halus = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: halus ? "smooth" : "auto", block: "start" });
    }
  };
  return { halaman: aktif, jumlahHalaman, ukuran, ref, pindah, awal: () => setHalaman(1) };
}

/** Nomor halaman yang ditampilkan, mis. 1 … 4 5 6 … 39 (0 = elipsis) */
function nomorHalaman(aktif: number, jumlah: number): number[] {
  if (jumlah <= 7) return Array.from({ length: jumlah }, (_, i) => i + 1);
  const pilih = new Set([1, jumlah, aktif - 1, aktif, aktif + 1]);
  if (aktif <= 3) [2, 3, 4].forEach((n) => pilih.add(n));
  if (aktif >= jumlah - 2) [jumlah - 3, jumlah - 2, jumlah - 1].forEach((n) => pilih.add(n));
  const urut = Array.from(pilih).filter((n) => n >= 1 && n <= jumlah).sort((a, b) => a - b);
  const hasil: number[] = [];
  urut.forEach((n, i) => {
    const sebelum = urut[i - 1];
    if (i > 0 && n - sebelum === 2) hasil.push(sebelum + 1);
    else if (i > 0 && n - sebelum > 2) hasil.push(0);
    hasil.push(n);
  });
  return hasil;
}

export function Paginasi({
  halaman,
  jumlahHalaman,
  total,
  ukuran,
  satuan,
  onPindah,
}: {
  halaman: number;
  jumlahHalaman: number;
  total: number;
  ukuran: number;
  /** "kegiatan", "item", … */
  satuan: string;
  onPindah: (h: number) => void;
}) {
  if (total === 0) return null;
  const dari = (halaman - 1) * ukuran + 1;
  const sampai = Math.min(total, halaman * ukuran);
  return (
    <nav className="paginasi" aria-label={`Halaman tabel ${satuan}`}>
      <p className="paginasi-info">
        Menampilkan{" "}
        <b>
          {desimal(dari, 0)}–{desimal(sampai, 0)}
        </b>{" "}
        dari <b>{desimal(total, 0)}</b> {satuan}
      </p>
      {jumlahHalaman > 1 && (
        <div className="paginasi-nav">
          <button type="button" className="pg pg-panah" onClick={() => onPindah(halaman - 1)} disabled={halaman === 1} aria-label="Halaman sebelumnya">
            <Icon name="chevron" className="kiri" />
          </button>
          {nomorHalaman(halaman, jumlahHalaman).map((n, i) =>
            n === 0 ? (
              <span key={`elipsis-${i}`} className="pg-elipsis" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                className={`pg pg-angka ${n === halaman ? "on" : ""}`}
                aria-current={n === halaman ? "page" : undefined}
                aria-label={`Halaman ${n}`}
                onClick={() => onPindah(n)}
              >
                {n}
              </button>
            ),
          )}
          {/* HP: nomor halaman diganti dropdown agar muat dan bisa lompat ke halaman mana pun */}
          <label className="sel pg-ringkas">
            <span className="sr">Pilih halaman</span>
            <select value={halaman} onChange={(e) => onPindah(Number(e.target.value))} aria-label="Pilih halaman">
              {Array.from({ length: jumlahHalaman }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Halaman {i + 1} dari {jumlahHalaman}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="pg pg-panah"
            onClick={() => onPindah(halaman + 1)}
            disabled={halaman === jumlahHalaman}
            aria-label="Halaman berikutnya"
          >
            <Icon name="chevron" className="kanan" />
          </button>
        </div>
      )}
    </nav>
  );
}

/* ---------- Baris kosong tabel ---------- */
export function EmptyRow({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="empty">
        {children}
      </td>
    </tr>
  );
}
