'use strict';
const fs = require('fs');
const path = require('path');
const {spawnSync} = require('child_process');
const {createHash} = require('crypto');

const root = path.resolve(__dirname, '..');
const engine = path.join(root, 'template-engine');
const errors = [];
const info = [];
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function fail(message) { errors.push(message); }
function exists(relative) { return fs.existsSync(path.join(root, relative)); }

let catalog = [];
try { catalog = JSON.parse(read('public/videos/tramai-templates/catalog.json')); }
catch (e) { fail(`Catalog JSON lỗi: ${e.message}`); }
if (!Array.isArray(catalog) || !catalog.length) fail('Catalog template rỗng.');

const registrySource = exists('template-engine/src/templates/registry.ts') ? read('template-engine/src/templates/registry.ts') : '';
const registryIds = [...registrySource.matchAll(/\bid:\s*["']([^"']+)["']/g)].map((m) => m[1]);
const catalogIds = catalog.map((x) => String(x?.id || '')).filter(Boolean);
if (new Set(catalogIds).size !== catalogIds.length) fail('Catalog có template ID bị trùng.');
for (const id of catalogIds) if (!registryIds.includes(id)) fail(`Catalog ID không có trong registry: ${id}`);
for (const id of registryIds) if (!catalogIds.includes(id)) fail(`Registry ID không có trong catalog: ${id}`);

let locks = {};
try { locks = JSON.parse(read('template-engine/src/templates/template-locks.json')).templates || {}; }
catch (e) { fail(`template-locks.json lỗi: ${e.message}`); }
for (const id of catalogIds) if (!locks[id]) fail(`Thiếu template lock: ${id}`);

const previewSource = exists('template-engine/src/TemplatePreview.tsx') ? read('template-engine/src/TemplatePreview.tsx') : '';
const renderSource = exists('template-engine/src/TemplateVideo.tsx') ? read('template-engine/src/TemplateVideo.tsx') : '';
if (!previewSource.includes('export const ActualTemplateScene')) fail('Thiếu ActualTemplateScene.');
if (!previewSource.includes('export const renderInLayout')) fail('Thiếu renderInLayout.');
if (!renderSource.includes("import {ActualTemplateScene, renderInLayout} from './TemplatePreview'")) fail('Final renderer không dùng cùng scene/layout với preview.');

const renderLayoutBlock = previewSource.slice(previewSource.indexOf('export const renderInLayout'));
for (const id of catalogIds) if (!renderLayoutBlock.includes(`case '${id}'`)) fail(`renderInLayout thiếu ID: ${id}`);

