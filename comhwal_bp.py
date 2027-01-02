"""컴활 2급 정복 (/comhwal/) — 완전히 격리된 Blueprint.

- 리센느 사이트(/), 1초겜 아케이드(/arcade/), 설원 사냥 타이쿤(/frosthunt/)과
  코드·DB 모두 분리된 자체 SQLite(comhwal.db)만 사용한다.
- 정적 웹앱: comhwal/ 폴더 (index.html + css/js)
- 이벤트 수집: POST /comhwal/api/event  (익명 visitor id, IP 미저장)
- 관리자 통계: GET /comhwal/api/admin/stats  (헤더 X-Admin-Password == 솔티드 SHA-256 해시, 실패 시 401)
- v1.0.2: POST /comhwal/api/sync (온라인 상태 + 원격 명령/응원 수신), 관리자 명령 큐(POST /comhwal/api/admin/command),
  친구(/comhwal/api/friends*), 버그신고(/comhwal/api/bugreport, 관리자 /comhwal/api/admin/bugs*), 업데이트 health
- v1.0.3: 닉네임 중복 방지 — GET /comhwal/api/nickname-check, POST /comhwal/api/sync 409 nickname_taken
"""
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import unicodedata
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
COMHWAL_DIR = os.path.join(BASE_DIR, "comhwal")
APK_DIR = os.path.join(COMHWAL_DIR, "download")
APK_MIME = "application/vnd.android.package-archive"
APK_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.apk$")
DATA_DIR = os.environ.get("DATA_DIR") or BASE_DIR
COMHWAL_DB = os.path.join(DATA_DIR, "comhwal.db")

# 솔티드 SHA-256 관리자 게이트 (평문 비밀번호는 어디에도 저장하지 않음)
ADMIN_PWD_SALT = "909d9d9c7b4c372522f9089b75ba520e"
ADMIN_PWD_HASH = "1ec22364a74f04b59dfb78930d398bb4b34ed9850e344300d483a54138e750da"

KST = timezone(timedelta(hours=9))
ALLOWED_EXT = (".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".json", ".webmanifest", ".txt")
ALLOWED_EVENTS = ("visit", "lesson_complete", "question_answer", "boss_clear", "mock_exam", "speedrun", "ox_speed", "mc4_complete")
MAX_BODY = 4096

# ── 인앱 업데이트 알림용 버전 정보 (GET /comhwal/api/health) ──
LATEST_APP_VERSION = "1.0.4"
APK_URL = "https://github.com/bna05091-cell/comhwal2-game/releases/download/v1.0.4/Comhwal2Game-v1.0.4.apk"
FALLBACK_APK_URL = "https://ji1313.pythonanywhere.com/comhwal/Comhwal2Game-v1.0.4.apk"
RELEASE_NOTES = (
    "⏰ 하루 3번 연속 학습 알림 — 낮 13시 · 저녁 19시 · 밤 23시, 시간대마다 다른 다정한 문구(듀오링고식)\n"
    "🔕 오늘 이미 컴활을 풀었으면 그 시간 알림은 완전히 조용히 넘어가요\n"
    "🛡️ 닉네임 중복 방지 — 다른 사람이 쓰는 닉네임은 시작·변경할 때 바로 막아 줘요\n"
    "✅ 입력하는 동안 사용할 수 있는 닉네임인지 실시간으로 알려 줘요 (오프라인은 안내 후 그대로 시작)\n"
    "⏱️ 퀴즈 걸린 시간 스톱워치 — 레슨·보스·스피드런·O/X·4지선다·모의고사·수준 체크 헤더에 실시간 표시\n"
    "🏁 완료 화면에 걸린 시간 · 문항당 평균 시간 + 목표 페이스(1문항 60초) 비교\n"
    "💾 업데이트해도 레벨·코인·오답노트·연속 학습일은 그대로 유지 (같은 서명 키)"
)

# ── v1.0.2 실시간 동기화 · 친구 · 원격 명령 · 버그신고 ──
CMD_TYPES = ("grant_coins", "grant_xp", "unlock_all", "send_message", "reset_player", "set_streak", "save_streak")
FRIEND_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
ONLINE_WINDOW = 120.0        # 최근 2분 내 동기화 = 온라인
BUG_CATEGORIES = ("문제 오류", "화면·UI", "소리·알림", "친구·온라인", "기타")
BUG_RATE_SEC = 15.0          # client_id 당 15초에 1건
_PROFANITY = (
    "시발", "씨발", "ㅅㅂ", "ㅆㅂ", "개새끼", "새끼", "병신", "ㅂㅅ", "지랄", "염병", "좆", "씹",
    "미친놈", "미친년", "개같", "뒤져", "뒤질", "꺼져", "닥쳐", "느금", "닝겐", "호로", "쌍놈",
    "fuck", "shit", "bitch", "asshole",
)
BUG_URL_RE = re.compile(r"(https?://|www\.|t\.me/|bit\.ly/|[a-z0-9-]+\.(com|net|org|kr|xyz|shop|top|ru|info|me)(\b|/))", re.I)
BUG_REPEAT_RE = re.compile(r"(.)\1{4,}")

COMHWAL_CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; "
    "font-src 'self'; "
    "connect-src 'self'; "
    "media-src 'self'; "
    "object-src 'none'; "
    "base-uri 'none'; "
    "frame-ancestors 'self'"
)

comhwal_bp = Blueprint("comhwal", __name__, url_prefix="/comhwal")
_db_lock = threading.Lock()
_rate_lock = threading.Lock()
_rate = {}  # visitor -> [window_start, count]
_db_ready = False


