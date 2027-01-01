-- =====================================================================
-- v151 — Unggahan FA Detail menimpa unggahan lama di bulan yang sama, supaya database & penyimpanan berkas tidak menumpuk
--        walau diunggah setiap hari.
--   1. terapkan_pok: setelah FA Detail baru tersimpan, unggahan lama dengan tahun & periode yang sama dihapus beserta rinciannya.
--      Yang tersisa satu unggahan terakhir per bulan: dipakai grafik Target vs Realisasi (selisih antarbulan).
--   2. Berkas Excel lama yang tidak lagi dirujuk data mana pun dilaporkan di `berkas_lama`, lalu dihapus aplikasi lewat Storage.
--      Termasuk sisa unggahan yang terputus (lebih dari 1 jam), jadi yang terlewat ikut dibersihkan pada unggahan berikutnya.
--   3. Aturan Storage: yang boleh dihapus hanya berkas yang TIDAK sedang dirujuk (dulu: semua unggahan sendiri, termasuk yang dipakai).
-- Menjalankan skrip ini tidak menghapus data apa pun; penghapusan baru terjadi saat FA Detail bulan yang sama diunggah lagi.
-- Aman dijalankan ulang.
-- =====================================================================
begin;

create or replace function public.terapkan_pok(p_data jsonb, p_file_nama text, p_file_path text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_id bigint;
  u public.pok_unggahan;
  v_akt jsonb;
  v_lama text[];
  v_berkas text[];
begin
  v_saya := app.wajib_izin('pok.unggah', 'mengunggah FA Detail');
  v_id := app.simpan_pok(p_data, p_file_nama, p_file_path, v_saya.id);
  select * into u from public.pok_unggahan where id = v_id;

  -- periode kosong tidak pernah dianggap sama
  with ditimpa as (
    delete from public.pok_unggahan p
    where p.id < v_id and p.tahun = u.tahun and btrim(u.periode) <> '' and lower(btrim(p.periode)) = lower(btrim(u.periode))
    returning p.file_path
  )
  select coalesce(array_agg(file_path) filter (where file_path is not null), '{}') into v_lama from ditimpa;

  select coalesce(array_agg(o.name), '{}') into v_berkas
  from storage.objects o
  where o.bucket_id = 'fa-detail'
    and (o.name = any (v_lama) or o.created_at < now() - interval '1 hour')
    and not exists (select 1 from public.pok_unggahan p where p.file_path = o.name);

  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengunggah FA Detail (Kertas Kerja POK)', null, p_file_nama, null,
    'Periode ' || coalesce(nullif(u.periode, ''), '-') || ' · ' || u.jumlah_mak || ' MAK' ||
    case when u.jumlah_item > 0 then ' · ' || u.jumlah_item || ' item' else '' end ||
    ' · pagu ' || app.rupiah(u.total_pagu) || ' · realisasi ' || app.rupiah(u.total_realisasi));
  return jsonb_build_object('unggahan', v_id, 'aktivitas', jsonb_build_array(v_akt), 'berkas_lama', to_jsonb(v_berkas));
end;
$$;

revoke all on function public.terapkan_pok(jsonb, text, text) from public, anon;
grant execute on function public.terapkan_pok(jsonb, text, text) to authenticated;

drop policy if exists "fa-detail: hapus unggahan sendiri" on storage.objects;
drop policy if exists "fa-detail: hapus berkas yang tidak dipakai" on storage.objects;
create policy "fa-detail: hapus berkas yang tidak dipakai" on storage.objects for delete to authenticated
  using (
    bucket_id = 'fa-detail'
    and (select app.punya_izin('pok.unggah'))
    and not exists (select 1 from public.pok_unggahan p where p.file_path = objects.name)
  );

commit;
