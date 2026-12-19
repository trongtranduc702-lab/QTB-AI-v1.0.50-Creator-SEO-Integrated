const servicePricing = require('./service-pricing');
/**
 * QTB.AI usage limits / cost guard.
 *
 * Mục tiêu: không để user spam API thật làm vượt ngân sách tháng/ngày.
 * Các giới hạn được bật bằng biến .env. Bỏ trống hoặc <=0 nghĩa là không giới hạn.
 */

const USD_VND_RATE = numEnv('USD_VND_RATE', 26000);
const Q_COIN_VND   = numEnv('Q_COIN_VND', 100);

function numEnv(name, fallback = 0) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : fallback;
}
function intEnv(name, fallback = 0) { return Math.floor(numEnv(name, fallback)); }
function positive(n) { return Number.isFinite(n) && n > 0; }
function nowDate() { return new Date(); }
function startOfDay(d = nowDate()) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function startOfMonth(d = nowDate()) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function inRange(iso, start) {
  const t = new Date(iso || 0).getTime();
  return Number.isFinite(t) && t >= start.getTime();
}
function money(v) { return Math.round((Number(v) || 0) * 10000) / 10000; }
function coinToUsd(q) { return (Number(q) || 0) * Q_COIN_VND / USD_VND_RATE; }

function durationSeconds(duration) {
  const m = String(duration || '').match(/(\d+(?:\.\d+)?)\s*s/i);
  return m ? Number(m[1]) : 10;
}

function estimateAiJobUsd({ capability, duration, coinCost, model, promptChars=0, quality, ratio, size }) {
  if (capability === 'image') return money(servicePricing.openAiImageQuote({quality,ratio,size}).providerUsd);
  if (capability === 'audio') return money(servicePricing.openAiTtsQuote(promptChars).providerUsd);
  if (capability === 'text') return money(servicePricing.openAiTextQuote({promptChars,model}).providerUsd);
  // Video 60s local render không phải API generative video. AI Router có cost guard riêng.
  const sec = durationSeconds(duration);
  const override = numEnv('AI_VIDEO_COST_USD_PER_SECOND', 0);
  if (positive(override)) return money(override * sec);
  return money(coinToUsd(coinCost || 0) / Math.max(1, servicePricing.MULTIPLIER()));
}

function estimateTtsUsd(chars) {
  const per1000 = numEnv('TTS_COST_USD_PER_1000_CHARS', 0.015);
  return money((Number(chars) || 0) / 1000 * per1000);
}
function estimateFallbackUsd(count = 1) {
  return money((Number(count) || 1) * numEnv('FALLBACK_COST_USD_PER_DOWNLOAD', 0.005));
}

function limits() {
  return {
    maxAiVideoPerDay: intEnv('MAX_AI_VIDEO_PER_DAY', 0),
    maxAiVideoPerMonth: intEnv('MAX_AI_VIDEO_PER_MONTH', 0),
    maxTtsCharsPerDay: intEnv('MAX_TTS_CHARS_PER_DAY', 0),
    maxTtsCharsPerMonth: intEnv('MAX_TTS_CHARS_PER_MONTH', 0),
    maxFallbackPerDay: intEnv('MAX_FALLBACK_DOWNLOADS_PER_DAY', 0),
    maxFallbackPerMonth: intEnv('MAX_FALLBACK_DOWNLOADS_PER_MONTH', 0),
    maxDailyCostUsd: numEnv('MAX_DAILY_API_COST_USD', 0),
    maxMonthlyCostUsd: numEnv('MAX_MONTHLY_API_COST_USD', 0),
    usdVndRate: USD_VND_RATE,
    qCoinVnd: Q_COIN_VND,
    aiVideoCostUsdPerSecond: numEnv('AI_VIDEO_COST_USD_PER_SECOND', 0),
    ttsCostUsdPer1000Chars: numEnv('TTS_COST_USD_PER_1000_CHARS', 0.015),
    fallbackCostUsdPerDownload: numEnv('FALLBACK_COST_USD_PER_DOWNLOAD', 0.005),
  };
}

function usageArray(db) {
  if (!db.usage || !Array.isArray(db.usage)) db.usage = [];
  return db.usage;
}
function activeRealVideoJobs(db, start) {
  return (db.jobs || []).filter(j =>
    j && j.engine === 'real' && j.modelType === 'video' && !j.demo && !j.refunded && j.status !== 'failed' && inRange(j.createdAt, start)
  );
}
function usageRecords(db, type, start) {
  return usageArray(db).filter(r => r && r.type === type && inRange(r.createdAt, start));
}
function sum(arr, fn) { return arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0); }
function jobUsd(j) {
  if (Number(j.apiCostUsdEstimate) > 0) return Number(j.apiCostUsdEstimate);
  return estimateAiJobUsd({ provider: j.provider, model: j.model, capability: j.modelType, duration: j.duration, coinCost: j.chargedCoins || j.coinCost });
}

function totalCostUsd(db, start) {
  const jobs = activeRealVideoJobs(db, start);
  const usage = usageArray(db).filter(r => inRange(r.createdAt, start));
  return money(sum(jobs, jobUsd) + sum(usage, r => r.apiCostUsdEstimate || 0));
}

