"""patch.py - a corrected text written back into its source: only what changed is replaced; everything else (bold, links, term marks, line breaks, the sentences nobody
touched) stays as it is, character by character. A mark that is left without text goes with it. Who calls it finds the text and puts the result into its file.
  shown(md)                     -> the text as the page shows it
  same(md, old)                 -> whether md shows exactly these sentences (compare.py); same_text(a, b): two shown texts
  patch(md, old, new)           -> the new Markdown, or None when md does not show `old`
  pieces(md, old, new)          -> the new Markdown of each new sentence (to translate it), or None for one that cannot be cut out
  put(md, old, new, texts)      -> the same change in a translation: md its Markdown, old its sentences as Markdown, texts {index in new: the new translation};
                                   the other sentences stay
  plain(md), lead(md)           -> the Markdown to translate: one line (breaks: a block's line breaks as Markdown's hard ones), without term marks and the verse mark
                                   at its start; that mark
old: the sentences as shown; new: [{"t": text, "from": [indexes in old], "changed": bool}] in their order. literal: a block of code."""
import difflib, re

from .compare import SMALL, same_text  # noqa: F401
from .shown import GLOSS, VERSE, Shown

WORD = re.compile(r"\s|[^\s\w]|\w+")


def _groups(new, n):
    """The new sentences by the old ones they come from: [(first, last old index, [indexes in new])], in order; None when they do not
    follow the order of the old ones"""
    out = []
    for k, x in enumerate(new):
        f = x.get("from") or []
        if not f:                                     # a sentence of its own: with the one before it
            if out:
                out[-1][2].append(k)
            else:
                out.append([0, -1, [k]])
        elif out and out[-1][1] >= 0 and min(f) <= out[-1][1]:
            out[-1][0], out[-1][1] = min(out[-1][0], min(f)), max(out[-1][1], max(f)); out[-1][2].append(k)
        elif out and out[-1][1] < 0:
            out[-1][0], out[-1][1] = min(f), max(f); out[-1][2].append(k)
        else:
            out.append([min(f), max(f), [k]])
    if len(out) == 1 and out[0][1] < 0:
        out[0][:2] = [0, n - 1]
    return None if any(b[0] <= a[1] for a, b in zip(out, out[1:])) else out


def words(s, a, b, t):
    """The replacements that make t of s.text[a:b], word by word: [(from, to, text, False)]"""
    x, y = WORD.findall(s.text[a:b]), WORD.findall(t)
    pos, out = [a], []
    for w in x:
        pos.append(pos[-1] + len(w))
    plain = (lambda w: w) if s.literal else (lambda w: w.translate(SMALL))
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [plain(w) for w in x], [plain(w) for w in y], autojunk=False).get_opcodes():
        if op != "equal":
            out.append((pos[i1], pos[i2], "".join(y[j1:j2]), False))
    return out


def _edits(s, spans, new, whole):
    """The replacements in s.text; whole(group) -> the group's text as one replacement (a translation), or None: word by word"""
    g, out, at = _groups(new, len(spans)), [], 0
    if g is None:
        g = [[0, len(spans) - 1, list(range(len(new)))]]
    line = (lambda t: t.rstrip()) if s.literal else (lambda t: re.sub(r"\s+", " ", t).strip())
    for first, last, ks in g:
        a, b = spans[first][0], spans[last][1]
        if first > at:                                # old sentences left out before this group, with the space behind them
            out.append((spans[at][0], a, "", False))
        at = last + 1
        t = whole(ks)
        if t is not None:
            out.append((a, b, t, True)); continue
        t = " ".join(line(new[k]["t"]) for k in ks)
        if not any(new[k].get("from") for k in ks):   # a new text in place of all: the old words' marks are not its own
            out.append((a, b, t, True)); continue
        if len(ks) == 1 and not new[ks[0]].get("changed") and len(new[ks[0]].get("from") or []) == last - first + 1:
            continue                                  # as it was (or sentences merged as they were): nothing to write
        out += words(s, a, b, t)
    if at < len(spans):
        out.append((spans[at - 1][1] if at else 0, len(s.text), "", False))
    return out


def _as_sent(md, old, literal):
    """Shown for the form these sentences have: a page before 1.3 sent a block of code as one line"""
    line = literal and len(old) == 1 and not re.search(r"\s\s|[^\S ]", old[0].strip()) and re.search(r"\s\s|[^\S ]", md.strip())
    return Shown(md, "line" if line else literal)


def shown(md, literal=False):
    return Shown(md, literal).text


def same(md, old, literal=False):
    return _as_sent(md, old, literal).spans(old) is not None


def lead(md):
    m = VERSE.match(md)
    return m.group(0) if m else ""


def plain(md, breaks=False):
    return re.sub(r" ?" + GLOSS.pattern, "", md[len(lead(md)):]).strip().replace("\n", "\\\n" if breaks else " ")


def patch(md, old, new, literal=False):
    s = _as_sent(md, old, literal)
    spans = s.spans(old)
    return None if spans is None else s.change(_edits(s, spans, new, lambda ks: None))


def pieces(md, old, new):
    done = patch(md, old, new)
    if done is None:
        return [None] * len(new)
    s = Shown(done)
    spans, out = s.spans([x["t"] for x in new]), []
    for a, b in spans or []:
        r = s.source(a, b)
        out.append(plain(done[slice(*r)]) if r else None)
    return out or [None] * len(new)


def put(md, old, new, texts):
    s = Shown(md)
    spans = s.spans([shown(x) for x in old])
    if spans is None:
        return None

    def whole(ks):
        if not any(k in texts for k in ks):
            return None
        return " ".join(texts[k] if k in texts else _kept(s, spans, new[k]["from"]) for k in ks)
    return s.change(_edits(s, spans, [dict(x, changed=False, **({} if k in texts else {"t": " ".join(s.text[slice(*spans[i])] for i in x["from"])}))
                                      for k, x in enumerate(new)], whole))


def _kept(s, spans, ix):
    out = []
    for i in ix:
        r = s.source(*spans[i])
        out.append(s.md[slice(*r)] if r else s.text[slice(*spans[i])])
    return " ".join(out)
