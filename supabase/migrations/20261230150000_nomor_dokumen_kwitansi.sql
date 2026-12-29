-- =====================================================================
-- BELANJAKU v90 — nomor dokumen Kwitansi
--
--   Nomor dokumen Kwitansi: PL.102/<kode dokumen>/PPK-<dana>/KW/<bulan><tanggal><urut>/PIP.MKS-<tahun>
--   Kode dokumen: HPS (Nota Dinas), SP, NT (Nota Pembelian), BAPP, BAST, KW. Nomornya disusun aplikasi atau ditulis pengguna.
--
--   1. Nota Pembelian kini bernomor: kolom nota_nomor (kosong untuk nota yang sudah ada).
--   2. simpan_pembelian menerima notaNomor. Isian tanpa nomor (aplikasi sebelum v90) tetap diterima.
--   3. Nomor berpola di atas tidak bisa dipakai dua paket, walaupun dua orang menyimpan bersamaan. Nomor lama atau yang
--      ditulis dengan pola lain tidak diperiksa.
--
-- Data paket yang sudah ada tidak diubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip v85).
-- =====================================================================
begin;

alter table public.paket_pengadaan add column if not exists nota_nomor text;

create or replace view public.v_paket with (security_invoker = true) as
select
  p.id, p.tahun, p.tahap, p.pekerjaan, p.unit, p.dana, p.mak, p.item, p.ppn,
  jsonb_build_object('nomor', p.nd_nomor, 'tanggal', p.nd_tanggal) as nd,
  p.ppk_id as "ppkId",
  p.pp_id as "ppId",
  p.penyedia_id as "penyediaId",
  case when p.sp_nomor is null then null
       else jsonb_build_object('nomor', p.sp_nomor, 'tanggal', p.sp_tanggal, 'batasHari', p.sp_batas_hari) end as sp,
  case when p.nota_tanggal is null then null
       else jsonb_build_object('nomor', p.nota_nomor, 'tanggal', p.nota_tanggal, 'ppn', p.ppn_beli) end as nota,
  case when p.kw_nomor is null then null
       else jsonb_build_object('nomor', p.kw_nomor, 'tanggal', p.kw_tanggal) end as kwitansi,
  case when p.bap_nomor is null then null
       else jsonb_build_object('nomor', p.bap_nomor, 'tanggal', p.bap_tanggal, 'centang', p.bap_centang) end as bap,
  case when p.bast_nomor is null then null
       else jsonb_build_object('nomor', p.bast_nomor, 'tanggal', p.bast_tanggal) end as bast,
  p.pengajuan_id as "pengajuanId",
  p.arsip,
  p.dibuat_oleh as "dibuatOleh",
  to_char(p.created_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS') as "dibuatPada",
  to_char(p.updated_at at time zone 'Asia/Makassar', 'YYYY-MM-DD"T"HH24:MI:SS') as "diubahPada",
  p.alur,
  p.kontrak,
  p.validasi
from public.paket_pengadaan p
where p.deleted_at is null;

-- Sama dengan yang berjalan sejak v80 (harga desimal & baris judul), ditambah nomor nota
create or replace function public.simpan_pembelian(p_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  v_baru boolean;
  v_tanggal date;
  v_ppn boolean;
  v_nomor text;
  v_harga jsonb := p_data->'harga';
  v_item jsonb := '[]'::jsonb;
  v_total bigint;
  v_total_lama bigint;
  v_hps bigint;
  v_ubah jsonb := '[]'::jsonb;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pengadaan.pp', 'mencatat nota pembelian');
  select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  if p.alur <> 'Kwitansi' then raise exception 'Paket % memakai alur Kontrak (SPK)', p_id; end if;
  if p.tahap = 1 then raise exception 'Terbitkan Surat Pesanan % lebih dulu sebelum mencatat nota pembelian', p_id; end if;
  if p.tahap = 4 then
    raise exception 'Nota pembelian % tidak bisa diubah karena Kwitansi sudah terbit. Minta PPK membatalkan Kwitansi lebih dulu.', p_id;
  end if;
  v_baru := p.tahap = 2;
  perform app.wajib_pejabat_paket(v_saya, p.pp_id, 'Pejabat Pengadaan', case when v_baru then 'mencatat nota pembelian' else 'mengubah nota pembelian' end, p_id);
  v_tanggal := app.tanggal_isian(p_data->>'notaTanggal', 'Tanggal nota pembelian');
  if v_tanggal < p.sp_tanggal then raise exception 'Tanggal nota pembelian tidak boleh sebelum tanggal surat pesanan (%)', app.tgl(p.sp_tanggal); end if;
  if extract(year from v_tanggal) <> p.tahun then raise exception 'Tanggal nota pembelian harus pada tahun anggaran %', p.tahun; end if;
  v_ppn := coalesce((p_data->>'ppn')::boolean, p.ppn);
  -- tanpa isian nomor (aplikasi sebelum v90): nomor yang sudah ada dipertahankan
  v_nomor := case when p_data ? 'notaNomor' then app.nomor_isian(p_data->>'notaNomor', 'Nomor nota pembelian') else p.nota_nomor end;
  v_item := app.pasang_harga(p.item, v_harga, 'harga', 'harga satuan pembelian');
  v_total := app.total_ppn(app.jumlah_item(v_item, 'harga'), v_ppn);
  v_hps := app.total_ppn(app.jumlah_item(p.item, 'hargaHps'), p.ppn);
  if v_total > v_hps then
    raise exception 'Total pembelian % melebihi HPS %', app.rupiah(v_total), app.rupiah(v_hps);
  end if;

  if v_baru then
    update public.paket_pengadaan set tahap = 3, nota_nomor = v_nomor, nota_tanggal = v_tanggal, ppn_beli = v_ppn, item = v_item where id = p_id;
    v_akt := app.catat(v_saya.id, 'Status', 'Pengadaan', 'mencatat nota pembelian', p_id, p.pekerjaan, null,
      'Nota ' || coalesce(v_nomor || ' · ', '') || app.tgl(v_tanggal) || ' · ' || app.rupiah(v_total) || case when v_ppn then ' (termasuk PPN 11%)' else '' end, p.unit);
    return jsonb_build_object('berubah', 1, 'paket', app.json_paket(p_id), 'aktivitas', jsonb_build_array(v_akt));
  end if;

  v_total_lama := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn_beli);
  if p.nota_nomor is distinct from v_nomor then v_ubah := v_ubah || app.ubah('No. nota', coalesce(p.nota_nomor, '—'), v_nomor); end if;
  if p.nota_tanggal <> v_tanggal then v_ubah := v_ubah || app.ubah('Tanggal nota', app.tgl(p.nota_tanggal), app.tgl(v_tanggal)); end if;
  if p.ppn_beli <> v_ppn then v_ubah := v_ubah || app.ubah('PPN 11%', case when p.ppn_beli then 'Ya' else 'Tidak' end, case when v_ppn then 'Ya' else 'Tidak' end); end if;
  if p.item <> v_item then v_ubah := v_ubah || app.ubah('Total pembelian', app.rupiah(v_total_lama), app.rupiah(v_total)); end if;
  if jsonb_array_length(v_ubah) = 0 then
    return jsonb_build_object('berubah', 0, 'paket', app.json_paket(p_id), 'aktivitas', '[]'::jsonb);
  end if;
  update public.paket_pengadaan set nota_nomor = v_nomor, nota_tanggal = v_tanggal, ppn_beli = v_ppn, item = v_item where id = p_id;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengubah nota pembelian', p_id, p.pekerjaan, v_ubah, null, p.unit);
  return jsonb_build_object('berubah', jsonb_array_length(v_ubah), 'paket', app.json_paket(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

create or replace function app.cegah_nomor_kwitansi_ganda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_nomor text;
  v_lain text;
begin
  for v_nomor in
    select x.baru
    from (values
      (new.nd_nomor, case when tg_op = 'UPDATE' then old.nd_nomor end),
      (new.sp_nomor, case when tg_op = 'UPDATE' then old.sp_nomor end),
      (new.nota_nomor, case when tg_op = 'UPDATE' then old.nota_nomor end),
      (new.bap_nomor, case when tg_op = 'UPDATE' then old.bap_nomor end),
      (new.bast_nomor, case when tg_op = 'UPDATE' then old.bast_nomor end),
      (new.kw_nomor, case when tg_op = 'UPDATE' then old.kw_nomor end)
    ) as x(baru, lama)
    where x.baru is distinct from x.lama
      and x.baru ~ '^PL\.102/[A-Z]+/PPK-(RM|BLU)/KW/[^/]+/PIP\.MKS-[0-9]{4}$'
  loop
    -- dua penyimpanan bersamaan diperiksa bergantian
    perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
    select k.id into v_lain
    from public.paket_pengadaan k
    where k.id <> new.id and k.deleted_at is null
      and v_nomor in (k.nd_nomor, k.sp_nomor, k.nota_nomor, k.bap_nomor, k.bast_nomor, k.kw_nomor)
    limit 1;
    if v_lain is not null then
      raise exception 'Nomor % sudah dipakai paket %. Coba simpan lagi (nomor otomatis akan maju) atau tulis nomor lain.', v_nomor, v_lain;
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function app.cegah_nomor_kwitansi_ganda() from public, anon, authenticated;

create or replace trigger cegah_nomor_kwitansi_ganda
  before insert or update of nd_nomor, sp_nomor, nota_nomor, bap_nomor, bast_nomor, kw_nomor on public.paket_pengadaan
  for each row execute function app.cegah_nomor_kwitansi_ganda();

commit;