def _connect():
    con = sqlite3.connect(COMHWAL_DB, timeout=8)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA busy_timeout=6000")
    return con


def _ensure_db():
    global _db_ready
    if _db_ready and os.path.isfile(COMHWAL_DB):
        return
    os.makedirs(os.path.dirname(COMHWAL_DB), exist_ok=True)
    with _db_lock:
        con = _connect()
        try:
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts REAL NOT NULL,
                    day TEXT NOT NULL,
                    time TEXT NOT NULL,
                    visitor TEXT,
                    type TEXT NOT NULL,
                    subject INTEGER,
                    mode TEXT,
                    correct INTEGER,
                    question_id TEXT,
                    u INTEGER,
                    l INTEGER,
                    stars INTEGER,
                    accuracy INTEGER,
                    score INTEGER,
                    s1 INTEGER,
                    s2 INTEGER,
                    pass INTEGER,
                    combo INTEGER,
                    boss TEXT,
                    total INTEGER
                )
                """
            )
            con.execute("CREATE INDEX IF NOT EXISTS idx_events_type_day ON events(type, day)")
            con.execute("CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor)")
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS comhwal_presence (
                    client_id TEXT PRIMARY KEY,
                    friend_code TEXT UNIQUE,
                    nickname TEXT,
                    mode TEXT,
                    subject INTEGER,
                    detail TEXT,
                    accuracy INTEGER DEFAULT 0,
                    streak INTEGER DEFAULT 0,
                    xp INTEGER DEFAULT 0,
                    coins INTEGER DEFAULT 0,
                    solved INTEGER DEFAULT 0,
                    level TEXT,
                    admin_exempt INTEGER DEFAULT 0,
                    last_seen REAL NOT NULL DEFAULT 0,
                    last_solved_day TEXT,
                    today_solved INTEGER DEFAULT 0,
                    updated_day TEXT,
                    updated_time TEXT
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS comhwal_commands (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_id TEXT NOT NULL,
                    type TEXT NOT NULL,
                    args_json TEXT,
                    created_at REAL NOT NULL,
                    delivered_at REAL,
                    applied_at REAL
                )
                """
            )
            con.execute("CREATE INDEX IF NOT EXISTS idx_cmd_client ON comhwal_commands(client_id, applied_at)")
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS comhwal_friends (
                    client_id TEXT NOT NULL,
                    friend_id TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    PRIMARY KEY (client_id, friend_id)
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS comhwal_cheers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    from_id TEXT NOT NULL,
                    to_id TEXT NOT NULL,
                    from_nick TEXT,
                    created_at REAL NOT NULL,
                    delivered_at REAL
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS comhwal_bug_reports (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_id TEXT,
                    nickname TEXT,
                    category TEXT,
                    message TEXT,
                    context TEXT,
                    status TEXT NOT NULL DEFAULT 'open',
                    created_at REAL NOT NULL,
                    day TEXT,
                    time TEXT
                )
                """
            )
            # v1.0.3: 닉네임 중복 방지 — 정규화 닉네임 컬럼 + 인덱스 (기존 DB 자동 마이그레이션·백필)
            _pres_cols = [r[1] for r in con.execute("PRAGMA table_info(comhwal_presence)").fetchall()]
            if "nickname_norm" not in _pres_cols:
                con.execute("ALTER TABLE comhwal_presence ADD COLUMN nickname_norm TEXT")
            con.execute("CREATE INDEX IF NOT EXISTS idx_presence_nicknorm ON comhwal_presence(nickname_norm)")
            for _r in con.execute(
                "SELECT client_id, nickname FROM comhwal_presence "
                "WHERE nickname IS NOT NULL AND nickname<>'' AND (nickname_norm IS NULL OR nickname_norm='')"
            ).fetchall():
                con.execute(
                    "UPDATE comhwal_presence SET nickname_norm=? WHERE client_id=?",
                    (_norm_nick(_r["nickname"]), _r["client_id"]),
                )
            con.commit()
            _db_ready = True
        finally:
            con.close()


def _kst_now():
    return datetime.now(KST)


def _clean_str(raw, maxlen):
    s = str(raw if raw is not None else "")
    s = "".join(ch for ch in s if ch >= " " and ch != "\x7f").strip()
    return s[:maxlen]


def _norm_nick(raw):
    """닉네임 비교용 정규화: NFC + < > 제거 + 공백 정리 + 소문자 (예: ' Min  Su ' == 'min su')."""
    s = unicodedata.normalize("NFC", str(raw if raw is not None else ""))
    s = "".join(ch for ch in s if ch >= " " and ch != "\x7f").replace("<", "").replace(">", "")
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s[:16]


def _nick_taken(con, norm, cid):
    """다른 client_id 가 이미 쓰고 있는(관리자 제외) 정규화 닉네임인지 확인."""
    if not norm:
        return False
    row = con.execute(
        "SELECT client_id FROM comhwal_presence WHERE nickname_norm=? AND client_id<>? "
        "AND COALESCE(admin_exempt,0)=0 LIMIT 1",
        (norm, cid or ""),
    ).fetchone()
    return row is not None


def _to_int(raw, lo, hi):
    try:
        v = int(raw)
    except Exception:
        return None
    if v < lo or v > hi:
        return None
    return v


def _is_authed():
    given = (request.headers.get("X-Admin-Password") or "").strip().lower()
    return len(given) == 64 and hmac.compare_digest(given, ADMIN_PWD_HASH)


def _rate_ok(visitor):
    now = time.time()
    with _rate_lock:
        ent = _rate.get(visitor)
        if not ent or now - ent[0] > 60:
            _rate[visitor] = [now, 1]
            if len(_rate) > 4000:  # 메모리 보호: 오래된 항목 정리
                for k in list(_rate.keys())[:1500]:
                    _rate.pop(k, None)
            return True
        if ent[1] >= 180:
            return False
        ent[1] += 1
        return True


# ---------- 정적 웹 앱 ----------
@comhwal_bp.get("/")
def comhwal_index():
    if not os.path.isfile(os.path.join(COMHWAL_DIR, "index.html")):
        return ("Comhwal Not Found", 404)
    resp = send_from_directory(COMHWAL_DIR, "index.html")
    resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    resp.headers["Content-Security-Policy"] = COMHWAL_CSP
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "same-origin"
    return resp


# ---------- APK 직접 다운로드 (/comhwal/<파일>.apk) ----------
def _send_apk(filename):
    if not APK_NAME_RE.match(filename or ""):
        return ("Not Found", 404)
    full = os.path.join(APK_DIR, filename)
    if not os.path.isfile(full):
        return ("Not Found", 404)
    resp = send_from_directory(APK_DIR, filename, mimetype=APK_MIME, as_attachment=True, download_name=filename)
    resp.headers["Content-Type"] = APK_MIME
    resp.headers["Content-Disposition"] = 'attachment; filename="%s"' % filename
    resp.headers["Content-Length"] = str(os.path.getsize(full))
    resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@comhwal_bp.get("/download/<path:filename>")
@comhwal_bp.get("/<filename>.apk")
def comhwal_apk(filename):
    name = filename if filename.lower().endswith(".apk") else filename + ".apk"
    return _send_apk(name)


@comhwal_bp.get("/<path:filename>")
def comhwal_static(filename):
    safe = filename.replace("\\", "/")
    if safe.startswith("api/") or safe == "api":
        return jsonify(ok=False, error="not found"), 404
    parts = safe.split("/")
    if not safe or safe.startswith("/") or any(p in ("", ".", "..") for p in parts):
        return ("Not Found", 404)
    if safe.lower().endswith(".apk"):
        return ("Not Found", 404)
    if not safe.lower().endswith(ALLOWED_EXT):
        return ("Not Found", 404)
    base = os.path.realpath(COMHWAL_DIR)
    full = os.path.realpath(os.path.join(COMHWAL_DIR, *parts))
    if not full.startswith(base + os.sep) or not os.path.isfile(full):
        return ("Not Found", 404)
    resp = send_from_directory(COMHWAL_DIR, safe)
    resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


# ---------- 이벤트 수집 ----------
@comhwal_bp.post("/api/event")
def comhwal_event():
    _ensure_db()
    raw = request.get_data(cache=False, as_text=False)
    if raw is None or len(raw) > MAX_BODY:
        return jsonify(ok=False, error="too large"), 413
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        return jsonify(ok=False, error="bad json"), 400
    if not isinstance(data, dict):
        return jsonify(ok=False, error="bad body"), 400
    etype = _clean_str(data.get("type"), 24)
    if etype not in ALLOWED_EVENTS:
        return jsonify(ok=False, error="unknown type"), 400
    visitor = _clean_str(data.get("v"), 32)
    visitor = "".join(c for c in visitor if c in "0123456789abcdef") or "unknown"
    # 관리자 본인 활동은 통계에서 제외: 요청 플래그 또는 서버에 저장된 admin_exempt 로 판단
    exempt = data.get("admin_exempt") is True
    if not exempt:
        try:
            con0 = _connect()
            try:
                row0 = con0.execute("SELECT admin_exempt FROM comhwal_presence WHERE client_id=?", (visitor,)).fetchone()
                if row0 and row0["admin_exempt"]:
                    exempt = True
            finally:
                con0.close()
        except Exception:
            pass
    if exempt:
        return jsonify(ok=True, skipped=True)
    if not _rate_ok(visitor):
        return jsonify(ok=False, error="rate limited"), 429

    now = _kst_now()
    ts = time.time()
    day = now.strftime("%Y-%m-%d")
    hhmm = now.strftime("%H:%M")

    subject = _to_int(data.get("subject"), 1, 2)
    correct = None
    if etype == "question_answer":
        correct = 1 if data.get("correct") is True else 0
    mode = _clean_str(data.get("mode"), 20) or None
    question_id = _clean_str(data.get("question_id"), 40) or None
    u = _to_int(data.get("u"), 1, 6)
    l = _to_int(data.get("l"), 1, 5)
    stars = _to_int(data.get("stars"), 0, 3)
    accuracy = _to_int(data.get("accuracy"), 0, 100)
    score = _to_int(data.get("score"), 0, 1000000)
    s1 = _to_int(data.get("s1"), 0, 100)
    s2 = _to_int(data.get("s2"), 0, 100)
    passed = None
    if etype == "mock_exam":
        passed = 1 if data.get("pass") is True else 0
    combo = _to_int(data.get("combo"), 0, 10000)
    boss = _clean_str(data.get("boss"), 20) or None
    total = _to_int(data.get("total"), 0, 10000)

    try:
        with _db_lock:
            con = _connect()
            try:
                con.execute(
                    """INSERT INTO events
                    (ts, day, time, visitor, type, subject, mode, correct, question_id, u, l, stars, accuracy, score, s1, s2, pass, combo, boss, total)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (ts, day, hhmm, visitor, etype, subject, mode, correct, question_id, u, l, stars,
                     accuracy, score, s1, s2, passed, combo, boss, total),
                )
                con.commit()
            finally:
                con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True)


