/**
 * Cloudflare Pages 고급 모드 프록시.
 *
 * 식약처 인증키를 공개 웹 번들에 넣지 않기 위해, 브라우저는 같은
 * 오리진의 /api/mfds만 호출하고 이 워커가 서버 환경변수
 * MFDS_API_KEY로 식약처 API를 대신 호출한다.
 *
 * 보안 원칙:
 * - 허용 경로는 /api/mfds 하나, 메서드는 GET만.
 * - 업스트림 주소는 코드에 고정한다(SSRF 방지). 사용자가 준 값은
 *   FOOD_NM_KR 검색어 하나뿐이고 길이·제어문자를 검증한다.
 * - pageNo/numOfRows/type은 고정값이라 쿼리로 바꿀 수 없다.
 * - 인증키는 env.MFDS_API_KEY에서만 읽고 응답에 포함하지 않는다.
 * - 그 외 경로는 정적 자산(env.ASSETS)으로 넘긴다. _routes.json이
 *   /api/mfds만 워커로 보내므로 보통은 여기까지 오지 않는다.
 */

const MFDS_ENDPOINT =
  'https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03';
const MAX_KEYWORD_LENGTH = 50;

function jsonError(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/mfds') {
      return env.ASSETS.fetch(request);
    }
    if (request.method !== 'GET') {
      return jsonError(405, 'GET만 허용해요.');
    }
    const keyword = (url.searchParams.get('FOOD_NM_KR') ?? '').trim();
    if (
      keyword.length === 0 ||
      keyword.length > MAX_KEYWORD_LENGTH ||
      /[\u0000-\u001f\u007f]/.test(keyword)
    ) {
      return jsonError(400, '검색어가 올바르지 않아요.');
    }
    const apiKey = env.MFDS_API_KEY;
    if (!apiKey) {
      return jsonError(503, '식약처 인증키가 서버에 설정되지 않았어요.');
    }
    // 포털이 주는 Encoding 키를 그대로 넣어도, Decoding 키를 넣어도 되게 한다.
    let key = apiKey;
    try {
      key = decodeURIComponent(apiKey);
    } catch {
      /* 원본 사용 */
    }
    const params = new URLSearchParams({
      serviceKey: key,
      pageNo: '1',
      numOfRows: '30',
      type: 'json',
      FOOD_NM_KR: keyword,
    });
    let upstream;
    try {
      upstream = await fetch(`${MFDS_ENDPOINT}?${params.toString()}`, {
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      return jsonError(502, '식약처 DB에 연결하지 못했어요.');
    }
    if (!upstream.ok) {
      return jsonError(502, `식약처 DB 응답 오류 (${upstream.status})`);
    }
    const body = await upstream.text();
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        // 같은 검색어는 하루 캐시해 무료 한도(일 10,000회)를 아낀다.
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      },
    });
  },
};
