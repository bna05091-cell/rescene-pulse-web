"""컴활 2급 정복 (/comhwal/) — 완전히 격리된 Blueprint.

- 리센느 사이트(/), 1초겜 아케이드(/arcade/), 설원 사냥 타이쿤(/frosthunt/)과
  코드·DB 모두 분리된 자체 SQLite(comhwal.db)만 사용한다.
- 정적 웹앱: comhwal/ 폴더 (index.html + css/js)
- 이벤트 수집: POST /comhwal/api/event  (익명 visitor id, IP 미저장)
- 관리자 통계: GET /comhwal/api/admin/stats  (헤더 X-Admin-Password == 솔티드 SHA-256 해시, 실패 시 401)
"""
import hmac
import json
import os
import re
import sqlite3
import threading
import time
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
        generated_at=int(time.time()),
    )
    resp.headers["Cache-Control"] = "no-store"
    return resp


@comhwal_bp.get("/api/health")
def comhwal_health():
    return jsonify(ok=True, service="comhwal", time=int(time.time()))