# ---------- 관리자 통계 ----------
@comhwal_bp.get("/api/admin/stats")
def comhwal_admin_stats():
    if not _is_authed():
        resp = jsonify(ok=False, error="unauthorized")
        resp.status_code = 401
        resp.headers["Cache-Control"] = "no-store"
        return resp
    _ensure_db()
    now = _kst_now()
    today = now.strftime("%Y-%m-%d")
    days = [(now - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(6, -1, -1)]
    try:
        con = _connect()
        try:
            total_visits = con.execute("SELECT COUNT(*) FROM events WHERE type='visit'").fetchone()[0]
            today_visits = con.execute("SELECT COUNT(*) FROM events WHERE type='visit' AND day=?", (today,)).fetchone()[0]
            unique_visitors = con.execute("SELECT COUNT(DISTINCT visitor) FROM events WHERE visitor IS NOT NULL AND visitor != 'unknown'").fetchone()[0]
            row = con.execute(
                "SELECT COUNT(*) AS n, COALESCE(SUM(correct),0) AS c FROM events WHERE type='question_answer'"
            ).fetchone()
            total_solved, total_correct = int(row["n"]), int(row["c"])
            overall_accuracy = round(total_correct / total_solved * 100, 1) if total_solved else 0

            subjects = {}
            for s in (1, 2):
                r = con.execute(
                    "SELECT COUNT(*) AS n, COALESCE(SUM(correct),0) AS c FROM events WHERE type='question_answer' AND subject=?",
                    (s,),
                ).fetchone()
                subjects[str(s)] = {
                    "solved": int(r["n"]),
                    "correct": int(r["c"]),
                    "accuracy": round(int(r["c"]) / int(r["n"]) * 100, 1) if r["n"] else 0,
                }

            modes = []
            for r in con.execute(
                "SELECT COALESCE(mode,'기타') AS m, COUNT(*) AS n FROM events WHERE type='question_answer' GROUP BY m ORDER BY n DESC LIMIT 12"
            ):
                modes.append({"mode": r["m"], "count": int(r["n"])})

            daily = []
            for d in days:
                v = con.execute("SELECT COUNT(*) FROM events WHERE type='visit' AND day=?", (d,)).fetchone()[0]
                q = con.execute("SELECT COUNT(*) FROM events WHERE type='question_answer' AND day=?", (d,)).fetchone()[0]
                lc = con.execute("SELECT COUNT(*) FROM events WHERE type='lesson_complete' AND day=?", (d,)).fetchone()[0]
                daily.append({"day": d, "visits": int(v), "solved": int(q), "lessons": int(lc)})

            recent = []
            for r in con.execute("SELECT * FROM events ORDER BY id DESC LIMIT 30"):
                ev = {
                    "ts": r["ts"], "day": r["day"], "time": r["time"], "type": r["type"],
                    "visitor": (r["visitor"] or "")[:6],
                }
                if r["type"] == "question_answer":
                    ev.update({"subject": r["subject"], "mode": r["mode"], "correct": bool(r["correct"]), "question_id": r["question_id"]})
                elif r["type"] == "lesson_complete":
                    ev.update({"u": r["u"], "l": r["l"], "stars": r["stars"], "accuracy": r["accuracy"]})
                elif r["type"] == "boss_clear":
                    ev.update({"boss": r["boss"], "combo": r["combo"], "accuracy": r["accuracy"], "unit": r["u"]})
                elif r["type"] == "mock_exam":
                    ev.update({"score": r["score"], "s1": r["s1"], "s2": r["s2"], "pass": bool(r["pass"]), "total": r["total"]})
                elif r["type"] in ("speedrun", "ox_speed"):
                    ev.update({"score": r["score"]})
                elif r["type"] == "mc4_complete":
                    ev.update({"subject": r["subject"], "mode": r["mode"], "accuracy": r["accuracy"], "total": r["total"], "combo": r["combo"]})
                recent.append(ev)

            totals = {
                "lessons": int(con.execute("SELECT COUNT(*) FROM events WHERE type='lesson_complete'").fetchone()[0]),
                "bosses": int(con.execute("SELECT COUNT(*) FROM events WHERE type='boss_clear'").fetchone()[0]),
                "exams": int(con.execute("SELECT COUNT(*) FROM events WHERE type='mock_exam'").fetchone()[0]),
                "exams_passed": int(con.execute("SELECT COUNT(*) FROM events WHERE type='mock_exam' AND pass=1").fetchone()[0]),
            }
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500

    # 실시간 온라인 학습자 (최근 2분 내 sync · 관리자 제외)
    online = []
    bugs_open = 0
    bugs_total = 0
    try:
        con = _connect()
        try:
            now_ts = time.time()
            for r in con.execute(
                "SELECT * FROM comhwal_presence WHERE last_seen >= ? AND COALESCE(admin_exempt,0)=0 ORDER BY last_seen DESC LIMIT 50",
                (now_ts - ONLINE_WINDOW,),
            ):
                online.append({
                    "client_id": r["client_id"],
                    "nickname": r["nickname"] or "",
                    "level": r["level"],
                    "mode": r["mode"] or "home",
                    "subject": r["subject"],
                    "detail": r["detail"] or "",
                    "accuracy": int(r["accuracy"] or 0),
                    "streak": int(r["streak"] or 0),
                    "xp": int(r["xp"] or 0),
                    "coins": int(r["coins"] or 0),
                    "solved": int(r["solved"] or 0),
                    "last_seen": int(r["last_seen"] or 0),
                    "ago": int(max(0, now_ts - float(r["last_seen"] or 0))),
                    "today_solved": bool((r["last_solved_day"] or "") == today and int(r["today_solved"] or 0) > 0),
                })
            bugs_open = int(con.execute("SELECT COUNT(*) FROM comhwal_bug_reports WHERE status='open'").fetchone()[0])
            bugs_total = int(con.execute("SELECT COUNT(*) FROM comhwal_bug_reports").fetchone()[0])
        finally:
            con.close()
    except Exception:
        online = []

    resp = jsonify(
        ok=True,
        total_visits=int(total_visits),
        today_visits=int(today_visits),
        unique_visitors=int(unique_visitors),
        total_solved=total_solved,
        total_correct=total_correct,
        overall_accuracy=overall_accuracy,
        subjects=subjects,
        modes=modes,
        daily=daily,
        recent=recent,
        totals=totals,
        online=online,
        online_count=len(online),
        bugs_open=bugs_open,
        bugs_total=bugs_total,
        generated_at=int(time.time()),
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@comhwal_bp.get("/api/health")
def comhwal_health():
    resp = jsonify(
        ok=True,
        service="comhwal",
        latest_version=LATEST_APP_VERSION,
        apk_url=APK_URL,
        fallback_apk_url=FALLBACK_APK_URL,
        release_notes=RELEASE_NOTES,
        time=int(time.time()),
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp



# ─────────────────────────── v1.0.3: 닉네임 중복 방지 ───────────────────────────
NICK_TAKEN_MSG = "이미 사용 중인 닉네임이에요!"
NICK_OK_MSG = "사용할 수 있는 닉네임이에요!"


@comhwal_bp.get("/api/nickname-check")
def comhwal_nickname_check():
    """닉네임 중복 확인 → {ok, available, normalized, message}. 호출자(client_id) 본인 닉네임은 제외."""
    _ensure_db()
    norm = _norm_nick(request.args.get("nickname", ""))
    cid = _valid_client_id(request.args.get("client_id")) or ""
    admin_self = str(request.args.get("admin_exempt", "")).lower() in ("1", "true", "yes", "on")
    if not norm or len(norm) > 12:
        resp = jsonify(ok=True, available=False, valid=False, normalized=norm,
                       message="닉네임은 공백 제외 1~12자로 입력해 주세요.")
        resp.headers["Cache-Control"] = "no-store"
        return resp
    if not admin_self:
        try:
            con = _connect()
            try:
                taken = _nick_taken(con, norm, cid)
            finally:
                con.close()
        except Exception:
            return jsonify(ok=False, error="db error"), 500
        if taken:
            resp = jsonify(ok=True, available=False, valid=True, normalized=norm, message=NICK_TAKEN_MSG)
            resp.headers["Cache-Control"] = "no-store"
            return resp
    resp = jsonify(ok=True, available=True, valid=True, normalized=norm, message=NICK_OK_MSG)
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ─────────────────────────── v1.0.2: 실시간 동기화 · 원격 명령 · 친구 · 버그신고 ───────────────────────────
def _valid_client_id(raw):
    c = "".join(ch for ch in _clean_str(raw, 32).lower() if ch in "0123456789abcdef")
    return c if 8 <= len(c) <= 32 else None


def _gen_friend_code(con):
    for _ in range(40):
        code = "".join(secrets.choice(FRIEND_ALPHABET) for _ in range(6))
        if not con.execute("SELECT 1 FROM comhwal_presence WHERE friend_code=?", (code,)).fetchone():
            return code
    return "".join(secrets.choice(FRIEND_ALPHABET) for _ in range(8))


def _ensure_player(con, cid):
    row = con.execute("SELECT * FROM comhwal_presence WHERE client_id=?", (cid,)).fetchone()
    if row:
        if not row["friend_code"]:
            code = _gen_friend_code(con)
            con.execute("UPDATE comhwal_presence SET friend_code=? WHERE client_id=?", (code, cid))
            con.commit()
            row = con.execute("SELECT * FROM comhwal_presence WHERE client_id=?", (cid,)).fetchone()
        return row
    code = _gen_friend_code(con)
    con.execute("INSERT INTO comhwal_presence (client_id, friend_code, last_seen) VALUES (?,?,0)", (cid, code))
    con.commit()
    return con.execute("SELECT * FROM comhwal_presence WHERE client_id=?", (cid,)).fetchone()


def _player_public(row, now_ts, today):
    return {
        "client_id": row["client_id"],
        "nickname": row["nickname"] or "",
        "level": row["level"],
        "streak": int(row["streak"] or 0),
        "xp": int(row["xp"] or 0),
        "coins": int(row["coins"] or 0),
        "solved": int(row["solved"] or 0),
        "accuracy": int(row["accuracy"] or 0),
        "mode": row["mode"] or "home",
        "detail": row["detail"] or "",
        "online": float(row["last_seen"] or 0) >= now_ts - ONLINE_WINDOW,
        "today_solved": bool((row["last_solved_day"] or "") == today and int(row["today_solved"] or 0) > 0),
        "last_seen": int(row["last_seen"] or 0),
        "ago": int(max(0, now_ts - float(row["last_seen"] or 0))),
    }


@comhwal_bp.post("/api/sync")
def comhwal_sync():
    """클라이언트 하트비트: 온라인 상태/현재 모드 저장 + 대기 중인 관리자 명령·응원 전달."""
    _ensure_db()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(ok=False, error="bad json"), 400
    cid = _valid_client_id(data.get("client_id"))
    if not cid:
        return jsonify(ok=False, error="bad client_id"), 400
    if not _rate_ok("sync:" + cid):
        return jsonify(ok=False, error="rate limited"), 429
    now = time.time()
    kst = _kst_now()
    day = kst.strftime("%Y-%m-%d")
    hhmm = kst.strftime("%H:%M")
    nickname = _clean_str(data.get("nickname"), 16)
    mode = _clean_str(data.get("mode"), 24) or "home"
    detail = _clean_str(data.get("detail"), 80)
    subject = _to_int(data.get("subject"), 1, 2)
    accuracy = _to_int(data.get("accuracy"), 0, 100) or 0
    streak = _to_int(data.get("streak"), 0, 9999) or 0
    xp = _to_int(data.get("xp"), 0, 100000000) or 0
    coins = _to_int(data.get("coins"), 0, 100000000) or 0
    solved = _to_int(data.get("solved"), 0, 10000000) or 0
    level = _clean_str(data.get("level"), 12)
    if level not in ("beginner", "mid", "pro"):
        level = None
    admin_exempt = 1 if data.get("admin_exempt") is True else 0
    nick_norm = _norm_nick(nickname)
    last_solved_day = _clean_str(data.get("last_solved_day"), 10) or None
    today_solved = _to_int(data.get("today_solved"), 0, 100000) or 0
    applied = data.get("applied")
    applied_ids = []
    if isinstance(applied, list):
        for a in applied[:30]:
            ai = _to_int(a, 1, 10**12)
            if ai is not None:
                applied_ids.append(ai)

    try:
        con = _connect()
        try:
            row = _ensure_player(con, cid)
            # v1.0.3: 닉네임 중복 방지 — 다른 사용자가 쓰는 닉네임으로 바꾸려 하면 409.
            # (본인 닉네임 유지·재저장은 허용, 관리자 제외, 예전에 이미 겹쳐 저장된 닉네임은 유지 허용)
            if (nickname and not admin_exempt and nick_norm
                    and nick_norm != _norm_nick(row["nickname"] or "")
                    and _nick_taken(con, nick_norm, cid)):
                return jsonify(ok=False, error="nickname_taken", message=NICK_TAKEN_MSG), 409
            con.execute(
                """UPDATE comhwal_presence SET nickname=?, nickname_norm=?, mode=?, subject=?, detail=?, accuracy=?, streak=?, xp=?, coins=?,
                   solved=?, level=?, admin_exempt=?, last_seen=?, last_solved_day=?, today_solved=?, updated_day=?, updated_time=?
                   WHERE client_id=?""",
                (nickname, nick_norm, mode, subject, detail, accuracy, streak, xp, coins, solved, level, admin_exempt,
                 now, last_solved_day, today_solved, day, hhmm, cid),
            )
            if applied_ids:
                qs = ",".join("?" for _ in applied_ids)
                con.execute(
                    "UPDATE comhwal_commands SET applied_at=? WHERE client_id=? AND id IN (%s) AND applied_at IS NULL" % qs,
                    [now, cid] + applied_ids,
                )
            commands = []
            for r in con.execute(
                "SELECT id, type, args_json FROM comhwal_commands WHERE client_id=? AND applied_at IS NULL ORDER BY id ASC LIMIT 10",
                (cid,),
            ):
                try:
                    args = json.loads(r["args_json"] or "{}")
                except Exception:
                    args = {}
                commands.append({"id": int(r["id"]), "type": r["type"], "args": args if isinstance(args, dict) else {}})
            if commands:
                ids = [c["id"] for c in commands]
                con.execute(
                    "UPDATE comhwal_commands SET delivered_at=? WHERE id IN (%s)" % ",".join("?" for _ in ids),
                    [now] + ids,
                )
            cheers = []
            for r in con.execute(
                "SELECT id, from_nick FROM comhwal_cheers WHERE to_id=? AND delivered_at IS NULL ORDER BY id ASC LIMIT 10",
                (cid,),
            ):
                cheers.append({"id": int(r["id"]), "from_nick": r["from_nick"] or "친구"})
            if cheers:
                ids = [c["id"] for c in cheers]
                con.execute(
                    "UPDATE comhwal_cheers SET delivered_at=? WHERE id IN (%s)" % ",".join("?" for _ in ids),
                    [now] + ids,
                )
            online_count = int(con.execute(
                "SELECT COUNT(*) FROM comhwal_presence WHERE last_seen >= ? AND COALESCE(admin_exempt,0)=0",
                (now - ONLINE_WINDOW,),
            ).fetchone()[0])
            friend_code = row["friend_code"]
            con.commit()
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500

    resp = jsonify(ok=True, time=int(now), commands=commands, cheers=cheers, friend_code=friend_code, online_count=online_count)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@comhwal_bp.post("/api/admin/command")
def comhwal_admin_command():
    """관리자 전용 원격 명령 큐잉 (기존 관리자 해시 인증과 동일)."""
    if not _is_authed():
        return jsonify(ok=False, error="unauthorized"), 401
    _ensure_db()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(ok=False, error="bad json"), 400
    cid = _valid_client_id(data.get("client_id"))
    if not cid:
        return jsonify(ok=False, error="bad client_id"), 400
    ctype = _clean_str(data.get("type"), 24)
    if ctype not in CMD_TYPES:
        return jsonify(ok=False, error="unknown command"), 400
    raw_args = data.get("args") if isinstance(data.get("args"), dict) else {}
    args = {}
    if ctype in ("grant_coins", "grant_xp"):
        amt = _to_int(raw_args.get("amount"), 1, 100000)
        if amt is None:
            return jsonify(ok=False, error="bad amount"), 400
        args = {"amount": amt}
    elif ctype == "set_streak":
        n = _to_int(raw_args.get("streak"), 0, 9999)
        if n is None:
            return jsonify(ok=False, error="bad streak"), 400
        args = {"streak": n}
    elif ctype == "send_message":
        text = _clean_str(raw_args.get("text"), 200)
        if not text:
            return jsonify(ok=False, error="empty message"), 400
        args = {"text": text}
    now = time.time()
    try:
        con = _connect()
        try:
            _ensure_player(con, cid)
            cur = con.execute(
                "INSERT INTO comhwal_commands (client_id, type, args_json, created_at) VALUES (?,?,?,?)",
                (cid, ctype, json.dumps(args, ensure_ascii=False), now),
            )
            con.commit()
            cmd_id = cur.lastrowid
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True, id=int(cmd_id), type=ctype, client_id=cid, args=args)


@comhwal_bp.get("/api/friends")
def comhwal_friends_list():
    _ensure_db()
    cid = _valid_client_id(request.args.get("client_id"))
    if not cid:
        return jsonify(ok=False, error="bad client_id"), 400
    now = time.time()
    today = _kst_now().strftime("%Y-%m-%d")
    try:
        con = _connect()
        try:
            me = _ensure_player(con, cid)
            friends = []
            for r in con.execute(
                "SELECT p.* FROM comhwal_friends f JOIN comhwal_presence p ON p.client_id = f.friend_id WHERE f.client_id=? ORDER BY p.last_seen DESC",
                (cid,),
            ):
                friends.append(_player_public(r, now, today))
            con.commit()
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    resp = jsonify(ok=True, me={"client_id": cid, "friend_code": me["friend_code"], "nickname": me["nickname"] or ""}, friends=friends)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@comhwal_bp.post("/api/friends/add")
def comhwal_friends_add():
    _ensure_db()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(ok=False, error="bad json"), 400
    cid = _valid_client_id(data.get("client_id"))
    if not cid:
        return jsonify(ok=False, error="bad client_id"), 400
    if not _rate_ok("fr:" + cid):
        return jsonify(ok=False, error="rate limited"), 429
    query = _clean_str(data.get("query"), 24)
    if not query:
        return jsonify(ok=False, error="empty"), 400
    now = time.time()
    today = _kst_now().strftime("%Y-%m-%d")
    try:
        con = _connect()
        try:
            _ensure_player(con, cid)
            target = con.execute("SELECT * FROM comhwal_presence WHERE UPPER(friend_code)=?", (query.upper(),)).fetchone()
            if not target:
                target = con.execute(
                    "SELECT * FROM comhwal_presence WHERE nickname_norm=? ORDER BY last_seen DESC LIMIT 1",
                    (_norm_nick(query),),
                ).fetchone()
            if not target:
                target = con.execute(
                    "SELECT * FROM comhwal_presence WHERE nickname=? ORDER BY last_seen DESC LIMIT 1", (query,)
                ).fetchone()
            if not target:
                return jsonify(ok=False, error="not_found", message="그 코드·닉네임의 친구를 찾지 못했어요."), 404
            if target["client_id"] == cid:
                return jsonify(ok=False, error="self", message="내 코드는 친구로 추가할 수 없어요 😊"), 400
            exists = con.execute(
                "SELECT 1 FROM comhwal_friends WHERE client_id=? AND friend_id=?", (cid, target["client_id"])
            ).fetchone()
            con.execute(
                "INSERT OR IGNORE INTO comhwal_friends (client_id, friend_id, created_at) VALUES (?,?,?)",
                (cid, target["client_id"], now),
            )
            con.commit()
            friend = _player_public(target, now, today)
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True, already=bool(exists), friend=friend)


@comhwal_bp.post("/api/friends/remove")
def comhwal_friends_remove():
    _ensure_db()
    data = request.get_json(silent=True) or {}
    cid = _valid_client_id(data.get("client_id"))
    fid = _valid_client_id(data.get("friend_id"))
    if not cid or not fid:
        return jsonify(ok=False, error="bad id"), 400
    try:
        con = _connect()
        try:
            con.execute("DELETE FROM comhwal_friends WHERE client_id=? AND friend_id=?", (cid, fid))
            con.commit()
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True)


