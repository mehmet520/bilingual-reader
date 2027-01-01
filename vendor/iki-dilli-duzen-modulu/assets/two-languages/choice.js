// choice.js - the languages and the layout chosen

function known(l) {
  return languages.indexOf(l) >= 0;
}
function wished(o) {
  var x = { main: state.main, second: state.second, layout: state.layout },
    l = o.layout;
  if (layouts.indexOf(l) >= 0) x.layout = l;
  if (known(o.main)) {
    if (o.second === undefined && o.main === x.second) x.second = x.main; // the second language becomes the main one: the two change places
    x.main = o.main;
  }
  if (o.second !== undefined) {
    if (known(o.second) && o.second === x.main && o.main === undefined && x.second) x.main = x.second;
    x.second = known(o.second) ? o.second : '';
  }
  if (x.second === x.main) x.second = '';
  return x;
}
// info: {source, say: a notice tells what is shown, flash: false}
function set(o, info) {
  info = info || {};
  var was = { main: state.main, second: state.second || null, layout: state.layout, shown: shown },
    x = wished(o || {});
  if (ready && x.main === state.main && x.second === state.second && x.layout === state.layout) return false;
  var run = function () {
    if (state.second) lastSecond = state.second;
    state = x;
    lay(groups);
  };
  if (ready) {
    change(run, { flash: info.flash, to: x });
    store();
  } else run();
  emit(was, info.source || 'api');
  if (ready && info.say) say(was);
  return true;
}
function defaultSecond(main) {
  var d = typeof cfg.second === 'function' ? cfg.second(main) : cfg.second;
  return (
    (d !== main && known(d) && d) ||
    languages.filter(function (l) {
      return l !== main;
    })[0] ||
    ''
  );
}
// the second language that comes back when two languages are shown again
function nextSecond() {
  var v = (SP && SP.get(ROW.second)) || lastSecond;
  return v !== state.main && known(v) ? v : defaultSecond(state.main);
}
function emit(was, source) {
  var x = Object.assign(get(), { was: was, source: source });
  hooks.forEach(function (f) {
    try {
      f(x);
    } catch (e) {
      console.error(e);
    }
  });
}
function get() {
  return { main: state.main, second: state.second || null, layout: state.layout, shown: shown };
}
function say(was) {
  if (cfg.notices === false) return;
  var second = state.second && mt('Second language: {l}', { l: sayName(state.second) }),
    first = mt('Main language: {l}', { l: sayName(state.main) });
  if (was && state.main === was.main) {
    if (!state.second) return void PC.notify(mt('Second language: off'));
    if (state.second === was.second) return void PC.notify(sayName(state.second) + ': ' + mt(NAME[shown]));
  }
  PC.notify(first + (second ? ' | ' + second : ''));
}
var BY = { source: 'user', say: true };
// the next layout in turn; while one language is shown, the second one comes back first
function cycle(info) {
  if (!state.second) return set({ second: nextSecond() }, info || BY);
  var L = offered();
  return set({ layout: L[(L.indexOf(shown) + 1) % L.length] }, info || BY);
}
