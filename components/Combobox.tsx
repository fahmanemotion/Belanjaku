"use client";

/**
 * Combobox: satu-satunya kotak pilihan di aplikasi (filter tabel, isian formulir, jendela cetak).
 * - Diklik: terbuka panel berisi kotak Cari, daftar yang tingginya tetap (digulir), dan jumlah pilihannya
 * - Ketik untuk menyaring (boleh beberapa kata), ↑ ↓ untuk berpindah, Enter untuk memilih, Esc untuk menutup
 * - Pilihan bisa dikelompokkan lewat `grup` (judul kelompok tampil di daftar)
 * - Panel terbuka ke atas bila ruang di bawah tidak cukup; kotak Cari selalu di sisi yang menempel pada kolomnya
 * - Pilih banyak: isi `dipilih`; daftar tetap terbuka dan tiap pilihan berkotak centang
 */
import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import Icon from "./Icon";

export interface OpsiCombo {
  value: string;
  label: string;
  /** tulisan di kotaknya saat pilihan ini terpilih, bila berbeda dari label di daftar */
  tampil?: string;
  /** keterangan kecil di sisi kanan pilihan */
  info?: string;
  /** judul kelompok; pilihan dengan grup sama sebaiknya berurutan */
  grup?: string;
  /** baris kedua (deskripsi) di bawah label */
  keterangan?: string;
  /** tampilkan label dengan huruf monospace (untuk kode) */
  mono?: boolean;
  /** tampil di daftar tetapi tidak bisa dipilih (alasannya ditulis di `info`) */
  mati?: boolean;
  /** selalu tampil di akhir daftar walau tidak cocok dengan pencarian (mis. "+ Penyedia baru") */
  tetap?: boolean;
}

interface Props {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  opsi: OpsiCombo[];
  placeholder?: string;
  disabled?: boolean;
  /** teks saat tidak ada pilihan yang cocok */
  kosong?: string;
  /** nama isian bagi pembaca layar, bila tidak ada <label> yang tampil */
  label?: string;
  /** teks samar di kotak Cari */
  teksCari?: string;
  /** daftar pendek: di HP cukup ketuk pilihannya, papan ketik tidak perlu muncul */
  tanpaPapanKetik?: boolean;
  /** pilih banyak: semua nilai yang tercentang. `value` = teks ringkasan di kotak, `onChange` = nilai yang dicentang / dilepas */
  dipilih?: string[];
}

/** lebar terbesar panel filter (lihat .sel-combo .combo-list di globals.css) */
const LEBAR_DAFTAR = 320;
/** tinggi kotak Cari + baris jumlah pilihan */
const TINGGI_TEPI = 78;
/** nilai berupa id acak tidak ikut dicari ("ade" bisa kebetulan ada di dalamnya) */
const ID_ACAK = /^[0-9a-f]{8}-[0-9a-f]{4}-/;
/** daftar sependek ini terlihat semua, jadi jumlahnya tidak perlu ditulis */
const DAFTAR_PENDEK = 5;

