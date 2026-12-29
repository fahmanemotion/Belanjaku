-- =====================================================================
-- BELANJAKU v84 — batas Kwitansi Rp50 juta & hak unggah FA Detail
--
--   1. Nota Dinas alur Kwitansi ditolak bila total HPS (termasuk PPN bila dicentang) di atas Rp50.000.000; pakai SPK.
--      Berlaku untuk paket baru dan saat mengubah Nota Dinas. Paket yang sudah lanjut ke tahap berikutnya tidak berubah.
--      SPK (simpan_nota_dinas_kontrak) tidak terpengaruh.
--   2. Operator Pengadaan tidak lagi mengunggah FA Detail; hanya Perencanaan dan Administrator.
--
-- Data paket, belanja, dan FA Detail tidak diubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip v83).
-- =====================================================================
begin;

create or replace function public.simpan_nota_dinas(p_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  c_batas constant bigint := 50000000; -- sama dengan BATAS_KWITANSI di lib/pengadaan.ts
  r jsonb;
  v_total bigint;
begin
  r := app.simpan_nota_dinas_inti(p_id, p_data, 'Kwitansi');
  select app.total_ppn(app.jumlah_item(x.item, 'hargaHps'), x.ppn) into v_total
  from public.paket_pengadaan x where x.id = r->'paket'->>'id';
  -- galat di sini membatalkan seluruh penyimpanan, termasuk nomor paket dan catatan aktivitasnya
  if v_total > c_batas then
    raise exception 'Total HPS % di atas Rp50 juta. Kwitansi paling banyak Rp50 juta; buat paket ini sebagai SPK.', app.rupiah(v_total);
  end if;
  return r;
end;
$function$;

delete from public.izin_peran where izin = 'pok.unggah' and peran not in ('Administrator', 'Perencanaan');

commit;
