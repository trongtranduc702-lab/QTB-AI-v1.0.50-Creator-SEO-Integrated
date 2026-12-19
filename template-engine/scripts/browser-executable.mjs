import fs from 'node:fs';
import path from 'node:path';

const existingFile = (value) => {
  const candidate = String(value || '').trim();
  return candidate && fs.existsSync(candidate) ? candidate : undefined;
};

const firstExisting = (values) => {
  for (const value of values) {
    const hit = existingFile(value);
    if (hit) return hit;
  }
  return undefined;
};

export async function resolveBrowserExecutable() {
  const configured = String(process.env.REMOTION_BROWSER_EXECUTABLE || '').trim();
  if (configured) {
    const hit = existingFile(configured);
    if (hit) return hit;
    throw new Error(`REMOTION_BROWSER_EXECUTABLE không tồn tại: ${configured}`);
  }

  if (process.platform === 'win32') {
    const programFiles = process.env.PROGRAMFILES;
    const programFilesX86 = process.env['PROGRAMFILES(X86)'];
    const localAppData = process.env.LOCALAPPDATA;
    const browser = firstExisting([
      programFiles && path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      programFilesX86 && path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      localAppData && path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      programFiles && path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      programFilesX86 && path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      localAppData && path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]);
    if (browser) return browser;
  }

  if (process.platform === 'linux') {
    const browser = firstExisting([
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
    ]);
    if (browser) return browser;
  }

  if (process.platform === 'darwin') {
    const browser = firstExisting([
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]);
    if (browser) return browser;
  }

  // /setup installs Playwright Chromium. Reuse it when present so Windows users
  // do not need Chrome in one hard-coded location.
  try {
    const {chromium} = await import('playwright');
    const playwrightBrowser = existingFile(chromium.executablePath());
    if (playwrightBrowser) return playwrightBrowser;
  } catch (_) {
    // Remotion may still resolve its own browser; leave undefined as final fallback.
  }

  return undefined;
}
