import { json, getAdminContext, authResponse, supabaseRequest } from "../_utils.js";

export async function onRequestGet({ request, env }) {
  try {
    const ctx = await getAdminContext(request, env);
    if (ctx.error) return authResponse({ error: ctx.error }, ctx, ctx.error === "unauthorized" ? 401 : 403);

    const params = new URLSearchParams({
      select: "id,occurred_at,actor_name,actor_role,company_id,action,entity_type,entity_id,metadata",
      order: "occurred_at.desc",
      limit: "100",
    });
    if (ctx.profile.role === "company_admin") {
      params.set("company_id", "eq." + ctx.profile.company_id);
    }

    const response = await supabaseRequest(ctx, "/rest/v1/admin_audit_logs?" + params);
    if (!response.ok) return authResponse({ error: "Unable to load audit history." }, ctx, 502);
    return authResponse({ logs: await response.json() }, ctx);
  } catch {
    return json({ error: "Audit log service unavailable." }, 503);
  }
}
