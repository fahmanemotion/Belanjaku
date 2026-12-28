-- =====================================================================
-- BELANJAKU v65 — hapus peran Kuasa Pengguna Anggaran & PPSPM
--
-- Kedua peran tidak punya tugas di alur dokumen dan izinnya sama persis dengan Manajemen (hanya melihat).
-- Nama, NIP, dan pangkat KPA di dokumen Kontrak tetap diambil dari Referensi → KPA & DIPA, bukan dari akun.
-- Bila ada akun yang memakai peran ini, akunnya dialihkan ke Manajemen (hak akses tidak berubah).
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor.
-- =====================================================================
update public.pengguna set peran = 'Manajemen' where peran in ('Kuasa Pengguna Anggaran', 'PPSPM');

alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;
delete from public.izin_peran where peran in ('Kuasa Pengguna Anggaran', 'PPSPM');

alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu',
  'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu',
  'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan', 'Manajemen'
]));