let previewOk = 0;
for (const item of catalog) {
  const rel = String(item.file || '').split('?')[0];
  const file = path.join(root, 'public', rel.replace(/^\//, ''));
  if (!fs.existsSync(file)) { fail(`Thiếu preview MP4: ${item.id} -> ${rel}`); continue; }
  const probe = spawnSync(String(process.env.FFPROBE_PATH || 'ffprobe'), [
    '-v','error','-show_entries','format=duration','-show_entries','stream=codec_name,width,height,r_frame_rate','-of','json',file,
  ], {encoding:'utf8', windowsHide:true, timeout:10000});
  if (probe.status !== 0) { fail(`ffprobe preview lỗi: ${item.id}`); continue; }
  try {
    const data = JSON.parse(probe.stdout || '{}');
    const video = (data.streams || []).find((s) => Number(s.width) > 0);
    const duration = Number(data.format?.duration || 0);
    if (!video || video.codec_name !== 'h264' || Number(video.width) !== 540 || Number(video.height) !== 960 || Math.abs(duration - 5) > 0.15) {
      fail(`Preview sai chuẩn ${item.id}: codec=${video?.codec_name}, size=${video?.width}x${video?.height}, duration=${duration}`);
      continue;
    }
    previewOk += 1;
  } catch (e) { fail(`Không parse được ffprobe ${item.id}: ${e.message}`); }
}

for (const required of [
  'template-engine/scripts/render-video60-template.mjs',
  'template-engine/scripts/browser-executable.mjs',
  'server/routes/video60.js',
  'public/js/qtb-premium.js',
]) if (!exists(required)) fail(`Thiếu file render bridge: ${required}`);

const serverSource = exists('server/routes/video60.js') ? read('server/routes/video60.js') : '';
if (!serverSource.includes('render-video60-template.mjs')) fail('Server không gọi Remotion template renderer.');
if (!serverSource.includes('TEMPLATE_IDS')) fail('Server không khóa template ID theo catalog.');
const premiumSource = exists('public/js/qtb-premium.js') ? read('public/js/qtb-premium.js') : '';
if (!premiumSource.includes('/videos/tramai-templates/catalog.json')) fail('Creator UI không đọc catalog template thật.');
if (!premiumSource.includes('qtb.video60.templateId')) fail('Creator UI không lưu template đã chọn.');

const skillCatalog = JSON.parse(read('public/data/creator-skill-templates.json'));
const skillIds = new Set();
const usedSources = new Set();
const skillPreviewHashes = new Set();
const supported3d = new Set(['blocks','sculpture','cartoon','city','clay-town','glass-product','orbit-product','space-product','paper-diorama']);
const used3d = new Set();
for (const template of skillCatalog.templates) {
  if (!/^skill\/[a-z0-9-]+$/.test(template.id) || skillIds.has(template.id)) {
    fail('ID mẫu Creator bị trùng hoặc sai: '+template.id);
  }
  if (!Object.hasOwn(skillCatalog.sources, template.source)) fail('Thiếu nguồn: '+template.id);
  if (template.scene3d) {
    if (!supported3d.has(template.scene3d)) fail('Mẫu dùng cảnh 3D chưa hỗ trợ: '+template.id);
    used3d.add(template.scene3d);
  }
  if (!['required','optional','none'].includes(template.images)) fail('Thiếu quy tắc ảnh: '+template.id);
  if (template.colors.length!==3 || template.colors.some(color=>!/^#[\da-f]{6}$/i.test(color))) {
    fail('Bảng màu không hợp lệ: '+template.id);
  }
  const preview = 'public/images/creator-skill-previews/'+template.id.slice(6)+'.jpg';
  if (!exists(preview)) {
    fail('Thiếu ảnh xem trước: '+template.id);
  } else {
    const hash = createHash('sha256').update(fs.readFileSync(path.join(root,preview))).digest('hex');
    if (skillPreviewHashes.has(hash)) fail('Ảnh xem trước bị trùng: '+template.id);
    skillPreviewHashes.add(hash);
  }
  if (template.visualArts && !exists('public/videos/creator-visual-arts/'+template.id.slice(6)+'.mp4')) {
    fail('Thiếu video xem trước: '+template.id);
  }
  skillIds.add(template.id);
  usedSources.add(template.source);
}
if (used3d.size!==supported3d.size) fail('Thiếu mẫu cho một số cảnh 3D.');
info.push(`${used3d.size} cảnh 3D có mẫu Creator`);
if (usedSources.size!==9) fail('Creator cần đủ tám nguồn và bộ Nghệ thuật thị giác QTB.');
info.push(`${skillIds.size} mẫu Creator chuyển thể từ ${usedSources.size} nguồn có ảnh xem trước`);

info.push(`${catalogIds.length} template TẠO ĐƯỢC trong catalog`);
info.push(`${previewOk}/${catalogIds.length} preview MP4 H.264 540x960 / 5s hợp lệ`);
info.push('Preview và final render dùng chung ActualTemplateScene + renderInLayout');

if (errors.length) {
  errors.forEach((x) => console.error(`[LOI] ${x}`));
  process.exit(1);
}
info.forEach((x) => console.log(`[OK] ${x}`));
