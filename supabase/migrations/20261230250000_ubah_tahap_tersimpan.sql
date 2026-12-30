-- =====================================================================
-- BELANJAKU v103 — dokumen yang sudah tersimpan bisa diubah tanpa membatalkan tahap sesudahnya
--
--   ubah_tahap_paket (baru): mengubah satu atau beberapa tahap Kwitansi / SPK yang sudah tersimpan, selama paketnya belum selesai
--   divalidasi. Aturan & hak tiap tahap tetap diperiksa fungsi tahapnya masing-masing (simpan_nota_dinas, simpan_pesanan,
--   simpan_pembelian, simpan_kwitansi, simpan_nota_dinas_kontrak, simpan_tahap_kontrak); fungsi ini menambahkan:
--     - isian yang tidak dikirim memakai yang sudah tersimpan;
--     - yang tadinya sama ikut berubah: harga penawaran/pembelian = HPS, harga negosiasi = penawaran, waktu pelaksanaan = jangka waktu;
--     - tanggal dan harga tahap sesudahnya diperiksa ulang; bila tidak cocok lagi, tidak ada yang tersimpan;
--     - dokumen yang sudah divalidasi sebagian harus divalidasi ulang; yang dikembalikan diajukan ulang.
--
-- Paket yang sudah ada tidak diubah.
--
-- Aman dijalankan ulang. Jalankan di Supabase → SQL Editor (setelah skrip 20261230240000) SEBELUM menerbitkan versinya.
-- =====================================================================
begin;

-- Harga satuan satu kolom, urut sesuai daftar barang (bentuk isian `harga`)
create or replace function app.harga_item(p_item jsonb, p_kolom text)
returns jsonb language sql immutable set search_path = ''
as $function$
  select coalesce(jsonb_agg(coalesce(e.value->p_kolom, '0'::jsonb) order by e.ordinality), '[]'::jsonb)
  from jsonb_array_elements(p_item) with ordinality e
$function$;

-- Isian tahap yang sudah tersimpan, bentuknya sama dengan yang dikirim form tahap itu (tahap 1 selalu dikirim lengkap)
create or replace function app.isian_tahap(p public.paket_pengadaan, p_tahap integer)
returns jsonb language sql stable security definer set search_path = ''
as $function$
  with peny as (
    select jsonb_build_object('id', v.id, 'nama', v.nama, 'pimpinan', v.pimpinan, 'jabatan', v.jabatan, 'alamat', v.alamat,
      'kota', v.kota, 'npwp', v.npwp, 'bank', v.bank, 'rekening', v.rekening) as isi
    from public.penyedia v where v.id = p.penyedia_id
  )
  select coalesce(jsonb_strip_nulls(case
    when p.alur = 'Kontrak' then case p_tahap
      when 2 then (p.kontrak->'undangan') || jsonb_build_object('ppId', p.pp_id, 'penyedia', (select isi from peny))
      when 3 then (p.kontrak->'penawaran') || jsonb_build_object('harga', app.harga_item(p.item, 'hargaTawar'))
      when 4 then (p.kontrak->'evaluasi') || jsonb_build_object('harga', app.harga_item(p.item, 'harga'))
      when 5 then p.kontrak->'spk'
      when 6 then p.kontrak->'terima'
      when 7 then p.kontrak->'bayar'
    end
    else case p_tahap
      when 2 then jsonb_build_object('spNomor', p.sp_nomor, 'spTanggal', p.sp_tanggal, 'batasHari', p.sp_batas_hari,
        'ppId', p.pp_id, 'penyedia', (select isi from peny))
      when 3 then jsonb_build_object('notaNomor', p.nota_nomor, 'notaTanggal', p.nota_tanggal, 'ppn', p.ppn_beli,
        'harga', app.harga_item(p.item, 'harga'))
      when 4 then jsonb_build_object('kwNomor', p.kw_nomor, 'kwTanggal', p.kw_tanggal, 'bapNomor', p.bap_nomor, 'bapTanggal', p.bap_tanggal,
        'bastNomor', p.bast_nomor, 'bastTanggal', p.bast_tanggal, 'centang', p.bap_centang)
    end
  end), '{}'::jsonb)
$function$;

-- Harga tahap sesudahnya untuk daftar barang yang baru diubah. Pasangannya barang bernama sama (posisi yang sama didahulukan), atau
-- barang di posisi yang sama bila hanya namanya yang diganti. Harga yang tadinya sama dengan acuannya mengikuti; yang berbeda tetap.
create or replace function app.bawa_harga(p_lama jsonb, p_baru jsonb, p_kontrak boolean, p_tahap integer)
returns jsonb language plpgsql immutable set search_path = ''
as $function$
declare
  v jsonb := '[]'::jsonb;
  n jsonb;
  o jsonb;
  i int := 0;
  j int;
  v_pakai int[] := '{}';
  v_tetap boolean := jsonb_array_length(p_lama) = jsonb_array_length(p_baru);
  v_tawar jsonb;
  v_harga jsonb;
begin
  for n in select e.value from jsonb_array_elements(p_baru) with ordinality e order by e.ordinality loop
    j := null;
    o := null;
    if n ? 'judul' then
      v_tawar := '0'::jsonb;
      v_harga := '0'::jsonb;
    else
      select e.ordinality::int - 1 into j from jsonb_array_elements(p_lama) with ordinality e
      where not (e.value ? 'judul') and lower(e.value->>'uraian') = lower(n->>'uraian') and not (e.ordinality::int - 1) = any (v_pakai)
      order by (e.ordinality::int - 1 = i) desc, e.ordinality limit 1;
      if j is null and v_tetap and not ((p_lama->i) ? 'judul') and not i = any (v_pakai)
         and not exists (select 1 from jsonb_array_elements(p_baru) b where lower(b.value->>'uraian') = lower(p_lama->i->>'uraian')) then
        j := i;
      end if;
      if j is not null then
        v_pakai := v_pakai || j;
        o := p_lama->j;
      end if;
      v_tawar := case when (o->>'hargaTawar')::numeric <> (o->>'hargaHps')::numeric then o->'hargaTawar' else n->'hargaHps' end;
      v_harga := case when p_kontrak then
                        case when (o->>'harga')::numeric <> (o->>'hargaTawar')::numeric then o->'harga' else v_tawar end
                      when (o->>'harga')::numeric <> (o->>'hargaHps')::numeric then o->'harga'
                      else n->'hargaHps' end;
    end if;
    n := n - 'harga' - 'hargaTawar';
    if p_kontrak and p_tahap >= 3 then n := n || jsonb_build_object('hargaTawar', v_tawar); end if;
    if p_tahap >= (case when p_kontrak then 4 else 3 end) then n := n || jsonb_build_object('harga', v_harga); end if;
    v := v || jsonb_build_array(n);
    i := i + 1;
  end loop;
  return v;
end;
$function$;

-- Tanggal & harga antartahap yang sudah tersimpan. Urutan di dalam satu tahap diperiksa fungsi tahapnya.
create or replace function app.periksa_urutan_paket(p public.paket_pengadaan)
returns void language plpgsql stable set search_path = ''
as $function$
declare
  k jsonb := coalesce(p.kontrak, '{}'::jsonb);
  r record;
  v_hps bigint := app.total_ppn(app.jumlah_item(p.item, 'hargaHps'), p.ppn);
  v_tawar bigint;
  v_akhir bigint;