export default function Combobox({ id, value, onChange, opsi, placeholder = "Pilih…", disabled = false, kosong = "Tidak ada pilihan yang cocok", label, teksCari = "Cari…", tanpaPapanKetik = false, dipilih }: Props) {
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const kotak = useRef<HTMLInputElement>(null);
  const kotakCari = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [buka, setBuka] = useState(false);
  const [keAtas, setKeAtas] = useState(false);
  /** daftar yang lebih lebar dari kotaknya dirapatkan ke kanan agar tidak keluar layar */
  const [keKanan, setKeKanan] = useState(false);
  const [tinggi, setTinggi] = useState(240);
  const [cari, setCari] = useState("");
  const [aktif, setAktif] = useState(0);

  const terpilih = dipilih ? undefined : opsi.find((o) => o.value === value);
  const tercentang = (o: OpsiCombo) => (dipilih ? dipilih.includes(o.value) : o.value === value);

  const saring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return opsi;
    const cocok = (kata: string[]) =>
      opsi.filter((o) => {
        const isi = [o.label, o.info ?? "", ID_ACAK.test(o.value) ? "" : o.value, o.grup ?? "", o.keterangan ?? "", o.tampil ?? ""].join(" ").toLowerCase();
        return o.tetap || kata.every((k) => isi.includes(k));
      });
    // Yang memuat persis tulisannya didahulukan; bila tidak ada, cukup memuat semua katanya ("nautika 42")
    const persis = cocok([q]);
    return persis.some((o) => !o.tetap) ? persis : cocok(q.split(/\s+/));
  }, [opsi, cari]);
  const banyak = (xs: OpsiCombo[]) => xs.filter((o) => !o.tetap).length;

  const tutup = () => {
    setBuka(false);
    setCari("");
  };

  /** tutup lewat keyboard atau setelah memilih: fokus kembali ke kolomnya, jadi Tab lanjut ke kolom berikutnya */
  const kembali = () => {
    kotak.current?.focus({ preventScroll: true });
    tutup();
  };

  /** buka daftar; `awal` = teks yang sudah diketik (saat mengetik di kolom yang masih tertutup) */
  const bukaDaftar = (awal = "") => {
    if (disabled || buka) return;
    // Hitung ruang kosong di dalam wadah yang bisa digulir (mis. modal) agar panel tidak terpotong
    const el = wrap.current;
    if (el) {
      const r = el.getBoundingClientRect();
      let atas = 0;
      let bawah = window.innerHeight;
      let kanan = window.innerWidth;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const oy = getComputedStyle(p).overflowY;
        if (oy === "auto" || oy === "scroll" || oy === "hidden") {
          const pr = p.getBoundingClientRect();
          atas = Math.max(atas, pr.top);
          bawah = Math.min(bawah, pr.bottom);
          kanan = Math.min(kanan, pr.right);
          break;
        }
      }
      const ruangBawah = bawah - r.bottom - 10;
      const ruangAtas = r.top - atas - 10;
      const maks = dipilih ? 320 : 240;
      const naik = ruangBawah < TINGGI_TEPI + Math.min(maks, opsi.length * 40) && ruangAtas > ruangBawah;
      setKeAtas(naik);
      setKeKanan(r.left + LEBAR_DAFTAR > kanan - 8);
      setTinggi(Math.max(100, Math.min(maks, (naik ? ruangAtas : ruangBawah) - TINGGI_TEPI)));
    }
    setBuka(true);
    setCari(awal);
    setAktif(awal ? 0 : Math.max(0, opsi.findIndex(tercentang)));
  };

  const pilih = (o: OpsiCombo) => {
    if (o.mati) return;
    onChange(o.value);
    if (!dipilih) kembali();
  };

  // Begitu terbuka: siap diketik, dan lebar panelnya dikunci supaya tidak berubah-ubah selama menyaring
  useEffect(() => {
    if (!buka) return;
    if (panel.current) panel.current.style.minWidth = `${panel.current.offsetWidth}px`;
    const el = kotakCari.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [buka]);

  // Tutup bila klik di luar komponen
  useEffect(() => {
    if (!buka) return;
    const h = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) tutup();
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [buka]);

  // Pilihan yang disorot selalu terlihat saat berpindah dengan keyboard
  useEffect(() => {
    if (buka) document.getElementById(`${listId}-${aktif}`)?.scrollIntoView({ block: "nearest" });
  }, [aktif, buka, listId]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!buka) bukaDaftar();
      else setAktif((a) => Math.max(0, Math.min(saring.length - 1, a + 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAktif((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault(); // jangan kirim form
      if (!buka) bukaDaftar();
      else if (saring[aktif]) pilih(saring[aktif]);
    } else if (e.key === "Escape" && buka) {
      e.stopPropagation(); // tutup daftar saja, bukan modalnya
      kembali();
    } else if (e.key === "Tab" && buka) {
      kembali();
    }
  };

  /** kolomnya sendiri tidak bisa diketik; huruf pertama langsung membuka panel dan masuk ke kotak Cari */
  const onKeyKolom = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!buka && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      bukaDaftar(e.key.trim());
    } else onKey(e);
  };

  return (
    <div
      ref={wrap}
      className={`combo ${buka ? "buka" : ""} ${keAtas ? "atas" : ""} ${keKanan ? "kanan" : ""} ${disabled ? "mati" : ""}`}
      onBlur={(e: FocusEvent<HTMLDivElement>) => {
        if (!wrap.current?.contains(e.relatedTarget)) tutup();
      }}
    >
      <div className="combo-input">
        <input
          ref={kotak}
          id={id}
          role="combobox"
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={buka}
          aria-controls={listId}
          autoComplete="off"
          readOnly
          disabled={disabled}
          className={terpilih?.mono ? "isi-mono" : undefined}
          placeholder={placeholder}
          value={terpilih?.tampil ?? terpilih?.label ?? value}
          onClick={() => (buka ? kembali() : bukaDaftar())}
          onKeyDown={onKeyKolom}
        />
        <Icon name="chevron" />
      </div>

      {buka && (
        <div
          ref={panel}
          className={`combo-list ${dipilih ? "centang" : ""}`}
          onMouseDown={(e) => {
            if (e.target !== kotakCari.current) e.preventDefault(); // fokus tetap di kotak Cari
          }}
          onClick={(e) => e.preventDefault()} // cegah label pembungkus menekan kolomnya lagi
        >
          <div className="combo-cari">
            <Icon name="search" />
            <input
              ref={kotakCari}
              type="text"
              role="searchbox"
              aria-label={label ? `Cari ${label}` : "Cari pilihan"}
              aria-controls={listId}
              aria-activedescendant={saring[aktif] ? `${listId}-${aktif}` : undefined}
              inputMode={tanpaPapanKetik ? "none" : undefined}
              tabIndex={-1}
              autoComplete="off"
              spellCheck={false}
              placeholder={teksCari}
              value={cari}
              onChange={(e) => {
                setCari(e.target.value);
                setAktif(0);
              }}
              onKeyDown={onKey}
            />
          </div>
          <ul id={listId} role="listbox" aria-label={label} aria-multiselectable={dipilih ? true : undefined} className="combo-isi" style={{ maxHeight: tinggi }}>
            {banyak(saring) === 0 && (
              <li className="combo-kosong" role="presentation">{kosong}</li>
            )}
            {saring.map((o, i) => (
              <ComboItem
                key={o.value}
                o={o}
                id={`${listId}-${i}`}
                judulGrup={o.grup && o.grup !== saring[i - 1]?.grup ? o.grup : undefined}
                aktif={i === aktif}
                dipilih={tercentang(o)}
                centang={!!dipilih}
                onPilih={() => pilih(o)}
                onSorot={() => setAktif(i)}
              />
            ))}
          </ul>
          {banyak(opsi) > DAFTAR_PENDEK && (
            <div className="combo-jumlah" aria-live="polite">
              {banyak(saring)} dari {banyak(opsi)} pilihan
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ComboItem({
  o,
  id,
  judulGrup,
  aktif,
  dipilih,
  centang,
  onPilih,
  onSorot,
}: {
  o: OpsiCombo;
  id: string;
  judulGrup?: string;
  aktif: boolean;
  dipilih: boolean;
  /** tampilkan kotak centang (pilih banyak) */
  centang: boolean;
  onPilih: () => void;
  onSorot: () => void;
}) {
  return (
    <>
      {judulGrup && <li className="combo-grup" role="presentation">{judulGrup}</li>}
      <li
        id={id}
        role="option"
        aria-selected={dipilih}
        aria-disabled={o.mati || undefined}
        className={`${aktif ? "aktif" : ""} ${dipilih ? "pilih" : ""} ${o.mati ? "mati" : ""}`}
        onMouseDown={(e) => {
          e.preventDefault(); // fokus tetap di input
          onPilih();
        }}
        onMouseEnter={onSorot}
        title={o.keterangan}
      >
        {centang && <span className="combo-kotak">{dipilih && <Icon name="check" />}</span>}
        <span className="combo-teks">
          <span className={`combo-label ${o.mono ? "mono" : ""}`}>
            {o.label}
            {o.keterangan && o.info && <small>{o.info}</small>}
          </span>
          {o.keterangan && <em>{o.keterangan}</em>}
        </span>
        {!o.keterangan && o.info && <small>{o.info}</small>}
        {dipilih && !centang && <Icon name="check" />}
      </li>
    </>
  );
}
