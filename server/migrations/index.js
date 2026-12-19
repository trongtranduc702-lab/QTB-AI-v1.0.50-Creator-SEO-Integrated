"use strict";

const CURRENT_SCHEMA_VERSION = 10;

const migrations = [
  {
    version: 1,
    name: "baseline-metadata",
    up(db) {
      db.meta = db.meta && typeof db.meta === "object" && !Array.isArray(db.meta) ? db.meta : {};
      db.meta.schemaVersion = 1;
      db.meta.createdBy = db.meta.createdBy || "QTB.AI";
      return db;
    }
  },
  {
    version: 2,
    name: "release-history",
    up(db) {
      db.meta = db.meta || {};
      if (!Array.isArray(db.releaseHistory)) db.releaseHistory = [];
      db.meta.schemaVersion = 2;
      return db;
    }
  },
  {
    version: 3,
    name: "migration-audit",
    up(db) {
      db.meta = db.meta || {};
      if (!Array.isArray(db.migrationAudit)) db.migrationAudit = [];
      db.meta.schemaVersion = 3;
      return db;
    }
  },
  {
    version: 4,
    name: "production-data-layer",
    up(db) {
      db.meta = db.meta || {};
      db.meta.dataLayer = db.meta.dataLayer && typeof db.meta.dataLayer === "object" ? db.meta.dataLayer : { primary: "json", postgresMirror: false };
      db.meta.schemaVersion = 4;
      return db;
    }
  }
  ,{
    version: 5,
    name: "scale-readiness",
    up(db) {
      db.meta = db.meta || {};
      db.meta.dataLayer = db.meta.dataLayer && typeof db.meta.dataLayer === "object" ? db.meta.dataLayer : {};
      db.meta.dataLayer.primary = db.meta.dataLayer.primary || "json";
      db.meta.dataLayer.workerMode = db.meta.dataLayer.workerMode || "embedded";
      db.meta.dataLayer.cache = db.meta.dataLayer.cache || "memory";
      db.meta.schemaVersion = 5;
      return db;
    }
  },
  {
    version: 6,
    name: "publish-center",
    up(db) {
      db.meta = db.meta || {};
      if (!Array.isArray(db.publishHistory)) db.publishHistory = [];
      db.meta.schemaVersion = 6;
      return db;
    }
  },
  {
    version: 7,
    name: "v7-lts-baseline",
    up(db) {
      db.meta = db.meta || {};
      db.meta.lts = db.meta.lts && typeof db.meta.lts === "object" ? db.meta.lts : {};
      db.meta.lts.supportLine = "7.0 LTS";
      db.meta.lts.baselineAt = db.meta.lts.baselineAt || new Date().toISOString();
      if (!Array.isArray(db.systemAudit)) db.systemAudit = [];
      db.meta.schemaVersion = 7;
      return db;
    }
  },
  {
    version: 8,
    name: "v8-public-release",
    up(db) {
      db.meta = db.meta || {};
      const arrays = ["telemetryPrefs","telemetryEvents","crashReports","marketplacePublishers","marketplaceInstallations","collaborationPresence","collaborationRevisions","collaborationEvents","publicReleaseAudits","performanceSamples"];
      for (const key of arrays) if (!Array.isArray(db[key])) db[key] = [];
      db.meta.publicRelease = db.meta.publicRelease && typeof db.meta.publicRelease === "object" ? db.meta.publicRelease : {};
      db.meta.publicRelease.line = "8.0";
      db.meta.publicRelease.baselineAt = db.meta.publicRelease.baselineAt || new Date().toISOString();
      db.meta.schemaVersion = 8;
      return db;
    }
  },
  {
    version: 9,
    name: "v8.50-content-automation",
    up(db) {
      db.meta = db.meta || {};
      const arrays = ["brandKits","campaigns","campaignVariants","contentCalendar","autopilotRuns"];
      for (const key of arrays) if (!Array.isArray(db[key])) db[key] = [];
      db.meta.contentAutomation = db.meta.contentAutomation && typeof db.meta.contentAutomation === "object" ? db.meta.contentAutomation : {};
      db.meta.contentAutomation.line = "8.50";
      db.meta.contentAutomation.baselineAt = db.meta.contentAutomation.baselineAt || new Date().toISOString();
      db.meta.schemaVersion = 9;
      return db;
    }
  },
  {
    version: 10,
    name: "v8.60-ai-economy-router",
    up(db) {
      db.meta = db.meta || {};
      for (const key of ["byokCredentials","aiRouterJobs"]) if (!Array.isArray(db[key])) db[key] = [];
      db.meta.aiEconomy = db.meta.aiEconomy && typeof db.meta.aiEconomy === "object" ? db.meta.aiEconomy : {};
      db.meta.aiEconomy.line = "8.60";
      db.meta.aiEconomy.creditCompatibility = "1 QTB Credit = 1 legacy Coin";
      db.meta.aiEconomy.baselineAt = db.meta.aiEconomy.baselineAt || new Date().toISOString();
      db.meta.schemaVersion = 10;
      return db;
    }
  }
];

function versionOf(db) {
  const n = Number(db && db.meta && db.meta.schemaVersion);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

function pendingMigrations(db) {
  const current = versionOf(db);
  return migrations.filter(m => m.version > current).sort((a,b) => a.version-b.version);
}

function applyMigrations(db, { release = "unknown", now = () => new Date().toISOString() } = {}) {
  db = db && typeof db === "object" && !Array.isArray(db) ? db : {};
  db.meta = db.meta && typeof db.meta === "object" && !Array.isArray(db.meta) ? db.meta : {};
  if (!Array.isArray(db.migrationAudit)) db.migrationAudit = [];
  const applied = [];
  for (const migration of pendingMigrations(db)) {
    migration.up(db);
    db.meta.schemaVersion = migration.version;
    const row = { version: migration.version, name: migration.name, release, appliedAt: now() };
    db.migrationAudit.push(row);
    applied.push(row);
  }
  db.meta.schemaVersion = Math.max(versionOf(db), CURRENT_SCHEMA_VERSION);
  db.meta.lastMigratedAt = applied.length ? applied[applied.length - 1].appliedAt : (db.meta.lastMigratedAt || null);
  return { db, applied, schemaVersion: versionOf(db) };
}

module.exports = { CURRENT_SCHEMA_VERSION, migrations, versionOf, pendingMigrations, applyMigrations };
