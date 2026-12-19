'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function extractScriptPath(commandLine) {
  const line = String(commandLine || '');
  const patterns = [
    /["']([^"']*[\\/]scripts[\\/]server-supervisor\.js)["']/i,
    /["']([^"']*[\\/]server[\\/]index\.js)["']/i,
    /([^\s"']+[\\/]scripts[\\/]server-supervisor\.js)/i,
    /([^\s"']+[\\/]server[\\/]index\.js)/i
  ];
  for (const pattern of patterns) {
    const match = line.match(pattern);
    if (match) return match[1];
  }
  return '';
}

function projectRootFromScript(scriptPath) {
  if (!scriptPath) return '';
  const normalized = path.resolve(scriptPath);
  return path.dirname(path.dirname(normalized));
}

function isQtbRoot(root) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    return pkg && pkg.name === 'qtb-ai';
  } catch {
    return false;
  }
}

function listWindowsCandidates() {
  const ps = [
    '$ErrorActionPreference="SilentlyContinue";',
    '$items = Get-CimInstance Win32_Process | Where-Object {',
    '  $_.Name -eq "node.exe" -and $_.CommandLine -and (',
    '    $_.CommandLine -match "[\\\\/]scripts[\\\\/]server-supervisor\\.js" -or',
    '    $_.CommandLine -match "[\\\\/]server[\\\\/]index\\.js"',
    '  )',
    '} | Select-Object ProcessId,ParentProcessId,CommandLine;',
    '$items | ConvertTo-Json -Compress'
  ].join(' ');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], {
    encoding: 'utf8',
    windowsHide: true
  });
  if (result.error || result.status !== 0 || !String(result.stdout || '').trim()) return [];
  try { return asArray(JSON.parse(result.stdout)); }
  catch { return []; }
}

function findQtbProcesses() {
  if (process.platform !== 'win32') return [];
  return listWindowsCandidates().map(item => {
    const scriptPath = extractScriptPath(item.CommandLine);
    const root = projectRootFromScript(scriptPath);
    return {
      pid: Number(item.ProcessId) || 0,
      parentPid: Number(item.ParentProcessId) || 0,
      commandLine: String(item.CommandLine || ''),
      scriptPath,
      root,
      kind: /server-supervisor\.js/i.test(scriptPath) ? 'supervisor' : 'server'
    };
  }).filter(item => item.pid > 0 && item.root && isQtbRoot(item.root));
}

function stopProcessTree(pid) {
  if (process.platform !== 'win32' || !pid) return false;
  const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
    encoding: 'utf8',
    windowsHide: true
  });
  return result.status === 0;
}

function stopAllQtbProcesses({ excludePids = [] } = {}) {
  if (process.platform !== 'win32') return [];
  const excluded = new Set(excludePids.map(Number));
  const found = findQtbProcesses().filter(item => !excluded.has(item.pid));
  const ordered = [
    ...found.filter(item => item.kind === 'supervisor'),
    ...found.filter(item => item.kind !== 'supervisor')
  ];
  const stopped = [];
  const attempted = new Set();
  for (const item of ordered) {
    if (attempted.has(item.pid)) continue;
    attempted.add(item.pid);
    if (stopProcessTree(item.pid)) stopped.push(item);
  }
  return stopped;
}

module.exports = {
  extractScriptPath,
  projectRootFromScript,
  isQtbRoot,
  findQtbProcesses,
  stopAllQtbProcesses
};
