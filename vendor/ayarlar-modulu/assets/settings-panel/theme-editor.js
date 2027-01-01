// theme-editor.js - ✎: the theme editor in the panel

function openEditor(ed) {
  var r = themeRow(),
    TE = window.ThemeEditor,
    v = get(r.key),
    dk = darkNow(v),
    id = dk ? v.dark : v.light;
  if (tEd) tEd.destroy();
  ed.hidden = false;
  el.querySelector('.spm-tedit').setAttribute('aria-expanded', 'true');
  // the host's own part of the editor (cfg.themes.editorOptions(id, preset) -> {profile, preset, extra, fileTokens})
  tEd = TE.mount(
    Object.assign(
      {
        el: ed,
        preset: presets()[id],
        themeId: id,
        dark: dk,
        lang: lang(),
        storageKey: themeKey(r),
        onChange: function () {
          applyTheme();
          paintN++;
          syncRow(r);
        },
        onDone: function () {
          closeEditor(ed);
          el.querySelector('.spm-tedit').focus();
        },
      },
      r.editorOptions ? r.editorOptions(id, presets()[id]) : null
    )
  );
  sheet();
}
function closeEditor(ed) {
  if (tEd) {
    tEd.destroy();
    tEd = null;
  }
  ed.hidden = true;
  ed.innerHTML = '';
  var b = el.querySelector('.spm-tedit');
  if (b) b.setAttribute('aria-expanded', 'false');
  sheet();
}
