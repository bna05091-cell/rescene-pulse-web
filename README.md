# RESCENE · PULSE 웹 배포 패키지

피클 앱 없이도 **누구나 일반 인터넷 브라우저(`https://...`)에서 소통방·공지·달력·개인 일정·버그신고를 전부 쓸 수 있는** 독립 실행 버전입니다.

## 포함된 파일
- `app.py` : Flask 서버 (관리자 비밀번호 로그인, 방문자별 쿠키 ID, 비속어·도배 6연속/2분 제한, SQLite 저장)
- `index.html` : 프론트엔드 페이지
- `bgm.mp3`, `hero-bg.jpg`, `minami.jpg` : 배경음악 및 이미지
- `requirements.txt`, `Procfile` : Render / Railway 배포 설정

## 무료 배포 방법 (Render 기준, 약 5분)
1. 이 폴더 안의 파일들을 GitHub 새 저장소(비공개/공개 아무거나)에 업로드합니다.
2. [Render](https://render.com)에 가입 후 **New → Web Service** 선택, 방금 만든 저장소 연결
3. 아래 값 입력:
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn app:app --bind 0.0.0.0:$PORT`
4. **Environment Variables**에 아래 2개 추가 (필수!):
   - `ADMIN_PASSWORD` : 내가 쓸 관리자 비밀번호 (미설정 시 기본값 `rescene1234` — 꼭 바꾸세요!)
   - `SECRET_KEY` : 아무 긴 랜덤 영문/숫자 문자열
5. **Create Web Service** 누르면 몇 분 뒤 `https://내주소.onrender.com` 주소가 생깁니다!

## 관리자 로그인
- 사이트 맨 아래 **`관리자 로그인`** 버튼을 눌러 설정한 `ADMIN_PASSWORD`로 로그인하면:
  - `📌 공지` 등록·삭제
  - `👑 관리자` 배지 표시 (쿨타임 제한 없음)
  - `멤버 사진` 업로드·삭제
  - `🚨 신고함` 및 `버그신고` 열람·처리 완료
  기능을 쓸 수 있습니다.

> 참고: Render 무료 플랜은 일정 시간 접속이 없으면 서버가 잠깐 쉬었다가 다시 켜지며, 디스크가 초기화될 수 있습니다. 오래 데이터를 보관하려면 PythonAnywhere 무료 플랜(파일 영구 보존)이나 Render Disk 옵션을 추천합니다.
