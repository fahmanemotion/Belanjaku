-- =====================================================================
-- BELANJAKU v91 — nomor & tanggal dokumen Kontrak (SPK)
--
--   Nomor dokumen SPK: PL.102/<kode dokumen>/<PPK|PP>-<dana>/KO/<bulan><tanggal><urut>/PIP.MKS-<tahun>
--   mis. PL.102/SPK/PPK-BLU/KO/122902/PIP.MKS-2026 (dokumen pengadaan: PL.102/PP-BLU/KO/122902/PIP.MKS-2026).
--
--   1. Nomor tidak boleh kembar juga berlaku untuk dokumen SPK. Nomor urut Kwitansi (KW) dan SPK (KO) terpisah, begitu juga
--      RM dan BLU. Nomor surat milik penyedia (penawaran, permohonan pembayaran) dan nomor SPTJB/kuitansi tidak diperiksa.
--   2. BA pembukaan, BA evaluasi, BA klarifikasi & negosiasi, dan BAHPL bertanggal sendiri-sendiri. Paket lama, dan isian dari
--      aplikasi sebelum v91, memakai satu tanggal untuk keempatnya seperti sebelumnya.
--
-- Yang diperiksa hanya nomor yang baru diisi atau diubah: data paket yang sudah ada tidak berubah. Aman dijalankan ulang.
-- Jalankan di Supabase → SQL Editor (setelah skrip 20261230160000).
-- =====================================================================
begin;

-- PL.102/SP/PPK-BLU/KW/122902/PIP.MKS-2026 → BLU/KW/122902/2026; pola lain: nomornya sendiri
create or replace function app.kunci_nomor(p_nomor text)
returns text language sql immutable set search_path = ''
as $$
  select regexp_replace(upper(regexp_replace(p_nomor, '\s', '', 'g')),
    '^PL\.102/(?:[A-Z.]+/)?(?:PPK|PP)-(RM|BLU)/(KW|KO)/([^/]+)/PIP\.MKS-([0-9]{4})$', '\1/\2/\3/\4');
$$;
revoke execute on function app.kunci_nomor(text) from public, anon, authenticated;

-- Dokumen bernomor satu paket (tanpa surat milik penyedia)
create or replace function app.nomor_paket(p public.paket_pengadaan)
returns table (dok text, nomor text) language sql stable set search_path = ''
as $$
  select x.dok, x.nomor
  from (values
    ('Kwitansi', 'Nota Dinas', p.nd_nomor),
    ('Kwitansi', 'Surat Pesanan', p.sp_nomor),
    ('Kwitansi', 'Nota Pembelian', p.nota_nomor),
    ('Kwitansi', 'BA Pemeriksaan', p.bap_nomor),
    ('Kwitansi', 'BAST', p.bast_nomor),
    ('Kwitansi', 'Kwitansi', p.kw_nomor),
    ('Kontrak', 'Nota Dinas', p.nd_nomor),
    ('Kontrak', 'Dokumen Pengadaan', p.kontrak->'undangan'->>'dokNomor'),
    ('Kontrak', 'Undangan', p.kontrak->'undangan'->>'nomor'),
    ('Kontrak', 'BA Pembukaan', p.kontrak->'evaluasi'->>'bappNomor'),
    ('Kontrak', 'BA Evaluasi', p.kontrak->'evaluasi'->>'baepNomor'),
    ('Kontrak', 'BA Klarifikasi & Negosiasi', p.kontrak->'evaluasi'->>'baktnNomor'),
    ('Kontrak', 'BAHPL', p.kontrak->'evaluasi'->>'bahplNomor'),
    ('Kontrak', 'SPK', p.kontrak->'spk'->>'nomor'),
    ('Kontrak', 'Surat Pesanan', p.kontrak->'spk'->>'spNomor'),
    ('Kontrak', 'BA Pemeriksaan', p.kontrak->'terima'->>'bapNomor'),
    ('Kontrak', 'BAST', p.kontrak->'terima'->>'bastNomor'),
    ('Kontrak', 'BAPHP', p.kontrak->'terima'->>'bsthpNomor'),
    ('Kontrak', 'BA Pembayaran', p.kontrak->'bayar'->>'bapNomor')
  ) as x(alur, dok, nomor)
  where x.alur = p.alur and x.nomor is not null;
