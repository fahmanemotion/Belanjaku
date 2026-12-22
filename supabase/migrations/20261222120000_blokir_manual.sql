-- =====================================================================
-- Blokir anggaran manual per detail (item) Kertas Kerja POK — menu Perencanaan.
--
-- - Diisi Perencanaan / Administrator (izin target.kelola): pilih KRO → RO → Komponen → Sub Komponen → Akun → Detail,
--   lalu isi nilai blokir (≤ pagu detail) dan keterangan.
-- - Kunci: tahun anggaran × kode MAK × nomor item, sehingga tetap berlaku setelah FA Detail diunggah ulang.
--   no_item '' = blokir seluruh MAK (hanya untuk MAK tanpa rincian item).
-- - Blokir manual MENGGANTIKAN Lock Pagu FA Detail SAKTI untuk detail itu; detail tanpa blokir manual memakai Lock Pagu.
--   Sisa anggaran = pagu − blokir efektif − realisasi (dipakai pengesahan & validasi dokumen belanja).
-- - Tercatat di Riwayat Aktivitas; dibaca semua pengguna aktif (realtime).
-- =====================================================================

-- 1. Tabel blokir manual
create table if not exists public.blokir_manual (
  tahun       smallint not null check (tahun between 2020 and 2100),
  kode_mak    text     not null check (kode_mak ~ '^[0-9]{4}\.[A-Z]{3}\.[0-9]{3}\.[0-9]{3}\.[0-9A-Z]{1,3}\.[0-9]{6}$'),
  no_item     text     not null default '' check (length(no_item) <= 20),
  uraian      text     not null default '' check (length(uraian) <= 500),
  nilai       bigint   not null check (nilai > 0 and nilai <= 100000000000000),
  keterangan  text     not null default '' check (length(keterangan) <= 300),
  diubah_oleh uuid references public.pengguna(id),
  updated_at  timestamptz not null default now(),
  primary key (tahun, kode_mak, no_item)
);
create index if not exists blokir_manual_diubah_oleh_idx on public.blokir_manual (diubah_oleh);

