import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const root = process.cwd();
const failures = [];
const functionFiles = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".js")) functionFiles.push(path);
  }
}
walk(join(root, "functions"));
for (const file of functionFiles) {
  try { execFileSync(process.execPath, ["--check", file], { stdio: "pipe" }); }
  catch (error) { failures.push("JavaScript syntax: " + relative(root, file) + " — " + (error.stderr?.toString() || error.message)); }
}
// Validate browser-side admin scripts as well as Pages Functions.
for (const file of ["admin/admin.js", "admin/boot.js", "admin/reset-password.js", "main.js", "marketplace.js", "security.js"]) {
  try { execFileSync(process.execPath, ["--check", join(root, "public", file)], { stdio: "pipe" }); }
  catch (error) { failures.push("JavaScript syntax: " + file + " — " + (error.stderr?.toString() || error.message)); }
}

const pages = ["public/index.html", "public/admin/index.html"];
const headers = readFileSync(join(root, "public", "_headers"), "utf8");
if (!headers.includes("https://challenges.cloudflare.com") || !headers.includes("frame-src")) failures.push("Turnstile host must be allowed by the Content Security Policy");
const adminHtml = readFileSync(join(root, "public", "admin/index.html"), "utf8");
if (adminHtml.includes("\\\\n")) failures.push("Literal escaped newline sequences found in admin HTML");
const middleware = readFileSync(join(root, "functions/_middleware.js"), "utf8");
for (const page of pages) {
  if (!existsSync(join(root, page))) { failures.push("Missing page: " + page); continue; }
  const html = readFileSync(join(root, page), "utf8");
  if (/\son[a-z]+\s*=/.test(html)) failures.push("Inline event handler found in " + page);
  if (/\sstyle\s*=/.test(html)) failures.push("Inline style attribute found in " + page);
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+\.(?:png|webp|jpg|jpeg))["']/gi)) {
    const asset = match[1].replace(/^\//, "");
    if (!existsSync(join(root, "public", asset))) failures.push("Missing asset referenced by " + page + ": " + asset);
  }
  for (const tag of ["style", "script"]) {
    for (const match of html.matchAll(new RegExp("<" + tag + ">([\\s\\S]*?)<\\/" + tag + ">", "gi"))) {
      const hash = "'sha256-" + createHash("sha256").update(match[1], "utf8").digest("base64") + "'";
      if (!headers.includes(hash) || !middleware.includes(hash)) failures.push("CSP hash missing for " + tag + " block in " + page);
    }
  }
}

// Basic security invariants for public endpoints.
const securityFiles = {
  "functions/api/auth/login.js": ["isSameOrigin", "Content-Length", "set-cookie"],
  "functions/api/public/orders.js": ["isSameOrigin", "SUPABASE_SECRET_KEY", "unit_price", "payment_method", "rpc/create_public_cod_order", "body.website", "verifyTurnstile", "checkout"],
  "functions/api/public/inquiries.js": ["isSameOrigin", "Content-Length", "body.website", "verifyTurnstile", "contact"],
  "functions/api/admin/content.js": ["isSameOrigin", "getAdminContext", "company_admin", "is_published"],
};
for (const [path, markers] of Object.entries(securityFiles)) {
  if (!existsSync(join(root, path))) { failures.push("Missing security-critical endpoint: " + path); continue; }
  const source = readFileSync(join(root, path), "utf8");
  for (const marker of markers) if (!source.includes(marker)) failures.push("Security invariant missing in " + path + ": " + marker);
}


// Admin API validation and scoped access markers.
const adminProductPath = "functions/api/admin/products.js";
if (!existsSync(join(root, adminProductPath))) failures.push("Missing admin products endpoint");
else {
  const adminProductSource = readFileSync(join(root, adminProductPath), "utf8");
  for (const marker of ["isSameOrigin", "Content-Length", "company_admin", "unit_price", "UUID", "32000"]) {
    if (!adminProductSource.includes(marker)) failures.push("Admin product validation invariant missing: " + marker);
  }
}
// Delivery fee is server-controlled, never accepted from the client payload.
const orderSource = readFileSync(join(root, "functions/api/public/orders.js"), "utf8");
const checkoutSource = readFileSync(join(root, "public/marketplace.js"), "utf8");
if (!checkoutSource.includes("honey.name=\"website\"") || !checkoutSource.includes("website:fd.get(\"website\")")) failures.push("COD checkout honeypot must be submitted to the API");
if (!orderSource.includes("const deliveryCents = 0;") || orderSource.includes("money(body.delivery_fee)")) {
  failures.push("Client-controlled delivery fee detected in order endpoint");
}

if (orderSource.includes("/rest/v1/order_items") || orderSource.includes("/rest/v1/orders")) failures.push("Order endpoint must use the atomic order RPC, not split REST writes");
const orderMigrationPath = "supabase/migrations/20261205060000_atomic_public_cod_order.sql";
if (!existsSync(join(root, orderMigrationPath))) failures.push("Missing atomic COD order migration");
else {
  const migration = readFileSync(join(root, orderMigrationPath), "utf8");
  for (const marker of ["security definer", "set search_path = pg_catalog", "revoke all", "from anon", "from authenticated", "to service_role", "insert into public.orders", "insert into public.order_items"]) {
    if (!migration.toLowerCase().includes(marker.toLowerCase())) failures.push("Atomic order migration security invariant missing: " + marker);
  }
}
if (!existsSync(join(root,"public/admin/admin.js")) || !existsSync(join(root,"public/admin/admin.css"))) failures.push("Missing external admin assets");
if (!existsSync(join(root,"functions/api/public/security-config.js"))) failures.push("Missing public Turnstile configuration endpoint");
const turnstileHelper = readFileSync(join(root, "public/security.js"), "utf8");
for (const marker of ["turnstile/v0/api.js?render=explicit", "siteKey", "callback", "expired-callback"]) if (!turnstileHelper.includes(marker)) failures.push("Turnstile client invariant missing: " + marker);
const wrangler = readFileSync(join(root, "wrangler.toml"), "utf8");
if (!wrangler.includes("pages_build_output_dir = \"public\"")) failures.push("Cloudflare Pages output must be public/");

if (failures.length) {
  for (const failure of failures) console.error("FAIL: " + failure);
  process.exit(1);
}
console.log("HAUA GROUP checks passed: JavaScript syntax, local assets, no inline handlers/styles, and CSP hashes.");
