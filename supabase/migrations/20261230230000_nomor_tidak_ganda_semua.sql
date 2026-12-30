-- =====================================================================
-- BELANJAKU v100 — nomor dokumen tidak boleh ganda di semua dokumen, otomatis maupun manual
--
--   Sudah berlaku sejak v90/v91: dokumen Kwitansi (6) dan SPK (14) milik PPK & Pejabat Pengadaan.
--   Ditambahkan di sini, semuanya dalam satu tahun anggaran:
--   1. Honorarium, gaji, remunerasi, dan perjadin: tidak boleh sama dengan nomor dokumen lain mana pun.
--   2. Surat Penawaran, Permohonan Pembayaran, dan Invoice memakai nomor dari penyedia, jadi yang ditolak nomor yang sama dari
--      penyedia yang sama. Dua penyedia berbeda boleh kebetulan bernomor sama.
--   3. No. dokumen pencairan & pengesahan: satu nomor untuk satu rekap. Rekap pencairan RM yang dibuat otomatis tetap memakai nomor
--      pengesahannya.
--   Beda huruf besar/kecil dan spasi dianggap sama. Isian tanpa angka (mis. "Tanpa nomor") bukan nomor. Nomor dokumen yang dihapus
--   atau rekap yang dibatalkan boleh dipakai lagi.
--
-- Yang diperiksa hanya nomor yang baru diisi atau diubah: data yang sudah ada tidak berubah dan tetap bisa dibuka.
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor (setelah skrip 20261230220000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- Surat dari penyedia di satu SPK
create or replace function app.surat_penyedia(p public.paket_pengadaan)
returns table (dok text, nomor text) language sql stable set search_path = ''
as $$
  select x.dok, x.nomor
  from (values
    ('Surat Penawaran', p.kontrak->'penawaran'->>'nomor'),
    ('Permohonan Pembayaran', p.kontrak->'bayar'->>'mohonNomor')
  ) as x(dok, nomor)
  where p.alur = 'Kontrak' and x.nomor ~ '[0-9]';
$$;

-- Dokumen yang sudah memakai salah satu nomor. p_penyedia kosong = nomor dokumen sendiri; terisi = surat & invoice penyedia itu.
create or replace function app.pemakai_nomor(p_tahun integer, p_penyedia uuid, p_kunci text[], p_kecuali text)
returns table (kunci text, sebutan text) language sql stable set search_path = ''
as $$
  select app.kunci_nomor(x.nomor), 'paket ' || k.id
  from public.paket_pengadaan k
  cross join lateral (
    select n.nomor from app.nomor_paket(k) n where p_penyedia is null
    union all
    select s.nomor from app.surat_penyedia(k) s where k.penyedia_id = p_penyedia
  ) x
  where k.id <> p_kecuali and k.deleted_at is null and k.tahun = p_tahun and app.kunci_nomor(x.nomor) = any (p_kunci)
  union all
  select app.kunci_nomor(g.no_dokumen), 'dokumen ' || g.id
  from public.pengajuan g
  where g.id <> p_kecuali and g.deleted_at is null and extract(year from g.tanggal) = p_tahun
    and app.kunci_nomor(g.no_dokumen) = any (p_kunci)
    and case when p_penyedia is null then g.jenis_dokumen <> 'Invoice' else g.jenis_dokumen = 'Invoice' and g.penyedia_id = p_penyedia end
    -- dokumen yang terbit dari paket memakai nomor paketnya
    and not exists (select 1 from public.paket_pengadaan k where k.pengajuan_id = g.id)
  limit 1;
$$;

-- ---------- Paket Kwitansi & SPK ----------
create or replace function app.cegah_nomor_kwitansi_ganda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_baru jsonb;
  v_lama jsonb := '{}';
  v_kunci text[] := '{}';
  v_surat text[] := '{}';
  v_lain record;
  r record;
  s record;
begin
  select coalesce(jsonb_object_agg(n.dok, n.nomor), '{}') into v_baru from app.nomor_paket(new) n;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.dok, n.nomor), '{}') into v_lama from app.nomor_paket(old) n;
  end if;
  for r in select b.key as dok, b.value as nomor from jsonb_each_text(v_baru) b where b.value is distinct from v_lama->>b.key loop
    select b.key as dok into s from jsonb_each_text(v_baru) b
    where b.key <> r.dok and upper(regexp_replace(b.value, '\s', '', 'g')) = upper(regexp_replace(r.nomor, '\s', '', 'g'))
    order by b.key limit 1;
    if found then
      raise exception 'Nomor % dipakai untuk % dan %. Tulis nomor yang berbeda.', r.nomor, r.dok, s.dok;
    end if;
    v_kunci := v_kunci || app.kunci_nomor(r.nomor);
  end loop;

  -- surat dari penyedia: Surat Penawaran & Permohonan Pembayaran
  select coalesce(jsonb_object_agg(n.dok, n.nomor), '{}') into v_baru from app.surat_penyedia(new) n;
  v_lama := '{}';
  if tg_op = 'UPDATE' and new.penyedia_id is not distinct from old.penyedia_id then
    select coalesce(jsonb_object_agg(n.dok, n.nomor), '{}') into v_lama from app.surat_penyedia(old) n;
  end if;
  for r in select b.key as dok, b.value as nomor from jsonb_each_text(v_baru) b where b.value is distinct from v_lama->>b.key loop
    select b.key as dok into s from jsonb_each_text(v_baru) b
    where b.key <> r.dok and app.kunci_nomor(b.value) = app.kunci_nomor(r.nomor) limit 1;
    if found then
      raise exception 'Nomor % dipakai untuk % dan %. Tulis nomor yang berbeda.', r.nomor, r.dok, s.dok;
    end if;
    v_surat := v_surat || app.kunci_nomor(r.nomor);
  end loop;
  if cardinality(v_kunci) = 0 and cardinality(v_surat) = 0 then return new; end if;

  -- dua penyimpanan bersamaan diperiksa bergantian
  perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
  if cardinality(v_kunci) > 0 then
    select * into v_lain from app.pemakai_nomor(new.tahun, null, v_kunci, new.id);
    if found then
      raise exception 'Nomor % sudah dipakai %. Coba simpan lagi (nomor otomatis akan maju) atau tulis nomor lain.',
        regexp_replace(regexp_replace(v_lain.kunci, '^(RM|BLU)/KW/([^/]+)/[0-9]{4}$', '\2 (\1)'), '^(RM|BLU)/KO/([^/]+)/[0-9]{4}$', '\2 (SPK \1)'), v_lain.sebutan;
    end if;
  end if;
  if cardinality(v_surat) > 0 and new.penyedia_id is not null then
    select * into v_lain from app.pemakai_nomor(new.tahun, new.penyedia_id, v_surat, new.id);
    if found then
      raise exception 'Nomor surat % dari penyedia ini sudah dipakai %. Tulis nomor yang sesuai suratnya.', v_lain.kunci, v_lain.sebutan;
    end if;
  end if;
  return new;
