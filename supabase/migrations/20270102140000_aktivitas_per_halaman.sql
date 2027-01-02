-- =====================================================================
-- BELANJAKU v156 — Riwayat Aktivitas dibaca per halaman langsung dari database
--   1. cari_aktivitas: menyaring SEMUA catatan (bukan hanya 1.000 terbaru) lalu mengirim satu halaman saja,
--      beserta jumlah seluruhnya dan jumlah tiap tanggal yang tampil.
--   2. ringkasan_aktivitas: angka kartu di atas tabel dan daftar pelaku untuk pilihan Operator.
-- Keduanya berjalan dengan hak akses pemanggilnya (security invoker), jadi aturan "membaca aktivitas" yang sudah ada tetap berlaku.
-- Hanya menambah dua fungsi baca; tidak menyentuh data maupun tabel. Aman dijalankan ulang. Jalankan di Supabase → SQL Editor
-- SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

create or replace function public.cari_aktivitas(p_filter jsonb default '{}'::jsonb, p_halaman integer default 1, p_ukuran integer default 25)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_oleh uuid := nullif(p_filter->>'oleh', '')::uuid;
  v_jenis text := nullif(p_filter->>'jenis', '');
  v_modul text := nullif(p_filter->>'modul', '');
  -- tanggal menurut waktu Makassar; "sampai" termasuk hari itu
  v_dari timestamptz := (nullif(p_filter->>'dari', '')::date)::timestamp at time zone 'Asia/Makassar';
  v_sampai timestamptz := (nullif(p_filter->>'sampai', '')::date + 1)::timestamp at time zone 'Asia/Makassar';
  v_cari text := nullif(lower(btrim(left(coalesce(p_filter->>'cari', ''), 200))), '');
  -- pelaku yang namanya cocok dengan kata pencarian (dicocokkan aplikasi)
  v_pelaku uuid[] := array(select x::uuid from jsonb_array_elements_text(coalesce(p_filter->'olehCari', '[]'::jsonb)) x);
  v_ukuran integer := least(greatest(coalesce(p_ukuran, 25), 1), 1000);
  v_lewat bigint := (greatest(coalesce(p_halaman, 1), 1) - 1)::bigint * v_ukuran;
  v_pola text;
begin
  if v_cari is not null then
    v_pola := '%' || replace(replace(replace(v_cari, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return (
    with s as not materialized (
      select a.id, a.waktu
      from public.aktivitas a
      where (v_oleh is null or a.oleh = v_oleh)
        and (v_jenis is null or a.jenis = v_jenis)
        and (v_modul is null or a.modul = v_modul)
        and (v_dari is null or a.waktu >= v_dari)
        and (v_sampai is null or a.waktu < v_sampai)
        and (v_pola is null
          or a.oleh = any (v_pelaku)
          or lower(concat_ws(' ', a.objek_id, a.objek_label, a.aksi, a.catatan)) like v_pola
          or exists (select 1 from jsonb_array_elements(a.perubahan) e
                     where lower(concat_ws(' ', e.value->>'kolom', e.value->>'dari', e.value->>'ke')) like v_pola))
    ), h as materialized (
      select s.id, s.waktu from s order by s.waktu desc, s.id desc limit v_ukuran offset v_lewat
    ), batas as (
      select date_trunc('day', min(h.waktu) at time zone 'Asia/Makassar') at time zone 'Asia/Makassar' as awal,
             (date_trunc('day', max(h.waktu) at time zone 'Asia/Makassar') + interval '1 day') at time zone 'Asia/Makassar' as akhir
      from h
    ), t as (
      select to_char(s.waktu at time zone 'Asia/Makassar', 'YYYY-MM-DD') as tgl, count(*) as n
      from s
      where s.waktu >= (select awal from batas) and s.waktu < (select akhir from batas)
      group by 1
    )
    select jsonb_build_object(
      'total', (select count(*) from s),
      'baris', coalesce((select jsonb_agg(app.json_aktivitas(a) order by a.waktu desc, a.id desc) from public.aktivitas a where a.id in (select h.id from h)), '[]'::jsonb),
      'perTanggal', coalesce((select jsonb_object_agg(t.tgl, t.n) from t), '{}'::jsonb)
    )
  );
end;
$$;

create or replace function public.ringkasan_aktivitas(p_hari date default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with w as materialized (
    select x.hari, x.hari - interval '6 days' as awal7, x.hari + interval '1 day' as besok
    from (select coalesce(p_hari, (now() at time zone 'Asia/Makassar')::date)::timestamp at time zone 'Asia/Makassar' as hari) x
  )
  select jsonb_build_object(
    'total', count(*),
    'sejak', to_char(min(a.waktu) at time zone 'Asia/Makassar', 'YYYY-MM-DD'),
    'hariIni', count(*) filter (where a.waktu >= (select hari from w) and a.waktu < (select besok from w)),
    'pelakuHariIni', count(distinct a.oleh) filter (where a.waktu >= (select hari from w) and a.waktu < (select besok from w)),
    'ubah', count(*) filter (where a.jenis = 'Ubah'),
    'ubah7Hari', count(*) filter (where a.jenis = 'Ubah' and a.waktu >= (select awal7 from w) and a.waktu < (select besok from w)),
    'hapus', count(*) filter (where a.jenis = 'Hapus'),
    'pelaku', coalesce((select jsonb_agg(x.oleh) from (select distinct b.oleh from public.aktivitas b) x), '[]'::jsonb)
  )
  from public.aktivitas a
$$;

revoke execute on function public.cari_aktivitas(jsonb, integer, integer), public.ringkasan_aktivitas(date) from public, anon;
grant execute on function public.cari_aktivitas(jsonb, integer, integer), public.ringkasan_aktivitas(date) to authenticated, service_role;

commit;

select has_function_privilege('authenticated', 'public.cari_aktivitas(jsonb, integer, integer)', 'execute')
   and has_function_privilege('authenticated', 'public.ringkasan_aktivitas(date)', 'execute') as pengguna_bisa,
   not has_function_privilege('anon', 'public.cari_aktivitas(jsonb, integer, integer)', 'execute')
   and not has_function_privilege('anon', 'public.ringkasan_aktivitas(date)', 'execute') as tanpa_masuk_ditolak,
   (select count(*) from public.aktivitas) as jumlah_catatan;
