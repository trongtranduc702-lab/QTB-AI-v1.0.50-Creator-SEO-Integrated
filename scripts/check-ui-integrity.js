#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');

function fail(messages) {
  console.error('❌ UI integrity lỗi:\n - ' + messages.join('\n - '));
  process.exit(1);
}
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full)); else out.push(full);
  }
  return out;
}
const htmlFiles = walk(pub).filter(f => /\.html$/i.test(f));
const errors = [];
const routeAllow = [/^\/api\//, /^\/auth\//, /^\/health(?:\/|$)/, /^\/metrics(?:\/|$)/];

function stripNonMarkup(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '');
}
function normalizeRef(raw) {
  return String(raw || '').trim().split('#')[0].split('?')[0];
}
function targetForPage(page, href) {
  let ref = normalizeRef(href);
  if (href.startsWith('#')) return page;
  if (!ref || ref === '/') return path.join(pub, 'index.html');
  if (ref.startsWith('/')) ref = ref.slice(1);
  return path.resolve(path.dirname(page), ref);
}
function pageContainsId(file, id) {
  if (!fs.existsSync(file)) return false;
  const html = stripNonMarkup(fs.readFileSync(file, 'utf8'));
  return new RegExp(`\\bid\\s*=\\s*["']${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'i').test(html);
}

for (const file of htmlFiles) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const raw = fs.readFileSync(file, 'utf8');
  const markup = stripNonMarkup(raw);

  // Duplicate IDs in actual markup are a real runtime bug because getElementById becomes ambiguous.
  const ids = [...markup.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
  const counts = new Map();
  ids.forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
  for (const [id, count] of counts) if (count > 1) errors.push(`${rel}: id trùng "${id}" (${count} lần)`);

  // Duplicate static asset includes often mean old UI code is still stacked on top of new code.
  const includes = [
    ...[...raw.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => `script:${m[1]}`),
    ...[...raw.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi)].map(m => `style:${m[1]}`),
    ...[...raw.matchAll(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']stylesheet["']/gi)].map(m => `style:${m[1]}`)
  ];
  const ic = new Map(); includes.forEach(x => ic.set(x, (ic.get(x) || 0) + 1));
  for (const [x, count] of ic) if (count > 1) errors.push(`${rel}: include trùng ${x} (${count} lần)`);

  // Static internal links must resolve. Dynamic template links and server routes are excluded.
  for (const match of markup.matchAll(/\bhref\s*=\s*["']([^"']*)["']/gi)) {
    const href = match[1].trim();
    if (!href || href === '#') continue; // '#' is allowed for JS-controlled menu/action anchors.
    if (/^(?:https?:|mailto:|tel:|javascript:|data:|blob:|\/\/)/i.test(href)) continue;
    if (href.includes('${') || href.includes('{{')) continue;
    const pathname = normalizeRef(href);
    if (routeAllow.some(r => r.test(pathname))) continue;
    const target = targetForPage(file, href);
    const ext = path.extname(target);
    if (ext && !fs.existsSync(target)) errors.push(`${rel}: link local thiếu file ${href}`);
    if (!ext && pathname !== '/' && !routeAllow.some(r => r.test(pathname))) {
      const htmlTarget = target + '.html';
      if (!fs.existsSync(target) && !fs.existsSync(htmlTarget)) errors.push(`${rel}: route local không xác định ${href}`);
    }
    const hash = href.includes('#') ? href.split('#').slice(1).join('#').split('?')[0] : '';
    if (hash && !hash.includes('${') && !hash.includes('{{')) {
      let targetPage = target;
      if (!path.extname(targetPage) && fs.existsSync(targetPage + '.html')) targetPage += '.html';
      if (fs.existsSync(targetPage) && /\.html$/i.test(targetPage) && !pageContainsId(targetPage, decodeURIComponent(hash))) {
        errors.push(`${rel}: anchor #${hash} không tồn tại trong ${path.relative(root, targetPage).replace(/\\/g, '/')}`);
      }
    }
  }

  // Inline onclick/change handlers must have a matching function in the page or its local scripts.
  const handlerNames = [...raw.matchAll(/on(?:click|change|submit|input)\s*=\s*["']\s*([A-Za-z_$][\w$]*)\s*\(/gi)].map(m => m[1]);
  if (handlerNames.length) {
    let combined = raw;
    for (const sm of raw.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) {
      const src = sm[1].split('?')[0];
      if (/^(?:https?:|\/\/)/i.test(src)) continue;
      const scriptFile = src.startsWith('/') ? path.join(pub, src.slice(1)) : path.resolve(path.dirname(file), src);
      if (fs.existsSync(scriptFile)) combined += '\n' + fs.readFileSync(scriptFile, 'utf8');
    }
    for (const name of new Set(handlerNames)) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const exists = new RegExp(`(?:function\\s+${escaped}\\s*\\(|(?:const|let|var)\\s+${escaped}\\s*=|window\\.${escaped}\\s*=)`).test(combined);
      if (!exists) errors.push(`${rel}: inline handler ${name}() không tìm thấy implementation`);
    }
  }
}

if (errors.length) fail(errors);
console.log(`✅ UI integrity OK · ${htmlFiles.length} HTML · không id trùng, link chết hoặc inline handler thiếu.`);
