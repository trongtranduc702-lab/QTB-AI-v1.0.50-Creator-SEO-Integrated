import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveBrowserExecutable} from './browser-executable.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const webRoot = path.resolve(projectRoot, '..');
const outputDir = path.resolve(process.argv[2] || path.join(webRoot, '..', '..', 'template-qc'));
const catalogPath = path.join(webRoot, 'public', 'videos', 'tramai-templates', 'catalog.json');
const allTemplates = JSON.parse(await readFile(catalogPath, 'utf8'));
const requestedIds = new Set(String(process.env.QC_TEMPLATE_IDS || '').split(',').map((item) => item.trim()).filter(Boolean));
const catalog = requestedIds.size ? allTemplates.filter((item) => requestedIds.has(item.id)) : allTemplates;
const testFrame = Math.max(0, Math.min(149, Number(process.env.QC_FRAME || 75)));
const browserExecutable = await resolveBrowserExecutable();

await mkdir(outputDir, {recursive: true});
const serveUrl = await bundle({
  entryPoint: path.join(projectRoot, 'src', 'TemplateVideoRoot.tsx'),
  enableCaching: true,
  onProgress: () => {},
});

const baseProps = {
  templateId: 'news/tech-dark',
  templateContractVersion: 2,
  templateData: {},
  scenes: [{
    headline: 'THÀNH PHỐ ĐANG THAY ĐỔI TỪ NHỮNG ĐIỀU RẤT NHỎ',
    body: 'Một góc nhìn ngắn về nhịp sống, con người và những chuyển động mới mỗi ngày.',
    mediaSrc: 'template-qc/source.mp4',
    imageSrc: 'assets/human-insight/images/city-stroll-01.png',
    durationFrames: 150,
    sceneRole: 'body',
    camera: {move: 'static', intensity: 0.45, anchorX: 0.5, anchorY: 0.5},
    motionMode: 'clean',
    transition: 'cut',
    includeMediaAudio: false,
  }],
};
const results = [];
for (const [index, template] of catalog.entries()) {
  const inputProps = {
    ...baseProps,
    templateId: template.id,
    templateData: {
      headline: baseProps.scenes[0].headline,
      body: baseProps.scenes[0].body,
      publicationDate: '30.08.2026',
      publisher: 'QTB.AI NEWS',
    },
  };
  const prefix = String(index + 1).padStart(2, '0');
  const output = path.join(outputDir, `${prefix}-${template.id.replaceAll('/', '-')}.jpg`);
  try {
    const composition = await selectComposition({
      serveUrl,
      id: 'TemplateVideo',
      inputProps,
      browserExecutable,
      logLevel: 'error',
    });
    await renderStill({
      composition,
      serveUrl,
      output,
      inputProps,
      frame: testFrame,
      imageFormat: 'jpeg',
      jpegQuality: 82,
      browserExecutable,
      overwrite: true,
      logLevel: 'error',
    });
    results.push({index: index + 1, id: template.id, name: template.name, status: 'passed', output});
    process.stdout.write(`PASS ${prefix}/${catalog.length} ${template.id}\n`);
  } catch (error) {
    const message = String(error?.stack || error?.message || error).slice(0, 2000);
    results.push({index: index + 1, id: template.id, name: template.name, status: 'failed', error: message});
    process.stdout.write(`FAIL ${prefix}/${catalog.length} ${template.id}\n`);
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter((item) => item.status === 'passed').length,
  failed: results.filter((item) => item.status === 'failed').length,
  results,
};
await writeFile(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
process.stdout.write(`REPORT ${report.passed}/${report.total} passed, ${report.failed} failed\n`);
if (report.failed) process.exitCode = 1;