function summary(db) {
  const day = startOfDay();
  const month = startOfMonth();
  const dayVideo = activeRealVideoJobs(db, day);
  const monthVideo = activeRealVideoJobs(db, month);
  const dayTts = usageRecords(db, 'tts', day);
  const monthTts = usageRecords(db, 'tts', month);
  const dayFallback = usageRecords(db, 'fallback_download', day);
  const monthFallback = usageRecords(db, 'fallback_download', month);

  return {
    limits: limits(),
    usage: {
      aiVideoToday: dayVideo.length,
      aiVideoMonth: monthVideo.length,
      ttsCharsToday: sum(dayTts, r => r.chars),
      ttsCharsMonth: sum(monthTts, r => r.chars),
      fallbackToday: dayFallback.length,
      fallbackMonth: monthFallback.length,
      apiCostUsdToday: totalCostUsd(db, day),
      apiCostUsdMonth: totalCostUsd(db, month),
    }
  };
}

function fail(message, meta = {}) { return { ok: false, error: message, ...meta }; }
function ok(meta = {}) { return { ok: true, ...meta }; }

function checkCostBudget(db, addUsd) {
  const s = summary(db);
  const l = s.limits;
  const nextDay = money(s.usage.apiCostUsdToday + (Number(addUsd) || 0));
  const nextMonth = money(s.usage.apiCostUsdMonth + (Number(addUsd) || 0));
  if (positive(l.maxDailyCostUsd) && nextDay > l.maxDailyCostUsd) {
    return fail(`Đã chạm giới hạn chi phí API hôm nay (${s.usage.apiCostUsdToday}/${l.maxDailyCostUsd} USD). Vui lòng thử lại ngày mai hoặc tăng MAX_DAILY_API_COST_USD.`, { summary: s });
  }
  if (positive(l.maxMonthlyCostUsd) && nextMonth > l.maxMonthlyCostUsd) {
    return fail(`Đã chạm giới hạn chi phí API tháng này (${s.usage.apiCostUsdMonth}/${l.maxMonthlyCostUsd} USD). Vui lòng tăng MAX_MONTHLY_API_COST_USD nếu muốn chạy tiếp.`, { summary: s });
  }
  return ok({ summary: s });
}

function checkAiVideo(db, addUsd = 0) {
  const s = summary(db), l = s.limits;
  if (positive(l.maxAiVideoPerDay) && s.usage.aiVideoToday + 1 > l.maxAiVideoPerDay) {
    return fail(`Đã đạt giới hạn AI video hôm nay (${s.usage.aiVideoToday}/${l.maxAiVideoPerDay}).`, { summary: s });
  }
  if (positive(l.maxAiVideoPerMonth) && s.usage.aiVideoMonth + 1 > l.maxAiVideoPerMonth) {
    return fail(`Đã đạt giới hạn AI video tháng này (${s.usage.aiVideoMonth}/${l.maxAiVideoPerMonth}).`, { summary: s });
  }
  return checkCostBudget(db, addUsd);
}

function checkTts(db, chars) {
  const s = summary(db), l = s.limits;
  const n = Number(chars) || 0;
  if (positive(l.maxTtsCharsPerDay) && s.usage.ttsCharsToday + n > l.maxTtsCharsPerDay) {
    return fail(`Đã đạt giới hạn TTS hôm nay (${s.usage.ttsCharsToday}/${l.maxTtsCharsPerDay} ký tự).`, { summary: s });
  }
  if (positive(l.maxTtsCharsPerMonth) && s.usage.ttsCharsMonth + n > l.maxTtsCharsPerMonth) {
    return fail(`Đã đạt giới hạn TTS tháng này (${s.usage.ttsCharsMonth}/${l.maxTtsCharsPerMonth} ký tự).`, { summary: s });
  }
  return checkCostBudget(db, estimateTtsUsd(n));
}

function checkFallback(db, count = 1) {
  const s = summary(db), l = s.limits;
  const n = Number(count) || 1;
  if (positive(l.maxFallbackPerDay) && s.usage.fallbackToday + n > l.maxFallbackPerDay) {
    return fail(`Đã đạt giới hạn fallback downloader hôm nay (${s.usage.fallbackToday}/${l.maxFallbackPerDay}).`, { summary: s });
  }
  if (positive(l.maxFallbackPerMonth) && s.usage.fallbackMonth + n > l.maxFallbackPerMonth) {
    return fail(`Đã đạt giới hạn fallback downloader tháng này (${s.usage.fallbackMonth}/${l.maxFallbackPerMonth}).`, { summary: s });
  }
  return checkCostBudget(db, estimateFallbackUsd(n));
}

function recordUsage(db, rec) {
  const arr = usageArray(db);
  arr.push({ id: 'use_' + Date.now() + '_' + Math.random().toString(16).slice(2), createdAt: new Date().toISOString(), ...rec });
  // giữ db.json gọn: chỉ giữ 5000 record usage gần nhất
  if (arr.length > 5000) db.usage = arr.slice(-5000);
}

module.exports = {
  limits,
  summary,
  coinToUsd,
  estimateAiJobUsd,
  estimateTtsUsd,
  estimateFallbackUsd,
  checkAiVideo,
  checkTts,
  checkFallback,
  recordUsage,
};
