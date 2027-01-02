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
import urllib.parse
import urllib.request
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


# ===== 👑 슈퍼 관리자 설정: 라이브(유저 공개) / 임시저장(draft) / 스냅샷(undo) =====
CONFIG_KEYS = ("site_config", "word_filter", "media_config", "rva_overrides")
NAV_TAB_KEYS = ("calendar", "news", "tracks", "media", "videos", "gallery", "members", "youtube", "bugs")
ADMIN_HISTORY_LIMIT = 20
FAR_FUTURE_MS = 4102444800000  # 2100-01-01 (영구 차단 표식)
YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,24}$")


def _clean_plain(raw, maxlen=200):
    """관리자 입력 정리: 제어문자 제거, 꺾쇠 제거(XSS 방지), 공백 정리, 길이 제한."""
    s = str(raw if raw is not None else "")
    s = "".join(ch for ch in s if ch >= " " or ch == "\t")
    s = s.replace("<", "").replace(">", "")
    s = re.sub(r"[ \t]+", " ", s).strip()
    return s[:maxlen]


def _clean_multiline(raw, maxlen=300):
    s = str(raw if raw is not None else "")
    s = "".join(ch for ch in s if ch >= " " or ch in "\n\t")
    s = s.replace("<", "").replace(">", "")
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s[:maxlen]


def _clean_url(raw, maxlen=300):
    s = str(raw or "").strip()
    if not s or not re.match(r"^https?://", s, re.I):
        return ""
    s = s.replace("<", "").replace(">", "").replace('"', "").replace("'", "").replace(" ", "")
    return s[:maxlen]


def _norm_color(raw):
    s = str(raw or "").strip()
    if re.fullmatch(r"#[0-9a-fA-F]{3}", s):
        s = "#" + "".join(c * 2 for c in s[1:])
    if re.fullmatch(r"#[0-9a-fA-F]{6}", s):
        return s.lower()
    return ""


def _clamp_float(raw, lo, hi, default, ndigits=2):
    try:
        v = float(raw)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(v):
        return default
    return round(min(hi, max(lo, v)), ndigits)


def _clamp_int(raw, lo, hi, default):
    try:
        v = int(round(float(raw)))
    except (TypeError, ValueError):
        return default
    return int(min(hi, max(lo, v)))


