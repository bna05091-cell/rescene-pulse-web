/* 1초겜 아케이드 — 조기 테마 적용 (깜빡임 방지). 외부 스크립트라 CSP 'self' 허용. */
(function () {
  try {
    var saved = localStorage.getItem('quick_arcade_theme_v1');
    var theme = (saved === 'dark' || saved === 'light')
      ? saved
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