alter table public.blokir_manual enable row level security;
revoke all on table public.blokir_manual from public, anon, authenticated;
grant select on table public.blokir_manual to authenticated;
grant all on table public.blokir_manual to service_role;
create policy "pengguna aktif membaca blokir manual" on public.blokir_manual
  for select to authenticated using ((select app.aktif_saya()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'blokir_manual') then
    alter publication supabase_realtime add table public.blokir_manual;
  end if;
end $$;

-- 2. Blokir efektif satu MAK pada satu unggahan FA Detail:
--    Lock Pagu MAK − Lock Pagu item yang diblokir manual + nilai blokir manualnya (hanya item yang ada di unggahan itu);
--    MAK tanpa rincian item: blokir manual seluruh MAK (no_item '') bila ada, selain itu Lock Pagu MAK.
create or replace function app.lock_efektif(p_unggahan bigint, p_kode text, p_lock bigint)
returns bigint language sql stable security definer set search_path = ''
as $$
  with b as (
    select b.no_item, b.nilai,
           (select i.lock from public.pok_item i
             where i.unggahan_id = p_unggahan and i.kode_mak = b.kode_mak and i.no_item = b.no_item
             order by i.urut limit 1) as lock_fa,
           exists (select 1 from public.pok_item i
                    where i.unggahan_id = p_unggahan and i.kode_mak = b.kode_mak and i.no_item = b.no_item) as ada
    from public.blokir_manual b
    join public.pok_unggahan u on u.id = p_unggahan and b.tahun = u.tahun
    where b.kode_mak = p_kode
  )
  select case
    when not exists (select 1 from public.pok_item i where i.unggahan_id = p_unggahan and i.kode_mak = p_kode)
      then coalesce((select b.nilai from b where b.no_item = ''), p_lock)
    else p_lock + coalesce((select sum(b.nilai - coalesce(b.lock_fa, 0)) from b where b.no_item <> '' and b.ada), 0)
  end::bigint
$$;
revoke all on function app.lock_efektif(bigint, text, bigint) from public, anon;

-- 3. Sisa anggaran memakai blokir efektif
create or replace function app.sisa_mak(p_mak text)
returns bigint language sql stable security definer set search_path = ''
as $$
  select m.pagu - app.lock_efektif(m.unggahan_id, m.kode, m.lock) - m.realisasi
  from public.pok_mak m
  join public.pok_unggahan u on u.id = m.unggahan_id and u.aktif
  where m.kode = p_mak
  order by u.tahun desc
  limit 1
$$;

create or replace function app.anggaran_pengesahan(p_ids text[])
returns table (mak text, ada boolean, sisa_fa bigint, terpakai bigint, usul bigint, jumlah integer, berlaku_sejak timestamptz)
language sql stable security definer set search_path = ''
as $$
  with pilih as (
    select k.mak, sum(k.nilai)::bigint as usul, count(*)::integer as jumlah
    from public.pengajuan k
    where k.id = any(p_ids) and k.deleted_at is null and k.pengesahan_nomor is null
    group by k.mak
  ),
  fa as (
    select distinct on (m.kode) m.kode, (m.pagu - app.lock_efektif(m.unggahan_id, m.kode, m.lock) - m.realisasi)::bigint as sisa, u.created_at as diunggah
    from public.pok_mak m
    join public.pok_unggahan u on u.id = m.unggahan_id and u.aktif
    where m.kode in (select p.mak from pilih p)
    order by m.kode, u.tahun desc
  )
  select
    p.mak,
    fa.kode is not null,
    fa.sisa,
    coalesce((
      select sum(k.nilai)
      from public.pengajuan k
      join public.rekap_pengesahan rs on rs.nomor = k.pengesahan_nomor
      where k.mak = p.mak and k.deleted_at is null and rs.created_at >= fa.diunggah
    ), 0)::bigint,
    p.usul,
    p.jumlah,
    fa.diunggah
  from pilih p
  left join fa on fa.kode = p.mak
  order by p.mak
$$;

-- 4. Simpan (tambah / ubah) blokir manual satu detail
create or replace function public.simpan_blokir_manual(p_tahun integer, p_kode_mak text, p_no_item text, p_nilai bigint, p_keterangan text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_u bigint;
  v_pagu bigint;
  v_uraian text;
  v_lama public.blokir_manual;
  v_no text := btrim(coalesce(p_no_item, ''));
  v_ket text := btrim(coalesce(p_keterangan, ''));
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('target.kelola', 'mengisi blokir anggaran');
  if p_nilai is null or p_nilai <= 0 then raise exception 'Nilai blokir harus lebih dari Rp0. Untuk melepas blokir, gunakan tombol Hapus.'; end if;
  if length(v_ket) > 300 then raise exception 'Keterangan blokir maksimal 300 karakter'; end if;
  select u.id into v_u from public.pok_unggahan u where u.aktif and u.tahun = p_tahun;
  if v_u is null then raise exception 'Upload FA Detail TA % terlebih dahulu', p_tahun; end if;

  if v_no = '' then
    if exists (select 1 from public.pok_item i where i.unggahan_id = v_u and i.kode_mak = p_kode_mak) then
      raise exception 'Pilih detail item pada MAK %', p_kode_mak;
    end if;
    select m.pagu, coalesce((select r.uraian from public.pok_uraian r where r.unggahan_id = v_u and r.kode = left(m.kode, length(m.kode) - 7)), m.kode)
      into v_pagu, v_uraian
    from public.pok_mak m where m.unggahan_id = v_u and m.kode = p_kode_mak;
  else
    select i.pagu, i.uraian into v_pagu, v_uraian
    from public.pok_item i where i.unggahan_id = v_u and i.kode_mak = p_kode_mak and i.no_item = v_no
    order by i.urut limit 1;
  end if;
  if v_pagu is null then raise exception 'Detail % pada MAK % tidak ada di FA Detail TA %', nullif(v_no, ''), p_kode_mak, p_tahun; end if;
  if p_nilai > v_pagu then
    raise exception 'Blokir % melebihi pagu detail %', app.rupiah(p_nilai), app.rupiah(v_pagu);
  end if;

  select * into v_lama from public.blokir_manual b where b.tahun = p_tahun and b.kode_mak = p_kode_mak and b.no_item = v_no;
  if v_lama.kode_mak is not null and v_lama.nilai = p_nilai and v_lama.keterangan = v_ket then
    return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb);
  end if;

  insert into public.blokir_manual (tahun, kode_mak, no_item, uraian, nilai, keterangan, diubah_oleh, updated_at)
  values (p_tahun, p_kode_mak, v_no, left(coalesce(v_uraian, ''), 500), p_nilai, v_ket, v_saya.id, now())
  on conflict (tahun, kode_mak, no_item)
  do update set uraian = excluded.uraian, nilai = excluded.nilai, keterangan = excluded.keterangan,
                diubah_oleh = excluded.diubah_oleh, updated_at = now();

  v_akt := app.catat(v_saya.id, case when v_lama.kode_mak is null then 'Buat' else 'Ubah' end, 'Referensi',
                     case when v_lama.kode_mak is null then 'mengisi blokir anggaran' else 'mengubah blokir anggaran' end,
                     p_kode_mak || case when v_no <> '' then '#' || v_no else '' end,
                     left(coalesce(v_uraian, p_kode_mak), 200),
                     case when v_lama.kode_mak is null then null
                          else jsonb_build_array(app.ubah('Blokir', app.rupiah(v_lama.nilai), app.rupiah(p_nilai))) end,
                     'TA ' || p_tahun || ' · MAK ' || p_kode_mak || ' · blokir ' || app.rupiah(p_nilai) || ' dari pagu ' || app.rupiah(v_pagu)
                       || case when v_ket <> '' then ' · ' || v_ket else '' end);
  return jsonb_build_object('berubah', true, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;
revoke all on function public.simpan_blokir_manual(integer, text, text, bigint, text) from public, anon;
grant execute on function public.simpan_blokir_manual(integer, text, text, bigint, text) to authenticated;

-- 5. Hapus blokir manual satu detail (blokir kembali mengikuti Lock Pagu FA Detail)
create or replace function public.hapus_blokir_manual(p_tahun integer, p_kode_mak text, p_no_item text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_lama public.blokir_manual;
  v_no text := btrim(coalesce(p_no_item, ''));
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('target.kelola', 'menghapus blokir anggaran');
  delete from public.blokir_manual b
   where b.tahun = p_tahun and b.kode_mak = p_kode_mak and b.no_item = v_no
  returning * into v_lama;
  if v_lama.kode_mak is null then raise exception 'Blokir manual tidak ditemukan (mungkin sudah dihapus pengguna lain)'; end if;
  v_akt := app.catat(v_saya.id, 'Hapus', 'Referensi', 'menghapus blokir anggaran',
                     p_kode_mak || case when v_no <> '' then '#' || v_no else '' end,
                     left(coalesce(nullif(v_lama.uraian, ''), p_kode_mak), 200), null,
                     'TA ' || p_tahun || ' · MAK ' || p_kode_mak || ' · blokir ' || app.rupiah(v_lama.nilai) || ' dilepas');
  return jsonb_build_object('aktivitas', jsonb_build_array(v_akt));
end;
$$;
revoke all on function public.hapus_blokir_manual(integer, text, text) from public, anon;
grant execute on function public.hapus_blokir_manual(integer, text, text) to authenticated;