$$;
revoke execute on function app.nomor_paket(public.paket_pengadaan) from public, anon, authenticated;

create or replace function app.cegah_nomor_kwitansi_ganda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_baru jsonb;
  v_lama jsonb := '{}';
  v_kunci text[] := '{}';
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
  if cardinality(v_kunci) = 0 then return new; end if;

  -- dua penyimpanan bersamaan diperiksa bergantian
  perform pg_advisory_xact_lock(hashtext('belanjaku.nomor_kwitansi'));
  select k.id, app.kunci_nomor(x.nomor) as kunci into v_lain
  from public.paket_pengadaan k
  cross join lateral app.nomor_paket(k) x
  where k.id <> new.id and k.deleted_at is null and k.tahun = new.tahun and app.kunci_nomor(x.nomor) = any (v_kunci)
  limit 1;
  if found then
    raise exception 'Nomor % sudah dipakai paket %. Coba simpan lagi (nomor otomatis akan maju) atau tulis nomor lain.',
      regexp_replace(regexp_replace(v_lain.kunci, '^(RM|BLU)/KW/([^/]+)/[0-9]{4}$', '\2 (\1)'), '^(RM|BLU)/KO/([^/]+)/[0-9]{4}$', '\2 (SPK \1)'), v_lain.id;
  end if;
  return new;
end;
$$;
revoke execute on function app.cegah_nomor_kwitansi_ganda() from public, anon, authenticated;

create or replace trigger cegah_nomor_kwitansi_ganda
  before insert or update of nd_nomor, sp_nomor, nota_nomor, bap_nomor, bast_nomor, kw_nomor, kontrak on public.paket_pengadaan
  for each row execute function app.cegah_nomor_kwitansi_ganda();

