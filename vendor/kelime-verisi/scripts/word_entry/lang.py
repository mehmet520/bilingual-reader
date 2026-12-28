# lang.py - languages: their English names (LANG_NAME) and an entry's dictionary forms (lemmatize with the vendored simplemma,
# forms: the forms a list is searched with).
import os, sys

LANG_NAME = {"de": "German", "en": "English", "tr": "Turkish", "es": "Spanish", "nl": "Dutch", "ar": "Arabic", "fr": "French",
             "it": "Italian", "pt": "Portuguese", "pl": "Polish", "ru": "Russian", "uk": "Ukrainian", "fa": "Persian", "ur": "Urdu",
             "ps": "Pashto", "ja": "Japanese", "zh": "Chinese", "ko": "Korean", "el": "Greek", "sv": "Swedish"}


_LEMMA = None
ARTICLES = {"de": ("der ", "die ", "das ", "sich "), "en": ("to ",), "nl": ("de ", "het ", "zich "), "es": ("el ", "la ", "los ", "las ")}
# the words a word card's heading may start with that are not its word, per language (articles, "to", reflexive pronouns): a card's
# identity is its heading without them ("die Spannung" = "Spannung"; kelime-karti-modulu); French l' and d' are prefixes
HEAD_WORDS = {"de": ("der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "sich"), "en": ("the", "a", "an", "to"),
              "es": ("el", "la", "los", "las", "un", "una"), "fr": ("le", "la", "les", "un", "une"), "nl": ("de", "het", "een", "zich")}
HEAD_PREFIXES = {"fr": ("l'", "d'", "l’", "d’")}


def lemmatize(word, lang):
    """simplemma's dictionary form (vendored, offline), or the word when the language has no data"""
    global _LEMMA
    if _LEMMA is None:
        here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_vendor")
        if here not in sys.path:
            sys.path.insert(0, here)
        import simplemma
        _LEMMA = simplemma
    try:
        return _LEMMA.lemmatize(word, lang=lang)
    except (ValueError, KeyError):
        return word


def forms(e, lang):
    """The forms looked up for a word entry: its dictionary form ("l", without the article), the form in the text ("w") and
    simplemma's dictionary form of both (führenden → führend → führen, decays → decay); a phrase only as a whole"""
    out = []
    for t in (e.get("l"), e.get("w")):
        t = (t or "").strip()
        for a in ARTICLES.get(lang, ()):
            if t.lower().startswith(a) and len(t) > len(a):
                t = t[len(a):]
        if not t:
            continue
        out.append(t.lower())
        if " " not in t:
            out.append(lemmatize(t, lang).lower())
    return list(dict.fromkeys(out))
