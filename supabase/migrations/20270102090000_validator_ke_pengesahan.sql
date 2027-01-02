-- =====================================================================
-- BELANJAKU v152 — tugas Validator Dokumen digabung ke Operator Pengesahan
--   1. Operator Pengesahan mendapat izin dokumen.validasi (menu Validasi, dan membuka tahap Validasi Dokumen).
--      Kedua bendahara & Administrator sudah memilikinya dan tidak berubah.
--   2. Peran Validator Dokumen dihapus dari pilihan. Belum ada akun yang memakainya; bila ternyata ada, akunnya menjadi Manajemen
--      (hanya melihat), karena Operator Pengesahan dibatasi satu akun aktif.
--   3. Pesan penolakan yang menyebut Validator Dokumen menyebut Operator Pengesahan atau bendahara. Isi fungsinya selain itu tidak berubah.
-- Tidak menyentuh data kegiatan. Aman dijalankan ulang. Jalankan di Supabase → SQL Editor.
-- =====================================================================
begin;

alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;

update public.pengguna set peran = 'Manajemen' where peran = 'Validator Dokumen';
delete from public.izin_peran where peran = 'Validator Dokumen';
insert into public.izin_peran (peran, izin) values ('Operator Pengesahan', 'dokumen.validasi') on conflict do nothing;

alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu', 'Perencanaan', 'Operator Pengadaan',
  'Operator Pencairan', 'Operator Pengesahan', 'Operator Pajak', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'PPK RM', 'PPK BLU', 'Pejabat Pengadaan RM', 'Pejabat Pengadaan BLU',
  'Bendahara Pengeluaran', 'Bendahara Pengeluaran Pembantu', 'Perencanaan', 'Operator Pengadaan',
  'Operator Pencairan', 'Operator Pengesahan', 'Operator Pajak', 'Manajemen'
]));

do $$
declare f record;
begin
  for f in
    select p.oid from pg_proc p
    where p.oid in (select q.oid from pg_proc q join pg_namespace n on n.oid = q.pronamespace
                    where (n.nspname, q.proname) in (('app', 'cegah_hitung_pajak'), ('app', 'cegah_maju'), ('public', 'buka_perubahan')))
      and p.prosrc like '%Validator Dokumen%'
  loop
    execute replace(pg_get_functiondef(f.oid), 'Validator Dokumen', 'Operator Pengesahan atau bendahara');
  end loop;
end $$;

commit;

select string_agg(peran, ', ' order by peran) as yang_bisa_memvalidasi_dokumen,
       not exists (select 1 from public.izin_peran where peran = 'Validator Dokumen') as peran_lama_sudah_dihapus
from public.izin_peran where izin = 'dokumen.validasi';
