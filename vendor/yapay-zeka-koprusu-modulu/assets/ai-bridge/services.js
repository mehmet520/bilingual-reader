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
B.services = services;
B.service = service;
