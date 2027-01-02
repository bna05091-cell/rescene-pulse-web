/* ============================================================
   컴활 2급 정복 — 메타 데이터 (유닛 · 레슨 · 보스 · 상점 · 랭크)
   ============================================================ */
(function () {
  'use strict';

  var UNITS = [
    {
      id: 1, title: '컴퓨터 기초', sub: '하드웨어 · 자료 표현 · PC 관리', icon: '🖥️',
      c1: '#5b8cff', c2: '#3b5bdb', light: '#dbe4ff',
      lessons: ['컴퓨터의 분류와 구성', 'CPU와 주기억장치', '보조기억장치와 입출력', '자료의 표현', 'PC 관리와 업그레이드']
    },
    {
      id: 2, title: 'Windows · 네트워크', sub: 'Windows 11 · 인터넷 · 최신 ICT', icon: '🌐',
      c1: '#22c3a6', c2: '#0ca678', light: '#c3fae8',
      lessons: ['Windows 11과 파일 탐색기', 'Windows 설정과 보조프로그램', '네트워크와 인터넷 기초', '인터넷 서비스와 웹', '최신 ICT와 신기술']
    },
    {
      id: 3, title: '보안 · 미디어 · AI', sub: '악성코드 · 멀티미디어 · 인공지능', icon: '🛡️',
      c1: '#ff8c42', c2: '#e8590c', light: '#ffe8cc',
      lessons: ['컴퓨터 범죄와 악성코드', '정보 보안과 암호화', '정보 윤리 · 저작권 · AI 윤리', '멀티미디어', '인공지능 기초와 활용']
    },
    {
      id: 4, title: '엑셀 기본 · 서식', sub: '시트 관리 · 셀 참조 · 서식 · 인쇄', icon: '📊',
      c1: '#a06bff', c2: '#7048e8', light: '#e5dbff',
      lessons: ['통합 문서와 시트 관리', '데이터 입력과 편집', '셀 서식과 조건부 서식', '데이터 관리', '페이지 설정 · 인쇄 · 매크로']
    },
    {
      id: 5, title: '핵심 함수', sub: '수식 · 오류 · 집계 · 논리 · 조회 · 문자', icon: '🧮',
      c1: '#ff5c8a', c2: '#e0316e', light: '#ffdeeb',
      lessons: ['수식과 오류', '합계 · 평균 · 조건부 집계', '논리 · 순위 · 조회', '문자 · 날짜 · 자릿수', '함수 실전 조합']
    },
    {
      id: 6, title: '피벗 · 차트 · 실기', sub: '부분합 · 피벗 · 차트 · 실기 전략', icon: '🏆',
      c1: '#f5b700', c2: '#e67700', light: '#fff3bf',
      lessons: ['부분합 · 데이터 표 · 시나리오', '피벗 테이블 · 피벗 차트', '차트 작성과 편집', '실기 기본작업 · 분석작업', '실전 모의 계산작업']
    }
  ];

  var BOSSES = [
    {
      id: 'b1', unit: 1, name: '블루스크린 킹', epithet: '파란 화면의 지배자', badge: '👑',
      taunts: ['0x000000FF… 넌 내 파란 화면에 갇혔다!', 'CPU 온도가… 올라간다…!', '리부팅 한 번 해 볼까? 히히!'],
      hitLines: ['으악! 시스템 다운 직전!', '파란 화면이… 깜빡여…!', '이럴 수가, 메모리 오류?!'],
      defeatLine: '안 돼… 강제 재부팅… 당하…다…', quote: 'RAM과 ROM도 구분 못 하면 평생 내 친구야!'
    },
    {
      id: 'b2', unit: 2, name: '와이파이 도깨비', epithet: '신호 약함… 분노 100%', badge: '📡',
      taunts: ['연결 끊김! 너의 패킷은 내가 삼켰다!', 'IP 주소를… 내놔라…!', '와이파이 1칸의 분노를 보아라!'],
      hitLines: ['삐-빅… 신호가 끊겨…!', '패킷 손실… 80퍼센트…!', '도메인을 못 찾겠다고?!'],
      defeatLine: '핑… 타임아웃… 나는… 연결 해제…', quote: 'SMTP가 뭔지 모르면 메일도 못 보낼걸?'
    },
    {
      id: 'b3', unit: 3, name: '트로이 목마 기사', epithet: '정상 프로그램인 척하는 배신자', badge: '🐴',
      taunts: ['내가 선물인 줄 알았지? 나는 악성코드다!', '방화벽 밖은 위험해… 내가 지켜줄게(거짓말)!', '비밀번호를 몰래 적어 두는 중~'],
      hitLines: ['크윽… 백신에 잡히고 있어…!', '키로거가… 노출됐다…!', '이건… 피싱이 아니야…!'],
      defeatLine: '격리 조치… 완료… 내가… 사라진다…', quote: '해시는 원래대로 되돌릴 수 없다고! 이 바보야!'
    },
    {
      id: 'b4', unit: 4, name: '#REF! 유령', epithet: '참조하던 셀이 사라진 원혼', badge: '👻',
      taunts: ['내가 참조하던 셀을… 삭제했겠지…?', '#REF! #REF! #REF!', '절대 참조($)를 잊으면… 내가 찾아간다…'],
      hitLines: ['참조가… 끊어졌어…!', '으악, 실행 취소가…!', '시트가… 삭제당했어…!'],
      defeatLine: '참조… 복구… 완료… 나는… 사라진다…', quote: '혼합 참조 $A1, A$1… 자물쇠 위치를 기억해…!'
    },
    {
      id: 'b5', unit: 5, name: 'VLOOKUP 드래곤', epithet: '첫 열에서만 찾는 비룡', badge: '🐉',
      taunts: ['첫 열에서 찾아라! 없으면 #N/A다!', 'FALSE를 잊었지? 내가 근삿값으로 놀려 주마!', '열 번호는 시트가 아니라 범위 기준이다!'],
      hitLines: ['#N/A… 내가… 못 찾겠어…!', '절대 참조가… 무너진다…!', '크아악… IFERROR에… 삼켜진다…!'],
      defeatLine: '드르렁… 정확히 일치… 찾음… 완료…', quote: 'HLOOKUP은 가로! 세로라고 다 VLOOKUP이 아니야!'
    },
    {
      id: 'b6', unit: 6, name: '피벗테이블 골렘', epithet: '행과 열을 회전하는 집계 거상', badge: '🗿',
      taunts: ['행·열·값 영역에 나를 배치해 봐라!', '새로 고침을 잊으면… 옛날 데이터로 널 짓밟지!', '원형 차트로 시간 흐름을 보겠다고? 웃기군!'],
      hitLines: ['크르릉… 필드가… 흔들려…!', '부분합… 정렬이… 무너졌다…!', '슬라이서에… 잘려 버렸어…!'],
      defeatLine: '쿠르릉… 피벗… 새로 고침… 완료…', quote: '부분합은 정렬이 먼저다… 잊지 마라…!'
    }
  ];

  var RANKS = [
    { min: 1, name: '입문자', icon: '🌱' },
    { min: 3, name: '스프레드시트 전사', icon: '⚔️' },
    { min: 5, name: '함수 마스터', icon: '🧙' },
    { min: 7, name: '컴활 2급 합격 예정자', icon: '👑' }
  ];

  var TITLES = [
    { id: 't_default', name: '컴활 새싹', price: 0, desc: '기본으로 주어지는 칭호' },
    { id: 't_cell', name: '셀 탐험가', price: 150, desc: 'A1부터 Z99까지 모험하는 중' },
    { id: 't_sum', name: '함수 견습생', price: 300, desc: 'SUM은 이제 눈 감고도 써요' },
    { id: 't_ref', name: '$A$1 수호자', price: 450, desc: '참조는 절대 흔들리지 않아' },
    { id: 't_vlookup', name: 'VLOOKUP 사냥꾼', price: 600, desc: '첫 열에서 못 찾으면 #N/A!' },
    { id: 't_pivot', name: '피벗테이블 조련사', price: 800, desc: '드래그 한 번으로 요약 뚝딱' },
    { id: 't_master', name: '컴활 2급 합격 예정자', price: 1200, desc: '시험장에 이 칭호 달고 갑니다' }
  ];

  var AURAS = [
    { id: 'a_default', name: '기본 슬레이트', price: 0, desc: '차분한 기본 다크 슬레이트', sw: ['#334155', '#0f172a', '#38bdf8'] },
    { id: 'a_violet', name: '네온 바이올렛', price: 200, desc: '보라빛 네온이 번쩍이는 전투 테마', sw: ['#7c3aed', '#2e1065', '#c084fc'] },
    { id: 'a_emerald', name: '에메랄드 스프레드', price: 350, desc: '초록불 켜진 정답 가득 테마', sw: ['#10b981', '#064e3b', '#6ee7b7'] },
    { id: 'a_sunset', name: '선셋 오렌지', price: 350, desc: '노을빛 함수 마법 테마', sw: ['#f97316', '#7c2d12', '#fdba74'] },
    { id: 'a_gold', name: '골드 크라운', price: 650, desc: '합격 예정자의 반짝이는 금빛 테마', sw: ['#eab308', '#713f12', '#fde047'] },
    { id: 'a_aurora', name: '오로라 드림', price: 950, desc: '하늘을 가로지르는 오로라 그라데이션', sw: ['#22d3ee', '#6d28d9', '#f472b6'] }
  ];

  var ITEMS = [
    { id: 'i_hint', name: '힌트 돋보기', icon: '🔍', price: 60, desc: '틀린 보기 2개를 화악 지워 줘요! (문제당 1회)' },
    { id: 'i_shield', name: '오답 방패', icon: '🛡️', price: 100, desc: '보스전에서 오답 1회의 HP 피해를 0으로 막아 줘요!' },
    { id: 'i_freeze', name: '시간 정지', icon: '⏱️', price: 120, desc: '스피드런·모의고사 남은 시간을 +15초 늘려 줘요!' }
  ];

  window.CW_META = {
    UNITS: UNITS,
    BOSSES: BOSSES,
    RANKS: RANKS,
    TITLES: TITLES,
    AURAS: AURAS,
    ITEMS: ITEMS,
    DAILY_GOAL: 60,
    ADMIN_PWD_SALT: '909d9d9c7b4c372522f9089b75ba520e',
    ADMIN_PWD_HASH: '1ec22364a74f04b59dfb78930d398bb4b34ed9850e344300d483a54138e750da',
    EXAM_RULES: {
      written: '필기: 컴퓨터 일반 20문항 + 스프레드시트 일반 20문항 · 40분 · 매 과목 40점 이상 & 평균 60점 이상 합격',
      practical: '실기: 스프레드시트 실무 1과목 · 40분 · 100점 만점에 70점 이상 합격 (기본 20 + 계산 40 + 분석 20 + 기타 20)',
      revision: '2027년부터 Windows 11 기준 · AI 기초 활용 / AI 윤리 포함 (2027~2029 출제기준)'
    }
  };
})();
