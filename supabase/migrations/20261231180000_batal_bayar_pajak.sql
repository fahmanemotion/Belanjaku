-- =====================================================================
-- BELANJAKU v132 — membatalkan tanda bayar pajak satu kegiatan yang salah
--
-- Tombol Batal di Riwayat Rekap Pajak mengeluarkan SATU kegiatan dari rekapnya (PJK-…). Kegiatannya kembali ke Rekap Pajak sebagai belum
-- dibayar; kegiatan lain di rekap itu, hitungan pajak yang sudah divalidasi, Pencairan, dan Pengesahannya tidak berubah.
-- Jumlah & total rekapnya dihitung ulang; rekap yang tidak berisi lagi hilang. Izinnya sama dengan membayar (pajak.kelola).
-- Hanya menambah satu fungsi; tidak ada data yang berubah saat skrip dijalankan. Aman dijalankan ulang. Jalankan sebelum menerbitkan v132.
-- =====================================================================
begin;

create or replace function public.batal_bayar_pajak(p_nomor text, p_id text, p_alasan text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_saya public.pengguna;
  k public.pengajuan;
  x record;
  v_alasan text := nullif(btrim(coalesce(p_alasan, '')), '');
  v_rekap jsonb;
  v_akt jsonb := '[]'::jsonb;
begin
  v_saya := app.wajib_izin('pajak.kelola', 'membatalkan bayar pajak');
  if length(v_alasan) > 500 then raise exception 'Alasan maksimal 500 karakter'; end if;
  select * into k from public.pengajuan g where g.id = p_id and g.deleted_at is null for update;
  if k.id is null then raise exception 'Kegiatan % tidak ditemukan. Muat ulang halaman.', coalesce(p_id, '-'); end if;
  if p_nomor is null or k.pajak_nomor is distinct from p_nomor then
    raise exception 'Pajak % sudah tidak ada di rekap %. Muat ulang halaman.', p_id, coalesce(p_nomor, '-');
  end if;
  if k.perubahan is not null then
    raise exception '% sedang dalam pengajuan perubahan. Tanda bayarnya ikut dilepas saat tahap Pajak dibuka.', p_id;
  end if;

  select * into x from app.potongan_pajak(p_id);
  update public.pengajuan set pajak_nomor = null where id = p_id;
  v_rekap := app.hitung_ulang_rekap_pajak(p_nomor);
  v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pajak', 'membatalkan bayar pajak pada ' || p_nomor, p_id, left(k.uraian, 200),
    jsonb_build_array(app.ubah('Rekap pajak', p_nomor, 'belum dibayar')), app.rupiah(x.ppn + x.pph) || coalesce(' · ' || v_alasan, ''), k.unit);
  return jsonb_build_object('pengajuan', app.json_pengajuan(p_id), 'rekap', v_rekap->'rekap', 'aktivitas', v_akt);
end;
$$;

revoke all on function public.batal_bayar_pajak(text, text, text) from public, anon;
grant execute on function public.batal_bayar_pajak(text, text, text) to authenticated;

commit;

-- Hasilnya harus true
select has_function_privilege('authenticated', 'public.batal_bayar_pajak(text, text, text)', 'execute')
   and not has_function_privilege('anon', 'public.batal_bayar_pajak(text, text, text)', 'execute') as tombol_batal_siap;
