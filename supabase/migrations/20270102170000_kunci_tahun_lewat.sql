-- =====================================================================
-- BELANJAKU v157 — Tahun anggaran yang sudah lewat terkunci
--   Data bertanggal tahun yang sudah lewat (menurut waktu Makassar) tidak bisa ditambah, diubah, atau dihapus lagi, kecuali oleh Administrator.
--   Berlaku untuk belanja, paket, baris Belanja, rekap pencairan, pengesahan & pajak, hitungan pajak, penerima honor, target, blokir,
--   FA Detail, aturan pajak, serta KPA & DIPA. Melihat, mencetak, dan mengunduh tetap bisa.
-- Hanya memasang satu fungsi penjaga dan pemicunya; tidak menyentuh data. Aman dijalankan ulang. Jalankan di Supabase → SQL Editor
-- SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- tg_argv[0] = asal tahunnya: 'tahun' (kolom tahun), 'tanggal' (kolom tanggal), atau 'pengajuan' (mengikuti tanggal kegiatannya)
create or replace function app.kunci_tahun_lewat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_kini integer := extract(year from now() at time zone 'Asia/Makassar');
  v_baris jsonb[];
  r jsonb;
  v_tahun integer;
begin
  -- perubahan ikutan (mis. kode unit kerja diganti di Referensi) dan pekerjaan dari SQL Editor tidak dibatasi
  if pg_trigger_depth() <= 1 and auth.uid() is not null
     and not exists (select 1 from public.pengguna u where u.auth_id = auth.uid() and u.peran = 'Administrator' and u.aktif and u.deleted_at is null) then
    -- yang lama maupun yang baru: memindahkan data ke atau dari tahun yang lewat juga ditolak
    if tg_op <> 'INSERT' then v_baris := v_baris || to_jsonb(old); end if;
    if tg_op <> 'DELETE' then v_baris := v_baris || to_jsonb(new); end if;
    foreach r in array v_baris loop
      v_tahun := case tg_argv[0]
        when 'tahun' then (r->>'tahun')::integer
        when 'tanggal' then extract(year from (r->>'tanggal')::date)
        else (select extract(year from k.tanggal) from public.pengajuan k where k.id = r->>'pengajuan_id')
      end;
      if v_tahun < v_kini then
        raise exception 'TA % sudah lewat, jadi datanya terkunci. Yang bisa mengubahnya hanya Administrator.', v_tahun using errcode = '42501';
      end if;
    end loop;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke execute on function app.kunci_tahun_lewat() from public, anon, authenticated;

-- diawali "a_" supaya diperiksa sebelum pemicu lain di tabel yang sama
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.pengajuan for each row execute function app.kunci_tahun_lewat('tanggal');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.rekap_pencairan for each row execute function app.kunci_tahun_lewat('tanggal');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.rekap_pengesahan for each row execute function app.kunci_tahun_lewat('tanggal');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.rekap_pajak for each row execute function app.kunci_tahun_lewat('tanggal');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.paket_pengadaan for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.baris_belanja for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.target_penarikan for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.blokir_manual for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.pok_unggahan for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.pengaturan_dokumen for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.aturan_pajak for each row execute function app.kunci_tahun_lewat('tahun');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.pajak_belanja for each row execute function app.kunci_tahun_lewat('pengajuan');
create or replace trigger a_kunci_tahun_lewat before insert or update or delete on public.pengajuan_penerima for each row execute function app.kunci_tahun_lewat('pengajuan');

commit;

select count(*) = 13 as semua_tabel_terjaga, count(*) as jumlah_tabel
from pg_trigger t where t.tgname = 'a_kunci_tahun_lewat' and not t.tgisinternal and t.tgenabled = 'O';
