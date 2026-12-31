-- =====================================================================
-- BELANJAKU v133 — batas nilai HPS untuk SPK: BLU Rp500 juta, RM Rp200 juta
--
-- Nota Dinas alur SPK ditolak bila total HPS (termasuk PPN bila dicentang) di atas batas sumber dananya, sama seperti batas Rp50 juta di Kwitansi.
-- Tepat sebesar batasnya masih boleh. Berlaku untuk paket baru dan saat mengubah Nota Dinas (termasuk mengganti sumber dananya).
-- Hanya fungsi simpan_nota_dinas_kontrak yang diganti; data tidak diubah. Aman dijalankan ulang. Jalankan sebelum menerbitkan v133.
-- =====================================================================
begin;

create or replace function public.simpan_nota_dinas_kontrak(p_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  r jsonb;
  k jsonb := p_data->'kontrak';
  v_id text;
  v_nd jsonb;
  v_jns text;
  v_hps bigint;
  v_dana text;
  v_batas bigint;
  v_ubah jsonb;
  v_akt jsonb;
  v_label constant jsonb := '{"kegiatan":"Nama kegiatan","jenis":"Jenis pengadaan","pagu":"Pagu anggaran","jangkaHari":"Jangka waktu (hari)","syarat":"Bidang/sub bidang","jnsPkr":"Jenis pekerjaan"}';
begin
  v_saya := app.wajib_izin('pengadaan.ppk', 'menerbitkan nota dinas pengadaan');
  if k is null or jsonb_typeof(k) <> 'object' then raise exception 'Isian kontrak tidak valid'; end if;
  v_nd := jsonb_build_object(
    'kegiatan', app.teks_isian(k->>'kegiatan', 'Nama kegiatan', 3, 300),
    'jenis', app.teks_isian(k->>'jenis', 'Jenis pengadaan', 3, 100),
    'pagu', app.bulat_isian(k->>'pagu', 'Pagu anggaran', 1, 1000000000000),
    'jangkaHari', app.bulat_isian(k->>'jangkaHari', 'Jangka waktu pelaksanaan', 1, 365),
    'syarat', app.teks_isian(k->>'syarat', 'Bidang/sub bidang penyedia', 3, 300));
  if p_id is not null then
    select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
    if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
    if p.alur <> 'Kontrak' then raise exception 'Paket % memakai alur Kwitansi', p_id; end if;
  end if;
  v_jns := coalesce(nullif(btrim(k->>'jnsPkr'), ''), p.kontrak->'nd'->>'jnsPkr', 'BRG');
  if v_jns not in ('BRG', 'KONST') then raise exception 'Jenis pekerjaan harus BRG atau KONST'; end if;
  v_nd := v_nd || jsonb_build_object('jnsPkr', v_jns);

  r := app.simpan_nota_dinas_inti(p_id, p_data, 'Kontrak');
  v_id := r->'paket'->>'id';
  select app.total_ppn(app.jumlah_item(x.item, 'hargaHps'), x.ppn), x.dana into v_hps, v_dana from public.paket_pengadaan x where x.id = v_id;
  -- galat di sini membatalkan seluruh penyimpanan, termasuk nomor paket dan catatan aktivitasnya
  v_batas := case v_dana when 'BLU' then 500000000 else 200000000 end; -- sama dengan BATAS_SPK di lib/pengadaan.ts
  if v_hps > v_batas then
    raise exception 'Total HPS % di atas Rp% juta. SPK % paling banyak Rp% juta, jadi tidak bisa disimpan sebagai SPK.', app.rupiah(v_hps), v_batas / 1000000, v_dana, v_batas / 1000000;
  end if;
  if v_hps > (v_nd->>'pagu')::bigint then
    raise exception 'Total HPS % melebihi pagu anggaran %', app.rupiah(v_hps), app.rupiah((v_nd->>'pagu')::bigint);
  end if;

  if p_id is null then
    update public.paket_pengadaan set alur = 'Kontrak', kontrak = jsonb_build_object('nd', v_nd) where id = v_id;
    return r || jsonb_build_object('paket', app.json_paket(v_id));
  end if;

  v_ubah := app.beda_tahap('{"jnsPkr":"BRG"}'::jsonb || (p.kontrak->'nd'), v_nd, v_label); -- paket lama tanpa jnsPkr = BRG
  if jsonb_array_length(v_ubah) = 0 then return r || jsonb_build_object('paket', app.json_paket(v_id)); end if;
  update public.paket_pengadaan set kontrak = kontrak || jsonb_build_object('nd', v_nd) where id = v_id;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengubah data kontrak pada nota dinas', v_id, r->'paket'->>'pekerjaan', v_ubah, null, r->'paket'->>'unit');
  return r || jsonb_build_object('berubah', (r->>'berubah')::int + jsonb_array_length(v_ubah), 'paket', app.json_paket(v_id),
                                 'aktivitas', (r->'aktivitas') || jsonb_build_array(v_akt));
end;
$function$;

revoke all on function public.simpan_nota_dinas_kontrak(text, jsonb) from public, anon;
grant execute on function public.simpan_nota_dinas_kontrak(text, jsonb) to authenticated;

commit;

-- Hasilnya harus true
select position('v_batas' in pg_get_functiondef('public.simpan_nota_dinas_kontrak(text, jsonb)'::regprocedure)) > 0 as batas_spk_terpasang;
