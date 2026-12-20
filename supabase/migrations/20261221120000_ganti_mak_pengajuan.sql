-- =====================================================================
-- Ganti MAK kegiatan saat pengesahan (mis. sisa anggaran MAK lama tidak mencukupi).
-- Izin pengesahan.sahkan (Operator Pengesahan, Administrator); hanya selama kegiatan belum disahkan.
-- MAK baru wajib: format benar, sesuai sumber dana kegiatan (BLU ↔ akun 525/537), ada di Kertas Kerja POK
-- aktif, dan akunnya terdaftar di Referensi. Akun kegiatan ikut berubah (kolom generated dari MAK).
-- Tercatat di Riwayat Aktivitas ("mengganti MAK", MAK lama → baru).
-- =====================================================================

create or replace function public.ganti_mak_pengajuan(p_id text, p_mak text, p_alasan text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  v_mak text := btrim(coalesce(p_mak, ''));
  v_akt jsonb;
begin
  v_saya := app.wajib_izin('pengesahan.sahkan', 'mengganti MAK kegiatan');
  select * into k from public.pengajuan where id = p_id and deleted_at is null for update;
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan', p_id; end if;
  if k.pengesahan_nomor is not null then
    raise exception 'Kegiatan % sudah disahkan (%); batalkan rekap pengesahannya lebih dulu', p_id, k.pengesahan_nomor;
  end if;
  if v_mak !~ '^[0-9]{4}\.[A-Z]{3}\.[0-9]{3}\.[0-9]{3}\.[0-9A-Z]{1,3}\.[0-9]{6}$' then raise exception 'Format MAK tidak valid: %', v_mak; end if;
  if v_mak = k.mak then raise exception 'MAK baru sama dengan MAK sekarang'; end if;
  if (k.dana = 'BLU') <> (left(right(v_mak, 6), 3) in ('525', '537')) then
    raise exception 'MAK % tidak sesuai untuk sumber dana %', v_mak, k.dana;
  end if;
  if app.sisa_mak(v_mak) is null then raise exception 'MAK % tidak ada di Kertas Kerja POK yang aktif', v_mak; end if;
  if not exists (select 1 from public.akun a where a.kode = right(v_mak, 6) and a.deleted_at is null) then
    raise exception 'Akun % belum ada di Referensi Akun Belanja. Tambahkan dulu di modul Referensi.', right(v_mak, 6);
  end if;

  update public.pengajuan set mak = v_mak where id = p_id;
  v_akt := app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengganti MAK', p_id, k.uraian,
                     jsonb_build_array(app.ubah('MAK', k.mak, v_mak)),
                     coalesce(nullif(btrim(coalesce(p_alasan, '')), ''), 'Penyesuaian MAK saat pengesahan'), k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'aktivitas', jsonb_build_array(v_akt));
end;
$$;

revoke all on function public.ganti_mak_pengajuan(text, text, text) from public, anon;
grant execute on function public.ganti_mak_pengajuan(text, text, text) to authenticated;
