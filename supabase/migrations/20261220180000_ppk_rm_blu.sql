-- =====================================================================
-- Peran PPK dipecah per sumber dana: "PPK RM" dan "PPK BLU".
--
-- - Izin keduanya sama dengan PPK lama (pengadaan.ppk, belanja.lihatSemua, aktivitas.semua).
-- - Dibatasi per dana: paket RM ditangani PPK RM, paket BLU ditangani PPK BLU
--   (dipilih saat Nota Dinas; Kwitansi/BAP/BAST tetap oleh PPK yang tercatat di paket).
-- - Akun PPK lama dipindah ke "PPK BLU" (keputusan pemilik aplikasi, 20 Des 2026:
--   satu-satunya PPK menangani paket BLU PKT-2026-0001).
-- =====================================================================

-- 1. Batasan nilai peran
alter table public.pengguna drop constraint if exists pengguna_peran_check;
alter table public.izin_peran drop constraint if exists izin_peran_peran_check;

-- 2. Izin peran baru = izin PPK lama
insert into public.izin_peran (peran, izin)
select r.peran, ip.izin
from public.izin_peran ip
cross join (values ('PPK RM'), ('PPK BLU')) as r(peran)
where ip.peran = 'PPK'
on conflict do nothing;

-- 3. Akun PPK lama → PPK BLU, lalu hapus peran PPK lama
update public.pengguna set peran = 'PPK BLU' where peran = 'PPK';
delete from public.izin_peran where peran = 'PPK';

alter table public.pengguna add constraint pengguna_peran_check check (peran = any (array[
  'Administrator', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan',
  'Pejabat Pengadaan', 'PPK RM', 'PPK BLU', 'Manajemen'
]));
alter table public.izin_peran add constraint izin_peran_peran_check check (peran = any (array[
  'Administrator', 'Operator Pengadaan', 'Operator Pencairan', 'Operator Pengesahan',
  'Pejabat Pengadaan', 'PPK RM', 'PPK BLU', 'Manajemen'
]));

-- 4. Nota Dinas: PPK penanda tangan harus PPK dari sumber dana paket.
--    Hanya satu baris di simpan_nota_dinas yang diganti (pemilihan PPK); bila pola tidak ditemukan, migrasi gagal.
do $migrasi$
declare
  d text;
  lama constant text := 'v_ppk := app.pilih_pejabat(v_saya, ''PPK'', p_data->>''ppkId'');';
  baru constant text :=
    '-- PPK dibatasi per sumber dana: paket RM → PPK RM, paket BLU → PPK BLU' || chr(10) ||
    '  if v_saya.peran in (''PPK RM'', ''PPK BLU'') and v_saya.peran <> ''PPK '' || v_dana then' || chr(10) ||
    '    raise exception ''Akun % hanya dapat menangani paket sumber dana %'', v_saya.peran, substr(v_saya.peran, 5) using errcode = ''42501'';' || chr(10) ||
    '  end if;' || chr(10) ||
    '  v_ppk := app.pilih_pejabat(v_saya, ''PPK '' || v_dana, p_data->>''ppkId'');';
begin
  d := pg_get_functiondef('public.simpan_nota_dinas(text, jsonb)'::regprocedure);
  if position(lama in d) = 0 then
    raise exception 'simpan_nota_dinas: baris pemilihan PPK tidak ditemukan — migrasi dibatalkan';
  end if;
  execute replace(d, lama, baru);
end
$migrasi$;
