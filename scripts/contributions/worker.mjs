const MAX_FILES = 5;
const MAX_FILES_BYTES = 15 * 1024 * 1024;
const MAX_BODY_BYTES = MAX_FILES_BYTES + 65536;
const fieldLimits = { program_name: 500, program_date: 200, archival_source: 4000, name: 200, email: 254 };

export function fileType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value)) return "image/png";
  const start = new TextDecoder().decode(bytes.slice(0, 12));
  if (start.startsWith("RIFF") && start.slice(8,12) === "WEBP") return "image/webp";
  if (start.startsWith("%PDF-")) return "application/pdf";
  return null;
}
function base64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
async function boundedBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return new Blob(chunks);
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim());
    if (!origin || !allowed.includes(origin)) return new Response(null, {status:403});
    const headers = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin","Cache-Control":"no-store"};
    const reply = (status, error) => Response.json(error ? {ok:false,error} : {ok:true}, {status,headers});
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (request.method !== "POST") return reply(405,"Use the contribution form to send a program.");
    if (!env.TURNSTILE_SECRET_KEY || !env.CONTRIBUTION_MAILER_SECRET || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.CONTRIBUTION_MAILER_URL || "")) return reply(503,"Submissions are temporarily unavailable. Please email concertsdatabase@gmail.com.");
    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.startsWith("multipart/form-data;")) return reply(415,"Please submit the form with images or a PDF.");
    if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) return reply(413,"Files must total no more than 15 MB.");
    try {
      const body = await boundedBody(request);
      if (!body) return reply(413,"Files must total no more than 15 MB.");
      const form = await new Response(body,{headers:{"Content-Type":contentType}}).formData();
      const payload = {};
      for (const [key, limit] of Object.entries(fieldLimits)) {
        const value = form.get(key);
        if (typeof value !== "string" || !value.trim() || value.trim().length > limit) return reply(400,"Please complete all required fields.");
        payload[key] = value.trim();
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email) || /[\r\n]/.test(payload.email)) return reply(400,"Enter a valid email address.");
      const id = form.get("submission_id");
      if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return reply(400,"Close and reopen the form, then try again.");
      payload.submission_id = id;
      const sourceUrl = form.get("source_url");
      payload.source_url = typeof sourceUrl === "string" ? sourceUrl.trim() : "";
      if (payload.source_url) {
        let url;
        try { url = new URL(payload.source_url); } catch { return reply(400,"Enter an http or https program URL."); }
        if (payload.source_url.length > 2000 || !["http:","https:"].includes(url.protocol) || url.username || url.password) return reply(400,"Enter an http or https program URL.");
      }
      const token = form.get("cf-turnstile-response");
      if (typeof token !== "string" || !token || token.length > 2048) return reply(400,"Please complete verification.");
      const files = form.getAll("files");
      if (!files.length || files.length > MAX_FILES || files.some(file => typeof file === "string" || !file.size) || files.reduce((sum,file) => sum + file.size,0) > MAX_FILES_BYTES) return reply(400,"Choose 1–5 files, no more than 15 MB in total.");
      const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}),signal:AbortSignal.timeout(7000)});
      if (!verification.ok) return reply(502,"Verification is unavailable. Please try again.");
      const result = await verification.json();
      if (!result.success || result.action !== "concert-contribution" || result.hostname !== new URL(origin).hostname) return reply(400,"Verification expired or failed. Please try again.");
      payload.files = [];
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const type = fileType(bytes);
        if (!type) return reply(400,"Please use JPG, PNG, WebP, or PDF files.");
        const extensions = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf"};
        const name = file.name.replace(/\.[^.]*$/u,"").replace(/[^\p{L}\p{N}_. -]/gu,"_").slice(0,150) || "program";
        payload.files.push({name:`${name}.${extensions[type]}`,type,data:base64(bytes)});
      }
      const text = JSON.stringify(payload);
      const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(env.CONTRIBUTION_MAILER_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
      const signature = [...new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(text)))].map(byte=>byte.toString(16).padStart(2,"0")).join("");
      const response = await fetch(env.CONTRIBUTION_MAILER_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({payload:text,signature}),signal:AbortSignal.timeout(60000)});
      if (!response.ok || (await response.json()).ok !== true) return reply(502,"Your program could not be sent. Please try again, or email concertsdatabase@gmail.com.");
      return reply(200);
    } catch { return reply(502,"Your program could not be sent. Please try again, or email concertsdatabase@gmail.com."); }
  }
};
