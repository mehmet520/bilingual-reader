// language.js - the display language changes

function relang() {
  PC.setLang(lang());
  if (built && el) render();
  if (btn) label();
  langHooks.forEach(function (f) {
    try {
      f(lang());
    } catch (e) {
      console.error(e);
    }
  });
  if (cfg.onLang)
    try {
      cfg.onLang(lang());
    } catch (e) {
      console.error(e);
    }
}
on('uiLang', function () {
  relang();
});
function setLang(l) {
  if (cfg.displayLanguage) set('uiLang', l === 'auto' ? 'auto' : norm(l), 'api');
  else {
    cfg.lang = norm(l);
    relang();
  }
  return api;
}
