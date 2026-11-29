import { json, isSameOrigin } from "../_utils.js";
export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: "Request origin rejected." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const tokenValid = (typeof body?.access_token === "string" && body.access_token.length >= 40 && body.access_token.length <= 4096) ||
    (typeof body?.token_hash === "string" && body.token_hash.length >= 20 && body.token_hash.length <= 4096);
  if (!tokenValid || typeof body.password !== "string" || body.password.length < 12 || body.password.length > 256)
    return json({ error: "Invalid recovery request or password." }, 400);
  const url = (env.SUPABASE_URL || "").replace(/\\/rest\\/v1\\/?$/, "").replace(/\\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json({ error: "Authentication service is not configured." }, 503);
  let token = body.access_token;
  if (body.token_hash) {
    const verify = await fetch(url + "/auth/v1/verify", {
      method: "POST", headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ token_hash: body.token_hash, type: "recovery" })
    });
    if (!verify.ok) return json({ error: "Recovery link is invalid or expired. Request a new one." }, 401);
    const verified = await verify.json(); token = verified.access_token;
  }
  if (!token) return json({ error: "Recovery session is invalid or expired." }, 401);
  const authorization = "Bearer " + token;
  const userResponse = await fetch(url + "/auth/v1/user", { headers: { apikey: key, Authorization: authorization } });
  if (!userResponse.ok) return json({ error: "Recovery session is invalid or expired." }, 401);
  const user = await userResponse.json();
  if (!user?.id) return json({ error: "Recovery session is invalid or expired." }, 401);
  const profileResponse = await fetch(url + "/rest/v1/profiles?id=eq." + encodeURIComponent(user.id) + "&select=id,role,is_active", {
    headers: { apikey: key, Authorization: authorization, Accept: "application/json" }
  });
  if (!profileResponse.ok) return json({ error: "Administrator access could not be verified." }, 403);
  const profiles = await profileResponse.json(), profile = profiles[0];
  if (!profile || profile.is_active !== true || !["group_admin", "company_admin"].includes(profile.role))
    return json({ error: "This account does not have active administrator access." }, 403);
  const update = await fetch(url + "/auth/v1/user", {
    method: "PUT", headers: { apikey: key, Authorization: authorization, "content-type": "application/json" },
    body: JSON.stringify({ password: body.password })
  });
  if (!update.ok) return json({ error: "Password update failed. Request a fresh recovery email and try again." }, 400);
  await fetch(url + "/auth/v1/logout", { method: "POST", headers: { apikey: key, Authorization: authorization } });
  return json({ ok: true });
}