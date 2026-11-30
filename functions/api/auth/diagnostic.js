import { json } from "../_utils.js";

export async function onRequestGet({ env }) {
  const url = (env.SUPABASE_URL || "").replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || "";
  const result = { configured: { url: Boolean(url), key: Boolean(key) }, connectivity: "not-tested" };
  if (!url || !key) return json(result, 200);
  try {
    const response = await fetch(url + "/auth/v1/settings", {
      headers: { apikey: key },
      signal: AbortSignal.timeout(5000)
    });
    result.connectivity = response.ok ? "connected" : "rejected";
    result.status = response.status;
  } catch {
    result.connectivity = "unreachable";
  }
  return json(result, 200);
}
