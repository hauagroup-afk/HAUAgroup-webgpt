import { json } from "../_utils.js";

export async function onRequestGet({ env }) {
  const enabled = Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
  return json({
    enabled,
    siteKey: enabled ? env.TURNSTILE_SITE_KEY : null,
  });
}
