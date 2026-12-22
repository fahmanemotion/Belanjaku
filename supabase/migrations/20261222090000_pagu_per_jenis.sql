-- =====================================================================
-- Pagu per jenis belanja × sumber dana dari FA Detail aktif satu tahun anggaran.
-- Dipakai menu Perencanaan untuk kolom Pagu & notifikasi "melebihi pagu" pada Rencana Penarikan Dana,
-- dengan rumus yang sama dengan pemeriksaan di simpan_target_penarikan
-- (51 Pegawai, 52 Barang, 53 Modal; akun 525/537 = BLU, selain itu RM).
-- null bila FA Detail tahun itu belum diunggah. security invoker: tetap tunduk RLS (hanya pengguna aktif).
-- =====================================================================

create or replace function public.pagu_per_jenis(p_tahun integer)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'tahun', u.tahun,
    'periode', u.periode,
    'pagu', coalesce((
      select jsonb_agg(jsonb_build_object('dana', x.dana, 'jenis', x.jenis, 'pagu', x.pagu))
      from (
        select case when left(m.akun, 3) in ('525', '537') then 'BLU' else 'RM' end as dana,
               case left(m.akun, 2) when '51' then 'Pegawai' when '52' then 'Barang' when '53' then 'Modal' end as jenis,
               sum(m.pagu) as pagu
        from public.pok_mak m
        where m.unggahan_id = u.id
        group by 1, 2
      ) x
      where x.jenis is not null), '[]'::jsonb))
  from public.pok_unggahan u
  where u.aktif and u.tahun = p_tahun
$$;

revoke all on function public.pagu_per_jenis(integer) from public, anon;
grant execute on function public.pagu_per_jenis(integer) to authenticated;
