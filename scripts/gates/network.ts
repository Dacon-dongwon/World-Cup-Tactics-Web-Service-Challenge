/**
 * G4 `gate:network` — 외부 요청 0건 (요강 5순위)
 *
 * 설계: [docs/제출-게이트.md §1 G4](../../docs/제출-게이트.md)
 *
 * ## 이 게이트가 지키는 약속
 *
 * README와 화면이 **"API 키 없이 전 기능"·"모델을 받은 뒤에는 외부 요청이 없다"** 고
 * 말합니다. 요강의 「외부 API 사용 시 심사자가 별도 키 없이 확인 가능해야」와 직결되고,
 * 그 약속이 깨지는 방식은 대개 **의도한 코드가 아니라 딸려 온 것**입니다 — CDN에서 받는
 * wasm, 구글 폰트, 분석 스크립트. 사람이 볼 수 없는 곳에서 조용히 들어오므로 검사가 있어야
 * 합니다.
 *
 * ## `npm run gate`에 넣지 않은 이유
 *
 * 이 검사는 **빌드 산출물(`.next/static`)이 있어야** 성립합니다. `gate`에 넣으면 매번
 * 빌드를 먼저 요구하게 되고, 그러면 개발 중 게이트를 빠르게 돌릴 수 없습니다. G1~G3과
 * 실행 시점이 다르므로(G4는 **배포 전**) 스크립트를 나눴습니다:
 *
 *     npm run build && npm run gate:network
 *
 * ## 검사할 수 없으면 통과가 아니라 실패다
 *
 * `.next/static`이 없으면 **실패**합니다. G1이 대조 목록이 없을 때 실패하는 것과 같은
 * 원칙입니다 — 아무것도 검사하지 않으면서 초록으로 보이는 것이 가장 나쁩니다.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';

import { ROOT, bad, note, ok, type GateResult } from './util.ts';

/**
 * 번들에 남아도 되는 호스트 — **전부 요청이 아니라 글자**입니다
 *
 * 실측(2026-07-31 프로덕션 빌드)으로 확인한 목록이며, 하나씩 사유가 있습니다. 새 호스트가
 * 나타나면 **여기 추가하기 전에 그것이 정말 요청이 아닌지** 먼저 확인하세요 — 이 목록을
 * 늘리는 것으로 게이트를 통과시키면 게이트가 없는 것과 같습니다.
 */
const ALLOWED_HOSTS: Record<string, string> = {
  'www.w3.org': 'SVG·XML 네임스페이스 URI (xmlns) — 해석되지 않고 식별자로만 쓰인다',
  'json-schema.org': 'JSON Schema 네임스페이스 URI — 위와 같은 성격',
  'nextjs.org': 'Next.js 런타임 오류 메시지 안의 문서 링크',
  'react.dev': 'React 런타임 오류 메시지 안의 문서 링크',
  'web.dev': '위와 같은 성격의 문서 링크',
  'github.com': '의존성 라이선스·이슈 안내 문자열',
};

/** 자체 호스팅이어야 하는 자산 — 없으면 런타임이 CDN으로 새거나 404가 된다 */
const SELF_HOSTED: { path: string; why: string }[] = [
  { path: 'public/ort', why: 'ONNX Runtime Web wasm' },
  { path: 'public/model/outcome.onnx', why: '학습된 모델' },
  { path: 'public/fonts', why: '서체' },
];

