-- =====================================================================
-- Target Penarikan Dana (Halaman III DIPA) per jenis belanja per bulan.
--
-- - Perencanaan: mengisi target penarikan dana dan mengunggah FA Detail SAKTI (Kertas Kerja POK).
--   Izin: target.kelola (baru), pok.unggah, belanja.lihatSemua, aktivitas.semua.
-- - Administrator juga mendapat target.kelola.
-- - Unggah FA Detail: Perencanaan, Operator Pengadaan, dan Administrator (keputusan pemilik aplikasi, 21 Des 2026).
-- - Tabel target_penarikan: tahun × sumber dana × jenis belanja × bulan → nilai (rupiah).
--   Baris yang berlaku: Pegawai/Barang/Modal (RM), Barang/Modal (BLU) — sama dengan jenis yang dihitung dari kode akun.
-- - Diisi lewat RPC simpan_target_penarikan (tercatat di Riwayat Aktivitas); dibaca semua pengguna aktif.
-- =====================================================================

-- 1. Administrator boleh mengisi target (peran Perencanaan: migrasi 20261221150500_peran_perencanaan.sql)
insert into public.izin_peran (peran, izin) values ('Administrator', 'target.kelola') on conflict do nothing;

-- 2. Target penarikan dana (Halaman III DIPA)
create table if not exists public.target_penarikan (
  tahun       smallint not null check (tahun between 2020 and 2100),
  dana        text     not null check (dana in ('RM', 'BLU')),
  jenis       text     not null check (jenis in ('Pegawai', 'Barang', 'Modal')),
  bulan       smallint not null check (bulan between 1 and 12),
  nilai       bigint   not null default 0 check (nilai between 0 and 100000000000000),
  diubah_oleh uuid references public.pengguna(id),
  updated_at  timestamptz not null default now(),
  primary key (tahun, dana, jenis, bulan),
  constraint target_penarikan_jenis_dana check (not (dana = 'BLU' and jenis = 'Pegawai'))
);
create index if not exists target_penarikan_diubah_oleh_idx on public.target_penarikan (diubah_oleh);

alter table public.target_penarikan enable row level security;
revoke all on table public.target_penarikan from public, anon, authenticated;
grant select on table public.target_penarikan to authenticated;
grant all on table public.target_penarikan to service_role;
create policy "pengguna aktif membaca target" on public.target_penarikan
  for select to authenticated using ((select app.aktif_saya()));

-- perubahan target langsung tampil di Dashboard pengguna lain (realtime)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'target_penarikan') then
    alter publication supabase_realtime add table public.target_penarikan;
  end if;
end $$;

-- 3. Simpan target satu tahun anggaran (hanya sel yang berubah); satu catatan Riwayat Aktivitas
create or replace function public.simpan_target_penarikan(p_tahun integer, p_baris jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  r jsonb;
  v_lama bigint;
  v_ubah integer := 0;
  v_total bigint;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('target.kelola', 'mengisi target penarikan dana');
  if p_tahun is null or p_tahun < 2020 or p_tahun > 2100 then raise exception 'Tahun anggaran tidak valid'; end if;
  if p_baris is null or jsonb_typeof(p_baris) <> 'array' then raise exception 'Isian target tidak valid'; end if;
  if jsonb_array_length(p_baris) > 60 then raise exception 'Isian target terlalu banyak (maks. 60 sel)'; end if;

  for r in select value from jsonb_array_elements(p_baris) loop
    if coalesce(r->>'dana', '') not in ('RM', 'BLU') or coalesce(r->>'jenis', '') not in ('Pegawai', 'Barang', 'Modal')
       or (r->>'dana' = 'BLU' and r->>'jenis' = 'Pegawai')
       or coalesce(r->>'bulan', '') !~ '^(1[0-2]|[1-9])$'
       or coalesce(r->>'nilai', '') !~ '^[0-9]{1,15}$' then
      raise exception 'Isian target tidak valid: %', r;
    end if;
    v_lama := null;
    select t.nilai into v_lama from public.target_penarikan t
     where t.tahun = p_tahun and t.dana = r->>'dana' and t.jenis = r->>'jenis' and t.bulan = (r->>'bulan')::smallint;
    if v_lama is distinct from (r->>'nilai')::bigint then
      insert into public.target_penarikan (tahun, dana, jenis, bulan, nilai, diubah_oleh, updated_at)
      values (p_tahun, r->>'dana', r->>'jenis', (r->>'bulan')::smallint, (r->>'nilai')::bigint, v_saya.id, now())
      on conflict (tahun, dana, jenis, bulan)
      do update set nilai = excluded.nilai, diubah_oleh = excluded.diubah_oleh, updated_at = now();
      v_ubah := v_ubah + 1;
    end if;
  end loop;

  if v_ubah = 0 then return jsonb_build_object('berubah', 0, 'aktivitas', '[]'::jsonb); end if;
  select coalesce(sum(t.nilai), 0) into v_total from public.target_penarikan t where t.tahun = p_tahun;
  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengisi target penarikan dana (Hal. III DIPA)', p_tahun::text, 'TA ' || p_tahun, null,
                     v_ubah || ' sel diubah · total target TA ' || p_tahun || ' Rp' || replace(to_char(v_total, 'FM999,999,999,999,999'), ',', '.'));
  return jsonb_build_object('berubah', v_ubah, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

revoke all on function public.simpan_target_penarikan(integer, jsonb) from public, anon;
grant execute on function public.simpan_target_penarikan(integer, jsonb) to authenticated;
