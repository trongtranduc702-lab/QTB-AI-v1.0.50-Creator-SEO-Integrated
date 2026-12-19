"use strict";

const PUBLIC_PATHS = ["/", "/privacy.html", "/terms.html"];
const PRIVATE_PATHS = [
  "/api/", "/auth/", "/admin", "/account.html", "/admin-login.html",
  "/404.html", "/analytics.html", "/coin-topup.html", "/collaboration.html",
  "/content-automation.html", "/download.html", "/edit-pro.html",
  "/enterprise.html", "/history.html", "/html-video.html",
  "/maintenance.html", "/marketplace.html", "/motion-graphics.html",
  "/music.html", "/onboarding.html", "/public-release.html", "/publish.html",
  "/release-manager.html", "/reset-password.html", "/settings.html",
  "/studio-hub.html", "/threads.html", "/tts.html", "/video60.html",
  "/vietsub.html", "/workspace.html", "/outputs/", "/downloads/", "/previews/"
];

function publicOrigin(value = process.env.PUBLIC_BASE_URL || process.env.APP_BASE_URL) {
  try {
    const parsed = new URL(String(value || "").trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) return "";
    if (!parsed.hostname || parsed.hostname === "localhost" || parsed.hostname.endsWith(".local")) return "";
    return parsed.origin;
  } catch (_) {
    return "";
  }
}

function robotsText() {
  const disallow = PRIVATE_PATHS.map((path) => `Disallow: ${path}`);
  const lines = ["User-agent: *", "Allow: /", ...disallow,
    "", "User-agent: GPTBot", "Disallow: /",
    "", "User-agent: OAI-SearchBot", "Allow: /", ...disallow];
  const origin = publicOrigin();
  if (origin) lines.push("", `Sitemap: ${origin}/sitemap.xml`);
  return `${lines.join("\n")}\n`;
}

function sitemapXml() {
  const origin = publicOrigin();
  if (!origin) return "";
  const urls = PUBLIC_PATHS.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

module.exports = { PUBLIC_PATHS, publicOrigin, robotsText, sitemapXml };
