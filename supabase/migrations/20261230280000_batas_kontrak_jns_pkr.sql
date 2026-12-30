-- =====================================================================
-- BELANJAKU v114 — Batas tanggal dokumen pembayaran SPK & JNS PKR di Referensi Penyedia
--
--   1. Dokumen pembayaran SPK (BA Pemeriksaan s.d. Kuitansi) tidak boleh melewati hari terakhir kontrak
--      (tanggal Surat Pesanan + jangka waktu − 1). Diperiksa saat tahapnya disimpan atau diubah, dan saat hari terakhir
--      kontraknya sendiri berubah. Tanggal otomatisnya disusun aplikasi (lib/satuBaris.ts).
--      Kecuali serah terimanya memang terlambat: isian tahap 6 dikirim dengan terlambat = true dan BAST-nya harus melewati
--      hari terakhir kontrak. Tidak ada kolom baru: SPK disebut terlambat bila tanggal BAST-nya melewati hari itu. Dendanya
--      1‰ per hari dari nilai SPK tanpa PPN, dicatat di riwayat dan dicetak di BA Pembayaran.
--   2. penyedia.jns_pkr: BRG, KONST, atau kosong. Dibaca otomatis di isian SPK begitu penyedianya dipilih; tetap bisa diubah
--      di sana. simpan_referensi & impor_referensi menyimpannya.
--
-- Paket yang sudah ada tidak diubah, termasuk yang tanggalnya melewati kontrak; aturannya berlaku begitu tahap itu diubah.
--
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor (setelah skrip 20261230270000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

alter table public.penyedia add column if not exists jns_pkr text not null default '';
do $blok$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.penyedia'::regclass and conname = 'penyedia_jns_pkr_check') then
    alter table public.penyedia add constraint penyedia_jns_pkr_check check (jns_pkr in ('', 'BRG', 'KONST'));
  end if;
end;
$blok$;

-- p_isi: isian satu tahap; p_label: kunci isian → namanya. Semua kunci berakhiran Tanggal diperiksa.
create or replace function app.wajib_dalam_kontrak(p_selesai text, p_isi jsonb, p_label jsonb)
returns void language plpgsql stable set search_path = ''
as $function$
declare
  r record;
begin
  for r in
    select e.key, e.value::date as tanggal from jsonb_each_text(p_isi) e
    where case when e.key like '%Tanggal' and p_label ? e.key then e.value::date > p_selesai::date end
    order by e.value::date, e.key limit 1
  loop
    raise exception '% (%) melewati hari terakhir kontrak (%). Bila serah terimanya memang terlambat, nyalakan pilihan Terlambat di tahap Pembayaran.',
      p_label->>r.key, app.tgl(r.tanggal), app.tgl(p_selesai::date);
  end loop;
end;
$function$;
revoke all on function app.wajib_dalam_kontrak(text, jsonb, jsonb) from public, anon, authenticated;

-- Hari terlambat: BAST setelah hari terakhir kontrak; 0 = tepat waktu
create or replace function app.hari_terlambat(p_kontrak jsonb)
returns integer language sql stable set search_path = ''
as $function$
  select greatest(0, coalesce((p_kontrak->'terima'->>'bastTanggal')::date - (p_kontrak->'spk'->>'selesai')::date, 0))
$function$;
revoke all on function app.hari_terlambat(jsonb) from public, anon, authenticated;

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
  v_telat int;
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
    v_telat := app.hari_terlambat(p.kontrak || jsonb_build_object('terima', v_isi));
    if coalesce((p_data->>'terlambat')::boolean, false) then
      if v_telat = 0 then
        raise exception 'Tanggal BAST (%) masih dalam masa kontrak (s.d. %). Isi tanggal serah terima yang sebenarnya, atau matikan pilihan Terlambat.',
          app.tgl(d2), app.tgl((p.kontrak->'spk'->>'selesai')::date);
      end if;
    else
      perform app.wajib_dalam_kontrak(p.kontrak->'spk'->>'selesai', v_isi, v_label);
    end if;
    v_ringkas := 'BAST ' || (v_isi->>'bastNomor') || ' · ' || app.tgl(d2) || case when v_telat > 0 then ' · terlambat ' || v_telat || ' hari, denda '
      || app.rupiah(floor(app.jumlah_item(p.item, 'harga') * v_telat / 1000.0)::bigint) else '' end;

  else
    perform app.cegah_operator_tervalidasi(v_saya, p);
    if not v_baru then
      select * into kj from public.pengajuan where id = p.pengajuan_id for update;
      if kj.pencairan_nomor is not null then
        raise exception 'Kontrak % sudah dicairkan pada % sehingga tidak bisa diubah', p_id, kj.pencairan_nomor;
      end if;
    end if;
    d2 := app.tanggal_urut(p_data->>'kwTanggal', 'Tanggal kuitansi', p.tahun, (p.kontrak->'terima'->>'bastTanggal')::date, 'tanggal BAST');
    d3 := app.tanggal_urut(p_data->>'bapTanggal', 'Tanggal BA pembayaran', p.tahun, (p.kontrak->'terima'->>'bastTanggal')::date, 'tanggal BAST');
    v_isi := jsonb_build_object(
      'kwNomor', app.teks_isian(p_data->>'kwNomor', 'Nomor SPTJB/kuitansi', 0, 60), 'kwTanggal', d2,
      'bapNomor', app.nomor_isian(p_data->>'bapNomor', 'Nomor BA pembayaran'), 'bapTanggal', d3);
    -- v99: surat permohonan pembayaran dari penyedia; nomornya dicetak di BA pembayaran, boleh kosong
    if btrim(coalesce(p_data->>'mohonNomor', '')) <> '' then
      v_isi := v_isi || jsonb_build_object('mohonNomor', app.nomor_isian(p_data->>'mohonNomor', 'Nomor permohonan pembayaran'));
    end if;
    if coalesce(p_data->>'mohonTanggal', '') <> '' then
      d1 := app.tanggal_urut(p_data->>'mohonTanggal', 'Tanggal permohonan pembayaran', p.tahun, (p.kontrak->'terima'->>'bastTanggal')::date, 'tanggal BAST');
      if d1 > d3 then raise exception 'Tanggal permohonan pembayaran melewati tanggal BA pembayaran (%)', app.tgl(d3); end if;
      v_isi := v_isi || jsonb_build_object('mohonTanggal', d1);
    end if;
    v_label := '{"mohonNomor":"No. permohonan pembayaran","mohonTanggal":"Tanggal permohonan pembayaran","kwNomor":"No. SPTJB/kuitansi","kwTanggal":"Tanggal kuitansi","bapNomor":"No. BA pembayaran","bapTanggal":"Tanggal BA pembayaran"}';
    if app.hari_terlambat(p.kontrak) = 0 then perform app.wajib_dalam_kontrak(p.kontrak->'spk'->>'selesai', v_isi, v_label); end if;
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

revoke all on function public.simpan_tahap_kontrak(text, integer, jsonb) from public, anon;
grant execute on function public.simpan_tahap_kontrak(text, integer, jsonb) to authenticated;

create or replace function public.ubah_tahap_paket(p_id text, p_ubah jsonb, p_dari integer default null, p_lanjut jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_saya public.pengguna;
  p0 public.paket_pengadaan; -- sebelum diubah
  p public.paket_pengadaan;
  v_lama public.paket_pengadaan; -- sebelum satu tahap diubah
  v_kontrak boolean;
  v_akhir int;
  v_penuh int;
  v_tahap int[];
  t int;
  d jsonb;
  r jsonb;
  n int := 0;
  v_jangka int;
  v_akt jsonb := '[]'::jsonb;
  v_ikut jsonb := '[]'::jsonb;
  v_penyedia boolean := false;
  v_ulang boolean; -- dikembalikan pejabat, dan tahap akhirnya (yang mencatatnya sendiri) tidak ikut disimpan
begin
  v_saya := app.wajib_profil();
  if p_ubah is null or jsonb_typeof(p_ubah) <> 'object' or p_ubah = '{}'::jsonb
     or exists (select 1 from jsonb_each(p_ubah) e where e.key !~ '^[1-7]$' or jsonb_typeof(e.value) <> 'object') then
    raise exception 'Isian perubahan tidak valid';
  end if;
  select * into p0 from public.paket_pengadaan where id = p_id and deleted_at is null for update;
  if p0.id is null then raise exception 'Paket % tidak ditemukan', p_id; end if;
  v_kontrak := p0.alur = 'Kontrak';
  v_akhir := p0.tahap;
  v_penuh := case when v_kontrak then 7 else 4 end;
  if p0.pengajuan_id is not null then
    raise exception 'Paket % sudah divalidasi dan masuk sebagai %. Batalkan tahap akhirnya lebih dulu bila dokumennya harus diubah.', p_id, p0.pengajuan_id;
  end if;
  select array_agg(e.key::int order by e.key::int) into v_tahap from jsonb_each(p_ubah) e;
  if v_tahap[cardinality(v_tahap)] > v_akhir then
    raise exception 'Paket % sudah diubah pengguna lain (kini tahap %). Muat ulang halaman.', p_id, v_akhir;
  end if;

  foreach t in array v_tahap loop
    -- fungsi tiap tahap hanya mengubah tahap terakhir, jadi tahapnya dimundurkan sementara di transaksi ini
    update public.paket_pengadaan set tahap = t, arsip = coalesce(arsip, p0.arsip) where id = p_id returning * into v_lama;
    d := p_ubah->(t::text);
    if t = 1 then
      if v_kontrak then r := public.simpan_nota_dinas_kontrak(p_id, d); else r := public.simpan_nota_dinas(p_id, d); end if;
    else
      d := app.isian_tahap(v_lama, t) || d;
      if v_kontrak then r := public.simpan_tahap_kontrak(p_id, t, d);
      elsif t = 2 then r := public.simpan_pesanan(p_id, d);
      elsif t = 3 then r := public.simpan_pembelian(p_id, d);
      else r := public.simpan_kwitansi(p_id, d); end if;
    end if;
    n := n + coalesce((r->>'berubah')::int, 0);
    v_akt := coalesce(r->'aktivitas', '[]'::jsonb) || v_akt; -- terbaru di atas
    v_penyedia := v_penyedia or coalesce(r->>'penyedia', '') = 'true';

    -- yang tadinya sama ikut berubah
    select * into p from public.paket_pengadaan where id = p_id;
    if v_akhir > 1 and p.dana <> p0.dana then
      raise exception 'Sumber dana paket % tidak bisa diubah karena dokumen berikutnya sudah tersimpan', p_id;
    end if;
    if t = 1 then
      if v_akhir >= 3 and p.item is distinct from v_lama.item then p.item := app.bawa_harga(v_lama.item, p.item, v_kontrak, v_akhir); end if;
      if v_kontrak and v_akhir >= 3 and p.kontrak->'penawaran'->'hari' = v_lama.kontrak->'nd'->'jangkaHari' then
        p.kontrak := jsonb_set(p.kontrak, '{penawaran,hari}', p.kontrak->'nd'->'jangkaHari');
      end if;
      if v_kontrak and v_akhir >= 5 then
        v_jangka := (p.kontrak->'nd'->>'jangkaHari')::int;
        p.kontrak := jsonb_set(p.kontrak, '{spk,selesai}', to_jsonb((p.kontrak->'spk'->>'spTanggal')::date + v_jangka - 1));
      end if;
      if not v_kontrak and v_akhir >= 3 and v_lama.ppn_beli = v_lama.ppn then p.ppn_beli := p.ppn; end if;
    elsif t = 3 and v_kontrak and v_akhir >= 4 then
      select jsonb_agg(case when (o.value->>'harga')::numeric = (o.value->>'hargaTawar')::numeric then b.value || jsonb_build_object('harga', b.value->'hargaTawar')
                            else b.value end order by b.ordinality) into p.item
      from jsonb_array_elements(p.item) with ordinality b join jsonb_array_elements(v_lama.item) with ordinality o using (ordinality);
    end if;
    if t in (1, 3) then update public.paket_pengadaan set item = p.item, kontrak = p.kontrak, ppn_beli = p.ppn_beli where id = p_id; end if;
  end loop;

  select * into p from public.paket_pengadaan where id = p_id;
  p.tahap := v_akhir;
  perform app.periksa_urutan_paket(p);
  -- hari terakhir kontrak atau tanggal BAST berubah: dokumen pembayaran yang sudah tersimpan ikut diperiksa, kecuali SPK-nya terlambat
  -- (sudah terlambat sebelumnya, atau serah terimanya ikut diubah: pilihan Terlambat-nya diperiksa di simpan_tahap_kontrak)
  if v_kontrak and v_akhir >= 6
     and (p.kontrak->'spk'->'selesai', p.kontrak->'terima'->'bastTanggal') is distinct from (p0.kontrak->'spk'->'selesai', p0.kontrak->'terima'->'bastTanggal')
     and not (app.hari_terlambat(p.kontrak) > 0 and (app.hari_terlambat(p0.kontrak) > 0 or 6 = any (v_tahap))) then
    perform app.wajib_dalam_kontrak(p.kontrak->'spk'->>'selesai', p.kontrak->'terima',
      '{"bapTanggal":"Tanggal BA pemeriksaan","bastTanggal":"Tanggal BAST","bsthpTanggal":"Tanggal serah terima ke KPA"}');
    if v_akhir >= 7 then
      perform app.wajib_dalam_kontrak(p.kontrak->'spk'->>'selesai', p.kontrak->'bayar',
        '{"mohonTanggal":"Tanggal permohonan pembayaran","bapTanggal":"Tanggal BA pembayaran","kwTanggal":"Tanggal kuitansi"}');
    end if;
  end if;
  -- menyimpan paket yang dikembalikan berarti mengajukannya lagi, walau isiannya sudah benar (sama dengan simpan_kwitansi)
  v_ulang := v_akhir = v_penuh and coalesce(p0.validasi ? 'kembali', false) and not v_penuh = any (v_tahap);
  if v_ulang then n := n + 1; end if;
  update public.paket_pengadaan set
    tahap = v_akhir,
    arsip = case when v_akhir < v_penuh then p0.arsip when n > 0 then app.arsip_paket(p) else p0.arsip end,
    -- hanya tahap akhir yang diubah: aturan yang sama dengan sebelumnya; tahap lain: divalidasi ulang
    validasi = case when v_akhir < v_penuh or n = 0 then p0.validasi
                    when v_tahap = array[v_penuh] then app.validasi_setelah_ubah(v_saya, p0) end
  where id = p_id;

  -- catat yang ikut menyesuaikan
  if n > 0 then
    if v_kontrak and v_akhir >= 3 and not 3 = any (v_tahap) then
      if app.total_ppn(app.jumlah_item(p0.item, 'hargaTawar'), p0.ppn) <> app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn) then
        v_ikut := v_ikut || app.ubah('Total penawaran', app.rupiah(app.total_ppn(app.jumlah_item(p0.item, 'hargaTawar'), p0.ppn)), app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn)));
      end if;
      if p0.kontrak->'penawaran'->'hari' <> p.kontrak->'penawaran'->'hari' then
        v_ikut := v_ikut || app.ubah('Waktu pelaksanaan ditawarkan', (p0.kontrak->'penawaran'->>'hari') || ' hari', (p.kontrak->'penawaran'->>'hari') || ' hari');
      end if;
    end if;
    if v_kontrak and v_akhir >= 4 and not 4 = any (v_tahap)
       and app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn) <> app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn) then
      v_ikut := v_ikut || app.ubah('Total hasil negosiasi', app.rupiah(app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn)), app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn)));
    end if;
    if v_kontrak and v_akhir >= 5 and not 5 = any (v_tahap) and p0.kontrak->'spk'->'selesai' <> p.kontrak->'spk'->'selesai' then
      v_ikut := v_ikut || app.ubah('Batas penyelesaian', app.tgl((p0.kontrak->'spk'->>'selesai')::date), app.tgl((p.kontrak->'spk'->>'selesai')::date));
    end if;
    if not v_kontrak and v_akhir >= 3 and not 3 = any (v_tahap)
       and app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn_beli) <> app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn_beli) then
      v_ikut := v_ikut || app.ubah('Total pembelian', app.rupiah(app.total_ppn(app.jumlah_item(p0.item, 'harga'), p0.ppn_beli)), app.rupiah(app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn_beli)));
    end if;
    if jsonb_array_length(v_ikut) > 0 then
      v_akt := jsonb_build_array(app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'menyesuaikan dokumen lain setelah perubahan', p_id, p.pekerjaan, v_ikut, null, p.unit)) || v_akt;
    end if;
  end if;

  if v_ulang then
    v_akt := jsonb_build_array(app.catat(v_saya.id, 'Ubah', 'Pengadaan', 'mengajukan ulang dokumen untuk divalidasi', p_id, p.pekerjaan,
      jsonb_build_array(app.ubah('Validasi', 'dikembalikan', 'diajukan ulang')), null, p.unit)) || v_akt;
  end if;

  if p_lanjut is not null then
    r := public.lanjutkan_belanja(p_id, p_dari, p_lanjut);
    n := n + (r->>'berubah')::int;
    v_akt := coalesce(r->'aktivitas', '[]'::jsonb) || v_akt;
  end if;
  return jsonb_build_object('berubah', n, 'paket', app.json_paket(p_id), 'aktivitas', v_akt, 'penyedia', v_penyedia, 'ikut', v_ikut);
