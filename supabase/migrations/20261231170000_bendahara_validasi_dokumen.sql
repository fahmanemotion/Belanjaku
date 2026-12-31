-- =====================================================================
-- BELANJAKU v130 — bendahara juga boleh memvalidasi dokumen asli
--
-- Izin dokumen.validasi diberikan ke Bendahara Pengeluaran & Bendahara Pengeluaran Pembantu, selain Validator Dokumen & Administrator:
-- menandai dokumen disetor, memvalidasi, mengembalikan yang tidak sesuai, dan membuka tahap Validasi Dokumen.
-- Hanya menambah dua baris izin; data lain tidak berubah. Jalankan setelah skrip 20261231160000. Aman dijalankan ulang.
-- =====================================================================
insert into public.izin_peran (peran, izin) values
  ('Bendahara Pengeluaran', 'dokumen.validasi'),
  ('Bendahara Pengeluaran Pembantu', 'dokumen.validasi')
on conflict do nothing;
