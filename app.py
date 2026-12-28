import base64
import hashlib
import ipaddress
import json
import math
import os
import re
import hmac
import secrets
import sqlite3
import threading
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from html import escape as html_escape
from flask import Flask, Response, g, jsonify, redirect, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__)
# SECRET_KEY: 환경변수가 있으면 그것을 쓰고, 없으면 init 시점에 DB(settings)에 영구 저장된 키를 불러오거나
# 최초 1회 생성해 저장한다(재시작마다 랜덤 키가 바뀌어 관리자 로그아웃·UV 중복이 생기는 문제 방지).
_ENV_SECRET_KEY = os.environ.get("SECRET_KEY") or ""
app.secret_key = _ENV_SECRET_KEY or secrets.token_hex(32)
# 보안: 평문 기본 비밀번호를 코드에 하드코딩하지 않음. (DB의 admin_password_hash 또는 서버 환경변수로만 인증)
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or ""
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("COOKIE_SECURE", "1") == "1"
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024  # 8MB 요청 크기 제한 (과부하 방어)

DATA_DIR = os.environ.get("DATA_DIR") or BASE_DIR
os.makedirs(DATA_DIR, exist_ok=True)
DB_PATH = os.path.join(DATA_DIR, "rescene.db")

# ===== 1초겜 아케이드 (/arcade/) =====
ARCADE_DIR = os.path.join(BASE_DIR, "arcade")
ARCADE_MAX_ROWS = 10
ARCADE_KEEP_ROWS = 200
# 게임별 정렬 방향 화이트리스트: asc = 낮을수록 1위(오차 mm·완주 시간), desc = 높을수록 1위
ARCADE_GAMES = {
    "bamboo": "desc",
    "cart": "desc",
    "ramen": "asc",
    "cheese": "desc",
    "bus": "desc",
    "toilet": "desc",
    "egg": "desc",
    "burger": "desc",
    "exit": "asc",
}
ARCADE_ALLOWED_EXT = (".js", ".css", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico", ".json", ".txt")
ARCADE_CSP = (
    "default-src 'self'; script-src 'self'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; "
    "object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'self'"
)
# 메인 페이지 CSP — 이 사이트가 실제로 쓰는 외부 출처만 허용
# (Apple 앨범아트 mzstatic, iTunes 미리듣기, YouTube 썸네일/iframe)
MAIN_CSP = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: https://i.ytimg.com https://i9.ytimg.com https://is1-ssl.mzstatic.com; "
    "media-src 'self' blob: data: https://audio-ssl.itunes.apple.com; "
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com; "
    "connect-src 'self'; font-src 'self' data:; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
)


# ===== 관리자 전용 일별 접속자 통계 (daily_visits) =====
# 한국시간(KST, UTC+9) 고정 오프셋 — 한국은 서머타임이 없어 표준 라이브러리만으로 안전
KST = timezone(timedelta(hours=9))
# 집계에서 제외할 봇/프리뷰 크롤러 User-Agent 조각 (대소문자 무시)
VISIT_BOT_MARKERS = (
    "bot", "spider", "crawl", "slurp", "curl/", "python-requests", "headless",
    "lighthouse", "facebookexternalhit", "kakaotalk-scrap", "discordbot",
    "slackbot", "whatsapp",
)
VISIT_RECENT_DAYS = 14


# ===== 점검 모드(Maintenance Mode) =====
MAINTENANCE_DEFAULT_MESSAGE = "점검중입니다. 빠른 시일내에 찾아뵙겠습니다."
# 점검 중에도 항상 허용하는 경로 (관리자 로그인/상태 확인 + 점검 안내 페이지 리소스)
MAINTENANCE_EXEMPT_PATHS = {
    "/api/admin/login",
    "/api/admin/logout",
    "/api/admin/password",
    "/api/me",
    "/api/maintenance",
    "/api/health",
    "/robots.txt",
    "/sitemap.xml",
}
MAINTENANCE_EXEMPT_STATIC = {
    "/bgm.mp3",
    "/hero-bg.jpg",
    "/minami.jpg",
    "/favicon.ico",
    "/favicon-48x48.png",
    "/icon-192.png",
    "/apple-touch-icon.png",
}
# 파비콘·홈화면 아이콘 정적 파일 (serve_static_asset 허용 목록)
ICON_STATIC_FILES = {"favicon.ico", "favicon-48x48.png", "icon-192.png", "apple-touch-icon.png"}


def _get_setting(conn, key, default=""):
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    if row is None or row["value"] is None:
        return default
    return row["value"]


