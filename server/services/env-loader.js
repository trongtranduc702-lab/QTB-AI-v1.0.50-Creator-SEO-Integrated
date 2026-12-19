const fs = require('fs');
const path = require('path');

function loadEnv() {
  try {
    const candidates = [
      process.env.ENV_FILE,
      path.join(process.cwd(), '.env'),
      path.join(__dirname, '..', '..', '.env')
    ].filter(Boolean);
    const loaded = [];
    for (const envPath of [...new Set(candidates)]) {
      if (!fs.existsSync(envPath)) continue;
      const raw = fs.readFileSync(envPath, 'utf-8').replace(/^\uFEFF/, '');
      raw.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return;
        const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (!match) return;
        let value = match[2].trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        if (process.env[match[1]] === undefined) process.env[match[1]] = value;
      });
      loaded.push(envPath);
    }
    global.__QTB_ENV_LOADED_FILES = loaded;
    return loaded;
  } catch (error) {
    global.__QTB_ENV_LOAD_ERROR = error && error.message ? error.message : String(error);
    return [];
  }
}

module.exports = { loadEnv };