end;
$$;

create or replace trigger cegah_nomor_kwitansi_ganda
before insert or update of nd_nomor, sp_nomor, nota_nomor, bap_nomor, bast_nomor, kw_nomor, kontrak, penyedia_id on public.paket_pengadaan
for each row execute function app.cegah_nomor_kwitansi_ganda();

-- ---------- Honorarium, gaji, remunerasi, perjadin & invoice ----------
create or replace function app.cegah_nomor_belanja_ganda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_penyedia uuid := case when new.jenis_dokumen = 'Invoice' then new.penyedia_id end;
  v_kunci text := app.kunci_nomor(new.no_dokumen);
  v_lain record;
begin
  -- Kwitansi & Kontrak memakai nomor paketnya, yang sudah diperiksa di paket itu
  if new.jenis_dokumen in ('Kwitansi', 'Kontrak') or new.deleted_at is not null or new.no_dokumen !~ '[0-9]' then return new; end if;
  if tg_op = 'UPDATE' and v_kunci = app.kunci_nomor(old.no_dokumen) and extract(year from new.tanggal) = extract(year from old.tanggal)
     and old.jenis_dokumen not in ('Kwitansi', 'Kontrak')
     and v_penyedia is not distinct from (case when old.jenis_dokumen = 'Invoice' then old.penyedia_id end) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
  select * into v_lain from app.pemakai_nomor(extract(year from new.tanggal)::integer, v_penyedia, array[v_kunci], new.id);
  if found then
    raise exception 'Nomor % sudah dipakai %. Tulis nomor lain.', btrim(new.no_dokumen), v_lain.sebutan;
  end if;
  return new;
end;
$$;

create or replace trigger cegah_nomor_belanja_ganda
before insert or update of no_dokumen, jenis_dokumen, penyedia_id, tanggal on public.pengajuan
for each row execute function app.cegah_nomor_belanja_ganda();

-- ---------- No. dokumen pencairan & pengesahan ----------
create or replace function app.cegah_referensi_ganda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_kunci text := app.kunci_nomor(new.referensi);
  v_cair boolean := tg_table_name = 'rekap_pencairan';
  v_dari text := to_jsonb(new)->>'dari_pengesahan';
  v_lain text;
begin
  if new.referensi is null or new.referensi !~ '[0-9]' then return new; end if;
  if tg_op = 'UPDATE' and v_kunci is not distinct from app.kunci_nomor(old.referensi) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
  select x.nomor into v_lain
  from (
    select r.nomor, r.referensi, r.tanggal from public.rekap_pencairan r
    where not (v_cair and r.nomor = new.nomor) and (v_cair or r.dari_pengesahan is distinct from new.nomor)
    union all
    select r.nomor, r.referensi, r.tanggal from public.rekap_pengesahan r
    where (v_cair or r.nomor <> new.nomor) and r.nomor is distinct from v_dari
  ) x
  where app.kunci_nomor(x.referensi) = v_kunci and extract(year from x.tanggal) = extract(year from new.tanggal)
  limit 1;
  if found then
    raise exception 'No. dokumen % sudah dipakai rekap %. Tulis nomor lain, atau kosongkan.', btrim(new.referensi), v_lain;
  end if;
  return new;
end;
$$;

create or replace trigger cegah_referensi_ganda
before insert or update of referensi on public.rekap_pencairan
for each row execute function app.cegah_referensi_ganda();
create or replace trigger cegah_referensi_ganda
before insert or update of referensi on public.rekap_pengesahan
for each row execute function app.cegah_referensi_ganda();

revoke all on function app.surat_penyedia(public.paket_pengadaan), app.pemakai_nomor(integer, uuid, text[], text),
  app.cegah_nomor_kwitansi_ganda(), app.cegah_nomor_belanja_ganda(), app.cegah_referensi_ganda() from public, anon, authenticated;

commit;
