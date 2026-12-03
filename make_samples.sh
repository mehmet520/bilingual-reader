#!/bin/bash
# make_samples.sh <klasor> — test icin ornek belgeler uretir (kullanicinin dosyasina dokunmaz)
set -u
D="$1"; mkdir -p "$D"; cd "$D" || exit 1
PB=/opt/homebrew/bin
cat > kaynak.md <<'MD'
---
title: Bewerbung und Alltag
---

# Erstes Kapitel

Das ist der erste Absatz. Er enthält **fett gedruckte Wörter** und *kursive* Wörter. Die Prüfung findet in der Straße statt.

Der zweite Absatz ist länger. Er hat mehrere Sätze. Jeder Satz soll beim Vorlesen einzeln erkannt werden. Danach kommt eine Liste.

- erster Punkt
- zweiter Punkt mit [Verweis](https://example.org)
- dritter Punkt

1. Schritt eins
2. Schritt zwei

| Name | Wert |
|---|---|
| Alpha | 1 |
| Beta | 2 |

## Unterabschnitt

Ein Absatz unter einer Zwischenüberschrift. Hier steht noch ein Satz.

# Zweites Kapitel

Im zweiten Kapitel gibt es nur einen kurzen Absatz. Aber er ist vollständig.

> Ein Zitat aus einem Buch, das wichtig ist.

```
code bleibt so
```
MD
$PB/pandoc kaynak.md -o belge.docx
# md (dogrudan kullanilan): basliksiz duz yapida Turkce
cat > notlar.md <<'MD'
# Toplantı notları

Bugün ekip toplantısı yapıldı. Herkes görevlerini anlattı ve sorular soruldu.

## Kararlar

- Proje gelecek hafta teslim edilecek.
- Testler her gün koşulacak.

Son paragraf: çğıöşü ÇĞİÖŞÜ harfleri doğru görünmeli.
MD
# txt: satir kirilimli paragraflar, Ingilizce
cat > mektup.txt <<'TXT'
Dear Sir or Madam,

I am writing to apply for the position that was advertised
on your website last week. I have five years of experience
in the field and I am very interested in this role.

Please find my documents attached. I look forward to
hearing from you.

Kind regards,
John Smith
TXT
# txt: bos satirsiz, her satir bir paragraf (Ispanyolca)
printf 'Hoy es un buen día para aprender algo nuevo.\nLa escuela está cerca de mi casa y voy caminando.\nMis amigos y yo estudiamos juntos por la tarde.\n' > dias.txt
# Metinli PDF: typst ile iki sayfa, Hollandaca
cat > metin.typ <<'TYP'
#set page(paper: "a4")
#set text(font: "Helvetica Neue", size: 11pt)
= Een korte tekst

Dit is de eerste alinea van het document. Het bevat meerdere zinnen die samen een geheel vormen. De tekst is bedoeld om te testen of de alinea's goed herkend worden wanneer de regels over de hele breedte van de pagina lopen.

Dit is de tweede alinea. Ook deze alinea heeft een paar zinnen. We willen zien of woordafbreking en regeleinden goed worden samengevoegd tot één alinea.

== Tweede deel

Na de tussenkop komt nog een alinea met tekst. Daarna volgt een nieuwe pagina.

#pagebreak()

Op de tweede pagina staat de laatste alinea van het document. Hij eindigt hier met een punt.
TYP
$PB/typst compile metin.typ metin.pdf
# Taranmis PDF: metinli PDF'in resmi (iki sayfa), metin katmani yok
/opt/homebrew/bin/gs -q -dNOPAUSE -dBATCH -sDEVICE=pdfimage24 -r200 -sOutputFile=taranmis.pdf metin.pdf
ls -la
