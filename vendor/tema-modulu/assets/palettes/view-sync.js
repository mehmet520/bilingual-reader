// view-sync.js - the copy brought up to date, what it was doing, its end

V.sync = function () {
  if (el.isConnected) V.was = true;
  if (darkWas !== look.dark) k = null; // the other appearance is on the page now: its colours are the ones to change
  darkWas = look.dark;
  if (lang !== PC.lang()) build();
  syncList();
  if (o.edit === false) return;
  const p = full(byId(cur), FACTORY);
  syncSlots(p);
  syncFields(p);
};
V.state = () => ({
  open: !!(at.more && at.more.open),
  k,
  dark: darkWas,
  ren: ren ? { id: ren.id, v: ren.input.value } : later,
});
V.destroy = () => {
  if (M) M.destroy();
  if (ren) ren.end(false, true);
  el.textContent = '';
  el.classList.remove('tp-palettes');
};
