-- =====================================================================
-- BELANJAKU — Sinkron lanjutan alur Kontrak (SPK)
--
-- CATATAN: perubahan ini SUDAH ada di database produksi (dibuat bersama alur Kontrak, di luar repo); file ini
-- salinannya agar repo sinkron — diverifikasi md5 terhadap definisi fungsi di database (22 Des 2026).
-- Aman dijalankan ulang: penggantian baris hanya dilakukan bila teks lama masih ada.
--
-- 1. app.arsip_paket: arsip saat dokumen pembayaran terbit kini juga menyimpan bidang penyedia, SK Pejabat
--    Pengadaan, dan salinan data KPA & DIPA tahun anggaran paket (pengaturan) — cetak ulang tidak berubah
--    walau Referensi → KPA & DIPA diganti kemudian.
-- 2. simpan_nota_dinas: pesan "tahap berikutnya sudah terbit" (berlaku untuk alur Kwitansi & Kontrak), dan
--    harga penawaran (hargaTawar) ikut diabaikan saat memeriksa apakah daftar barang berubah.
-- 3. app.wajib_pemilik & hapus_paket: pesan umum untuk kedua alur.
-- =====================================================================

create or replace function app.arsip_paket(p public.paket_pengadaan)
returns jsonb language sql stable security definer set search_path = ''
as $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'penyedia', (select jsonb_build_object('id', v.id, 'nama', v.nama, 'pimpinan', v.pimpinan, 'jabatan', v.jabatan,
                   'alamat', v.alamat, 'kota', v.kota, 'npwp', v.npwp, 'bank', v.bank, 'rekening', v.rekening, 'bidang', v.bidang)
                 from public.penyedia v where v.id = p.penyedia_id),
    'ppk', (select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'nama', u.nama, 'nip', u.nip, 'pangkat', u.pangkat,
              'skNomor', u.sk_nomor, 'skTanggal', to_char(u.sk_tanggal, 'YYYY-MM-DD')))
            from public.pengguna u where u.id = p.ppk_id),
    'pp', (select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'nama', u.nama, 'nip', u.nip, 'pangkat', u.pangkat,
             'skNomor', u.sk_nomor, 'skTanggal', to_char(u.sk_tanggal, 'YYYY-MM-DD')))
           from public.pengguna u where u.id = p.pp_id),
    'pengaturan', app.json_pengaturan(p.tahun)
  ))
$function$;
revoke all on function app.arsip_paket(public.paket_pengadaan) from public, anon, authenticated;

do $migrasi$
declare
  d text;
  procedure_ganti constant text[][] := array[
    ['public.simpan_nota_dinas(text, jsonb)',
     'Nota dinas % tidak bisa diubah karena Surat Pesanan sudah terbit. Minta Pejabat Pengadaan membatalkan Surat Pesanan lebih dulu.',
     'Nota dinas % tidak bisa diubah karena tahap berikutnya sudah terbit. Minta Pejabat Pengadaan membatalkannya lebih dulu.'],
    ['public.simpan_nota_dinas(text, jsonb)',
     'jsonb_agg(e.value - ''harga'' order by e.ordinality)',
     'jsonb_agg(e.value - ''harga'' - ''hargaTawar'' order by e.ordinality)'],
    ['app.wajib_pemilik(text, public.pengguna, text)',
     'ubah atau batalkan kwitansinya lewat modul Pengadaan',
     'ubah atau batalkan lewat modul Pengadaan'],
    ['public.hapus_paket(text, text)',
     'Paket % tidak bisa dihapus karena Surat Pesanan sudah terbit. Minta Pejabat Pengadaan membatalkan Surat Pesanan lebih dulu.',
     'Paket % tidak bisa dihapus karena tahap berikutnya sudah terbit. Minta Pejabat Pengadaan membatalkannya lebih dulu.']
  ];
  i int;
begin
  for i in 1 .. array_length(procedure_ganti, 1) loop
    d := pg_get_functiondef(procedure_ganti[i][1]::regprocedure);
    if position(procedure_ganti[i][3] in d) = 0 then
      if position(procedure_ganti[i][2] in d) = 0 then
        raise exception '%: teks yang akan diganti tidak ditemukan — migrasi dibatalkan', procedure_ganti[i][1];
      end if;
      execute replace(d, procedure_ganti[i][2], procedure_ganti[i][3]);
    end if;
  end loop;
end
$migrasi$;
