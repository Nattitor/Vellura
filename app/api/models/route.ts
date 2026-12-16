import { createClient } from "@/utils/supabase/server";
import { parseStoredUserKeys } from "@/utils/byok";
import { getModelCatalog } from "@/utils/model-catalog";
import { publicCustomAPIConfig, readCustomAPIConfig } from "@/utils/custom-api-config";
import { publicVertexConfig, readVertexConfig } from "@/utils/vertex-config";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  const { data: profile, error } = await supabase.from("profiles").select("byok_key").eq("id", user.id).single();
  if (error || !profile) return Response.json({ error: "Catalog temporarily unavailable" }, { status: 503, headers });
  const userKeys = parseStoredUserKeys(profile.byok_key);
  const catalog = await getModelCatalog({ userId: user.id, userKeys, force: new URL(request.url).searchParams.get("refresh") === "1" });
  return Response.json({
    ...catalog,
    configuredProviders: Object.keys(userKeys),
    custom: publicCustomAPIConfig(readCustomAPIConfig(userKeys.custom)),
    vertex: publicVertexConfig(readVertexConfig(userKeys.vertex)),
  }, { headers });
}
