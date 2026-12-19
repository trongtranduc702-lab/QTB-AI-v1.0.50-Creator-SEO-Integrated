import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveBrowserExecutable} from './browser-executable.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const [propsPath, outputPath] = process.argv.slice(2);
if (!propsPath || !outputPath) throw new Error('Usage: node scripts/render-prompt-motion.mjs <props.json> <output.mp4>');

const inputProps = JSON.parse(await readFile(path.resolve(propsPath), 'utf8'));
const browserExecutable = await resolveBrowserExecutable();
const serveUrl = await bundle({
  entryPoint: path.join(projectRoot, 'src', 'PromptMotionRoot.tsx'),
  enableCaching: true,
  onProgress: () => {},
});
const composition = await selectComposition({serveUrl, id: 'PromptMotion', inputProps, browserExecutable, logLevel: 'error'});
await renderMedia({
  composition,
  serveUrl,
  codec: 'h264',
  outputLocation: path.resolve(outputPath),
  inputProps,
  browserExecutable,
  concurrency: '50%',
  overwrite: true,
  logLevel: 'error',
});