@comhwal_bp.post("/api/friends/cheer")
def comhwal_friends_cheer():
    _ensure_db()
    data = request.get_json(silent=True) or {}
    cid = _valid_client_id(data.get("client_id"))
    fid = _valid_client_id(data.get("friend_id"))
    if not cid or not fid:
        return jsonify(ok=False, error="bad id"), 400
    if not _rate_ok("ch:" + cid):
        return jsonify(ok=False, error="rate limited"), 429
    now = time.time()
    try:
        con = _connect()
        try:
            if not con.execute("SELECT 1 FROM comhwal_friends WHERE client_id=? AND friend_id=?", (cid, fid)).fetchone():
                return jsonify(ok=False, error="not_friend", message="먼저 친구로 추가해 주세요!"), 403
            last = con.execute(
                "SELECT created_at FROM comhwal_cheers WHERE from_id=? AND to_id=? ORDER BY id DESC LIMIT 1", (cid, fid)
            ).fetchone()
            if last and now - float(last["created_at"] or 0) < 20:
                return jsonify(ok=True, throttled=True)
            me = _ensure_player(con, cid)
            con.execute(
                "INSERT INTO comhwal_cheers (from_id, to_id, from_nick, created_at) VALUES (?,?,?,?)",
                (cid, fid, me["nickname"] or "친구", now),
            )
            con.commit()
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True)


