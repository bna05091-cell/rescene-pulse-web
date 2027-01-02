# -*- coding: utf-8 -*-
"""설원 사냥 타이쿤 v2.3.0 — 온라인 원격 관전·조정 Blueprint (/frosthunt/)

기존 리센느 팟 아카이브(app.py), 1초겜 아케이드(/arcade/)와 완전히 격리된
Flask Blueprint. 자체 SQLite DB(frosthunt.db)와 자체 테이블(fh_players)만 사용한다.

보안 원칙
- 관리자 인증은 오직 소금값 있는 SHA-256 해시 상수(ADMIN_PWD_SALT / ADMIN_PWD_HASH)로만
  서버 측에서 검증한다. 평문 비밀번호는 어디에도 저장·로그하지 않는다.
  검증식: lowercase hex of SHA-256(salt + ":" + input), UTF-8.
- 플레이어 텔레메트리는 타입·길이·범위를 검증하고, IP 기준 레이트 리밋과
  플레이어별 최소 전송 간격으로 스팸을 막는다.
- 명령은 서버에서 허용 목록(화이트리스트)으로 정규화한 뒤 대기열에 쌓는다.
"""

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time

from flask import Blueprint, Response, jsonify, request

FROSTHUNT_VERSION = "3.0.0"
LATEST_APP_VERSION = "3.0.0"
APK_URL = "https://github.com/bna05091-cell/frost-hunt-app/releases/download/v3.0.0/FrostHunt-v3.0.0.apk"
RELEASE_NOTES = (
    "🌍 통합 오픈월드(v3.0.0) — 챕터/파트 전환이 사라지고 하나로 이어진 세계! 설원 캠프 → 🍌 바나나 시장 → 🪓 통나무 숲 → 🪙 황금 강을 직접 걸어서 이동\n"
    "🚪 지구 입구 대문은 순차 해금 패드로 열립니다 — 바나나 시장 입구 ₩1,500 · 통나무 숲 입구 ₩4,000 · 황금 강 입구 ₩8,000\n"
    "🪙 NEW 황금 강 — 얕은 강에서 사금 채취 → 🫧 세척대에서 순금 알갱이 → 🔥 용광로에서 황금 주괴(2→1) → 🪙 황금 판매대에서 주괴당 ₩420 · $ 지폐 더미 자석 흡수 · 사금꾼 고용 NPC\n"
    "🎒 등짐 통합 — 고기 슬랩과 가방 아이템(바나나·옥수수·통나무·사금·주괴…)이 한 스택에 쌓이고, 운반량은 가장 높은 단계(8→20)를 따릅니다\n"
    "♻️ v2.4.1 기능 모두 유지 — 품질(중/고/울트라) · 줌 54~167% · 360° 회전 · 드르륵! 판매대 · 현금 더미 · 매장/그릴/매대 확장 · 사냥꾼 고용 · 관리자/원격(미니맵 통합) · v2.x 세이브 자동 이사"
)
GRANT_UPGRADE_KEYS = (
    "weapon", "carry", "grill", "sell", "speed", "hunter", "store", "grill2", "counter2",
    "chef", "worker", "f_axe", "f_carry", "f_speed", "m_speed", "m_carry",
    "g_pan", "g_smelt", "g_worker",
)

# ── 관리자 비밀번호: 기존 v2.2.0 과 동일한 소금값 SHA-256 상수만 사용 (평문 없음) ──
ADMIN_PWD_SALT = "909d9d9c7b4c372522f9089b75ba520e"
ADMIN_PWD_HASH = "1ec22364a74f04b59dfb78930d398bb4b34ed9850e344300d483a54138e750da"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR") or BASE_DIR
DB_PATH = os.path.join(DATA_DIR, "frosthunt.db")
ADMIN_HTML_PATH = os.path.join(BASE_DIR, "frosthunt_admin.html")

