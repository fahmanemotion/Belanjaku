-- =====================================================================
-- BELANJAKU v85 — menu Belanja: satu baris untuk satu kegiatan
--
--   1. Tabel baris_belanja: baris kegiatan yang isiannya sudah lengkap tetapi HPS-nya belum diunggah. Belum menjadi paket,
--      belum memakai nomor paket, dan tidak dihitung di laporan mana pun. Terhapus sendiri saat dokumennya terbit.
--   2. terbitkan_belanja: menerbitkan semua tahap Kwitansi atau SPK dari satu baris dalam satu langkah. Tiap tahap tetap lewat
--      fungsi yang sama dengan form per tahap, jadi aturan & riwayatnya tidak berubah. Bila satu tahap ditolak, semuanya batal.
--      Hasilnya tetap divalidasi Pejabat Pengadaan & PPK.
--
-- Hanya menambah; data paket, belanja, dan fungsi yang sudah ada tidak diubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip v84).
-- =====================================================================
begin;

create table if not exists public.baris_belanja (
  id          uuid primary key default gen_random_uuid(),
  tahun       smallint not null check (tahun between 2020 and 2100),
  dana        text not null check (dana in ('RM', 'BLU')),
  alur        text not null check (alur in ('Kwitansi', 'Kontrak')),
  pekerjaan   text not null check (length(pekerjaan) between 3 and 300),
  isian       jsonb not null check (jsonb_typeof(isian) = 'object' and length(isian::text) <= 20000),
  dibuat_oleh uuid references public.pengguna(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists baris_belanja_dibuat_oleh_idx on public.baris_belanja (dibuat_oleh);

alter table public.baris_belanja enable row level security;
revoke all on table public.baris_belanja from public, anon, authenticated;
grant select on table public.baris_belanja to authenticated;
grant all on table public.baris_belanja to service_role;
drop policy if exists "pengguna aktif membaca baris belanja" on public.baris_belanja;
create policy "pengguna aktif membaca baris belanja" on public.baris_belanja
  for select to authenticated using ((select app.aktif_saya()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'baris_belanja') then
    alter publication supabase_realtime add table public.baris_belanja;
  end if;
end $$;

-- Satu baris berisi bagian PPK dan Pejabat Pengadaan sekaligus → perlu kedua izin (Operator Pengadaan & Administrator)
create or replace function app.wajib_satu_baris()
returns public.pengguna language plpgsql security definer set search_path = ''
as $function$
begin
  perform app.wajib_izin('pengadaan.pp', 'mencatat belanja satu baris');
  return app.wajib_izin('pengadaan.ppk', 'mencatat belanja satu baris');
end;
$function$;
revoke execute on function app.wajib_satu_baris() from public, anon, authenticated;

create or replace function public.simpan_baris_belanja(p_id uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  b public.baris_belanja;
  v_isian jsonb := p_data->'isian';
  v_pekerjaan text := btrim(coalesce(p_data->>'pekerjaan', ''));
  v_dana text := coalesce(p_data->>'dana', '');
  v_alur text := coalesce(p_data->>'alur', '');
  v_tahun int;
  v_akt jsonb;
begin
  v_saya := app.wajib_satu_baris();
  if length(v_pekerjaan) < 3 or length(v_pekerjaan) > 300 then raise exception 'Nama kegiatan wajib diisi (3–300 karakter)'; end if;
  if v_dana not in ('RM', 'BLU') then raise exception 'Sumber dana harus RM atau BLU'; end if;
  if v_alur not in ('Kwitansi', 'Kontrak') then raise exception 'Jenis dokumen harus Kwitansi atau SPK'; end if;
  if v_isian is null or jsonb_typeof(v_isian) <> 'object' or length(v_isian::text) > 20000 then raise exception 'Isian baris tidak valid'; end if;
  v_tahun := extract(year from app.tanggal_isian(p_data->>'tanggal', 'Tanggal'));
  if v_tahun not between 2020 and 2100 then raise exception 'Tanggal tidak valid'; end if;

  if p_id is null then
    insert into public.baris_belanja (tahun, dana, alur, pekerjaan, isian, dibuat_oleh)
    values (v_tahun, v_dana, v_alur, v_pekerjaan, v_isian, v_saya.id) returning * into b;
    v_akt := app.catat(v_saya.id, 'Buat', 'Belanja', 'menyimpan baris belanja, menunggu HPS', null, v_pekerjaan);
  else
    update public.baris_belanja set tahun = v_tahun, dana = v_dana, alur = v_alur, pekerjaan = v_pekerjaan, isian = v_isian, updated_at = now()
    where id = p_id returning * into b;
    if b.id is null then raise exception 'Baris ini sudah diterbitkan atau dihapus. Muat ulang halaman.'; end if;
    v_akt := app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengubah baris belanja yang menunggu HPS', null, v_pekerjaan);
  end if;
  return jsonb_build_object('baris', to_jsonb(b), 'aktivitas', jsonb_build_array(v_akt));
end;
$function$;

create or replace function public.hapus_baris_belanja(p_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  b public.baris_belanja;
begin
  v_saya := app.wajib_satu_baris();
  delete from public.baris_belanja where id = p_id returning * into b;
  if b.id is null then raise exception 'Baris ini sudah diterbitkan atau dihapus. Muat ulang halaman.'; end if;
  return jsonb_build_object('aktivitas', jsonb_build_array(app.catat(v_saya.id, 'Hapus', 'Belanja', 'menghapus baris belanja yang menunggu HPS', null, b.pekerjaan)));
end;
$function$;

-- p_tahap: isian tiap tahap berurutan, bentuknya sama dengan isian fungsi per tahap; p_baris: baris yang tadinya menunggu HPS
create or replace function public.terbitkan_belanja(p_alur text, p_tahap jsonb, p_baris uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_id text;
  n int;
  d jsonb;
  r jsonb;
  v_akt jsonb := '[]'::jsonb;
  v_penyedia boolean := false;
begin
  perform app.wajib_satu_baris();
  if coalesce(p_alur, '') not in ('Kwitansi', 'Kontrak') then raise exception 'Jenis dokumen harus Kwitansi atau SPK'; end if;
  if p_tahap is null or jsonb_typeof(p_tahap) <> 'array' then raise exception 'Isian belanja tidak valid'; end if;
  n := jsonb_array_length(p_tahap);
  if n < 1 or n > (case p_alur when 'Kwitansi' then 4 else 7 end) then raise exception 'Isian belanja tidak valid'; end if;
  -- baris yang sama tidak bisa terbit dua kali walaupun dua orang menekan tombolnya bersamaan
  if p_baris is not null then
    delete from public.baris_belanja where id = p_baris;
    if not found then raise exception 'Baris ini sudah diterbitkan atau dihapus. Muat ulang halaman.'; end if;
  end if;

  for i in 1..n loop
    d := p_tahap->(i - 1);
    if jsonb_typeof(d) <> 'object' then raise exception 'Isian belanja tidak valid'; end if;
    if p_alur = 'Kontrak' then
      r := case when i = 1 then public.simpan_nota_dinas_kontrak(null, d) else public.simpan_tahap_kontrak(v_id, i, d) end;
    elsif i = 1 then r := public.simpan_nota_dinas(null, d);
    elsif i = 2 then r := public.simpan_pesanan(v_id, d);
    elsif i = 3 then r := public.simpan_pembelian(v_id, d);
    else r := public.simpan_kwitansi(v_id, d);
    end if;
    v_id := r->'paket'->>'id';
    v_akt := coalesce(r->'aktivitas', '[]'::jsonb) || v_akt; -- terbaru di atas
    v_penyedia := v_penyedia or coalesce(r->>'penyedia', '') = 'true';
  end loop;
  return jsonb_build_object('berubah', n, 'paket', app.json_paket(v_id), 'aktivitas', v_akt, 'penyedia', v_penyedia);
end;
$function$;

revoke all on function public.simpan_baris_belanja(uuid, jsonb) from public, anon;
revoke all on function public.hapus_baris_belanja(uuid) from public, anon;
revoke all on function public.terbitkan_belanja(text, jsonb, uuid) from public, anon;
grant execute on function public.simpan_baris_belanja(uuid, jsonb) to authenticated;
grant execute on function public.hapus_baris_belanja(uuid) to authenticated;
grant execute on function public.terbitkan_belanja(text, jsonb, uuid) to authenticated;

commit;
