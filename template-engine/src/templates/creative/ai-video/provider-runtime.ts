export type ProviderKind = 'gemini' | 'pexels';

export interface ProviderRuntimeConfig {
  geminiApiKey?: string;
  geminiModel?: string;
  pexelsApiKey?: string;
  timeoutMs?: number;
}

export interface ProviderHealth {
  provider: ProviderKind;
  configured: boolean;
  detail: string;
}

export interface GeminiTextRequest {
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface PexelsMediaResult {
  id: string;
  kind: 'photo' | 'video';
  width: number;
  height: number;
  durationSec?: number;
  previewUrl: string;
  sourceUrl: string;
  author?: string;
  provider: 'pexels';
}

const withTimeout = async <T>(promiseFactory: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    return await promiseFactory(controller.signal);
  } finally {
    clearTimeout(timer);
  }
};

const mustText = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required`);
  return value.trim();
};

export const providerHealth = (config: ProviderRuntimeConfig): ProviderHealth[] => [
  {provider:'gemini', configured:Boolean(config.geminiApiKey), detail:config.geminiApiKey ? `Gemini ${config.geminiModel ?? 'gemini-2.5-flash'} configured` : 'Missing GEMINI_API_KEY'},
  {provider:'pexels', configured:Boolean(config.pexelsApiKey), detail:config.pexelsApiKey ? 'Pexels configured' : 'Missing PEXELS_API_KEY'},
];

export const generateGeminiText = async (config: ProviderRuntimeConfig, request: GeminiTextRequest): Promise<string> => {
  const key = mustText(config.geminiApiKey, 'GEMINI_API_KEY');
  const model = encodeURIComponent(config.geminiModel ?? 'gemini-2.5-flash');
  const prompt = mustText(request.prompt, 'prompt');
  const body = {
    ...(request.systemInstruction ? {system_instruction:{parts:[{text:request.systemInstruction}]}} : {}),
    contents:[{role:'user',parts:[{text:prompt}]}],
    generationConfig:{
      ...(typeof request.temperature === 'number' ? {temperature:request.temperature} : {}),
      ...(typeof request.maxOutputTokens === 'number' ? {maxOutputTokens:request.maxOutputTokens} : {}),
    },
  };
  const timeoutMs = config.timeoutMs ?? 30000;
  const data = await withTimeout(async (signal) => {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body), signal,
    });
    if (!response.ok) throw new Error(`Gemini HTTP ${response.status}: ${(await response.text()).slice(0,240)}`);
    return response.json() as Promise<any>;
  }, timeoutMs);
  const text = data?.candidates?.[0]?.content?.parts?.map((part:any)=>typeof part?.text==='string'?part.text:'').join('').trim();
  if (!text) throw new Error('Gemini returned no text');
  return text;
};

export const searchPexelsMedia = async (config: ProviderRuntimeConfig, input: {query:string; kind?:'photo'|'video'; orientation?:'portrait'|'landscape'|'square'; perPage?:number}): Promise<PexelsMediaResult[]> => {
  const key = mustText(config.pexelsApiKey, 'PEXELS_API_KEY');
  const query = mustText(input.query, 'query');
  const kind = input.kind ?? 'video';
  const endpoint = kind === 'video' ? 'https://api.pexels.com/videos/search' : 'https://api.pexels.com/v1/search';
  const params = new URLSearchParams({query, per_page:String(Math.max(1,Math.min(20,input.perPage ?? 8)))});
  if (input.orientation) params.set('orientation', input.orientation);
  const data = await withTimeout(async (signal) => {
    const response = await fetch(`${endpoint}?${params.toString()}`, {headers:{Authorization:key},signal});
    if (!response.ok) throw new Error(`Pexels HTTP ${response.status}: ${(await response.text()).slice(0,240)}`);
    return response.json() as Promise<any>;
  }, config.timeoutMs ?? 20000);
  if (kind === 'photo') {
    return (Array.isArray(data?.photos)?data.photos:[]).map((photo:any)=>({
      id:String(photo.id), kind:'photo' as const, width:Number(photo.width)||0, height:Number(photo.height)||0,
      previewUrl:String(photo?.src?.medium ?? photo?.src?.small ?? ''), sourceUrl:String(photo?.src?.large2x ?? photo?.src?.large ?? photo?.src?.original ?? ''),
      author:typeof photo?.photographer==='string'?photo.photographer:undefined, provider:'pexels' as const,
    })).filter((item:PexelsMediaResult)=>Boolean(item.sourceUrl));
  }
  return (Array.isArray(data?.videos)?data.videos:[]).map((video:any)=>{
    const files = Array.isArray(video?.video_files) ? video.video_files.filter((f:any)=>f?.link) : [];
    const best = files.sort((a:any,b:any)=>(Number(b.width)||0)-(Number(a.width)||0))[0];
    return {
      id:String(video.id), kind:'video' as const, width:Number(video.width)||Number(best?.width)||0, height:Number(video.height)||Number(best?.height)||0,
      durationSec:Number(video.duration)||undefined, previewUrl:String(video?.image ?? ''), sourceUrl:String(best?.link ?? ''),
      author:typeof video?.user?.name==='string'?video.user.name:undefined, provider:'pexels' as const,
    };
  }).filter((item:PexelsMediaResult)=>Boolean(item.sourceUrl));
};
