-- =====================================================================
-- BELANJAKU v161 — Catatan harian realisasi FA Detail, untuk filter rentang tanggal di Dashboard
--   FA Detail diunggah setiap hari dan menimpa unggahan bulan yang sama (v151), jadi angka per harinya tidak tersimpan.
--   1. Tabel realisasi_harian: jumlah realisasi per sumber dana × jenis belanja pada hari itu, paling banyak 6 baris per hari
--      (±1.500 baris setahun), bukan salinan FA Detail.
--   2. terapkan_pok: setiap unggahan FA Detail mencatatnya sendiri. Diunggah lagi di hari yang sama: catatan hari itu diganti.
--      Tanggalnya = tanggal unggah (waktu Makassar), paling lambat akhir bulan periodenya.
--   3. realisasi_rentang: realisasi satu rentang = angka unggahan terakhir di rentang itu dikurangi unggahan terakhir sebelumnya.
--   4. FA Detail yang sudah ada dicatat satu kali sebagai titik awal.
-- Tidak mengubah FA Detail, belanja, maupun data lain. Aman dijalankan ulang. Jalankan di Supabase → SQL Editor
-- SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

create table if not exists public.realisasi_harian (
  tahun smallint not null,
  tanggal date not null,
  dana text not null check (dana in ('RM', 'BLU')),
  jenis text not null check (jenis in ('Pegawai', 'Barang', 'Modal')),
  realisasi bigint not null,
  primary key (tahun, tanggal, dana, jenis),
  check (extract(year from tanggal) = tahun)
);
comment on table public.realisasi_harian is 'Realisasi kumulatif FA Detail (SP2D) per hari unggah, per sumber dana × jenis belanja';

alter table public.realisasi_harian enable row level security;
revoke all on public.realisasi_harian from public, anon, authenticated;
grant select on public.realisasi_harian to authenticated;
drop policy if exists "realisasi_harian: pengguna aktif membaca" on public.realisasi_harian;
create policy "realisasi_harian: pengguna aktif membaca" on public.realisasi_harian for select to authenticated using ((select app.aktif_saya()));

create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.realisasi_harian for each row execute function app.kunci_tahun_lewat('tahun');

-- Rumus dana & jenis sama dengan realisasi_fa_detail dan pagu_per_jenis
create or replace function app.catat_realisasi_harian(p_unggahan bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.pok_unggahan;
  v_bulan integer;
  v_tanggal date;
begin
  select * into strict u from public.pok_unggahan where id = p_unggahan;
  v_bulan := array_position(array['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'],
    lower(split_part(btrim(u.periode), ' ', 1)));
  v_tanggal := greatest(make_date(u.tahun, 1, 1), least(
    (u.created_at at time zone 'Asia/Makassar')::date,
    (make_date(u.tahun, coalesce(v_bulan, 12), 1) + interval '1 month' - interval '1 day')::date));
  delete from public.realisasi_harian h where h.tahun = u.tahun and h.tanggal = v_tanggal;
  insert into public.realisasi_harian (tahun, tanggal, dana, jenis, realisasi)
  select u.tahun, v_tanggal, x.dana, x.jenis, sum(x.realisasi)
  from (
    select case when left(m.akun, 3) in ('525', '537') then 'BLU' else 'RM' end as dana,
           case left(m.akun, 2) when '51' then 'Pegawai' when '52' then 'Barang' when '53' then 'Modal' end as jenis,
           m.realisasi
    from public.pok_mak m where m.unggahan_id = u.id
  ) x
  where x.jenis is not null
  group by x.dana, x.jenis;
end;
$$;
revoke all on function app.catat_realisasi_harian(bigint) from public, anon, authenticated;

-- Sama dengan v151, ditambah satu baris: catat_realisasi_harian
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
  perform app.catat_realisasi_harian(v_id);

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

  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengunggah FA Detail (POK Detail)', null, p_file_nama, null,
    'Periode ' || coalesce(nullif(u.periode, ''), '-') || ' · ' || u.jumlah_mak || ' MAK' ||
    case when u.jumlah_item > 0 then ' · ' || u.jumlah_item || ' item' else '' end ||
    ' · pagu ' || app.rupiah(u.total_pagu) || ' · realisasi ' || app.rupiah(u.total_realisasi));
  return jsonb_build_object('unggahan', v_id, 'aktivitas', jsonb_build_array(v_akt), 'berkas_lama', to_jsonb(v_berkas));
end;
$$;
revoke all on function public.terapkan_pok(jsonb, text, text) from public, anon;
grant execute on function public.terapkan_pok(jsonb, text, text) to authenticated;

-- awal = unggahan terakhir sebelum rentang (null: belum ada, jadi dihitung sejak awal tahun); akhir = unggahan terakhir di dalam rentang
create or replace function public.realisasi_rentang(p_tahun integer, p_dari date, p_sampai date)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with b as (
    select (select max(h.tanggal) from public.realisasi_harian h where h.tahun = p_tahun and h.tanggal < p_dari) as awal,
           (select max(h.tanggal) from public.realisasi_harian h where h.tahun = p_tahun and h.tanggal between p_dari and p_sampai) as akhir
  )
  select jsonb_build_object('awal', b.awal, 'akhir', b.akhir, 'rincian', coalesce((
    select jsonb_agg(jsonb_build_object('dana', x.dana, 'jenis', x.jenis, 'nilai', x.nilai))
    from (
      select h.dana, h.jenis, sum(case when h.tanggal = b.akhir then h.realisasi else -h.realisasi end) as nilai
      from public.realisasi_harian h
      where b.akhir is not null and h.tahun = p_tahun and h.tanggal in (b.awal, b.akhir)
      group by h.dana, h.jenis
    ) x), '[]'::jsonb))
  from b
$$;
revoke all on function public.realisasi_rentang(integer, date, date) from public, anon;
grant execute on function public.realisasi_rentang(integer, date, date) to authenticated;

-- titik awal dari FA Detail yang sudah ada (yang belum pernah dicatat), dari yang paling lama
do $$
declare v_id bigint;
begin
  if not exists (select 1 from public.realisasi_harian) then
    for v_id in select id from public.pok_unggahan order by id loop
      perform app.catat_realisasi_harian(v_id);
    end loop;
  end if;
end $$;

commit;

select (select count(*) from public.realisasi_harian) as baris_catatan,
       (select count(distinct (tahun, tanggal)) from public.realisasi_harian) as jumlah_tanggal,
       has_table_privilege('anon', 'public.realisasi_harian', 'select') = false
         and has_table_privilege('authenticated', 'public.realisasi_harian', 'insert') = false
         and has_function_privilege('authenticated', 'app.catat_realisasi_harian(bigint)', 'execute') = false as aman;
