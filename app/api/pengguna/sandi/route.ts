/**
 * GET /api/pengguna/sandi — status kata sandi semua pengguna untuk modul Pengguna (khusus Administrator).
 * Tidak memuat isi kata sandi: untuk melihatnya pakai GET /api/pengguna/:id/sandi (tercatat di riwayat).
 */
import { wajibGantiSandi, type StatusSandi } from "@/lib/sandi";
import { GalatApi, supabaseAdmin, tangani, wajibAdministrator } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return tangani(async () => {
    await wajibAdministrator(req);
    const sb = supabaseAdmin();
    const [profil, sandi] = await Promise.all([
      sb.from("pengguna").select("id, nama, auth_id").is("deleted_at", null),
      sb.from("sandi_pengguna").select("pengguna_id, sandi_terenkripsi, diatur_oleh, diatur_pada, diganti_pengguna_pada"),
    ]);
    if (profil.error || sandi.error) throw new GalatApi(500, "Status kata sandi tidak dapat dibaca");

    // tanda "wajib ganti" ada di Supabase Auth (app_metadata)
    const menunggu = new Set<string>();
    for (let page = 1; ; page++) {
      const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new GalatApi(500, "Akun login tidak dapat dibaca");
      data.users.filter((u) => wajibGantiSandi(u)).forEach((u) => menunggu.add(u.id));
      if (data.users.length < 1000) break;
    }

    const nama = new Map(profil.data.map((p) => [p.id, p.nama as string]));
    const perPengguna = new Map(sandi.data.map((s) => [s.pengguna_id, s]));
    const status: StatusSandi[] = profil.data.map((p) => {
      const s = perPengguna.get(p.id);
      return {
        id: p.id,
        bisaDilihat: Boolean(s?.sandi_terenkripsi),
        diaturPada: s?.diatur_pada ?? null,
        diaturOleh: s?.diatur_oleh ? nama.get(s.diatur_oleh) ?? null : null,
        digantiPenggunaPada: s?.diganti_pengguna_pada ?? null,
        menungguGanti: p.auth_id ? menunggu.has(p.auth_id) : false,
      };
    });
    return { status };
  });
}
