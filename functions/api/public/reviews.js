import { json, isSameOrigin, validText } from "../_utils.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY = 5000;

function baseUrl(env) {
  return (env.SUPABASE_URL || "").replace(/\\/$/, "");
}

export async function onRequestGet({ request, env }) {
  const productId = new URL(request.url).searchParams.get("product_id");
  if (!UUID.test(productId || "")) return json({ error: "Product required." }, 400);
  const url = baseUrl(env);
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json({ error: "Review service unavailable." }, 503);

  try {
    const response = await fetch(
      url + "/rest/v1/product_reviews?product_id=eq." + encodeURIComponent(productId) +
      "&status=eq.published&select=rating,review_text,created_at&order=created_at.desc&limit=100",
      { headers: { apikey: key, Accept: "application/json" } }
    );
    if (!response.ok) return json({ error: "Reviews unavailable." }, 502);
    const reviews = await response.json();
    return json({
      reviews,
      average: reviews.length ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length : 0,
      count: reviews.length
    });
  } catch {
    return json({ error: "Review service temporarily unavailable." }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (!isSameOrigin(request)) return json({ error: "Origin rejected." }, 403);

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY) return json({ error: "Review is too large." }, 413);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > MAX_BODY) {
    return json({ error: "Invalid or oversized review." }, 400);
  }
  if (
    !UUID.test(body.product_id || "") ||
    !UUID.test(body.order_id || "") ||
    !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5 ||
    !validText(body.review_text, 2000)
  ) return json({ error: "Enter a valid rating and review." }, 400);

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.match(/^Bearer\\s+(.+)$/i);
  if (!token) return json({ error: "Sign in to submit a review." }, 401);

  const url = baseUrl(env);
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  const secret = env.SUPABASE_SECRET_KEY;
  if (!url || !key || !secret) return json({ error: "Review service unavailable." }, 503);

  try {
    const authResponse = await fetch(url + "/auth/v1/user", {
      headers: { apikey: key, Authorization: "Bearer " + token[1] }
    });
    if (!authResponse.ok) return json({ error: "Session expired." }, 401);
    const user = await authResponse.json();
    if (!UUID.test(user.id || "")) return json({ error: "Invalid customer session." }, 401);

    const headers = { apikey: secret, "content-type": "application/json", Accept: "application/json" };
    const orderResponse = await fetch(
      url + "/rest/v1/orders?id=eq." + encodeURIComponent(body.order_id) +
      "&customer_id=eq." + encodeURIComponent(user.id) +
      "&order_status=eq.delivered&select=id,company_id",
      { headers }
    );
    if (!orderResponse.ok) return json({ error: "Unable to verify order." }, 502);
    const orders = await orderResponse.json();
    if (!orders.length) return json({ error: "Review allowed only for delivered orders belonging to your account." }, 403);

    const itemResponse = await fetch(
      url + "/rest/v1/order_items?order_id=eq." + encodeURIComponent(body.order_id) +
      "&product_id=eq." + encodeURIComponent(body.product_id) + "&select=id",
      { headers }
    );
    if (!itemResponse.ok) return json({ error: "Unable to verify purchased product." }, 502);
    if (!(await itemResponse.json()).length) return json({ error: "Product not in that order." }, 403);

    const payload = {
      product_id: body.product_id,
      company_id: orders[0].company_id,
      customer_id: user.id,
      order_id: body.order_id,
      rating: body.rating,
      review_text: body.review_text.trim(),
      status: "pending"
    };
    const insert = await fetch(url + "/rest/v1/product_reviews", {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(payload)
    });
    if (!insert.ok) return json({ error: "Review may already exist or could not be saved." }, 400);
    return json({ review: (await insert.json())[0], message: "Review submitted for moderation." }, 201);
  } catch {
    return json({ error: "Review service temporarily unavailable." }, 503);
  }
}
