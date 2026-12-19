# QTB.AI 1.0.24 deployment

Use the current [ten-upgrade guide](../../STUDIO-SUITE-1.0.24.md) for configuration, backup and recovery.

For one VPS, retain the current public web service, persistent DATA_DIR, Google/admin/session/API settings, and leave QTB_CREATOR_WORKER_URL empty. Install FFmpeg/FFprobe and template-engine dependencies as described in SINGLE-VPS-QUICKSTART.md.

For two VPS, run exactly one `server/index.js` (public web + authoritative JSON/Coin writer) and one `server/creator-executor.js` (private Creator rendering). Do not run two full web servers against one DATA_DIR. The previous full-web worker deployment is superseded by this dedicated executor topology; Vietsub, Threads, reference analysis and account/Coin operations remain on the authoritative web node.

Both nodes need the same release and the same absolute DATA_DIR mounted on shared storage with matching qtb UID/GID and permissions. Configure the private HTTPS endpoint and at least 32 random token characters using `creator-core.env.example` and `creator-executor.env.example`; keep the real secrets outside the source tree. Run `npm run check:creator-two-vps` with the core environment to verify matching versions and shared storage before enabling work.

Use `qtb-core.service` and `qtb-creator-executor.service`. The `qtb-worker.service` filename remains as an alias for the dedicated executor; use only one executor unit. Configure Nginx using `nginx-creator-executor.conf.template`, restricted to the core private IP. Do not expose a worker public website.

The web process holds an exclusive writer lock. After an unclean shutdown, first confirm all writers and old workers are stopped, then use the documented `lock:release` command. Never remove a live process's lock to launch a second writer.

Full backups are offline snapshots of JSON DB plus DATA_DIR. The old DB-only backup is not a media backup; PostgreSQL/external object storage requires its own backup procedure. Test restoration into an empty directory before changing the live service's DATA_DIR.