def _set_setting(conn, key, value):
    conn.execute(
        """
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (key, str(value)),
    )


# 점검 모드 상태 짧은 TTL 캐시 — 모든 요청(before_request)마다 DB를 열지 않도록 (변경 시 즉시 invalidate)
_MAINT_CACHE_TTL = 3.0
_maint_cache_lock = threading.Lock()
_maint_cache = {"expires": 0.0, "enabled": False, "message": MAINTENANCE_DEFAULT_MESSAGE}


def invalidate_maintenance_cache():
    with _maint_cache_lock:
        _maint_cache["expires"] = 0.0


def get_maintenance_state():
    """(enabled: bool, message: str) — DB 조회 실패 시 안전하게 OFF."""
    now = time.monotonic()
    with _maint_cache_lock:
        if _maint_cache["expires"] > now:
            return bool(_maint_cache["enabled"]), _maint_cache["message"]
    try:
        with get_db() as conn:
            enabled = _get_setting(conn, "maintenance_mode", "0") == "1"
            message = (_get_setting(conn, "maintenance_message", "") or "").strip() or MAINTENANCE_DEFAULT_MESSAGE
        with _maint_cache_lock:
            _maint_cache["enabled"] = bool(enabled)
            _maint_cache["message"] = message
            _maint_cache["expires"] = time.monotonic() + _MAINT_CACHE_TTL
        return enabled, message
    except Exception:
        return False, MAINTENANCE_DEFAULT_MESSAGE


def _maintenance_html(message: str) -> str:
    msg = (message or "").strip() or MAINTENANCE_DEFAULT_MESSAGE
    extra = ""
    if msg != MAINTENANCE_DEFAULT_MESSAGE:
        extra = '<p class="mt-extra">' + html_escape(msg) + "</p>"
    return _MAINTENANCE_TEMPLATE.replace("__EXTRA__", extra)


def _maintenance_response(message: str):
    resp = Response(_maintenance_html(message), status=503, mimetype="text/html")
    resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    resp.headers["Pragma"] = "no-cache"
    resp.headers["Expires"] = "0"
    resp.headers["Retry-After"] = "300"
    return resp


_MAINTENANCE_TEMPLATE = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="robots" content="noindex,nofollow" />
<meta name="theme-color" content="#070b1d" />
<title>점검 중 · RESCENE · PULSE</title>
<style>
  :root { --gold: #e9c780; --gold-2: #fbe7bd; --ink: #eef2ff; --soft: #aebadf; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; min-height: 100%; }
  body {
    min-height: 100vh; min-height: 100dvh;
    display: flex; align-items: center; justify-content: center;
    padding: 28px 18px calc(28px + env(safe-area-inset-bottom));
    font-family: "Pretendard", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
    color: var(--ink);
    background: #070b1d;
    overflow-x: hidden;
    position: relative;
  }
  body::before {
    content: ""; position: fixed; inset: -40px;
    background: url("/hero-bg.jpg") center 24% / cover no-repeat;
    filter: blur(14px) saturate(1.15) brightness(0.42);
    transform: scale(1.08);
    opacity: 0.55;
    z-index: 0;
  }
  body::after {
    content: ""; position: fixed; inset: 0; z-index: 1; pointer-events: none;
    background:
      radial-gradient(900px 520px at 12% 8%, rgba(108, 120, 255, 0.30), transparent 60%),
      radial-gradient(760px 460px at 88% 92%, rgba(233, 199, 128, 0.16), transparent 62%),
      linear-gradient(165deg, rgba(7, 11, 29, 0.86) 0%, rgba(13, 19, 48, 0.78) 48%, rgba(9, 12, 30, 0.90) 100%);
  }
  .mt-aurora { position: fixed; inset: 0; z-index: 1; pointer-events: none; overflow: hidden; }
  .mt-aurora span { position: absolute; border-radius: 50%; filter: blur(70px); opacity: 0.5; animation: mtFloat 14s ease-in-out infinite alternate; }
  .mt-aurora .a1 { width: 340px; height: 340px; left: -90px; top: -60px; background: rgba(96, 116, 255, 0.55); }
  .mt-aurora .a2 { width: 300px; height: 300px; right: -80px; bottom: -70px; background: rgba(240, 200, 130, 0.34); animation-delay: -5s; }
  @keyframes mtFloat { from { transform: translate3d(0, 0, 0) scale(1); } to { transform: translate3d(24px, 18px, 0) scale(1.08); } }
  .mt-card {
    position: relative; z-index: 2;
    width: 100%; max-width: 470px;
    padding: 38px 28px 26px;
    text-align: center;
    border-radius: 30px;
    background: linear-gradient(160deg, rgba(24, 32, 72, 0.72), rgba(12, 17, 42, 0.66));
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 30px 90px rgba(2, 6, 20, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 0 0 1px rgba(233, 199, 128, 0.08);
    backdrop-filter: blur(26px) saturate(150%);
    -webkit-backdrop-filter: blur(26px) saturate(150%);
    animation: mtRise 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  @keyframes mtRise { from { opacity: 0; transform: translateY(16px) scale(0.98); } to { opacity: 1; transform: none; } }
  .mt-card::before {
    content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
    background: linear-gradient(120deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.02) 28%, transparent 52%);
    mix-blend-mode: screen;
  }
  .mt-brand {
    display: inline-flex; align-items: center; gap: 8px;
    font-size: 11px; font-weight: 800; letter-spacing: 0.34em;
    padding: 7px 14px 7px 16px; border-radius: 999px;
    border: 1px solid rgba(233, 199, 128, 0.32); background: rgba(233, 199, 128, 0.08);
    color: var(--gold-2);
  }
  .mt-brand i { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: var(--gold); box-shadow: 0 0 10px var(--gold); }
  .mt-icon {
    width: 76px; height: 76px; margin: 22px auto 16px;
    display: flex; align-items: center; justify-content: center;
    font-size: 34px; border-radius: 50%;
    background: radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0.04) 62%);
    border: 1px solid rgba(255, 255, 255, 0.2);
    box-shadow: 0 12px 34px rgba(0, 0, 0, 0.35), 0 0 36px rgba(233, 199, 128, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.3);
    animation: mtBob 3.6s ease-in-out infinite;
  }
  @keyframes mtBob { 0%, 100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-6px) rotate(3deg); } }
  .mt-title {
    margin: 0;
    font-size: clamp(19px, 5.4vw, 24px); line-height: 1.55; font-weight: 800; letter-spacing: -0.01em;
    word-break: keep-all;
    color: #f4f7ff;
    text-shadow: 0 8px 26px rgba(120, 140, 255, 0.28);
  }
  .mt-extra { margin: 12px auto 0; max-width: 330px; font-size: 13px; line-height: 1.65; color: var(--soft); word-break: keep-all; }
  .mt-bar { width: 180px; height: 4px; margin: 22px auto 0; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
  .mt-bar span { display: block; width: 42%; height: 100%; border-radius: inherit; background: linear-gradient(90deg, transparent, var(--gold-2), var(--gold), transparent); animation: mtSweep 2.2s ease-in-out infinite; }
  @keyframes mtSweep { 0% { transform: translateX(-110%); } 100% { transform: translateX(350%); } }
  .mt-note { margin: 14px 0 0; font-size: 12px; color: #8e9cc8; letter-spacing: 0.02em; line-height: 1.6; word-break: keep-all; }
  .mt-foot { margin-top: 26px; padding-top: 16px; border-top: 1px solid rgba(255, 255, 255, 0.08); display: flex; flex-direction: column; align-items: center; gap: 10px; }
  .mt-copy { font-size: 10.5px; letter-spacing: 0.12em; color: #6f7cab; }
  .mt-admin-open {
    border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04);
    color: #93a1cf; font-size: 11px; font-weight: 600; letter-spacing: 0.06em;
    padding: 6px 14px; border-radius: 999px; cursor: pointer; transition: 0.25s;
  }
  .mt-admin-open:hover { color: #dfe6ff; border-color: rgba(233, 199, 128, 0.4); background: rgba(233, 199, 128, 0.08); }
  .mt-modal {
    position: fixed; inset: 0; z-index: 10; display: none; align-items: center; justify-content: center;
    padding: 18px; background: rgba(4, 7, 20, 0.66);
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  }
  .mt-modal.open { display: flex; }
  .mt-modal form {
    width: 100%; max-width: 320px; border-radius: 22px; padding: 20px;
    display: flex; flex-direction: column; gap: 10px;
    background: linear-gradient(160deg, rgba(26, 34, 76, 0.96), rgba(13, 18, 44, 0.96));
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
  }
  .mt-modal h2 { margin: 0 0 2px; font-size: 14px; font-weight: 800; color: #f1f4ff; letter-spacing: 0.02em; }
  .mt-modal input { width: 100%; padding: 11px 13px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.07); color: #fff; font-size: 14px; outline: none; }
  .mt-modal input:focus { border-color: rgba(233, 199, 128, 0.65); box-shadow: 0 0 0 3px rgba(233, 199, 128, 0.14); }
  .mt-msg { min-height: 16px; font-size: 12px; color: #ffb4c0; }
  .mt-modal-actions { display: flex; gap: 8px; }
  .mt-btn { flex: 1; padding: 10px; border-radius: 12px; font-size: 13px; font-weight: 700; cursor: pointer; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.06); color: #cfd7f6; }
  .mt-btn-primary { border: 0; background: linear-gradient(135deg, #f3d492, #d9a95a); color: #1d1606; }
  @media (max-width: 420px) {
    .mt-card { padding: 32px 20px 22px; border-radius: 26px; }
    .mt-icon { width: 66px; height: 66px; font-size: 30px; }
  }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
</style>
</head>
<body>
  <div class="mt-aurora" aria-hidden="true"><span class="a1"></span><span class="a2"></span></div>
  <main class="mt-card" role="main">
    <div class="mt-brand"><i></i>RESCENE · PULSE</div>
    <div class="mt-icon" aria-hidden="true">🛠️</div>
    <h1 class="mt-title">점검중입니다. 빠른 시일내에 찾아뵙겠습니다.</h1>
    __EXTRA__
    <div class="mt-bar" aria-hidden="true"><span></span></div>
    <p class="mt-note">더 나은 모습으로 돌아오기 위해 사이트를 정리하고 있어요. 잠시 후 새로고침해 주세요.</p>
    <div class="mt-foot">
      <div class="mt-copy">© RESCENE · PULSE — FAN ARCHIVE</div>
      <button type="button" class="mt-admin-open" id="mt-admin-open">관리자 접속</button>
    </div>
  </main>
  <div class="mt-modal" id="mt-admin-modal" role="dialog" aria-modal="true" aria-labelledby="mt-admin-title">
    <form id="mt-admin-form" autocomplete="off">
      <h2 id="mt-admin-title">👑 관리자 접속</h2>
      <input id="mt-admin-pw" type="password" placeholder="관리자 비밀번호" autocomplete="current-password" />
      <div class="mt-msg" id="mt-admin-msg" role="alert"></div>
      <div class="mt-modal-actions">
        <button type="button" class="mt-btn" id="mt-admin-cancel">취소</button>
        <button type="submit" class="mt-btn mt-btn-primary">로그인</button>
      </div>
    </form>
  </div>
  <script>
    (function () {
      var openBtn = document.getElementById("mt-admin-open");
      var modal = document.getElementById("mt-admin-modal");
      var form = document.getElementById("mt-admin-form");
      var pw = document.getElementById("mt-admin-pw");
      var msg = document.getElementById("mt-admin-msg");
      var cancel = document.getElementById("mt-admin-cancel");
      function close() { modal.classList.remove("open"); pw.value = ""; msg.textContent = ""; }
      openBtn.addEventListener("click", function () {
        msg.textContent = "";
        modal.classList.add("open");
        setTimeout(function () { pw.focus(); }, 60);
      });
      cancel.addEventListener("click", close);
      modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        msg.textContent = "";
        fetch("/api/admin/login", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: pw.value || "" })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (res.ok && data.ok) {
              msg.style.color = "#b8ffcf";
              msg.textContent = "로그인됐어요. 잠시만요…";
              location.reload();
            } else {
              msg.style.color = "#ffb4c0";
              msg.textContent = (data && data.error) || "비밀번호가 맞지 않아요.";
            }
          });
        }).catch(function () {
          msg.textContent = "서버와 연결하지 못했어요.";
        });
      });
    })();
  </script>
</body>
</html>
"""


@app.before_request
def attach_visitor_id():
    uid = request.cookies.get("rescene_uid")
    if not uid or not re.fullmatch(r"[a-f0-9]{24}", uid):
        uid = secrets.token_hex(12)
        g.new_uid = uid
    else:
        g.new_uid = None
    g.uid = uid


@app.after_request
def save_visitor_cookie(resp):
    if getattr(g, "new_uid", None):
        resp.set_cookie(
            "rescene_uid",
            g.new_uid,
            max_age=60 * 60 * 24 * 365,
            httponly=True,
            samesite="Lax",
            secure=(request.is_secure or app.config.get("SESSION_COOKIE_SECURE", False)),
        )
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    # 보안 헤더 보강
    if request.is_secure or os.environ.get("HSTS_ALWAYS", "1") == "1":
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    resp.headers.setdefault(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
    )
    return resp


@app.before_request
def enforce_maintenance():
    """점검 모드 ON이면 관리자를 제외한 모든 요청을 점검 화면/503 JSON으로 차단."""
    path = request.path or "/"
    if path in MAINTENANCE_EXEMPT_PATHS or path in MAINTENANCE_EXEMPT_STATIC:
        return None
    enabled, message = get_maintenance_state()
    if not enabled:
        return None
    if is_owner():
        return None
    if path.startswith("/api/"):
        resp = jsonify(ok=False, error=MAINTENANCE_DEFAULT_MESSAGE, maintenance=True)
        resp.status_code = 503
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        resp.headers["Retry-After"] = "300"
        return resp
    return _maintenance_response(message)


@app.get("/")
def serve_index():
    resp = send_from_directory(BASE_DIR, "index.html")
    # 점검 모드를 켜고 끄는 즉시 반영되도록 메인 문서는 캐시하지 않음
    resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    resp.headers["Content-Security-Policy"] = MAIN_CSP
    if resp.status_code == 200:
        _record_visit("site")
    return resp


@app.get("/<path:filename>")
def serve_static_asset(filename):
    # /api/ 경로 중 어떤 라우트에도 안 걸린 요청은 JSON 404로 통일
    if filename == "api" or filename.startswith("api/"):
        return _api_error(404, "요청한 API를 찾을 수 없어요.")
    if filename in ("bgm.mp3", "hero-bg.jpg", "minami.jpg"):
        resp = send_from_directory(BASE_DIR, filename)
        resp.headers["Cache-Control"] = "public, max-age=604800"
        return resp
    if filename in ICON_STATIC_FILES:
        resp = send_from_directory(BASE_DIR, filename)
        resp.headers["Cache-Control"] = "public, max-age=604800"
        return resp
    return ("Not Found", 404)


# ===== 검색엔진(SEO): robots.txt · sitemap.xml =====
SITE_ORIGIN = "https://ji1313.pythonanywhere.com"
SITEMAP_LASTMOD = "2026-12-25"


def _file_mtime_day(path, fallback=SITEMAP_LASTMOD):
    try:
        return datetime.fromtimestamp(os.path.getmtime(path), timezone.utc).strftime("%Y-%m-%d")
    except Exception:
        return fallback


@app.get("/robots.txt")
def robots_txt():
    body = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /api/\n"
        f"Sitemap: {SITE_ORIGIN}/sitemap.xml\n"
    )
    resp = Response(body, mimetype="text/plain")
    resp.headers["Cache-Control"] = "public, max-age=3600"
    return resp


