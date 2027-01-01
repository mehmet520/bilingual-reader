// texts.js - the module's texts and the host's, in the display language

function lang() {
  if (typeof cfg.lang === 'function') return norm(cfg.lang());
  if (cfg.displayLanguage) {
    // read directly: the row's options are texts in the language (get() would ask lang() again)
    var s = null;
    try {
      s = JSON.parse(store.get(P + '.uiLang'));
    } catch (e) {}
    if (s == null) s = LANGDEF;
    return s === 'en' || s === 'de' || s === 'tr' ? s : s === 'page' ? pageLang() : browserLang();
  }
  return norm(cfg.lang || root.lang || 'en');
}
// Page Language (the user's decision 28.12.2026): the interface in the language the page is written in (cfg.pageLang, else the
// page's lang attribute) when the modules have it (en, de, tr), else the host's fallback (cfg.fallbackLang, else the browser's);
// a host makes it the default with displayLanguage: {default: 'page'}
var LANGDEF = (cfg.displayLanguage && typeof cfg.displayLanguage === 'object' && cfg.displayLanguage.default) || 'auto';
function pageLang() {
  var l = String((typeof cfg.pageLang === 'function' ? cfg.pageLang() : cfg.pageLang) || root.lang || '')
    .slice(0, 2)
    .toLowerCase();
  return l === 'en' || l === 'de' || l === 'tr' ? l : cfg.fallbackLang ? norm(cfg.fallbackLang) : browserLang();
}
// the module's strings (mt) and the host's (ht) through the page core: a notice or a window that is open follows a new display language
var words = PC.texts(TEXT, { lang: lang, t: cfg.t, texts: cfg.texts });
function mt(s, v) {
  return words(s, v);
}
function ht(x, v) {
  return words.host(x, v);
}
// a topic text of the ⓘ box: [[name]] is a setting's or option's name, bold and blue (§10.8)
function rich(x) {
  return esc(x).replace(/\[\[(.+?)\]\]/g, '<b>$1</b>');
}