RECENT_WINDOW = 300.0        # 관리자 목록에 보이는 최근 플레이어(초)
ONLINE_WINDOW = 7.0          # 마지막 동기화가 이 안이면 온라인 배지
SYNC_MIN_INTERVAL = 0.6      # 플레이어별 최소 sync 간격(초) — 초과 요청은 쓰기 없이 응답
RATE_WINDOW = 60.0
RATE_MAX = 150               # IP당 분당 최대 요청
ADMIN_FAIL_WINDOW = 600.0
ADMIN_FAIL_MAX = 12          # 10분 내 관리자 인증 실패 허용 횟수
MAX_QUEUE = 50               # 플레이어당 대기 명령 상한
MAX_SYNC_CMDS = 20           # 한 번의 sync로 내려주는 최대 명령 수

PLAYER_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{6,48}$")
_CTRL_RE = re.compile(r"[\x00-\x1f\x7f<>]")
_WS_RE = re.compile(r"\s+")

frosthunt_bp = Blueprint("frosthunt", __name__, url_prefix="/frosthunt")

_schema_ready = False
_schema_lock = threading.Lock()
_mem_lock = threading.Lock()
_last_sync = {}       # player_id -> ts
_rate = {}            # ip -> {"start": ts, "count": n}
_admin_fails = {}     # ip -> {"start": ts, "count": n}


