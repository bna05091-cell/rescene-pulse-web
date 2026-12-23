# 1초겜 아케이드 · QUICK ARCADE

리센느 팬 아카이브 Flask 앱(`rescene-web-deploy/`)의 `/arcade/` 경로로 서빙되는 정적 오리지널 미니게임 9종 + 공유 SQLite 기록판.

## 구성
- `index.html` · `style.css` · `theme-init.js` · `arcade.js` — 포털, 플레이어 셸, 라이트/다크 리퀴드 글래스 테마, Web Audio 효과음, `LeaderboardService`
- `vendor/three.min.js` — Three.js r159 UMD 로컬 번들(668KB, CSP `script-src 'self'`용, CDN 미사용)
- `games/three-stage.js` — 3D 게임 공용 스테이지 헬퍼(WebGL 캔버스 레이어, `renderer.dispose`/`forceContextLoss` 정리, WebGL 미지원 2D 폴백, 공용 머티리얼/캔버스 텍스처)
- `games/*.js` — 9종 게임 모듈 (`QA.register`). `bamboo`·`exit`·`cart`·`burger` 4종은 Three.js 로우폴리 3D(`three3d: true`, 포털 카드에 `3D` 배지)
  1. `bamboo` 🎋 흔들 대나무 오르기 — 3D 균형 물리: `A`/`←`·`D`/`→` 누른 쪽으로 대나무가 기울며 한 마디 상승, 한계(±40°) 넘으면 꺾여서 게임 오버
  2. `cart` 🛒 폭주 쇼핑카트 — 3D 마트 코너링: 20초 타임어택, 누르고 가속(`W`/`↑`/`Space`) + `A`/`D`/드래그
  3. `ramen` 🍜 물선 딱! 컵라면 — 5라운드, 평균 오차 mm (낮을수록 1위)
  4. `cheese` 🧀 치즈스틱 끝장 늘이기 — 텐션 100%면 스냅 (`W`/`↑`/`Space`/길게 누르기)
  5. `bus` 🚌 막차 아슬아슬 슬라이딩 — 문 틈 통과 + 점프/슬라이드 (`A`/`D`, `Space`, `S`/`↓`)
  6. `toilet` 🧻 두루마리 휴지 끝장 풀기 — 10초, 아래로 쓸기(`S`/`↓`/`Space` 연타도 OK)
  7. `egg` 🍳 노른자 사수 계란 뒤집기 — 타이밍 스와이프/탭(`Space`/`W`/`↑`)
  8. `burger` 🍔 흔들흔들 버거 타워 — 3D 접시·꼬치 타워: 재료 타이밍 캐치(`Space`/클릭), 단위 층
  9. `exit` 🏃 사람 피해서 출구까지! — 3D 지하철/쇼핑몰 복도 100m 최단 시간(초, 낮을수록 1위), `A`/`D`, `W` 가속, `Space` 대시

## 백엔드 (rescene-web-deploy/app.py)
- `GET /arcade` → `/arcade/` 리다이렉트, `GET /arcade/` · `GET /arcade/<path>` — `send_from_directory` + 확장자 화이트리스트/경로 탈출 차단
- `GET /api/arcade/scores[?game=]` — 게임별 TOP 10 (정렬 방향 서버 화이트리스트 `ARCADE_GAMES`)
- `POST /api/arcade/scores` — game_id 허용목록, 닉네임 1~12자 정리·금칙어 검사, 점수 유한/범위 검증, 도배 방지(분당 12건·동일 기록 20초 중복 차단)
- `DELETE /api/arcade/scores/<id>`, `POST /api/arcade/scores/clear` — 기존 서버 관리자 세션(`is_owner`) 필수
- `GET/POST /api/maintenance` — 기존 점검 모드와 연동 (관리자 외 `/arcade/`, `/api/arcade/*` 503 차단)
- 관리자 로그인은 기존 `/api/admin/login` · `/api/admin/logout` · `/api/me` 재사용 (평문 비밀번호 없음)

## 보안 메모
- CSP 메타 + 응답 헤더, `X-Content-Type-Options`, `Referrer-Policy` 등 기존 after_request 헤더
- 사용자 입력(닉네임 등)은 DOM 생성 시 `textContent`로만 삽입, 서버도 `<>`·제어문자 제거
- SQL은 전부 파라미터 바인딩 + 정렬 방향은 화이트리스트 상수로만 결정
- 비밀번호·토큰·API 키 하드코딩 없음 (SQLite `admin_password_hash` 또는 서버 환경변수로만 인증)