end;
$function$;

revoke all on function public.ubah_tahap_paket(text, jsonb, integer, jsonb) from public, anon;
grant execute on function public.ubah_tahap_paket(text, jsonb, integer, jsonb) to authenticated;

create or replace function public.simpan_referensi(p_jenis text, p_data jsonb, p_kode text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saya public.pengguna;
  v_label text;
  v_ubah jsonb := '[]'::jsonb;
  v_obj_id text;
  v_obj_label text;
  u public.unit_kerja; a public.akun; d public.sumber_dana; pv public.penyedia;
  v_akt jsonb;
  -- isian penyedia
  v_bidang text := btrim(coalesce(p_data->>'bidang', ''));
  v_kota text := btrim(coalesce(p_data->>'kota', ''));
  v_alamat text := btrim(coalesce(p_data->>'alamat', ''));
  v_pimpinan text := btrim(coalesce(p_data->>'pimpinan', ''));
  v_jabatan text := btrim(coalesce(p_data->>'jabatan', ''));
  v_npwp text := btrim(coalesce(p_data->>'npwp', ''));
  v_bank text := btrim(coalesce(p_data->>'bank', ''));
  v_rekening text := btrim(coalesce(p_data->>'rekening', ''));
  v_jns text := upper(btrim(p_data->>'jnsPkr')); -- null = tidak dikirim (halaman lama): yang tersimpan tetap
begin
  -- v113: orang (pegawai & narasumber) punya tabel sendiri
  if p_jenis in ('pegawai', 'narasumber') then return app.simpan_orang(p_jenis, p_data, p_kode); end if;
  v_saya := app.wajib_izin('referensi.kelola', 'mengubah referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' when 'dana' then 'sumber dana' end;
  if v_label is null then raise exception 'Jenis referensi % tidak dikenal', p_jenis; end if;

  if p_jenis = 'penyedia' and v_jns not in ('', 'BRG', 'KONST') then raise exception 'JNS PKR harus BRG atau KONST'; end if;

  if p_kode is null then
    -- tambah baru
    case p_jenis
      when 'unit' then
        insert into public.unit_kerja (kode, nama, penanggung_jawab) values (upper(btrim(p_data->>'kode')), btrim(p_data->>'nama'), btrim(coalesce(p_data->>'penanggungJawab', '')))
        returning kode, nama into v_obj_id, v_obj_label;
      when 'akun' then
        insert into public.akun (kode, uraian) values (btrim(p_data->>'kode'), btrim(p_data->>'uraian')) returning kode, uraian into v_obj_id, v_obj_label;
      when 'dana' then
        insert into public.sumber_dana (kode, nama, warna) values (upper(btrim(p_data->>'kode')), btrim(p_data->>'nama'), btrim(p_data->>'warna')) returning kode, nama into v_obj_id, v_obj_label;
      when 'penyedia' then
        insert into public.penyedia (nama, bidang, kota, alamat, pimpinan, jabatan, npwp, bank, rekening, jns_pkr)
        values (btrim(p_data->>'nama'), v_bidang, v_kota, v_alamat, v_pimpinan, v_jabatan, v_npwp, v_bank, v_rekening, coalesce(v_jns, ''))
        returning id::text, nama into v_obj_id, v_obj_label;
    end case;
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'menambah ' || v_label, v_obj_id, v_obj_label);
  else
    -- ubah yang sudah ada
    case p_jenis
      when 'unit' then
        select * into u from public.unit_kerja where kode = p_kode and deleted_at is null for update;
        if u.kode is null then raise exception 'Unit % tidak ditemukan', p_kode; end if;
        if u.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', u.nama, btrim(p_data->>'nama')); end if;
        if u.penanggung_jawab <> btrim(coalesce(p_data->>'penanggungJawab', '')) then v_ubah := v_ubah || app.ubah('Penanggung jawab', u.penanggung_jawab, btrim(p_data->>'penanggungJawab')); end if;
        update public.unit_kerja set nama = btrim(p_data->>'nama'), penanggung_jawab = btrim(coalesce(p_data->>'penanggungJawab', '')) where kode = p_kode;
        v_obj_id := p_kode; v_obj_label := btrim(p_data->>'nama');
      when 'akun' then
        select * into a from public.akun where kode = p_kode and deleted_at is null for update;
        if a.kode is null then raise exception 'Akun % tidak ditemukan', p_kode; end if;
        if a.uraian <> btrim(p_data->>'uraian') then v_ubah := v_ubah || app.ubah('Uraian', a.uraian, btrim(p_data->>'uraian')); end if;
        update public.akun set uraian = btrim(p_data->>'uraian') where kode = p_kode;
        v_obj_id := p_kode; v_obj_label := btrim(p_data->>'uraian');
      when 'dana' then
        select * into d from public.sumber_dana where kode = p_kode and deleted_at is null for update;
        if d.kode is null then raise exception 'Sumber dana % tidak ditemukan', p_kode; end if;
        if d.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', d.nama, btrim(p_data->>'nama')); end if;
        if d.warna <> btrim(p_data->>'warna') then v_ubah := v_ubah || app.ubah('Warna', d.warna, btrim(p_data->>'warna')); end if;
        update public.sumber_dana set nama = btrim(p_data->>'nama'), warna = btrim(p_data->>'warna') where kode = p_kode;
        v_obj_id := p_kode; v_obj_label := btrim(p_data->>'nama');
      when 'penyedia' then
        select * into pv from public.penyedia where id = p_kode::uuid and kelompok = 'penyedia' and deleted_at is null for update;
        if pv.id is null then raise exception 'Penyedia tidak ditemukan'; end if;
        if pv.nama <> btrim(p_data->>'nama') then v_ubah := v_ubah || app.ubah('Nama', pv.nama, btrim(p_data->>'nama')); end if;
        if pv.bidang <> v_bidang then v_ubah := v_ubah || app.ubah('Bidang', nullif(pv.bidang, ''), nullif(v_bidang, '')); end if;
        v_jns := coalesce(v_jns, pv.jns_pkr);
        if pv.jns_pkr <> v_jns then v_ubah := v_ubah || app.ubah('JNS PKR', nullif(pv.jns_pkr, ''), nullif(v_jns, '')); end if;
        if pv.kota <> v_kota then v_ubah := v_ubah || app.ubah('Kota', nullif(pv.kota, ''), nullif(v_kota, '')); end if;
        if pv.alamat <> v_alamat then v_ubah := v_ubah || app.ubah('Alamat', nullif(pv.alamat, ''), nullif(v_alamat, '')); end if;
        if pv.pimpinan <> v_pimpinan then v_ubah := v_ubah || app.ubah('Pimpinan', nullif(pv.pimpinan, ''), nullif(v_pimpinan, '')); end if;
        if pv.jabatan <> v_jabatan then v_ubah := v_ubah || app.ubah('Jabatan pimpinan', nullif(pv.jabatan, ''), nullif(v_jabatan, '')); end if;
        if pv.npwp <> v_npwp then v_ubah := v_ubah || app.ubah('NPWP', nullif(pv.npwp, ''), nullif(v_npwp, '')); end if;
        if pv.bank <> v_bank then v_ubah := v_ubah || app.ubah('Bank', nullif(pv.bank, ''), nullif(v_bank, '')); end if;
        if pv.rekening <> v_rekening then v_ubah := v_ubah || app.ubah('No. rekening', nullif(pv.rekening, ''), nullif(v_rekening, '')); end if;
        if pv.aktif <> coalesce((p_data->>'aktif')::boolean, pv.aktif) then
          v_ubah := v_ubah || app.ubah('Status', case when pv.aktif then 'Aktif' else 'Tidak aktif' end, case when (p_data->>'aktif')::boolean then 'Aktif' else 'Tidak aktif' end);
        end if;
        update public.penyedia set nama = btrim(p_data->>'nama'), bidang = v_bidang, kota = v_kota, alamat = v_alamat, pimpinan = v_pimpinan,
          jabatan = v_jabatan, npwp = v_npwp, bank = v_bank, rekening = v_rekening, jns_pkr = v_jns, aktif = coalesce((p_data->>'aktif')::boolean, aktif)
        where id = pv.id;
        v_obj_id := pv.id::text; v_obj_label := btrim(p_data->>'nama');
    end case;
    if jsonb_array_length(v_ubah) = 0 then return jsonb_build_object('berubah', 0, 'aktivitas', '[]'::jsonb); end if;
    v_akt := app.catat(v_saya.id, 'Referensi', 'Referensi', 'mengubah ' || v_label, v_obj_id, v_obj_label, v_ubah);
  end if;
  return jsonb_build_object('berubah', greatest(jsonb_array_length(v_ubah), 1), 'aktivitas', jsonb_build_array(v_akt));
exception
  when unique_violation then
    if p_jenis = 'penyedia' then
      raise exception 'Penyedia "%" sudah ada', btrim(p_data->>'nama');
    end if;
    raise exception 'Kode atau nama % sudah ada', v_label;
  when check_violation then raise exception 'Isian % tidak valid (periksa format kode, panjang isian, atau warna #RRGGBB)', v_label;
end;
$$;

revoke all on function public.simpan_referensi(text, jsonb, text) from public, anon;
grant execute on function public.simpan_referensi(text, jsonb, text) to authenticated;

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
  v_saya := app.wajib_izin(case when p_jenis = 'pegawai' then 'referensi.penerima' else 'referensi.kelola' end, 'mengimpor referensi');
  v_label := case p_jenis when 'akun' then 'akun belanja' when 'unit' then 'unit kerja' when 'penyedia' then 'penyedia' when 'pegawai' then 'pegawai' end;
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
          insert into public.penyedia (nama, pimpinan, jabatan, alamat, bidang, kota, npwp, bank, rekening, jns_pkr)
          values (btrim(r->>'nama'), btrim(coalesce(r->>'pimpinan', '')), btrim(coalesce(r->>'jabatan', '')), btrim(coalesce(r->>'alamat', '')),
                  btrim(coalesce(r->>'bidang', '')), btrim(coalesce(r->>'kota', '')), btrim(coalesce(r->>'npwp', '')),
                  btrim(coalesce(r->>'bank', '')), btrim(coalesce(r->>'rekening', '')), upper(btrim(coalesce(r->>'jnsPkr', ''))))
          on conflict do nothing returning nama into v_kunci;
          if v_kunci is null then v_lewat := v_lewat || btrim(coalesce(r->>'nama', '')); end if;
        when 'pegawai' then
          -- NIP yang sama, atau nama yang sama tanpa NIP pembeda = orang yang sudah ada
          if app.orang_kembar('pegawai', r->>'nama', r->>'nip', null) is null then
            insert into public.penerima (kelompok, nama, nip, status, golongan, jabatan, npwp, bank, rekening)
            values ('pegawai', btrim(r->>'nama'), app.rapikan_nip(r->>'nip'), btrim(coalesce(r->>'status', '')), btrim(coalesce(r->>'golongan', '')),
                    btrim(coalesce(r->>'jabatan', '')), btrim(coalesce(r->>'npwp', '')), btrim(coalesce(r->>'bank', '')), btrim(coalesce(r->>'rekening', '')))
            on conflict do nothing returning nama into v_kunci;
          end if;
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

commit;
