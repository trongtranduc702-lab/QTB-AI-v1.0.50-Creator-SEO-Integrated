/**
 * Video Job routes
 *
 * A "job" represents one AI video request a user submits.
 * Progress is simulated server-side: every time the job is read,
 * the server advances progress based on elapsed time, so even
 * without a real AI backend the frontend sees realistic movement.
 *
 * Statuses: queued → processing → done | failed
 *
 * POST   /api/jobs                      — submit a new job (costs coins)
 * GET    /api/jobs/user/:userId         — list jobs for a user
 * GET    /api/jobs/:jobId               — single job (with live progress)
 * POST   /api/jobs/:jobId/cancel        — cancel a queued job (refund coins)
 * GET    /api/jobs/admin/all            — admin: all jobs (requires Bearer token)
 * POST   /api/jobs/:jobId/admin-note    — admin: add note / mark failed
 */
const express = require("express");
const crypto  = require("crypto");
const { readDB, writeDB, getUser } = require("../data/db");
const ai = require("../services/ai-providers");
const servicePricing = require("../services/service-pricing");
const usageLimits = require("../services/usage-limits");
const planPolicy = require("../services/plan-policy");
const coinLedger = require("../services/coin-ledger");

const router = express.Router();
const MAX_ACTIVE_AI_JOBS_PER_USER = Math.max(1, Math.min(4, Number(process.env.MAX_ACTIVE_AI_JOBS_PER_USER || 2) || 2));

function activeRealJobs(db, userId, excludeId) {
  return (db.jobs || []).filter(j => j.userId === userId && j.id !== excludeId && j.engine === "real" && j.status === "processing").length;
}
function queuePosition(db, job) {
  if (!job || job.status !== "queued") return null;
  const queued = (db.jobs || []).filter(j => j.userId === job.userId && j.engine === "real" && j.status === "queued")
    .sort((a,b) => new Date(a.createdAt) - new Date(b.createdAt));
  const i = queued.findIndex(j => j.id === job.id);
  return i >= 0 ? i + 1 : null;
}
function withQueueMeta(db, job) {
  const q = queuePosition(db, job);
  return { ...job, queuePosition: q, queueLimit: MAX_ACTIVE_AI_JOBS_PER_USER };
}

function resolveUserId(req, requested) {
  if (req.user && req.user.userId) return req.user.userId;
  return process.env.NODE_ENV === "production" ? null : requested;
}
function canAccessUser(req, userId) {
  return process.env.NODE_ENV !== "production" || !!(req.user && req.user.userId === userId);
}

// ── helpers ─────────────────────────────────────────────────────────────────
/** Recompute live progress of a job without writing to disk */
function liveProgress(job) {
  if(job.engine==='real')return {...job,progress:job.status==='done'?100:(Number.isFinite(Number(job.progress))?Math.max(0,Math.min(100,Number(job.progress))):null),progressEstimated:false};
  if (job.status === "done")    return { ...job, progress: 100 };
  if (job.status === "failed")  return { ...job };
  if (job.status === "queued")  return { ...job, progress: 0 };

  // processing: advance based on elapsed seconds
  const elapsed = (Date.now() - new Date(job.processingStartedAt).getTime()) / 1000;
  // duration varies by model type (seconds for 100% progress)
  const DURATION = job.estimatedSeconds || 120;
  const raw = Math.min(98, (elapsed / DURATION) * 100); // never reach 100% automatically
  return { ...job, progress: Math.round(raw) };
}

/**
 * Advance job state and persist if status changed.
 * - Job THẬT (job.engine === "real" + provider async): poll API của hãng.
 * - Job DEMO: giả lập tiến trình theo thời gian như cũ.
 * Hàm async vì có thể phải gọi mạng để poll.
 */
