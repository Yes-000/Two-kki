/**
 * 서버 진입점. 실행: node src/server.ts (또는 npm start)
 * 포트는 환경변수 PORT, 기본값 8787.
 *
 * 주의: 저장소가 인메모리라 재시작하면 데이터가 전부 사라진다.
 * 로컬 개발·테스트 전용이며, 실서비스 배포용이 아니다. README 참고.
 */
import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { InMemoryStore } from "./store.ts";

const port = Number(process.env.PORT ?? "8787");

const server = createServer(createApp(new InMemoryStore()));

server.listen(port, () => {
  console.log(`다음두끼 API 서버가 http://localhost:${port} 에서 실행 중입니다.`);
  console.log("인메모리 저장소 사용 중 — 재시작하면 데이터가 사라집니다.");
});
