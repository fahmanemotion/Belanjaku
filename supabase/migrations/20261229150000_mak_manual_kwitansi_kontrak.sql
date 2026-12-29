-- =====================================================================
-- v77 — MAK ditulis manual untuk Kwitansi & Kontrak
-- ---------------------------------------------------------------------
-- Kegiatan yang belum ada di kertas kerja (FA Detail) tetap bisa diproses:
--   * Nota Dinas Kwitansi / Kontrak menerima MAK di luar FA Detail bila PPK memilih "Tulis manual" (makManual = true)
--   * tahap akhir (Kwitansi / dokumen pembayaran) tetap menjadi dokumen belanja dan bisa dicairkan
--   * PENGESAHAN tetap menolak MAK yang tidak ada di FA Detail (app.periksa_anggaran_pengesahan, tidak diubah)
--     sampai Perencanaan mengunggah revisi FA Detail yang memuat MAK itu
-- Catat Belanja, honorarium, gaji, remunerasi & perjadin tidak berubah: MAK-nya tetap harus ada di FA Detail.
-- Aman dijalankan ulang. Tidak mengubah data yang sudah ada.
-- =====================================================================

-- 1. Pemeriksaan isian belanja: p_mak_bebas = true melewati pemeriksaan FA Detail (hanya dipakai tahap akhir paket)
create or replace function app.periksa_isi_pengajuan(p jsonb, v_profil public.pengguna, p_mak_bebas boolean)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mak text := btrim(coalesce(p->>'mak', ''));
  v_dana text := p->>'dana';
  v_nilai numeric;
begin
  if length(btrim(coalesce(p->>'uraian', ''))) < 3 then raise exception 'Uraian kegiatan minimal 3 karakter'; end if;
  if coalesce(p->>'jenisDokumen', '') not in ('Kwitansi', 'Kontrak', 'Honorarium', 'Gaji', 'Remunerasi', 'Perjadin') then raise exception 'Jenis dokumen tidak dikenal'; end if;
  if length(btrim(coalesce(p->>'noDokumen', ''))) = 0 then raise exception 'Nomor dokumen wajib diisi'; end if;
  if not exists (select 1 from public.penyedia x where x.id = (p->>'penyediaId')::uuid and x.aktif and x.deleted_at is null) then
    raise exception 'Penyedia tidak ditemukan atau tidak aktif';
  end if;
  if not exists (select 1 from public.unit_kerja u where u.kode = p->>'unit' and u.aktif and u.deleted_at is null) then
    raise exception 'Unit kerja tidak ditemukan atau tidak aktif';
  end if;
  if not exists (select 1 from public.izin_peran i where i.peran = v_profil.peran and i.izin = 'belanja.lihatSemua')
     and p->>'unit' is distinct from v_profil.unit then
    raise exception 'Peran Anda hanya dapat mencatat belanja untuk unitnya sendiri';
  end if;
  if coalesce(v_dana, '') not in ('RM', 'BLU') then raise exception 'Sumber dana harus RM atau BLU'; end if;
  if v_mak !~ '^[0-9]{4}\.[A-Z]{3}\.[0-9]{3}\.[0-9]{3}\.[0-9A-Z]{1,3}\.[0-9]{6}$' then raise exception 'Format MAK tidak valid: %', v_mak; end if;
  if (v_dana = 'BLU') <> (left(right(v_mak, 6), 3) in ('525', '537')) then
    raise exception 'MAK % tidak sesuai untuk sumber dana %', v_mak, v_dana;
  end if;
  begin
    v_nilai := (p->>'nilai')::numeric;
  exception when others then
    raise exception 'Nilai harus berupa angka';
  end;
  if v_nilai is null or v_nilai <= 0 or v_nilai <> trunc(v_nilai) then raise exception 'Nilai harus bilangan bulat lebih dari 0'; end if;
  if v_nilai > 999999999999999 then raise exception 'Nilai terlalu besar'; end if;
  if (p->>'tanggal') is null then raise exception 'Tanggal dokumen wajib diisi'; end if;
  -- Sisa anggaran MAK sengaja tidak diperiksa di sini; batasnya berlaku saat pengesahan.
  if not coalesce(p_mak_bebas, false) and app.sisa_mak(v_mak, extract(year from (p->>'tanggal')::date)::integer) is null then
    raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak;
  end if;
