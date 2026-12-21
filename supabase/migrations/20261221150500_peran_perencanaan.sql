-- =====================================================================
-- Peran PERENCANAAN: mengisi target penarikan dana (Hal. III DIPA) dan mengunggah FA Detail SAKTI.
-- Izin: target.kelola, pok.unggah, belanja.lihatSemua, aktivitas.semua.
-- (Operator Pengadaan & Administrator tetap boleh mengunggah FA Detail.)
-- Jalankan di Supabase → SQL Editor (mengganti batasan nilai peran).
-- =====================================================================

alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;
alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan',
  'Pejabat Pengadaan', 'PPK RM', 'PPK BLU', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan',
  'Pejabat Pengadaan', 'PPK RM', 'PPK BLU', 'Manajemen'
]));

insert into public.izin_peran (peran, izin) values
  ('Perencanaan', 'target.kelola'),
  ('Perencanaan', 'pok.unggah'),
  ('Perencanaan', 'belanja.lihatSemua'),
  ('Perencanaan', 'aktivitas.semua')
on conflict do nothing;