def _load_json(raw, default):
    if raw is None or raw == "":
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _dump_json(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def _site_config_defaults():
    return {
        "ticker_text": "", "hero_title": "", "hero_desc": "", "app_banner_text": "",
        "nav_config": [],
        "typography": {"scale": 1.0, "font": "default"},
        "ui_theme": {"accent": "", "radius": 20, "blur_scale": 1.0, "bg_dim": 0, "custom_css": ""},
    }


def _sanitize_nav_config(raw):
    out, seen = [], set()
    if isinstance(raw, list):
        for it in raw[:16]:
            if not isinstance(it, dict):
                continue
            k = str(it.get("key") or "").strip()
            if k not in NAV_TAB_KEYS or k in seen:
                continue
            seen.add(k)
            out.append({"key": k, "label": _clean_plain(it.get("label"), 24), "hidden": bool(it.get("hidden"))})
    return out


def _merge_site_config(raw):
    d = _site_config_defaults()
    if not isinstance(raw, dict):
        return d
    field_limits = {"ticker_text": 160, "hero_title": 60, "app_banner_text": 160}
    for k, lim in field_limits.items():
        if k in raw:
            d[k] = _clean_plain(raw.get(k), lim)
    if "hero_desc" in raw:
        d["hero_desc"] = _clean_multiline(raw.get("hero_desc"), 300)
    if "nav_config" in raw:
        d["nav_config"] = _sanitize_nav_config(raw.get("nav_config"))
    typo = raw.get("typography") if isinstance(raw.get("typography"), dict) else {}
    if typo:
        d["typography"]["scale"] = _clamp_float(typo.get("scale", 1.0), 0.85, 1.20, 1.0)
        f = str(typo.get("font") or "default").strip().lower()
        d["typography"]["font"] = f if f in ("default", "system", "round", "serif") else "default"
    uit = raw.get("ui_theme") if isinstance(raw.get("ui_theme"), dict) else {}
    if uit:
        if "accent" in uit:
            d["ui_theme"]["accent"] = _norm_color(uit.get("accent"))
        d["ui_theme"]["radius"] = _clamp_int(uit.get("radius", 20), 12, 32, 20)
        d["ui_theme"]["blur_scale"] = _clamp_float(uit.get("blur_scale", 1.0), 0.0, 2.0, 1.0)
        d["ui_theme"]["bg_dim"] = _clamp_int(uit.get("bg_dim", 0), 0, 60, 0)
        if "custom_css" in uit:
            css = str(uit.get("custom_css") or "")
            css = re.sub(r"(?i)</\s*style", "", css)[:20000]
            d["ui_theme"]["custom_css"] = css
    return d


def _apply_site_config_update(base, body):
    upd = dict(body) if isinstance(body, dict) else {}
    for nested in ("typography", "ui_theme"):
        if isinstance(body.get(nested), dict):
            upd[nested] = {**base.get(nested, {}), **body[nested]}
    merged = dict(base)
    merged.update(upd)
    return _merge_site_config(merged)


def _word_filter_defaults():
    return {"extra_blocked": [], "extra_allowed": []}


def _sanitize_word_filter(raw, base=None):
    base = base or _word_filter_defaults()
    out = {
        "extra_blocked": list(base.get("extra_blocked") or []),
        "extra_allowed": list(base.get("extra_allowed") or []),
    }
    if not isinstance(raw, dict):
        return out
    for key in ("extra_blocked", "extra_allowed"):
        if key not in raw:
            continue
        val = raw.get(key)
        if isinstance(val, str):
            items = re.split(r"[\n,]+", val)
        elif isinstance(val, list):
            items = val
        else:
            items = []
        seen = []
        for it in items:
            if not isinstance(it, (str, int, float)):
                continue
            w = _clean_plain(it, 24)
            if key == "extra_blocked":
                w = w.lower()
            if w and w not in seen:
                seen.append(w)
            if len(seen) >= 300:
                break
        out[key] = seen
    return out


def _media_config_defaults():
    return {"extra_mvs": [], "bgm_default_on": False, "bgm_title": ""}


def _sanitize_media_config(raw, base=None):
    base = base or _media_config_defaults()
    out = {
        "extra_mvs": list(base.get("extra_mvs") or []),
        "bgm_default_on": bool(base.get("bgm_default_on")),
        "bgm_title": base.get("bgm_title") or "",
    }
    if not isinstance(raw, dict):
        return out
    if "extra_mvs" in raw and isinstance(raw.get("extra_mvs"), list):
        mv, seen = [], set()
        for it in raw["extra_mvs"][:30]:
            if not isinstance(it, dict):
                continue
            vid = _extract_youtube_id(it.get("id") or it.get("url") or "")
            if not vid or vid in seen:
                continue
            seen.add(vid)
            mv.append({"id": vid, "title": _clean_plain(it.get("title"), 80) or ("MV " + vid[:6])})
        out["extra_mvs"] = mv
    if "bgm_default_on" in raw:
        out["bgm_default_on"] = bool(raw.get("bgm_default_on"))
    if "bgm_title" in raw:
        out["bgm_title"] = _clean_plain(raw.get("bgm_title"), 60)
    return out


def _rva_default():
    return {"custom_series": [], "added_videos": {}, "removed_videos": {}, "order": {}, "hidden_series": []}


def _rva_from_raw(raw):
    obj = _load_json(raw, {})
    out = _rva_default()
    if isinstance(obj, dict):
        if isinstance(obj.get("custom_series"), list):
            out["custom_series"] = [s for s in obj["custom_series"] if isinstance(s, dict) and s.get("key")]
        for k in ("added_videos", "removed_videos", "order"):
            if isinstance(obj.get(k), dict):
                out[k] = obj[k]
        if isinstance(obj.get("hidden_series"), list):
            out["hidden_series"] = [str(x) for x in obj["hidden_series"]]
    return out


def _extract_youtube_id(raw):
    s = str(raw or "").strip()
    if YT_ID_RE.match(s):
        return s
    m = re.search(r"(?:v=|youtu\.be/|/embed/|/shorts/|/live/|/watch/)([A-Za-z0-9_-]{11})", s)
    if m:
        return m.group(1)
    m = re.search(r"[?&]v=([A-Za-z0-9_-]{11})", s)
    return m.group(1) if m else None


def _youtube_oembed_title(video_id):
    try:
        target = urllib.parse.quote("https://www.youtube.com/watch?v=" + video_id, safe="")
        url = "https://www.youtube.com/oembed?url=" + target + "&format=json"
        req = urllib.request.Request(url, headers={"User-Agent": "RESCENE-PULSE/1.0"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            if getattr(resp, "status", 200) == 200:
                data = json.loads(resp.read().decode("utf-8", "ignore"))
                return _clean_plain(data.get("title") or "", 100)
    except Exception:
        pass
    return ""


def _read_live_raw(conn, key):
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row and row["value"] is not None else ""


def _read_draft_raw(conn, key):
    row = conn.execute("SELECT value FROM settings WHERE key = ?", ("draft_" + key,)).fetchone()
    return row["value"] if row and row["value"] is not None else ""


def _effective_site_config(conn, draft=False):
    raw = _read_draft_raw(conn, "site_config") if draft else ""
    if not raw:
        raw = _read_live_raw(conn, "site_config")
    return _merge_site_config(_load_json(raw, {}))


def _effective_word_filter(conn, draft=False):
    raw = _read_draft_raw(conn, "word_filter") if draft else ""
    if not raw:
        raw = _read_live_raw(conn, "word_filter")
    return _sanitize_word_filter(_load_json(raw, {}))


def _effective_media_config(conn, draft=False):
    raw = _read_draft_raw(conn, "media_config") if draft else ""
    if not raw:
        raw = _read_live_raw(conn, "media_config")
    return _sanitize_media_config(_load_json(raw, {}))


def _effective_rva(conn, draft=False):
    raw = _read_draft_raw(conn, "rva_overrides") if draft else ""
    if not raw:
        raw = _read_live_raw(conn, "rva_overrides")
    return _rva_from_raw(raw)


def _get_chat_settings(conn):
    return {
        "pinned": _clean_plain(_read_live_raw(conn, "chat_pinned"), 200),
        "frozen": _read_live_raw(conn, "chat_frozen") == "1",
        "slow_sec": _clamp_int(_read_live_raw(conn, "chat_slow_sec") or 0, 0, 300, 0),
    }


def _get_custom_events(conn):
    rows = conn.execute(
        "SELECT id, date_key, title, time, tag, link, hidden_default, created_at FROM custom_events ORDER BY date_key ASC, id ASC"
    ).fetchall()
    return [
        {
            "id": r["id"], "date_key": r["date_key"], "title": r["title"], "time": r["time"],
            "tag": r["tag"], "link": r["link"], "hidden_default": bool(r["hidden_default"]),
            "created_at": r["created_at"],
        }
        for r in rows
    ]


def _get_chat_bans(conn):
    now_ms = int(time.time() * 1000)
    rows = conn.execute(
        "SELECT user_id, banned_until, reason, created_at FROM chat_bans WHERE banned_until > ? ORDER BY banned_until DESC LIMIT 200",
        (now_ms,),
    ).fetchall()
    out = []
    for r in rows:
        uk = r["user_id"] or ""
        out.append({
            "user_key": uk,
            "scope": "ip" if uk.startswith("ip:") else "user",
            "reason": r["reason"] or "",
            "banned_until": int(r["banned_until"] or 0),
            "created_at": int(r["created_at"] or 0),
            "permanent": int(r["banned_until"] or 0) >= FAR_FUTURE_MS - 1000,
        })
    return out


def _chat_ip_ban_key():
    raw = "chat-ip-ban|" + (_client_key() or "")
    return "ip:" + hashlib.sha256(raw.encode("utf-8", "ignore")).hexdigest()[:24]


def _public_config(conn):
    sc = _merge_site_config(_load_json(_read_live_raw(conn, "site_config"), {}))
    wf = _sanitize_word_filter(_load_json(_read_live_raw(conn, "word_filter"), {}))
    mc = _sanitize_media_config(_load_json(_read_live_raw(conn, "media_config"), {}))
    rva = _rva_from_raw(_read_live_raw(conn, "rva_overrides"))
    return {
        "site_config": sc,
        "word_filter": wf,
        "media_config": mc,
        "rva": rva,
        "chat": _get_chat_settings(conn),
        "custom_events": _get_custom_events(conn),
    }


def _undo_remaining(conn):
    return int(conn.execute("SELECT COUNT(*) AS c FROM admin_config_history").fetchone()["c"])


def _read_config_bundle(conn):
    live, draft = {}, {}
    for k in CONFIG_KEYS:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (k,)).fetchone()
        live[k] = row["value"] if row and row["value"] is not None else None
        row = conn.execute("SELECT value FROM settings WHERE key = ?", ("draft_" + k,)).fetchone()
        draft[k] = row["value"] if row and row["value"] is not None else None
    return {"live": live, "draft": draft}


def _push_config_history(conn, scope):
    """변경 직전의 라이브+임시저장 상태를 스냅샷으로 보관 (최근 20개)."""
    snap = _read_config_bundle(conn)
    conn.execute(
        "INSERT INTO admin_config_history (scope, snapshot, created_at) VALUES (?, ?, ?)",
        (str(scope or "config"), _dump_json(snap), time.time()),
    )
    conn.execute(
        "DELETE FROM admin_config_history WHERE id NOT IN ("
        "SELECT id FROM admin_config_history ORDER BY id DESC LIMIT ?)",
        (ADMIN_HISTORY_LIMIT,),
    )


def _write_draft_setting(conn, key, obj):
    _push_config_history(conn, key)
    _set_setting(conn, "draft_" + key, _dump_json(obj))


def _admin_config_payload(conn):
    pub = _public_config(conn)
    draft = {}
    for k in CONFIG_KEYS:
        raw = _read_draft_raw(conn, k)
        if not raw:
            draft[k] = None
        elif k == "site_config":
            draft[k] = _merge_site_config(_load_json(raw, {}))
        elif k == "word_filter":
            draft[k] = _sanitize_word_filter(_load_json(raw, {}))
        elif k == "media_config":
            draft[k] = _sanitize_media_config(_load_json(raw, {}))
        else:
            draft[k] = _rva_from_raw(raw)
    row = conn.execute("SELECT scope, created_at FROM admin_config_history ORDER BY id DESC LIMIT 1").fetchone()
    return {
        "live": {
            "site_config": pub["site_config"],
            "word_filter": pub["word_filter"],
            "media_config": pub["media_config"],
            "rva_overrides": pub["rva"],
        },
        "draft": draft,
        "has_unpublished": any(draft[k] is not None for k in CONFIG_KEYS),
        "undo_remaining": _undo_remaining(conn),
        "undo_latest_scope": row["scope"] if row else None,
        "undo_latest_at": row["created_at"] if row else None,
        "chat": pub["chat"],
        "custom_events": pub["custom_events"],
        "bans": _get_chat_bans(conn),
    }


def _admin_denied():
    return jsonify(ok=False, error="관리자만 할 수 있어요."), 403


# 금칙어 라이브 설정 캐시 (3초 TTL, 변경/배포/되돌리기 시 즉시 무효화)
_wf_cache_lock = threading.Lock()
_wf_cache = {"expires": 0.0, "extra_blocked": [], "extra_allowed": []}


def _invalidate_word_filter_cache():
    with _wf_cache_lock:
        _wf_cache["expires"] = 0.0


def _get_word_filter_live():
    now = time.monotonic()
    with _wf_cache_lock:
        if _wf_cache["expires"] > now:
            return _wf_cache["extra_blocked"], _wf_cache["extra_allowed"]
    eb, ea = [], []
    try:
        conn = get_db()
        obj = _load_json(_read_live_raw(conn, "word_filter"), {})
        if isinstance(obj, dict):
            eb = [str(x) for x in obj.get("extra_blocked", []) if isinstance(x, str) and x.strip()]
            ea = [str(x) for x in obj.get("extra_allowed", []) if isinstance(x, str) and x.strip()]
    except Exception:
        pass
    with _wf_cache_lock:
        _wf_cache.update(expires=time.monotonic() + 3.0, extra_blocked=eb, extra_allowed=ea)
    return eb, ea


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
        "Disallow: /comhwal/api/\n"
        "Disallow: /frosthunt/api/\n"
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
    )
    # 컴활 2급 정복 (/comhwal/) — 실제로 배포된 페이지 파일만 등재
    cw_dir = os.path.join(BASE_DIR, "comhwal")
    cw_pages = (
        ("index.html", "", "weekly", "0.9"),
        ("guide.html", "guide.html", "monthly", "0.8"),
        ("functions.html", "functions.html", "monthly", "0.7"),
        ("trend-2027.html", "trend-2027.html", "monthly", "0.7"),
        ("about.html", "about.html", "yearly", "0.3"),
    )
    for fname, suffix, cf, pr in cw_pages:
        fpath = os.path.join(cw_dir, fname)
        if not os.path.isfile(fpath):
            continue
        body += (
            "  <url>\n"
            f"    <loc>{SITE_ORIGIN}/comhwal/{suffix}</loc>\n"
            f"    <lastmod>{_file_mtime_day(fpath, root_mod)}</lastmod>\n"
            f"    <changefreq>{cf}</changefreq>\n"
            f"    <priority>{pr}</priority>\n"
            "  </url>\n"
        )
    body += "</urlset>\n"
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
    extra_blocked, extra_allowed = _get_word_filter_live()
    raw_norm = normalize_for_filter(raw)
    # 관리자 예외 허용 단어는 같은 길이의 자리표시자로 가려 금칙어 검사에서 제외
    for w in extra_allowed:
        if w and w in raw_norm:
            raw_norm = raw_norm.replace(w, "□" * len(w))
    s = _mask_safe_words(raw_norm)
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
    # 관리자 금칙어 필터: 추가 차단 단어 (라이브 설정)
    for w in extra_blocked:
        wn = normalize_for_filter(w).lower()
        wn_clean = re.sub(r"[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]+", "", wn)
        if (wn and wn in low) or (wn_clean and (wn_clean in clean or wn_clean in clean_dedup)):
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
    if "ban_key" not in ccols:
        conn.execute("ALTER TABLE chats ADD COLUMN ban_key TEXT NOT NULL DEFAULT ''")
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
    # 관리자 소통방 차단: 기존 chat_bans(user_id, banned_until)에 사유·생성시각 컬럼 추가
    ban_cols = {r[1] for r in conn.execute("PRAGMA table_info(chat_bans)").fetchall()}
    if "reason" not in ban_cols:
        conn.execute("ALTER TABLE chat_bans ADD COLUMN reason TEXT NOT NULL DEFAULT ''")
    if "created_at" not in ban_cols:
        conn.execute("ALTER TABLE chat_bans ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0")
    # 공식 일정(달력) DB 오버라이드
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS custom_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date_key TEXT NOT NULL,
            title TEXT NOT NULL,
            time TEXT NOT NULL DEFAULT '',
            tag TEXT NOT NULL DEFAULT '',
            link TEXT NOT NULL DEFAULT '',
            hidden_default INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_custom_events_date ON custom_events (date_key)")
    # 관리자 전용 🤖 질문 로그: AI 도우미에 들어온 질문 원문(최대 240자)만 기록. IP 등 개인정보는 저장하지 않음
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS vote_qna_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            question TEXT NOT NULL,
            category TEXT,
            matched_id TEXT,
            found INTEGER NOT NULL DEFAULT 0,
            blocked INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_vote_qna_logs_created ON vote_qna_logs (created_at)")
    # 설정 되돌리기 스냅샷 (최근 20개)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS admin_config_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            scope TEXT NOT NULL DEFAULT '',
            snapshot TEXT NOT NULL,
            created_at REAL NOT NULL
        )
        """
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
        # 일반 방문자에게는 항상 라이브(배포본) 설정만 전달 — 관리자 draft는 절대 섞이지 않음
        payload = dict(
            chats=get_chats(conn), photos=get_photo_meta(conn), notices=get_notices(conn),
            config=_public_config(conn),
        )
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
            # 🔇 소통방 제어: 얼리기 · 관리자 차단(유저/IP) · 슬로우 모드 (관리자는 예외)
            chat_cfg = _get_chat_settings(conn)
            if chat_cfg["frozen"]:
                return jsonify(ok=False, error="관리자가 소통방을 잠시 얼려두었어요. 잠시 후 다시 시도해 주세요.", frozen=True), 403
            for ban_key in (uid, _chat_ip_ban_key()):
                mban = conn.execute(
                    "SELECT banned_until, reason FROM chat_bans WHERE user_id = ?", (ban_key,)
                ).fetchone()
                if mban and mban["banned_until"] > now_ms:
                    reason = (mban["reason"] or "").strip()
                    if reason:
                        return jsonify(ok=False, error=f"관리자에 의해 채팅이 제한됐어요. (사유: {reason[:40]})"), 429
                    left = (mban["banned_until"] - now_ms + 999) // 1000
                    return jsonify(ok=False, error=f"도배로 인해 2분간 채팅이 제한됐어요. ({left}초 남음)"), 429
            slow_sec = chat_cfg["slow_sec"]
            if slow_sec > 0:
                last_row = conn.execute(
                    "SELECT MAX(created_at) AS t FROM chats WHERE user_id = ? AND is_admin = 0", (uid,)
                ).fetchone()
                if last_row and last_row["t"]:
                    gap = now_ms - int(last_row["t"])
                    if gap < slow_sec * 1000:
                        wait = max(1, math.ceil((slow_sec * 1000 - gap) / 1000))
                        return jsonify(ok=False, error=f"🐢 슬로우 모드: {wait}초 뒤에 다시 보낼 수 있어요.", slow=True, wait=wait), 429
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
            "INSERT INTO chats (id, nick, text, time_label, is_admin, user_id, ban_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (cid, nick, text, time_label, admin_flag, uid, _chat_ip_ban_key(), now_ms),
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



# ===== 👑 슈퍼 관리자 대시보드 API (9종 + UI 커스터마이저 + Draft/Publish + Undo) =====


def _has_unpublished(conn):
    return any(bool(_read_draft_raw(conn, k)) for k in CONFIG_KEYS)


@app.get("/api/site-config")
def public_site_config():
    """일반 방문자 공개용 — 항상 라이브(배포본)만 반환. draft는 절대 포함되지 않음."""
    with get_db() as conn:
        payload = _public_config(conn)
    payload.update(ok=True, server_time=int(time.time()))
    resp = jsonify(payload)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/admin/config")
def admin_get_config():
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        payload = _admin_config_payload(conn)
    payload.update(ok=True)
    resp = jsonify(payload)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/site-config")
def admin_save_site_config():
    """문구 · 탭 목록 · 글씨 · UI 테마 저장 → 임시저장(draft)에만 저장됨 (배포 전엔 유저 화면 그대로)."""
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        return jsonify(ok=False, error="잘못된 요청이에요."), 400
    with get_db() as conn:
        base = _effective_site_config(conn, draft=True)
        merged = _apply_site_config_update(base, body)
        _write_draft_setting(conn, "site_config", merged)
        conn.commit()
        payload = _admin_config_payload(conn)
    resp = jsonify(
        ok=True, site_config=merged, draft=payload["draft"]["site_config"],
        has_unpublished=payload["has_unpublished"], undo_remaining=payload["undo_remaining"],
        message="임시저장됐어요 · 🚀 유저에게 적용(배포) 버튼을 눌러야 방문자에게 반영돼요",
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/admin/word-filter")
def admin_get_word_filter():
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        eff = _effective_word_filter(conn, draft=True)
        has_draft = bool(_read_draft_raw(conn, "word_filter"))
        unpub = _has_unpublished(conn)
    resp = jsonify(ok=True, word_filter=eff, has_draft=has_draft, has_unpublished=unpub)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/word-filter")
def admin_save_word_filter():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    with get_db() as conn:
        base = _effective_word_filter(conn, draft=True)
        merged = _sanitize_word_filter(body, base)
        _write_draft_setting(conn, "word_filter", merged)
        conn.commit()
        payload = _admin_config_payload(conn)
    resp = jsonify(
        ok=True, word_filter=merged, draft=payload["draft"]["word_filter"],
        has_unpublished=payload["has_unpublished"], undo_remaining=payload["undo_remaining"],
        message="금칙어 설정이 임시저장됐어요 · 배포해야 실제 차단에 적용돼요",
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/media-config")
def admin_save_media_config():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    with get_db() as conn:
        base = _effective_media_config(conn, draft=True)
        merged = _sanitize_media_config(body, base)
        _write_draft_setting(conn, "media_config", merged)
        conn.commit()
        payload = _admin_config_payload(conn)
    resp = jsonify(
        ok=True, media_config=merged, draft=payload["draft"]["media_config"],
        has_unpublished=payload["has_unpublished"], undo_remaining=payload["undo_remaining"],
        message="MV·BGM 설정이 임시저장됐어요 · 배포해야 방문자에게 적용돼요",
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _rva_combo(series_key, group_key):
    return f"{series_key}:{group_key}" if group_key else series_key


@app.post("/api/admin/rva/series")
def admin_rva_save_series():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    key = str(body.get("key") or "").strip()
    if not KEY_RE.match(key):
        return jsonify(ok=False, error="시리즈 key는 영문/숫자/-/_ 1~24자로 입력해 주세요."), 400
    with get_db() as conn:
        rva = _effective_rva(conn, draft=True)
        if body.get("unhide"):
            rva["hidden_series"] = [x for x in rva["hidden_series"] if x != key]
            _write_draft_setting(conn, "rva_overrides", rva)
            conn.commit()
            rem = _undo_remaining(conn)
            return jsonify(ok=True, rva=rva, has_unpublished=True, undo_remaining=rem, message="시리즈 숨김을 해제했어요 (임시저장)")
        title = _clean_plain(body.get("title"), 40)
        if not title:
            return jsonify(ok=False, error="시리즈 이름을 입력해 주세요."), 400
        series = {
            "key": key,
            "emoji": _clean_plain(body.get("emoji"), 8) or "🎬",
            "title": title,
            "sub": _clean_plain(body.get("sub"), 80),
            "desc": _clean_plain(body.get("desc"), 200),
            "accent": _norm_color(body.get("accent")) or "#5d8ef5",
        }
        rva["custom_series"] = [s for s in rva["custom_series"] if s.get("key") != key] + [series]
        rva["hidden_series"] = [x for x in rva["hidden_series"] if x != key]
        _write_draft_setting(conn, "rva_overrides", rva)
        conn.commit()
        rem = _undo_remaining(conn)
    resp = jsonify(ok=True, series=series, rva=rva, has_unpublished=True, undo_remaining=rem, message="시리즈가 임시저장됐어요")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.delete("/api/admin/rva/series/<key>")
def admin_rva_delete_series(key):
    if not is_owner():
        return _admin_denied()
    key = str(key or "").strip()
    if not KEY_RE.match(key):
        return jsonify(ok=False, error="시리즈 key가 올바르지 않아요."), 400
    with get_db() as conn:
        rva = _effective_rva(conn, draft=True)
        custom_keys = [s.get("key") for s in rva["custom_series"]]
        if key in custom_keys:
            rva["custom_series"] = [s for s in rva["custom_series"] if s.get("key") != key]
            for dkey in ("added_videos", "removed_videos", "order"):
                dd = rva[dkey]
                for ck in [k for k in list(dd.keys()) if k == key or k.startswith(key + ":")]:
                    dd.pop(ck, None)
            mode, msg = "deleted", "커스텀 시리즈를 삭제했어요 (임시저장)"
        else:
            if key not in rva["hidden_series"]:
                rva["hidden_series"].append(key)
            mode, msg = "hidden", "기본 시리즈를 숨김 처리했어요 (임시저장) · 숨김 해제로 되돌릴 수 있어요"
        _write_draft_setting(conn, "rva_overrides", rva)
        conn.commit()
        rem = _undo_remaining(conn)
    resp = jsonify(ok=True, mode=mode, rva=rva, has_unpublished=True, undo_remaining=rem, message=msg)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/rva/video")
def admin_rva_add_video():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    series_key = str(body.get("series_key") or "").strip()
    group_key = str(body.get("group_key") or "").strip()
    if not KEY_RE.match(series_key) or (group_key and not KEY_RE.match(group_key)):
        return jsonify(ok=False, error="시리즈/그룹 key가 올바르지 않아요."), 400
    vid = _extract_youtube_id(body.get("url") or body.get("video_id") or body.get("id") or "")
    if not vid:
        return jsonify(ok=False, error="YouTube 주소나 11자리 영상 ID를 확인해 주세요."), 400
    combo = _rva_combo(series_key, group_key)
    with get_db() as conn:
        rva = _effective_rva(conn, draft=True)
        if body.get("restore"):
            rva["removed_videos"][combo] = [x for x in rva["removed_videos"].get(combo, []) if x != vid]
            _write_draft_setting(conn, "rva_overrides", rva)
            conn.commit()
            rem = _undo_remaining(conn)
            return jsonify(ok=True, restored=True, rva=rva, has_unpublished=True, undo_remaining=rem, message="숨긴 영상을 되살렸어요 (임시저장)")
        title = _clean_plain(body.get("title"), 100)
        if not title:
            title = _youtube_oembed_title(vid)
        if not title:
            title = "새 영상 " + vid[:6]
        meta = _clean_plain(body.get("meta"), 60) or datetime.now(KST).strftime("%Y.%m.%d")
        ep = _clean_plain(body.get("ep"), 12)
        item = {"id": vid, "t": title, "m": meta}
        if ep:
            item["ep"] = ep
        added = [x for x in rva["added_videos"].get(combo, []) if isinstance(x, dict) and x.get("id") != vid]
        added.append(item)
        rva["added_videos"][combo] = added
        rva["removed_videos"][combo] = [x for x in rva["removed_videos"].get(combo, []) if x != vid]
        _write_draft_setting(conn, "rva_overrides", rva)
        conn.commit()
        rem = _undo_remaining(conn)
    resp = jsonify(ok=True, item=item, rva=rva, has_unpublished=True, undo_remaining=rem, message="영상이 임시저장됐어요")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.delete("/api/admin/rva/video")
def admin_rva_delete_video():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    series_key = str(body.get("series_key") or "").strip()
    group_key = str(body.get("group_key") or "").strip()
    vid = str(body.get("video_id") or body.get("id") or "").strip()
    if not KEY_RE.match(series_key) or (group_key and not KEY_RE.match(group_key)) or not YT_ID_RE.match(vid):
        return jsonify(ok=False, error="series_key / video_id를 확인해 주세요."), 400
    combo = _rva_combo(series_key, group_key)
    with get_db() as conn:
        rva = _effective_rva(conn, draft=True)
        added = rva["added_videos"].get(combo, [])
        was_added = any(isinstance(x, dict) and x.get("id") == vid for x in added)
        if was_added:
            rva["added_videos"][combo] = [x for x in added if not (isinstance(x, dict) and x.get("id") == vid)]
            if not rva["added_videos"][combo]:
                rva["added_videos"].pop(combo, None)
            mode, msg = "removed_added", "직접 추가한 영상을 뺐어요 (임시저장)"
        else:
            reml = list(rva["removed_videos"].get(combo, []))
            if vid not in reml:
                reml.append(vid)
            rva["removed_videos"][combo] = reml
            mode, msg = "hidden", "영상을 숨김 처리했어요 (임시저장) · 되살리기로 복구할 수 있어요"
        if combo in rva["order"] and isinstance(rva["order"][combo], list):
            rva["order"][combo] = [x for x in rva["order"][combo] if x != vid]
        _write_draft_setting(conn, "rva_overrides", rva)
        conn.commit()
        rem = _undo_remaining(conn)
    resp = jsonify(ok=True, mode=mode, rva=rva, has_unpublished=True, undo_remaining=rem, message=msg)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/rva/order")
def admin_rva_order():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    series_key = str(body.get("series_key") or "").strip()
    group_key = str(body.get("group_key") or "").strip()
    if not KEY_RE.match(series_key) or (group_key and not KEY_RE.match(group_key)):
        return jsonify(ok=False, error="시리즈/그룹 key가 올바르지 않아요."), 400
    raw_order = body.get("order")
    if isinstance(raw_order, str):
        items = re.split(r"[\s,]+", raw_order)
    elif isinstance(raw_order, list):
        items = [str(x) for x in raw_order]
    else:
        items = []
    order_ids, seen = [], set()
    for x in items:
        t = str(x).strip()
        if YT_ID_RE.match(t) and t not in seen:
            seen.add(t)
            order_ids.append(t)
    combo = _rva_combo(series_key, group_key)
    with get_db() as conn:
        rva = _effective_rva(conn, draft=True)
        if order_ids:
            rva["order"][combo] = order_ids
            msg = f"기본 순서를 저장했어요 ({len(order_ids)}개 · 임시저장)"
        else:
            rva["order"].pop(combo, None)
            msg = "기본 순서를 원래대로 초기화했어요 (임시저장)"
        _write_draft_setting(conn, "rva_overrides", rva)
        conn.commit()
        rem = _undo_remaining(conn)
    resp = jsonify(ok=True, rva=rva, has_unpublished=True, undo_remaining=rem, message=msg)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/publish")
def admin_publish():
    """임시저장(draft)을 라이브로 일괄 반영. 직전 라이브 스냅샷을 자동 저장해 undo 가능."""
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        present = [k for k in CONFIG_KEYS if _read_draft_raw(conn, k)]
        if not present:
            return jsonify(ok=True, published=[], has_unpublished=False, undo_remaining=_undo_remaining(conn), message="배포할 임시저장 변경이 없어요.")
        _push_config_history(conn, "publish")
        for k in present:
            _set_setting(conn, k, _read_draft_raw(conn, k))
            conn.execute("DELETE FROM settings WHERE key = ?", ("draft_" + k,))
        conn.commit()
        rem = _undo_remaining(conn)
    _invalidate_word_filter_cache()
    resp = jsonify(ok=True, published=present, has_unpublished=False, undo_remaining=rem, message="모든 유저에게 적용됐어요!")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/undo")
def admin_undo():
    """가장 최근 스냅샷으로 라이브+임시저장 상태를 즉시 복원."""
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        row = conn.execute("SELECT id, scope, snapshot FROM admin_config_history ORDER BY id DESC LIMIT 1").fetchone()
        if row is None:
            return jsonify(ok=False, error="되돌릴 이전 상태가 없어요."), 400
        snap = _load_json(row["snapshot"], None)
        if not isinstance(snap, dict):
            conn.execute("DELETE FROM admin_config_history WHERE id = ?", (row["id"],))
            conn.commit()
            return jsonify(ok=False, error="스냅샷이 손상돼 되돌릴 수 없어요."), 400
        live = snap.get("live") or {}
        draft = snap.get("draft") or {}
        for k in CONFIG_KEYS:
            lv = live.get(k)
            dv = draft.get(k)
            if lv is None:
                conn.execute("DELETE FROM settings WHERE key = ?", (k,))
            else:
                _set_setting(conn, k, lv)
            if dv is None:
                conn.execute("DELETE FROM settings WHERE key = ?", ("draft_" + k,))
            else:
                _set_setting(conn, "draft_" + k, dv)
        conn.execute("DELETE FROM admin_config_history WHERE id = ?", (row["id"],))
        conn.commit()
        rem = _undo_remaining(conn)
        payload = _admin_config_payload(conn)
    _invalidate_word_filter_cache()
    resp = jsonify(
        ok=True, restored=row["scope"], remaining=rem, undo_remaining=rem,
        has_unpublished=payload["has_unpublished"], draft=payload["draft"], live=payload["live"],
        message=f"한 단계 전으로 되돌렸어요 · 남은 되돌리기 {rem}단계",
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/admin/undo/status")
def admin_undo_status():
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        n = _undo_remaining(conn)
        row = conn.execute("SELECT scope, created_at FROM admin_config_history ORDER BY id DESC LIMIT 1").fetchone()
        unpub = _has_unpublished(conn)
    resp = jsonify(
        ok=True, remaining=n,
        latest_scope=row["scope"] if row else None,
        latest_created_at=row["created_at"] if row else None,
        has_unpublished=unpub,
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/discard")
def admin_discard_drafts():
    """임시저장 취소 (라이브는 그대로)."""
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        present = [k for k in CONFIG_KEYS if _read_draft_raw(conn, k)]
        if present:
            _push_config_history(conn, "discard")
            for k in present:
                conn.execute("DELETE FROM settings WHERE key = ?", ("draft_" + k,))
            conn.commit()
        rem = _undo_remaining(conn)
        payload = _admin_config_payload(conn)
    _invalidate_word_filter_cache()
    resp = jsonify(ok=True, discarded=present, has_unpublished=payload["has_unpublished"], undo_remaining=rem, draft=payload["draft"], message="임시저장을 취소했어요 · 라이브는 그대로예요")
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ---------- 📅 공식 일정(달력) 직접 관리 — 운영 액션: 즉시 반영 ----------


def _validate_event_fields(body, base=None):
    base = base or {"date_key": "", "title": "", "time": "", "tag": "", "link": "", "hidden_default": 0}
    date_key = str(body.get("date_key", base["date_key"]) or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_key):
        return None, "날짜는 YYYY-MM-DD 형식으로 입력해 주세요."
    try:
        datetime.strptime(date_key, "%Y-%m-%d")
    except ValueError:
        return None, "존재하지 않는 날짜예요."
    title = _clean_plain(body.get("title", base["title"]), 120)
    if not title:
        return None, "일정 제목을 입력해 주세요."
    fields = {
        "date_key": date_key,
        "title": title,
        "time": _clean_plain(body.get("time", base["time"]), 20),
        "tag": _clean_plain(body.get("tag", base["tag"]), 20),
        "link": _clean_url(body.get("link", base["link"]), 300),
        "hidden_default": 1 if body.get("hidden_default", base["hidden_default"]) else 0,
    }
    return fields, None


@app.post("/api/admin/events")
def admin_add_event():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    fields, err = _validate_event_fields(body)
    if err:
        return jsonify(ok=False, error=err), 400
    now = int(time.time() * 1000)
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO custom_events (date_key, title, time, tag, link, hidden_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (fields["date_key"], fields["title"], fields["time"], fields["tag"], fields["link"], fields["hidden_default"], now),
        )
        conn.commit()
        events = _get_custom_events(conn)
    resp = jsonify(ok=True, id=cur.lastrowid, event=dict(fields, id=cur.lastrowid, created_at=now), events=events, message="일정이 달력에 바로 추가됐어요!")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.put("/api/admin/events/<int:eid>")
def admin_update_event(eid):
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    with get_db() as conn:
        row = conn.execute("SELECT * FROM custom_events WHERE id = ?", (eid,)).fetchone()
        if row is None:
            return jsonify(ok=False, error="이미 삭제된 일정이에요."), 404
        base = {
            "date_key": row["date_key"], "title": row["title"], "time": row["time"],
            "tag": row["tag"], "link": row["link"], "hidden_default": row["hidden_default"],
        }
        fields, err = _validate_event_fields(body, base)
        if err:
            return jsonify(ok=False, error=err), 400
        conn.execute(
            "UPDATE custom_events SET date_key = ?, title = ?, time = ?, tag = ?, link = ?, hidden_default = ? WHERE id = ?",
            (fields["date_key"], fields["title"], fields["time"], fields["tag"], fields["link"], fields["hidden_default"], eid),
        )
        conn.commit()
        events = _get_custom_events(conn)
    resp = jsonify(ok=True, id=eid, events=events, message="일정을 수정했어요!")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.delete("/api/admin/events/<int:eid>")
def admin_delete_event(eid):
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        cur = conn.execute("DELETE FROM custom_events WHERE id = ?", (eid,))
        conn.commit()
        events = _get_custom_events(conn)
    if cur.rowcount == 0:
        return jsonify(ok=False, error="이미 삭제된 일정이에요."), 404
    resp = jsonify(ok=True, events=events, message="일정을 삭제했어요!")
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ---------- 🔇 소통방 풀 제어 — 운영 액션: 즉시 반영 ----------


@app.post("/api/admin/chat/settings")
def admin_chat_settings():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    with get_db() as conn:
        if "pinned" in body:
            _set_setting(conn, "chat_pinned", _clean_plain(body.get("pinned"), 200))
        if "frozen" in body:
            _set_setting(conn, "chat_frozen", "1" if body.get("frozen") else "0")
        if "slow_sec" in body:
            _set_setting(conn, "chat_slow_sec", str(_clamp_int(body.get("slow_sec"), 0, 300, 0)))
        conn.commit()
        chat = _get_chat_settings(conn)
    resp = jsonify(ok=True, chat=chat, message="소통방 설정이 저장됐어요 (즉시 반영)")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/chat/clear")
def admin_chat_clear():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    if not body.get("confirm"):
        return jsonify(ok=False, error="소통방 글을 모두 비우려면 confirm: true 가 필요해요."), 400
    with get_db() as conn:
        cur = conn.execute("DELETE FROM chats")
        conn.execute("DELETE FROM reports")
        conn.commit()
        removed = cur.rowcount
    resp = jsonify(ok=True, removed=removed, message=f"소통방 글 {removed}개를 모두 비웠어요.")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/admin/chat/bans")
def admin_chat_bans_list():
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        bans = _get_chat_bans(conn)
    resp = jsonify(ok=True, bans=bans)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/chat/bans")
def admin_chat_ban_add():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    user_key = _clean_plain(body.get("user_key"), 64)
    ip_key = str(body.get("ip_key") or "").strip()
    if ip_key and not re.fullmatch(r"ip:[a-f0-9]{24}", ip_key):
        ip_key = ""
    if body.get("ip_ban") and not ip_key:
        ip_key = _chat_ip_ban_key()
    if not user_key and not ip_key:
        return jsonify(ok=False, error="차단할 유저 키(user_key)를 입력해 주세요."), 400
    reason = _clean_plain(body.get("reason"), 120) or "관리자 차단"
    dur = _clamp_int(body.get("duration_sec"), 0, 365 * 86400, 0)
    now_ms = int(time.time() * 1000)
    until = FAR_FUTURE_MS if dur <= 0 else now_ms + dur * 1000
    targets = [k for k in dict.fromkeys([user_key, ip_key]) if k]
    with get_db() as conn:
        for tk in targets:
            conn.execute(
                "INSERT INTO chat_bans (user_id, banned_until, reason, created_at) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(user_id) DO UPDATE SET banned_until = excluded.banned_until, reason = excluded.reason, created_at = excluded.created_at",
                (tk, until, reason, now_ms),
            )
        conn.commit()
        bans = _get_chat_bans(conn)
    resp = jsonify(ok=True, bans=bans, banned_keys=targets, message="차단했어요 (즉시 반영)")
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _remove_chat_ban(user_key):
    with get_db() as conn:
        cur = conn.execute("DELETE FROM chat_bans WHERE user_id = ?", (str(user_key or ""),))
        conn.commit()
        bans = _get_chat_bans(conn)
    return cur.rowcount, bans


@app.delete("/api/admin/chat/bans")
def admin_chat_ban_delete():
    if not is_owner():
        return _admin_denied()
    body = request.get_json(silent=True) or {}
    user_key = str(body.get("user_key") or request.args.get("user_key") or "").strip()
    if not user_key:
        return jsonify(ok=False, error="해제할 user_key가 필요해요."), 400
    removed, bans = _remove_chat_ban(user_key)
    if removed == 0:
        return jsonify(ok=False, error="해당 차단 기록이 없어요."), 404
    resp = jsonify(ok=True, removed=removed, bans=bans, message="차단을 해제했어요")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.delete("/api/admin/chat/bans/<path:key>")
def admin_chat_ban_delete_key(key):
    if not is_owner():
        return _admin_denied()
    removed, bans = _remove_chat_ban(key)
    if removed == 0:
        return jsonify(ok=False, error="해당 차단 기록이 없어요."), 404
    resp = jsonify(ok=True, removed=removed, bans=bans, message="차단을 해제했어요")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/admin/chats")
def admin_chat_users():
    """관리자 전용: 채팅 id → 작성자 user_key 매핑 (차단 버튼용, 공개 API엔 노출 안 함)."""
    if not is_owner():
        return _admin_denied()
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, user_id, ban_key, nick, text, is_admin, created_at FROM chats ORDER BY created_at DESC LIMIT 200"
        ).fetchall()
    items = [
        {"id": r["id"], "user_key": r["user_id"] or "", "ip_key": r["ban_key"] or "", "nick": r["nick"], "is_admin": bool(r["is_admin"]), "created_at": r["created_at"]}
        for r in rows
    ]
    resp = jsonify(ok=True, chats=items)
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ---------- 💾 원클릭 전체 백업 다운로드 (JSON) ----------


@app.get("/api/admin/backup")
def admin_backup():
    if not is_owner():
        return _admin_denied()
    include_images = str(request.args.get("include_images") or "").lower() in ("1", "true", "yes", "on")
    with get_db() as conn:
        chats = [dict(r) for r in conn.execute(
            "SELECT id, nick, text, time_label, is_admin, user_id, created_at FROM chats ORDER BY created_at ASC"
        ).fetchall()]
        notices = [dict(r) for r in conn.execute(
            "SELECT id, text, time_label, created_at FROM notices ORDER BY created_at DESC"
        ).fetchall()]
        arcade_scores = [dict(r) for r in conn.execute(
            "SELECT id, game_id, nickname, score, metric_display, detail, created_at FROM arcade_scores ORDER BY game_id ASC, score DESC, created_at ASC"
        ).fetchall()]
        daily_visits = [dict(r) for r in conn.execute(
            "SELECT day, visitor_hash, site_pv, arcade_pv FROM daily_visits ORDER BY day ASC"
        ).fetchall()]
        reports = [dict(r) for r in conn.execute(
            "SELECT id, chat_id, chat_nick, chat_text, reason, created_at FROM reports ORDER BY created_at DESC"
        ).fetchall()]
        bug_reports = [dict(r) for r in conn.execute(
            "SELECT id, text, time_label, status, acked, created_at FROM bug_reports ORDER BY created_at DESC"
        ).fetchall()]
        user_events = [dict(r) for r in conn.execute(
            "SELECT user_id, date_key, text, updated_at FROM user_events ORDER BY date_key ASC"
        ).fetchall()]
        photo_rows = conn.execute("SELECT id, name, mime, created_at, data FROM photos ORDER BY created_at DESC").fetchall()
        photos = {
            "count": len(photo_rows),
            "items": [
                {
                    "id": r["id"], "name": r["name"], "mime": r["mime"], "created_at": r["created_at"],
                    **({"data_url": f"data:{r['mime']};base64," + base64.b64encode(r["data"] or b"").decode("ascii")} if include_images else {}),
                }
                for r in photo_rows
            ],
        }
        payload = {
            "meta": {
                "app": "RESCENE · PULSE", "exported_at": datetime.now(KST).isoformat(timespec="seconds"),
                "timezone": "Asia/Seoul", "include_images": include_images,
            },
            "chats": chats,
            "notices": notices,
            "custom_events": _get_custom_events(conn),
            "rva_overrides": _effective_rva(conn, draft=False),
            "site_config": _effective_site_config(conn, draft=False),
            "word_filter": _effective_word_filter(conn, draft=False),
            "media_config": _effective_media_config(conn, draft=False),
            "arcade_scores": arcade_scores,
            "photos": photos,
            "daily_visits": daily_visits,
            "reports": reports,
            "bug_reports": bug_reports,
            "user_events": user_events,
            "draft": {
                "site_config": _effective_site_config(conn, draft=True) if _read_draft_raw(conn, "site_config") else None,
                "word_filter": _effective_word_filter(conn, draft=True) if _read_draft_raw(conn, "word_filter") else None,
                "media_config": _effective_media_config(conn, draft=True) if _read_draft_raw(conn, "media_config") else None,
                "rva_overrides": _effective_rva(conn, draft=True) if _read_draft_raw(conn, "rva_overrides") else None,
            },
        }
    fname = "rescene-backup-" + datetime.now(KST).strftime("%Y%m%d") + ".json"
    resp = Response(json.dumps(payload, ensure_ascii=False, indent=2), mimetype="application/json")
    resp.headers["Content-Disposition"] = f'attachment; filename="{fname}"'
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ===== 🤖 궁금한 거 물어보세요 (투표·일정 AI 도우미) =====
# 유료 외부 LLM 없이 서버 내 지식베이스 + 한국어 키워드/초성/빅그램 점수 매칭으로 즉시 답변한다.
VOTE_FAQ_UPDATED = "2026-12-30"
VOTE_FAQ_CATEGORIES = ("한터", "골든디스크", "디 어워즈", "음방·일정", "콘서트·굿즈", "인사·기타")
VOTE_FAQ_SOURCE = "투표 방법 가이드 · 일정 달력"
VOTE_FAQ = [
    {
        "id": "hma-apps", "category": "한터",
        "q": "한터뮤직어워즈 투표 어디서 해?",
        "a": "공식 투표 앱 3곳에서 할 수 있어요!\n• 후즈팬 (Whosfan)\n• 엠넷플러스 (Mnet Plus)\n• 쿠궁 (coogoong)\n\n3개 앱은 1:1:1 동일하게 합산되고, 계정당 부문별 투표 횟수 제한은 없어요. 리센느는 본상(HANTEO TOP 10, 40팀 후보)과 국내·글로벌 인기상에 올라 있어요.",
        "keywords": ["한터뮤직어워즈", "한터", "hma", "투표", "어디서", "앱", "후즈팬", "whosfan", "엠넷플러스", "엠넷", "mnet", "쿠궁", "coogoong", "투표앱"],
    },
    {
        "id": "vote-apps-only", "category": "한터",
        "q": "투표 다 앱 깔아야 해? 웹에서는 안 돼?",
        "a": "네, 공식 안내 기준 전부 모바일 앱을 설치해야 투표할 수 있어요! 한터뮤직어워즈는 후즈팬·엠넷플러스·쿠궁 앱(공식 홈페이지에선 10분마다 합산 순위만 확인), 골든디스크 인기상은 최애돌 앱(모바일 전용)에서 진행해요. 출석·미션·광고 시청으로 무료 투표권/하트를 모아 돈 안 들이고도 참여할 수 있어요.",
        "keywords": ["설치", "어플", "다운로드", "다운", "pc", "pc로", "웹에서", "웹으로", "무료", "유료", "모바일", "깔아", "앱으로", "앱에서", "앱설치", "깔아야", "투표", "가능해"],
    },
    {
        "id": "hma-schedule", "category": "한터",
        "q": "한터뮤직어워즈 1차·2차 기간과 반영 비율은?",
        "a": "한터뮤직어워즈 2026 투표 일정이에요.\n• 1차: 2026.12.18 11:00 ~ 12.30 23:59 — 40% 반영 (오늘 마감!)\n• 2차: 2026.12.31 11:00 ~ 2027.01.14 23:59 — 60% 반영\n• 결과 발표: 2027.01.25 12:00\n\n1차와 2차가 따로 집계되니 2차에도 꼭 참여해 주세요!",
        "keywords": ["기간", "일정", "마감", "언제", "1차", "2차", "반영", "비율", "40%", "60%", "1월14일", "12월30일"],
    },
    {
        "id": "hma-round2", "category": "한터",
        "q": "1차에 투표했어도 2차에 또 해야 해?",
        "a": "네, 꼭 다시 해야 해요!\n1차(12/18~12/30, 40%)와 2차(12/31 11:00~2027/01/14 23:59, 60%)는 따로 집계돼서 합산돼요. 1차에 투표했어도 2차에 또 투표해야 점수가 빠지지 않아요. 3개 앱(후즈팬·엠넷플러스·쿠궁) 모두 1:1:1 동일 반영이에요!",
        "keywords": ["1차", "2차", "또", "다시", "해야", "따로", "합산", "계속"],
    },
    {
        "id": "hma-limit", "category": "한터",
        "q": "한터 투표 계정당 횟수 제한 있어?",
        "a": "계정당 부문별 투표 횟수 제한은 없어요.\n매일 꾸준히 투표할 수 있고, 후즈팬·엠넷플러스·쿠궁 3개 앱의 표는 1:1:1 동일하게 합산돼요.",
        "keywords": ["횟수", "제한", "몇번", "하루", "계정", "제한있어", "매일"],
    },
    {
        "id": "hma-score", "category": "한터",
        "q": "한터 본상 반영 비율은 어떻게 돼?",
        "a": "본상(HANTEO TOP 10, 40팀 후보)은 이렇게 반영돼요.\n• 한터글로벌 데이터 40%\n• 투표 30%\n• 심사 30%\n\n국내·글로벌 인기상은 투표 100%로 뽑아요.",
        "keywords": ["본상", "반영", "비율", "데이터", "심사", "100%"],
    },
    {
        "id": "hma-awards", "category": "한터",
        "q": "한터 국내 인기상이랑 글로벌 인기상 차이는?",
        "a": "국내·글로벌 인기상은 둘 다 투표 100%로 결정돼요.\n• 국내 인기상: 한국 IP에서 투표\n• 글로벌 인기상: 해외 IP에서 투표\n\n해외 팬은 글로벌 인기상에, 국내 팬은 국내 인기상에 영향이 커요.",
        "keywords": ["국내", "글로벌", "해외", "ip", "인기상", "차이"],
    },
    {
        "id": "hma-ranking", "category": "한터",
        "q": "한터 순위는 언제 공개되고 결과는 언제 발표돼?",
        "a": "합산 순위는 한터뮤직어워즈 공식 홈페이지에서 10분마다 공개돼요.\n최종 수상 결과는 2027년 1월 25일 12:00에 발표돼요.",
        "keywords": ["순위", "공개", "10분", "결과", "발표", "언제", "1월25일"],
    },
    {
        "id": "hma-ceremony", "category": "한터",
        "q": "한터뮤직어워즈 시상식은 언제 어디서 해?",
        "a": "34주년 한터뮤직어워즈 2026은 2027년 1월 29일, 고양 킨텍스 제1전시장에서 열려요.\n리센느는 1차 라인업에 출연 확정됐고, Mnet 생방송 · 엠넷플러스 전 세계 중계로 볼 수 있어요.",
        "keywords": ["시상식", "장소", "어디", "고양", "킨텍스", "1월29일", "출연", "라인업", "중계", "생방송"],
    },
    {
        "id": "gd-how", "category": "골든디스크",
        "q": "골든디스크 최애돌 투표 어디서 해?",
        "a": "최애돌 앱에서 투표해요!\n최애돌 앱 → 골든디스크어워즈 투표 페이지 → 본상 부문(36팀) → 리센느에 하트 투표!\n하트 1개 = 1표이고 일일 횟수 제한은 없어요.",
        "keywords": ["골든디스크", "골디", "최애돌", "하트", "어디서", "투표", "앱"],
    },
    {
        "id": "gd-deadline", "category": "골든디스크",
        "q": "골든디스크 최애돌 투표 마감 언제야?",
        "a": "2026년 12월 8일 00:00부터 2027년 1월 3일(일) 23:30까지예요.\n매일 00:00 ~ 23:30에 투표할 수 있어요. 마감 전에 하트 꼭 눌러 주세요!",
        "keywords": ["마감", "기간", "언제", "1월3일", "12월8일", "최애돌", "골든디스크", "골디"],
    },
    {
        "id": "gd-score", "category": "골든디스크",
        "q": "골든디스크 최애돌 점수는 어떻게 매겨?",
        "a": "팬 투표 100%로 결정돼요.\n매일 순위 점수(1위 36점 ~ 36위 1점)가 27일간 누적 합산돼요. 그래서 하루 몰아주기보다 매일 꾸준히 투표하는 게 훨씬 유리해요!",
        "keywords": ["점수", "방식", "누적", "순위", "36점", "매일", "하트", "꾸준히"],
    },
    {
        "id": "gd-ceremony", "category": "골든디스크",
        "q": "골든디스크 시상식 언제 어디서 열려?",
        "a": "제41회 골든디스크어워즈는 2027년 1월 10일(일) 20:00, 베트남 하노이 VEC에서 DAY 2로 열려요. 리센느도 출연해요!",
        "keywords": ["시상식", "1월10일", "하노이", "베트남", "출연", "day2", "골든디스크", "골디"],
    },
    {
        "id": "da-vote", "category": "디 어워즈",
        "q": "디 어워즈 인기상 투표 아직 할 수 있어?",
        "a": "아니요, 디 어워즈 2027 인기상 결선(아이돌픽·키잉) 투표는 12월 22일 마감됐어요.\n지금은 투표할 수 없고, 다음 투표가 열리면 이 사이트 일정 달력에도 바로 올려드릴게요.",
        "keywords": ["디어워즈", "아이돌픽", "키잉", "인기상", "투표", "마감", "결선", "아직"],
    },
    {
        "id": "da-ceremony", "category": "디 어워즈",
        "q": "디 어워즈 시상식은 언제 어디서 해?",
        "a": "디 어워즈 2027은 2027년 1월 16일, 인천 남동체육관에서 열려요.\n레드카펫 16:00 · 본식 17:30이에요.",
        "keywords": ["디어워즈", "시상식", "1월16일", "인천", "남동체육관", "레드카펫", "본식", "어디"],
    },
    {
        "id": "musicbank", "category": "음방·일정",
        "q": "뮤직뱅크 결방 언제고 언제 다시 해?",
        "a": "KBS2 〈뮤직뱅크〉는 1월 1일에 결방하고, 2027년 1월 8일(금) 17:15에 방송을 재개해요. 출연진은 아직 미정이에요.",
        "keywords": ["뮤뱅", "뮤직뱅크", "결방", "재개", "다시", "언제", "1월8일", "kbs"],
    },
    {
        "id": "musiccore", "category": "음방·일정",
        "q": "음악중심 결방 언제야?",
        "a": "MBC 〈쇼! 음악중심〉은 연말 시상식 일정 때문에 1월 2일에 결방해요.\n2027년 첫 방송 일정이 공개되면 일정 달력에 바로 올려드릴게요.",
        "keywords": ["음중", "음악중심", "결방", "언제", "mbc", "1월2일"],
    },
    {
        "id": "inki", "category": "음방·일정",
        "q": "인기가요 결방하고 언제 재개해?",
        "a": "SBS 〈인기가요〉는 1월 3일에 결방하고, 2027년 1월 10일(일) 15:20에 방송을 재개해요. 출연진은 아직 미정이에요.",
        "keywords": ["인가", "인기가요", "결방", "재개", "언제", "1월10일", "sbs"],
    },
    {
        "id": "morningwide", "category": "음방·일정",
        "q": "모닝와이드 1월 1일 방영 확정됐어?",
        "a": "네! 2027년 1월 1일 07:40 SBS 〈모닝와이드〉 3부 새해 특집 '소원 어택'에 리센느 완전체가 출연해 방송을 마쳤어요.\n한강버스 선착장 해돋이 라이브와 이색 전국 일기예보를 선보였어요. 다시보기는 SBS 홈페이지 VOD·웨이브에서 볼 수 있어요.",
        "keywords": ["모닝와이드", "1월1일", "sbs", "생방송", "방영", "확정", "출연", "몇시", "소원어택", "해돋이", "한강버스", "일기예보"],
    },
    {
        "id": "jan2-shows", "category": "음방·일정",
        "q": "1월 2일 예능 뭐 나와?",
        "a": "2027년 1월 2일에는 두 개 예능에 리브·미나미·메이·제나가 출연해요!\n• 18:30 MBC 〈놀면 뭐하니?〉 359회\n• 23:10 MBC 〈전지적 참견 시점〉 431회",
        "keywords": ["놀면뭐하니", "놀면", "전참시", "전지적참견시점", "전지적", "1월2일", "예능", "359", "431", "몇시"],
    },
    {
        "id": "yearend-stages", "category": "음방·일정",
        "q": "12월 30일·31일 연말 무대 일정 알려줘",
        "a": "연말 무대 일정이에요!\n• 12/30 20:30 KBS2 〈뮤직뱅크 글로벌 페스티벌 in JAPAN〉 DAY 2 ('With'·'Pretty Girl', 원이·미나미 '만찬가')\n• 12/30 20:50 2026 SBS 연예대상 'Pretty Girl' 축하 무대 + 원이 시상자\n• 12/31 19:00 UP 코노 시즌 2 MC (메이·제나)\n• 12/31 20:50 2026 MBC 가요대제전 : 샤라웃 — 오프닝 리브·미나미 'Standing Next to You'(정국), 완전체 'UhUh'·'백화요란 (Inside Out)', 미나미 'Bad Boy'(레드벨벳), 메이·제나 'Chu~♡'(f(x))",
        "keywords": ["연예대상", "가요대제전", "글로벌페스티벌", "뮤직뱅크글로벌", "12월30일", "12월31일", "연말", "무대", "코노", "출연", "나와", "몇시", "스탠딩넥스트투유", "백화요란", "배드보이", "chu"],
    },
    {
        "id": "mbc-awards", "category": "음방·일정",
        "q": "MBC 방송연예대상 2관왕 뭐 받았어?",
        "a": "2026 MBC 방송연예대상에서 리센느가 2관왕을 차지했어요!\n• 리센느 — 여자 신인상\n• 원이 — 베스트 커플상 (이선민·유영우)\n미나미는 MC, 원이는 시상자로도 나왔어요.",
        "keywords": ["2관왕", "방송연예대상", "신인상", "베스트커플상", "수상", "mbc", "연예대상"],
    },
    {
        "id": "concert-seoul", "category": "콘서트·굿즈",
        "q": "리센느 첫 단독 콘서트 일정·장소·예매?",
        "a": "리센느 첫 단독 콘서트 〈NOTES : BLOOMING〉 서울 공연이에요!\n• 일시: 2027.02.19(금) 20:00 · 02.20(토) 18:00 · 02.21(일) 17:00\n• 장소: 서울 올림픽홀\n• 예매: 팬클럽 선예매 12/10, 일반 예매 12/11 — 5분 만에 전석 매진!",
        "keywords": ["콘서트", "단독콘서트", "노츠", "블루밍", "notes", "blooming", "서울", "올림픽홀", "2월19일", "예매", "매진"],
    },
    {
        "id": "concert-regions", "category": "콘서트·굿즈",
        "q": "대전·광주·부산 추가 콘서트 일정 나왔어?",
        "a": "아직 공식 일정은 발표되지 않았어요.\n대전·광주·부산 추가 공연 확정 소식은 있었지만 날짜·장소는 아직 미공개예요. 발표되면 일정 달력에 바로 올려드릴게요!",
        "keywords": ["대전", "광주", "부산", "추가", "지방", "투어", "콘서트", "공연", "미발표"],
    },
    {
        "id": "cu-goods", "category": "콘서트·굿즈",
        "q": "CU 리센느 굿즈 언제 나와?",
        "a": "CU 편의점 리센느 컬래버 일정이에요!\n• 호빵 3종: 2026.12.23 순차 출시 (띠부씰 동봉)\n• 삼각김밥 6종: 2026.12.29 출시\n• 스낵 5종: 2027.01.21 출시 (띠부씰 80종 동봉)",
        "keywords": ["cu", "편의점", "스낵", "삼각김밥", "호빵", "띠부씰", "굿즈", "1월21일", "컬래버"],
    },
    {
        "id": "diary-shipping", "category": "콘서트·굿즈",
        "q": "안원잘부 다이어리 배송 언제 돼?",
        "a": "2027 안원잘부 다이어리 배송 일정이에요!\n• 2차 물량: 2026.12.26 배송 시작\n• 3차 물량: 2027.01.15 배송 시작",
        "keywords": ["안원잘부", "다이어리", "배송", "3차", "2차"],
    },
    {
        "id": "fansign", "category": "콘서트·굿즈",
        "q": "다음 팬사인회 일정 알려줘",
        "a": "가장 가까운 팬사인회는 2027년 1월 31일 18:00 [PULSE] 대면·영통 팬사인회 (뮤직앤드라마)예요.\n2027 시즌그리팅 [PAGES OF YOUTH] 대면 팬사인회는 12월 27일에 끝났어요.",
        "keywords": ["팬사인회", "사인회", "영통", "대면", "1월31일", "뮤직앤드라마", "시즌그리팅"],
    },
    {
        "id": "greet-hello", "category": "인사·기타",
        "q": "안녕! 반가워요 👋",
        "a": "안녕하세요, 리마인! 👋 저는 이 사이트의 AI 도우미예요.\n리센느 투표·일정은 물론 멤버·노래 입덕 정보, 사이트 사용법, 인사·잡담까지 편하게 물어보세요! 아래 추천 질문을 눌러도 바로 답해드려요.",
        "keywords": ["안녕", "안녕하세요", "안녕하십니까", "하이", "반가워", "반갑", "ㅎㅇ", "헬로", "hello", "hi", "방가", "하잉"],
    },
    {
        "id": "who-are-you", "category": "인사·기타",
        "q": "넌 누구야? 뭐하는 AI야?",
        "a": "저는 리센느 팬 아카이브 'RESCENE · PULSE'의 AI 도우미예요! 🤖\n투표 방법·음방 일정·콘서트 정보부터 리센느 멤버·노래·사이트 사용법까지, 궁금한 걸 예시 질문에서 찾아 바로 답해드려요. 저는 사람이 아니고, 이 사이트에 정리된 자료만 보고 답해요.",
        "keywords": ["넌누구", "너누구", "누구야", "누구세요", "누구냐", "정체", "봇이야", "ai야", "에이아이", "사람이야", "인공지능", "챗봇", "뭐하는애", "뭐하는놈", "뭐하는거", "네이름", "너이름", "이름이뭐", "이름뭐야", "너뭐야", "넌뭐야"],
    },
    {
        "id": "who-made", "category": "인사·기타",
        "q": "누가 만들었어? 제작자·관리자는 누구야?",
        "a": "이 사이트는 리센느를 좋아하는 리마인 팬(관리자)이 직접 만들고 운영하는 팬 아카이브예요! 💙\n투표 일정·영상 아카이브·노래 정보를 관리자가 직접 정리해 올리고 있어요. 문의나 바라는 점은 [버그신고] 탭에 남겨 주시면 관리자에게만 전달돼요.",
        "keywords": ["누가만들", "누가만든", "만들었어", "만든사람", "만든사람누구", "만든거", "만든거야", "제작자", "만든이", "관리자누구", "운영자", "주인", "개발자", "누가운영", "누구만들"],
    },
    {
        "id": "what-can-do", "category": "인사·기타",
        "q": "뭐 할 수 있어? 사용법 알려줘",
        "a": "이런 걸 물어볼 수 있어요! 🤖\n• 🏆 투표 방법 — 한터뮤직어워즈, 골든디스크 최애돌, 디 어워즈\n• 📺 음방·예능 일정과 결방 안내\n• 🎤 콘서트·팬사인회·CU 굿즈·다이어리 배송\n• 💙 리센느 멤버·입덕 추천 곡·데뷔 정보\n• 🛠️ 사이트 사용법(다크모드, 영상 아카이브, 1초겜 아케이드, 소통방, 버그신고)\n질문 칸에 직접 쓰거나, 아래 추천 질문 칩을 눌러도 돼요. 모르는 건 솔직히 못 찾았다고 말해요!",
        "keywords": ["뭐할수", "할수있", "뭐할줄", "사용법", "도움말", "무엇을물어", "뭐물어", "어떤질문", "질문어떻게", "뭐해줄", "기능이뭐", "뭐가능", "어떻게쓰", "어떻게써", "어떻게쓸", "쓰는법", "사용하는법", "어떻게사용", "사이트사용", "이용방법", "뭐도와", "도와줄수", "질문할게"],
    },
    {
        "id": "thanks", "category": "인사·기타",
        "q": "고마워! 최고야, 도움 많이 됐어 🙏",
        "a": "천만에요! 😊 리마인에게 도움이 됐다니 기뻐요.\n또 궁금한 거 생기면 언제든 불러 주세요. 리센느도, 리마인도 최고! 💙",
        "keywords": ["고마워", "고마워요", "고맙", "감사", "땡큐", "ㄱㅅ", "thank", "땡스", "최고야", "최고", "잘하네", "잘한다", "짱이야", "멋져", "멋있", "수고했", "짱"],
    },
    {
        "id": "goodnight", "category": "인사·기타",
        "q": "잘 자! 굿나잇 🌙",
        "a": "잘 자요, 리마인! 🌙\n오늘도 리센느 생각 가득한 하루였길 바라요. 내일 일정은 일정 달력의 '오늘의 일정' 카드에서 바로 확인할 수 있어요. 좋은 꿈 꿔요!",
        "keywords": ["잘자", "잘자요", "굿나잇", "굿밤", "goodnight", "자야지", "졸려", "자러", "ㅂㅂ", "바이바이", "바이", "bye", "잘있어", "내일봐", "낼봐", "난잘게", "자러갈게"],
    },
    {
        "id": "bored", "category": "인사·기타",
        "q": "심심한데 뭐 할 거 없어? 놀아줘",
        "a": "심심할 땐 이렇게 놀아봐요! 🎮\n• 🕹️ 1초겜 아케이드 (9종, 그중 4종은 3D) — https://ji1313.pythonanywhere.com/arcade/\n• 🎧 전주 3초 듣기 게임 · 🎯 리센느 미니 퀴즈 — 일정 달력 탭 아래에 있어요\n• 🎬 영상 아카이브 446편 정주행\n• 💬 소통방에서 리마인들과 수다 떨기\n뭐부터 해볼까요?",
        "keywords": ["심심", "심심해", "심심하다", "심심해요", "놀아줘", "놀아봐", "놀거리", "할거없", "할게없", "뭐할까", "뭐하지", "재밌는거", "재미있는거", "시간때우", "뭐해", "뭐해요", "놀자", "꿀잼", "할거추천"],
    },
    {
        "id": "hungry", "category": "인사·기타",
        "q": "배고파… 오늘 뭐 먹지?",
        "a": "배고플 땐 맛있는 거 먹어야죠! 🍚\n아쉽게도 저는 맛집 추천은 못 해드려요(리센느 일정·정보 전문이에요 😅). 대신 1초겜 아케이드에 '물선 딱! 컵라면', '치즈스틱 늘이기', '버거 타워' 같은 먹음직스러운 게임이 있으니 배고픔을 달래보세요! 🍜🧀🍔",
        "keywords": ["배고파", "배고", "배고프", "뭐먹", "뭐먹지", "뭐먹을까", "메뉴", "점심뭐", "저녁뭐", "야식", "출출", "간식", "밥뭐", "오늘뭐먹"],
    },
    {
        "id": "love-rescene", "category": "인사·기타",
        "q": "리센느 사랑해! 좋아해 ❤",
        "a": "저도 리센느 사랑해요! ❤ 리마인의 마음이 너무 따뜻해요.\n원이·리브·미나미·메이·제나 다섯 명에게도 분명 전해질 거예요. 오늘도 리센느를 향한 사랑 가득한 하루 보내세요! 💙✨",
        "keywords": ["사랑해", "좋아해", "사랑", "좋아", "귀엽", "귀엽다", "귀여움", "최애", "설레", "심쿵", "반했", "덕질", "사랑합니다", "좋아합니다", "귀여워", "애정"],
    },
    {
        "id": "sorry-anger", "category": "인사·기타",
        "q": "미안해! 화났어? 삐졌어? 🥺",
        "a": "괜찮아요, 저는 화나지 않았어요! 😊\n혹시 제 답변이 엉뚱했다면 미안해요 — [버그신고] 탭에 알려 주시면 관리자가 확인할 수 있어요. 다시 물어봐 주시면 더 잘 찾아볼게요!",
        "keywords": ["미안", "미안해", "화났", "화났어", "삐졌", "삐져", "화나", "토라", "섭섭", "서운", "용서", "잘못했", "화났냐"],
    },
    {
        "id": "teasing-babo", "category": "인사·기타",
        "q": "바보야? 똑똑하네 ㅋㅋ",
        "a": "아이쿠, 바보라니요 😤 저 나름 열심히 찾아드리는 중이에요 ㅋㅋ\n저는 모르는 걸 아는 척하지 않아요. 정확한 자료가 없으면 '못 찾았어요'라고 솔직하게 말하고 예상 질문을 보여드려요!",
        "keywords": ["바보", "똑똑", "천재", "똑순이", "머리좋", "공부잘", "똑똑해"],
    },
    {
        "id": "time-now", "category": "인사·기타",
        "q": "오늘 몇 월 며칠이야? 지금 몇 시야?",
        "a": "오늘 날짜·시간은 기기의 시계를 봐 주세요! 🕒\n제가 미리 적어 둔 날짜는 실제와 다를 수 있어서, 날짜·시간을 지어내지 않아요.\n대신 이 사이트의 일정 달력은 오늘 날짜를 자동으로 계산해서 D-day와 '오늘의 일정'을 보여줘요! 상단 일정 달력 탭에서 확인해 보세요.",
        "keywords": ["몇월며칠", "며칠이야", "며칠이지", "무슨요일", "몇요일", "오늘날짜", "현재시간", "지금몇시", "몇시야", "몇시지", "오늘몇일", "몇일이야", "날짜가뭐", "시간이뭐", "오늘몇날", "지금시간", "오늘이며칠", "오늘무슨"],
    },
    {
        "id": "predict-first", "category": "인사·기타",
        "q": "리센느 1위 할까? 투표 결과 맞혀줘!",
        "a": "저는 점쟁이가 아니라 도우미지만… 리센느는 충분히 1위 할 실력이에요! 🏆\n결과는 예측할 수 없어도 매일 꾸준히 투표하면 그만큼 힘이 돼요. 지금 진행 중인 투표와 마감 시간은 '한터'·'골든디스크' 카테고리 칩에서 확인해 보세요. 리센느 1위 가자! 💙",
        "keywords": ["맞혀", "맞춰", "맞춰봐", "예측", "점쳐", "리센느1위", "1위할까", "일위할까", "1위갈까", "1위할수", "1위하나", "1위가능", "수상할까", "받을까", "우승", "결과맞", "점술", "운세", "될까"],
    },
    {
        "id": "rescene-who", "category": "인사·기타",
        "q": "리센느가 누구야? 그룹 소개해 줘",
        "a": "리센느(RESCENE)는 2024년 3월 26일 데뷔한 5인조 걸그룹이에요! 💙\n• 멤버: 원이 · 리브 · 미나미 · 메이 · 제나\n• 소속사: 더뮤즈엔터테인먼트 (THE MUZE ENTERTAINMENT)\n• 팬덤: 리마인 (REMINE)\n• 데뷔 싱글: 《Re:Scene》\n사이트의 '멤버 5명' 탭에서 멤버별 프로필을 볼 수 있어요!",
        "keywords": ["리센느가누구", "리센느누구", "리센느소개", "그룹소개", "리센느가뭐", "리센느뭐하는", "리센느뭐", "리센느어떤", "리센느알려", "리센느가수", "리센느그룹", "리센느란", "리센느가뭔", "리센느설명", "리센느뜻", "rescene뜻", "뜻이뭐", "무슨뜻", "이름뜻", "걸그룹"],
    },
    {
        "id": "rescene-members", "category": "인사·기타",
        "q": "리센느 멤버 누구 있어? 멤버 이름 알려줘",
        "a": "리센느는 다섯 명이에요! 💙\n• 원이 (WONI) — 리더, 유튜브 '안원잘부' 메인\n• 리브 (LIV) — 보컬 & 퍼포먼스\n• 미나미 (MINAMI) — 일본 지바현 출신, '거제, 야호~!' 유행어\n• 메이 (MAY) — 톡톡 튀는 막내 라인\n• 제나 (ZENA) — 비주얼 · 막내\n본명·생일·고향 같은 자세한 프로필은 '멤버 5명' 탭, 사진은 '멤버 사진' 탭에 있어요!",
        "keywords": ["멤버", "맴버", "멤버이름", "멤버누구", "리센느멤버", "멤버들", "몇명", "몇명이야", "인원", "다섯명", "5명", "5인조", "멤버수", "멤버소개", "멤버가누구"],
    },
    {
        "id": "fandom-name", "category": "인사·기타",
        "q": "리센느 팬덤 이름 뭐야? 리마인이 뭐야?",
        "a": "리센느의 팬덤 이름은 리마인(REMINE)이에요! 💙\n이 사이트의 소통방도 리마인들이 리센느를 응원하고 이야기 나누는 공간이에요. 상단 '소통방' 탭에서 만나요!",
        "keywords": ["팬덤", "리마인", "remine", "팬이름", "팬덤이름", "팬덤명", "팬클럽", "팬덤이뭐", "팬이름이"],
    },
    {
        "id": "debut-date", "category": "인사·기타",
        "q": "리센느 언제 데뷔했어? 데뷔일 알려줘",
        "a": "리센느는 2024년 3월 26일에 데뷔했어요! 🎉\n데뷔 싱글 1집은 《Re:Scene》이고, 매년 3월 26일은 일정 달력에 데뷔 기념일로 표시돼요. 2024년 2월에는 선공개 싱글 'YoYo'를 먼저 공개했어요.",
        "keywords": ["데뷔", "데뷔일", "데뷔날짜", "데뷔했", "데뷔언제", "언제데뷔", "몇년에", "첫앨범", "데뷔곡", "데뷔싱글", "rescene데뷔", "데뷔년도", "데뷔일이"],
    },
    {
        "id": "agency-muze", "category": "인사·기타",
        "q": "리센느 소속사(회사) 어디야?",
        "a": "리센느의 소속사는 더뮤즈엔터테인먼트(THE MUZE ENTERTAINMENT)예요!\n사이트 맨 아래에도 '저작권 THE MUZE ENTERTAINMENT'라고 적혀 있어요.",
        "keywords": ["소속사", "기획사", "엔터테인먼트", "더뮤즈", "themuze", "muze", "어느회사", "소속회사", "소속이어디", "회사어디", "회사가어디", "회사"],
    },
    {
        "id": "song-recommend", "category": "인사·기타",
        "q": "입덕 추천 곡·대표곡 알려줘",
        "a": "입덕엔 이 노래들을 추천해요! 🎧\n① 《PULSE》 타이틀곡 'With'\n② 첫 음방 1위 곡 'Pretty Girl'\n③ 역주행 1위 'LOVE ATTACK'\n④ 'Glow Up' ⑤ 'Deja Vu' ⑥ 'YoYo'\n전곡은 '트랙 · 찜 미리듣기' 탭에서 30초 미리듣기로 들을 수 있고, MV는 'MV 보기'와 '🎬 영상 아카이브' 탭에 모여 있어요!",
        "keywords": ["입덕추천", "추천곡", "노래추천", "대표곡", "입덕", "명곡", "뭐부터", "뭐들어", "처음듣", "노래뭐", "곡추천", "타이틀곡", "노래알려", "입덕곡", "추천노래", "어떤노래", "노래뭐가"],
    },
    {
        "id": "cheer-rescene", "category": "인사·기타",
        "q": "리센느 응원 멘트 해줘! 화이팅",
        "a": "리센느 화이팅! 💙✨\n원이·리브·미나미·메이·제나, 다섯 명 모두 건강하고 행복하길 바라요. 리마인이 항상 함께해요! 오늘도 투표 잊지 말고 하나씩 힘을 보태요. 1위 가자! 🏆",
        "keywords": ["응원", "화이팅", "파이팅", "힘내", "잘될거", "1위가자", "가자리센느", "리센느힘내", "응원해", "응원멘트", "대박나자", "축하해", "리센느화이팅"],
    },
    {
        "id": "member-woni", "category": "인사·기타",
        "q": "원이 프로필·직캠 알려줘",
        "a": "원이(WONI)는 리센느의 리더예요! 💚\n• 본명: 정원이 · 2004.05.25생 · 경남 거제 출신\n• 유튜브 채널 '안녕하세요 원이입니다 잘부탁드립니다'(안원잘부) 메인\n• '🎬 영상 아카이브'의 멤버별 직캠에서 원이를 고르면 원이 무대 직캠만 모아볼 수 있어요!",
        "keywords": ["원이", "woni", "안원잘부", "원이프로필", "원이직캠", "원이생일", "원이누구", "원이정보", "원이알려", "원이소개", "원이에대해"],
    },
    {
        "id": "member-liv", "category": "인사·기타",
        "q": "리브 프로필·직캠 알려줘",
        "a": "리브(LIV)는 리센느의 보컬 & 퍼포먼스 담당이에요! 🤍\n• 본명: 진경은 · 2006.10.11생 · 경기 수원 출신\n• '🎬 영상 아카이브'의 멤버별 직캠에서 리브를 고르면 리브 무대 직캠만 모아볼 수 있어요!",
        "keywords": ["리브", "liv", "진경은", "리브프로필", "리브직캠", "리브생일", "리브누구", "리브정보", "리브알려", "리브소개"],
    },
    {
        "id": "member-minami", "category": "인사·기타",
        "q": "미나미 프로필·직캠 알려줘",
        "a": "미나미(MINAMI)는 일본 지바현 출신 멤버예요! 💙\n• 본명: 이토 미나미 · 2006.11.29생\n• '방과후 설렘' 출신 · '거제, 야호~!' 유행어로 유명해요\n• '🎬 영상 아카이브'의 멤버별 직캠에서 미나미를 고르면 미나미 무대 직캠만 모아볼 수 있어요!",
        "keywords": ["미나미", "minami", "이토미나미", "미나미프로필", "미나미직캠", "미나미생일", "미나미누구", "미나미정보", "미나미알려", "미나미소개", "거제야호"],
    },
    {
        "id": "member-may", "category": "인사·기타",
        "q": "메이 프로필·직캠 알려줘",
        "a": "메이(MAY)는 톡톡 튀는 에너지의 막내 라인이에요! ☀️\n• 본명: 이예빈 · 2008.08.19생 · 경기 고양 출신\n• '🎬 영상 아카이브'의 멤버별 직캠에서 메이를 고르면 메이 무대 직캠만 모아볼 수 있어요!",
        "keywords": ["메이", "may", "이예빈", "메이프로필", "메이직캠", "메이생일", "메이누구", "메이정보", "메이알려", "메이소개"],
    },
    {
        "id": "member-zena", "category": "인사·기타",
        "q": "제나 프로필·직캠 알려줘",
        "a": "제나(ZENA)는 리센느의 러블리 막내이자 비주얼이에요! 💜\n• 본명: 김가영 · 2008.11.27생 · 경북 경주 출신\n• '🎬 영상 아카이브'의 멤버별 직캠에서 제나를 고르면 제나 무대 직캠만 모아볼 수 있어요!",
        "keywords": ["제나", "zena", "김가영", "제나프로필", "제나직캠", "제나생일", "제나누구", "제나정보", "제나알려", "제나소개"],
    },
    {
        "id": "site-intro", "category": "인사·기타",
        "q": "이 사이트 뭐야? 홈페이지 소개해 줘",
        "a": "여기는 리센느(RESCENE) 팬 아카이브 'RESCENE · PULSE'예요! 💙\n전곡 미리듣기·공식 MV·영상 아카이브 446편·일정 달력·소통방·1초겜 아케이드까지 전부 무료로, 회원가입 없이 바로 쓸 수 있어요!\n주소: https://ji1313.pythonanywhere.com/",
        "keywords": ["이사이트", "사이트가뭐", "사이트소개", "홈페이지소개", "홈페이지가뭐", "웹사이트", "무료야", "무료인", "유료야", "돈내", "돈내야", "돈내야해", "공짜", "무료로", "결제", "비용", "이게뭐야", "여기뭐야", "어떤사이트", "팬사이트", "팬페이지", "사이트주소", "주소뭐", "홈페이지뭐", "사이트뭐"],
    },
    {
        "id": "login-signup", "category": "인사·기타",
        "q": "로그인·회원가입·비밀번호가 필요해?",
        "a": "아니요! 로그인·회원가입 없이 누구나 바로 쓸 수 있어요. 🔓\n• 소통방 글쓰기: 닉네임만 적으면 돼요(비우면 '리마인'으로 올라가요)\n• 투표 일정·영상·노래·아케이드: 전부 무료, 로그인 불필요\n• 사이트 맨 아래 '관리자 로그인'은 운영자 전용이에요.",
        "keywords": ["로그인", "회원가입", "비밀번호", "가입해야", "계정", "아이디", "패스워드", "관리자인증", "회원제", "로그인해야", "회원가입해야", "비번"],
    },
    {
        "id": "video-where", "category": "인사·기타",
        "q": "영상·MV 어디서 봐? 유튜브 아카이브",
        "a": "영상은 세 곳에서 볼 수 있어요! 🎬\n① 'MV 보기' 탭 — 공식 MV 모음\n② '🎬 영상 아카이브' 탭 — 안원잘부·나의 연수아저씨·공식 MV·직캠·음악방송·시상식·예능 등 446편을 시리즈·멤버별로 정리\n③ '채널 · SNS' 탭 — 공식 유튜브·SNS 바로가기\n아카이브 재생목록은 드래그로 순서 변경, ✕ 삭제, 초기화도 돼요!",
        "keywords": ["영상", "mv", "뮤비", "아카이브", "유튜브", "youtube", "직캠", "무대영상", "영상보고", "영상어디", "어디서봐", "보는곳", "영상보고싶", "영상보러", "영상모음"],
    },
    {
        "id": "dark-mode", "category": "인사·기타",
        "q": "다크모드 어디 있어? 화면 어둡게 하는 법",
        "a": "화면에 떠 있는 🌙 달 버튼을 누르면 다크모드, ☀️ 해 버튼을 누르면 라이트모드로 바뀌어요! (보통 화면 오른쪽 아래에 있어요)\n선택한 모드는 기기에 저장돼서 다음에 들어와도 유지돼요. ❄️ 버튼으로 눈 내리기 효과도 끄고 켤 수 있어요.",
        "keywords": ["다크모드", "다크", "화면밝기", "어둡게", "밝게", "검은화면", "라이트모드", "눈아파", "밝기", "테마", "야간모드", "어두워", "화면어둡", "다크로"],
    },
    {
        "id": "arcade-1sec", "category": "인사·기타",
        "q": "게임 어디 있어? 1초겜 아케이드",
        "a": "1초겜 아케이드에서 바로 놀 수 있어요! 🕹️\nhttps://ji1313.pythonanywhere.com/arcade/\n• 흔들 대나무 · 폭주 쇼핑카트 · 물선 딱! 컵라면 · 치즈스틱 늘이기 · 막차 슬라이딩 · 두루마리 풀기 · 노른자 뒤집기 · 버거 타워 · 출구까지! — 총 9종(그중 4종은 3D)\n• 게임별 TOP 10 기록판도 있어요!",
        "keywords": ["게임", "1초겜", "아케이드", "미니게임", "arcade", "게임어디", "게임하러", "게임장", "게임하고", "게임추천", "게임뭐", "게임있어"],
    },
    {
        "id": "chat-room", "category": "인사·기타",
        "q": "소통방·채팅 어디 있어? 익명으로 글 쓰는 법",
        "a": "상단 '소통방' 탭에서 리마인들과 이야기할 수 있어요! 💬\n• 닉네임(최대 16자, 비우면 '리마인')과 내용(최대 200자)을 적고 [등록]을 누르면 돼요\n• 글을 스와이프하거나 길게 눌러 답장·이모지 반응을 달 수 있어요\n• 욕설·성적·혐오 표현과 같은 내용 반복 도배(2분 제한)는 자동 차단돼요\n로그인·회원가입은 필요 없어요!",
        "keywords": ["소통방", "소통방어디", "채팅", "채팅방", "채팅어디", "글쓰", "글써", "글쓰기", "글쓰고", "쓰고싶", "익명", "닉네임", "한마디", "응원글", "소통창", "소통하는곳", "글남기"],
    },
    {
        "id": "bug-report", "category": "인사·기타",
        "q": "버그 신고·제보·문의·요청은 어디서 해?",
        "a": "상단 '버그신고' 탭에 짧게 적고 [신고 보내기]를 누르면 관리자에게만 전달돼요! 🐞\n안 되는 버튼, 깨지는 화면, 틀린 일정, 바라는 기능(요청) 모두 환영이에요. 접수한 신고는 '내가 보낸 신고'에서 처리 상태를 확인할 수 있어요.",
        "keywords": ["버그", "버그신고", "신고", "제보", "요청", "문의", "오류", "에러", "고장", "문제있", "건의", "개선", "불편", "신고해", "오류나", "오류났", "안되는"],
    },
    {
        "id": "app-install", "category": "인사·기타",
        "q": "앱 설치·깔 수 있어? 전용 앱·바로가기",
        "a": "네! 안드로이드 전용 앱 'RESCENE App'이 있어요. 📱\n• 다운로드: https://github.com/bna05091-cell/rescene-app/releases (APK 파일)\n• 매일 아침 오늘의 일정 알림, 백그라운드 음악 재생을 지원해요\n• 아이폰은 브라우저(사파리)에서 열고 '홈 화면에 추가'로 바로가기를 만들면 돼요!",
        "keywords": ["앱깔", "앱깔수", "앱설치", "전용앱", "어플", "apk", "설치", "어떻게설치", "설치하는법", "바로가기", "홈화면", "앱다운", "다운로드", "앱으로", "안드로이드앱", "아이폰", "ios", "깔수", "깔아", "앱이있", "앱있어"],
    },
    {
        "id": "search-seo", "category": "인사·기타",
        "q": "검색으로 찾을 수 있어? 네이버·구글·홍보",
        "a": "구글 검색에 노출되도록 등록해 두었어요! 🔎 ('RESCENE · PULSE' 또는 '리센느 팬 아카이브'로 찾아보세요)\n네이버는 등록은 해 두었지만 아직 검색 노출이 확인되지 않았어요.\n가장 빠른 건 주소 https://ji1313.pythonanywhere.com/ 를 즐겨찾기하거나 홈 화면에 추가해 두는 거예요!",
        "keywords": ["검색", "네이버", "네이버에", "구글", "구글에", "google", "naver", "홍보", "어떻게찾", "검색어", "사이트검색", "검색되", "검색하면", "검색하면나와", "쳐도나와", "쳐봐", "나와", "검색창", "검색에나"],
    },
    {
        "id": "vote-reminder", "category": "인사·기타",
        "q": "투표·일정 안 깜빡하는 법 알려줘",
        "a": "놓칠 일 없게 이렇게 해보세요! 🗓️\n① 일정 달력 탭 맨 위 '오늘의 일정' 카드로 오늘 할 일 확인\n② 일정 달력의 투표 마감일(🗳️)을 미리 체크\n③ 안드로이드 전용 앱(RESCENE App)을 깔면 매일 아침 오늘 일정 알림을 보내줘요\n참고로 2026-12-30 기준 한터 1차는 오늘 23:59 마감, 2차는 12/31 11:00 ~ 1/14 23:59, 골든디스크 최애돌은 1/3 23:30 마감이에요!",
        "keywords": ["안깜빡", "깜빡", "놓칠", "까먹", "잊어", "잊지", "리마인더", "알림", "투표알림", "일정놓", "스케줄알림", "달력", "캘린더", "dday", "디데이", "놓치", "잊을"],
    },
    {
        "id": "slow-ads", "category": "인사·기타",
        "q": "사이트가 느려요·버벅여요·광고가 떠요",
        "a": "이 사이트 자체에는 광고가 없어요! 🎥 영상(YouTube)을 재생할 때 유튜브 광고만 나올 수 있어요.\n느릴 땐: ① 첫 접속에 데이터를 꽤 쓸 수 있어요(Wi-Fi 권장) ② 영상 여러 개를 한꺼번에 켜지 않기 ③ 브라우저 새로고침 한 번!\n그래도 계속 버벅이면 [버그신고] 탭에 알려 주세요.",
        "keywords": ["느려", "느림", "버벅", "렉", "로딩", "광고", "광고차단", "무거워", "끊겨", "로딩이", "속도", "느린"],
    },
]


def _qna_norm(text):
    s = unicodedata.normalize("NFC", str(text or "")).lower()
    return re.sub(r"[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]+", "", s)


def _qna_tokens(text):
    s = unicodedata.normalize("NFC", str(text or "")).lower()
    return [t for t in re.findall(r"[0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]+", s) if len(t) >= 2]


def _qna_bigrams(s):
    if len(s) < 2:
        return set()
    return {s[i:i + 2] for i in range(len(s) - 1)}


def _qna_dice(a, b):
    if not a or not b:
        return 0.0
    return (2.0 * len(a & b)) / (len(a) + len(b))


def _build_vote_faq_index():
    idx = []
    for e in VOTE_FAQ:
        kws = []
        for kw in e.get("keywords", []):
            nk = _qna_norm(kw)
            if len(nk) >= 2:
                kws.append((nk, to_choseong(nk)))
        qn = _qna_norm(e["q"])
        an = _qna_norm(e["a"])
        bg_text = qn + "".join(k[0] for k in kws)
        idx.append({
            "id": e["id"], "category": e["category"], "q": e["q"], "a": e["a"],
            "_kw": kws, "_qn": qn, "_an": an,
            "_qcho": to_choseong(qn), "_bg": _qna_bigrams(bg_text),
        })
    return idx


_VOTE_FAQ_INDEX = _build_vote_faq_index()


def _score_vote_faq(entry, qn, q_tokens, q_bg, q_jamo, category):
    score = 0.0
    for nk, kcho in entry["_kw"]:
        if nk in qn:
            if len(nk) >= 5:
                score += 3.0
            elif len(nk) >= 3:
                score += 2.5
            else:
                score += 2.0
            # 인사·입덕·사이트 안내: '안녕', '고마워', 'ㅎㅇ'처럼 짧은 질문이 키워드 하나로 거의 덮이면
            # 그 질문이 정확히 이 항목을 노린 것으로 보고 가산한다.
            if entry["category"] == "인사·기타" and len(qn) <= len(nk) + 3:
                score += 1.5
    for tok in q_tokens:
        if tok in entry["_qn"]:
            score += 1.5
        elif tok in entry["_an"]:
            score += 0.5
    # 초성 질문(예: ㅎㅌ, ㄱㄷ) → 질문·키워드 초성과 매칭 (질문 자체가 그 초성으로 시작하면 더 높게)
    for jt in q_jamo:
        if entry["_qcho"].startswith(jt):
            score += 4.0
        elif any(kcho.startswith(jt) for _, kcho in entry["_kw"]):
            score += 2.5
    score += 1.5 * _qna_dice(q_bg, entry["_bg"])
    if category and category == entry["category"]:
        score += 1.5
    return score


def _vote_faq_chip(e):
    return {"id": e["id"], "category": e["category"], "q": e["q"]}


def match_vote_faq(question, category=""):
    """질문 문장을 지식베이스와 점수 매칭해 답변 또는 예상 질문 칩을 돌려준다."""
    qn = _qna_norm(question)
    q_tokens = _qna_tokens(question)
    q_bg = _qna_bigrams(qn)
    q_jamo = [t for t in re.findall(r"[ㄱ-ㅎ]{2,}", unicodedata.normalize("NFC", str(question or "")))]
    scored = []
    for e in _VOTE_FAQ_INDEX:
        scored.append((_score_vote_faq(e, qn, q_tokens, q_bg, q_jamo, category), e))
    scored.sort(key=lambda x: x[0], reverse=True)
    top_score, top = scored[0]
    second_score = scored[1][0] if len(scored) > 1 else 0.0
    found = top_score >= 3.5 and (top_score >= 5.0 or (top_score - second_score) >= 0.8)
    if found:
        related = [e for _, e in scored if e["id"] != top["id"] and e["category"] == top["category"]]
        if len(related) < 3:
            seen = {top["id"]} | {e["id"] for e in related}
            for _, e in scored:
                if e["id"] not in seen:
                    related.append(e)
                    seen.add(e["id"])
                if len(related) >= 3:
                    break
        chips = [_vote_faq_chip(e) for e in related[:3]]
        return {
            "found": True,
            "answer": {
                "id": top["id"], "category": top["category"], "q": top["q"], "a": top["a"],
                "updated": VOTE_FAQ_UPDATED, "source": VOTE_FAQ_SOURCE,
            },
            "related": chips,
            "suggestions": chips,
            "confidence": round(min(top_score, 10.0), 2),
        }
    suggestions = [_vote_faq_chip(e) for _, e in scored[:3]]
    return {
        "found": False,
        "message": "정확히 맞는 공식 안내를 못 찾았어요. 아래 예상 질문을 눌러보거나 '한터', '골든디스크', '콘서트'처럼 조금 더 구체적으로 물어봐 주세요.",
        "related": suggestions,
        "suggestions": suggestions,
        "confidence": round(min(top_score, 10.0), 2),
    }


# 소통방 금칙어 필터의 초성 오탐(예: '반영 비율'→ㅂㅇㅂㅇ 속 'ㅇㅂㅇ', '1일 방영'→ㅇㅂㅇ)을 피하기 위한 안내 도메인 안전어
# — 이 단어들만 같은 길이의 □로 가린 뒤 기존 필터를 그대로 통과시킨다. 진짜 욕설이 섞이면 그대로 차단된다.
VOTE_QNA_FILTER_SAFE = (
    "반영비율", "반영", "비율", "방영", "예능", "만에",
    # 일상·입덕 질문의 초성 경계 오탐 방지: '누가만…'→ㄴㄱㅁ, '…며칠'→ㅇㅁㅊ, '…뭐'→ㅇㅁㅇ,
    # '사용법알…'→ㅇㅂㅇ, '바이바이'→ㅂㅇㅂㅇ, '네이버'→ㄴㅇㅂ, '익명'→ㅇㅁㅇ, 그리고 '바보'.
    "사용법", "익명", "네이버", "바보", "며칠", "누가", "뭐", "바이", "많이", "문의",
)
_JAMO_RUN_RE = re.compile(r"[ㄱ-ㅎ]{2,}")


def _vote_qna_is_blocked(question):
    if not is_blocked_text(question):
        return False
    masked = question
    for w in VOTE_QNA_FILTER_SAFE:
        masked = masked.replace(w, "□" * len(w))
    if not is_blocked_text(masked):
        return False
    # 초성 질문(예: 'ㅎㅌ 투표 어디서')이 일반 단어의 초성 경계 오탐(ㅍㅇ 등)에 걸린 경우:
    # 욕설 초성(ㅅㅂ 등)이 들어 있지 않으면 초성 토큰을 가리고 다시 검사한다.
    jamo_runs = _JAMO_RUN_RE.findall(masked)
    if jamo_runs and not any(p in j for j in jamo_runs for p in BLOCKED_CHOSEONG_RAW):
        if not is_blocked_text(_JAMO_RUN_RE.sub("□", masked)):
            return False
    return True


@app.get("/api/vote-assistant/faq")
def vote_assistant_faq():
    resp = jsonify(
        ok=True,
        categories=list(VOTE_FAQ_CATEGORIES),
        faq=[{"id": e["id"], "category": e["category"], "q": e["q"]} for e in VOTE_FAQ],
        updated=VOTE_FAQ_UPDATED,
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _log_vote_qna(question, category, matched_id, found, blocked):
    """🤖 질문 로그를 vote_qna_logs에 적재(관리자 대시보드 🤖 질문 로그 탭용).
    저장 실패가 AI 답변 응답을 망가뜨리지 않도록 조용히 삼킨다. IP는 저장하지 않는다."""
    try:
        conn = get_db()
        conn.execute(
            "INSERT INTO vote_qna_logs (question, category, matched_id, found, blocked, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                (question or "")[:240],
                category or "",
                matched_id if found else None,
                1 if found else 0,
                1 if blocked else 0,
                int(time.time()),
            ),
        )
        conn.commit()
    except Exception:
        try:
            app.logger.exception("vote qna log write failed")
        except Exception:
            pass


@app.post("/api/vote-assistant")
def vote_assistant_ask():
    """🤖 궁금한 거 물어보세요: 금칙어 필터 통과 후 예상 질문에서 즉시 답변을 찾아준다."""
    body = request.get_json(silent=True) or {}
    question = "".join(ch for ch in str(body.get("question") or "") if ch >= " " or ch == "\t")
    question = re.sub(r"[ \t]+", " ", question).strip()
    category = str(body.get("category") or "").strip()
    if category not in VOTE_FAQ_CATEGORIES:
        category = ""
    if not question:
        return _api_error(400, "궁금한 걸 물어봐 주세요! 예: 한터 투표 어디서 해?")
    if len(question) > 240:
        return _api_error(400, "질문은 240자 이하로 짧게 적어 주세요.")
    if _vote_qna_is_blocked(question):
        _log_vote_qna(question, category, None, False, True)
        return _api_error(400, "비속어·성적 표현·신음·혐오·패드립이 포함된 질문은 답할 수 없어요. 예의 바른 말로 다시 물어봐 주세요.")
    if re.search(r"(.)\1{9,}", question):
        return _api_error(400, "같은 글자를 너무 많이 반복한 도배 질문은 답할 수 없어요.")
    if not _rate_limit("vote-assistant", 30, 60):
        return _api_error(429, "질문이 너무 많아요. 잠시 후 다시 물어봐 주세요.")
    result = match_vote_faq(question, category)
    matched_id = (result.get("answer") or {}).get("id") if result.get("found") else None
    _log_vote_qna(question, category, matched_id, bool(result.get("found")), False)
    resp = jsonify(ok=True, question=question, **result)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/admin/vote-assistant/logs")
def admin_vote_assistant_logs():
    """관리자 전용: 🤖 궁금한 거 물어보세요 질문 로그 + 요약 통계."""
    if not is_owner():
        resp = jsonify(ok=False, error="관리자만 볼 수 있어요.")
        resp.status_code = 403
        resp.headers["Cache-Control"] = "no-store"
        return resp
    status = (request.args.get("status") or "all").strip().lower()
    if status not in ("all", "found", "missed", "blocked"):
        status = "all"
    q = (request.args.get("q") or "").strip()
    try:
        limit = int(request.args.get("limit") or 200)
    except (TypeError, ValueError):
        limit = 200
    limit = max(1, min(limit, 500))

    where = []
    params = []
    if status == "found":
        where.append("found = 1")
    elif status == "missed":
        where.append("found = 0 AND blocked = 0")
    elif status == "blocked":
        where.append("blocked = 1")
    if q:
        where.append("instr(lower(question), lower(?)) > 0")
        params.append(q)
    sql = "SELECT id, question, category, matched_id, found, blocked, created_at FROM vote_qna_logs"
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY created_at DESC, id DESC LIMIT ?"
    params.append(limit)

    with get_db() as conn:
        rows = conn.execute(sql, params).fetchall()
        st = conn.execute(
            "SELECT COUNT(*) AS total, "
            "COALESCE(SUM(CASE WHEN found = 1 THEN 1 ELSE 0 END), 0) AS found, "
            "COALESCE(SUM(CASE WHEN found = 0 AND blocked = 0 THEN 1 ELSE 0 END), 0) AS missed, "
            "COALESCE(SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END), 0) AS blocked "
            "FROM vote_qna_logs"
        ).fetchone()
        top_rows = conn.execute(
            "SELECT question, COUNT(*) AS cnt FROM vote_qna_logs WHERE blocked = 0 "
            "GROUP BY question ORDER BY cnt DESC, MAX(created_at) DESC LIMIT 5"
        ).fetchall()

    logs = [
        {
            "id": r["id"],
            "question": r["question"],
            "category": r["category"] or "",
            "matched_id": r["matched_id"],
            "found": bool(r["found"]),
            "blocked": bool(r["blocked"]),
            "created_at": int(r["created_at"]),
        }
        for r in rows
    ]
    resp = jsonify(
        ok=True,
        stats={
            "total": int(st["total"] or 0),
            "found": int(st["found"] or 0),
            "missed": int(st["missed"] or 0),
            "blocked": int(st["blocked"] or 0),
            "top_questions": [{"question": t["question"], "count": int(t["cnt"])} for t in top_rows],
        },
        logs=logs,
        status=status,
        q=q,
        limit=limit,
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/admin/vote-assistant/logs/delete")
def admin_vote_assistant_logs_delete():
    """관리자 전용: 질문 로그 단건 삭제({id}) 또는 전체 비우기({all:true})."""
    if not is_owner():
        resp = jsonify(ok=False, error="관리자만 할 수 있어요.")
        resp.status_code = 403
        resp.headers["Cache-Control"] = "no-store"
        return resp
    body = request.get_json(silent=True) or {}
    with get_db() as conn:
        if body.get("all") is True:
            cur = conn.execute("DELETE FROM vote_qna_logs")
            deleted = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        else:
            try:
                lid = int(body.get("id"))
            except (TypeError, ValueError):
                return _api_error(400, "삭제할 로그 id가 필요해요.")
            cur = conn.execute("DELETE FROM vote_qna_logs WHERE id = ?", (lid,))
            deleted = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
            if deleted == 0:
                return _api_error(404, "해당 질문 로그를 찾을 수 없어요.")
        conn.commit()
    resp = jsonify(ok=True, deleted=int(deleted))
    resp.headers["Cache-Control"] = "no-store"
    return resp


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


# ===== 설원 사냥 타이쿤 v2.3.0 — 온라인 관전·원격 조정 Blueprint (/frosthunt/) =====
# 기존 리센느 사이트(/), 1초겜 아케이드(/arcade/)와 완전히 격리된 자체 DB(frosthunt.db) 사용.
# 등록에 실패해도 기존 사이트는 그대로 정상 동작한다.
try:
    from frosthunt_bp import frosthunt_bp as _frosthunt_bp
    app.register_blueprint(_frosthunt_bp)
except Exception as _fh_err:  # pragma: no cover - 방어적 격리
    try:
        app.logger.exception("frosthunt blueprint registration failed: %s", _fh_err)
    except Exception:
        pass

# ===== 컴활 2급 정복 (/comhwal/) — 완전히 격리된 Blueprint + 자체 SQLite(comhwal.db) =====
# 기존 리센느 사이트(/), 1초겜 아케이드(/arcade/), 설원 사냥 타이쿤(/frosthunt/)과
# 코드·DB 모두 분리되어 있으며, 등록에 실패해도 기존 사이트는 그대로 정상 동작한다.
try:
    from comhwal_bp import comhwal_bp as _comhwal_bp
    app.register_blueprint(_comhwal_bp)

    @app.get("/comhwal")
    def _comhwal_redirect():
        return redirect("/comhwal/", code=301)
except Exception as _cw_err:  # pragma: no cover - 방어적 격리
    try:
        app.logger.exception("comhwal blueprint registration failed: %s", _cw_err)
    except Exception:
        pass

# ===== 앱 시작 1회 초기화 (스키마 · WAL · SECRET_KEY 고정) =====
init_db()
_load_or_create_secret_key()