function saveRealJob(job){
 const current=readDB();const i=(current.jobs||[]).findIndex(j=>j.id===job.id&&j.userId===job.userId);if(i<0)return current;const previous=current.jobs[i];
 if(['done','failed'].includes(previous.status)&&previous.status!==job.status){Object.assign(job,previous);return current}
 const next={...previous,...job};if(previous.adminNote&&!job.adminNote)next.adminNote=previous.adminNote;
 if(next.status==='failed'&&Number(next.chargedCoins)>0){const result=coinLedger.refundCoin(current,{userId:next.userId,amount:Number(next.chargedCoins),feature:'ai',type:'refund',sourceId:next.id,title:'Hoàn Coin AI job',note:next.adminNote||'Không hoàn tất tác vụ'});next.refunded=result.ok;}
 current.jobs[i]=next;writeDB(current);Object.assign(job,next);return current;
}
async function startRealJob(db,job){
 if(!job||job.engine!=='real'||job.status!=='queued')return job;
 const latest=readDB(),stored=(latest.jobs||[]).find(j=>j.id===job.id&&j.userId===job.userId);if(!stored||stored.status!=='queued'){if(stored)Object.assign(job,stored);return job}
 if(activeRealJobs(latest,job.userId,job.id)>=MAX_ACTIVE_AI_JOBS_PER_USER)return job;
 const providerObj=ai.getProvider(job.provider);
 if(!providerObj||!ai.isConfigured(providerObj)||!job.model){job.status='failed';job.adminNote='Provider không còn sẵn sàng.';job.completedAt=new Date().toISOString();saveRealJob(job);return job}
 job.status='processing';job.progress=0;job.processingStartedAt=new Date().toISOString();job.providerDispatchStarted=true;saveRealJob(job);
 try{const result=await providerObj.run({apiKey:ai.getApiKey(providerObj),capability:job.modelType||'video',model:job.model,params:{prompt:job.prompt||null,imageUrl:(job.inputImages||[])[0]||null,images:(job.inputImages||[]).slice(0,4),quality:job.quality,ratio:job.ratio,size:job.size}});
  if(result.status==='done'){job.status='done';job.progress=100;job.completedAt=new Date().toISOString();job.outputUrl=result.outputUrl||null;if(result.text)job.text=result.text}
  else{job.status='processing';job.progress=Number.isFinite(Number(result.progress))?Number(result.progress):0;job.remoteId=result.remoteId||null;job.getUrl=result.getUrl||null;job.responseUrl=result.responseUrl||null}
 }catch(e){job.status='failed';job.adminNote='API không hoàn tất yêu cầu.';job.completedAt=new Date().toISOString()}
 saveRealJob(job);return job;
}

async function advanceJobInner(db, job) {
  // ── Job dùng API thật ──────────────────────────────────────────────────────
  if (job.engine === "real") {
    if (job.status === "queued") await startRealJob(db, job);
    // Sync provider (ảnh, tts...) đã xong/đã lỗi ngay khi tạo → không cần làm gì.
    if (job.status === "done" || job.status === "failed") return liveProgress(job);

    const provider = ai.getProvider(job.provider);
    if (provider && provider.mode === "async" && typeof provider.poll === "function" && job.getUrl) {
      try {
        const r = await provider.poll({ apiKey: ai.getApiKey(provider), job });
        if (r.status === "done") {
          job.status = "done";
          job.progress = 100;
          job.completedAt = new Date().toISOString();
          job.outputUrl = r.outputUrl;
        } else if (r.status === "failed") {
          job.status = "failed";
          job.adminNote = r.error || "API báo lỗi";
          // Hoàn coin khi thất bại — poll lặp không cộng lần hai.
          job.completedAt = new Date().toISOString();
        } else {
          job.status = "processing";
          job.progress = r.progress != null ? r.progress : (job.progress || 5);
        }
        saveRealJob(job);
      } catch (e) {
        // Lỗi mạng tạm thời khi poll → giữ trạng thái processing, thử lại lần sau
        job.lastPollError='Chưa cập nhật được từ provider; giữ tiến độ đã nhận.';
      }
    }
    return liveProgress(job);
  }

  // ── Job DEMO (giả lập) ──────────────────────────────────────────────────────
  if (job.status === "queued") {
    const waitSec = job.queueWaitSeconds || 5;
    const queued = new Date(job.createdAt).getTime();
    if (Date.now() - queued >= waitSec * 1000) {
      job.status = "processing";
      job.processingStartedAt = new Date().toISOString();
      writeDB(db);
    }
  } else if (job.status === "processing") {
    const elapsed = (Date.now() - new Date(job.processingStartedAt).getTime()) / 1000;
    const DURATION = job.estimatedSeconds || 120;
    if (elapsed >= DURATION) {
      job.status = "done";
      job.completedAt = new Date().toISOString();
      job.progress = 100;
      // Demo mode không gắn file đầu ra giả; production provider sẽ trả outputUrl thật.
      if (!job.outputUrl) {
        if (job.modelType === "image") job.outputUrl = "/images/star-coin-concept-2.svg";
        else job.outputUrl = null;
      }
      writeDB(db);
    }
  }
  return liveProgress(job);
}