# ─────────────────────────── DB ───────────────────────────
def _get_conn():
    conn = sqlite3.connect(DB_PATH, timeout=8, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=6000")
    return conn


def _ensure_schema(conn):
    global _schema_ready
    if _schema_ready:
        return
    with _schema_lock:
        if _schema_ready:
            return
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS fh_players (
                player_id TEXT PRIMARY KEY,
                nickname TEXT NOT NULL DEFAULT '',
                part TEXT NOT NULL DEFAULT 'frost',
                zone TEXT NOT NULL DEFAULT '',
                money INTEGER NOT NULL DEFAULT 0,
                hp REAL NOT NULL DEFAULT 100,
                max_hp REAL NOT NULL DEFAULT 100,
                x REAL NOT NULL DEFAULT 0,
                z REAL NOT NULL DEFAULT 0,
                speed_mult REAL NOT NULL DEFAULT 1,
                atk_mult REAL NOT NULL DEFAULT 1,
                invincible INTEGER NOT NULL DEFAULT 0,
                oven_broken INTEGER NOT NULL DEFAULT 0,
                updated_at REAL NOT NULL DEFAULT 0,
                pending_cmds_json TEXT NOT NULL DEFAULT '[]',
                created_at REAL NOT NULL DEFAULT 0
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_fh_players_updated ON fh_players(updated_at DESC)"
        )
        _schema_ready = True


def _now():
    return time.time()


# ─────────────────────── 공통 유틸/검증 ───────────────────────
def _client_ip():
    fwd = (request.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
    if fwd:
        return fwd[:64]
    return (request.remote_addr or "unknown")[:64]


def _rate_allow(bucket, ip, limit, window):
    now = _now()
    with _mem_lock:
        if len(bucket) > 4000:
            for k in [k for k, v in bucket.items() if now - v.get("start", 0) > window]:
                bucket.pop(k, None)
        ent = bucket.get(ip)
        if not ent or now - ent["start"] > window:
            bucket[ip] = {"start": now, "count": 1}
            return True
        ent["count"] += 1
        return ent["count"] <= limit


def _clean_text(v, maxlen):
    if not isinstance(v, str):
        return ""
    s = _CTRL_RE.sub("", v).strip()
    s = _WS_RE.sub(" ", s)
    return s[:maxlen]


def _num(v, lo, hi, default=0.0):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return default
    if f != f or f in (float("inf"), float("-inf")):
        return default
    return max(lo, min(hi, f))


def _int(v, lo, hi, default=0):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return default
    if f != f:
        return default
    return max(lo, min(hi, int(f)))


def _bool(v):
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return v != 0
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "yes", "on")
    return False


def _json_error(status, message):
    resp = jsonify(ok=False, error=message)
    resp.status_code = status
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _admin_authorized():
    """헤더 X-Admin-Password 를 소금값 SHA-256 해시와 대조한다 (서버 측 검증)."""
    ip = _client_ip()
    now = _now()
    with _mem_lock:
        ent = _admin_fails.get(ip)
        if ent and now - ent["start"] <= ADMIN_FAIL_WINDOW and ent["count"] >= ADMIN_FAIL_MAX:
            return None  # 잠시 차단
    pw = request.headers.get("X-Admin-Password") or ""
    ok = False
    if pw and len(pw) <= 128:
        try:
            got = hashlib.sha256((ADMIN_PWD_SALT + ":" + pw).encode("utf-8")).hexdigest()
            ok = hmac.compare_digest(got, str(ADMIN_PWD_HASH).lower())
        except Exception:
            ok = False
    with _mem_lock:
        if ok:
            _admin_fails.pop(ip, None)
        else:
            ent = _admin_fails.get(ip)
            if not ent or now - ent["start"] > ADMIN_FAIL_WINDOW:
                _admin_fails[ip] = {"start": now, "count": 1}
            else:
                ent["count"] += 1
    return ok


# ─────────────────────── 명령 화이트리스트 ───────────────────────
def _build_command(body):
    ctype = str(body.get("type") or "").strip()
    cmd = {"id": secrets.token_hex(4), "type": ctype, "at": int(_now())}
    if ctype == "set_speed":
        cmd["mult"] = round(_num(body.get("mult"), 0.25, 5.0, 1.0), 2)
    elif ctype == "set_atk":
        cmd["mult"] = round(_num(body.get("mult"), 0.25, 10.0, 1.0), 2)
    elif ctype == "grant_money":
        cmd["amount"] = _int(body.get("amount"), -100000, 100000, 0)
    elif ctype == "set_invincible":
        cmd["on"] = _bool(body.get("on"))
    elif ctype in ("skip_next", "oven_break", "oven_repair", "kick_offline", "max_all", "reset_player"):
        pass
    elif ctype == "grant_upgrade":
        key = str(body.get("key") or "").strip()
        if key not in GRANT_UPGRADE_KEYS:
            return None
        cmd["key"] = key
    elif ctype == "set_part":
        part = str(body.get("part") or "")
        if part not in ("frost", "banana", "forest", "gold"):
            return None
        cmd["part"] = part
    elif ctype == "toast":
        text = _clean_text(body.get("text"), 80)
        if not text:
            return None
        cmd["text"] = text
    else:
        return None
    return cmd


def _append_cmd(conn, player_id, cmd):
    row = conn.execute(
        "SELECT pending_cmds_json FROM fh_players WHERE player_id = ?", (player_id,)
    ).fetchone()
    if not row:
        return False
    try:
        queue = json.loads(row["pending_cmds_json"] or "[]")
        if not isinstance(queue, list):
            queue = []
    except Exception:
        queue = []
    queue.append(cmd)
    if len(queue) > MAX_QUEUE:
        queue = queue[-MAX_QUEUE:]
    conn.execute(
        "UPDATE fh_players SET pending_cmds_json = ? WHERE player_id = ?",
        (json.dumps(queue, ensure_ascii=False, separators=(",", ":")), player_id),
    )
    return True


# ─────────────────────────── API ───────────────────────────
@frosthunt_bp.get("/api/health")
def fh_health():
    resp = jsonify(
        ok=True,
        version=FROSTHUNT_VERSION,
        service="frosthunt",
        latest_version=LATEST_APP_VERSION,
        apk_url=APK_URL,
        release_notes=RELEASE_NOTES,
        time=int(_now()),
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@frosthunt_bp.post("/api/sync")
def fh_sync():
    ip = _client_ip()
    if not _rate_allow(_rate, ip, RATE_MAX, RATE_WINDOW):
        return _json_error(429, "too many requests")
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return _json_error(400, "invalid json")

    pid = body.get("player_id")
    if not isinstance(pid, str) or not PLAYER_ID_RE.match(pid):
        return _json_error(400, "invalid player_id")

    now = _now()
    with _mem_lock:
        if len(_last_sync) > 4000:
            for k in [k for k, t in _last_sync.items() if now - t > 120]:
                _last_sync.pop(k, None)
        last = _last_sync.get(pid, 0.0)
        throttled = (now - last) < SYNC_MIN_INTERVAL
        if not throttled:
            _last_sync[pid] = now
    if throttled:
        resp = jsonify(ok=True, throttled=True, version=FROSTHUNT_VERSION, commands=[])
        resp.headers["Cache-Control"] = "no-store"
        return resp

    nickname = _clean_text(body.get("nickname"), 16) or "플레이어"
    part = body.get("part") if body.get("part") in ("world", "frost", "banana", "forest", "gold") else "world"
    zone = _clean_text(body.get("zone"), 24)
    money = _int(body.get("money"), -9999999, 999999999, 0)
    max_hp = round(_num(body.get("max_hp"), 1.0, 100000.0, 100.0), 1)
    hp = round(_num(body.get("hp"), 0.0, max_hp, max_hp), 1)
    x = round(_num(body.get("x"), -200.0, 200.0, 0.0), 2)
    z = round(_num(body.get("z"), -200.0, 200.0, 0.0), 2)
    speed_mult = round(_num(body.get("speed_mult"), 0.25, 5.0, 1.0), 2)
    atk_mult = round(_num(body.get("atk_mult"), 0.25, 10.0, 1.0), 2)
    invincible = 1 if _bool(body.get("invincible")) else 0
    oven_broken = 1 if _bool(body.get("oven_broken")) else 0

    try:
        conn = _get_conn()
    except Exception:
        return _json_error(503, "db unavailable")
    try:
        _ensure_schema(conn)
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT pending_cmds_json FROM fh_players WHERE player_id = ?", (pid,)
        ).fetchone()
        cmds = []
        if row:
            try:
                parsed = json.loads(row["pending_cmds_json"] or "[]")
                if isinstance(parsed, list):
                    cmds = parsed[:MAX_SYNC_CMDS]
                    rest = parsed[MAX_SYNC_CMDS:]
                else:
                    rest = []
            except Exception:
                rest = []
            conn.execute(
                """
                UPDATE fh_players SET nickname=?, part=?, zone=?, money=?, hp=?, max_hp=?,
                    x=?, z=?, speed_mult=?, atk_mult=?, invincible=?, oven_broken=?,
                    updated_at=?, pending_cmds_json=?
                WHERE player_id=?
                """,
                (
                    nickname, part, zone, money, hp, max_hp, x, z, speed_mult, atk_mult,
                    invincible, oven_broken, now,
                    json.dumps(rest, ensure_ascii=False, separators=(",", ":")), pid,
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO fh_players (player_id, nickname, part, zone, money, hp, max_hp,
                    x, z, speed_mult, atk_mult, invincible, oven_broken, updated_at,
                    pending_cmds_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
                """,
                (
                    pid, nickname, part, zone, money, hp, max_hp, x, z, speed_mult, atk_mult,
                    invincible, oven_broken, now, now,
                ),
            )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except Exception:
            pass
        return _json_error(503, "db error")
    finally:
        try:
            conn.close()
        except Exception:
            pass

    resp = jsonify(
        ok=True,
        version=FROSTHUNT_VERSION,
        server_time=int(now),
        commands=cmds,
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@frosthunt_bp.get("/api/admin/players")
def fh_admin_players():
    auth = _admin_authorized()
    if auth is None:
        return _json_error(429, "too many attempts")
    if not auth:
        return _json_error(401, "unauthorized")
    now = _now()
    try:
        conn = _get_conn()
        _ensure_schema(conn)
        rows = conn.execute(
            """
            SELECT player_id, nickname, part, zone, money, hp, max_hp, x, z,
                   speed_mult, atk_mult, invincible, oven_broken, updated_at,
                   pending_cmds_json, created_at
            FROM fh_players
            WHERE updated_at > ?
            ORDER BY updated_at DESC
            LIMIT 100
            """,
            (now - RECENT_WINDOW,),
        ).fetchall()
        conn.close()
    except Exception:
        return _json_error(503, "db error")
    players = []
    for r in rows:
        try:
            pending = len(json.loads(r["pending_cmds_json"] or "[]"))
        except Exception:
            pending = 0
        age = max(0.0, now - float(r["updated_at"] or 0.0))
        players.append(
            {
                "player_id": r["player_id"],
                "nickname": r["nickname"],
                "part": r["part"],
                "zone": r["zone"],
                "money": int(r["money"]),
                "hp": round(float(r["hp"]), 1),
                "max_hp": round(float(r["max_hp"]), 1),
                "x": round(float(r["x"]), 2),
                "z": round(float(r["z"]), 2),
                "speed_mult": round(float(r["speed_mult"]), 2),
                "atk_mult": round(float(r["atk_mult"]), 2),
                "invincible": bool(r["invincible"]),
                "oven_broken": bool(r["oven_broken"]),
                "updated_at": int(float(r["updated_at"] or 0)),
                "age": round(age, 1),
                "online": age <= ONLINE_WINDOW,
                "pending": pending,
            }
        )
    resp = jsonify(
        ok=True,
        version=FROSTHUNT_VERSION,
        server_time=int(now),
        online_window=ONLINE_WINDOW,
        recent_window=RECENT_WINDOW,
        players=players,
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@frosthunt_bp.post("/api/admin/command")
def fh_admin_command():
    auth = _admin_authorized()
    if auth is None:
        return _json_error(429, "too many attempts")
    if not auth:
        return _json_error(401, "unauthorized")
    ip = _client_ip()
    if not _rate_allow(_rate, "cmd:" + ip, RATE_MAX * 2, RATE_WINDOW):
        return _json_error(429, "too many requests")
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return _json_error(400, "invalid json")
    target = body.get("player_id")
    if not isinstance(target, str) or (target != "ALL" and not PLAYER_ID_RE.match(target)):
        return _json_error(400, "invalid player_id")
    cmd = _build_command(body)
    if not cmd:
        return _json_error(400, "invalid command")

    now = _now()
    queued = 0
    try:
        conn = _get_conn()
        _ensure_schema(conn)
        conn.execute("BEGIN IMMEDIATE")
        if target == "ALL":
            rows = conn.execute(
                "SELECT player_id FROM fh_players WHERE updated_at > ?", (now - RECENT_WINDOW,)
            ).fetchall()
            for r in rows:
                if _append_cmd(conn, r["player_id"], dict(cmd)):
                    queued += 1
        else:
            if _append_cmd(conn, target, cmd):
                queued = 1
        conn.execute("COMMIT")
        conn.close()
    except Exception:
        try:
            conn.execute("ROLLBACK")
            conn.close()
        except Exception:
            pass
        return _json_error(503, "db error")
    if queued == 0:
        return _json_error(404, "player not found")
    resp = jsonify(ok=True, queued=queued, command=cmd)
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ─────────────────────── 웹 관리자 관제탑 (/frosthunt/) ───────────────────────
_ADMIN_CSP = (
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; "
    "connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; "
    "frame-ancestors 'none'"
)


@frosthunt_bp.get("/")
def fh_admin_page():
    try:
        with open(ADMIN_HTML_PATH, "r", encoding="utf-8") as f:
            html = f.read().replace("__FH_VERSION__", FROSTHUNT_VERSION)
    except Exception:
        html = (
            "<!doctype html><meta charset='utf-8'><title>FrostHunt Admin</title>"
            "<p>관제탑 페이지를 불러올 수 없어요.</p>"
        )
    resp = Response(html, mimetype="text/html; charset=utf-8")
    resp.headers["Content-Security-Policy"] = _ADMIN_CSP
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ─────────────────────── CORS / OPTIONS (앱 file:// origin 대응) ───────────────────────
@frosthunt_bp.after_request
def _fh_after(resp):
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Admin-Password"
    resp.headers["Access-Control-Max-Age"] = "600"
    if request.path.startswith("/frosthunt/api/"):
        resp.headers["Cache-Control"] = "no-store"
        resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp
