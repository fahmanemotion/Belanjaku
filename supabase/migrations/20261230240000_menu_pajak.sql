-- =====================================================================
-- BELANJAKU v102 — menu Pajak: rekap pajak belanja yang sudah dicairkan
--
-- 1. pajak_belanja : potongan pajak yang ditulis manual per dokumen belanja (PPN %, jenis PPh, PPh % atau rupiah).
--    Dokumen tanpa baris di sini mengikuti aturan pajak kelompoknya.
-- 2. aturan_pajak  : aturan per kelompok belanja untuk satu tahun anggaran. Tahun tanpa baris memakai aturan bawaan aplikasi
--    (lib/pajak.ts) atau aturan tahun terakhir sebelumnya.
-- 3. Izin baru pajak.kelola: Administrator, kedua bendahara, dan Operator Pencairan. Yang lain hanya melihat.
-- 4. Riwayat Aktivitas mengenal modul Pajak.
--
-- Perjadin tidak masuk rekap pajak. Dokumen belanja, pencairan, dan pengesahan tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230230000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- ---------- 1. Potongan manual per dokumen ----------
create table if not exists public.pajak_belanja (
  pengajuan_id text primary key references public.pengajuan(id) on update cascade on delete cascade,
  ppn_persen   numeric(5,2) not null default 0 check (ppn_persen between 0 and 20),
  pph_jenis    text not null default '' check (pph_jenis in ('', 'PPh 21', 'PPh 22', 'PPh 23', 'PPh 4(2)')),
  pph_persen   numeric(5,2) check (pph_persen between 0 and 50),
  -- PPh yang ditulis dalam rupiah, mis. gaji & remunerasi yang potongannya berbeda tiap orang
  pph_nilai    bigint check (pph_nilai >= 0),
  -- nilai dokumen saat pajaknya disimpan: bila berubah, PPh dalam rupiah perlu diperiksa lagi
  nilai_dasar  bigint not null,
  diubah_oleh  uuid references public.pengguna(id),
  updated_at   timestamptz not null default now(),
  check (num_nonnulls(pph_persen, pph_nilai) = 1),
  check (pph_jenis <> '' or coalesce(pph_persen, pph_nilai) = 0)
);
create index if not exists pajak_belanja_diubah_oleh_idx on public.pajak_belanja (diubah_oleh);

-- ---------- 2. Aturan per kelompok belanja ----------
create table if not exists public.aturan_pajak (
  tahun       smallint primary key check (tahun between 2020 and 2100),
  isi         jsonb not null check (jsonb_typeof(isi) = 'object'),
  diubah_oleh uuid references public.pengguna(id),
  updated_at  timestamptz not null default now()
);
create index if not exists aturan_pajak_diubah_oleh_idx on public.aturan_pajak (diubah_oleh);

alter table public.pajak_belanja enable row level security;
alter table public.aturan_pajak enable row level security;
revoke all on table public.pajak_belanja, public.aturan_pajak from public, anon, authenticated;
grant select on table public.pajak_belanja, public.aturan_pajak to authenticated;
grant all on table public.pajak_belanja, public.aturan_pajak to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'pajak_belanja') then
    create policy "membaca pajak belanja" on public.pajak_belanja for select to authenticated
      using ((select app.aktif_saya()) and (select app.punya_izin('belanja.lihatSemua')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'aturan_pajak') then
    create policy "membaca aturan pajak" on public.aturan_pajak for select to authenticated
      using ((select app.aktif_saya()) and (select app.punya_izin('belanja.lihatSemua')));
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pajak_belanja') then
      alter publication supabase_realtime add table public.pajak_belanja;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'aturan_pajak') then
      alter publication supabase_realtime add table public.aturan_pajak;
    end if;
  end if;
end $$;

-- ---------- 3. Izin ----------
insert into public.izin_peran (peran, izin) values
  ('Administrator', 'pajak.kelola'),
  ('Bendahara Pengeluaran', 'pajak.kelola'),
  ('Bendahara Pengeluaran Pembantu', 'pajak.kelola'),
  ('Operator Pencairan', 'pajak.kelola')
on conflict do nothing;

-- ---------- 4. Riwayat Aktivitas ----------
alter table public.aktivitas drop constraint if exists aktivitas_modul_check;
alter table public.aktivitas add constraint aktivitas_modul_check
  check (modul in ('Belanja', 'Pengadaan', 'Pencairan', 'Pengesahan', 'Pajak', 'Pengguna', 'Referensi', 'Sistem'));
alter policy "membaca aktivitas" on public.aktivitas using (
  (select app.aktif_saya()) and (
    (select app.punya_izin('aktivitas.semua'))
    or oleh = (select app.id_saya())
    or (modul in ('Belanja', 'Pengadaan', 'Pencairan', 'Pengesahan', 'Pajak') and (select app.punya_izin('belanja.lihatSemua')))
    or (unit is not null and unit = (select app.unit_saya()))
  )
);

-- ---------- 5. Pembantu ----------
/* 1.5 → "1,5%" */
create or replace function app.persen(n numeric)
returns text language sql immutable set search_path = ''
as $$ select replace(trim_scale(n)::text, '.', ',') || '%' $$;

create or replace function app.teks_pajak(x public.pajak_belanja)
returns text language sql immutable set search_path = ''
as $$
  select case when x.pengajuan_id is null then 'Mengikuti aturan'
    else 'PPN ' || app.persen(x.ppn_persen) || ' · ' ||
      case when x.pph_jenis = '' then 'tanpa PPh'
           else x.pph_jenis || ' ' || coalesce(app.persen(x.pph_persen), app.rupiah(x.pph_nilai)) end
  end
$$;

/* Aturan satu kelompok untuk Riwayat Aktivitas */
create or replace function app.teks_aturan_pajak(x jsonb)
returns text language sql immutable set search_path = ''
as $$
  select case when x is null then 'Bawaan aplikasi'
    when x->>'cara' = 'manual' then 'Tulis manual'
    else 'PPN ' || app.persen((x->>'ppn')::numeric) || ' (di atas ' || app.rupiah((x->>'ppnBatas')::bigint) || ') · ' ||
      case when x->>'pphJenis' = '' then 'tanpa PPh'
           else (x->>'pphJenis') || ' ' || app.persen((x->>'pph')::numeric) || ' (di atas ' || app.rupiah((x->>'pphBatas')::bigint) || ')' end
  end
$$;

