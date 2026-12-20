/**
 * Kata sandi pengguna lain — khusus Administrator (header Authorization: Bearer <access token>).
 *
 * POST /api/pengguna/:id/sandi — ubah kata sandi secara langsung.
 *   Body (semua opsional): { sandi?: string, wajibGanti?: boolean }
 *   - sandi kosong → server membuat kata sandi acak (XXXX-XXXX-XXXX)
 *   - wajibGanti true → pengguna harus membuat kata sandi baru saat masuk berikutnya
 *   Sandi disimpan terenkripsi agar bisa dilihat lagi oleh Administrator (lib/sandiRahasia.ts).
 *   Balasan: { sandi, tersimpan, aktivitas }.
 *
 * GET /api/pengguna/:id/sandi — lihat kata sandi terbaru pengguna (diatur Administrator atau dibuat pengguna sendiri).
 *   Setiap kali dilihat tercatat di Riwayat Aktivitas. Balasan: { sandi, diaturPada, olehPengguna, aktivitas }.
 */
import { dekripsiSandi, simpanSandi } from "@/lib/sandiRahasia";
import { TANDA_WAJIB_GANTI, buatSandiSementara } from "@/lib/sandi";
import { GalatApi, galatRpc, sandiValid, supabaseAdmin, tangani, wajibAdministrator } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Konteks = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function idPenggunaLain(ctx: Konteks, aktorId: string) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new GalatApi(400, "ID pengguna tidak valid");
  if (id === aktorId) throw new GalatApi(400, "Kata sandi Anda sendiri dikelola lewat menu akun → Ganti kata sandi");
  return id;
}

export async function POST(req: Request, ctx: Konteks) {
  return tangani(async () => {
    const aktor = await wajibAdministrator(req);
    const id = await idPenggunaLain(ctx, aktor.id);
    const b = (await req.json().catch(() => null)) as { sandi?: unknown; wajibGanti?: unknown } | null;
    const diketik = typeof b?.sandi === "string" && b.sandi !== "";
    const sandi = diketik ? sandiValid(b!.sandi) : buatSandiSementara();
    const wajibGanti = b?.wajibGanti === true;

    const sb = supabaseAdmin();
    const { data: p } = await sb.from("pengguna").select("auth_id").eq("id", id).is("deleted_at", null).maybeSingle();
    if (!p?.auth_id) throw new GalatApi(404, "Akun login pengguna tidak ditemukan");

    // app_metadata digabung oleh Supabase Auth: kunci lain (provider dsb.) tetap ada
    const { error } = await sb.auth.admin.updateUserById(p.auth_id, {
      password: sandi,
      app_metadata: {
        [TANDA_WAJIB_GANTI]: wajibGanti,
        password_direset_oleh: aktor.id,
        password_direset_pada: new Date().toISOString(),
      },
    });
    if (error) throw new GalatApi(400, /password/i.test(error.message) ? "Kata sandi ditolak Supabase (terlalu lemah)" : error.message);
    const tersimpan = await simpanSandi(sb, { penggunaId: id, sandi, olehId: aktor.id, sendiri: false });
    const { data, error: e2 } = await sb.rpc("admin_catat_sandi", { p_aktor: aktor.id, p_id: id });
    galatRpc(e2);
    return { sandi, tersimpan, aktivitas: data.aktivitas };
  });
}

export async function GET(req: Request, ctx: Konteks) {
  return tangani(async () => {
    const aktor = await wajibAdministrator(req);
    const id = await idPenggunaLain(ctx, aktor.id);
    const sb = supabaseAdmin();
    const { data: s, error } = await sb
      .from("sandi_pengguna")
      .select("sandi_terenkripsi, diatur_pada, diganti_pengguna_pada")
      .eq("pengguna_id", id)
      .maybeSingle();
    if (error) throw new GalatApi(500, "Data kata sandi tidak dapat dibaca");
    if (!s?.sandi_terenkripsi) {
      throw new GalatApi(
        404,
        "Belum ada kata sandi tersimpan untuk pengguna ini (kata sandinya dibuat sebelum fitur ini ada). Ubah kata sandinya, atau tunggu ia menggantinya sendiri.",
      );
    }
    const sandi = dekripsiSandi(s.sandi_terenkripsi);
    if (!sandi) throw new GalatApi(409, "Kata sandi tersimpan tidak bisa dibuka (kunci server sudah berganti). Ubah kata sandinya.");
    const { data: log, error: e2 } = await sb.rpc("admin_catat_lihat_sandi", { p_aktor: aktor.id, p_id: id });
    galatRpc(e2);
    return { sandi, diaturPada: s.diatur_pada, olehPengguna: Boolean(s.diganti_pengguna_pada), aktivitas: log ? [log] : [] };
  });
}
