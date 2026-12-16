/**
 * 라우팅 핸들러. HTTP 서버(server.ts)와 분리해 두어 테스트에서
 * 임의 포트 서버에 그대로 붙일 수 있다.
 *
 *   const server = createServer(createApp(new InMemoryStore()));
 *
 * 모든 응답은 JSON이며, 에러는 { error: "한글 메시지" } 형태다.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Store } from "./store.ts";

/** 요청 본문 상한. 스냅샷이 커져도 이 이상은 받지 않는다. */
const MAX_BODY_BYTES = 1024 * 1024; // 1MB

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendError(
  res: ServerResponse,
  status: number,
  message: string,
): void {
  sendJson(res, status, { error: message });
}

/** 본문을 읽어 JSON으로 파싱한다. 실패하면 null. */
async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    total += buffer.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error("본문이 너무 큽니다.");
    }
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString("utf-8");
  if (text.trim() === "") return null;
  return JSON.parse(text) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 이메일/비밀번호 검증. 문제가 있으면 한글 에러 메시지를,
 * 통과하면 정규화된 값을 반환한다.
 */
function parseCredentials(
  body: unknown,
): { email: string; password: string } | { error: string } {
  if (!isRecord(body)) {
    return { error: "요청 본문이 올바르지 않습니다." };
  }
  const { email, password } = body;
  if (typeof email !== "string" || !EMAIL_PATTERN.test(email.trim())) {
    return { error: "올바른 이메일 주소를 입력해 주세요." };
  }
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.`,
    };
  }
  return { email: email.trim().toLowerCase(), password };
}

/** Authorization: Bearer <토큰> 에서 사용자 id를 찾는다. 없으면 null. */
async function authenticate(
  req: IncomingMessage,
  store: Store,
): Promise<string | null> {
  const header = req.headers.authorization;
  if (header === undefined || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  if (token === "") return null;
  return store.findUserIdByToken(token);
}

export function createApp(
  store: Store,
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    handle(req, res, store).catch((error: unknown) => {
      // 본문 크기 초과 등 클라이언트 잘못은 400, 그 외는 500.
      if (error instanceof Error && error.message === "본문이 너무 큽니다.") {
        sendError(res, 413, "요청 본문이 너무 큽니다.");
        return;
      }
      console.error("요청 처리 중 오류:", error);
      if (!res.headersSent) {
        sendError(res, 500, "서버 오류가 발생했습니다.");
      } else {
        res.end();
      }
    });
  };
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  store: Store,
): Promise<void> {
  const method = req.method ?? "GET";
  const path = new URL(req.url ?? "/", "http://localhost").pathname;

  // --- 헬스 체크 -----------------------------------------------------------
  if (method === "GET" && path === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  // --- 회원가입 ------------------------------------------------------------
  if (method === "POST" && path === "/auth/signup") {
    const body = await readJsonBodySafe(req, res);
    if (body === undefined) return; // 파싱 실패 응답은 이미 보냈다.
    const credentials = parseCredentials(body);
    if ("error" in credentials) {
      sendError(res, 400, credentials.error);
      return;
    }
    const user = await store.createUser(
      credentials.email,
      credentials.password,
    );
    if (user === null) {
      sendError(res, 409, "이미 가입된 이메일입니다.");
      return;
    }
    const token = await store.createSession(user.id);
    sendJson(res, 201, { token, userId: user.id });
    return;
  }

  // --- 로그인 --------------------------------------------------------------
  if (method === "POST" && path === "/auth/login") {
    const body = await readJsonBodySafe(req, res);
    if (body === undefined) return; // 파싱 실패 응답은 이미 보냈다.
    const credentials = parseCredentials(body);
    if ("error" in credentials) {
      sendError(res, 400, credentials.error);
      return;
    }
    const user = await store.findUserByEmail(credentials.email);
    // 이메일 존재 여부를 노출하지 않기 위해 실패 메시지는 하나로 통일한다.
    if (
      user === null ||
      !(await store.verifyPassword(user, credentials.password))
    ) {
      sendError(res, 401, "이메일 또는 비밀번호가 올바르지 않습니다.");
      return;
    }
    const token = await store.createSession(user.id);
    sendJson(res, 200, { token, userId: user.id });
    return;
  }

  // --- 동기화 조회 ---------------------------------------------------------
  if (method === "GET" && path === "/sync") {
    const userId = await authenticate(req, store);
    if (userId === null) {
      sendError(res, 401, "로그인이 필요합니다.");
      return;
    }
    const record = await store.getSync(userId);
    if (record === null) {
      sendJson(res, 200, { snapshot: null, updatedAt: null });
      return;
    }
    sendJson(res, 200, {
      snapshot: record.snapshot,
      updatedAt: record.updatedAt,
    });
    return;
  }

  // --- 동기화 저장 (낙관적 동시성) -----------------------------------------
  if (method === "PUT" && path === "/sync") {
    const userId = await authenticate(req, store);
    if (userId === null) {
      sendError(res, 401, "로그인이 필요합니다.");
      return;
    }
    const body = await readJsonBodySafe(req, res);
    if (body === undefined) return; // 파싱 실패 응답은 이미 보냈다.
    if (!isRecord(body) || !("snapshot" in body)) {
      sendError(res, 400, "snapshot이 필요합니다.");
      return;
    }
    const { snapshot, updatedAt } = body;
    if (
      typeof updatedAt !== "string" ||
      Number.isNaN(Date.parse(updatedAt))
    ) {
      sendError(res, 400, "updatedAt은 ISO 8601 날짜 문자열이어야 합니다.");
      return;
    }
    const result = await store.putSync(userId, { snapshot, updatedAt });
    if (!result.ok) {
      // 서버에 더 새로운 값이 있다. 클라이언트가 병합할 수 있게 서버 값을 돌려준다.
      sendJson(res, 409, {
        error: "서버에 더 새로운 데이터가 있습니다.",
        snapshot: result.current.snapshot,
        updatedAt: result.current.updatedAt,
      });
      return;
    }
    sendJson(res, 200, { ok: true, updatedAt });
    return;
  }

  // --- 계정 삭제 (탈퇴 시 파기) --------------------------------------------
  if (method === "DELETE" && path === "/account") {
    const userId = await authenticate(req, store);
    if (userId === null) {
      sendError(res, 401, "로그인이 필요합니다.");
      return;
    }
    await store.deleteAccount(userId);
    res.writeHead(204);
    res.end();
    return;
  }

  sendError(res, 404, "찾을 수 없는 경로입니다.");
}

/**
 * JSON 본문 파싱. 파싱에 실패하면 400 응답을 보내고 undefined를 반환한다.
 * 호출 쪽은 undefined면 이미 응답을 보낸 것으로 보고 바로 return 해야 한다.
 * (본문이 비어 있으면 null — 검증 단계에서 걸러진다.)
 */
async function readJsonBodySafe(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<unknown> {
  try {
    return await readJsonBody(req);
  } catch (error) {
    if (error instanceof Error && error.message === "본문이 너무 큽니다.") {
      throw error; // 413 처리는 createApp의 catch가 맡는다.
    }
    sendError(res, 400, "요청 본문이 올바른 JSON이 아닙니다.");
    return undefined;
  }
}
