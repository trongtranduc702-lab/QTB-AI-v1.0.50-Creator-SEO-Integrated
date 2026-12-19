import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveBrowserExecutable} from './browser-executable.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const registryPath = path.join(projectRoot, 'src', 'templates', 'registry.ts');
const registrySource = await readFile(registryPath, 'utf8');
const idMatches = [...registrySource.matchAll(/\bid:\s*["']([^"']+)["']/g)];
const registryEntries = idMatches.map((match, index) => {
  const blockEnd = idMatches[index + 1]?.index ?? registrySource.length;
  const block = registrySource.slice(match.index, blockEnd);
  return {
    id: match[1],
    name: block.match(/\bname:\s*["']([^"']+)["']/)?.[1] ?? match[1],
    category: block.match(/\bcategory:\s*["']([^"']+)["']/)?.[1] ?? 'template',
  };
});
const ids = registryEntries.map((entry) => entry.id);

if (ids.length < 33) {
  throw new Error(`Expected at least 33 registered templates, found ${ids.length}.`);
}

const outputDir = path.resolve(projectRoot, '..', 'public', 'videos', 'tramai-templates');
await mkdir(outputDir, {recursive: true});

const browserExecutable = await resolveBrowserExecutable();

const requestedId = process.argv.find((arg) => arg.startsWith('--template='))?.split('=')[1];
const requestedIds = process.argv.find((arg) => arg.startsWith('--templates='))?.split('=')[1]?.split(',').filter(Boolean);
const selectedIds = requestedId
  ? ids.filter((id) => id === requestedId)
  : requestedIds?.length
    ? ids.filter((id) => requestedIds.includes(id))
    : ids;

if ((requestedId || requestedIds?.length) && selectedIds.length === 0) {
  throw new Error(`Unknown template ID: ${requestedId}`);
}

const darkIds = new Set([
  'creative/free-style',
  'creative/free-style-sfx',
  'creative/pixel-style',
  'creative/pixel-style-sfx',
  'creative/demo-scroll',
  'creative/demo-scroll-sfx',
  'creative/article-video-demo',
  'creative/source-led-dark',
  'creative/source-led-dark-sfx',
  'news/current-affairs-dark',
  'news/tech-dark',
  'news/real-estate-civic-dark',
  'news/entertainment-premiere-dark',
  'news/sports-arena-dark',
  'news/business-terminal-dark',
  'news/auto-showroom-dark',
]);
const catalog = registryEntries.map((entry) => {
  const fileName = `${entry.id.replaceAll('/', '-')}.mp4`;
  const hasSfx = entry.id.endsWith('-sfx');
  const variant = darkIds.has(entry.id) ? 'dark' : 'light';
  return {
    ...entry,
    description: hasSfx
      ? `Khung ${variant === 'dark' ? 'tối' : 'sáng'} · hỗ trợ SFX`
      : `Khung ${variant === 'dark' ? 'tối' : 'sáng'} · chỉnh nội dung tự do`,
    variant,
    hasSfx,
    file: `/videos/tramai-templates/${fileName}?v=real-scenes-4`,
    durationSeconds: 5,
    width: 540,
    height: 960,
    audio: false,
  };
});
const catalogPath = path.join(outputDir, 'catalog.json');

if (process.argv.includes('--catalog-only')) {
  await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  process.stdout.write(`Wrote ${catalog.length} catalog entries to ${catalogPath}\n`);
  process.exit(0);
}

process.stdout.write('Bundling template preview renderer...\n');
const serveUrl = await bundle({
  entryPoint: path.join(projectRoot, 'src', 'TemplatePreviewRoot.tsx'),
  enableCaching: false,
  onProgress: (progress) => {
    const percent = Math.round(progress);
    if (percent % 20 === 0) {
      process.stdout.write(`Bundle ${percent}%\n`);
    }
  },
});

for (const [index, templateId] of selectedIds.entries()) {
  const fileName = `${templateId.replaceAll('/', '-')}.mp4`;
  const outputPath = path.join(outputDir, fileName);
  process.stdout.write(`[${index + 1}/${selectedIds.length}] ${templateId}\n`);
  const inputProps = {templateId};
  const composition = await selectComposition({
    serveUrl,
    id: 'TemplatePreview',
    inputProps,
    browserExecutable,
    logLevel: 'error',
  });
  let lastReportedPercent = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation: outputPath,
    inputProps,
    browserExecutable,
    scale: 0.5,
    concurrency: '50%',
    overwrite: true,
    muted: true,
    enforceAudioTrack: false,
    logLevel: 'error',
    onProgress: ({progress}) => {
      const percent = Math.floor((progress * 100) / 25) * 25;
      if (percent !== lastReportedPercent) {
        lastReportedPercent = percent;
        process.stdout.write(`  ${percent}%\n`);
      }
    },
  });

}

await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
process.stdout.write(`Rendered ${selectedIds.length} preview(s) to ${outputDir}\n`);
