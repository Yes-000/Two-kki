import test from 'node:test';
import assert from 'node:assert/strict';
import { createMfdsFoodDatabase } from '../src/services.ts';

const mockBody = { header:{resultCode:'00'}, body:{ totalCount:1, items:[{
  FOOD_CD:'D123', FOOD_NM_KR:'김치찌개', DB_GRP_NM:'음식', FOOD_CAT1_NM:'국·찌개',
  SERVING_SIZE:'100g', Z10500:'400.000g',
  AMT_NUM1:'61.00', AMT_NUM3:'3.75', AMT_NUM4:'3.75', AMT_NUM6:'3.00', AMT_NUM13:'450.00',
}]}};

test('키 없으면 로컬 폴백', async () => {
  const db = createMfdsFoodDatabase(undefined);
  const r = await db.search('김치찌개');
  assert.equal(r.source, 'local');
  assert.ok(r.items.length > 0);
});

test('키 있으면 식약처 변환 + 캐시', async () => {
  let calls = 0;
  const fakeFetch = async () => { calls++; return { ok:true, json: async () => mockBody }; };
  const db = createMfdsFoodDatabase('test-key', fakeFetch as any);
  const r1 = await db.search('김치 찌개');
  assert.equal(r1.source, 'mfds');
  assert.equal(r1.items[0].kcal, 244);
  assert.equal(r1.items[0].sodiumMg, 1800);
  const r2 = await db.search('김치찌개');
  assert.equal(calls, 1);
  assert.equal(r2.items[0].kcal, 244);
});

test('호출 실패하면 로컬 폴백 + 안내', async () => {
  const fakeFetch = async () => { throw new Error('network'); };
  const db = createMfdsFoodDatabase('test-key', fakeFetch as any);
  const r = await db.search('김치찌개');
  assert.equal(r.source, 'local');
  assert.ok(r.notice?.includes('연결하지 못해'));
  assert.ok(r.items.length > 0);
});

test('키 없고 프록시 있으면 프록시로 검색, 키는 안 보냄', async () => {
  let seenUrl = '';
  const fakeFetch = async (url: string) => { seenUrl = url; return { ok:true, json: async () => mockBody }; };
  const db = createMfdsFoodDatabase(undefined, fakeFetch as any, { proxyUrl: '/api/mfds' });
  const r = await db.search('김치 찌개');
  assert.equal(r.source, 'mfds');
  assert.equal(r.items[0].kcal, 244);
  assert.ok(seenUrl.startsWith('/api/mfds?'));
  assert.ok(!seenUrl.includes('serviceKey'));
});

test('프록시 실패하면 로컬 폴백 + 안내', async () => {
  const fakeFetch = async () => ({ ok:false, status:503, json: async () => ({}) });
  const db = createMfdsFoodDatabase(undefined, fakeFetch as any, { proxyUrl: '/api/mfds' });
  const r = await db.search('김치찌개');
  assert.equal(r.source, 'local');
  assert.ok(r.notice?.includes('연결하지 못해'));
});

test('키도 프록시도 없으면 로컬만', async () => {
  let calls = 0;
  const fakeFetch = async () => { calls++; return { ok:true, json: async () => mockBody }; };
  const db = createMfdsFoodDatabase(undefined, fakeFetch as any, { proxyUrl: null });
  const r = await db.search('김치찌개');
  assert.equal(r.source, 'local');
  assert.equal(calls, 0);
});
