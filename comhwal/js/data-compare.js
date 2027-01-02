/* ============================================================
   ⚖️ 헷갈림 비교 도감 (22장) — 시험 단골 비교 + 일상 비유
   ============================================================ */
(function () {
  'use strict';
  window.CW_COMPARE = [
    { id: 'c01', icon: '🔎', title: 'VLOOKUP vs HLOOKUP', cat: '함수',
      cols: [
        { name: 'VLOOKUP', tag: '세로(Vertical)', color: '#5b8cff', points: ['표의 첫 열에서 값을 찾음', '같은 행에서 지정한 열 번호의 값 반환', '인수: (찾을 값, 범위, 열 번호, FALSE)'] },
        { name: 'HLOOKUP', tag: '가로(Horizontal)', color: '#ff5c8a', points: ['표의 첫 행에서 값을 찾음', '같은 열에서 지정한 행 번호의 값 반환', '인수: (찾을 값, 범위, 행 번호, FALSE)'] }
      ],
      analogy: 'VLOOKUP = 세로 명단에서 이름 찾아 오른쪽 칸 전화번호 읽기 / HLOOKUP = 가로 시간표에서 요일 찾아 아래 칸 과목 읽기' },
    { id: 'c02', icon: '🔢', title: 'COUNT vs COUNTA vs COUNTBLANK', cat: '함수',
      cols: [
        { name: 'COUNT', tag: '숫자만', color: '#5b8cff', points: ['숫자가 입력된 셀의 개수', '글자·빈칸은 세지 않음'] },
        { name: 'COUNTA', tag: '비어 있지 않으면 다', color: '#22c3a6', points: ['공백이 아닌 모든 셀의 개수', '글자·숫자·오류·공백문자 모두 포함'] },
        { name: 'COUNTBLANK', tag: '빈칸만', color: '#ff8c42', points: ['빈 셀의 개수', '공백("") 수식 결과도 빈칸으로 셈'] }
      ],
      analogy: 'COUNT = 숫자만 세는 회계사 / COUNTA = A(All) 비어 있지 않으면 다 세는 인원계산기 / COUNTBLANK = 빈자리만 세는 자리 안내원' },
    { id: 'c03', icon: '🔒', title: '상대 vs 절대 vs 혼합 참조', cat: '기초',
      cols: [
        { name: 'A1', tag: '상대 참조', color: '#5b8cff', points: ['복사하면 행·열 모두 바뀜', '기본 참조 방식'] },
        { name: '$A$1', tag: '절대 참조', color: '#e0316e', points: ['복사해도 절대 안 바뀜', 'F4를 한 번 누르면 $A$1'] },
        { name: '$A1 / A$1', tag: '혼합 참조', color: '#e67700', points: ['$A1 = 열만 고정', 'A$1 = 행만 고정', '$ 바로 뒤가 자물쇠!'] }
      ],
      analogy: '$A$1 = 종이에 콕 박아 둔 압정 / $A1 = 열에만 채운 자물쇠 / A1 = 아무 데나 따라 움직이는 뜨내기' },
    { id: 'c04', icon: '✂️', title: 'LEFT vs MID vs RIGHT', cat: '함수',
      cols: [
        { name: 'LEFT(문자열, n)', tag: '왼쪽부터', color: '#5b8cff', points: ['왼쪽에서 n글자', 'LEFT("컴퓨터",2) = "컴퓨"'] },
        { name: 'MID(문자열, 시작, n)', tag: '중간부터', color: '#a06bff', points: ['시작 위치(1부터)에서 n글자', 'MID("2027-01-02",6,2) = "01"'] },
        { name: 'RIGHT(문자열, n)', tag: '오른쪽부터', color: '#ff5c8a', points: ['오른쪽에서 n글자', 'RIGHT("K2027-0451",4) = "0451"'] }
      ],
      analogy: 'LEFT = 왼쪽 끝에서 한 줌 / RIGHT = 오른쪽 끝에서 한 줌 / MID = 중간을 콕 집어 한 줌 (시작 위치가 꼭 필요!)' },
    { id: 'c05', icon: '🔍', title: 'FIND vs SEARCH', cat: '함수',
      cols: [
        { name: 'FIND', tag: '엄격', color: '#e0316e', points: ['대소문자를 구분함', '와일드카드(*, ?) 사용 불가', '찾으면 위치(숫자) 반환'] },
        { name: 'SEARCH', tag: '관대', color: '#22c3a6', points: ['대소문자를 구분하지 않음', '와일드카드(*, ?) 사용 가능', '찾으면 위치(숫자) 반환'] }
      ],
      analogy: 'FIND = 깐깐한 반장(대소문자 다 따짐) / SEARCH = 너그러운 선생님(대소문자 눈감아 주고 와일드카드도 OK)' },
    { id: 'c06', icon: '🚨', title: '#N/A vs #REF! vs #VALUE!', cat: '오류',
      cols: [
        { name: '#N/A', tag: '찾는 값 없음', color: '#e67700', points: ['VLOOKUP 등에서 찾는 값이 범위에 없을 때', 'Not Available'] },
        { name: '#REF!', tag: '참조 깨짐', color: '#e0316e', points: ['참조하던 셀·범위가 삭제되었을 때', '유령이 주소를 잃음'] },
        { name: '#VALUE!', tag: '형식이 안 맞음', color: '#5b8cff', points: ['숫자 자리에 글자 등 잘못된 인수·연산자', '예: ="점"+88'] }
      ],
      analogy: '#N/A = 찾는 친구가 명단에 없음 / #REF! = 전화 걸었는데 친구 집 주소가 사라짐 / #VALUE! = 숫자인 줄 알았는데 글자였음' },
    { id: 'c07', icon: '💥', title: '#DIV/0! vs #NAME? vs #NUM!', cat: '오류',
      cols: [
        { name: '#DIV/0!', tag: '0으로 나눔', color: '#e0316e', points: ['0 또는 빈 셀로 나눗셈', '분모가 0!'] },
        { name: '#NAME?', tag: '이름 오타', color: '#a06bff', points: ['함수 이름·정의된 이름을 잘못 입력', '예: =SMM(A1:A5)'] },
        { name: '#NUM!', tag: '숫자 불가능', color: '#e67700', points: ['숫자 오류(음수의 제곱근 등)', '예: =SQRT(-1)'] }
      ],
      analogy: '#DIV/0! = 피자 0명한테 나누기 / #NAME? = 함수 이름을 잘못 불렀어! / #NUM! = 숫자로는 불가능한 주문!' },
    { id: 'c08', icon: '🧠', title: 'RAM vs ROM', cat: '하드웨어',
      cols: [
        { name: 'RAM', tag: '휘발성 · 읽기/쓰기', color: '#5b8cff', points: ['전원 끄면 내용 사라짐', '읽고 쓰기 모두 가능', '주기억장치(책상)'] },
        { name: 'ROM', tag: '비휘발성 · 읽기 전용', color: '#22c3a6', points: ['전원 꺼도 내용 유지', '기본적으로 읽기만 가능', 'BIOS 등 펌웨어 저장'] }
      ],
      analogy: 'RAM = 책상 위(전기 끄면 싹 치워짐) / ROM = 돌에 새긴 금고(안 지워짐)' },
    { id: 'c09', icon: '⚙️', title: '컴파일러 vs 인터프리터', cat: '소프트웨어',
      cols: [
        { name: '컴파일러', tag: '한 번에 통번역', color: '#5b8cff', points: ['고급 언어 전체를 기계어로 한 번에 번역', '실행 속도가 빠름', 'C, Java 등'] },
        { name: '인터프리터', tag: '한 줄씩 통역', color: '#ff8c42', points: ['명령을 한 줄씩 해석하며 실행', '수정·디버깅이 쉬움', 'Python, JavaScript 등'] }
      ],
      analogy: '컴파일러 = 책 전체를 미리 번역해 출간(빠름) / 인터프리터 = 무전 통역사처럼 한 문장씩 즉시 통역(수정 쉬움)' },
    { id: 'c10', icon: '📦', title: 'TCP vs UDP', cat: '네트워크',
      cols: [
        { name: 'TCP', tag: '등기우편 · 신뢰성', color: '#5b8cff', points: ['연결 지향(3-way 핸드셰이크)', '순서·오류를 확인해 재전송', '웹·이메일·파일 전송'] },
        { name: 'UDP', tag: '전단지 · 속도', color: '#ff8c42', points: ['비연결형', '확인 응답 없이 빠르게 전송', '실시간 스트리밍·게임·DNS'] }
      ],
      analogy: 'TCP = 등기우편(받았는지 확인!) / UDP = 전단지 뿌리기(빠르지만 확인 안 함!)' },
    { id: 'c11', icon: '🧱', title: '피벗 테이블 vs 부분합', cat: '데이터',
      cols: [
        { name: '피벗 테이블', tag: '자유자재 요약', color: '#7048e8', points: ['행·열·값·필터로 자유롭게 배치', '원본은 그대로 두고 새 시트에 요약', '원본이 바뀌면 새로 고침 필요'] },
        { name: '부분합', tag: '정렬 후 그룹 요약', color: '#0ca678', points: ['먼저 기준 열로 정렬 필수', '원본 데이터 사이에 그룹별 요약 행이 삽입됨', '합계·평균·개수 등 요약 함수'] }
      ],
      analogy: '피벗테이블 = 레고 블록처럼 끌어다 붙이면 요약표가 뚝딱! / 부분합 = 줄 세운 뒤 반별로 합계 줄 끼워 넣기!' },
    { id: 'c12', icon: '🎯', title: 'ROUND vs ROUNDUP vs ROUNDDOWN vs TRUNC', cat: '함수',
      cols: [
        { name: 'ROUND', tag: '반올림', color: '#5b8cff', points: ['5 이상이면 올림, 미만이면 버림', 'ROUND(1666.25,0) = 1666'] },
        { name: 'ROUNDUP', tag: '무조건 올림', color: '#e0316e', points: ['무조건 위로', 'ROUNDUP(1666.25,0) = 1667'] },
        { name: 'ROUNDDOWN', tag: '무조건 버림', color: '#0ca678', points: ['무조건 아래로', 'ROUNDDOWN(1666.25,0) = 1666'] },
        { name: 'TRUNC / INT', tag: '소수 잘라내기 / 내림', color: '#e67700', points: ['TRUNC(-2.5) = -2 (소수점 이하 버림)', 'INT(-2.5) = -3 (작거나 같은 정수로 내림)'] }
      ],
      analogy: 'ROUND = 반반 반올림 / ROUNDUP = 천장까지 무조건 / ROUNDDOWN = 바닥까지 무조건 / INT는 음수에서 수직선 왼쪽으로!' },
    { id: 'c13', icon: '➕', title: 'SUMIF vs SUMIFS', cat: '함수',
      cols: [
        { name: 'SUMIF', tag: '조건 1개', color: '#5b8cff', points: ['(조건범위, 조건, 합계범위)', '조건이 먼저, 합계가 나중!', '합계범위 생략 가능'] },
        { name: 'SUMIFS', tag: '조건 여러 개', color: '#e0316e', points: ['(합계범위, 조건범위1, 조건1, ...)', '합계 범위가 맨 앞!', '모든 조건을 만족(AND)하는 행만 합산'] }
      ],
      analogy: 'SUMIF = 담임 한 명에게 조건 물어보고 합계 / SUMIFS = 합계 통장을 먼저 꺼내고, 문지기 여러 명에게 조건을 확인!' },
    { id: 'c14', icon: '🔀', title: 'IF vs IFS', cat: '함수',
      cols: [
        { name: 'IF', tag: '조건 1개', color: '#5b8cff', points: ['IF(조건, 참, 거짓)', '여러 조건이면 IF 안에 IF를 중첩'] },
        { name: 'IFS', tag: '조건 여러 개', color: '#22c3a6', points: ['IFS(조건1, 값1, 조건2, 값2, ...)', '처음 참이 되는 조건의 값을 반환', 'TRUE, 기본값으로 나머지 처리'] }
      ],
      analogy: 'IF = 갈림길 이정표 하나 / IFS = 위에서부터 차례대로 검사하는 체크리스트!' },
    { id: 'c15', icon: '🧹', title: '자동 필터 vs 고급 필터', cat: '데이터',
      cols: [
        { name: '자동 필터', tag: '간단 필터', color: '#5b8cff', points: ['열 머리글의 화살표로 조건 선택', '조건에 맞지 않는 행은 숨김', '결과를 다른 곳에 복사 불가'] },
        { name: '고급 필터', tag: '조건 영역 사용', color: '#e67700', points: ['별도의 조건 영역 사용(첫 행은 필드명)', '같은 행 = AND, 다른 행 = OR', '조건을 다른 위치에, 결과도 다른 곳에 복사 가능'] }
      ],
      analogy: '자동 필터 = 돋보기로 간단히 골라 보기 / 고급 필터 = 조건을 적은 맞춤 주문서로 정교하게 골라 담기!' },
    { id: 'c16', icon: '📈', title: '꺾은선형 vs 원형 vs 세로 막대형', cat: '차트',
      cols: [
        { name: '꺾은선형', tag: '추이', color: '#5b8cff', points: ['시간의 흐름에 따른 변화', '예: 연도별 매출 추이'] },
        { name: '원형', tag: '비율', color: '#ff5c8a', points: ['전체에 대한 각 항목의 비율', '데이터 계열 1개만 표시'] },
        { name: '세로 막대형', tag: '크기 비교', color: '#0ca678', points: ['항목 간 값의 크기 비교', '예: 과목별 평균 점수'] }
      ],
      analogy: '꺾은선 = 시간에 따른 등산로 높이 변화 / 원형 = 피자 조각 비율 / 막대 = 키 재기 기둥!' },
    { id: 'c17', icon: '🎨', title: '비트맵 vs 벡터', cat: '멀티미디어',
      cols: [
        { name: '비트맵(래스터)', tag: '픽셀 점', color: '#e0316e', points: ['점(픽셀)의 집합', '확대하면 계단 현상(깨짐)', '사진(JPEG·PNG)에 적합'] },
        { name: '벡터', tag: '수학 곡선', color: '#22c3a6', points: ['점·선·곡선을 수학적으로 표현', '확대해도 깨지지 않음', '로고·글꼴·일러스트에 적합'] }
      ],
      analogy: '비트맵 = 모자이크 블록(확대하면 칸이 보임) / 벡터 = 수학으로 그린 선(아무리 당겨도 매끈!)' },
    { id: 'c18', icon: '🗜️', title: '손실 압축 vs 무손실 압축', cat: '멀티미디어',
      cols: [
        { name: '손실 압축', tag: '조금 버리고 확 줄임', color: '#e0316e', points: ['용량을 크게 줄임, 원본과 100% 같지는 않음', 'JPEG, MP3, MPEG(H.264 등)'] },
        { name: '무손실 압축', tag: '하나도 안 버림', color: '#22c3a6', points: ['압축을 풀면 원본과 똑같음', 'ZIP, PNG, GIF, FLAC'] }
      ],
      analogy: '손실 = 사진을 살짝 뭉개서 파일 다이어트 / 무손실 = 짐을 꽉꽉 눌러 담아도 내용물은 그대로!' },
    { id: 'c19', icon: '🤖', title: '지도학습 vs 비지도학습 vs 강화학습', cat: 'AI',
      cols: [
        { name: '지도학습', tag: '정답 있음', color: '#5b8cff', points: ['레이블(정답)이 붙은 데이터로 학습', '분류·회귀'] },
        { name: '비지도학습', tag: '정답 없음', color: '#a06bff', points: ['정답 없이 패턴·군집을 찾음', '군집화'] },
        { name: '강화학습', tag: '보상으로 학습', color: '#e67700', points: ['행동 → 보상·벌점을 통해 학습', '게임 AI, 로봇 제어'] }
      ],
      analogy: '지도학습 = 정답지 있는 문제집 / 비지도학습 = 정답 없이 비슷한 친구끼리 모이기 / 강화학습 = 게임하며 점수 많이 받는 법 깨우치기' },
    { id: 'c20', icon: '🦠', title: '바이러스 vs 웜 vs 트로이 목마', cat: '보안',
      cols: [
        { name: '바이러스', tag: '기생', color: '#e0316e', points: ['다른 파일에 기생하여 감염', '사용자가 실행해야 퍼짐'] },
        { name: '웜', tag: '자기 복제', color: '#e67700', points: ['숙주 없이 스스로 복제', '네트워크로 스스로 전파'] },
        { name: '트로이 목마', tag: '위장', color: '#5b8cff', points: ['정상 프로그램으로 위장', '스스로 복제하지 않음, 백도어·정보 유출'] }
      ],
      analogy: '바이러스 = 다른 사람 몸에 얹혀사는 기생충 / 웜 = 혼자 불어나는 지렁이 / 트로이 목마 = 선물 상자에 숨은 병사' },
    { id: 'c21', icon: '🔑', title: '대칭키 vs 공개키 암호화', cat: '보안',
      cols: [
        { name: '대칭키(비밀키)', tag: '같은 열쇠', color: '#5b8cff', points: ['암호화·복호화에 같은 키', '속도가 빠름, 키 전달이 어려움'] },
        { name: '공개키(비대칭키)', tag: '한 쌍의 열쇠', color: '#22c3a6', points: ['공개키로 암호화 → 개인키로 복호화', '키 전달이 쉬움, 상대적으로 느림'] }
      ],
      analogy: '대칭키 = 하나의 열쇠로 잠그고 열기 / 공개키 = 누구나 잠글 수 있는 자물쇠(공개키)와 나만 가진 열쇠(개인키)' },
    { id: 'c22', icon: '🌐', title: 'IPv4 vs IPv6', cat: '네트워크',
      cols: [
        { name: 'IPv4', tag: '32비트', color: '#5b8cff', points: ['0~255 숫자 4개를 점(.)으로 구분', '예: 192.168.0.1', '주소 부족 문제'] },
        { name: 'IPv6', tag: '128비트', color: '#22c3a6', points: ['128비트로 주소 공간 확대', '콜론(:)으로 구분', 'IPv4 주소 부족 해결'] }
      ],
      analogy: 'IPv4 = 4칸짜리 집 주소(곧 꽉 참) / IPv6 = 6이 붙은 넓은 신도시 주소(128비트)' }
  ];
})();