@app.get("/sitemap.xml")
def sitemap_xml():
    root_mod = _file_mtime_day(os.path.join(BASE_DIR, "index.html"))
    arcade_mod = _file_mtime_day(os.path.join(ARCADE_DIR, "index.html"))
    body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        "  <url>\n"
        f"    <loc>{SITE_ORIGIN}/</loc>\n"
        f"    <lastmod>{root_mod}</lastmod>\n"
        "    <changefreq>daily</changefreq>\n"
        "    <priority>1.0</priority>\n"
        "  </url>\n"
        "  <url>\n"
        f"    <loc>{SITE_ORIGIN}/arcade/</loc>\n"
        f"    <lastmod>{arcade_mod}</lastmod>\n"
        "    <changefreq>weekly</changefreq>\n"
        "    <priority>0.8</priority>\n"
        "  </url>\n"
        "</urlset>\n"
    )
    resp = Response(body, mimetype="application/xml")
    resp.headers["Cache-Control"] = "public, max-age=3600"
    return resp


# ===== 1초겜 아케이드: 정적 페이지 =====
@app.get("/arcade")
def arcade_redirect():
    return redirect("/arcade/", code=301)


@app.get("/arcade/")
def arcade_index():
    if not os.path.isfile(os.path.join(ARCADE_DIR, "index.html")):
        return ("Arcade Not Found", 404)
    resp = send_from_directory(ARCADE_DIR, "index.html")
    resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    resp.headers["Content-Security-Policy"] = ARCADE_CSP
    if resp.status_code == 200:
        _record_visit("arcade")
    return resp


@app.get("/arcade/<path:filename>")
def arcade_static(filename):
    safe = filename.replace("\\", "/")
    parts = safe.split("/")
    if not safe or safe.startswith("/") or any(p in ("", ".", "..") for p in parts):
        return ("Not Found", 404)
    if not safe.lower().endswith(ARCADE_ALLOWED_EXT):
        return ("Not Found", 404)
    full = os.path.realpath(os.path.join(ARCADE_DIR, *parts))
    base = os.path.realpath(ARCADE_DIR)
    if not (full == base or full.startswith(base + os.sep)) or not os.path.isfile(full):
        return ("Not Found", 404)
    resp = send_from_directory(ARCADE_DIR, safe)
    # index.html이 ?v= 버전 쿼리를 붙여 요청한 정적 자산은 길게 캐시 (버전이 바뀌면 새 URL)
    if request.args.get("v"):
        resp.headers["Cache-Control"] = "public, max-age=604800, immutable"
    else:
        resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    return resp


# ===== 1초겜 아케이드: SQLite 기록판 API =====
def _arcade_clean_text(raw, maxlen: int) -> str:
    """사용자 입력 정리: 제어문자·HTML 꺾쇠 제거, 공백 정리, 길이 제한."""
    s = str(raw if raw is not None else "")
    s = "".join(ch for ch in s if ch >= " " and ch != "\x7f")
    s = s.replace("<", "").replace(">", "").strip()
    s = re.sub(r"\s+", " ", s)
    return s[:maxlen]


def _arcade_valid_score(raw):
    """숫자 점수 검증: bool/NaN/Infinity/음수/과대값 차단. 유효하면 float, 아니면 None."""
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, (int, float)):
        v = float(raw)
    elif isinstance(raw, str):
        t = raw.strip()
        if not re.fullmatch(r"\d{1,7}(\.\d{1,4})?", t):
            return None
        v = float(t)
    else:
        return None
    if not math.isfinite(v) or v < 0 or v > 1_000_000:
        return None
    return round(v, 4)


def _arcade_row(row) -> dict:
    return {
        "id": row["id"],
        "game_id": row["game_id"],
        "nickname": row["nickname"],
        "score": row["score"],
        "metric_display": row["metric_display"],
        "detail": row["detail"] or "",
        "created_at": row["created_at"],
    }


def _arcade_top(conn, game_id: str, limit: int = ARCADE_MAX_ROWS):
    order = "ASC" if ARCADE_GAMES.get(game_id) == "asc" else "DESC"
    return conn.execute(
        "SELECT * FROM arcade_scores WHERE game_id = ? "
        "ORDER BY score " + order + ", created_at ASC, id ASC LIMIT ?",
        (game_id, limit),
    ).fetchall()


def _arcade_client_hash() -> str:
    raw = (_client_key() + "|" + get_uid()).encode("utf-8", "ignore")
    return hashlib.sha256(raw).hexdigest()[:24]


@app.get("/api/arcade/scores")
def arcade_get_scores():
    game = (request.args.get("game") or "").strip()
    with get_db() as conn:
        if game:
            if game not in ARCADE_GAMES:
                return jsonify(ok=False, error="알 수 없는 게임이에요."), 400
            resp = jsonify(
                ok=True, game=game, order=ARCADE_GAMES[game], max=ARCADE_MAX_ROWS,
                scores=[_arcade_row(r) for r in _arcade_top(conn, game)],
            )
        else:
            games = {gid: [_arcade_row(r) for r in _arcade_top(conn, gid)] for gid in ARCADE_GAMES}
            resp = jsonify(ok=True, games=games, orders=ARCADE_GAMES, max=ARCADE_MAX_ROWS, server_time=int(time.time()))
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/arcade/scores")
def arcade_submit_score():
    body = request.get_json(silent=True) or {}
    game_id = str(body.get("game_id") or "").strip()
    if game_id not in ARCADE_GAMES:
        return jsonify(ok=False, error="알 수 없는 게임이에요."), 400
    nick = _arcade_clean_text(body.get("nickname"), 12)
    if not nick:
        return jsonify(ok=False, error="닉네임을 1~12자로 입력해 주세요."), 400
    if is_blocked_text(nick):
        return jsonify(ok=False, error="사용할 수 없는 표현이 들어 있어요."), 400
    score = _arcade_valid_score(body.get("score"))
    if score is None:
        return jsonify(ok=False, error="점수가 올바르지 않아요."), 400
    display = _arcade_clean_text(body.get("metric_display"), 24)
    if not display:
        return jsonify(ok=False, error="기록 표시값이 필요해요."), 400
    detail = _arcade_clean_text(body.get("detail"), 80)
    now = int(time.time())
    client_hash = _arcade_client_hash()
    order = ARCADE_GAMES[game_id]
    order_sql = "ASC" if order == "asc" else "DESC"
    with get_db() as conn:
        recent = conn.execute(
            "SELECT COUNT(*) AS c FROM arcade_scores WHERE ip_hash = ? AND created_at > ?",
            (client_hash, now - 60),
        ).fetchone()["c"]
        if recent >= 12:
            return jsonify(ok=False, error="등록이 너무 빨라요. 잠시 후 다시 시도해 주세요."), 429
        dup = conn.execute(
            "SELECT id FROM arcade_scores WHERE ip_hash = ? AND game_id = ? AND score = ? AND created_at > ? LIMIT 1",
            (client_hash, game_id, score, now - 20),
        ).fetchone()
        if dup:
            return jsonify(ok=False, error="방금 같은 기록을 등록했어요."), 409
        cur = conn.execute(
            "INSERT INTO arcade_scores (game_id, nickname, score, metric_display, detail, ip_hash, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (game_id, nick, score, display, detail, client_hash, now),
        )
        new_id = cur.lastrowid
        conn.execute(
            "DELETE FROM arcade_scores WHERE game_id = ? AND id NOT IN ("
            "SELECT id FROM arcade_scores WHERE game_id = ? ORDER BY score " + order_sql + ", created_at ASC, id ASC LIMIT ?)",
            (game_id, game_id, ARCADE_KEEP_ROWS),
        )
        conn.commit()
        rows = [_arcade_row(r) for r in _arcade_top(conn, game_id, ARCADE_MAX_ROWS)]
        rank = None
        for i, r in enumerate(rows):
            if r["id"] == new_id:
                rank = i + 1
                break
        if rank is None:
            better_sql = "score < ?" if order == "asc" else "score > ?"
            cnt = conn.execute(
                "SELECT COUNT(*) AS c FROM arcade_scores WHERE game_id = ? AND (" + better_sql + " OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?))))",
                (game_id, score, score, now, now, new_id),
            ).fetchone()["c"]
            rank = cnt + 1
    resp = jsonify(ok=True, id=new_id, rank=rank, rank_in_top=any(r["id"] == new_id for r in rows), game_id=game_id, order=order, scores=rows, max=ARCADE_MAX_ROWS)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.delete("/api/arcade/scores/<int:score_id>")
