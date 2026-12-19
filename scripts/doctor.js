'use strict';
const fs = require('fs');
const path = require('path');
const {spawnSync} = require('child_process');

const root = path.resolve(__dirname, '..');
const creatorRoot = path.join(root, 'template-engine');
const errors = [];
const warnings = [];
const major = Number(process.versions.node.split('.')[0]);
if (!Number.isFinite(major) || major < 18 || major >= 25) {
  errors.push(`Node.js ${process.versions.node} không được hỗ trợ. Hãy dùng Node.js 18-24.`);
}
for (const file of ['package.json', 'package-lock.json', 'server/index.js', 'template-engine/package.json', 'template-engine/package-lock.json']) {
  if (!fs.existsSync(path.join(root, file))) errors.push(`Thiếu file bắt buộc: ${file}`);
}

function checkDependencies(projectRoot, label) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    for (const [dep, expected] of Object.entries(pkg.dependencies || {})) {
      const packageFile = path.join(projectRoot, 'node_modules', ...dep.split('/'), 'package.json');
      if (!fs.existsSync(packageFile)) {
        errors.push(`Thiếu thư viện ${label}: ${dep}. Chạy: npm ${label === 'Creator' ? '--prefix template-engine ' : ''}ci`);
        continue;
      }
      try {
        const installed = JSON.parse(fs.readFileSync(packageFile, 'utf8')).version;
        const wanted = String(expected || '');
        const exact = /^\d+\.\d+\.\d+(?:[-+].*)?$/.test(wanted);
        if (exact && String(installed) !== wanted) {
          errors.push(`Sai phiên bản ${label} ${dep}: đang có ${installed}, cần ${wanted}.`);
        }
      } catch (error) {
        errors.push(`Không đọc được ${label} ${dep}: ${error.message}`);
      }
    }
  } catch (error) {
    errors.push(`${label} package.json không hợp lệ: ${error.message}`);
  }
}

checkDependencies(root, 'Web');
checkDependencies(creatorRoot, 'Creator');

for (const command of ['ffmpeg', 'ffprobe']) {
  const result = spawnSync(command, ['-version'], {stdio: 'ignore', shell: process.platform === 'win32'});
  if (result.status !== 0) warnings.push(`Chưa tìm thấy ${command}; chức năng xử lý video sẽ không chạy cho đến khi cài FFmpeg.`);
}

const rendererPkg = path.join(creatorRoot, 'node_modules', '@remotion', 'renderer', 'package.json');
const renderScript = path.join(creatorRoot, 'scripts', 'render-video60-template.mjs');
if (!fs.existsSync(rendererPkg) || !fs.existsSync(renderScript)) {
  errors.push('Creator template engine chưa sẵn sàng: thiếu @remotion/renderer hoặc render-video60-template.mjs.');
}

if (warnings.length) warnings.forEach((x) => console.warn(`[CANH BAO] ${x}`));
if (errors.length) {
  errors.forEach((x) => console.error(`[LOI] ${x}`));
  process.exit(1);
}
console.log(`[OK] Node.js ${process.versions.node}; Web + Creator/Remotion dependencies đều hợp lệ.`);
