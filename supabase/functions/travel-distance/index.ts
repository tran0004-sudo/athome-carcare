// 집앞세차-앳홈 카케어 | 방문 주소 → 기준점까지 거리(km) 계산
//
// 예약 화면에서 손님이 주소를 고르면 이 함수가 거리(km)만 돌려줍니다.
// 출장비 금액은 여기서 정하지 않고 prices.js 의 요금 규칙(10km 기본 + 5km마다 5,000원)이 정합니다.
//
// 배포:  supabase functions deploy travel-distance --no-verify-jwt
//        (앱이 쓰는 publishable 키는 JWT 가 아니라서 JWT 확인은 끕니다. 대신 아래 두 가지로 막습니다)
//          1) 허용한 사이트(ALLOWED_ORIGINS)에서 온 요청만 응답
//          2) 같은 IP 에서 1분에 12번까지만 계산
//
// 필요한 값 (Supabase 대시보드 → Edge Functions → Secrets):
//   KAKAO_REST_API_KEY      ← 카카오 디벨로퍼스 REST API 키 (채팅·코드·저장소에 넣지 마세요)
//   TRAVEL_ORIGIN_ADDRESS   ← 출장비 기준점 주소 (없으면 "대구 시지3차 서한이다음")
// 선택:
//   TRAVEL_ROAD_FACTOR      ← 직선거리에 곱할 도로 보정값 (기본 1.3)
//   USE_KAKAO_DIRECTIONS    ← "true" 면 카카오모빌리티 길찾기(실제 도로거리)를 먼저 시도.
//                              ※ 이 API 는 사용 권한 신청이 필요하고, 영업용은 제휴 계약이 필요할 수 있어요.
//   ALLOWED_ORIGINS         ← 쉼표로 구분 (기본 https://athomecarcare.kr,https://www.athomecarcare.kr)

const KAKAO_KEY = Deno.env.get("KAKAO_REST_API_KEY") ?? "";
const ORIGIN_ADDRESS = Deno.env.get("TRAVEL_ORIGIN_ADDRESS") ?? "대구 시지3차 서한이다음";
const ROAD_FACTOR = Number(Deno.env.get("TRAVEL_ROAD_FACTOR") ?? "1.3") || 1.3;
const USE_DIRECTIONS = (Deno.env.get("USE_KAKAO_DIRECTIONS") ?? "").toLowerCase() === "true";
const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://athomecarcare.kr,https://www.athomecarcare.kr")
  .split(",").map((s) => s.trim()).filter(Boolean);

type Point = { x: number; y: number }; // x=경도, y=위도

let originCache: Point | null = null;
const hits = new Map<string, number[]>();

function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization",
  };
  if (origin && ALLOWED.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function limited(ip: string): boolean {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 2000) hits.clear();
  return list.length > 12;
}

async function kakaoGet(url: string): Promise<any> {
  const r = await fetch(url, { headers: { Authorization: `KakaoAK ${KAKAO_KEY}` } });
  if (!r.ok) throw new Error(`kakao ${r.status}`);
  return r.json();
}

async function geocode(address: string, nameFirst = false): Promise<Point | null> {
  // 아파트·건물 이름은 장소 검색이 더 정확해서, 기준점은 장소 검색을 먼저 시도합니다.
  const byAddress = async () =>
    (await kakaoGet(`https://dapi.kakao.com/v2/local/search/address.json?size=1&query=${encodeURIComponent(address)}`))?.documents?.[0];
  const byKeyword = async () =>
    (await kakaoGet(`https://dapi.kakao.com/v2/local/search/keyword.json?size=1&query=${encodeURIComponent(address)}`))?.documents?.[0];
  const d = nameFirst ? ((await byKeyword()) ?? (await byAddress())) : ((await byAddress()) ?? (await byKeyword()));
  if (!d) return null;
  const x = Number(d.x), y = Number(d.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function straightKm(a: Point, b: Point): number {
  const R = 6371, rad = (v: number) => (v * Math.PI) / 180;
  const dLat = rad(b.y - a.y), dLng = rad(b.x - a.x);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.y)) * Math.cos(rad(b.y)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function roadKm(a: Point, b: Point): Promise<number | null> {
  try {
    const q = `origin=${a.x},${a.y}&destination=${b.x},${b.y}&priority=DISTANCE`;
    const j = await kakaoGet(`https://apis-navi.kakaomobility.com/v1/directions?${q}`);
    const route = j?.routes?.[0];
    if (route?.result_code === 0 && Number(route.summary?.distance) > 0) return Number(route.summary.distance) / 1000;
  } catch (_e) { /* 권한이 없거나 실패하면 직선거리 보정으로 넘어갑니다 */ }
  return null;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { ok: false, reason: "method" });
  if (!origin || !ALLOWED.includes(origin)) return reply(403, { ok: false, reason: "origin" });
  if (!KAKAO_KEY) return reply(200, { ok: false, reason: "not_configured" });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (limited(ip)) return reply(429, { ok: false, reason: "too_many" });

  let address = "";
  try {
    const body = await req.json();
    address = String(body?.address ?? "").trim();
  } catch (_e) { /* 아래에서 걸러집니다 */ }
  if (address.length < 4 || address.length > 200) return reply(400, { ok: false, reason: "bad_address" });

  try {
    originCache ??= await geocode(ORIGIN_ADDRESS, true);
    if (!originCache) return reply(200, { ok: false, reason: "origin_not_found" });
    const dest = await geocode(address);
    if (!dest) return reply(200, { ok: false, reason: "not_found" });

    let km = USE_DIRECTIONS ? await roadKm(originCache, dest) : null;
    const method = km != null ? "road" : "estimate";
    if (km == null) km = straightKm(originCache, dest) * ROAD_FACTOR;
    return reply(200, { ok: true, km: Math.round(km * 10) / 10, method });
  } catch (_e) {
    return reply(200, { ok: false, reason: "upstream" });
  }
});
