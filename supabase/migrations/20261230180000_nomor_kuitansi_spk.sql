-- =====================================================================
-- BELANJAKU v92 — nomor kuitansi SPK
--
--   Kuitansi SPK kini bernomor seperti Kwitansi dengan pembeda KO: PL.102/KW/PPK-BLU/KO/122902/PIP.MKS-2026
--   (dokumen Kwitansi: PL.102/KW/PPK-BLU/KW/122902/PIP.MKS-2026), jadi ikut aturan nomor tidak boleh kembar.
--   Kuitansi lama yang tidak bernomor tetap boleh kosong, dan nomor yang sudah tersimpan tidak berubah.
--
-- Hanya mengganti satu fungsi baca. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230170000).
-- =====================================================================
begin;

-- Dokumen bernomor satu paket (tanpa surat milik penyedia)
create or replace function app.nomor_paket(p public.paket_pengadaan)
returns table (dok text, nomor text) language sql stable set search_path = ''
as $$
  select x.dok, x.nomor
  from (values
    ('Kwitansi', 'Nota Dinas', p.nd_nomor),
    ('Kwitansi', 'Surat Pesanan', p.sp_nomor),
    ('Kwitansi', 'Nota Pembelian', p.nota_nomor),
    ('Kwitansi', 'BA Pemeriksaan', p.bap_nomor),
    ('Kwitansi', 'BAST', p.bast_nomor),
    ('Kwitansi', 'Kwitansi', p.kw_nomor),
    ('Kontrak', 'Nota Dinas', p.nd_nomor),
    ('Kontrak', 'Dokumen Pengadaan', p.kontrak->'undangan'->>'dokNomor'),
    ('Kontrak', 'Undangan', p.kontrak->'undangan'->>'nomor'),
    ('Kontrak', 'BA Pembukaan', p.kontrak->'evaluasi'->>'bappNomor'),
    ('Kontrak', 'BA Evaluasi', p.kontrak->'evaluasi'->>'baepNomor'),
    ('Kontrak', 'BA Klarifikasi & Negosiasi', p.kontrak->'evaluasi'->>'baktnNomor'),
    ('Kontrak', 'BAHPL', p.kontrak->'evaluasi'->>'bahplNomor'),
    ('Kontrak', 'SPK', p.kontrak->'spk'->>'nomor'),
    ('Kontrak', 'Surat Pesanan', p.kontrak->'spk'->>'spNomor'),
    ('Kontrak', 'BA Pemeriksaan', p.kontrak->'terima'->>'bapNomor'),
    ('Kontrak', 'BAST', p.kontrak->'terima'->>'bastNomor'),
    ('Kontrak', 'BAPHP', p.kontrak->'terima'->>'bsthpNomor'),
    ('Kontrak', 'BA Pembayaran', p.kontrak->'bayar'->>'bapNomor'),
    ('Kontrak', 'Kuitansi', nullif(p.kontrak->'bayar'->>'kwNomor', ''))
  ) as x(alur, dok, nomor)
  where x.alur = p.alur and x.nomor is not null;
$$;
revoke execute on function app.nomor_paket(public.paket_pengadaan) from public, anon, authenticated;

commit;
