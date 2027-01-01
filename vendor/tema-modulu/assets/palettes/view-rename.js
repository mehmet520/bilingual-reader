// view-rename.js - a name edited in its row; a palette removed

function startRename(id, text) {
  id = id || cur;
  const p = byId(id);
  const r = rows.get(id);
  if (!p || p.locked || !r || ren) return;
  const name = r.querySelector('.tp-name');
  const input = h('input', {
    type: 'text',
    class: 'tp-ren',
    maxlength: '60',
    'aria-label': mt('Palette name'),
    spellcheck: 'false',
  });
  input.value = text == null ? p.name : text;
  name.replaceChildren(input);
  const esc = (e) => {
    if (e.key !== 'Escape' || e.target !== input) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // before the settings panel, which closes on Esc
    end(false);
  };
  const end = (ok, silent, stay) => {
    if (!ren) return;
    const v = input.value.trim();
    if (ok && v && v !== p.name && all().some((x) => x.id !== id && x.name === v)) {
      PC.notify(mt('A color palette with that name already exists.'), { lang: PC.lang() });
      if (stay) {
        input.focus();
        input.select();
        return;
      }
      ok = false;
    }
    const had = document.activeElement === input;
    ren = null;
    removeEventListener('keydown', esc, true);
    const now = byId(id);
    name.textContent = now ? now.name : '';
    if (ok && v && now && v !== now.name) rename(id, v);
    if (had && !silent) focusRow();
  };
  ren = { id, input, end };
  addEventListener('keydown', esc, true);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      end(true, false, true);
    }
  });
  input.addEventListener('blur', () => end(true, true));
  input.focus();
  input.select();
}
function addCopy() {
  const id = duplicate();
  startRename(id);
}
function ask() {
  const p = byId(cur);
  if (!p || p.locked) return;
  PC.dialog({
    title: mt('Remove color palette “{n}”?', { n: p.name }),
    html: '<p>' + PC.esc(mt('Removing a color palette is permanent.')) + '</p>',
    lang: PC.lang(),
    buttons: [
      ['cancel', mt('Cancel')],
      ['remove', mt('Remove Palette'), 'pc-danger'],
    ],
    onClose: (v) => {
      if (v !== 'remove') return;
      remove(p.id);
      focusRow();
    },
  });
}