# ─────────────── 🐛 버그신고 (필터 + 레이트 리밋 + 관리자 처리) ───────────────
def bug_filter_reason(text):
    """부적절/스팸 필터. 통과하면 None, 걸리면 사용자에게 보여 줄 정중한 사유."""
    raw = _clean_str(text, 2000)
    if len(raw) < 5:
        return "내용이 너무 짧아요. 5자 이상으로 자세히 적어 주세요."
    if len(raw) > 300:
        return "내용은 300자 이하로 적어 주세요."
    flat = re.sub(r"\s+", "", raw).lower()
    for w in _PROFANITY:
        if w in flat:
            return "불편한 표현은 남길 수 없어요. 정중한 표현으로 다시 적어 주세요."
    if BUG_URL_RE.search(raw):
        return "링크·광고성 주소는 신고에 넣을 수 없어요. 문제 내용만 적어 주세요."
    if BUG_REPEAT_RE.search(flat):
        return "같은 글자가 너무 많이 반복됐어요. 내용을 조금만 정리해 주세요."
    if len(set(flat)) <= 2:
        return "내용을 조금 더 자세히 적어 주세요."
    return None


@comhwal_bp.post("/api/bugreport")
def comhwal_bugreport():
    _ensure_db()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(ok=False, error="bad json", message="잘못된 요청이에요."), 400
    cid = _valid_client_id(data.get("client_id"))
    if not cid:
        return jsonify(ok=False, error="bad client_id"), 400
    if not _rate_ok("bug:" + cid):
        return jsonify(ok=False, error="rate limited", message="잠시 후 다시 시도해 주세요."), 429
    category = _clean_str(data.get("category"), 20)
    if category not in BUG_CATEGORIES:
        return jsonify(ok=False, error="bad category", message="신고 분류를 골라 주세요."), 400
    message = data.get("message")
    reason = bug_filter_reason(message)
    if reason:
        return jsonify(ok=False, error="filtered", message=reason), 400
    message = _clean_str(message, 300)
    nickname = _clean_str(data.get("nickname"), 16)
    ctx = data.get("context")
    context = ""
    if isinstance(ctx, dict):
        context = json.dumps({k: _clean_str(ctx.get(k), 60) for k in ("question_id", "mode", "detail", "screen", "version") if ctx.get(k)}, ensure_ascii=False)[:240]
    elif ctx:
        context = _clean_str(ctx, 200)
    now = time.time()
    kst = _kst_now()
    try:
        con = _connect()
        try:
            last = con.execute("SELECT created_at FROM comhwal_bug_reports WHERE client_id=? ORDER BY id DESC LIMIT 1", (cid,)).fetchone()
            if last and now - float(last["created_at"] or 0) < BUG_RATE_SEC:
                return jsonify(ok=False, error="too_fast", message="방금 접수했어요! 15초 뒤에 다시 보내 주세요."), 429
            cur = con.execute(
                "INSERT INTO comhwal_bug_reports (client_id, nickname, category, message, context, status, created_at, day, time) VALUES (?,?,?,?,?, 'open', ?,?,?)",
                (cid, nickname, category, message, context, now, kst.strftime("%Y-%m-%d"), kst.strftime("%H:%M")),
            )
            con.commit()
            rid = cur.lastrowid
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True, id=int(rid))


