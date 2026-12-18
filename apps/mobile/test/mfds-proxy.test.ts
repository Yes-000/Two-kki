import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error _worker.js는 타입 선언이 없는 Pages 고급 모드 파일이다.
import worker from '../public/_worker.js';

const upstreamBody = JSON.stringify({ header: { resultCode: '00' }, body: { items: [] } });

function stubFetch(handler: (url: string) => Response) {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

test('프록시: env 키로 고정 엔드포인트만 호출하고 응답에 키 없음', async () => {
  const { calls, restore } = stubFetch(
    () => new Response(upstreamBody, { status: 200 }),
  );
  try {
    const res = await worker.fetch(
      new Request('https://two-kki.pages.dev/api/mfds?FOOD_NM_KR=' + encodeURIComponent('김치찌개') + '&serviceKey=hacked&pageNo=99'),
      { MFDS_API_KEY: 'secret-key', ASSETS: { fetch: async () => new Response('asset') } },
    );
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes('secret-key'));
    assert.equal(calls.length, 1);
    const upstream = new URL(calls[0]);
    assert.equal(upstream.origin + upstream.pathname,
      'https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03');
    assert.equal(upstream.searchParams.get('serviceKey'), 'secret-key');
    assert.equal(upstream.searchParams.get('pageNo'), '1');
    assert.equal(upstream.searchParams.get('numOfRows'), '30');
    assert.equal(upstream.searchParams.get('FOOD_NM_KR'), '김치찌개');
  } finally {
    restore();
  }
});

test('프록시: 키 없으면 503, 검색어 없거나 길면 400, POST는 405', async () => {
  const env = { ASSETS: { fetch: async () => new Response('asset') } };
  const noKey = await worker.fetch(
    new Request('https://x.dev/api/mfds?FOOD_NM_KR=a'), env);
  assert.equal(noKey.status, 503);

  const withKey = { ...env, MFDS_API_KEY: 'k' };
  const empty = await worker.fetch(new Request('https://x.dev/api/mfds'), withKey);
  assert.equal(empty.status, 400);
  const long = await worker.fetch(
    new Request('https://x.dev/api/mfds?FOOD_NM_KR=' + 'a'.repeat(51)), withKey);
  assert.equal(long.status, 400);
  const post = await worker.fetch(
    new Request('https://x.dev/api/mfds?FOOD_NM_KR=a', { method: 'POST' }), withKey);
  assert.equal(post.status, 405);
});

test('프록시: 다른 경로는 정적 자산으로 넘김', async () => {
  let assetCalled = false;
  const res = await worker.fetch(new Request('https://x.dev/index.html'), {
    MFDS_API_KEY: 'k',
    ASSETS: { fetch: async () => { assetCalled = true; return new Response('asset'); } },
  });
  assert.equal(assetCalled, true);
  assert.equal(await res.text(), 'asset');
});

test('프록시: 업스트림 실패는 502', async () => {
  const { restore } = stubFetch(() => new Response('err', { status: 500 }));
  try {
    const res = await worker.fetch(
      new Request('https://x.dev/api/mfds?FOOD_NM_KR=a'),
      { MFDS_API_KEY: 'k', ASSETS: { fetch: async () => new Response('asset') } },
    );
    assert.equal(res.status, 502);
  } finally {
    restore();
  }
});
