-- =====================================================================
-- BELANJAKU v63 — peran sesuai susunan pengelola anggaran
--
-- Peran baru:
--   Bendahara Pengeluaran          : mencairkan DAN mengesahkan (Operator Pencairan & Operator Pengesahan membantu tugasnya)
--   Bendahara Pengeluaran Pembantu : sama dengan Bendahara Pengeluaran
--   Kuasa Pengguna Anggaran, PPSPM : memantau (sama dengan Manajemen)
--   Pejabat Pengadaan RM / Pejabat Pengadaan BLU       : pengganti "Pejabat Pengadaan", dibatasi per sumber dana seperti PPK
--
-- Akun "Pejabat Pengadaan" yang ada menjadi "Pejabat Pengadaan RM" (sesuai susunan pengelola anggaran 2026).
-- Setelah migrasi ini, paket BLU memerlukan akun "Pejabat Pengadaan BLU".
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor, SEBELUM menerbitkan versi aplikasinya.
-- =====================================================================

-- 1. Izin peran
alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;

insert into public.izin_peran (peran, izin) values
  ('Bendahara Pengeluaran', 'belanja.lihatSemua'), ('Bendahara Pengeluaran', 'aktivitas.semua'),
  ('Bendahara Pengeluaran', 'pencairan.rekap'), ('Bendahara Pengeluaran', 'pengesahan.sahkan'),
  ('Bendahara Pengeluaran Pembantu', 'belanja.lihatSemua'), ('Bendahara Pengeluaran Pembantu', 'aktivitas.semua'),
  ('Bendahara Pengeluaran Pembantu', 'pencairan.rekap'), ('Bendahara Pengeluaran Pembantu', 'pengesahan.sahkan'),
  ('Kuasa Pengguna Anggaran', 'belanja.lihatSemua'), ('Kuasa Pengguna Anggaran', 'aktivitas.semua'),
  ('PPSPM', 'belanja.lihatSemua'), ('PPSPM', 'aktivitas.semua'),
  ('Pejabat Pengadaan RM', 'belanja.lihatSemua'), ('Pejabat Pengadaan RM', 'aktivitas.semua'), ('Pejabat Pengadaan RM', 'pengadaan.pp'),
  ('Pejabat Pengadaan BLU', 'belanja.lihatSemua'), ('Pejabat Pengadaan BLU', 'aktivitas.semua'), ('Pejabat Pengadaan BLU', 'pengadaan.pp')
on conflict do nothing;

update public.pengguna set peran = 'Pejabat Pengadaan RM' where peran = 'Pejabat Pengadaan';
delete from public.izin_peran where peran = 'Pejabat Pengadaan';

alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'Kuasa Pengguna Anggaran', 'PPSPM', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu',
  'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'Kuasa Pengguna Anggaran', 'PPSPM', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu',
  'Perencanaan', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan', 'Manajemen'
]));

-- 2. Pejabat Pengadaan penanda tangan harus dari sumber dana paket
create or replace function app.pilih_pp(v_saya public.pengguna, p_dana text, p_id text)
returns uuid language plpgsql stable security definer set search_path = ''
as $$
begin
  if v_saya.peran in ('Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU') and v_saya.peran <> 'Pejabat Pengadaan ' || p_dana then
    raise exception 'Akun % hanya dapat menangani paket sumber dana %', v_saya.peran, substr(v_saya.peran, 19) using errcode = '42501';
  end if;
  return app.pilih_pejabat(v_saya, 'Pejabat Pengadaan ' || p_dana, p_id);
end;
$$;
revoke execute on function app.pilih_pp(public.pengguna, text, text) from public, anon, authenticated;

-- 3. Surat Pesanan (Kwitansi) dan Undangan (Kontrak): satu baris pemilihan pejabat yang diganti;
--    bila polanya tidak ditemukan, seluruh migrasi dibatalkan.
do $migrasi$
declare
  f regprocedure;
  d text;
  lama constant text := 'app.pilih_pejabat(v_saya, ''Pejabat Pengadaan'', p_data->>''ppId'')';
  baru constant text := 'app.pilih_pp(v_saya, p.dana, p_data->>''ppId'')';
begin
  foreach f in array array['public.simpan_pesanan(text, jsonb)'::regprocedure, 'public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure] loop
    d := pg_get_functiondef(f);
    if position(baru in d) > 0 then continue; end if;
    if position(lama in d) = 0 then
      raise exception '%: baris pemilihan Pejabat Pengadaan tidak ditemukan — migrasi dibatalkan', f;
    end if;
    execute replace(d, lama, baru);
  end loop;
end
$migrasi$;
