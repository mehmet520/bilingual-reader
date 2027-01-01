// panel.js - the chip and the panel: what they are made of

var chip = null,
  panel = null,
  built = false,
  $ = function (s) {
    return panel ? panel.querySelector(s) : null;
  };
function build() {
  if (built || !document.body) return;
  built = true;
  chip = el('button', 'ptm-chip');
  chip.type = 'button';
  chip.hidden = true;
  chip.setAttribute('aria-haspopup', 'dialog');
  chip.setAttribute('aria-expanded', 'false');
  chip.setAttribute('aria-controls', uid + '-panel');
  chip.innerHTML = '<span class="ptm-ci"></span><span class="ptm-ct">0:00</span>';
  chip.addEventListener('click', function () {
    toggle();
  });
  if (typeof cfg.mountChip === 'function') cfg.mountChip(chip);
  else {
    var slot = typeof cfg.chip === 'string' ? document.querySelector(cfg.chip) : cfg.chip;
    if (slot) slot.appendChild(chip);
  }
  panel = el('div', 'ptm-panel');
  panel.id = uid + '-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', uid + '-h');
  document.body.appendChild(panel);
  panel.addEventListener('click', onClick);
  panel.addEventListener('keydown', onKey);
  panel.addEventListener('change', onInput);
  PC.panels.add(closeQuiet);
  PC.lightDismiss(panel, closeQuiet, {
    inside: function () {
      return [chip];
    },
    eat: true,
  });
  addEventListener('resize', function () {
    if (isOpen()) place();
  });
  skeleton();
  draw(true);
}
function skeleton() {
  var R = 52,
    C = 2 * Math.PI * R;
  panel.setAttribute('lang', lang());
  panel.innerHTML =
    '<div class="ptm-hd"><h2 id="' +
    uid +
    '-h">' +
    esc(mt('Timer')) +
    '</h2><button type="button" class="ptm-x" data-act="close"></button></div>' +
    '<div class="ptm-modes" role="radiogroup"></div>' +
    '<div class="ptm-dial"><svg class="ptm-ring" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle class="ptm-rb" cx="60" cy="60" r="' +
    R +
    '"/>' +
    '<circle class="ptm-rf" cx="60" cy="60" r="' +
    R +
    '" stroke-dasharray="' +
    C.toFixed(2) +
    '" stroke-dashoffset="0" transform="rotate(-90 60 60)"/></svg>' +
    '<div class="ptm-dt"><div class="ptm-sub"></div><div class="ptm-big" role="timer" aria-live="off"></div></div></div><p class="ptm-st"></p>' +
    '<div class="ptm-set"><label class="ptm-val"><input type="number" class="ptm-h" min="0" max="23" inputmode="numeric"><span class="ptm-hu"></span></label>' +
    '<label class="ptm-val"><input type="number" class="ptm-m" min="0" max="59" inputmode="numeric"><span class="ptm-mu"></span></label></div>' +
    '<div class="ptm-pre"></div><p class="ptm-info"></p>' +
    '<div class="ptm-ctl"><button type="button" class="ptm-main" data-act="main"></button><button type="button" class="ptm-b" data-act="reset"></button></div>' +
    '<div class="ptm-ctl ptm-more"><button type="button" class="ptm-b" data-act="add1"></button><button type="button" class="ptm-b" data-act="add5"></button><button type="button" class="ptm-b" data-act="lap"></button></div>' +
    '<p class="ptm-task"></p><ol class="ptm-laps"></ol><p class="ptm-note"></p>';
  panel.dataset.c = C.toFixed(2);
  texts();
}
// the strings of the skeleton (and again when the display language changes)
function texts() {
  if (!panel) return;
  panel.setAttribute('lang', lang());
  $('h2').textContent = mt('Timer');
  var x = $('.ptm-x');
  x.innerHTML = svg('close') + '<span>' + esc(mt('Close')) + '</span>';
  x.title = mt('Closes the timer; it keeps running');
  $('.ptm-modes').setAttribute('aria-label', mt('Kind of timer'));
  $('.ptm-modes').innerHTML = modes
    .map(function (m) {
      return (
        '<button type="button" role="radio" data-mode="' +
        m +
        '" title="' +
        esc(mt(MODE_TIP[m])) +
        '">' +
        esc(mt(MODE_NAME[m])) +
        '</button>'
      );
    })
    .join('');
  if (modes.length < 2) $('.ptm-modes').hidden = true;
  $('.ptm-h').setAttribute('aria-label', mt('Hours'));
  $('.ptm-m').setAttribute('aria-label', mt('Minutes'));
  $('.ptm-hu').textContent = mt('h');
  $('.ptm-mu').textContent = mt('min');
  $('.ptm-pre').setAttribute('role', 'group');
  $('.ptm-pre').setAttribute('aria-label', mt('Presets'));
  $('.ptm-pre').innerHTML =
    presets
      .map(function (p) {
        return (
          '<button type="button" class="ptm-p" data-pre="' +
          p +
          '" aria-label="' +
          esc(mt('{n} minutes', { n: p })) +
          '" title="' +
          esc(mt('Sets the countdown to {n} minutes', { n: p })) +
          '">' +
          p +
          '</button>'
        );
      })
      .join('') +
    '<span class="ptm-pu" aria-hidden="true">' +
    esc(mt('min')) +
    '</span>';
  $('[data-act="add1"]').textContent = mt('+{n} min', { n: 1 });
  $('[data-act="add5"]').textContent = mt('+{n} min', { n: 5 });
  $('[data-act="add1"]').title = PC.fill(mt('Adds a minute; the end moves with it ({key:timer.addMinute})'));
  $('[data-act="add5"]').title = mt('Adds five minutes; when the time is up, it starts again with five minutes');
  $('.ptm-note').textContent = mt('Keeps running in the background, also after a reload.');
  draw(true);
}
