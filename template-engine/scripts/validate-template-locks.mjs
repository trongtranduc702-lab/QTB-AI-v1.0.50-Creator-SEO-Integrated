import {bundle} from '@remotion/bundler';
import {openBrowser, renderFrames, selectComposition} from '@remotion/renderer';
import {mkdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveBrowserExecutable} from './browser-executable.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const locks = JSON.parse(await readFile(path.join(projectRoot, 'src', 'templates', 'template-locks.json'), 'utf8'));
const templateIds = Object.keys(locks.templates);
const outputRoot = path.resolve(process.argv[2] || path.join(projectRoot, '..', 'work', 'template-lock-validation'));
const browserExecutable = await resolveBrowserExecutable();
const mediaSrc = 'video60-jobs/smoke/scene-001.mp4';
const imageSrc = 'video60-jobs/smoke/scene-001.jpg';

const propsFor = (templateId) => ({
  templateId,
  scenes: ['hook', 'body', 'ending'].map((sceneRole, index) => ({
    headline: index === 0 ? 'MỞ ĐẦU ĐÚNG KHUNG MẪU' : index === 1 ? 'NỘI DUNG CHÍNH ĐÃ THAY' : 'KẾT THÚC VÀ KÊU GỌI',
    body: 'Nội dung và hình ảnh mới vẫn nằm trong vùng an toàn của template.',
    mediaSrc,
    imageSrc,
    durationFrames: 60,
    sceneRole,
    camera: {move: index === 1 ? 'parallax' : 'push_in', intensity: 0.62, anchorX: 0.5, anchorY: 0.5},
    motionMode: 'cinematic',
    transition: index === 1 ? 'cut' : 'fade',
  })),
});

await mkdir(outputRoot, {recursive: true});
const serveUrl = await bundle({
  entryPoint: path.join(projectRoot, 'src', 'TemplateVideoRoot.tsx'),
  enableCaching: true,
  onProgress: () => {},
});
const composition = await selectComposition({
  serveUrl,
  id: 'TemplateVideo',
  inputProps: propsFor(templateIds[0]),
  browserExecutable,
  logLevel: 'error',
});
const browser = await openBrowser('chrome', {browserExecutable, logLevel: 'error'});
const failures = [];

try {
  for (const templateId of templateIds) {
    const outputDir = path.join(outputRoot, templateId.replace(/[^a-z0-9]+/gi, '-'));
    await mkdir(outputDir, {recursive: true});
    try {
      await renderFrames({
        composition,
        serveUrl,
        inputProps: propsFor(templateId),
        outputDir,
        imageFormat: 'jpeg',
        jpegQuality: 70,
        frameRange: [30, 150],
        everyNthFrame: 60,
        scale: 0.25,
        concurrency: 1,
        puppeteerInstance: browser,
        browserExecutable,
        muted: true,
        logLevel: 'error',
        onStart: () => {},
        onFrameUpdate: () => {},
      });
      process.stdout.write(`OK ${templateId}\n`);
    } catch (error) {
      failures.push({templateId, error: String(error?.message || error)});
      process.stderr.write(`FAIL ${templateId}: ${String(error?.message || error)}\n`);
    }
  }
} finally {
  await browser.close({silent: true});
}

if (failures.length) {
  process.stderr.write(`${JSON.stringify(failures, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Validated ${templateIds.length} template locks.\n`);
}
