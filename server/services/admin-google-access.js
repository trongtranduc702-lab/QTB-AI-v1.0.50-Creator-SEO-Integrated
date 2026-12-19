'use strict';

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function configuredEmails() {
  const raw = String(process.env.ADMIN_GOOGLE_EMAILS || '');
  const seen = new Set();
  const out = [];
  for (const part of raw.split(/[;,\s]+/)) {
    const email = normalizeEmail(part);
    if (!email || !/^[^@\s]+@gmail\.com$/.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

function isConfigured() {
  return configuredEmails().length >= 1;
}

function isGoogleUser(user) {
  return !!user && String(user.userId || '').startsWith('google_');
}

function isAllowedUser(user) {
  if (!isGoogleUser(user)) return false;
  const email = normalizeEmail(user.email);
  return !!email && configuredEmails().includes(email);
}

function isAllowedRequest(req) {
  return isAllowedUser(req && req.user);
}

function passwordConfigured() {
  const password = String(process.env.ADMIN_GOOGLE_PASSWORD || '');
  return password.length >= 12 && !/^(?:replace|change|your)[-_ ]?/i.test(password.trim());
}

function isPasswordVerified(req) {
  if (!isAllowedRequest(req) || !passwordConfigured()) return false;
  const factor = req && req.session && req.session.adminSecondFactor;
  if (!factor || normalizeEmail(factor.email) !== normalizeEmail(req.user.email)) return false;
  const verifiedAt = Number(factor.verifiedAt || 0);
  const hours = Math.max(1, Math.min(24, Number(process.env.ADMIN_GOOGLE_PASSWORD_SESSION_HOURS || 12) || 12));
  const age = Date.now() - verifiedAt;
  return Number.isFinite(verifiedAt) && verifiedAt > 0 && age >= 0 && age < hours * 60 * 60 * 1000;
}

function principal(req) {
  if (!isPasswordVerified(req)) return null;
  const email = normalizeEmail(req.user.email);
  return {
    role: 'admin',
    username: email,
    email,
    permissions: ['*'],
    authType: 'google'
  };
}

function passwordLoginEnabled() {
  const raw = String(process.env.ADMIN_PASSWORD_LOGIN_ENABLED || '').trim().toLowerCase();
  if (['1','true','yes','on'].includes(raw)) return true;
  if (['0','false','no','off'].includes(raw)) return false;
  return String(process.env.NODE_ENV || '').trim().toLowerCase() !== 'production';
}

module.exports = {
  normalizeEmail,
  configuredEmails,
  isConfigured,
  isGoogleUser,
  isAllowedUser,
  isAllowedRequest,
  passwordConfigured,
  isPasswordVerified,
  principal,
  passwordLoginEnabled
};