const realUpdates=new Map();
async function advanceJob(db,job){if(job.engine!=='real')return advanceJobInner(db,job);if(realUpdates.has(job.id)){const result=await realUpdates.get(job.id);Object.assign(job,result);return liveProgress(job)}const promise=advanceJobInner(db,job).finally(()=>realUpdates.delete(job.id));realUpdates.set(job.id,promise);return promise;}

// Middleware: admin auth
const staffAccess = require("../services/staff-access");
function requireAdmin(req, res, next) {
  const principal=staffAccess.principal(req);
  if(!principal) return res.status(401).json({success:false,error:"Unauthorized"}); req.staff=principal; next();
}
function requireAdminRole(req,res,next){ return req.staff&&req.staff.role==="admin"?next():res.status(403).json({success:false,error:"Admin role required"}); }

// Quote uses the same configured model pricing as job submission.
router.get('/scene-image-quote',(req,res)=>{
 if(!req.user?.userId)return res.status(401).json({success:false,error:'Đăng nhập để tạo ảnh.'});
 const provider='openai',model='gpt-image-2',p=ai.getProvider(provider);
 const quality=['low','medium','high'].includes(String(req.query.quality||''))?String(req.query.quality):'medium';
 const ratio=['9:16','16:9','1:1','4:5'].includes(String(req.query.ratio||''))?String(req.query.ratio):'9:16';
 const quote=servicePricing.openAiImageQuote({quality,ratio});
 if(!p||!ai.isConfigured(p)||!p.capabilities.image)return res.status(503).json({success:false,error:'Dịch vụ tạo ảnh chưa sẵn sàng. Bạn vẫn có thể tải ảnh lên.'});
 res.setHeader('Cache-Control','no-store');
 res.json({success:true,provider,model,quality,ratio,size:quote.size,coinCost:quote.coins,providerCostVnd:quote.providerVnd});
});

