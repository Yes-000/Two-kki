/**
 * 저장소 계층.
 *
 * 지금은 인메모리 구현(InMemoryStore)만 있다. 서버를 재시작하면 모든 데이터가
 * 사라진다 — 로컬 개발·테스트 전용이다.
 *
 * 실서비스로 갈 때는 `Store` 인터페이스를 구현하는 PostgreSQL 구현체로
 * 교체한다. 라우팅(app.ts)은 이 인터페이스에만 의존하므로 교체 시
 * app.ts/server.ts는 손대지 않는다. 그래서 모든 메서드는 비동기(Promise)로
 * 선언해 두었다.
 *
 * 보안 메모:
 * - 비밀번호는 평문으로 저장하지 않는다. 사용자별 솔트 + scrypt 해시만 보관.
 * - 세션 토큰도 원문을 저장하지 않고 SHA-256 해시만 보관한다.
 *   (저장소가 유출돼도 토큰을 그대로 재사용할 수 없게 하기 위함)
 * - 건강정보가 담길 동기화 스냅샷은 민감정보로 취급해야 한다.
 *   저장 암호화·전송 구간 암호화는 실서비스 전 필수다. README 참고.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

/** 동기화 스냅샷 한 건. snapshot 내용은 클라이언트(앱)가 정하는 JSON 값이다. */
export interface SyncRecord {
  snapshot: unknown;
  /** 클라이언트가 보낸 ISO 8601 문자열. 낙관적 동시성 비교 기준. */
  updatedAt: string;
}

export interface UserRecord {
  id: string;
  email: string;
  /** scrypt 해시(hex). 평문 비밀번호는 어디에도 저장하지 않는다. */
  passwordHash: string;
  /** 사용자별 솔트(hex). */
  salt: string;
  createdAt: string;
}

/**
 * 저장소 교체 지점.
 * PostgreSQL 등 실제 DB 구현체는 이 인터페이스를 그대로 구현하면 된다.
 */
export interface Store {
  /** 이메일로 사용자 조회. 없으면 null. */
  findUserByEmail(email: string): Promise<UserRecord | null>;
  /** 새 사용자 생성. 이메일 중복이면 null을 반환한다. */
  createUser(email: string, password: string): Promise<UserRecord | null>;
  /** 비밀번호 검증. 맞으면 true. */
  verifyPassword(user: UserRecord, password: string): Promise<boolean>;
  /** 세션 토큰 발급. 원문 토큰을 반환하고, 저장소에는 해시만 남긴다. */
  createSession(userId: string): Promise<string>;
  /** 토큰으로 사용자 id 조회. 유효하지 않으면 null. */
  findUserIdByToken(token: string): Promise<string | null>;
  /** 사용자의 동기화 스냅샷 조회. 없으면 null. */
  getSync(userId: string): Promise<SyncRecord | null>;
  /**
   * 동기화 스냅샷 저장(낙관적 동시성).
   * 서버에 더 새로운(updatedAt이 큰) 값이 있으면 저장하지 않고
   * { ok: false, current }를 반환한다. 저장했으면 { ok: true }.
   */
  putSync(
    userId: string,
    record: SyncRecord,
  ): Promise<{ ok: true } | { ok: false; current: SyncRecord }>;
  /** 계정과 그 사용자의 모든 데이터(세션, 스냅샷) 삭제. 탈퇴 시 파기용. */
  deleteAccount(userId: string): Promise<void>;
}

const SCRYPT_KEY_LENGTH = 64;

async function hashPassword(
  password: string,
  salt: string,
): Promise<string> {
  const derived = (await scryptAsync(
    password,
    salt,
    SCRYPT_KEY_LENGTH,
  )) as Buffer;
  return derived.toString("hex");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * 인메모리 저장소. 파일 영속화는 하지 않는다.
 * 프로세스가 종료되면 사용자·세션·기록이 전부 사라진다.
 */
export class InMemoryStore implements Store {
  private readonly usersById = new Map<string, UserRecord>();
  private readonly userIdByEmail = new Map<string, string>();
  /** 토큰 해시 -> 사용자 id */
  private readonly userIdByTokenHash = new Map<string, string>();
  private readonly syncByUserId = new Map<string, SyncRecord>();

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const id = this.userIdByEmail.get(email);
    if (id === undefined) return null;
    return this.usersById.get(id) ?? null;
  }

  async createUser(
    email: string,
    password: string,
  ): Promise<UserRecord | null> {
    if (this.userIdByEmail.has(email)) return null;
    const salt = randomBytes(16).toString("hex");
    const user: UserRecord = {
      id: randomBytes(16).toString("hex"),
      email,
      passwordHash: await hashPassword(password, salt),
      salt,
      createdAt: new Date().toISOString(),
    };
    // 해시를 계산하는 동안 같은 이메일 가입이 끼어들 수 있어 한 번 더 확인한다.
    if (this.userIdByEmail.has(email)) return null;
    this.usersById.set(user.id, user);
    this.userIdByEmail.set(email, user.id);
    return user;
  }

  async verifyPassword(
    user: UserRecord,
    password: string,
  ): Promise<boolean> {
    const candidate = Buffer.from(
      await hashPassword(password, user.salt),
      "hex",
    );
    const expected = Buffer.from(user.passwordHash, "hex");
    if (candidate.length !== expected.length) return false;
    return timingSafeEqual(candidate, expected);
  }

  async createSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString("hex");
    this.userIdByTokenHash.set(hashToken(token), userId);
    return token;
  }

  async findUserIdByToken(token: string): Promise<string | null> {
    return this.userIdByTokenHash.get(hashToken(token)) ?? null;
  }

  async getSync(userId: string): Promise<SyncRecord | null> {
    return this.syncByUserId.get(userId) ?? null;
  }

  async putSync(
    userId: string,
    record: SyncRecord,
  ): Promise<{ ok: true } | { ok: false; current: SyncRecord }> {
    const current = this.syncByUserId.get(userId);
    if (
      current !== undefined &&
      Date.parse(record.updatedAt) < Date.parse(current.updatedAt)
    ) {
      return { ok: false, current };
    }
    this.syncByUserId.set(userId, record);
    return { ok: true };
  }

  async deleteAccount(userId: string): Promise<void> {
    const user = this.usersById.get(userId);
    if (user !== undefined) {
      this.userIdByEmail.delete(user.email);
      this.usersById.delete(userId);
    }
    for (const [tokenHash, ownerId] of this.userIdByTokenHash) {
      if (ownerId === userId) this.userIdByTokenHash.delete(tokenHash);
    }
    this.syncByUserId.delete(userId);
  }
}
