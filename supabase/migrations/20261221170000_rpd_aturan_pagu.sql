-- =====================================================================
-- Aturan Rencana Penarikan Dana (RPD / Halaman III DIPA):
-- 1. RPD baru bisa diisi setelah FA Detail SAKTI tahun anggaran yang sama diunggah
--    (agar target bisa disesuaikan dengan pagu).
-- 2. Total target per jenis belanja × sumber dana tidak boleh melebihi pagu di FA Detail aktif
--    (jenis & dana dihitung dari kode akun: 51 Pegawai, 52 Barang, 53 Modal; 525/537 = BLU).
-- Bila salah satu dilanggar, seluruh penyimpanan dibatalkan.
-- =====================================================================

create or replace function public.simpan_target_penarikan(p_tahun integer, p_baris jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  r jsonb;
  v_lama bigint;
  v_ubah integer := 0;
  v_total bigint;
  v_lebih text;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('target.kelola', 'mengisi target penarikan dana');
  if p_tahun is null or p_tahun < 2020 or p_tahun > 2100 then raise exception 'Tahun anggaran tidak valid'; end if;
  if p_baris is null or jsonb_typeof(p_baris) <> 'array' then raise exception 'Isian target tidak valid'; end if;
  if jsonb_array_length(p_baris) > 60 then raise exception 'Isian target terlalu banyak (maks. 60 sel)'; end if;
  if not exists (select 1 from public.pok_unggahan u where u.aktif and u.tahun = p_tahun) then
    raise exception 'Upload FA Detail TA % terlebih dahulu. Rencana penarikan dana baru bisa diisi setelah pagu dari FA Detail tersedia.', p_tahun;
  end if;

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

  -- Total target per jenis belanja tidak boleh melebihi pagu FA Detail aktif tahun ini
  with pagu as (
    select case when left(m.akun, 3) in ('525', '537') then 'BLU' else 'RM' end as dana,
           case left(m.akun, 2) when '51' then 'Pegawai' when '52' then 'Barang' when '53' then 'Modal' end as jenis,
           sum(m.pagu) as pagu
    from public.pok_mak m
    join public.pok_unggahan u on u.id = m.unggahan_id and u.aktif and u.tahun = p_tahun
    group by 1, 2
  ), tgt as (
    select t.dana, t.jenis, sum(t.nilai) as total from public.target_penarikan t where t.tahun = p_tahun group by 1, 2
  )
  select string_agg(
           'Belanja ' || tgt.jenis || ' (' || tgt.dana || ') Rp' || replace(to_char(tgt.total, 'FM999,999,999,999,999'), ',', '.')
           || ' > pagu Rp' || replace(to_char(coalesce(pagu.pagu, 0), 'FM999,999,999,999,990'), ',', '.'),
           '; ' order by tgt.dana desc, tgt.jenis)
    into v_lebih
  from tgt left join pagu on pagu.dana = tgt.dana and pagu.jenis = tgt.jenis
  where tgt.total > coalesce(pagu.pagu, 0);
  if v_lebih is not null then
    raise exception 'Target melebihi pagu FA Detail: %. Kurangi targetnya lalu simpan lagi.', v_lebih;
  end if;

  if v_ubah = 0 then return jsonb_build_object('berubah', 0, 'aktivitas', '[]'::jsonb); end if;
  select coalesce(sum(t.nilai), 0) into v_total from public.target_penarikan t where t.tahun = p_tahun;
  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengisi target penarikan dana (Hal. III DIPA)', p_tahun::text, 'TA ' || p_tahun, null,
                     v_ubah || ' sel diubah · total target TA ' || p_tahun || ' Rp' || replace(to_char(v_total, 'FM999,999,999,999,999'), ',', '.'));
  return jsonb_build_object('berubah', v_ubah, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

revoke all on function public.simpan_target_penarikan(integer, jsonb) from public, anon;
grant execute on function public.simpan_target_penarikan(integer, jsonb) to authenticated;
