-- =====================================================================
-- BELANJAKU v90 (lanjutan) — nomor dokumen Kwitansi tidak boleh kembar
--
--   Berlaku untuk semua nomor, yang disusun aplikasi maupun yang ditulis sendiri, dalam satu tahun anggaran:
--   1. Nomor urut (mis. 122902 BLU) hanya milik satu paket. RM dan BLU dihitung sendiri-sendiri.
--   2. Nomor yang ditulis dengan pola lain juga tidak boleh sama dengan nomor paket lain.
--   3. Dalam satu paket, dua dokumen tidak boleh bernomor persis sama.
--   Beda huruf besar/kecil dan spasi dianggap sama. Nomor paket yang dihapus boleh dipakai lagi.
--
-- Yang diperiksa hanya nomor yang baru diisi atau diubah: data paket yang sudah ada tidak berubah dan tetap bisa dibuka.
-- Penomoran antar-SPK belum diperiksa (formatnya menyusul); Nota Dinas SPK hanya ditolak bila nomornya sama dengan nomor Kwitansi.
-- Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230150000).
-- =====================================================================
begin;

-- PL.102/SP/PPK-BLU/KW/122902/PIP.MKS-2026 → PPK-BLU/KW/122902/PIP.MKS-2026; pola lain: nomornya sendiri
create or replace function app.kunci_nomor(p_nomor text)
returns text language sql immutable set search_path = ''
as $$
  select regexp_replace(upper(regexp_replace(p_nomor, '\s', '', 'g')), '^PL\.102/[A-Z]+/(PPK-(RM|BLU)/KW/[^/]+/PIP\.MKS-[0-9]{4})$', '\1');
$$;
revoke execute on function app.kunci_nomor(text) from public, anon, authenticated;

create or replace function app.cegah_nomor_kwitansi_ganda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_dok text[] := array['Nota Dinas', 'Surat Pesanan', 'Nota Pembelian', 'BA Pemeriksaan', 'BAST', 'Kwitansi'];
  v_baru text[] := array[new.nd_nomor, new.sp_nomor, new.nota_nomor, new.bap_nomor, new.bast_nomor, new.kw_nomor];
  v_lama text[] := array[null, null, null, null, null, null]::text[];
  v_kunci text[] := '{}';
  v_lain record;
  i int;
  j int;
begin
  if new.alur is distinct from 'Kwitansi' then return new; end if;
  if tg_op = 'UPDATE' then
    v_lama := array[old.nd_nomor, old.sp_nomor, old.nota_nomor, old.bap_nomor, old.bast_nomor, old.kw_nomor];
  end if;
  for i in 1..6 loop
    continue when v_baru[i] is null or v_baru[i] is not distinct from v_lama[i];
    for j in 1..6 loop
      if j <> i and upper(regexp_replace(v_baru[j], '\s', '', 'g')) = upper(regexp_replace(v_baru[i], '\s', '', 'g')) then
        raise exception 'Nomor % dipakai untuk % dan %. Tulis nomor yang berbeda.', v_baru[i], v_dok[least(i, j)], v_dok[greatest(i, j)];
      end if;
    end loop;
    v_kunci := v_kunci || app.kunci_nomor(v_baru[i]);
  end loop;
  if cardinality(v_kunci) = 0 then return new; end if;

  -- dua penyimpanan bersamaan diperiksa bergantian
  perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
  select k.id, app.kunci_nomor(x.nomor) as kunci into v_lain
  from public.paket_pengadaan k
  cross join lateral unnest(array[k.nd_nomor, k.sp_nomor, k.nota_nomor, k.bap_nomor, k.bast_nomor, k.kw_nomor]) as x(nomor)
  where k.id <> new.id and k.deleted_at is null and k.alur = 'Kwitansi' and k.tahun = new.tahun
    and x.nomor is not null and app.kunci_nomor(x.nomor) = any (v_kunci)
  limit 1;
  if found then
    raise exception 'Nomor % sudah dipakai paket %. Coba simpan lagi (nomor otomatis akan maju) atau tulis nomor lain.',
      regexp_replace(v_lain.kunci, '^PPK-(RM|BLU)/KW/([^/]+)/PIP\.MKS-[0-9]{4}$', '\2 (\1)'), v_lain.id;
  end if;
  return new;
end;
$$;
revoke execute on function app.cegah_nomor_kwitansi_ganda() from public, anon, authenticated;

commit;
