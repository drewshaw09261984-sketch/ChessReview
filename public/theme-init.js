(function () {
  try {
    var allowed = {
      'cyan-hud': true,
      'crimson-tactical': true,
      'emerald-matrix': true,
      'royal-amethyst': true,
      'amber-brass': true,
      'arctic-white': true
    };
    var saved = localStorage.getItem('chessin.appTheme');
    if (saved && allowed[saved]) {
      document.documentElement.setAttribute('data-app-theme', saved);
    }
  } catch (e) {}
})();
