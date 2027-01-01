// services.js - the AI services, built in and the reader's own

function own() {
  try {
    return JSON.parse(get('services', '[]')) || [];
  } catch (e) {
    return [];
  }
}
function services() {
  return SERVICES.concat(
    own().map(function (s) {
      return {
        id: s.id,
        name: s.name,
        url: s.url,
        fills: /\{q\}/.test(s.url) ? 'unknown' : 'copy',
        max: 6000,
        own: true,
      };
    })
  );
}
function service(id) {
  var all = services();
  return (
    all.filter(function (s) {
      return s.id === (id || get('service', cfg.service || 'chatgpt'));
    })[0] || all[0]
  );
}
// the service's page without a question, for one whose address would send it at once (or may): its own "open", else the address without what takes the question
function pageOf(svc) {
  if (svc.open || !/\{q\}/.test(svc.url)) return svc.open || svc.url;
  var u = new URL(svc.url);
  Array.from(u.searchParams.keys()).forEach(function (k) {
    if (/\{q\}/.test(u.searchParams.get(k))) u.searchParams.delete(k);
  });
  return /\{q\}|%7Bq%7D/i.test(u.href) ? u.origin + '/' : u.href;
}
B.services = services;
B.service = service;
