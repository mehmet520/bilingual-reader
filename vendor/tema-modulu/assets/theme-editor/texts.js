// texts.js - the interface texts and the names the window has for them

// interface
// the interface strings: the shared text table [[en, tr, de]] (the English text is the key; Codex 38) and the editor's names for them
var TEXT = [
  ['Edit Theme', 'Temayı Düzenle', 'Thema bearbeiten'],
  ['Page background', 'Sayfa zemini', 'Seitenhintergrund'],
  ['Card background', 'Kart zemini', 'Kartenhintergrund'],
  ['Box background', 'Kutu zemini', 'Kastenhintergrund'],
  ['Text', 'Yazı', 'Schrift'],
  ['the page itself', 'sayfanın kendisi', 'die Seite selbst'],
  ['card of the text, solution', 'okunan metnin kartı, çözüm', 'Karte des Textes, Lösung'],
  ['task, exam, why … boxes', 'görev, sınav, neden … kutuları', 'Aufgabe, Klausur, Warum … Kästen'],
  ['text; the other text colours follow', 'metin; öteki yazı renkleri ondan', 'Text; die anderen Schriftfarben folgen'],
  ['Lock', 'Kilitle', 'Sperren'],
  ['Unlock', 'Kilidi aç', 'Entsperren'],
  [
    'Keeps this colour while the other colours are adjusted to it',
    'Diğer renkler ona göre ayarlanırken bu rengi sabit tutar',
    'Behält diese Farbe, während die anderen an sie angepasst werden',
  ],
  [
    'Lets this colour change again with the others',
    'Bu rengin yeniden ötekilerle birlikte değişmesine izin verir',
    'Lässt diese Farbe wieder mit den anderen wechseln',
  ],
  ['hex value', 'onaltılık değer', 'Hexwert'],
  ['Special-meaning colours', 'Özel anlam taşıyan renkler', 'Farben mit besonderer Bedeutung'],
  [
    'Decides whether the correct (green), warning (orange), error and exam boxes keep their own hue or take the chosen box colour',
    'Doğru (yeşil), dikkat (turuncu), hata ve sınav kutularının kendi renk tonunu koruyacağını ya da seçilen kutu rengine uyacağını belirler',
    'Legt fest, ob Richtig- (grün), Achtung- (orange), Fehler- und Klausurkästen ihren eigenen Farbton behalten oder die gewählte Kastenfarbe annehmen',
  ],
  ['Keep', 'Koru', 'Beibehalten'],
  ['Match Chosen Colour', 'Seçilen renge uydur', 'An gewählte Farbe anpassen'],
  [
    'Tone difference between card and page',
    'Kart ile sayfa arasındaki ton farkı',
    'Tonunterschied zwischen Karte und Seite',
  ],
  [
    'Sets how much lighter the card is than the page (lightness percent). On a near-white page the card is at most white.',
    'Kartın sayfadan ne kadar açık olacağını belirler (açıklık yüzdesi). Sayfa beyaza yakınsa kart en çok beyaz olur.',
    'Legt fest, wie viel heller die Karte als die Seite ist (Helligkeit in Prozent). Auf einer fast weißen Seite ist die Karte höchstens weiß.',
  ],
  [
    'Card locked: the difference comes from the card colour.',
    'Kart kilitli: ton farkı kartın renginden gelir.',
    'Karte gesperrt: der Unterschied ergibt sich aus der Kartenfarbe.',
  ],
  ['Contrast', 'Kontrast', 'Kontrast'],
  ['Lines, borders', 'Çizgi, çerçeve', 'Linien, Rahmen'],
  ['Boxes against the page', 'Kutuların sayfadan ayrımı', 'Kästen gegen die Seite'],
  ['weakest:', 'en zayıf:', 'schwächste:'],
  ['Focus ring', 'Odak halkası', 'Fokusring'],
  ['Card / page', 'Kart / sayfa farkı', 'Karte / Seite'],
  ['Panel / page', 'Panel / sayfa farkı', 'Panel / Seite'],
  ['at least', 'en az', 'mindestens'],
  ['info', 'bilgi', 'Info'],
  ['This colour cannot reach {t}:1.', 'Bu renkle {t}:1 olmuyor.', 'Mit dieser Farbe sind {t}:1 nicht erreichbar.'],
  ['This text colour', 'Bu yazı rengi', 'Diese Schriftfarbe'],
  ['{l} in this colour', '{l} bu renkte', '{l} in dieser Farbe'],
  ['with locked {l}', 'kilitli {l} ile', 'mit gesperrten Farben ({l})'],
  ['with the other colours', 'öteki renklerle', 'mit den anderen Farben'],
  [
    'cannot keep at least {t}:1 text contrast; lowest now {r}:1. This colour is not saved.',
    'birlikte en az {t}:1 yazı kontrastını tutamıyor; şu an en düşük {r}:1. Bu renk kaydedilmez.',
    'hält nicht mindestens {t}:1 Schriftkontrast; niedrigster Wert jetzt {r}:1. Diese Farbe wird nicht gespeichert.',
  ],
  ['Nearest valid tone', 'En yakın geçerli ton', 'Nächster gültiger Ton'],
  ['Apply', 'Uygula', 'Übernehmen'],
  ['Unlock one colour.', 'Bir kilidi açın.', 'Eine Sperre aufheben.'],
  [
    "The tool's fixed colours (for example the sentence colours) are not readable with this background; choose another background.",
    'Aracın sabit renkleri (örneğin cümle renkleri) bu zeminle birlikte okunmuyor; başka bir zemin seçin.',
    'Die festen Farben des Werkzeugs (zum Beispiel die Satzfarben) sind mit diesem Hintergrund nicht lesbar; einen anderen Hintergrund wählen.',
  ],
  ['Restore This Theme', 'Bu Temayı Varsayılana Döndür', 'Dieses Thema zurücksetzen'],
  [
    "Removes only this theme's edit and brings back its preset colours; the other themes keep their edits",
    'Yalnız bu temanın düzenlemesini siler, hazır renkleri geri gelir; öteki temaların düzenlemeleri kalır',
    'Löscht nur die Bearbeitung dieses Themas, seine vorgegebenen Farben kehren zurück; die anderen Themen behalten ihre Bearbeitung',
  ],
  ['Save Permanently', 'Kalıcı Olarak Kaydet', 'Dauerhaft sichern'],
  ['Save Permanently keeps it.', 'Kalıcı Olarak Kaydet onu korur.', '„Dauerhaft sichern“ behält sie.'],
  ['Done', 'Bitti', 'Fertig'],
  [
    'Copies the Terminal command that changes the preset to these colours',
    'Hazır temayı bu renklerle değiştiren Terminal komutunu kopyalar',
    'Kopiert den Terminal-Befehl, der das Thema mit diesen Farben ändert',
  ],
  [
    'Your colours are saved in this browser by themselves. Restore This Theme brings the original ones back.',
    'Renkleriniz bu tarayıcıya kendiliğinden kaydedilir. Bu Temayı Varsayılana Döndür özgün renkleri geri getirir.',
    'Deine Farben werden in diesem Browser von selbst gespeichert. „Dieses Thema zurücksetzen“ holt die ursprünglichen zurück.',
  ],
  [
    'The edit could not be kept in this browser (its storage is full or blocked): it goes when this page is closed.',
    'Düzenleme bu tarayıcıda tutulamadı (deposu dolu ya da engelli): bu sayfa kapanınca gider.',
    'Die Bearbeitung konnte in diesem Browser nicht gespeichert werden (sein Speicher ist voll oder gesperrt): Beim Schließen dieser Seite geht sie verloren.',
  ],
  [
    'Run this in Terminal to save the settings.',
    "Ayarların kaydedilmesi için Terminal'de çalıştırın.",
    'Zum Speichern der Einstellungen im Terminal ausführen.',
  ],
  ['Command copied to the clipboard.', 'Komut panoya kopyalandı.', 'Befehl in die Zwischenablage kopiert.'],
  [
    'Could not copy: select the command and copy it.',
    'Kopyalanamadı: komutu seçip kopyalayın.',
    'Kopieren nicht möglich: Befehl markieren und kopieren.',
  ],
  ['Copy', 'Kopyala', 'Kopieren'],
  ['Layer', 'Katman', 'Ebene'],
  ['Token', 'Belirteç', 'Token'],
  ['Now', 'Şimdi', 'Jetzt'],
  ['New', 'Yeni', 'Neu'],
  ['Tone (lightness %)', 'Ton (açıklık %)', 'Ton (Helligkeit %)'],
  ['File to change', 'Değişecek dosya', 'Zu ändernde Datei'],
  ['Section', 'Bölüm', 'Abschnitt'],
  [
    'After editing the file by hand, check it',
    'Dosyayı elle düzenlerseniz denetleyin',
    'Nach Bearbeitung von Hand prüfen',
  ],
  ['No value differs from the preset.', 'Hazır temadan farklı değer yok.', 'Kein Wert weicht vom Thema ab.'],
  [
    'The command measures the contrast again and changes nothing if it fails. The old values are backed up. Pages take the new colours when they are rebuilt.',
    'Komut kontrastı yeniden ölçer; tutmazsa hiçbir şeyi değiştirmez. Eski değerler yedeklenir. Sayfalar yeniden üretilince yeni renkleri alır.',
    'Der Befehl misst den Kontrast erneut und ändert nichts, wenn er nicht reicht. Die alten Werte werden gesichert. Seiten übernehmen die Farben beim Neuerstellen.',
  ],
  ['Panel background', 'Panel zemini', 'Panelhintergrund'],
  [
    'side panel, button fill; group box follows',
    'yan panel, düğme dolgusu; grup kutusu ondan',
    'Seitenleiste, Schaltflächenfüllung; Gruppenkasten folgt',
  ],
  [
    'Tone difference between panel and page',
    'Panel ile sayfa arasındaki ton farkı',
    'Tonunterschied zwischen Panel und Seite',
  ],
  [
    'Sets how far the panel stands apart from the page (lightness percent); the direction comes from the theme.',
    'Panelin sayfadan ne kadar ayrılacağını belirler (açıklık yüzdesi); yönü temanın kendisinden gelir.',
    'Legt fest, wie weit sich das Panel von der Seite abhebt (Helligkeit in Prozent); die Richtung kommt vom Thema.',
  ],
  [
    'Panel locked: the difference comes from the panel colour.',
    'Panel kilitli: ton farkı panelin renginden gelir.',
    'Panel gesperrt: der Unterschied ergibt sich aus der Panelfarbe.',
  ],
  [
    'This theme changes in every tool: in Bilingual Reader and in the study pages.',
    "Bu tema bütün araçlarda değişir: Bilingual Reader'da ve çalışma sayfalarında.",
    'Dieses Thema ändert sich in allen Werkzeugen: in Bilingual Reader und in den Lernseiten.',
  ],
  ['Close', 'Kapat', 'Schließen'],
  ['Page', 'Sayfa', 'Seite'],
  ['Card', 'Kart', 'Karte'],
  ['Box', 'Kutu', 'Kasten'],
  ['derived', 'türetilen', 'abgeleitet'],
];
var KEYS = {
  title: 'Edit Theme',
  page: 'Page background',
  card: 'Card background',
  box: 'Box background',
  text: 'Text',
  pageSub: 'the page itself',
  cardSub: 'card of the text, solution',
  boxSub: 'task, exam, why … boxes',
  textSub: 'text; the other text colours follow',
  lock: 'Lock',
  unlock: 'Unlock',
  lockTip: 'Keeps this colour while the other colours are adjusted to it',
  unlockTip: 'Lets this colour change again with the others',
  hex: 'hex value',
  sem: 'Special-meaning colours',
  semTip:
    'Decides whether the correct (green), warning (orange), error and exam boxes keep their own hue or take the chosen box colour',
  keep: 'Keep',
  follow: 'Match Chosen Colour',
  gap: 'Tone difference between card and page',
  gapTip:
    'Sets how much lighter the card is than the page (lightness percent). On a near-white page the card is at most white.',
  gapLocked: 'Card locked: the difference comes from the card colour.',
  cTitle: 'Contrast',
  cText: 'Text',
  cLine: 'Lines, borders',
  cFocus: 'Focus ring',
  cCard: 'Card / page',
  cSep: 'Boxes against the page',
  weakest: 'weakest:',
  cPanel: 'Panel / page',
  atLeast: 'at least',
  info: 'info',
  bad: 'This colour cannot reach {t}:1.',
  badText: 'This text colour',
  badLayer: '{l} in this colour',
  withLocked: 'with locked {l}',
  withOthers: 'with the other colours',
  badRest: 'cannot keep at least {t}:1 text contrast; lowest now {r}:1. This colour is not saved.',
  nearest: 'Nearest valid tone',
  apply: 'Apply',
  unlockOne: 'Unlock one colour.',
  fixedClash:
    "The tool's fixed colours (for example the sentence colours) are not readable with this background; choose another background.",
  reset: 'Restore This Theme',
  resetTip: "Removes only this theme's edit and brings back its preset colours; the other themes keep their edits",
  save: 'Save Permanently',
  savedAnyway: 'Save Permanently keeps it.',
  done: 'Done',
  saveTip: 'Copies the Terminal command that changes the preset to these colours',
  stored: 'Your colours are saved in this browser by themselves. Restore This Theme brings the original ones back.',
  notKept:
    'The edit could not be kept in this browser (its storage is full or blocked): it goes when this page is closed.',
  saveTitle: 'Run this in Terminal to save the settings.',
  copied: 'Command copied to the clipboard.',
  copyFail: 'Could not copy: select the command and copy it.',
  copy: 'Copy',
  thLayer: 'Layer',
  thToken: 'Token',
  thNow: 'Now',
  thNew: 'New',
  thCr: 'Contrast',
  thTone: 'Tone (lightness %)',
  file: 'File to change',
  section: 'Section',
  check: 'After editing the file by hand, check it',
  nothing: 'No value differs from the preset.',
  after:
    'The command measures the contrast again and changes nothing if it fails. The old values are backed up. Pages take the new colours when they are rebuilt.',
  panel: 'Panel background',
  panelSub: 'side panel, button fill; group box follows',
  gapPanel: 'Tone difference between panel and page',
  gapPanelTip:
    'Sets how far the panel stands apart from the page (lightness percent); the direction comes from the theme.',
  gapLockedPanel: 'Panel locked: the difference comes from the panel colour.',
  everyTool: 'This theme changes in every tool: in Bilingual Reader and in the study pages.',
  close: 'Close',
  'layers.page': 'Page',
  'layers.card': 'Card',
  'layers.box': 'Box',
  'layers.text': 'Text',
  'layers.other': 'derived',
};
// a string in a language: the page core's T when the page has it (sayfa-cekirdegi), else the same lookup here: Bilingual Reader and the
// study page still inline this file without the core (until they adopt the shared modules), and the tests run it in Node
function tx(s, l) {
  if (root.PageCore) return root.PageCore.T(TEXT, s, null, l);
  var i = { tr: 1, de: 2 }[l] || 0;
  for (var k = 0; k < TEXT.length; k++) if (TEXT[k][0] === s) return TEXT[k][i] || s;
  return s;
}
function strings(l) {
  var L = { layers: {} };
  Object.keys(KEYS).forEach(function (k) {
    var v = tx(KEYS[k], l);
    if (k.indexOf('layers.') === 0) L.layers[k.slice(7)] = v;
    else L[k] = v;
  });
  return L;
}