begin
  if p.alur = 'Kontrak' then
    for r in
      select x.* from (values
        (2, 'nota dinas', p.nd_tanggal, 'dokumen pengadaan', (k->'undangan'->>'dokTanggal')::date),
        (3, 'undangan', (k->'undangan'->>'tanggal')::date, 'surat penawaran', (k->'penawaran'->>'tanggal')::date),
        (4, 'surat penawaran', (k->'penawaran'->>'tanggal')::date, 'BA pembukaan', (k->'evaluasi'->>'tanggal')::date),
        (5, 'BAHPL', coalesce(k->'evaluasi'->>'bahplTanggal', k->'evaluasi'->>'tanggal')::date, 'SPK', (k->'spk'->>'tanggal')::date),
        (6, 'surat pesanan', (k->'spk'->>'spTanggal')::date, 'BA pemeriksaan', (k->'terima'->>'bapTanggal')::date),
        (7, 'BAST', (k->'terima'->>'bastTanggal')::date, 'permohonan pembayaran', (k->'bayar'->>'mohonTanggal')::date),
        (7, 'BAST', (k->'terima'->>'bastTanggal')::date, 'BA pembayaran', (k->'bayar'->>'bapTanggal')::date),
        (7, 'BAST', (k->'terima'->>'bastTanggal')::date, 'kuitansi', (k->'bayar'->>'kwTanggal')::date)
      ) as x(tahap, nama, tanggal, nama_lanjut, lanjut)
      where x.tahap <= p.tahap and x.lanjut < x.tanggal
    loop
      raise exception 'Tanggal % (%) melewati tanggal % (%) yang sudah tersimpan. Ubah dulu tanggal %.',
        r.nama, app.tgl(r.tanggal), r.nama_lanjut, app.tgl(r.lanjut), r.nama_lanjut;
    end loop;
    if p.tahap >= 3 then
      if (k->'penawaran'->>'tanggal')::date > (k->'undangan'->>'masukTanggal')::date then
        raise exception 'Batas pemasukan penawaran (%) lebih awal dari tanggal surat penawaran (%) yang sudah tersimpan. Ubah dulu tanggal surat penawaran.',
          app.tgl((k->'undangan'->>'masukTanggal')::date), app.tgl((k->'penawaran'->>'tanggal')::date);
      end if;
      if (k->'penawaran'->>'hari')::int > (k->'nd'->>'jangkaHari')::int then
        raise exception 'Waktu pelaksanaan yang ditawarkan (% hari) melebihi jangka waktu paket (% hari). Ubah dulu di tahap penawaran penyedia.',
          k->'penawaran'->>'hari', k->'nd'->>'jangkaHari';
      end if;
      v_tawar := app.total_ppn(app.jumlah_item(p.item, 'hargaTawar'), p.ppn);
      if v_tawar > v_hps then
        raise exception 'Total penawaran % melebihi HPS %. Ubah dulu harga di tahap penawaran penyedia.', app.rupiah(v_tawar), app.rupiah(v_hps);
      end if;
    end if;
    if p.tahap >= 4 then
      v_akhir := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn);
      if v_akhir > v_tawar then
        raise exception 'Total hasil negosiasi % melebihi penawaran %. Ubah dulu harga di tahap evaluasi & negosiasi.', app.rupiah(v_akhir), app.rupiah(v_tawar);
      end if;
    end if;
    return;
  end if;

  for r in
    select x.* from (values
      (2, 'nota dinas', p.nd_tanggal, 'surat pesanan', p.sp_tanggal),
      (3, 'surat pesanan', p.sp_tanggal, 'nota pembelian', p.nota_tanggal),
      (4, 'nota pembelian', p.nota_tanggal, 'BA pemeriksaan', p.bap_tanggal),
      (4, 'nota pembelian', p.nota_tanggal, 'BAST', p.bast_tanggal),
      (4, 'nota pembelian', p.nota_tanggal, 'kwitansi', p.kw_tanggal)
    ) as x(tahap, nama, tanggal, nama_lanjut, lanjut)
    where x.tahap <= p.tahap and x.lanjut < x.tanggal
  loop
    raise exception 'Tanggal % (%) melewati tanggal % (%) yang sudah tersimpan. Ubah dulu tanggal %.',
      r.nama, app.tgl(r.tanggal), r.nama_lanjut, app.tgl(r.lanjut), r.nama_lanjut;
  end loop;
  if p.tahap >= 3 then
    v_akhir := app.total_ppn(app.jumlah_item(p.item, 'harga'), p.ppn_beli);
    if v_akhir > v_hps then
      raise exception 'Total pembelian % melebihi HPS %. Ubah dulu harga di tahap nota pembelian.', app.rupiah(v_akhir), app.rupiah(v_hps);
    end if;
  end if;
end;
$function$;

-- p_ubah   : {"<nomor tahap>": isian}, hanya tahap yang sudah tersimpan
-- p_dari & p_lanjut : boleh kosong; tahap berikutnya yang ikut disimpan (SPK), sama dengan lanjutkan_belanja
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

revoke all on function app.harga_item(jsonb, text) from public, anon, authenticated;
revoke all on function app.isian_tahap(public.paket_pengadaan, integer) from public, anon, authenticated;
revoke all on function app.bawa_harga(jsonb, jsonb, boolean, integer) from public, anon, authenticated;
revoke all on function app.periksa_urutan_paket(public.paket_pengadaan) from public, anon, authenticated;
revoke all on function public.ubah_tahap_paket(text, jsonb, integer, jsonb) from public, anon;
grant execute on function public.ubah_tahap_paket(text, jsonb, integer, jsonb) to authenticated;

commit;
