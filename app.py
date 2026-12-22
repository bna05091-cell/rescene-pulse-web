import base64
import json
import os
import re
import hmac
import secrets
import sqlite3
import time
import unicodedata
from flask import Flask, Response, g, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "rescene1234"
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("COOKIE_SECURE", "1") == "1"
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024  # 8MB 요청 크기 제한 (과부하 방어)

DATA_DIR = os.environ.get("DATA_DIR") or BASE_DIR
os.makedirs(DATA_DIR, exist_ok=True)
DB_PATH = os.path.join(DATA_DIR, "rescene.db")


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
    return resp


@app.get("/")
def serve_index():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/<path:filename>")
def serve_static_asset(filename):
    if filename in ("bgm.mp3", "hero-bg.jpg", "minami.jpg"):
        return send_from_directory(BASE_DIR, filename)
    return ("Not Found", 404)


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


def is_blocked_text(raw: str) -> bool:
    s = normalize_for_filter(raw)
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


def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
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
    return conn


def _client_key() -> str:
    fwd = (request.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
    ip = fwd or (request.remote_addr or "unknown")
    return ip



def _verify_admin_password(conn, pw: str) -> bool:
    if not pw:
        return False
    srow = conn.execute("SELECT value FROM settings WHERE key = 'admin_password_hash'").fetchone()
    if srow and srow["value"]:
        return check_password_hash(srow["value"], pw)
    return hmac.compare_digest(pw, ADMIN_PASSWORD)

def is_owner() -> bool:
    return bool(session.get("is_admin"))


@app.post("/api/admin/login")
def admin_login():
    body = request.get_json(silent=True) or {}
    pw = str(body.get("password") or "")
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
    body = request.get_json(silent=True) or {}
    cur_pw = str(body.get("current_password") or "")
    new_pw = str(body.get("new_password") or "")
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
        return jsonify(chats=get_chats(conn), photos=get_photo_meta(conn), notices=get_notices(conn))


@app.get("/api/me")
def me():
    return jsonify(role="owner" if is_owner() else "member", is_owner=is_owner())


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
    body = request.get_json(silent=True) or {}
    date_key = str(body.get("date_key") or "").strip()[:10]
    text = str(body.get("text") or "").strip()[:60]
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
    return Response(row["data"], mimetype=row["mime"])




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
