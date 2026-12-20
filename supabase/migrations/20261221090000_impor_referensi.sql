-- =====================================================================
-- Impor banyak data referensi sekaligus dari Excel (akun belanja, unit kerja, penyedia).
-- Dipanggil modul Referensi setelah berkas divalidasi di browser; di sini diperiksa ulang:
-- - izin referensi.kelola;
-- - kode/nama yang sudah ada dilewati (tidak menimpa data lama);
-- - baris yang melanggar aturan tabel dicatat sebagai gagal, baris lain tetap tersimpan.
-- Satu catatan Riwayat Aktivitas untuk seluruh impor.
-- =====================================================================

create or replace function public.impor_referensi(p_jenis text, p_baris jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_label text;
  r jsonb;
  v_no int;
  v_kunci text;
  v_tambah text[] := '{}';
  v_lewat text[] := '{}';
  v_gagal jsonb := '[]'::jsonb;
  v_akt jsonb;
  n int;
begin
  v_saya := app.wajib_izin('referensi.kelola', 'mengimpor referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' end;
  if v_label is null then raise exception 'Impor untuk jenis referensi % belum didukung', p_jenis; end if;
  if p_baris is null or jsonb_typeof(p_baris) <> 'array' or jsonb_array_length(p_baris) = 0 then
    raise exception 'Tidak ada baris untuk diimpor';
  end if;
  if jsonb_array_length(p_baris) > 1000 then raise exception 'Maksimal 1.000 baris sekali impor'; end if;

  for r in select value from jsonb_array_elements(p_baris) loop
    v_no := case when r->>'baris' ~ '^\d{1,7}$' then (r->>'baris')::int end;
    v_kunci := null;
    begin
      case p_jenis
        when 'akun' then
          insert into public.akun (kode, uraian) values (btrim(r->>'kode'), btrim(r->>'uraian'))
          on conflict do nothing returning kode into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || btrim(coalesce(r->>'kode', '')); end if;
        when 'unit' then
          insert into public.unit_kerja (kode, nama, penanggung_jawab)
          values (upper(btrim(r->>'kode')), btrim(r->>'nama'), btrim(coalesce(r->>'penanggungJawab', '')))
          on conflict do nothing returning kode into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || upper(btrim(coalesce(r->>'kode', ''))); end if;
        when 'penyedia' then
          insert into public.penyedia (nama, pimpinan, jabatan, alamat, bidang, kota, npwp, bank, rekening)
          values (btrim(r->>'nama'), btrim(coalesce(r->>'pimpinan', '')), btrim(coalesce(r->>'jabatan', '')), btrim(coalesce(r->>'alamat', '')),
                  btrim(coalesce(r->>'bidang', '')), btrim(coalesce(r->>'kota', '')), btrim(coalesce(r->>'npwp', '')),
                  btrim(coalesce(r->>'bank', '')), btrim(coalesce(r->>'rekening', '')))
          on conflict do nothing returning nama into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || btrim(coalesce(r->>'nama', '')); end if;
      end case;
      if v_kunci is not null then v_tambah := v_tambah || v_kunci; end if;
    exception
      when check_violation or not_null_violation or string_data_right_truncation then
        v_gagal := v_gagal || jsonb_build_object('baris', v_no, 'pesan', 'Isian tidak memenuhi aturan ' || v_label);
    end;
  end loop;

  n := coalesce(array_length(v_tambah, 1), 0);
  if n > 0 then
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengimpor ' || v_label, null, n || ' ' || v_label || ' dari Excel', null,
                       left(array_to_string(v_tambah, ', '), 900));
  end if;
  return jsonb_build_object(
    'ditambah', n,
    'dilewati', to_jsonb(v_lewat),
    'gagal', v_gagal,
    'aktivitas', case when v_akt is null then '[]'::jsonb else jsonb_build_array(v_akt) end
  );
end;
$$;

revoke all on function public.impor_referensi(text, jsonb) from public, anon;
grant execute on function public.impor_referensi(text, jsonb) to authenticated;
