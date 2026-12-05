import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const root = process.cwd();
const publicRoot = join(root, "public");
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

for (const file of ["admin/admin.js", "admin/boot.js", "admin/reset-password.js", "main.js", "marketplace.js"]) {
  try { execFileSync(process.execPath, ["--check", join(publicRoot, file)], { stdio: "pipe" }); }
  catch (error) { failures.push("JavaScript syntax: public/" + file + " — " + (error.stderr?.toString() || error.message)); }
}

const pages = ["index.html", "admin/index.html"];
const headers = readFileSync(join(publicRoot, "_headers"), "utf8");
const adminHtml = readFileSync(join(publicRoot, "admin/index.html"), "utf8");
if (adminHtml.includes("\\\\n")) failures.push("Literal escaped newline sequences found in admin HTML");
const middleware = readFileSync(join(root, "functions/_middleware.js"), "utf8");
for (const page of pages) {
  const fullPath = join(publicRoot, page);
  if (!existsSync(fullPath)) { failures.push("Missing page: public/" + page); continue; }
  const html = readFileSync(fullPath, "utf8");
  if (/\\son[a-z]+\\s*=/.test(html)) failures.push("Inline event handler found in public/" + page);
  if (/\\sstyle\\s*=/.test(html)) failures.push("Inline style attribute found in public/" + page);
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+\\.(?:png|webp|jpg|jpeg))["']/gi)) {
    const asset = match[1].replace(/^\\//, "");
    if (!existsSync(join(publicRoot, asset))) failures.push("Missing asset referenced by public/" + page + ": " + asset);
  }
  for (const tag of ["style", "script"]) {
    for (const match of html.matchAll(new RegExp("<" + tag + ">([\\\\s\\\\S]*?)<\\\\/" + tag + ">", "gi"))) {
      const hash = "'sha256-" + createHash("sha256").update(match[1], "utf8").digest("base64") + "'";
      if (!headers.includes(hash) || !middleware.includes(hash)) failures.push("CSP hash missing for " + tag + " block in public/" + page);
    }
  }
}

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

const adminProductPath = "functions/api/admin/products.js";
if (!existsSync(join(root, adminProductPath))) failures.push("Missing admin products endpoint");
else {
  const adminProductSource = readFileSync(join(root, adminProductPath), "utf8");
  for (const marker of ["isSameOrigin", "Content-Length", "company_admin", "unit_price", "UUID", "32000"]) {
    if (!adminProductSource.includes(marker)) failures.push("Admin product validation invariant missing: " + marker);
  }
}
const orderSource = readFileSync(join(root, "functions/api/public/orders.js"), "utf8");
if (!orderSource.includes("const deliveryCents = 0;") || orderSource.includes("money(body.delivery_fee)")) {
  failures.push("Client-controlled delivery fee detected in order endpoint");
}
if (!existsSync(join(publicRoot, "admin/admin.js")) || !existsSync(join(publicRoot, "admin/admin.css"))) failures.push("Missing external admin assets");

const wrangler = readFileSync(join(root, "wrangler.toml"), "utf8");
if (!/pages_build_output_dir\\s*=\\s*"public"/.test(wrangler)) failures.push("Cloudflare Pages output must be public/");
if (!existsSync(join(publicRoot, "index.html"))) failures.push("Missing public/index.html");

if (failures.length) {
  for (const failure of failures) console.error("FAIL: " + failure);
  process.exit(1);
}
console.log("HAUA GROUP checks passed: JavaScript syntax, public assets, security invariants, and Pages output directory.");
