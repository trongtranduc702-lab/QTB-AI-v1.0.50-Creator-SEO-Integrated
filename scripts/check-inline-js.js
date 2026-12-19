#!/usr/bin/env node
/** QTB.AI — kiểm tra cú pháp JavaScript viết trực tiếp trong file HTML. */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.join(__dirname, "..");
const publicDir = path.join(root, "public");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

let checked = 0;
let failed = 0;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "qtb-inline-js-"));
try {
  for (const file of walk(publicDir)) {
    const rel = path.relative(root, file);
    const html = fs.readFileSync(file, "utf8");
    const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let match;
    let index = 0;
    while ((match = re.exec(html))) {
      const attrs = match[1] || "";
      const code = match[2] || "";
      if (/\bsrc\s*=/i.test(attrs)) continue;
      const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
      const type = typeMatch ? typeMatch[1].toLowerCase() : "text/javascript";
      if (!["text/javascript", "application/javascript", "module"].includes(type)) continue;
      if (!code.trim()) continue;
      index += 1;
      checked += 1;
      const ext = type === "module" ? ".mjs" : ".js";
      const temp = path.join(tempDir, `${path.basename(file)}-${index}${ext}`);
      fs.writeFileSync(temp, code);
      const result = spawnSync(process.execPath, ["--check", temp], { encoding: "utf8" });
      if (result.status !== 0) {
        failed += 1;
        console.error(`\n❌ Inline JS lỗi: ${rel} (script #${index})`);
        console.error((result.stderr || result.stdout || "Lỗi không xác định").trim());
      }
    }
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

if (failed) {
  console.error(`\nKhông đạt: ${failed}/${checked} khối inline JavaScript lỗi cú pháp.`);
  process.exit(1);
}
console.log(`✅ Inline JS OK: đã kiểm tra ${checked} khối trong HTML.`);