def arcade_delete_score(score_id):
    if not is_owner():
        return jsonify(ok=False, error="관리자만 삭제할 수 있어요."), 403
    with get_db() as conn:
        row = conn.execute("SELECT game_id FROM arcade_scores WHERE id = ?", (score_id,)).fetchone()
        if row is None:
            return jsonify(ok=False, error="이미 삭제된 기록이에요."), 404
        conn.execute("DELETE FROM arcade_scores WHERE id = ?", (score_id,))
        conn.commit()
        game_id = row["game_id"]
        scores = [_arcade_row(r) for r in _arcade_top(conn, game_id)]
    return jsonify(ok=True, game_id=game_id, scores=scores)


@app.post("/api/arcade/scores/clear")
def arcade_clear_scores():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 초기화할 수 있어요."), 403
    body = request.get_json(silent=True) or {}
    game_id = str(body.get("game_id") or "").strip()
    with get_db() as conn:
        if game_id:
            if game_id not in ARCADE_GAMES:
                return jsonify(ok=False, error="알 수 없는 게임이에요."), 400
            cur = conn.execute("DELETE FROM arcade_scores WHERE game_id = ?", (game_id,))
        else:
            cur = conn.execute("DELETE FROM arcade_scores")
        conn.commit()
        removed = cur.rowcount
    return jsonify(ok=True, removed=removed, game_id=game_id or None)


def get_uid() -> str:
    return getattr(g, "uid", "anon")

CHOSEONG = [
    "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ",
    "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
]

BLOCKED_WORDS = [
    # 비속어·욕설·줄임욕
    "시발", "씨발", "씨팔", "시팔", "씨빨", "시빨", "시바", "씨바", "씨방", "시방", "쉬발", "슈발",
    "병신", "빙신", "븅신", "븽신", "병쉰", "좆", "존나", "졸라", "존니", "개새끼", "새끼", "새키",
    "쉐끼", "미친년", "미친놈", "지랄", "닥쳐", "꺼져", "꺼지라", "뒤져", "디져", "뒈져", "개년", "개놈",
    "창녀", "걸레", "썅", "쌍년", "쌍놈", "호구", "빡대가리", "또라이", "돌아이", "찐따", "한남", "한녀",
    "fuck", "shit", "bitch", "asshole", "bastard", "dick", "pussy",
    # 섹드립·성적 표현·신음
    "섹스", "쎅스", "섹드립", "섹시", "섹", "보지", "자지", "야동", "성교", "따먹", "강간", "성폭행",
    "음란", "성희롱", "자위", "포르노", "딸치", "딸딸이", "콘돔", "정액", "사정", "빨아", "만져", "가슴",
    "엉덩이", "벗어", "몸매", "오랄", "ㅂㅈ", "ㅈㅈ", "ㅅㅅ", "야설", "에로", "흥분", "꼴리", "꼴림",
    "앙아", "아앙", "앙앙", "어흐", "아흐", "으흐", "흐읏", "하앙", "응읏", "으흣", "흐응", "앙흣",
    "응흣", "하앗", "아앗", "으앗", "흣", "읏", "앟", "읗", "응기잇", "앙기모찌", "기모찌",
    "우응", "으응", "하응", "아응", "앙읏", "으읏", "하읏", "아읏", "신음",
    "오나홀", "딜도", "섹트", "조건만남", "원나잇", "몸캠", "야사", "노출", "도촬", "몰카",
    "ㅗㅜㅑ", "오우야", "ㅗㅗ", "ㅗ", "fuckyou",
    "porn", "sex", "nude", "boob", "hentai",
    # 부모욕·패드립
    "느금마", "느금", "느그애미", "느그엄마", "느그아비", "느그아빠", "니애미", "니애비", "니엄마", "니아빠",
    "엄마없", "아빠없", "부모없", "엠창", "애미", "애비", "에미", "에비", "고아", "호로", "호로새끼", "옘병",
    "가족욕", "패드립",
    # 일베·혐오·고인 모독·지역 비하
    "일베", "일베충", "베충이", "베충", "노무현", "운지", "부엉이바위", "노알라", "mc무현", "엠씨무현",
    "응디", "이기야", "이기노", "홍어", "전라디언", "개대중", "슨상", "슨상님", "광주폭동", "일밍",
    "우흥", "두부외상", "부엉이", "노짱", "노통", "봉하", "무현", "노무쿤", "중력절", "따봉충",
    "북딱", "딱좋노", "딱좋다", "딱이기야", "이기야노", "노알", "무현이", "봉하마을", "기분딱", "기분좋노",
    "그성별", "피싸개", "보빨", "설거지론", "퐁퐁", "퐁퐁남", "도태남", "한남충", "김치년", "된장년",
    "틀니", "개돼지", "쌍도", "라도", "홍어족", "통구이", "섬노예", "폭도",
    # 괴롭힘·외모/능력 비하·자해
    "장애인", "틀딱", "급식충", "맘충", "김치녀", "된장녀", "못생", "돼지년", "역겹", "쓰레기", "죽어", "자살", "망해라",
    "개찐따", "왕따", "병맛", "멍청이", "바보", "등신", "머저리", "한심",
    "개못생", "못생겼", "추함", "추하다", "역겹다", "토나와", "구토나와", "꺼져버려", "뒤져라",
    "망해", "해체해", "탈퇴해", "나락", "자살해", "목매", "투신", "자해",
    # 일본어 욕설
    "ばか", "バカ", "바카", "くそ", "クソ", "쿠소", "しね", "死ね", "시네", "あほ", "アホ", "아호",
    "きもい", "キモイ", "키모이", "うざい", "ウザイ", "우자이", "ぶす", "ブス", "ちくしょう", "칙쇼",
    "まんこ", "ちんこ", "くたばれ", "やろう", "야로",
    # 영어 욕설·한글 변형
    "뻡규", "뻣큐", "뻐큐", "뻑큐", "뻐규", "퍽유", "퍽큐", "퍼큐", "뻐킹", "펔킹", "마더퍼커", "왓더퍽",
    "빗치", "비치녀", "애스홀", "디크", "fck", "fuk", "fvck", "fuxk", "sh1t", "b1tch", "wtf", "stfu",
    "kys", "cunt", "slut", "whore", "retard", "faggot", "nigger", "nigga", "motherfucker",
]

BLOCKED_CHOSEONG_LONG = [
    "ㄴㄱㅁ", "ㄴㄱㅇㅁ", "ㄴㄱㅇㅂ", "ㄴㅇㅁ", "ㄴㅇㅂ", "ㅇㅁㅊ", "ㅇㅁㄷㅈ", "ㅇㅂㄷㅈ",
    "ㅇㅁㅇ", "ㅇㅂㅇ", "ㅂㅁㅇ", "ㅎㄹㅅㄲ", "ㅁㅊㄴ", "ㄱㅅㄲ", "ㄸㄹㅇ",
    "ㅇㅂㅊ", "ㅂㅊㅇ", "ㄴㅁㅎ", "ㄴㅇㄹ", "ㅂㅇㅇㅂㅇ", "ㅁㅈㄹ", "ㅈㅅㅎ", "ㄴㄹㄱ",
]
BLOCKED_CHOSEONG_RAW = [
    "ㅅㅂ", "ㅆㅂ", "ㅅㅍ", "ㅆㅍ", "ㅅㅃ", "ㅆㅃ", "ㅂㅅ", "ㅈㄹ", "ㅈㄴ", "ㅅㄲ",
    "ㅅㅅ", "ㅂㅈ", "ㅈㅈ", "ㄷㅈ", "ㅃㅋ", "ㅃㄱ", "ㅍㅋ", "ㅍㅇ",
]