-- ---------- 6. Simpan potongan satu dokumen; p_data kosong = kembali mengikuti aturan ----------
create or replace function public.simpan_pajak(p_id text, p_data jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_ppn numeric;
  v_jenis text := btrim(coalesce(p_data->>'pphJenis', ''));
  v_persen numeric;
  v_nilai numeric;
  g public.pengajuan;
  v_lama public.pajak_belanja;
  v_baru public.pajak_belanja;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'mengatur pajak belanja');
  select * into g from public.pengajuan k where k.id = p_id and k.deleted_at is null for update;
  if g.id is null then raise exception 'Kegiatan % tidak ditemukan (mungkin sudah dihapus)', coalesce(p_id, '-'); end if;
  if g.jenis_dokumen = 'Perjadin' then raise exception 'Perjadin tidak masuk rekap pajak'; end if;
  if g.dana <> 'RM' and g.pencairan_nomor is null then raise exception 'Kegiatan % belum dicairkan, jadi pajaknya belum bisa diatur', g.id; end if;
  select * into v_lama from public.pajak_belanja b where b.pengajuan_id = g.id;

  if p_data is null then
    if v_lama.pengajuan_id is null then return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb); end if;
    delete from public.pajak_belanja b where b.pengajuan_id = g.id;
  else
    begin
      v_ppn := (p_data->>'ppnPersen')::numeric;
      v_persen := (p_data->>'pphPersen')::numeric;
      v_nilai := (p_data->>'pphNilai')::numeric;
    exception when others then
      raise exception 'Persen dan nilai pajak harus berupa angka';
    end;
    if v_jenis not in ('', 'PPh 21', 'PPh 22', 'PPh 23', 'PPh 4(2)') then raise exception 'Jenis PPh tidak dikenal'; end if;
    if v_jenis = '' then
      v_persen := 0; v_nilai := null;
    elsif num_nonnulls(v_persen, v_nilai) <> 1 then
      raise exception 'Isi potongan % dalam persen atau rupiah', v_jenis;
    end if;
    if v_ppn is null or v_ppn not between 0 and 20 or v_ppn <> round(v_ppn, 2) then
      raise exception 'PPN diisi 0%% sampai 20%%, paling banyak dua angka di belakang koma';
    end if;
    if v_persen is not null and (v_persen not between 0 and 50 or v_persen <> round(v_persen, 2)) then
      raise exception '% diisi 0%% sampai 50%%, paling banyak dua angka di belakang koma', v_jenis;
    end if;
    if v_nilai is not null and (v_nilai < 0 or v_nilai <> trunc(v_nilai)) then raise exception 'Nilai PPh harus bilangan bulat, minimal Rp0'; end if;
    if v_nilai > round(g.nilai * 100 / (100 + v_ppn)) then
      raise exception 'Nilai PPh tidak boleh melebihi nilai kegiatan sebelum PPN (%)', app.rupiah(round(g.nilai * 100 / (100 + v_ppn))::bigint);
    end if;
    if v_lama.pengajuan_id is not null
       and (v_lama.ppn_persen, v_lama.pph_jenis, v_lama.pph_persen, v_lama.pph_nilai, v_lama.nilai_dasar) is not distinct from (v_ppn, v_jenis, v_persen, v_nilai::bigint, g.nilai) then
      return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb);
    end if;
    insert into public.pajak_belanja (pengajuan_id, ppn_persen, pph_jenis, pph_persen, pph_nilai, nilai_dasar, diubah_oleh, updated_at)
    values (g.id, v_ppn, v_jenis, v_persen, v_nilai, g.nilai, v_saya.id, now())
    on conflict (pengajuan_id) do update
      set ppn_persen = excluded.ppn_persen, pph_jenis = excluded.pph_jenis, pph_persen = excluded.pph_persen,
          pph_nilai = excluded.pph_nilai, nilai_dasar = excluded.nilai_dasar, diubah_oleh = excluded.diubah_oleh, updated_at = now()
    returning * into v_baru;
  end if;

  v_akt := app.catat(v_saya.id, 'Ubah', 'Pajak',
    case when p_data is null then 'mengembalikan pajak ke aturan' else 'mengatur pajak belanja' end,
    g.id, left(g.uraian, 200),
    jsonb_build_array(app.ubah('Pajak', app.teks_pajak(v_lama), app.teks_pajak(v_baru))), null, g.unit);
  return jsonb_build_object('berubah', true, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

-- ---------- 7. Simpan aturan satu tahun anggaran ----------
create or replace function public.simpan_aturan_pajak(p_tahun integer, p_isi jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_kelompok constant text[] := array[
    ['barang', 'Barang & modal'], ['jasa', 'Jasa & pemeliharaan'], ['konstruksi', 'Konstruksi'],
    ['honorarium', 'Honorarium'], ['gaji', 'Gaji'], ['remunerasi', 'Remunerasi'], ['invoice', 'Invoice']];
  v_lama jsonb;
  v_baru jsonb := '{}'::jsonb;
  v_ubah jsonb := '[]'::jsonb;
  v_ppn numeric; v_pph numeric; v_bppn numeric; v_bpph numeric; v_jenis text;
  v text[]; -- [kode, nama] satu kelompok
  x jsonb;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'mengubah aturan pajak');
  if p_tahun is null or p_tahun not between 2020 and 2100 then raise exception 'Tahun anggaran tidak valid'; end if;
  foreach v slice 1 in array v_kelompok loop
    x := p_isi->v[1];
    if x is null or jsonb_typeof(x) <> 'object' then raise exception 'Aturan % belum lengkap', v[2]; end if;
    if coalesce(x->>'cara', '') not in ('aturan', 'manual') then raise exception 'Cara pajak % tidak dikenal', v[2]; end if;
    begin
      v_ppn := coalesce((x->>'ppn')::numeric, 0); v_pph := coalesce((x->>'pph')::numeric, 0);
      v_bppn := coalesce((x->>'ppnBatas')::numeric, 0); v_bpph := coalesce((x->>'pphBatas')::numeric, 0);
    exception when others then
      raise exception 'Aturan %: persen dan batas nilai harus berupa angka', v[2];
    end;
    v_jenis := btrim(coalesce(x->>'pphJenis', ''));
    if v_ppn < 0 or v_ppn > 20 or v_ppn <> round(v_ppn, 2) then raise exception 'Aturan %: PPN diisi 0%% sampai 20%%', v[2]; end if;
    if v_jenis not in ('', 'PPh 21', 'PPh 22', 'PPh 23', 'PPh 4(2)') then raise exception 'Aturan %: jenis PPh tidak dikenal', v[2]; end if;
    if v_pph < 0 or v_pph > 50 or v_pph <> round(v_pph, 2) then raise exception 'Aturan %: PPh diisi 0%% sampai 50%%', v[2]; end if;
    if v_jenis = '' and v_pph > 0 then raise exception 'Aturan %: pilih jenis PPh-nya', v[2]; end if;
    if least(v_bppn, v_bpph) < 0 or greatest(v_bppn, v_bpph) > 999999999999 or v_bppn <> trunc(v_bppn) or v_bpph <> trunc(v_bpph) then
      raise exception 'Aturan %: batas nilai harus bilangan bulat, minimal Rp0', v[2];
    end if;
    v_baru := v_baru || jsonb_build_object(v[1], jsonb_build_object('cara', x->>'cara', 'ppn', v_ppn, 'ppnBatas', v_bppn, 'pphJenis', v_jenis, 'pph', v_pph, 'pphBatas', v_bpph));
  end loop;

  perform pg_advisory_xact_lock(hashtext('belanjaku.aturan_pajak'));
  -- tahun yang belum punya aturan sendiri memakai aturan tahun terakhir sebelumnya
  select a.isi into v_lama from public.aturan_pajak a where a.tahun <= p_tahun order by a.tahun desc limit 1;
  if v_lama = v_baru then return jsonb_build_object('berubah', false, 'aktivitas', '[]'::jsonb); end if;
  insert into public.aturan_pajak (tahun, isi, diubah_oleh, updated_at) values (p_tahun, v_baru, v_saya.id, now())
  on conflict (tahun) do update set isi = excluded.isi, diubah_oleh = excluded.diubah_oleh, updated_at = now();

  foreach v slice 1 in array v_kelompok loop
    if v_lama->v[1] is distinct from v_baru->v[1] then
      v_ubah := v_ubah || jsonb_build_array(app.ubah(v[2], app.teks_aturan_pajak(v_lama->v[1]), app.teks_aturan_pajak(v_baru->v[1])));
    end if;
  end loop;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Pajak', 'mengubah aturan pajak', 'ATURAN-PAJAK-' || p_tahun, 'Aturan pajak TA ' || p_tahun, v_ubah);
  return jsonb_build_object('berubah', true, 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

revoke all on function app.persen(numeric), app.teks_pajak(public.pajak_belanja), app.teks_aturan_pajak(jsonb) from public, anon, authenticated;
revoke all on function public.simpan_pajak(text, jsonb), public.simpan_aturan_pajak(integer, jsonb) from public, anon;
grant execute on function public.simpan_pajak(text, jsonb), public.simpan_aturan_pajak(integer, jsonb) to authenticated;

commit;