-- Sama dengan yang berjalan sejak v80, ditambah tanggal BA evaluasi, BA klarifikasi & negosiasi, dan BAHPL (tahap 4)
create or replace function public.simpan_tahap_kontrak(p_id text, p_tahap integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  p public.paket_pengadaan;
  kj public.pengajuan;
  pv public.penyedia;
  v_ppk boolean := p_tahap >= 5;
  v_baru boolean;
  v_kunci text := (array['nd', 'undangan', 'penawaran', 'evaluasi', 'spk', 'terima', 'bayar'])[p_tahap];
  v_nama text := app.nama_tahap_kontrak(p_tahap);
  v_isi jsonb;
  v_lama jsonb;
  v_label jsonb;
  v_item jsonb;
  v_pp uuid;
  v_peny uuid;
  v_peny_nama text;
  v_peny_ubah boolean := false;
  v_akt jsonb := '[]'::jsonb;
  v_ubah jsonb := '[]'::jsonb;
  v_ubah_blj jsonb := '[]'::jsonb;
  v_ringkas text;
  v_total bigint;
  v_hps bigint;
  v_tawar bigint;
  v_arsip jsonb;
  v_tahun smallint := app.tahun_ini();
  v_blj text;
  d1 date; d2 date; d3 date; d4 date; d5 date;
begin
  if p_tahap is null or p_tahap not between 2 and 7 then raise exception 'Tahap kontrak tidak dikenal'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Isian % tidak valid', v_nama; end if;
  v_saya := app.wajib_izin(case when v_ppk then 'pengadaan.ppk' else 'pengadaan.pp' end, 'menerbitkan ' || v_nama);
  select * into p from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  if p.alur <> 'Kontrak' then raise exception 'Paket % memakai alur Kwitansi', p_id; end if;
  if p.tahap < p_tahap - 1 then
    raise exception 'Selesaikan % paket % lebih dulu', app.nama_tahap_kontrak(p.tahap + 1), p_id;
  elsif p.tahap > p_tahap then
    raise exception '% paket % tidak bisa diubah karena % sudah terbit. Batalkan tahap itu lebih dulu.',
      upper(left(v_nama, 1)) || substr(v_nama, 2), p_id, app.nama_tahap_kontrak(p.tahap);
  end if;
  v_baru := p.tahap = p_tahap - 1;
  if v_ppk then
    perform app.wajib_pejabat_paket(v_saya, p.ppk_id, 'PPK', case when v_baru then 'menerbitkan ' else 'mengubah ' end || v_nama, p_id);
  elsif not (p_tahap = 2 and v_baru) then
    perform app.wajib_pejabat_paket(v_saya, p.pp_id, 'Pejabat Pengadaan', case when v_baru then 'menerbitkan ' else 'mengubah ' end || v_nama, p_id);
  end if;
  v_item := p.item;
  v_hps := app.total_ppn(app.jumlah_item(p.item, 'hargaHps'), p.ppn);
  v_lama := p.kontrak->v_kunci;
  v_pp := p.pp_id;
  v_peny := p.penyedia_id;

  if p_tahap = 2 then
    v_pp := app.pilih_pp(v_saya, p.dana, p_data->>'ppId');
    d1 := app.tanggal_urut(p_data->>'dokTanggal', 'Tanggal dokumen pengadaan', p.tahun, p.nd_tanggal, 'tanggal nota dinas');
    d2 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal undangan', p.tahun, d1, 'tanggal dokumen pengadaan');
    d3 := app.tanggal_urut(p_data->>'masukTanggal', 'Tanggal pemasukan penawaran', p.tahun, d2, 'tanggal undangan');
    d4 := app.tanggal_urut(p_data->>'bukaTanggal', 'Tanggal pembukaan penawaran', p.tahun, d3, 'tanggal pemasukan penawaran');
    d5 := app.tanggal_urut(p_data->>'spkTanggal', 'Rencana tanggal SPK', p.tahun, d4, 'tanggal pembukaan penawaran');
    v_isi := jsonb_build_object(
      'dokNomor', app.nomor_isian(p_data->>'dokNomor', 'Nomor dokumen pengadaan'), 'dokTanggal', d1,
      'nomor', app.nomor_isian(p_data->>'nomor', 'Nomor undangan'), 'tanggal', d2,
      'masukTanggal', d3, 'masukJam', app.teks_isian(p_data->>'masukJam', 'Jam pemasukan penawaran', 3, 40),
      'bukaTanggal', d4, 'spkTanggal', d5,
      'berlakuHari', app.bulat_isian(p_data->>'berlakuHari', 'Masa berlaku penawaran', 1, 365));
    v_label := '{"dokNomor":"No. dokumen pengadaan","dokTanggal":"Tanggal dokumen pengadaan","nomor":"No. undangan","tanggal":"Tanggal undangan","masukTanggal":"Tanggal pemasukan penawaran","masukJam":"Jam pemasukan","bukaTanggal":"Tanggal pembukaan","spkTanggal":"Rencana tanggal SPK","berlakuHari":"Masa berlaku penawaran (hari)"}';
    select s.o_akt, s.o_id, s.o_nama, s.o_berubah into v_akt, v_peny, v_peny_nama, v_peny_ubah
    from app.simpan_penyedia_paket(v_saya, p_data->'penyedia', p_id, v_akt) s;
    if p.pp_id is distinct from v_pp and not v_baru then
      v_ubah := v_ubah || app.ubah('Pejabat Pengadaan', (select nama from public.pengguna where id = p.pp_id), (select nama from public.pengguna where id = v_pp));
    end if;
    if p.penyedia_id is distinct from v_peny and not v_baru then
      v_ubah := v_ubah || app.ubah('Penyedia', (select nama from public.penyedia where id = p.penyedia_id), v_peny_nama);
    end if;
    v_ringkas := 'Undangan ' || (v_isi->>'nomor') || ' · ' || v_peny_nama;

  elsif p_tahap = 3 then
    d1 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal surat penawaran', p.tahun, (p.kontrak->'undangan'->>'tanggal')::date, 'tanggal undangan');
    if d1 > (p.kontrak->'undangan'->>'masukTanggal')::date then
      raise exception 'Tanggal surat penawaran melewati batas pemasukan penawaran (%)', app.tgl((p.kontrak->'undangan'->>'masukTanggal')::date);
    end if;
    v_isi := jsonb_build_object(
      'nomor', app.nomor_isian(p_data->>'nomor', 'Nomor surat penawaran'), 'tanggal', d1,
      'hari', app.bulat_isian(p_data->>'hari', 'Waktu pelaksanaan yang ditawarkan', 1, 365));
    if (v_isi->>'hari')::int > (p.kontrak->'nd'->>'jangkaHari')::int then
      raise exception 'Waktu pelaksanaan yang ditawarkan (% hari) melebihi jangka waktu paket (% hari)', v_isi->>'hari', p.kontrak->'nd'->>'jangkaHari';
    end if;
    v_item := app.pasang_harga(p.item, p_data->'harga', 'hargaTawar', 'harga satuan penawaran');
    v_total := app.total_ppn(app.jumlah_item(v_item, 'hargaTawar'), p.ppn);
    if v_total > v_hps then raise exception 'Total penawaran % melebihi HPS %', app.rupiah(v_total), app.rupiah(v_hps); end if;
    v_label := '{"nomor":"No. surat penawaran","tanggal":"Tanggal penawaran","hari":"Waktu pelaksanaan (hari)"}';
    if not v_baru and p.item <> v_item then
      v_ubah := v_ubah || app.ubah('Total penawaran', app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn)), app.rupiah(v_total));
    end if;
    v_ringkas := 'Penawaran ' || (v_isi->>'nomor') || ' · ' || app.rupiah(v_total);

  elsif p_tahap = 4 then
    -- empat berita acara bertanggal sendiri-sendiri (sejak v91). Isian tanpa tanggal sendiri: sama dengan BA pembukaan.
    d1 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal BA pembukaan', p.tahun, (p.kontrak->'penawaran'->>'tanggal')::date, 'tanggal surat penawaran');
    d2 := app.tanggal_urut(coalesce(p_data->>'baepTanggal', p_data->>'tanggal'), 'Tanggal BA evaluasi', p.tahun, d1, 'tanggal BA pembukaan');
    d3 := app.tanggal_urut(coalesce(p_data->>'baktnTanggal', p_data->>'baepTanggal', p_data->>'tanggal'), 'Tanggal BA klarifikasi & negosiasi', p.tahun, d2, 'tanggal BA evaluasi');
    d4 := app.tanggal_urut(coalesce(p_data->>'bahplTanggal', p_data->>'baktnTanggal', p_data->>'baepTanggal', p_data->>'tanggal'), 'Tanggal BAHPL', p.tahun, d3, 'tanggal BA klarifikasi & negosiasi');
    if v_lama is not null then
      v_lama := jsonb_build_object('baepTanggal', v_lama->'tanggal', 'baktnTanggal', v_lama->'tanggal', 'bahplTanggal', v_lama->'tanggal') || v_lama;
    end if;
    if coalesce((p_data->>'memenuhi')::boolean, false) is not true then
      raise exception 'Nyatakan dulu bahwa penawaran memenuhi persyaratan administrasi, teknis, harga, dan kualifikasi. Bila tidak memenuhi, batalkan undangannya dan undang penyedia lain.';
    end if;
    if jsonb_typeof(p_data->'ada') is distinct from 'array' or jsonb_array_length(p_data->'ada') <> 6
       or exists (select 1 from jsonb_array_elements(p_data->'ada') a where jsonb_typeof(a) <> 'boolean') then
      raise exception 'Kelengkapan dokumen penawaran tidak valid';
    end if;
    v_isi := jsonb_build_object(
      'tanggal', d1, 'jam', app.teks_isian(p_data->>'jam', 'Jam pembukaan penawaran', 3, 20),
      'bappNomor', app.nomor_isian(p_data->>'bappNomor', 'Nomor BA pembukaan penawaran'),
      'baepNomor', app.nomor_isian(p_data->>'baepNomor', 'Nomor BA evaluasi'), 'baepTanggal', d2,
      'baktnNomor', app.nomor_isian(p_data->>'baktnNomor', 'Nomor BA klarifikasi & negosiasi'), 'baktnTanggal', d3,
      'bahplNomor', app.nomor_isian(p_data->>'bahplNomor', 'Nomor BAHPL'), 'bahplTanggal', d4,
      'ada', p_data->'ada', 'memenuhi', true);
    v_item := app.pasang_harga(p.item, p_data->'harga', 'harga', 'harga satuan hasil negosiasi');
    v_total := app.total_ppn(app.jumlah_item(v_item, 'harga'), p.ppn);
    v_tawar := app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn);
    if v_total > v_tawar then raise exception 'Total hasil negosiasi % melebihi penawaran %', app.rupiah(v_total), app.rupiah(v_tawar); end if;
    v_label := '{"tanggal":"Tanggal BA pembukaan","baepTanggal":"Tanggal BA evaluasi","baktnTanggal":"Tanggal BA negosiasi","bahplTanggal":"Tanggal BAHPL","jam":"Jam pembukaan","bappNomor":"No. BA pembukaan","baepNomor":"No. BA evaluasi","baktnNomor":"No. BA negosiasi","bahplNomor":"No. BAHPL","ada":"Kelengkapan penawaran"}';
    if not v_baru and p.item <> v_item then
      v_ubah := v_ubah || app.ubah('Total hasil negosiasi', app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn)), app.rupiah(v_total));
    end if;
    v_ringkas := 'BAHPL ' || (v_isi->>'bahplNomor') || ' · hasil negosiasi ' || app.rupiah(v_total);

  elsif p_tahap = 5 then
    d1 := app.tanggal_urut(p_data->>'tanggal', 'Tanggal SPK', p.tahun, coalesce(p.kontrak->'evaluasi'->>'bahplTanggal', p.kontrak->'evaluasi'->>'tanggal')::date, 'tanggal BAHPL');
    d2 := app.tanggal_urut(p_data->>'spTanggal', 'Tanggal surat pesanan', p.tahun, d1, 'tanggal SPK');
    -- hari pertama = tanggal surat pesanan: 13 Okt + 8 hari kalender → selesai 20 Okt
    d3 := d2 + (p.kontrak->'nd'->>'jangkaHari')::int - 1;
    v_isi := jsonb_build_object(
      'nomor', app.nomor_isian(p_data->>'nomor', 'Nomor SPK'), 'tanggal', d1,
      'spNomor', app.nomor_isian(p_data->>'spNomor', 'Nomor surat pesanan'), 'spTanggal', d2, 'selesai', d3);
    v_label := '{"nomor":"No. SPK","tanggal":"Tanggal SPK","spNomor":"No. surat pesanan","spTanggal":"Tanggal surat pesanan","selesai":"Batas penyelesaian"}';
    v_total := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn);
    v_ringkas := 'SPK ' || (v_isi->>'nomor') || ' · ' || app.rupiah(v_total) || ' · selesai ' || app.tgl(d3);

  elsif p_tahap = 6 then
    d1 := app.tanggal_urut(p_data->>'bapTanggal', 'Tanggal BA pemeriksaan', p.tahun, (p.kontrak->'spk'->>'spTanggal')::date, 'tanggal surat pesanan');
    d2 := app.tanggal_urut(p_data->>'bastTanggal', 'Tanggal BAST', p.tahun, d1, 'tanggal BA pemeriksaan');
    d3 := app.tanggal_urut(p_data->>'bsthpTanggal', 'Tanggal serah terima ke KPA', p.tahun, d2, 'tanggal BAST');
    v_isi := jsonb_build_object(
      'bapNomor', app.nomor_isian(p_data->>'bapNomor', 'Nomor BA pemeriksaan'), 'bapTanggal', d1,
      'centang', coalesce((p_data->>'centang')::boolean, true),
      'bastNomor', app.nomor_isian(p_data->>'bastNomor', 'Nomor BAST'), 'bastTanggal', d2,
      'bsthpNomor', app.nomor_isian(p_data->>'bsthpNomor', 'Nomor BA serah terima ke KPA'), 'bsthpTanggal', d3);
    v_label := '{"bapNomor":"No. BA pemeriksaan","bapTanggal":"Tanggal BA pemeriksaan","centang":"Tanda √ lampiran pemeriksaan","bastNomor":"No. BAST","bastTanggal":"Tanggal BAST","bsthpNomor":"No. BA serah terima ke KPA","bsthpTanggal":"Tanggal serah terima ke KPA"}';
    v_ringkas := 'BAST ' || (v_isi->>'bastNomor') || ' · ' || app.tgl(d2);

  else
    perform app.cegah_operator_tervalidasi(v_saya, p);
    if not v_baru then
      select * into kj from public.pengajuan where id = p.pengajuan_id for update;
      if kj.pencairan_nomor is not null then
        raise exception 'Kontrak % sudah dicairkan pada % sehingga tidak bisa diubah', p_id, kj.pencairan_nomor;
      end if;
    end if;
    d1 := app.tanggal_urut(p_data->>'mohonTanggal', 'Tanggal permohonan pembayaran', p.tahun, (p.kontrak->'terima'->>'bastTanggal')::date, 'tanggal BAST');
    d2 := app.tanggal_urut(p_data->>'kwTanggal', 'Tanggal kuitansi', p.tahun, d1, 'tanggal permohonan pembayaran');
    d3 := app.tanggal_urut(p_data->>'bapTanggal', 'Tanggal BA pembayaran', p.tahun, d1, 'tanggal permohonan pembayaran');
    v_isi := jsonb_build_object(
      'mohonNomor', app.nomor_isian(p_data->>'mohonNomor', 'Nomor permohonan pembayaran'), 'mohonTanggal', d1,
      'kwNomor', app.teks_isian(p_data->>'kwNomor', 'Nomor SPTJB/kuitansi', 0, 60), 'kwTanggal', d2,
      'bapNomor', app.nomor_isian(p_data->>'bapNomor', 'Nomor BA pembayaran'), 'bapTanggal', d3);
    v_label := '{"mohonNomor":"No. permohonan pembayaran","mohonTanggal":"Tanggal permohonan","kwNomor":"No. SPTJB/kuitansi","kwTanggal":"Tanggal kuitansi","bapNomor":"No. BA pembayaran","bapTanggal":"Tanggal BA pembayaran"}';
    select * into pv from public.penyedia where id = p.penyedia_id;
    if not pv.aktif or pv.deleted_at is not null then raise exception 'Penyedia % tidak aktif. Aktifkan kembali di Referensi.', pv.nama; end if;
    if pv.pimpinan = '' or pv.alamat = '' or pv.npwp = '' or pv.bank = '' or pv.rekening = '' then
      raise exception 'Data penyedia % belum lengkap (pimpinan, alamat, NPWP, bank, rekening). Lengkapi di Referensi.', pv.nama;
    end if;
    if not exists (select 1 from public.pengaturan_dokumen x where x.tahun = p.tahun and x.dipa_nomor <> '' and x.kpa_nama <> '') then
      raise exception 'Data KPA & DIPA tahun % belum diisi. Minta Administrator mengisinya di Referensi → KPA & DIPA.', p.tahun;
    end if;
    v_total := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn);
    v_arsip := app.arsip_paket(p);
    v_ringkas := 'BA Pembayaran ' || (v_isi->>'bapNomor') || ' · ' || app.rupiah(v_total);
  end if;

  -- Tahap baru
  if v_baru then
    if p_tahap = 7 then
      -- dokumen belanja jenis Kontrak (nomor SPK) → langsung masuk Daftar Pencairan
      perform app.periksa_isi_pengajuan(jsonb_build_object('uraian', p.pekerjaan, 'jenisDokumen', 'Kontrak', 'noDokumen', p.kontrak->'spk'->>'nomor',
        'penyediaId', p.penyedia_id, 'unit', p.unit, 'dana', p.dana, 'mak', p.mak, 'nilai', v_total, 'tanggal', d3), v_saya, true);
      -- v79: dokumen belanjanya terbit setelah divalidasi PPK & Pejabat Pengadaan (public.validasi_paket)
    end if;
    update public.paket_pengadaan set tahap = p_tahap, pp_id = v_pp, penyedia_id = v_peny, item = v_item,
      kontrak = kontrak || jsonb_build_object(v_kunci, v_isi), pengajuan_id = null, validasi = case when p_tahap = 7 then null else validasi end, arsip = v_arsip
    where id = p_id;
    v_akt := v_akt || app.catat(v_saya.id, 'Status', 'Pengadaan', 'menerbitkan ' || v_nama, p_id, p.pekerjaan, null,
      v_ringkas || case when p_tahap = 7 then ' · menunggu validasi Pejabat Pengadaan & PPK' else '' end, p.unit);
    if v_blj is not null then
      v_akt := v_akt || app.catat(v_saya.id, 'Buat', 'Belanja', 'mencatat dokumen belanja dari paket ' || p_id, v_blj, p.pekerjaan, null,
        'Kontrak · ' || app.rupiah(v_total) || ' · MAK ' || p.mak, p.unit);
    end if;
    return jsonb_strip_nulls(jsonb_build_object('berubah', 1, 'paket', app.json_paket(p_id), 'aktivitas', v_akt, 'penyedia', v_peny_ubah,
      'pengajuan', case when v_blj is null then null else app.json_pengajuan(v_blj) end));
  end if;

  -- Ubah tahap yang sudah terbit
  v_ubah := v_ubah || app.beda_tahap(v_lama, v_isi, v_label);
  if p_tahap = 7 and p.arsip is distinct from v_arsip then v_ubah := v_ubah || app.ubah('Data penyedia & pejabat', 'versi sebelumnya', 'diperbarui'); end if;
  if p_tahap = 7 and p.validasi ? 'kembali' then v_ubah := v_ubah || app.ubah('Validasi', 'dikembalikan', 'diajukan ulang'); end if;
  if jsonb_array_length(v_ubah) > 0 then
    update public.paket_pengadaan set pp_id = v_pp, penyedia_id = v_peny, item = v_item,
      kontrak = kontrak || jsonb_build_object(v_kunci, v_isi), arsip = v_arsip,
      validasi = case when p_tahap = 7 then app.validasi_setelah_ubah(v_saya, p) else validasi end
    where id = p_id;
    v_akt := v_akt || app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengubah ' || v_nama, p_id, p.pekerjaan, v_ubah, null, p.unit);
    if p_tahap = 7 and kj.tanggal <> d3 then
      v_ubah_blj := v_ubah_blj || app.ubah('Tanggal dokumen', app.tgl(kj.tanggal), app.tgl(d3));
      update public.pengajuan set tanggal = d3 where id = kj.id;
      v_akt := v_akt || app.catat(v_saya.id, 'Ubah', 'Belanja', 'mengubah dokumen belanja dari paket ' || p_id, kj.id, kj.uraian, v_ubah_blj, null, kj.unit);
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('berubah', jsonb_array_length(v_ubah) + case when v_peny_ubah then 1 else 0 end,
    'paket', app.json_paket(p_id), 'aktivitas', v_akt, 'penyedia', v_peny_ubah,
    'pengajuan', case when p_tahap = 7 then app.json_pengajuan(kj.id) else null end));
end;
$function$;

commit;
