// declaration.js - what the page set-up (sayfa-kurulumu-modulu) has to know; without it nothing of this runs. The settings module finds the themes and the
// editor by itself as soon as they stand in the page (its theme row), so there is nothing to make here but the light theme of a page for print

if (typeof window !== 'undefined' && window.PageCore && PageCore.module)
  PageCore.module({
    id: 'theme',
    needs: ['settings'],
    early: true,
    make(page, options) {
      // on paper the reader's choice does not count, nor does the device's dark appearance
      if (page.mode === 'paper')
        document.documentElement.setAttribute(
          options.attr || 'data-theme-name',
          options.paper || window.ThemeEditor.DEFAULTS.light
        );
      return window.ThemeEditor;
    },
    how: [
      {
        en: '✎ in Settings > Appearance changes the colours of the chosen theme; Restore Default brings its own back.',
        tr: 'Ayarlar > Görünüm’deki ✎ seçili temanın renklerini değiştirir; Varsayılana Döndür temanın kendi renklerini geri getirir.',
        de: '✎ unter Einstellungen > Erscheinungsbild ändert die Farben des gewählten Themas; Standard wiederherstellen holt seine eigenen zurück.',
      },
    ],
  });
