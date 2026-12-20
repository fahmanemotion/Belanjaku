-- =====================================================================
-- Hapus data referensi (akun belanja, unit kerja, penyedia, sumber dana) — izin referensi.kelola.
--
-- Aturan agar riwayat & dokumen lama tetap utuh:
-- - data yang BELUM pernah dipakai dihapus permanen (kodenya bisa dipakai lagi);
-- - data yang SUDAH dipakai ditolak dengan pesan berisi jumlah pemakaiannya
--   (penyedia: sarankan ubah status menjadi Tidak aktif);
-- - sumber dana RM dan BLU selalu dilindungi (tabel RM/BLU di seluruh aplikasi bergantung padanya).
-- Setiap penghapusan tercatat di Riwayat Aktivitas ("menghapus ...").
-- =====================================================================

create or replace function public.hapus_referensi(p_jenis text, p_kode text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_label text;
  v_nama text;
  v_pakai text[] := '{}';
  v_saran text := '';
  n bigint;
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('referensi.kelola', 'menghapus referensi');
  v_label := case p_jenis when 'akun' then 'Akun belanja' when 'unit' then 'Unit kerja' when 'penyedia' then 'Penyedia' when 'dana' then 'Sumber dana' end;
  if v_label is null then raise exception 'Jenis referensi % tidak dikenal', p_jenis; end if;

  case p_jenis
    when 'akun' then
      select uraian into v_nama from public.akun where kode = p_kode and deleted_at is null for update;
      if v_nama is null then raise exception 'Akun % tidak ditemukan', p_kode; end if;
      select count(*) into n from public.pengajuan where akun = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.pok_mak where akun = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' baris Kertas Kerja POK'); end if;

    when 'unit' then
      select nama into v_nama from public.unit_kerja where kode = p_kode and deleted_at is null for update;
      if v_nama is null then raise exception 'Unit % tidak ditemukan', p_kode; end if;
      select count(*) into n from public.pengajuan where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.paket_pengadaan where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' paket pengadaan'); end if;
      select count(*) into n from public.pengguna where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' data pengguna'); end if;
      select count(*) into n from public.aktivitas where unit = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' catatan Riwayat Aktivitas'); end if;

    when 'penyedia' then
      if p_kode !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Penyedia tidak ditemukan';
      end if;
      select nama into v_nama from public.penyedia where id = p_kode::uuid and deleted_at is null for update;
      if v_nama is null then raise exception 'Penyedia tidak ditemukan'; end if;
      select count(*) into n from public.pengajuan where penyedia_id = p_kode::uuid;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.paket_pengadaan where penyedia_id = p_kode::uuid;
      if n > 0 then v_pakai := v_pakai || (n || ' paket pengadaan'); end if;
      v_saran := ' Ubah statusnya menjadi Tidak aktif agar tidak muncul lagi di formulir.';

    when 'dana' then
      if p_kode in ('RM', 'BLU') then
        raise exception 'Sumber dana % dipakai sistem (tabel RM/BLU di seluruh modul) dan tidak bisa dihapus', p_kode;
      end if;
      select nama into v_nama from public.sumber_dana where kode = p_kode and deleted_at is null for update;
      if v_nama is null then raise exception 'Sumber dana % tidak ditemukan', p_kode; end if;
      select count(*) into n from public.pengajuan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' dokumen belanja'); end if;
      select count(*) into n from public.paket_pengadaan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' paket pengadaan'); end if;
      select count(*) into n from public.rekap_pencairan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' rekap pencairan'); end if;
      select count(*) into n from public.rekap_pengesahan where dana = p_kode;
      if n > 0 then v_pakai := v_pakai || (n || ' rekap pengesahan'); end if;
      select count(*) into n from public.akun where dana = p_kode and deleted_at is null;
      if n > 0 then v_pakai := v_pakai || (n || ' akun belanja'); end if;
  end case;

  if coalesce(array_length(v_pakai, 1), 0) > 0 then
    raise exception '% "%" tidak bisa dihapus karena masih dipakai di %.%', v_label, v_nama, array_to_string(v_pakai, ', '), v_saran;
  end if;

  case p_jenis
    when 'akun' then delete from public.akun where kode = p_kode;
    when 'unit' then delete from public.unit_kerja where kode = p_kode;
    when 'penyedia' then delete from public.penyedia where id = p_kode::uuid;
    when 'dana' then delete from public.sumber_dana where kode = p_kode;
  end case;

  v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'menghapus ' || lower(v_label), p_kode, v_nama);
  return jsonb_build_object('aktivitas', jsonb_build_array(v_akt));
exception
  when foreign_key_violation then
    raise exception '% "%" tidak bisa dihapus karena masih dipakai data lain.%', v_label, v_nama, v_saran;
end;
$$;

revoke all on function public.hapus_referensi(text, text) from public, anon;
grant execute on function public.hapus_referensi(text, text) to authenticated;