@comhwal_bp.get("/api/admin/bugs")
def comhwal_admin_bugs():
    if not _is_authed():
        return jsonify(ok=False, error="unauthorized"), 401
    _ensure_db()
    status = _clean_str(request.args.get("status"), 10) or "all"
    if status not in ("all", "open", "done"):
        status = "all"
    now = time.time()
    try:
        con = _connect()
        try:
            if status == "all":
                rows = con.execute("SELECT * FROM comhwal_bug_reports ORDER BY id DESC LIMIT 100").fetchall()
            else:
                rows = con.execute("SELECT * FROM comhwal_bug_reports WHERE status=? ORDER BY id DESC LIMIT 100", (status,)).fetchall()
            reports = [{
                "id": int(r["id"]), "client_id": (r["client_id"] or "")[:6], "nickname": r["nickname"] or "",
                "category": r["category"], "message": r["message"] or "", "context": r["context"] or "",
                "status": r["status"], "created_at": int(r["created_at"] or 0),
                "day": r["day"] or "", "time": r["time"] or "",
                "ago": int(max(0, now - float(r["created_at"] or 0))),
            } for r in rows]
            counts = {
                "open": int(con.execute("SELECT COUNT(*) FROM comhwal_bug_reports WHERE status='open'").fetchone()[0]),
                "done": int(con.execute("SELECT COUNT(*) FROM comhwal_bug_reports WHERE status='done'").fetchone()[0]),
            }
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    resp = jsonify(ok=True, reports=reports, counts=counts)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@comhwal_bp.post("/api/admin/bugs/<int:bug_id>/resolve")
def comhwal_admin_bug_resolve(bug_id):
    if not _is_authed():
        return jsonify(ok=False, error="unauthorized"), 401
    _ensure_db()
    data = request.get_json(silent=True) or {}
    st = _clean_str(data.get("status"), 8) or "done"
    if st not in ("open", "done"):
        st = "done"
    try:
        con = _connect()
        try:
            con.execute("UPDATE comhwal_bug_reports SET status=? WHERE id=?", (st, bug_id))
            con.commit()
        finally:
            con.close()
    except Exception:
        return jsonify(ok=False, error="db error"), 500
    return jsonify(ok=True, id=bug_id, status=st)


# ── CORS (APK file:// origin 에서 /comhwal/api/health 조회 대응 · API 경로만) ──
@comhwal_bp.after_request
def _comhwal_cors(resp):
    if request.path.startswith("/comhwal/api/"):
        resp.headers["Access-Control-Allow-Origin"] = "*"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Admin-Password"
        resp.headers["Access-Control-Max-Age"] = "600"
    return resp
