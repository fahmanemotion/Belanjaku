"use client";

/**
 * Halaman masuk (login) — Supabase Auth, email + kata sandi.
 * Akun dibuat Administrator di modul Pengguna; akun pertama dibuat di dashboard Supabase (lihat README).
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Icon from "./Icon";
import Logo, { Wordmark } from "./Logo";
import PelabuhanSenja, { OmbakKaki } from "./PelabuhanSenja";
import { tahunBerjalan } from "@/lib/data";
import { jalankanLaut } from "@/lib/lautInteraktif";
import { MENIT_DIAM } from "@/lib/sesiDiam";
import { useStore } from "./StoreProvider";

type Isian = "email" | "sandi";
type Galat = { pesan: string; isian?: Isian };

/** Kesalahan yang sudah terlihat tanpa bertanya ke server */
function periksaIsian(email: string, sandi: string): Galat | null {
  const e = email.trim();
  if (!e && !sandi) return { pesan: "Isi email dan kata sandi terlebih dahulu", isian: "email" };
  if (!e) return { pesan: "Isi email terlebih dahulu", isian: "email" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { pesan: "Penulisan email belum benar. Contoh: nama@pipmakassar.ac.id", isian: "email" };
  if (!sandi) return { pesan: "Isi kata sandi terlebih dahulu", isian: "sandi" };
  return null;
}

export default function Login() {
  const { masuk, keluarOtomatis, toast } = useStore();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sandi, setSandi] = useState("");
  const [lihat, setLihat] = useState(false);
  const [galat, setGalat] = useState<Galat | null>(null);
  const [sedang, setSedang] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const sandiRef = useRef<HTMLInputElement>(null);

  const latarRef = useRef<HTMLCanvasElement>(null);
  const isiRef = useRef<HTMLElement>(null);
  const kartuRef = useRef<HTMLDivElement>(null);

  useEffect(() => emailRef.current?.focus(), []);
  // latar laut di belakang form: mengikuti kursor & ketukan
  useEffect(() => (latarRef.current && isiRef.current && kartuRef.current ? jalankanLaut(latarRef.current, isiRef.current, kartuRef.current) : undefined), []);

  /** Tampilkan pesannya di bawah kolom yang keliru dan pindahkan kursor ke sana */
  const tolak = (g: Galat) => {
    setGalat(g);
    const x = g.isian === "email" ? emailRef.current : g.isian === "sandi" ? sandiRef.current : null;
    x?.focus();
    x?.select();
  };

  const kirim = async (e: FormEvent) => {
    e.preventDefault();
    if (sedang) return;
    const salah = periksaIsian(email, sandi);
    if (salah) return tolak(salah);
    setSedang(true);
    const hasil = await masuk(email, sandi);
    setSedang(false);
    if (!hasil.ok) return tolak(hasil);
    toast(`Selamat datang, ${hasil.nama}`);
    router.replace("/dashboard");
  };

  const pesanGalat = (isian?: Isian) =>
    galat && galat.isian === isian ? (
      <p className="login-galat" role="alert" id="login-galat">
        <Icon name="info" />
        {galat.pesan}
      </p>
    ) : null;
  const tanda = (isian: Isian) => (galat?.isian === isian ? ({ "aria-invalid": true, "aria-describedby": "login-galat" } as const) : {});

  return (
    <div className="login">
      <aside className="login-brand">
        <PelabuhanSenja />
        <div className="login-logo">
          <Logo size={44} />
          <span>
            <Wordmark />
            <small>PIP Makassar</small>
          </span>
        </div>

        <div className="login-hero">
          <h1>Belanja tertib, dari pencatatan sampai pengesahan.</h1>
        </div>

        <p className="login-kaki">Politeknik Ilmu Pelayaran Makassar · Tahun Anggaran {tahunBerjalan()}</p>
      </aside>

      <main className="login-isi" ref={isiRef}>
        <canvas className="login-latar" ref={latarRef} aria-hidden="true" />
        <div className="login-kartu" ref={kartuRef}>
          <div className="login-logo login-logo-hp">
            <Logo size={40} />
            <span>
              <Wordmark />
              <small>PIP Makassar</small>
            </span>
          </div>

          <form className="login-form" onSubmit={kirim} noValidate>
            <h2>Masuk</h2>
            <p className="sub">Gunakan email kantor dan kata sandi Anda.</p>

            {keluarOtomatis && !galat && (
              <p className="login-diam" role="status">
                <Icon name="lock" />
                Anda keluar otomatis karena tidak ada aktivitas selama {MENIT_DIAM} menit. Silakan masuk lagi.
              </p>
            )}

            <label className="login-field">
              <span>Email</span>
              <input
                ref={emailRef}
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setGalat(null);
                }}
                placeholder="nama@pipmakassar.ac.id"
                {...tanda("email")}
              />
            </label>
            {pesanGalat("email")}

            <label className="login-field">
              <span>Kata sandi</span>
              <span className="login-sandi">
                <input
                  ref={sandiRef}
                  type={lihat ? "text" : "password"}
                  autoComplete="current-password"
                  value={sandi}
                  onChange={(e) => {
                    setSandi(e.target.value);
                    setGalat(null);
                  }}
                  placeholder="Kata sandi"
                  {...tanda("sandi")}
                />
                <button type="button" onClick={() => setLihat((v) => !v)} aria-label={lihat ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} title={lihat ? "Sembunyikan" : "Tampilkan"}>
                  <Icon name={lihat ? "eyeOff" : "eye"} />
                </button>
              </span>
            </label>

            {pesanGalat("sandi")}
            {pesanGalat()}

            <button type="submit" className="btn acc login-btn" disabled={sedang} aria-busy={sedang}>
              {sedang ? "Memeriksa…" : "Masuk"}
              {!sedang && <Icon name="send" />}
            </button>

            <p className="login-catatan">
              <Icon name="shield" />
              <span>Akun dibuat oleh Administrator. Lupa kata sandi? Minta Administrator mengatur ulang lewat modul Pengguna.</span>
            </p>
          </form>
        </div>
        <OmbakKaki />
      </main>
    </div>
  );
}
