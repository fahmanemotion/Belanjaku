-- =====================================================================
-- v140 — Realisasi FA Detail (SP2D) untuk grafik Target vs Realisasi & Target per Jenis Belanja di Dashboard.
-- Realisasi di FA Detail bersifat kumulatif s.d. periodenya. Yang dikembalikan: satu unggahan per tahun & periode (yang aktif, selain itu
-- yang terakhir) dengan jumlah realisasinya per sumber dana × jenis belanja; layar menghitung selisih antarbulan (lib/target.ts).
-- Rumus dana & jenis sama dengan pagu_per_jenis (51 Pegawai, 52 Barang, 53 Modal; akun 525/537 = BLU, selain itu RM).
-- security invoker: tetap tunduk RLS (hanya pengguna aktif). Hanya membaca, tidak mengubah data. Aman dijalankan ulang.
-- =====================================================================

create or replace function public.realisasi_fa_detail()
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'tahun', u.tahun,
    'periode', u.periode,
    'aktif', u.aktif,
    'rincian', coalesce((
      select jsonb_agg(jsonb_build_object('dana', x.dana, 'jenis', x.jenis, 'nilai', x.nilai))
      from (
        select case when left(m.akun, 3) in ('525', '537') then 'BLU' else 'RM' end as dana,
               case left(m.akun, 2) when '51' then 'Pegawai' when '52' then 'Barang' when '53' then 'Modal' end as jenis,
               sum(m.realisasi) as nilai
        from public.pok_mak m
        where m.unggahan_id = u.id
        group by 1, 2
      ) x
      where x.jenis is not null and x.nilai <> 0), '[]'::jsonb)) order by u.tahun, u.id), '[]'::jsonb)
  from (
    select distinct on (p.tahun, lower(btrim(p.periode))) p.id, p.tahun, p.periode, p.aktif
    from public.pok_unggahan p
    order by p.tahun, lower(btrim(p.periode)), p.aktif desc, p.id desc
  ) u
$$;

revoke all on function public.realisasi_fa_detail() from public, anon;
grant execute on function public.realisasi_fa_detail() to authenticated;