// ── Submit a new job ─────────────────────────────────────────────────────────
router.post("/", async (req, res) => {
  // provider + model + prompt: do người dùng CHỌN ở frontend (tùy chọn).
  // images: mảng ảnh người dùng TẢI LÊN (dạng data URI base64). imageUrl: ảnh dạng URL.
  const { userId: requestedUserId, modelTitle, modelType, duration,
          provider, model, prompt, imageUrl, images, quality, ratio, size, projectId: requestedProjectId, workspaceId: requestedWorkspaceId } = req.body;
  const userId = resolveUserId(req, requestedUserId);
  if (!userId || !modelTitle) {
    return res.status(400).json({ success: false, error: "Thiếu thông tin" });
  }

  const db   = readDB();
  const user = getUser(db, userId);
  const capability = modelType || "video";
  const safeRef = (value) => /^[a-zA-Z0-9_-]{6,100}$/.test(String(value || '')) ? String(value) : '';
  const askedProjectId = safeRef(requestedProjectId), askedWorkspaceId = safeRef(requestedWorkspaceId);
  const linkedShare = askedProjectId && askedWorkspaceId ? (db.projectShares || []).find(x => x.projectId === askedProjectId && x.workspaceId === askedWorkspaceId) : null;
  const memberOk = !!(askedWorkspaceId && db.workspaces?.[askedWorkspaceId]?.members?.[userId]);
  const projectId = linkedShare && memberOk ? askedProjectId : '';
  const workspaceId = linkedShare && memberOk ? askedWorkspaceId : '';

  // Optional request idempotency. Creator scene-image generation persists this key
  // across reloads so a lost HTTP response can be safely replayed without a
  // second charge or duplicate provider request.
  const rawClientRequestId = req.get('x-idempotency-key') || req.body.clientRequestId || '';
  const clientRequestId = /^[A-Za-z0-9:._-]{8,180}$/.test(String(rawClientRequestId)) ? String(rawClientRequestId) : '';
  const requestFingerprint = clientRequestId ? crypto.createHash('sha256').update(JSON.stringify({
    modelTitle: String(modelTitle || ''), modelType: String(capability || ''), duration: String(duration || ''),
    provider: String(provider || ''), model: String(model || ''), prompt: String(prompt || ''),
    imageUrl: String(imageUrl || ''), images: Array.isArray(images) ? images.slice(0,4) : [],
    quality: String(quality || ''), ratio: String(ratio || ''), size: String(size || ''), projectId, workspaceId
  })).digest('hex') : '';
  if (clientRequestId) {
    const prior = (db.jobs || []).find(j => j.userId === userId && j.clientRequestId === clientRequestId);
    if (prior) {
      if (prior.requestFingerprint && prior.requestFingerprint !== requestFingerprint) {
        return res.status(409).json({ success:false, error:'Khóa yêu cầu đã được dùng cho nội dung khác. Hãy thử lại thao tác.', code:'IDEMPOTENCY_CONFLICT' });
      }
      return res.json({ success:true, job:withQueueMeta(db,prior), newBalance:user.balance, queued:prior.status==='queued', idempotentReplay:true, message:'Đã khôi phục công việc trước đó.' });
    }
  }

  // ── Xử lý ảnh tải lên ───────────────────────────────────────────────────────
  // - inputImages: URL đã lưu trên server (để hiển thị lại + KHÔNG phình db.json)
  // - providerImages: dữ liệu gửi cho API (giữ nguyên data URI để chạy được trên localhost)
  const inputImages = [];
  const providerImages = [];
  if (Array.isArray(images)) {
    for (const item of images.slice(0, 4)) {
      if (typeof item !== "string") continue;
      if (item.startsWith("data:")) {
        const saved = ai.saveDataUri(item);
        if (saved) inputImages.push(saved);
        providerImages.push(item);              // gửi base64 thẳng cho API
      } else {
        inputImages.push(item); providerImages.push(item);  // đã là URL
      }
    }
  }
  if (imageUrl && typeof imageUrl === "string") {
    inputImages.push(imageUrl); providerImages.push(imageUrl);
  }

  // ── Xác định coin & engine ─────────────────────────────────────────────────
  // Nếu người dùng chọn 1 API thật (provider+model đã cấu hình) → coin theo model đó.
  // Ngược lại → coin mặc định và chạy chế độ DEMO (giả lập).
  let useReal = false;
  let providerObj = null;
  // Không tin coinCost từ frontend: giá phải do server quyết định.
  let cost = servicePricing.aiJobQuote({capability,model,prompt,quality,ratio,size}).coins;

  if (provider && model) {
    providerObj = ai.getProvider(provider);
    if (providerObj && ai.isConfigured(providerObj) && providerObj.capabilities[capability]) {
      cost = servicePricing.aiJobQuote({capability,model,prompt,quality,ratio,size}).coins;
      useReal = true;
    }
  }

  if(req.body.maxCoinCost!==undefined&&(!Number.isFinite(Number(req.body.maxCoinCost))||cost>Number(req.body.maxCoinCost)))return res.status(409).json({success:false,error:'Giá đã thay đổi. Hãy xem lại báo giá trước khi tạo ảnh.'});
  // Launch mode: không có API thật thì khóa tính năng thay vì tạo job demo.
  // Quan trọng: trả về trước khi trừ Coin hoặc tạo job.
  if (!useReal) {
    return res.status(503).json({
      success: false,
      maintenance: true,
      error: 'Tính năng đang trong quá trình sửa chữa và nâng cấp. Quý khách vui lòng chờ trong thời gian tới. Cảm ơn quý khách!'
    });
  }

  let apiCostUsdEstimate = 0;
  if (useReal) {
    const modelGate = planPolicy.checkModelAccess(user, model);
    if (!modelGate.ok) return res.status(403).json({ success:false, error:modelGate.error, code:"PLAN_FEATURE_REQUIRED", plan:modelGate.plan });
    if (capability === "video") {
      const planGate = planPolicy.checkVideoQuota(db, userId, user);
      if (!planGate.ok) return res.status(429).json({ success:false, error:planGate.error, code:"PLAN_QUOTA_EXCEEDED", quota:planGate.snapshot });
    }
    apiCostUsdEstimate = usageLimits.estimateAiJobUsd({ provider, model, capability, duration, coinCost: cost, promptChars:String(prompt||'').length, quality, ratio, size });
    if (capability === "video") {
      const gate = usageLimits.checkAiVideo(db, apiCostUsdEstimate);
      if (!gate.ok) return res.status(429).json({ success: false, error: gate.error, quota: gate.summary });
    }
  }

  if (useReal && user.balance < cost) {
    return res.status(402).json({ success: false, error: "Không đủ coin. Vui lòng nạp thêm." });
  }

  const jobId = "job_" + crypto.randomBytes(6).toString("hex");
  if (useReal) {
    const charged = coinLedger.chargeCoin(db, { userId, amount: cost, feature: "ai", type: "charge", sourceId: jobId, title: modelTitle || "AI job", note: model || provider || "AI API thật", meta: { provider, model, capability, duration, projectId: projectId || undefined, workspaceId: workspaceId || undefined } });
    if (!charged.ok) return res.status(402).json({ success: false, error: charged.error || "Không đủ Coin." });
  }

  const durMap = { "10s": 45, "20s": 90, "30s": 150, "8s": 35 };
  const estimatedSeconds = durMap[duration] || 120;

  const job = {
    id:                jobId,
    userId,
    projectId:          projectId || null,
    workspaceId:        workspaceId || null,
    modelTitle,
    modelType:         capability,
    duration:          duration  || "20s",
    coinCost:          cost,
    chargedCoins:      useReal ? cost : 0,
    apiCostUsdEstimate: useReal ? apiCostUsdEstimate : 0,
    quotaType:         useReal && capability === "video" ? "ai_video" : null,
    demo:              !useReal,
    demoReason:        useReal ? null : "Chưa cấu hình API key/provider cho model này nên job chạy chế độ demo và không trừ Coin.",
    engine:            useReal ? "real" : "demo",
    provider:          useReal ? provider : null,
    model:             useReal ? model    : null,
    prompt:            prompt || null,
    quality:           capability==='image' ? (['low','medium','high'].includes(String(quality))?String(quality):'medium') : null,
    ratio:             capability==='image' ? (ratio || '9:16') : null,
    size:              capability==='image' ? (size || servicePricing.imageSizeForRatio(ratio||'9:16')) : null,
    inputImages:       inputImages,          // ảnh đầu vào (URL đã lưu) để hiển thị lại
    status:            "queued",
    progress:          0,
    estimatedSeconds,
    queueWaitSeconds:  Math.floor(Math.random() * 6) + 3,
    createdAt:         new Date().toISOString(),
    processingStartedAt: null,
    completedAt:       null,
    outputUrl:         null,
    adminNote:         null,
    // cho provider async:
    getUrl:            null,
    responseUrl:       null,
    remoteId:          null,
    clientRequestId:    clientRequestId || null,
    requestFingerprint: requestFingerprint || null,
  };

  if (!db.jobs) db.jobs = [];
  db.jobs.push(job);
  writeDB(db);

  // ── Gọi API thật / xếp hàng ────────────────────────────────────────────────
  if (useReal) {
    const hasInlineImage = providerImages.some(x => typeof x === "string" && x.startsWith("data:"));
    const prioritySlots = planPolicy.currentPlan(user).features.includes("priority_queue") ? 1 : 0;
    const shouldQueue = !hasInlineImage && activeRealJobs(db, userId, job.id) >= (MAX_ACTIVE_AI_JOBS_PER_USER + prioritySlots);
    if (shouldQueue) {
      job.queueReason = "Đang chờ lượt xử lý";
      saveRealJob(job);
      return res.json({ success:true, job:withQueueMeta(db,job), newBalance:readDB().users[userId]?.balance, queued:true, message:"Đã xếp công việc vào hàng đợi." });
    }
    job.status='processing';job.progress=0;job.processingStartedAt=new Date().toISOString();job.providerDispatchStarted=true;saveRealJob(job);
    try {
      const result = await providerObj.run({
        apiKey: ai.getApiKey(providerObj),
        capability,
        model,
        params: { prompt, imageUrl: providerImages[0] || null, images: providerImages, quality, ratio, size },
      });

      if (result.status === "done") {
        // Provider đồng bộ (ảnh, tts...) — có kết quả ngay
        job.status      = "done";
        job.progress    = 100;
        job.completedAt = new Date().toISOString();
        job.outputUrl   = result.outputUrl || null;
        if (result.text) job.text = result.text;
      } else if (result.status === "processing") {
        // Provider bất đồng bộ (video) — lưu thông tin để poll sau
        job.status      = "processing";
        job.progress    = 5;
        job.processingStartedAt = new Date().toISOString();
        job.remoteId    = result.remoteId || null;
        job.getUrl      = result.getUrl || null;
        job.responseUrl = result.responseUrl || null;
      }
      saveRealJob(job);
    } catch (e) {
      // Gọi API lỗi → hoàn coin, đánh dấu thất bại (KHÔNG làm sập request)
      job.status = "failed";
      job.adminNote = "Lỗi gọi API: " + (e.message || e);

      job.completedAt = new Date().toISOString();
      saveRealJob(job);
      return res.json({ success: true, job, newBalance:readDB().users[userId]?.balance, warning: job.adminNote });
    }
  }

  res.json({
    success: true,
    job: withQueueMeta(db, job),
    newBalance:readDB().users[userId]?.balance,
    demo: !useReal,
    message: useReal
      ? "Đã gửi job AI thật."
      : "Đã tạo job demo để test lịch sử. Chưa cấu hình API key nên không trừ Coin."
  });
});