end;
$$;

-- Bentuk lama (Catat Belanja, honorarium, gaji, remunerasi, perjadin): MAK wajib ada di FA Detail
create or replace function app.periksa_isi_pengajuan(p jsonb, v_profil public.pengguna)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.periksa_isi_pengajuan(p, v_profil, false);
end;
$$;

-- 2. MAK di luar FA Detail pada Nota Dinas: harus dipilih dengan sadar (makManual), akunnya harus ada di Referensi.
--    Akun yang belum ada ditambahkan dengan nama yang ditulis PPK (akunUraian).
create or replace function app.terima_mak_manual(v_saya public.pengguna, p_data jsonb, p_mak text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_akun text := right(p_mak, 6);
  v_uraian text := btrim(coalesce(p_data->>'akunUraian', ''));
  a public.akun;
begin
  if coalesce(p_data->>'makManual', '') <> 'true' then
    raise exception 'MAK % belum ada di FA Detail yang aktif. Pilih MAK dari daftar, atau pakai Tulis MAK manual bila kegiatannya memang belum ada di kertas kerja.', p_mak;
  end if;
  if left(v_akun, 2) not in ('51', '52', '53') then
    raise exception 'Akun % bukan akun belanja (harus diawali 51, 52, atau 53)', v_akun;
  end if;
  select * into a from public.akun where kode = v_akun;
  if a.kode is not null and a.deleted_at is not null then
    raise exception 'Akun % sudah dihapus dari Referensi. Minta Administrator menambahkannya lagi.', v_akun;
  end if;
  if a.kode is null then
    if length(v_uraian) < 3 or length(v_uraian) > 150 then
      raise exception 'Akun % belum ada di Referensi. Isi nama akunnya (3–150 karakter).', v_akun;
    end if;
    insert into public.akun (kode, uraian) values (v_akun, v_uraian) on conflict (kode) do nothing;
    perform app.catat(v_saya.id, 'Referensi', 'Referensi', 'menambah akun belanja (MAK ditulis manual)', v_akun, v_uraian, null, 'MAK ' || p_mak, null);
  end if;
end;
$$;

revoke execute on function app.periksa_isi_pengajuan(jsonb, public.pengguna, boolean) from public, anon, authenticated;
revoke execute on function app.periksa_isi_pengajuan(jsonb, public.pengguna) from public, anon, authenticated;
revoke execute on function app.terima_mak_manual(public.pengguna, jsonb, text) from public, anon, authenticated;

-- 3. Pasang di tiga fungsi yang sudah ada: hanya satu bagian yang diganti di tiap fungsi;
--    bila bagian itu tidak ditemukan, seluruh skrip dibatalkan.
do $pasang$
declare
  r record;
  d text;
begin
  for r in
    select * from (values
      ('app.simpan_nota_dinas_inti(text, jsonb, text)'::regprocedure,
       'raise exception ''MAK % tidak ada di Kertas Kerja POK yang aktif'', v_mak;',
       'perform app.terima_mak_manual(v_saya, p_data, v_mak);'),
      ('public.simpan_kwitansi(text, jsonb)'::regprocedure,
       'perform app.periksa_isi_pengajuan(v_data, v_saya);',
       'perform app.periksa_isi_pengajuan(v_data, v_saya, true);'),
      ('public.simpan_tahap_kontrak(text, integer, jsonb)'::regprocedure,
       '''nilai'', v_total, ''tanggal'', d3), v_saya);',
       '''nilai'', v_total, ''tanggal'', d3), v_saya, true);')
    ) as t(fungsi, lama, baru)
  loop
    d := pg_get_functiondef(r.fungsi);
    if position(r.baru in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, r.lama, ''))) / length(r.lama) <> 1 then
      raise exception '%: bagian yang akan diganti tidak ditemukan tepat satu kali — tidak ada yang diubah', r.fungsi;
    end if;
    execute replace(d, r.lama, r.baru);
  end loop;
end
$pasang$;