export function gateNetwork(): GateResult {
  const lines: string[] = [];
  let passed = true;

  const fail = (text: string): void => {
    lines.push(bad(text));
    passed = false;
  };

  // ── 1. 클라이언트 번들의 외부 호스트 ────────────────────────────────────
  const staticDir = join(ROOT, '.next', 'static');
  if (!existsSync(staticDir)) {
    fail('.next/static 이 없습니다 — 먼저 `npm run build` 후 다시 실행하세요.');
    lines.push(note('빌드 산출물 없이 통과시키지 않습니다 (G1의 대조 목록 규칙과 같은 원칙)'));
    return { name: 'gate:network', passed: false, lines };
  }

  const bundles = readdirSync(staticDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => join(entry.parentPath, entry.name));

  if (bundles.length === 0) {
    fail('.next/static 에 JS 번들이 없습니다 — 빌드가 정상인지 확인하세요.');
    return { name: 'gate:network', passed: false, lines };
  }

  /*
    호스트가 **도메인 형태**(점 + 2자 이상 TLD)인 것만 셉니다. minify된 번들에는
    `"https://"+e` 같은 코드가 `https://a` 처럼 잘려 잡히는데, 그것들을 허용 목록으로
    관리하면 목록이 검사가 아니라 잡음 처리기가 됩니다.
  */
  const hostPattern = /https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})/gi;
  const found = new Map<string, number>();
  for (const file of bundles) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(hostPattern)) {
      const host = (match[1] ?? '').toLowerCase();
      found.set(host, (found.get(host) ?? 0) + 1);
    }
  }

  const unexpected = [...found.keys()].filter((host) => !(host in ALLOWED_HOSTS));
  if (unexpected.length > 0) {
    fail(`클라이언트 번들에 허용 목록 밖 호스트 ${unexpected.length}종:`);
    for (const host of unexpected.sort()) {
      lines.push(note(`${host} (${found.get(host)}회) — 요청 경로인지 확인 후 판단하세요`));
    }
  } else {
    lines.push(ok(`클라이언트 번들 ${bundles.length}개 — 외부 호스트 전부 허용 목록 안`));
    for (const host of [...found.keys()].sort()) {
      lines.push(note(`${host}: ${ALLOWED_HOSTS[host]}`));
    }
  }

  // ── 2. ORT wasm 자체 호스팅 ─────────────────────────────────────────────
  const worker = readFileSync(join(ROOT, 'src/lib/prediction/worker.ts'), 'utf8');
  if (!worker.includes('ort.env.wasm.wasmPaths')) {
    fail('worker.ts 에 `ort.env.wasm.wasmPaths` 설정이 없습니다 — 기본값이면 CDN에서 받습니다.');
  } else if (!/wasmPaths\s*=\s*\{[\s\S]{0,200}?\/ort\//.test(worker)) {
    fail('`wasmPaths`가 자체 호스팅 경로(`/ort/`)를 가리키지 않습니다.');
  } else {
    lines.push(ok('ORT wasm 경로가 자체 호스팅(`/ort/`)으로 고정돼 있다'));
  }

  // ── 3. 자체 호스팅 자산이 실제로 있는가 ──────────────────────────────────
  for (const { path, why } of SELF_HOSTED) {
    if (existsSync(join(ROOT, path))) {
      lines.push(ok(`${why}: ${path}`));
    } else {
      fail(`${why}가 없습니다: ${path} — 런타임이 외부에서 받으려 하거나 404가 됩니다.`);
    }
  }

  // ── 4. @font-face 가 전부 로컬인가 ──────────────────────────────────────
  const css = readFileSync(join(ROOT, 'src/app/globals.css'), 'utf8');
  const remoteFontSrc = [...css.matchAll(/@font-face[\s\S]{0,400}?\}/g)]
    .map((block) => block[0])
    .filter((block) => /src:[^;]*https?:\/\//.test(block));
  if (remoteFontSrc.length > 0) {
    fail(`@font-face ${remoteFontSrc.length}건이 외부 URL을 참조합니다 — 전부 /fonts/ 로컬이어야 합니다.`);
  } else {
    lines.push(ok('@font-face src 전부 로컬 (`/fonts/`)'));
  }

  // ── 5. 환경변수가 기능 동작에 필수인가 ──────────────────────────────────
  /*
    심사자는 키를 넣지 않습니다. `NEXT_PUBLIC_*`를 읽는 것 자체는 문제가 아니고,
    **없을 때 동작하지 않는 것**이 문제입니다 → 같은 식 안에 폴백(`??`·`||`)이 있는지 봅니다.
  */
  const sources = collectSource(join(ROOT, 'src'));
  const envMisses: string[] = [];
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/process\.env\.(NEXT_PUBLIC_[A-Z0-9_]+)/g)) {
      const tail = text.slice(match.index, match.index + 160);
      if (!/\?\?|\|\|/.test(tail)) {
        envMisses.push(`${relOf(file)} — ${match[1]}`);
      }
    }
  }
  if (envMisses.length > 0) {
    fail('폴백 없이 환경변수에 의존하는 곳이 있습니다 (심사자는 키를 넣지 않습니다):');
    for (const miss of envMisses) lines.push(note(miss));
  } else {
    lines.push(ok('`NEXT_PUBLIC_*` 의존처 전부 폴백 보유 — 키 없이 동작한다'));
  }

  lines.push(note('런타임 확인(실기기 네트워크 탭 요청 0건)은 이 게이트가 대신하지 않습니다 — B8 수동 항목'));

  return { name: 'gate:network', passed, lines };
}

function collectSource(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

function relOf(absolute: string): string {
  return absolute.slice(ROOT.length).split(sep).join('/');
}

// 직접 실행되면 단독 게이트로 동작한다 (`npm run gate:network`)
if (process.argv[1] && process.argv[1].endsWith('network.ts')) {
  const { report } = await import('./util.ts');
  const result = gateNetwork();
  const ok2 = report(result);
  console.log('');
  console.log(ok2 ? 'G4 통과 — 외부 요청 경로 없음.' : 'G4 실패 — 통과할 때까지 배포하지 않습니다.');
  process.exit(ok2 ? 0 : 1);
}
