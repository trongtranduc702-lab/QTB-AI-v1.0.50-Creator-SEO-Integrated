const V='qtb-v128-long-export';
const SHELL=['/js/qtb-camera-motion.js?v=1.0.27','/js/qtb-scene-quality.js?v=1.0.25','/js/qtb-creator-editor-v1000.js?v=1.0.27','/studio-hub.html','/js/qtb-studio-hub.js?v=1.0.24','/css/qtb-studio-hub.css?v=1.0.24','/js/qtb-subtitle-cues.js?v=1.0.24','/js/qtb-creator-preflight.js?v=1.0.24','/js/qtb-creator-upgrade.js?v=1.0.24','/css/qtb-creator-upgrade.css?v=1.0.24','/js/qtb-creator-persistence.js?v=1.0.24','/js/qtb-creator-integrated.js?v=1.0.27','/js/qtb-creator-complete.js?v=1.0.23','/js/qtb-creator-suite.js?v=1.0.24','/js/qtb-premium.js?v=1.0.23','/js/qtb-creator-smart-scenes-v1036.js?v=1.0.23','/css/qtb-creator-integrated.css?v=1.0.23','/js/qtb-reference-ai.js?v=1.0.22','/js/qtb-scene-director.js?v=1.0.23','/js/qtb-threads-projects.js?v=1.0.21','/js/qtb-threads-job-notice.js?v=1.0.21','/css/qtb-reference-analysis.css?v=1.0.22','/js/qtb-reference-structure.js?v=1.0.20','/js/qtb-reference-analysis.js?v=1.0.24','/videos/intro/qtb-intro-mobile-v4.mp4?v=1.0.15','/images/intro/qtb-intro-mobile-poster.jpg?v=1.0.15','/css/qtb-threads-studio.css?v=1.0.21','/js/qtb-threads-studio.js?v=1.0.21','/','/index.html','/manifest.webmanifest','/css/qtb-brand.css','/css/qtb-v231-uiux-pro.css','/css/qtb-v232-pwa-mobile.css',
  '/css/qtb-mobile-v112.css?v=1.0.15-portrait2',
  '/css/qtb-v233-app.css','/css/qtb-v234-product.css?v=utility-spacing-1','/css/qtb-final-polish-v106.css?v=1.0.10-motion1','/js/qtb-security-client.js?v=1.0.19-security1','/js/qtb-pwa.js',
  '/js/qtb-v233-app.js','/js/qtb-v234-product.js?v=1.0.19','/js/qtb-dashboard.js?v=1.0.21','/images/qtb-logo.svg','/images/qtb-wordmark.svg',
  '/css/qtb-v236-personal.css?v=utility-spacing-1',
  '/js/qtb-v236-personal.js?v=1.0.20',
  '/account.html','/reset-password.html','/css/qtb-v242-account.css','/js/qtb-v242-account.js',
  '/release-manager.html','/publish.html','/threads.html','/html-video.html','/motion-graphics.html','/css/qtb-prompt-motion.css?v=1.0.11','/js/qtb-prompt-motion.js?v=1.0.11',
  '/css/qtb-dashboard.css?v=2.36.1','/css/qtb-brand.css?v=2.24.3','/css/qtb-brand-nav-clean-v110.css?v=1.1.1',
  '/js/qtb-brand-nav-clean-v110.js?v=1.0.24',
  '/css/qtb-qubi.css?v=1.0.28','/js/qtb-qubi.js?v=1.0.28','/js/qtb-qubi-guide.js?v=1.0.13-touch1',
  '/css/qtb-article-video.css?v=1.0.10-mobile1','/css/qtb-threads-mobile.css?v=1.0.10-mobile1','/js/qtb-article-video.js?v=1.0.10-mobile1',
  '/css/qtb-html-video.css?v=1.0.16','/js/qtb-html-video.js?v=three-min-1','/js/qtb-html-studio-core.js?v=three-min-1','/js/qtb-dashboard.js?v=1.0.21',
  '/css/qtb-v700-lts.css','/js/qtb-release-manager.js','/js/qtb-publish-center.js'
];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('qtb-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const privatePath=p=>p.startsWith('/api/')||p.startsWith('/auth/')||p.startsWith('/outputs/')||p.startsWith('/downloads/')||p.startsWith('/previews/');
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin||privatePath(u.pathname))return;
 if(r.mode==='navigate'){e.respondWith(fetch(r).then(res=>{const copy=res.clone();caches.open(V).then(c=>c.put(r,copy));return res}).catch(()=>caches.match(r).then(x=>x||caches.match('/index.html'))));return;}
 if(/\.(?:css|js|png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(u.pathname)){e.respondWith(caches.match(r).then(hit=>{const net=fetch(r).then(res=>{if(res.ok)caches.open(V).then(c=>c.put(r,res.clone()));return res}).catch(()=>hit);return hit||net}));}
});
