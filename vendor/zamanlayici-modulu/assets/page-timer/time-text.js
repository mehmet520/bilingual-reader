// time-text.js - seconds and times of day as text

function two(n) {
  return (n < 10 ? '0' : '') + n;
}
// h:mm:ss of whole seconds (no sign)
function hms(sec) {
  sec = Math.max(0, Math.floor(sec));
  return Math.floor(sec / 3600) + ':' + two(Math.floor((sec % 3600) / 60)) + ':' + two(sec % 60);
}
function hm(sec) {
  sec = Math.max(0, Math.floor(sec));
  return Math.floor(sec / 3600) + ':' + two(Math.floor((sec % 3600) / 60));
}
// a lap's length: m:ss under an hour, h:mm:ss above
function ms2(sec) {
  sec = Math.max(0, Math.floor(sec));
  return sec >= 3600 ? hms(sec) : Math.floor(sec / 60) + ':' + two(sec % 60);
}
function clock(t) {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(t));
  } catch (e) {
    var d = new Date(t);
    return two(d.getHours()) + ':' + two(d.getMinutes());
  }
}
