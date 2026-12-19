"use strict";
const fs = require("fs");
const path = require("path");
const pkg = require("../../package.json");
const { CURRENT_SCHEMA_VERSION } = require("../migrations");

function clean(v){ return String(v || "").trim(); }
function buildInfo(){
  return {
    app: "QTB.AI",
    version: pkg.version,
    release: clean(process.env.QTB_RELEASE) || "production",
    environment: clean(process.env.QTB_ENVIRONMENT) || clean(process.env.NODE_ENV) || "development",
    commit: clean(process.env.QTB_GIT_SHA) || clean(process.env.GITHUB_SHA) || "local",
    buildId: clean(process.env.QTB_BUILD_ID) || `${pkg.version}-local`,
    builtAt: clean(process.env.QTB_BUILT_AT) || null,
    schemaVersion: CURRENT_SCHEMA_VERSION
  };
}
module.exports = { buildInfo };
