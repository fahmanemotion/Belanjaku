-- =====================================================================
-- v124 — MAK ditulis manual juga untuk honorarium, gaji, remunerasi, perjadin & invoice
-- ---------------------------------------------------------------------
-- Aturannya sama dengan Kwitansi & SPK (v77):
--   * MAK yang ada di FA Detail diterima seperti biasa
--   * MAK di luar FA Detail diterima bila pencatat memilih "Tulis manual" (makManual = true); akun yang belum ada di
--     Referensi ikut ditambahkan dengan nama yang ditulis pencatat (app.terima_mak_manual, tidak diubah)
--   * kegiatannya berjalan sampai dicairkan; PENGESAHAN tetap menolaknya sampai revisi FA Detail memuat MAK itu
-- Aman dijalankan ulang. Tidak mengubah data yang sudah ada. Jalankan sebelum menerbitkan v124.
-- =====================================================================

-- 1. MAK di luar FA Detail tahun dokumennya hanya diterima lewat "Tulis manual"
create or replace function app.periksa_mak_langsung(v_saya public.pengguna, p_data jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_mak text := btrim(coalesce(p_data->>'mak', ''));
begin
  if app.sisa_mak(v_mak, extract(year from (p_data->>'tanggal')::date)::integer) is null then
    perform app.terima_mak_manual(v_saya, p_data, v_mak);
  end if;
end;
$$;
revoke all on function app.periksa_mak_langsung(public.pengguna, jsonb) from public, anon, authenticated;

-- 2. Pasang di dua fungsi pencatatan: hanya satu baris yang diganti di tiap fungsi;
--    bila baris itu tidak ditemukan tepat satu kali, seluruh skrip dibatalkan.
do $pasang$
declare
  v_fungsi regprocedure;
  d text;
  v_lama constant text := 'perform app.periksa_isi_pengajuan(p_data, v_saya);';
  v_baru constant text := 'perform app.periksa_isi_pengajuan(p_data, v_saya, true);' || chr(10) || '  perform app.periksa_mak_langsung(v_saya, p_data);';
begin
  foreach v_fungsi in array array['public.buat_pengajuan(jsonb)'::regprocedure, 'public.ubah_pengajuan(text, jsonb, text)'::regprocedure]
  loop
    d := pg_get_functiondef(v_fungsi);
    if position(v_baru in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, v_lama, ''))) / length(v_lama) <> 1 then
      raise exception '%: baris yang akan diganti tidak ditemukan tepat satu kali. Tidak ada yang diubah.', v_fungsi;
    end if;
    execute replace(d, v_lama, v_baru);
  end loop;
end
$pasang$;

-- Hasilnya: dua-duanya harus true
select p.proname as fungsi, position('app.periksa_mak_langsung' in p.prosrc) > 0 as mak_manual_terpasang
from pg_proc p where p.oid in ('public.buat_pengajuan(jsonb)'::regprocedure, 'public.ubah_pengajuan(text, jsonb, text)'::regprocedure)
order by 1;
