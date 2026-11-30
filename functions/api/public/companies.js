import { json } from "../_utils.js";

export async function onRequestGet({ env }) {
  const rawUrl = (env.SUPABASE_URL || "").trim();
  // Normalize Supabase project URL even if the Cloudflare variable includes /rest/v1.
  const url = rawUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json({ error: "Public data service configuration missing.", details: { url: Boolean(url), key: Boolean(key) } }, 503);
  try {
    const response = await fetch(`${url}/rest/v1/companies?is_active=eq.true&select=id,slug,name,description,brand_color,logo_path,sort_order&order=sort_order.asc`, {
      headers: { apikey: key, Accept: "application/json" },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      const details = await response.text().catch(() => "");
      return json({ error: "Supabase companies query failed.", status: response.status, details: details.slice(0, 500) }, 502);
    }
    const companies = await response.json();
    return json({ companies: Array.isArray(companies) ? companies : [] });
  } catch (error) {
    return json({ error: "Companies service request failed.", details: String(error?.message || error).slice(0, 300) }, 503);
  }
}