def to_choseong(s: str) -> str:
    out = []
    for ch in s:
        code = ord(ch)
        if 0xAC00 <= code <= 0xD7A3:
            out.append(CHOSEONG[(code - 0xAC00) // 588])
        elif "ㄱ" <= ch <= "ㅎ":
            out.append(ch)
    return "".join(out)


def normalize_for_filter(raw: str) -> str:
    # 한글 호환 자모(ㄱ-ㅎ, ㅏ-ㅣ)는 NFKC 시 첫가끝(U+11xx)으로 바뀌므로 보존하고,
    # 영문/숫자/전각 기호만 NFKC 정규화
    out = []
    for ch in (raw or ""):
        code = ord(ch)
        if 0x3131 <= code <= 0x318E or 0xAC00 <= code <= 0xD7A3:
            out.append(ch)
        else:
            out.append(unicodedata.normalize("NFKC", ch))
    s = "".join(out)
    # 제로폭/보이지 않는 제어문자 제거 (시​발 등 우회 차단)
    s = re.sub(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]", "", s)
    return s


SAFE_WORD_EXCEPTIONS = ("섹션", "시바견", "한남동", "가슴", "노출", "사정")


def _mask_safe_words(s: str) -> str:
    """금칙어 오탐 예외: 일상 단어는 같은 길이의 자리표시자로 가려 금칙어 검사에서 제외."""
    for w in SAFE_WORD_EXCEPTIONS:
        if w in s:
            s = s.replace(w, "□" * len(w))
    return s


def is_blocked_text(raw: str) -> bool:
    s = _mask_safe_words(normalize_for_filter(raw))
    low = s.lower()
    # 숫자/특수기호 우회 영문 욕설 정규화 (sh1t, f*ck, b!tch, a$$hole 등)
    leet = (
        low.replace("@", "a")
           .replace("$", "s")
           .replace("!", "i")
           .replace("1", "i")
           .replace("0", "o")
           .replace("3", "e")
           .replace("*", "")
    )
    clean = re.sub(r"[\s.,\-_!?~*^/\\0-9·ㆍ•'`\"()\[\]{}<>|]+", "", low)
    clean_leet = re.sub(r"[^a-z]+", "", leet)
    clean_dedup = re.sub(r"(.)\1{2,}", r"\1", clean)
    if any(w.lower() in clean or w.lower() in clean_dedup for w in BLOCKED_WORDS):
        return True
    eng_blocked = ("fuck", "shit", "bitch", "asshole", "bastard", "dick", "pussy", "fck", "stfu")
    if any(ew in clean_leet for ew in eng_blocked):
        return True
    # 영문 f*ck / s*it / c*ck 등 별표 마스킹 형태
    if re.search(r"f[^a-z]{0,2}[u*][^a-z]{0,2}c[^a-z]{0,2}k|s[^a-z]{0,2}h[^a-z]{0,2}[i1*][^a-z]{0,2}t", low):
        return True
    cho = to_choseong(clean)
    has_jamo = bool(re.search(r"[ㄱ-ㅎㅏ-ㅣ]", clean))
    # 3글자 초성 중 일상어 오탐 가능 패턴(ㄴㄹㄱ 등)은 실제 초성 자모가 섞였을 때만 검사
    jamo_only_long = {"ㄴㄹㄱ"}
    if any(p in cho for p in BLOCKED_CHOSEONG_LONG if p not in jamo_only_long):
        return True
    if has_jamo and any(p in cho for p in jamo_only_long):
        return True
    # 2글자 초성 욕설은 실제로 초성 자모(ㄱ-ㅎ)가 섞여 있을 때만 검사 ('서비스' 오탐 방지)
    if has_jamo and any(p in cho for p in BLOCKED_CHOSEONG_RAW):
        return True
    # 단독 ㅇㅂ, ㅗㅜㅑ 등 차단
    if re.search(r"(^|[^가-힣ㄱ-ㅎ])(ㅇㅂ|ㅇㅎ|ㄷㅅ)([^가-힣ㄱ-ㅎ]|$)", s):
        return True
    if "ㅗㅜㅑ" in clean or "ㅗ" in clean:
        return True
    compact = re.sub(r"[\s.,\-_!?~*^/\\·ㆍ•'`\"()\[\]{}<>|]+", "", low)
    compact_dedup = re.sub(r"(.)\1+", r"\1", compact)
    if re.search(r"([섹쎅]|ㅅ)[가-힣ㄱ-ㅎ]{0,2}(시|씨|ㅅ|ㅆ)(ㅂ|발|바|팔|빠)", compact):
        return True
    if re.search(r"(시|씨)[ㅂㅃㅍ]|(병|빙|븅)[ㅅㅆ]|(지)[ㄹ]|(새)[ㄲ]|(존)[ㄴ]|(애|에)[미비]", compact):
        return True
    if re.search(r"(시|씨)[이]+(발|바|팔|빠)|시발|씨발", compact_dedup):
        return True
    if re.search(r"(시|씨)이*발", compact_dedup):
        return True
    if re.search(r"s[^a-z]{0,2}[h*][^a-z]{0,2}[i1*][^a-z]{0,2}t|f[^a-z]{0,2}[u*][^a-z]{0,2}[c*][^a-z]{0,2}k", low):
        return True
    if re.search(r"(뻡|뻣|뻐|뻑|퍽|퍼)[규큐유킹]|(바|빠)카|쿠소", compact):
        return True
    if re.search(r"(앙|아|어|으|흐|하|응)[ㅎㅇ]*[앙흐읏흣앗앟읗]+", compact):
        if not re.search(r"(좋아|고마|맞아|괜찮|이해|아아$|어어$)", compact):
            if re.search(r"(앙|흐|읏|흣|앟|읗|어흐|아흐|으흐|하앙|아앙|앙아|앙앙)", compact):
                return True
    return False


def _init_db_schema(conn):
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS chats (
            id TEXT PRIMARY KEY,
            nick TEXT NOT NULL,
            text TEXT NOT NULL,
            time_label TEXT NOT NULL,
            is_admin INTEGER NOT NULL DEFAULT 0,
            user_id TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        )
        """
    )
    ccols = {r[1] for r in conn.execute("PRAGMA table_info(chats)").fetchall()}
    if "is_admin" not in ccols:
        conn.execute("ALTER TABLE chats ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
    if "user_id" not in ccols:
        conn.execute("ALTER TABLE chats ADD COLUMN user_id TEXT NOT NULL DEFAULT ''")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS notices (
            id TEXT PRIMARY KEY,
            text TEXT NOT NULL,
            time_label TEXT NOT NULL,
            created_at INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS chat_bans (
            user_id TEXT PRIMARY KEY,
            banned_until INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS photos (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            mime TEXT NOT NULL,
            data BLOB NOT NULL,
            created_at INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY,
            chat_id TEXT NOT NULL,
            chat_nick TEXT NOT NULL,
            chat_text TEXT NOT NULL,
            reason TEXT NOT NULL,
            reporter TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            UNIQUE(chat_id, reporter)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS user_events (
            user_id TEXT NOT NULL,
            date_key TEXT NOT NULL,
            text TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (user_id, date_key)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS bug_reports (
            id TEXT PRIMARY KEY,
            text TEXT NOT NULL,
            time_label TEXT NOT NULL,
            reporter TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            acked INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        )
        """
    )
    cols = {r[1] for r in conn.execute("PRAGMA table_info(bug_reports)").fetchall()}
    if "status" not in cols:
        conn.execute("ALTER TABLE bug_reports ADD COLUMN status TEXT NOT NULL DEFAULT 'open'")
    if "acked" not in cols:
        conn.execute("ALTER TABLE bug_reports ADD COLUMN acked INTEGER NOT NULL DEFAULT 0")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS login_attempts (
            key TEXT PRIMARY KEY,
            fail_count INTEGER NOT NULL DEFAULT 0,
            locked_until INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS arcade_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            game_id TEXT NOT NULL,
            nickname TEXT NOT NULL,
            score REAL NOT NULL,
            metric_display TEXT NOT NULL,
            detail TEXT NOT NULL DEFAULT '',
            ip_hash TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_arcade_scores_game ON arcade_scores (game_id, score)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_arcade_scores_ip ON arcade_scores (ip_hash, created_at)"
    )
    # 관리자 전용 일별 접속자 통계: 방문자 1명(IP+UA 해시)당 하루 1행, 원본 IP는 저장하지 않음
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS daily_visits (
            day TEXT NOT NULL,
            visitor_hash TEXT NOT NULL,
            site_pv INTEGER NOT NULL DEFAULT 0,
            arcade_pv INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (day, visitor_hash)
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_daily_visits_day ON daily_visits (day)"
    )


DB_INIT_LOCK = threading.Lock()
_db_initialized = False


def _open_db_connection():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


def init_db():
    """앱 시작 시 1회만 스키마 초기화 + WAL 모드 설정 (예전에는 get_db()마다 DDL 12회 실행)."""
    global _db_initialized
    with DB_INIT_LOCK:
        if _db_initialized:
            return
        conn = sqlite3.connect(DB_PATH, timeout=10)
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute("PRAGMA busy_timeout=5000")
            _init_db_schema(conn)
            conn.commit()
        finally:
            conn.close()
        _db_initialized = True


def get_db():
    """요청 단위로 재사용하는 SQLite 연결 (teardown에서 닫힘)."""
    conn = getattr(g, "_db", None)
    if conn is None:
        conn = _open_db_connection()
        g._db = conn
    return conn


@app.teardown_appcontext
def _close_db(exc):
    conn = g.pop("_db", None)
    if conn is not None:
        try:
            conn.close()
        except Exception:
            pass


def _load_or_create_secret_key():
    """SECRET_KEY 고정: 환경변수 → DB settings → 최초 1회 생성 후 DB에 영구 저장."""
    if _ENV_SECRET_KEY:
        app.secret_key = _ENV_SECRET_KEY
        return
    try:
        conn = sqlite3.connect(DB_PATH, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            row = conn.execute("SELECT value FROM settings WHERE key = 'secret_key'").fetchone()
            if row and row["value"]:
                app.secret_key = row["value"]
                return
            key = secrets.token_hex(32)
            conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('secret_key', ?)", (key,))
            conn.commit()
            row = conn.execute("SELECT value FROM settings WHERE key = 'secret_key'").fetchone()
            app.secret_key = row["value"] if row and row["value"] else key
        finally:
            conn.close()
    except Exception:
        pass


# ===== 공개 쓰기 API 레이트리밋 (프로세스 내 슬라이딩 윈도우) =====
_rl_lock = threading.Lock()
_rl_buckets = {}


def _rate_limit(bucket, limit, window_sec):
    """True면 허용, False면 429. (버킷, 클라이언트 IP) 기준 슬라이딩 윈도우."""
    key = (bucket, _client_key())
    now = time.monotonic()
    with _rl_lock:
        arr = _rl_buckets.get(key)
        if arr is None:
            arr = []
            _rl_buckets[key] = arr
        cutoff = now - window_sec
        if arr and arr[0] < cutoff:
            keep_from = 0
            for i, t in enumerate(arr):
                if t >= cutoff:
                    keep_from = i
                    break
            else:
                keep_from = len(arr)
            del arr[:keep_from]
        if len(_rl_buckets) > 5000:
            for k in [k for k, v in list(_rl_buckets.items()) if not v or v[-1] < cutoff][:2500]:
                _rl_buckets.pop(k, None)
        if len(arr) >= limit:
            return False
        arr.append(now)
        return True


def _valid_ip(candidate: str):
    try:
        return str(ipaddress.ip_address((candidate or "").strip()))
    except ValueError:
        return None


def _client_key() -> str:
    """신뢰할 수 있는 클라이언트 IP.

    PythonAnywhere 로드밸런서는 X-Real-IP에 실제 IP를 세팅하고, X-Forwarded-For의 마지막 항목은
    'LB가 요청을 받은 상대 IP'로 보장한다. 클라이언트가 임의로 넣은 앞쪽 항목은 신뢰하지 않는다.
    """
    xff = request.headers.get("X-Forwarded-For") or ""
    parts = [p.strip() for p in xff.split(",") if p.strip()]
    last_xff = _valid_ip(parts[-1]) if parts else None
    xri = _valid_ip(request.headers.get("X-Real-IP") or "")
    if last_xff:
        return last_xff
    if xri:
        return xri
    return _valid_ip(request.remote_addr or "") or "unknown"


def _kst_today() -> str:
    """한국시간(KST) 기준 오늘 날짜 YYYY-MM-DD."""
    return datetime.now(KST).strftime("%Y-%m-%d")


def _is_bot_user_agent(ua: str) -> bool:
    """User-Agent가 비어 있거나 봇·프리뷰 크롤러면 True."""
    if not ua or not ua.strip():
        return True
    low = ua.lower()
    return any(marker in low for marker in VISIT_BOT_MARKERS)


def _visitor_hash(day: str, ip: str, ua: str) -> str:
    """일별 salt(서버 secret_key + 날짜)를 섞은 SHA-256 해시.

    - 원본 IP/UA는 DB에 저장하지 않음.
    - 날짜가 salt에 들어가므로 같은 사람이라도 날짜 간에 같은 해시로 묶이지 않음.
    """
    raw = "daily_visits|{key}|{day}|{ip}|{ua}".format(
        key=app.secret_key, day=day, ip=ip, ua=ua
    )
    return hashlib.sha256(raw.encode("utf-8", "ignore")).hexdigest()


def _record_visit(scope: str) -> None:
    """페이지 방문을 daily_visits에 누적. 실패해도 페이지 응답은 절대 깨지지 않음."""
    try:
        if scope not in ("site", "arcade"):
            return
        # 관리자 세션은 통계에서 제외
        if is_owner():
            return
        ua = (request.headers.get("User-Agent") or "").strip()
        if _is_bot_user_agent(ua):
            return
        day = _kst_today()
        vh = _visitor_hash(day, _client_key(), ua)
        site_add = 1 if scope == "site" else 0
        arcade_add = 1 if scope == "arcade" else 0
        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO daily_visits (day, visitor_hash, site_pv, arcade_pv)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(day, visitor_hash) DO UPDATE SET
                    site_pv = site_pv + excluded.site_pv,
                    arcade_pv = arcade_pv + excluded.arcade_pv
                """,
                (day, vh, site_add, arcade_add),
            )
            conn.commit()
    except Exception:
        # 통계 기록 실패가 페이지 제공을 막지 않도록 조용히 로그만 남김
        try:
            app.logger.exception("daily visit record failed (scope=%s)", scope)
        except Exception:
            pass



def _verify_admin_password(conn, pw: str) -> bool:
    if not pw:
        return False
    srow = conn.execute("SELECT value FROM settings WHERE key = 'admin_password_hash'").fetchone()
    if srow and srow["value"]:
        return check_password_hash(srow["value"], pw)
    return bool(ADMIN_PASSWORD) and hmac.compare_digest(pw, ADMIN_PASSWORD)

def is_owner() -> bool:
    return bool(session.get("is_admin"))


@app.post("/api/admin/login")
def admin_login():
    body = request.get_json(silent=True) or {}
    pw = str(body.get("password") or "")
    if len(pw) > 128:
        return jsonify(ok=False, error="비밀번호가 너무 길어요."), 400
    now = int(time.time())
    key = _client_key()
    with get_db() as conn:
        row = conn.execute(
            "SELECT fail_count, locked_until FROM login_attempts WHERE key = ?",
            (key,),
        ).fetchone()
        if row and row["locked_until"] > now:
            remain = max(1, row["locked_until"] - now)
            return jsonify(ok=False, error=f"비밀번호를 여러 번 틀려 {remain}초 뒤 다시 시도해 주세요."), 429
        if _verify_admin_password(conn, pw):
            conn.execute("DELETE FROM login_attempts WHERE key = ?", (key,))
            session["is_admin"] = True
            return jsonify(ok=True, is_owner=True, role="owner")
        fails = (row["fail_count"] if row else 0) + 1
        locked_until = now + 600 if fails >= 5 else 0
        conn.execute(
            """
            INSERT INTO login_attempts (key, fail_count, locked_until, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              fail_count = excluded.fail_count,
              locked_until = excluded.locked_until,
              updated_at = excluded.updated_at
            """,
            (key, 0 if locked_until else fails, locked_until, now),
        )
        if locked_until:
            return jsonify(ok=False, error="비밀번호를 5번 틀려 10분간 로그인이 잠겼어요."), 429
    return jsonify(ok=False, error=f"비밀번호가 맞지 않아요. ({fails}/5)"), 401




@app.post("/api/admin/password")
def admin_change_password():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 비밀번호를 바꿀 수 있어요."), 403
    if not _rate_limit("admin-password", 5, 600):
        return jsonify(ok=False, error="요청이 너무 많아요. 잠시 후 다시 시도해 주세요."), 429
    body = request.get_json(silent=True) or {}
    cur_pw = str(body.get("current_password") or "")
    new_pw = str(body.get("new_password") or "")
    if len(cur_pw) > 128:
        return jsonify(ok=False, error="현재 비밀번호가 너무 길어요."), 400
    if len(new_pw) < 6:
        return jsonify(ok=False, error="새 비밀번호는 6자 이상으로 입력해 주세요."), 400
    if len(new_pw) > 128:
        return jsonify(ok=False, error="비밀번호가 너무 길어요."), 400
    with get_db() as conn:
        if not _verify_admin_password(conn, cur_pw):
            return jsonify(ok=False, error="현재 비밀번호가 맞지 않아요."), 403
        pw_hash = generate_password_hash(new_pw)
        conn.execute(
            """
            INSERT INTO settings (key, value) VALUES ('admin_password_hash', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (pw_hash,),
        )
        conn.execute("DELETE FROM login_attempts")
    return jsonify(ok=True, message="비밀번호가 안전하게 변경됐어요!")


@app.post("/api/admin/logout")
def admin_logout():
    session.pop("is_admin", None)
    return jsonify(ok=True, is_owner=False, role="member")


def get_chats(conn):
    rows = conn.execute(
        "SELECT id, nick, text, time_label, is_admin FROM chats ORDER BY created_at DESC LIMIT 200"
    ).fetchall()
    return [dict(r) for r in rows]


def get_photo_meta(conn):
    rows = conn.execute(
        "SELECT id, name, created_at FROM photos ORDER BY created_at DESC LIMIT 200"
    ).fetchall()
    return [dict(r) for r in rows]


def get_notices(conn):
    rows = conn.execute(
        "SELECT id, text, time_label, created_at FROM notices ORDER BY created_at DESC LIMIT 10"
    ).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/load")
def load():
    with get_db() as conn:
        payload = dict(chats=get_chats(conn), photos=get_photo_meta(conn), notices=get_notices(conn))
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    etag = '"' + hashlib.sha256(body.encode("utf-8")).hexdigest()[:24] + '"'
    inm = request.headers.get("If-None-Match") or ""
    if etag in [t.strip() for t in inm.split(",")] or inm.strip() == "*":
        resp = Response(status=304)
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "no-cache"
        return resp
    resp = Response(body, mimetype="application/json")
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/api/me")
def me():
    enabled, message = get_maintenance_state()
    return jsonify(
        role="owner" if is_owner() else "member",
        is_owner=is_owner(),
        maintenance=enabled,
        maintenance_message=message,
    )


@app.get("/api/health")
def health():
    enabled, _ = get_maintenance_state()
    return jsonify(ok=True, maintenance=enabled, time=int(time.time()))


@app.get("/api/maintenance")
def get_maintenance():
    enabled, message = get_maintenance_state()
    return jsonify(ok=True, enabled=enabled, message=message, is_owner=is_owner())


@app.get("/api/admin/visits")
def admin_visits():
    """관리자 전용: 한국시간 기준 오늘·어제·최근 14일 일별 접속자(UV) 및 조회수(PV)."""
    if not is_owner():
        resp = jsonify(ok=False, error="관리자만 볼 수 있어요.")
        resp.status_code = 403
        resp.headers["Cache-Control"] = "no-store"
        return resp

    now_kst = datetime.now(KST)
    today_date = now_kst.date()
    today = today_date.isoformat()
    yesterday = (today_date - timedelta(days=1)).isoformat()
    start_date = today_date - timedelta(days=VISIT_RECENT_DAYS - 1)
    start = start_date.isoformat()

    with get_db() as conn:
        rows = conn.execute(
            "SELECT day, COUNT(*) AS uv, "
            "COALESCE(SUM(site_pv), 0) AS site_pv, "
            "COALESCE(SUM(arcade_pv), 0) AS arcade_pv, "
            "COALESCE(SUM(site_pv + arcade_pv), 0) AS pv "
            "FROM daily_visits WHERE day >= ? AND day <= ? GROUP BY day",
            (start, today),
        ).fetchall()
        total_row = conn.execute(
            "SELECT COALESCE(SUM(site_pv + arcade_pv), 0) AS total FROM daily_visits"
        ).fetchone()
        first_row = conn.execute("SELECT MIN(day) AS first_day FROM daily_visits").fetchone()

    by_day = {r["day"]: r for r in rows}

    def _entry(day: str) -> dict:
        r = by_day.get(day)
        if r is None:
            return {"day": day, "uv": 0, "pv": 0, "site_pv": 0, "arcade_pv": 0}
        return {
            "day": day,
            "uv": int(r["uv"]),
            "pv": int(r["pv"]),
            "site_pv": int(r["site_pv"]),
            "arcade_pv": int(r["arcade_pv"]),
        }

    days = [_entry((start_date + timedelta(days=i)).isoformat()) for i in range(VISIT_RECENT_DAYS)]
    today_entry = _entry(today)
    yesterday_entry = _entry(yesterday)
    sum_14d_uv = sum(d["uv"] for d in days)
    sum_14d_pv = sum(d["pv"] for d in days)
    first_day = (first_row["first_day"] if first_row and first_row["first_day"] else None) or today
    if first_day == today:
        note = "오늘부터 집계 시작"
    else:
        note = first_day + "부터 집계 시작"

    resp = jsonify(
        ok=True,
        today=today_entry,
        yesterday=yesterday_entry,
        days=days,
        sum_14d_uv=int(sum_14d_uv),
        sum_14d_pv=int(sum_14d_pv),
        total_all_pv=int(total_row["total"] if total_row else 0),
        first_day=first_day,
        note=note,
        generated_at=now_kst.isoformat(timespec="seconds"),
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/maintenance")
def set_maintenance():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 점검 모드를 바꿀 수 있어요."), 403
    body = request.get_json(silent=True) or {}
    raw = body.get("enabled")
    if isinstance(raw, bool):
        enabled = raw
    elif isinstance(raw, (int, float)):
        enabled = bool(raw)
    elif isinstance(raw, str):
        enabled = raw.strip().lower() in ("1", "true", "on", "yes")
    else:
        return jsonify(ok=False, error="enabled 값이 필요해요."), 400
    with get_db() as conn:
        _set_setting(conn, "maintenance_mode", "1" if enabled else "0")
        if "message" in body:
            msg = str(body.get("message") or "").strip()[:200]
            _set_setting(conn, "maintenance_message", msg or MAINTENANCE_DEFAULT_MESSAGE)
        conn.commit()
        message = (_get_setting(conn, "maintenance_message", "") or "").strip() or MAINTENANCE_DEFAULT_MESSAGE
    invalidate_maintenance_cache()
    return jsonify(ok=True, enabled=enabled, message=message)


@app.post("/api/chat")
def add_chat():
    uid = get_uid()
    body = request.get_json(silent=True) or {}
    nick = str(body.get("nick") or "리마인").strip()[:16] or "리마인"
    text = str(body.get("text") or "").strip()[:200]
    time_label = str(body.get("time_label") or "").strip()[:20]
    if not text:
        return jsonify(ok=False, error="내용을 입력해 주세요."), 400
    if is_blocked_text(nick) or is_blocked_text(text):
        return jsonify(ok=False, error="비속어·성적 표현·신음·혐오·패드립이 포함되어 등록할 수 없어요."), 400
    if re.search(r"(.)\1{9,}", text):
        return jsonify(ok=False, error="같은 글자를 너무 많이 반복한 도배는 등록할 수 없어요."), 400
    now_ms = int(time.time() * 1000)
    admin_flag = 1 if is_owner() else 0
    with get_db() as conn:
        if not admin_flag:
            ban = conn.execute(
                "SELECT banned_until FROM chat_bans WHERE user_id = ?",
                (uid,),
            ).fetchone()
            if ban and ban["banned_until"] > now_ms:
                left = (ban["banned_until"] - now_ms + 999) // 1000
                return jsonify(ok=False, error=f"도배로 인해 2분간 채팅이 제한됐어요. ({left}초 남음)"), 429
            recent = conn.execute(
                "SELECT text, created_at FROM chats WHERE user_id = ? ORDER BY created_at DESC LIMIT 12",
                (uid,),
            ).fetchall()
            # 규칙 1: 똑같은 내용을 연속으로 6개 보내면 2분 제한
            same_streak = 0
            for r in recent:
                if r["text"] == text:
                    same_streak += 1
                else:
                    break
            # 규칙 2: 최근 2분 이내에 서로 다른 내용으로도 6개(총 12개)를 연달아 몰아 보내면 2분 제한
            recent_2m = [r for r in recent if (now_ms - r["created_at"]) < 120_000]
            if same_streak >= 5 or len(recent_2m) >= 11:
                banned_until = now_ms + 120_000
                conn.execute(
                    "INSERT INTO chat_bans (user_id, banned_until) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET banned_until = excluded.banned_until",
                    (uid, banned_until),
                )
                conn.commit()
                msg = "같은 내용을 6번 연속 보내서 2분간 채팅이 제한됐어요." if same_streak >= 5 else "연속 도배가 감지되어 2분간 채팅이 제한됐어요."
                return jsonify(ok=False, error=msg), 429
        cid = f"c_{now_ms}_{os.urandom(3).hex()}"
        conn.execute(
            "INSERT INTO chats (id, nick, text, time_label, is_admin, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (cid, nick, text, time_label, admin_flag, uid, now_ms),
        )
        conn.commit()
        return jsonify(ok=True, chats=get_chats(conn))


@app.post("/api/notices")
def add_notice():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 공지를 등록할 수 있어요."), 403
    body = request.get_json(silent=True) or {}
    text = str(body.get("text") or "").strip()[:300]
    time_label = str(body.get("time_label") or "").strip()[:20]
    if not text:
        return jsonify(ok=False, error="공지 내용을 입력해 주세요."), 400
    nid = f"n_{int(time.time() * 1000)}_{os.urandom(3).hex()}"
    with get_db() as conn:
        conn.execute(
            "INSERT INTO notices (id, text, time_label, created_at) VALUES (?, ?, ?, ?)",
            (nid, text, time_label, int(time.time() * 1000)),
        )
        conn.commit()
        return jsonify(ok=True, notices=get_notices(conn))


@app.delete("/api/notices/<nid>")
def delete_notice(nid):
    if not is_owner():
        return jsonify(ok=False, error="관리자만 삭제할 수 있어요."), 403
    with get_db() as conn:
        conn.execute("DELETE FROM notices WHERE id = ?", (nid,))
        conn.commit()
        return jsonify(ok=True, notices=get_notices(conn))


@app.delete("/api/chat/<cid>")
def delete_chat(cid):
    if not is_owner():
        return jsonify(ok=False, error="관리자만 삭제할 수 있어요."), 403
    with get_db() as conn:
        conn.execute("DELETE FROM chats WHERE id = ?", (cid,))
        conn.execute("DELETE FROM reports WHERE chat_id = ?", (cid,))
        conn.commit()
        return jsonify(ok=True, chats=get_chats(conn), reports=get_reports(conn))


def get_reports(conn):
    rows = conn.execute(
        "SELECT id, chat_id, chat_nick, chat_text, reason, created_at FROM reports ORDER BY created_at DESC LIMIT 100"
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/chat/<cid>/report")
def report_chat(cid):
    reporter = get_uid()
    if not _rate_limit("report", 12, 300):
        return jsonify(ok=False, error="신고 요청이 너무 많아요. 잠시 후 다시 시도해 주세요."), 429
    body = request.get_json(silent=True) or {}
    reason = str(body.get("reason") or "부적절한 내용").strip()[:80] or "부적절한 내용"
    with get_db() as conn:
        row = conn.execute("SELECT nick, text FROM chats WHERE id = ?", (cid,)).fetchone()
        if not row:
            return jsonify(ok=False, error="이미 삭제된 글이에요."), 404
        rid = f"r_{int(time.time() * 1000)}_{os.urandom(3).hex()}"
        try:
            conn.execute(
                "INSERT INTO reports (id, chat_id, chat_nick, chat_text, reason, reporter, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (rid, cid, row["nick"], row["text"], reason, reporter, int(time.time() * 1000)),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            return jsonify(ok=True, already=True, message="이미 신고하신 글이에요.")
        return jsonify(ok=True, message="신고가 관리자에게 전달됐어요.")


@app.get("/api/reports")
def list_reports():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 볼 수 있어요."), 403
    with get_db() as conn:
        return jsonify(ok=True, reports=get_reports(conn))


@app.delete("/api/reports/<rid>")
def dismiss_report(rid):
    if not is_owner():
        return jsonify(ok=False, error="관리자만 처리할 수 있어요."), 403
    with get_db() as conn:
        conn.execute("DELETE FROM reports WHERE id = ?", (rid,))
        conn.commit()
        return jsonify(ok=True, reports=get_reports(conn))


def get_my_events(conn, uid: str):
    rows = conn.execute(
        "SELECT date_key, text FROM user_events WHERE user_id = ?",
        (uid,),
    ).fetchall()
    return {r["date_key"]: r["text"] for r in rows}


@app.get("/api/my-events")
def list_my_events():
    uid = get_uid()
    with get_db() as conn:
        return jsonify(ok=True, events=get_my_events(conn, uid))


@app.post("/api/my-events")
def save_my_event():
    uid = get_uid()
    if not _rate_limit("my-events", 30, 60):
        return jsonify(ok=False, error="요청이 너무 많아요. 잠시 후 다시 시도해 주세요."), 429
    body = request.get_json(silent=True) or {}
    date_key = str(body.get("date_key") or "").strip()[:10]
    # 저장형 XSS 차단: 서버에서 <> 등 위험 문자를 제거하고 길이를 제한
    text = _arcade_clean_text(body.get("text"), 60)
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_key) or not text:
        return jsonify(ok=False, error="날짜와 내용을 확인해 주세요."), 400
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO user_events (user_id, date_key, text, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, date_key) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at
            """,
            (uid, date_key, text, int(time.time() * 1000)),
        )
        conn.commit()
        return jsonify(ok=True, events=get_my_events(conn, uid))


@app.delete("/api/my-events/<date_key>")
def delete_my_event(date_key):
    uid = get_uid()
    with get_db() as conn:
        conn.execute(
            "DELETE FROM user_events WHERE user_id = ? AND date_key = ?",
            (uid, date_key),
        )
        conn.commit()
        return jsonify(ok=True, events=get_my_events(conn, uid))


def get_bugs(conn):
    rows = conn.execute(
        "SELECT id, text, time_label, status, created_at FROM bug_reports WHERE status = 'open' ORDER BY created_at DESC LIMIT 100"
    ).fetchall()
    return [dict(r) for r in rows]


def get_my_bugs(conn, uid: str):
    rows = conn.execute(
        "SELECT id, text, time_label, status FROM bug_reports WHERE reporter = ? AND acked = 0 ORDER BY created_at DESC LIMIT 30",
        (uid,),
    ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/bugs")
def submit_bug():
    uid = get_uid()
    if not _rate_limit("bugs", 8, 300):
        return jsonify(ok=False, error="버그 신고가 너무 많아요. 잠시 후 다시 시도해 주세요."), 429
    body = request.get_json(silent=True) or {}
    text = str(body.get("text") or "").strip()[:300]
    time_label = str(body.get("time_label") or "").strip()[:20]
    if not text:
        return jsonify(ok=False, error="버그 내용을 적어 주세요."), 400
    if is_blocked_text(text):
        return jsonify(ok=False, error="비속어·성적 표현·신음·혐오·패드립이 포함되어 보낼 수 없어요."), 400
    bid = f"b_{int(time.time() * 1000)}_{os.urandom(3).hex()}"
    with get_db() as conn:
        conn.execute(
            "INSERT INTO bug_reports (id, text, time_label, reporter, status, acked, created_at) VALUES (?, ?, ?, ?, 'open', 0, ?)",
            (bid, text, time_label, uid, int(time.time() * 1000)),
        )
        conn.commit()
        return jsonify(ok=True, message="버그 신고가 관리자에게 전달됐어요!", my_bugs=get_my_bugs(conn, uid))


@app.get("/api/my-bugs")
def list_my_bugs():
    uid = get_uid()
    with get_db() as conn:
        return jsonify(ok=True, my_bugs=get_my_bugs(conn, uid))


@app.post("/api/my-bugs/<bid>/ack")
def ack_my_bug(bid):
    uid = get_uid()
    with get_db() as conn:
        conn.execute("UPDATE bug_reports SET acked = 1 WHERE id = ? AND reporter = ?", (bid, uid))
        conn.commit()
        return jsonify(ok=True, my_bugs=get_my_bugs(conn, uid))


@app.get("/api/bugs")
def list_bugs():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 볼 수 있어요."), 403
    with get_db() as conn:
        return jsonify(ok=True, bugs=get_bugs(conn))


@app.delete("/api/bugs/<bid>")
def delete_bug(bid):
    if not is_owner():
        return jsonify(ok=False, error="관리자만 처리할 수 있어요."), 403
    with get_db() as conn:
        conn.execute("UPDATE bug_reports SET status = 'done' WHERE id = ?", (bid,))
        conn.commit()
        return jsonify(ok=True, bugs=get_bugs(conn))


@app.post("/api/photos")
def upload_photo():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 사진을 올릴 수 있어요."), 403
    body = request.get_json(silent=True) or {}
    data_url = str(body.get("data_url") or "")
    name = str(body.get("name") or "rescene.jpg").strip()[:60]
    m = re.match(r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$", data_url)
    if not m:
        return jsonify(ok=False, error="지원하는 이미지 형식이 아니에요."), 400
    mime = m.group(1)
    try:
        raw = base64.b64decode(m.group(2))
    except Exception:
        return jsonify(ok=False, error="이미지 처리에 실패했어요."), 400
    if len(raw) > 150_000:
        return jsonify(ok=False, error="이미지 용량이 너무 커요. (150KB 이하)"), 400
    pid = f"p_{int(time.time() * 1000)}_{os.urandom(3).hex()}"
    with get_db() as conn:
        conn.execute(
            "INSERT INTO photos (id, name, mime, data, created_at) VALUES (?, ?, ?, ?, ?)",
            (pid, name, mime, raw, int(time.time() * 1000)),
        )
        conn.commit()
        return jsonify(ok=True, photos=get_photo_meta(conn))


@app.get("/api/photos/<pid>")
def get_photo(pid):
    with get_db() as conn:
        row = conn.execute("SELECT mime, data FROM photos WHERE id = ?", (pid,)).fetchone()
    if not row:
        return Response("Not found", status=404)
    data = row["data"] or b""
    etag = '"' + hashlib.sha256(data).hexdigest()[:24] + '"'
    inm = request.headers.get("If-None-Match") or ""
    if etag in [t.strip() for t in inm.split(",")] or inm.strip() == "*":
        resp = Response(status=304)
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "public, max-age=86400"
        return resp
    resp = Response(data, mimetype=row["mime"])
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp




@app.post("/api/photos/dedupe")
def dedupe_photos():
    if not is_owner():
        return jsonify(ok=False, error="관리자만 정리할 수 있어요."), 403
    import hashlib
    with get_db() as conn:
        rows = conn.execute("SELECT id, data FROM photos ORDER BY rowid ASC").fetchall()
        seen = set()
        to_delete = []
        for r in rows:
            h = hashlib.sha256(r["data"] or b"").hexdigest()
            if h in seen:
                to_delete.append(r["id"])
            else:
                seen.add(h)
        for pid in to_delete:
            conn.execute("DELETE FROM photos WHERE id = ?", (pid,))
        conn.commit()
        return jsonify(ok=True, removed=len(to_delete), photos=get_photo_meta(conn))


@app.delete("/api/photos/<pid>")
def delete_photo(pid):
    if not is_owner():
        return jsonify(ok=False, error="관리자만 삭제할 수 있어요."), 403
    with get_db() as conn:
        conn.execute("DELETE FROM photos WHERE id = ?", (pid,))
        conn.commit()
        return jsonify(ok=True, photos=get_photo_meta(conn))



# ===== /api/ 전용 JSON 에러 핸들러 (404 / 405 / 500 통일) =====
def _api_error(status: int, message: str):
    resp = jsonify(ok=False, error=message)
    resp.status_code = status
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.errorhandler(404)
def handle_404(err):
    if (request.path or "").startswith("/api/"):
        return _api_error(404, "요청한 API를 찾을 수 없어요.")
    return err


@app.errorhandler(405)
def handle_405(err):
    if (request.path or "").startswith("/api/"):
        return _api_error(405, "허용되지 않는 요청 방식이에요.")
    return err


@app.errorhandler(500)
def handle_500(err):
    try:
        app.logger.exception("unhandled error")
    except Exception:
        pass
    if (request.path or "").startswith("/api/"):
        return _api_error(500, "서버 오류가 발생했어요. 잠시 후 다시 시도해 주세요.")
    return err


# ===== 앱 시작 1회 초기화 (스키마 · WAL · SECRET_KEY 고정) =====
init_db()
_load_or_create_secret_key()
