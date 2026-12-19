const fs = require("fs");
const path = require("path");

const PROJECT_ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");

function cleanEnv(value) {
  return String(value || "").trim().replace(/^['\"]|['\"]$/g, "");
}

// v65 production storage:
// - Local dev mặc định giữ hành vi cũ: db.json ở server/data, file ở public/*.
// - Khi deploy thật, đặt DATA_DIR=/var/data hoặc DATA_DIR=${RAILWAY_VOLUME_MOUNT_PATH}
//   để coin/lịch sử/output không mất sau restart/redeploy.
const explicitDataDir = cleanEnv(process.env.DATA_DIR || process.env.QTB_DATA_DIR);
const railwayVolumeDir = cleanEnv(process.env.RAILWAY_VOLUME_MOUNT_PATH);
const DATA_ROOT = path.resolve(explicitDataDir || railwayVolumeDir || path.join(PROJECT_ROOT, "server", "data"));
const USING_PERSISTENT_DATA_DIR = !!(explicitDataDir || railwayVolumeDir);

const DB_FILE = USING_PERSISTENT_DATA_DIR
  ? path.join(DATA_ROOT, "db.json")
  : path.join(PROJECT_ROOT, "server", "data", "db.json");

const OUTPUTS_DIR = USING_PERSISTENT_DATA_DIR
  ? path.join(DATA_ROOT, "outputs")
  : path.join(PUBLIC_DIR, "outputs");

const DOWNLOADS_DIR = USING_PERSISTENT_DATA_DIR
  ? path.join(DATA_ROOT, "downloads")
  : path.join(PUBLIC_DIR, "downloads");

const PREVIEWS_DIR = USING_PERSISTENT_DATA_DIR
  ? path.join(DATA_ROOT, "previews")
  : path.join(PUBLIC_DIR, "previews");

const PROOFS_DIR = USING_PERSISTENT_DATA_DIR
  ? path.join(DATA_ROOT, "proofs")
  : path.join(PUBLIC_DIR, "proofs");

const VIETSUB_JOBS_DIR = path.join(DATA_ROOT, "vietsub-jobs");

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
}

function ensureWritableDirs() {
  [path.dirname(DB_FILE), OUTPUTS_DIR, DOWNLOADS_DIR, PREVIEWS_DIR, PROOFS_DIR, VIETSUB_JOBS_DIR].forEach(ensureDir);
}

function safeJoin(baseDir, relativePath) {
  const decoded = decodeURIComponent(String(relativePath || "")).replace(/\\/g, "/");
  const full = path.resolve(baseDir, decoded);
  const base = path.resolve(baseDir);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new Error("Đường dẫn file không hợp lệ.");
  }
  return full;
}

// Dùng cho xử lý URL nội bộ localhost như /downloads/job/file.mp4.
function resolvePublicUrlPath(urlPath) {
  const rel = String(urlPath || "").replace(/^\/+/, "");
  if (rel.startsWith("downloads/")) return safeJoin(DOWNLOADS_DIR, rel.slice("downloads/".length));
  if (rel.startsWith("outputs/")) return safeJoin(OUTPUTS_DIR, rel.slice("outputs/".length));
  if (rel.startsWith("previews/")) return safeJoin(PREVIEWS_DIR, rel.slice("previews/".length));
  if (rel.startsWith("proofs/")) return safeJoin(PROOFS_DIR, rel.slice("proofs/".length));
  return safeJoin(PUBLIC_DIR, rel);
}

module.exports = {
  PROJECT_ROOT,
  PUBLIC_DIR,
  DATA_ROOT,
  DB_FILE,
  OUTPUTS_DIR,
  DOWNLOADS_DIR,
  PREVIEWS_DIR,
  PROOFS_DIR,
  VIETSUB_JOBS_DIR,
  USING_PERSISTENT_DATA_DIR,
  ensureWritableDirs,
  resolvePublicUrlPath,
};
