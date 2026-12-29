// FX Sentinel — 환율 프록시 (Cloudflare Worker)
// ─────────────────────────────────────────────────────────────
// 데모가 쓰는 엔드포인트는 GET /rates 하나다(무료·무키 환율 API 를 KRW 페어로 변환).
//
// POST /advisor(LLM 브리핑)는 2026-12-29 에 없앴다. 데모는 AI_EXTERNAL_CALL_ENABLED=false 라
// 부르지 않는데, 인증·한도 없이 공개돼 있어 누구나 Workers AI 사용량을 태울 수 있었다.
// 지금은 410 만 돌려주고 AI 를 부르지 않는다. Workers AI 바인딩(AI)도 필요 없다.
//
// 엔드포인트:  GET /rates (환율)  ·  GET / (헬스체크)

// CORS 허용 출처. 운영 배포는 Worker 환경변수 ALLOW_ORIGINS 에 쉼표로 나열한다.
//   예) ALLOW_ORIGINS="https://<your-site>,https://<user>.github.io"
// 설정하면 요청 Origin 이 목록에 있을 때만 그 Origin 을 되돌려준다(에코). 없으면 차단.
// 미설정이면 "*" — 데모를 file:// 로 열면 Origin 이 "null" 이라 allowlist 로는 시세
// 프록시가 죽는다. 데모 이식성 우선이라 기본값은 열어두되, 운영은 env 한 줄로 잠근다.
const DEFAULT_ALLOW_ORIGIN = "*";

function allowedOrigin(request, env) {
  const list = ((env && env.ALLOW_ORIGINS) || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!list.length) return DEFAULT_ALLOW_ORIGIN;
  const origin = request.headers.get("Origin");
  return list.indexOf(origin) >= 0 ? origin : null;  // null = 헤더 미부여 → 브라우저가 차단
}

export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request, env);
    if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }), origin);
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/advisor") {
      return cors(json({ reply: "", error: "gone", message: "AI 브리핑은 더 이상 제공하지 않습니다." }, 410), origin);
    }
    if (request.method === "GET" && url.pathname === "/rates") {
      return cors(await handleRates(), origin);
    }
    // 헬스체크 (version 으로 재배포 여부 확인)
    return cors(json({ ok: true, service: "fx-sentinel-rates", version: "2.0-no-ai", ai: false, features: ["rates", "cors-allowlist"], endpoints: ["GET /rates"] }), origin);
  },
};

// ── 실시간 환율(무료·무키 API 프록시 → KRW 페어) ──────────────────────
// spots = CUR.spot 의미와 동일(원/단위통화, JPY·VND 는 100단위).
async function handleRates() {
  // 1차: open.er-api.com (무료·키없음·CORS)
  try {
    const r = await fetch("https://open.er-api.com/v6/latest/USD", { cf: { cacheTtl: 600, cacheEverything: true } });
    const d = await r.json();
    if (d && d.result === "success" && d.rates && d.rates.KRW) {
      return ratesJson(d.rates, "open.er-api.com", d.time_last_update_utc);
    }
  } catch (e) {}
  // 2차: exchangerate.host
  try {
    const r = await fetch("https://api.exchangerate.host/latest?base=USD&symbols=KRW,EUR,JPY,CNY,VND", { cf: { cacheTtl: 600, cacheEverything: true } });
    const d = await r.json();
    if (d && d.rates && d.rates.KRW) {
      return ratesJson(d.rates, "exchangerate.host", d.date);
    }
  } catch (e) {}
  return json({ ok: false, error: "rate_source_unavailable" }, 200);
}
function ratesJson(rates, source, asof) {
  const K = rates.KRW;
  const spots = {
    USD: round(K, 2),
    EUR: rates.EUR ? round(K / rates.EUR, 2) : null,
    JPY: rates.JPY ? round((K / rates.JPY) * 100, 2) : null,
    CNY: rates.CNY ? round(K / rates.CNY, 3) : null,
    VND: rates.VND ? round((K / rates.VND) * 100, 4) : null,
  };
  return new Response(JSON.stringify({ ok: true, base: "USD", source, asof: String(asof || "").slice(0, 16), spots }), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
const round = (v, n) => Math.round(v * Math.pow(10, n)) / Math.pow(10, n);

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function cors(resp, origin) {
  const r = new Response(resp.body, resp);
  // origin 이 null 이면 ACAO 를 아예 안 붙인다 — 브라우저가 응답을 버린다.
  if (origin) r.headers.set("Access-Control-Allow-Origin", origin);
  r.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  r.headers.set("Access-Control-Allow-Headers", "Content-Type");
  // allowlist 운영 시 Origin 별로 응답이 달라지므로 캐시 오염을 막는다.
  r.headers.set("Vary", "Origin");
  return r;
}