// ── List user's jobs ─────────────────────────────────────────────────────────
router.get("/user/:userId", async (req, res) => {
  if (!canAccessUser(req, req.params.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem lịch sử này." });
  const db   = readDB();
  if (!db.jobs) return res.json({ jobs: [] });
  const limit = Math.max(10, Math.min(100, Number(req.query.limit || 50) || 50));
  const mine = db.jobs
    .filter(j => j.userId === req.params.userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, limit);
  const jobs = [];
  for (const j of mine) jobs.push(withQueueMeta(db, await advanceJob(db, j)));
  res.json({ jobs, syncSource: "server", serverTime: new Date().toISOString() });
});

// ── Retry a failed AI job ───────────────────────────────────────────────────
// Replays the original user-owned request through the normal POST / handler so
// pricing, quota checks, provider validation, coin charging and refunds remain
// centralized in one code path.
router.post("/:jobId/retry", (req, res, next) => {
  const db = readDB();
  if (!db.jobs) return res.status(404).json({ success: false, error: "Không tìm thấy công việc." });
  const old = db.jobs.find(j => j.id === req.params.jobId);
  if (!old) return res.status(404).json({ success: false, error: "Không tìm thấy công việc." });
  if (!canAccessUser(req, old.userId)) return res.status(403).json({ success: false, error: "Không có quyền thử lại công việc này." });
  if (old.status !== "failed") return res.status(400).json({ success: false, error: "Chỉ có thể thử lại công việc đã thất bại." });
  if (old.engine !== "real" || !old.provider || !old.model) return res.status(400).json({ success: false, error: "Công việc cũ không còn đủ cấu hình để thử lại." });

  req.body = {
    userId: old.userId,
    modelTitle: old.modelTitle,
    modelType: old.modelType,
    duration: old.duration,
    provider: old.provider,
    model: old.model,
    prompt: old.prompt || null,
    quality: old.quality || null, ratio: old.ratio || null, size: old.size || null,
    images: Array.isArray(old.inputImages) ? old.inputImages.slice(0, 4) : [],
    projectId: old.projectId || null,
    workspaceId: old.workspaceId || null
  };
  req.url = "/";
  return router.handle(req, res, next);
});

// ── Single job (live progress) ───────────────────────────────────────────────
router.get("/:jobId", async (req, res) => {
  const db  = readDB();
  if (!db.jobs) return res.status(404).json({ success: false, error: "Not found" });
  const job = db.jobs.find(j => j.id === req.params.jobId);
  if (!job)    return res.status(404).json({ success: false, error: "Not found" });
  if (!canAccessUser(req, job.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem job này." });
  const live = await advanceJob(db, job);
  res.json({ success: true, job: withQueueMeta(db, live), serverTime: new Date().toISOString() });
});


// ── Cross-device realtime stream (SSE) ──────────────────────────────────────
router.get("/user/:userId/stream", async (req, res) => {
  if (!canAccessUser(req, req.params.userId)) return res.status(403).end();
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders && res.flushHeaders();
  let closed = false, sending = false; req.on("close", () => { closed = true; });
  const send = async () => {
    if (closed || sending) return;
    sending = true;
    try {
    const db = readDB();
    const mine = (db.jobs || []).filter(j => j.userId === req.params.userId).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
    const jobs=[]; for (const j of mine.slice(0,80)) jobs.push(withQueueMeta(db, await advanceJob(db,j)));
    if (!closed) res.write(`event: jobs\ndata: ${JSON.stringify({jobs,serverTime:new Date().toISOString()})}\n\n`);
    } finally { sending = false; }
  };
  try { await send(); } catch (_) {} if (closed) return; const timer=setInterval(()=>send().catch(()=>{}),3000);
  const ping=setInterval(()=>{ if(!closed) res.write(": ping\n\n"); },15000);
  req.on("close",()=>{clearInterval(timer);clearInterval(ping);});
});

// ── Usage / Coin dashboard ───────────────────────────────────────────────────
router.get("/user/:userId/dashboard", (req, res) => {
  if (!canAccessUser(req, req.params.userId)) return res.status(403).json({success:false,error:"Không có quyền xem dashboard này."});
  const db=readDB(), uid=req.params.userId, user=getUser(db,uid);
  const rows=(db.coinLedger||[]).filter(x=>x.userId===uid);
  const jobs=(db.jobs||[]).filter(x=>x.userId===uid);
  const startDay=new Date(); startDay.setHours(0,0,0,0);
  const startMonth=new Date(startDay.getFullYear(),startDay.getMonth(),1);
  const spentSince=(t)=>Math.abs(rows.filter(x=>x.delta<0 && new Date(x.createdAt)>=t).reduce((a,x)=>a+Number(x.delta||0),0));
  const byFeature={}; rows.filter(x=>x.delta<0).forEach(x=>{const k=x.feature||"other";byFeature[k]=(byFeature[k]||0)+Math.abs(Number(x.delta||0));});
  const status={queued:0,processing:0,done:0,failed:0}; jobs.forEach(j=>{const k=statusOfServer(j.status);status[k]=(status[k]||0)+1;});
  res.json({success:true,balance:Number(user.balance||0),spentToday:spentSince(startDay),spentMonth:spentSince(startMonth),jobsTotal:jobs.length,status,byFeature,serverTime:new Date().toISOString()});
});
function statusOfServer(v){ const s=String(v||"queued").toLowerCase(); if(["processing","running","pending"].includes(s))return"processing"; if(["done","completed","success"].includes(s))return"done"; if(["failed","error","cancelled"].includes(s))return"failed"; return"queued"; }

// ── Cancel a queued job ──────────────────────────────────────────────────────
router.post("/:jobId/cancel", (req, res) => {
  const db  = readDB();
  if (!db.jobs) return res.status(404).json({ success: false, error: "Not found" });
  const job = db.jobs.find(j => j.id === req.params.jobId);
  if (!job)    return res.status(404).json({ success: false, error: "Not found" });
  if (!canAccessUser(req, job.userId)) return res.status(403).json({ success: false, error: "Không có quyền hủy job này." });
  if (job.status !== "queued") {
    return res.status(400).json({ success: false, error: "Chỉ có thể hủy job đang xếp hàng" });
  }

  // Refund coins: demo jobs không bị trừ Coin nên không cộng nhầm.
  const user = getUser(db, job.userId);
  const refund = Number(job.chargedCoins || 0);
  const refunded = refund > 0 ? coinLedger.refundCoin(db, { userId: job.userId, amount: refund, feature: "ai", type: "refund", sourceId: job.id, title: "Hoàn Coin AI job", note: "Hủy bởi người dùng" }) : { ok: true, applied: false, newBalance: user.balance };
  job.status = "failed";
  job.adminNote = "Hủy bởi người dùng";
  job.refunded = refund > 0 && refunded.ok;
  job.completedAt = new Date().toISOString();
  writeDB(db);
  res.json({ success: true, refunded: refunded.applied ? refund : 0, newBalance: refunded.newBalance });
});

// ── ADMIN: list all jobs ─────────────────────────────────────────────────────
router.get("/admin/all", requireAdmin, async (req, res) => {
  const db     = readDB();
  if (!db.jobs) return res.json({ jobs: [] });
  const status = req.query.status;
  let   list   = db.jobs;
  if (status) list = list.filter(j => j.status === status);
  list = list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const jobs = [];
  for (const j of list) jobs.push(await advanceJob(db, j));
  // Attach user info
  const enriched = jobs.map(j => ({
    ...j,
    user: db.users[j.userId]
      ? { name: db.users[j.userId].name, email: db.users[j.userId].email, avatar: db.users[j.userId].avatar }
      : { name: j.userId, email: "", avatar: "" }
  }));
  res.json({ jobs: enriched });
});

// ── ADMIN: add note / force-fail ─────────────────────────────────────────────
router.post("/:jobId/admin-note", requireAdmin, requireAdminRole, (req, res) => {
  const db  = readDB();
  if (!db.jobs) return res.status(404).json({ success: false });
  const job = db.jobs.find(j => j.id === req.params.jobId);
  if (!job)    return res.status(404).json({ success: false, error: "Not found" });
  if (req.body.note    !== undefined) job.adminNote = req.body.note;
  if (req.body.status  !== undefined && ["done","failed"].includes(req.body.status)) {
    job.status = req.body.status;
    if (job.status === "done") {
      job.progress    = 100;
      job.completedAt = new Date().toISOString();
      job.outputUrl   = job.outputUrl || null;
    } else if (job.status === "failed") {
      const refund = Number(job.chargedCoins || 0);
      const refunded = refund > 0 ? coinLedger.refundCoin(db, { userId: job.userId, amount: refund, feature: "ai", type: "refund", sourceId: job.id, title: "Hoàn Coin AI job", note: job.adminNote || "Admin đánh dấu thất bại" }) : { ok: true };
      job.refunded = refund > 0 && refunded.ok;
      job.completedAt = new Date().toISOString();
    }
  }
  writeDB(db);
  res.json({ success: true, job });
});

module.exports = router;
