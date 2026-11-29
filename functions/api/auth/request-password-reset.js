import { json, isSameOrigin } from "../_utils.js";
const SITE_ORIGIN = "https://hauagroup-webgpt.pages.dev";
export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: "Request origin rejected." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  if (!body || typeof body.email !== "string" || body.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    return json({ error: "Enter a valid email address." }, 400);
  }
  const url = (env.SUPABASE_URL || "").replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json({ error: "Authentication service is not configured." }, 503);
  const redirectTo = SITE_ORIGIN + "/admin/reset-password.html";
  const response = await fetch(url + "/auth/v1/recover?redirect_to=" + encodeURIComponent(redirectTo), {
    method: "POST", headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ email: body.email.trim().toLowerCase() })
  });
  if (!response.ok) return json({ error: "Unable to process the recovery request." }, response.status === 429 ? 429 : 502);
  return json({ ok: true });
}