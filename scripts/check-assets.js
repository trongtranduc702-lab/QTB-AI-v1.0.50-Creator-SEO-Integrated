#!/usr/bin/env node
/** QTB.AI — phát hiện link CSS/JS/ảnh/video local bị thiếu. */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const publicDir = path.join(root, "public");
const dynamicPrefixes = ["/api/", "/auth/", "/outputs/", "/downloads/", "/previews/", "/proofs/"];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && /\.(html|css)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

function clean(raw) {
  return String(raw || "").trim().replace(/^['"]|['"]$/g, "").split("#")[0].split("?")[0];
}

function shouldIgnore(url) {
  return !url || /^(?:https?:|data:|blob:|mailto:|tel:|javascript:|#|\/\/)/i.test(url) || dynamicPrefixes.some(prefix => url.startsWith(prefix));
}

function resolveLocal(fromFile, url) {
  if (url === "/") return path.join(publicDir, "index.html");
  if (url.startsWith("/")) return path.join(publicDir, url.slice(1));
  return path.resolve(path.dirname(fromFile), url);
}

const missing = [];
let references = 0;
for (const file of walk(publicDir)) {
  const text = fs.readFileSync(file, "utf8");
  const inspectText = file.endsWith(".html") ? text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "") : text;
  const candidates = [];
  if (file.endsWith(".html")) {
    const attrRe = /\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi;
    let match;
    while ((match = attrRe.exec(inspectText))) candidates.push(match[1]);
  }
  const cssRe = /url\(\s*([^\)]+?)\s*\)/gi;
  let cssMatch;
  while ((cssMatch = cssRe.exec(inspectText))) candidates.push(cssMatch[1]);

  for (const raw of candidates) {
    const url = clean(raw);
    if (shouldIgnore(url)) continue;
    references += 1;
    let target = resolveLocal(file, url);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, "index.html");
    if (!fs.existsSync(target)) missing.push({ file: path.relative(root, file), url });
  }
}

if (missing.length) {
  for (const item of missing) console.error(`❌ Thiếu asset: ${item.file} -> ${item.url}`);
  console.error(`\nKhông đạt: ${missing.length} đường dẫn local bị thiếu.`);
  process.exit(1);
}
console.log(`✅ Assets OK: đã kiểm tra ${references} đường dẫn local trong HTML/CSS.`);
