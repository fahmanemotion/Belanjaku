/**
 * POST /api/pengguna/:id/sandi — Administrator mengatur ulang kata sandi pengguna lain.
 * Server membuat kata sandi sementara acak dan menandai akun "wajib ganti kata sandi":
 * saat masuk berikutnya pengguna harus membuat kata sandi baru sebelum bisa memakai aplikasi.
 * Header Authorization: Bearer <access token Administrator>. Balasan: { sandi, aktivitas }.
 */
import { TANDA_WAJIB_GANTI, buatSandiSementara } from "@/lib/sandi";
import { GalatApi, galatRpc, supabaseAdmin, tangani, wajibAdministrator } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return tangani(async () => {
    const aktor = await wajibAdministrator(req);
    const { id } = await ctx.params;
    if (!UUID.test(id)) throw new GalatApi(400, "ID pengguna tidak valid");
    if (id === aktor.id) throw new GalatApi(400, "Ganti kata sandi Anda sendiri lewat menu akun → Ganti kata sandi");
    const sb = supabaseAdmin();
    const { data: p } = await sb.from("pengguna").select("auth_id").eq("id", id).is("deleted_at", null).maybeSingle();
    if (!p?.auth_id) throw new GalatApi(404, "Akun login pengguna tidak ditemukan");

    const sandi = buatSandiSementara();
    // app_metadata digabung oleh Supabase Auth: kunci lain (provider dsb.) tetap ada
    const { error } = await sb.auth.admin.updateUserById(p.auth_id, {
      password: sandi,
      app_metadata: {
        [TANDA_WAJIB_GANTI]: true,
        password_direset_oleh: aktor.id,
        password_direset_pada: new Date().toISOString(),
      },
    });
    if (error) throw new GalatApi(400, /password/i.test(error.message) ? "Kata sandi ditolak Supabase (terlalu lemah)" : error.message);
    const { data, error: e2 } = await sb.rpc("admin_catat_sandi", { p_aktor: aktor.id, p_id: id });
    galatRpc(e2);
    return { sandi, aktivitas: data.aktivitas };
  });
}
