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
for (const file of ["admin/admin.js", "admin/boot.js", "admin/reset-password.js", "main.js", "marketplace.js"]) {
  try { execFileSync(process.execPath, ["--check", join(root, file)], { stdio: "pipe" }); }
  catch (error) { failures.push("JavaScript syntax: " + file + " — " + (error.stderr?.toString() || error.message)); }
}

const pages = ["index.html", "admin/index.html"];
const headers = readFileSync(join(root, "_headers"), "utf8");
const adminHtml = readFileSync(join(root, "admin/index.html"), "utf8");
if (adminHtml.includes("\\\\n")) failures.push("Literal escaped newline sequences found in admin HTML");
const middleware = readFileSync(join(root, "functions/_middleware.js"), "utf8");
for (const page of pages) {
  if (!existsSync(join(root, page))) { failures.push("Missing page: " + page); continue; }
  const html = readFileSync(join(root, page), "utf8");
  if (/\son[a-z]+\s*=/.test(html)) failures.push("Inline event handler found in " + page);
  if (/\sstyle\s*=/.test(html)) failures.push("Inline style attribute found in " + page);
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+\.(?:png|webp|jpg|jpeg))["']/gi)) {
    const asset = match[1].replace(/^\//, "");
    if (!existsSync(join(root, asset))) failures.push("Missing asset referenced by " + page + ": " + asset);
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
  "functions/api/public/orders.js": ["isSameOrigin", "SUPABASE_SECRET_KEY", "unit_price", "payment_method"],
  "functions/api/public/inquiries.js": ["isSameOrigin", "Content-Length"],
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
if (!orderSource.includes("const deliveryCents = 0;") || orderSource.includes("money(body.delivery_fee)")) {
  failures.push("Client-controlled delivery fee detected in order endpoint");
}

if (!existsSync(join(root,"admin/admin.js")) || !existsSync(join(root,"admin/admin.css"))) failures.push("Missing external admin assets");
const auditApiPath = "functions/api/admin/audit-log.js";
if (!existsSync(join(root, auditApiPath))) failures.push("Missing admin audit log endpoint");
else {
  const auditApi = readFileSync(join(root, auditApiPath), "utf8");
  for (const marker of ["getAdminContext", "company_admin", "admin_audit_logs", "occurred_at.desc"]) {
    if (!auditApi.includes(marker)) failures.push("Audit log access invariant missing: " + marker);
  }
}
const auditMigration = join(root, "supabase/migrations/20261205080000_admin_audit_log.sql");
if (!existsSync(auditMigration)) failures.push("Missing admin audit log migration");
else {
  const sql = readFileSync(auditMigration, "utf8");
  for (const marker of ["enable row level security", "admins read audit logs in scope", "security definer", "private.capture_admin_audit_log", "changed_columns"]) {
    if (!sql.toLowerCase().includes(marker.toLowerCase())) failures.push("Audit log migration invariant missing: " + marker);
  }
}
if (!readFileSync(join(root, "admin/index.html"), "utf8").includes('id="auditLogsPanel"')) failures.push("Admin audit log panel is missing");


if (failures.length) {
  for (const failure of failures) console.error("FAIL: " + failure);
  process.exit(1);
}
console.log("HAUA GROUP checks passed: JavaScript syntax, local assets, no inline handlers/styles, and CSP hashes.");
