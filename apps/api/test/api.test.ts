/**
 * API 통합 테스트. 임의 포트(0)에 실제 HTTP 서버를 띄워 검증한다.
 * 실행: node --test test/api.test.ts
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { InMemoryStore } from "../src/store.ts";

let baseUrl = "";
let server: ReturnType<typeof createServer>;

before(async () => {
  server = createServer(createApp(new InMemoryStore()));
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

interface ApiResult {
  status: number;
  body: Record<string, unknown> | null;
}

async function call(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (options.token !== undefined) {
    headers.authorization = `Bearer ${options.token}`;
  }
  let payload: string | undefined;
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(options.body);
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: payload,
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text === "" ? null : (JSON.parse(text) as Record<string, unknown>),
  };
}

const EMAIL = "test@example.com";
const PASSWORD = "password-1234";

test("GET /health는 ok를 반환한다", async () => {
  const result = await call("GET", "/health");
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true });
});

test("회원가입 → 로그인 → 동기화 → 충돌 → 계정 삭제 전체 흐름", async () => {
  // 회원가입
  const signup = await call("POST", "/auth/signup", {
    body: { email: EMAIL, password: PASSWORD },
  });
  assert.equal(signup.status, 201);
  assert.equal(typeof signup.body?.token, "string");
  assert.equal(typeof signup.body?.userId, "string");
  const signupToken = signup.body?.token as string;
  const userId = signup.body?.userId as string;

  // 중복 가입은 409
  const duplicate = await call("POST", "/auth/signup", {
    body: { email: EMAIL, password: PASSWORD },
  });
  assert.equal(duplicate.status, 409);

  // 검증 실패는 400 (짧은 비밀번호, 잘못된 이메일)
  const shortPassword = await call("POST", "/auth/signup", {
    body: { email: "other@example.com", password: "short" },
  });
  assert.equal(shortPassword.status, 400);
  const badEmail = await call("POST", "/auth/signup", {
    body: { email: "이메일아님", password: PASSWORD },
  });
  assert.equal(badEmail.status, 400);

  // 로그인: 틀린 비밀번호는 401, 맞으면 토큰 발급
  const wrongLogin = await call("POST", "/auth/login", {
    body: { email: EMAIL, password: "wrong-password" },
  });
  assert.equal(wrongLogin.status, 401);

  const login = await call("POST", "/auth/login", {
    body: { email: EMAIL, password: PASSWORD },
  });
  assert.equal(login.status, 200);
  assert.equal(login.body?.userId, userId);
  const token = login.body?.token as string;
  assert.equal(typeof token, "string");

  // 인증 없이 /sync 접근하면 401
  const noAuthGet = await call("GET", "/sync");
  assert.equal(noAuthGet.status, 401);
  const noAuthPut = await call("PUT", "/sync", {
    body: { snapshot: {}, updatedAt: "2026-12-16T00:00:00.000Z" },
  });
  assert.equal(noAuthPut.status, 401);
  const badToken = await call("GET", "/sync", { token: "invalid-token" });
  assert.equal(badToken.status, 401);

  // 아직 저장한 게 없으면 snapshot은 null
  const empty = await call("GET", "/sync", { token });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body, { snapshot: null, updatedAt: null });

  // 동기화 저장 후 조회
  const snapshot = {
    meals: [{ name: "김치찌개", kcal: 550 }],
    weightKg: 70.5,
  };
  const saved = await call("PUT", "/sync", {
    token,
    body: { snapshot, updatedAt: "2026-12-16T10:00:00.000Z" },
  });
  assert.equal(saved.status, 200);

  const fetched = await call("GET", "/sync", { token });
  assert.equal(fetched.status, 200);
  assert.deepEqual(fetched.body, {
    snapshot,
    updatedAt: "2026-12-16T10:00:00.000Z",
  });

  // 더 오래된 updatedAt으로 저장하려 하면 409 + 서버 값 반환, 서버 값은 유지
  const stale = await call("PUT", "/sync", {
    token,
    body: {
      snapshot: { meals: [] },
      updatedAt: "2026-12-16T09:00:00.000Z",
    },
  });
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.body?.snapshot, snapshot);
  assert.equal(stale.body?.updatedAt, "2026-12-16T10:00:00.000Z");

  const afterStale = await call("GET", "/sync", { token });
  assert.deepEqual(afterStale.body?.snapshot, snapshot);

  // 더 새로운 값은 정상 저장된다
  const newer = await call("PUT", "/sync", {
    token,
    body: {
      snapshot: { meals: [], weightKg: 70.1 },
      updatedAt: "2026-12-16T11:00:00.000Z",
    },
  });
  assert.equal(newer.status, 200);

  // 계정 삭제: 인증 없으면 401, 있으면 204
  const noAuthDelete = await call("DELETE", "/account");
  assert.equal(noAuthDelete.status, 401);

  const deleted = await call("DELETE", "/account", { token });
  assert.equal(deleted.status, 204);
  assert.equal(deleted.body, null);

  // 삭제 후에는 기존 토큰(가입 때 받은 것 포함)이 모두 무효이고 로그인도 안 된다
  const afterDelete = await call("GET", "/sync", { token });
  assert.equal(afterDelete.status, 401);
  const signupTokenAfterDelete = await call("GET", "/sync", {
    token: signupToken,
  });
  assert.equal(signupTokenAfterDelete.status, 401);

  const loginAfterDelete = await call("POST", "/auth/login", {
    body: { email: EMAIL, password: PASSWORD },
  });
  assert.equal(loginAfterDelete.status, 401);
});
