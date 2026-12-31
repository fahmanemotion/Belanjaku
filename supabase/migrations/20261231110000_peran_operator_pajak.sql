-- =====================================================================
-- BELANJAKU v118 — peran baru Operator Pajak
--
-- Operator Pajak mencatat pajak tiap belanja yang sudah dicairkan di menu Pajak (izin pajak.kelola); menu lainnya hanya dilihat.
-- Izin itu dipindahkan dari Operator Pencairan, yang kini hanya melihat rekap pajak. Administrator dan kedua bendahara tetap bisa mencatat.
--
-- Akun dan data yang ada tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261231100000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;

alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu',
  'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan', 'Operator Pajak', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu',
  'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan', 'Operator Pajak', 'Manajemen'
]));

insert into public.izin_peran (peran, izin) values
  ('Operator Pajak', 'pajak.kelola'),
  ('Operator Pajak', 'belanja.lihatSemua'),
  ('Operator Pajak', 'aktivitas.semua')
on conflict do nothing;

delete from public.izin_peran where peran = 'Operator Pencairan' and izin = 'pajak.kelola';

commit;
