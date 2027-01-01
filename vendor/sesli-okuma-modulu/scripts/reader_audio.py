"""reader_audio.py - Pre-made audio for a reading file: with the screen locked Web Speech stops, an <audio> element keeps playing.
For each language the whole document is ONE audio file (AAC, .m4a) plus a sentence time table {sentence: [start, end]} in s,
embedded in the page as base64. Why one file: switching sources at a text boundary needs JavaScript, which does not run
with the screen locked; one file plays on by itself. The files cannot sit next to the page: a tablet reader keeps only the HTML.
The sentences come from the page itself (audio_texts.mjs). Voice order (always a high-quality voice, a male voice preferred):
1) a Microsoft neural voice through edge-tts (online; the text goes to Microsoft); 2) else macOS `say`: the Premium/Enhanced
voice chosen for that language on this Mac, else an installed Premium/Enhanced voice (male first); 3) else that language
is not recorded and the page uses Web Speech. Compact (mechanical) and novelty voices are never used. Encoding: afconvert, Mac only.
edge-tts is asked sentence by sentence (measured, 49 English sentences: 41 s one by one; the whole text in one request took 222 s
and returned 48 SentenceBoundary for 49 sentences, so the timing broke). With 8 parallel requests 8 sentences got NoAudioReceived: 4 parallel + retry."""
import base64, json, pathlib, re, shutil, statistics, subprocess, sys, tempfile, time, wave
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
from recording.cache import _save_index, _index, cache_clean, cache_for, cache_list
from recording.messages import msg
from recording.microsoft import RETRY_JOBS, RETRY_WAIT, edge_fetch, edge_mod, page_places
from recording.mp3 import mp3_build
from recording.quran import RECITER, ayah_words, quran_fetch
from recording.sound import BITRATE, CODEC, MARGIN, RATE, SIL, clip, natural, pad_for, to_pcm
from recording.voices import EDGE_ALT, EDGE_VOICE, genders, mac_candidates, synth, user_voices, voice_setting, voices


UTF16 = {"wu": 16}   # in the table: the places of its words are counted in UTF-16 units; a page without it counted Python's characters


def old_clips(old_html, td):
    """Audio embedded in the previous HTML: {lang: (voice name, {sentence: trimmed PCM}, audmap entry + b64)}. When the language's
    sentences and voice are unchanged the recording is used as it is (no loss); in a changed language a sentence not in the cache
    is taken from here (decoded from AAC, that sentence is compressed once more). {} if that fails."""
    out = {}
    try:
        m = re.search(r'<script type="application/json" id="audmap">(.*?)</script>', old_html or "", re.S)
        if not m:
            return out
        meta = json.loads(m.group(1).replace("<\\/", "</"))
        for lang, r in meta.items():
            b = re.search(rf'<script type="text/plain" id="aud-{lang}">([^<]*)</script>', old_html)
            if not b or not r.get("t"):
                continue
            if r.get("wu") != 16:
                r.update(UTF16, w={t: page_places(t, w) for t, w in (r.get("w") or {}).items()})
            src = td / f"old-{lang}.m4a"
            src.write_bytes(base64.b64decode(b.group(1)))
            pcm = to_pcm(src, td / f"old-{lang}.wav")
            p0, p1 = (r.get("pad") or [0, 0])[:2]
            clips = {}
            for text, (t0, t1) in r["t"].items():
                s, e = int(round((t0 + p0) * RATE)) * 2, int(round((t1 - p1) * RATE)) * 2
                if 0 <= s < e <= len(pcm):
                    clips[text] = pcm[s:e]
            out[lang] = (r.get("voice", ""), clips, dict(r, b64=b.group(1)))
    except Exception:
        return {}
    return out


def make(texts, want_voices=None, mode="online", log=print, html_path=None, old_html=None, fmt="aac", reciter=RECITER, lang_name=str.upper):
    """texts: {lang: [sentence, ...]} in page order. mode "online": edge-tts first, "local": macOS voices only.
    html_path: the cache folder is tied to this file; old_html: the previous HTML at the same path (its embedded audio is a backup source).
    lang_name: a language's name for the messages.
    Returns {lang: {"voice": name, "t": {sentence: [start, end]}, "w": {sentence: [[seconds from its start, letter], ...]}, "b64": m4a}}. Each sentence is recorded once. Sentence audio in order:
    the cache, the previous HTML (same voice), Microsoft (if a voice gives nothing, the language's second voice), macOS; voices in one language may mix.
    fmt "mp3": Microsoft's MP3 is cut and joined at frame level without re-encoding; if a sentence in the language did not come
    from Microsoft (a macOS voice), that language becomes AAC. texts["_ayah"] = {lang: {paragraph: "13:28"}} (audio_texts.mjs):
    that paragraph is read with the reciter's verse recordings (quran_fetch, reciter); if they cannot be fetched, with the language's voice."""
    ayah = texts.pop("_ayah", None) or {}
    if not shutil.which("afconvert"):
        log(msg("Audio skipped: afconvert missing (Mac only)."))
        return {}
    want_voices = want_voices or {}
    mod = edge_mod(log) if mode == "online" else None
    vs, res, chosen = (voices(), {}, user_voices()) if shutil.which("say") else ([], {}, {})
    gender = genders() if vs else {}
    with tempfile.TemporaryDirectory() as td:
        td = pathlib.Path(td)
        cdir = cache_for(html_path, log) if (html_path and mod) else None
        idx = _index(cdir) if cdir else None
        old = old_clips(old_html, td) if old_html else {}
        for lang, items in texts.items():
            uniq = list(dict.fromkeys(t for t in items if t.strip()))
            w = want_voices.get(lang, "")
            qa = {t: q for t, q in (ayah.get(lang) or {}).items() if t in uniq}
            qkey = (reciter + " " + " ".join(qa[t] for t in uniq if t in qa)) if qa else ""
            if lang in old:
                ov, _, rec = old[lang]
                if not rec.get("alt") and list(rec["t"]) == uniq and rec.get("fmt", "aac") == fmt and rec.get("q", "") == qkey and (ov == w if w else (mode == "online" or "Neural" not in ov)):
                    res[lang] = {k: rec[k] for k in ("voice", "t", "w", "wu", "pad", "sil", "fmt", "mime", "q", "alt", "b64") if k in rec}
                    log(msg("audio %s: %s, %d sentences, recording from the previous HTML kept (text and voice unchanged)") % (lang, ov, len(uniq)))
                    continue
            # Fallback voice: a sentence the main voice could not read and a verse that could not be fetched stay in "alt" ({sentence: voice});
            # a rebuild does not take them from the previous HTML but asks again. Running the same command again fills the gaps.
            primary = (w or EDGE_VOICE.get(lang)) if mod and (not w or "Neural" in w) else None
            oalt = (old.get(lang, (None, None, {}))[2] or {}).get("alt") or {}
            got, nat, why = {}, [], ""   # got: {sentence: clip()}
            stat = {"cache": 0, "net": 0, "old": 0}
            miss = lambda: [t for t in uniq if t not in got]
            tried = set()
            for t2, q in qa.items():
                p = quran_fetch(q, reciter, (cdir / "audio" / lang) if cdir else (td / "audio" / lang), td)
                if p:
                    got[t2] = (p, "quran:" + reciter, None, None, None)
                    stat["quran"] = stat.get("quran", 0) + 1
                else:
                    log(msg("WARNING: recording of %s not available (%s); this paragraph is read with the %s voice.") % (q, reciter, lang_name(lang)))
            if mod and (not w or "Neural" in w):
                # Order: the language's Microsoft Natural male voice; without audio the same language's Natural female voice
                # (EDGE_ALT); else macOS Premium/Enhanced. A voice given with --voice is tried alone, then macOS.
                adir = (cdir / "audio" / lang) if cdir else (td / "audio" / lang)
                for cand in [w] if w else [EDGE_VOICE.get(lang), EDGE_ALT.get(lang)]:
                    if not cand or not miss():
                        continue
                    tried.add(cand)
                    ov, oc, orec = old.get(lang, ("", {}, {}))
                    op, ow = (orec.get("pad") or [0])[0], orec.get("w") or {}
                    ow = {t2: [[t - op, k] for t, k in x] for t2, x in ow.items()}
                    if fmt == "mp3":
                        ov, oc = "", {}   # in MP3 a sentence that came from AAC is not used
                    # order: cache, previous HTML (same voice), Microsoft
                    for net in (False, True):
                        if net and ov == cand:
                            for t2 in miss():
                                if t2 in oc and t2 not in oalt:
                                    got[t2] = clip(oc[t2], cand, words=ow.get(t2))
                                    stat["old"] += 1
                        for t2, (p, f, ws) in edge_fetch(mod, cand, miss(), adir, td, stat, net).items():
                            n2 = natural(p)
                            got[t2] = clip(p, cand, f, ws)
                            if n2:
                                nat.append(n2)
                    left = [t2 for t2 in miss() if t2 not in qa]
                    if cand == primary and left and len(left) < len([t2 for t2 in uniq if t2 not in qa]):
                        log(msg("edge-tts %s %s: %d sentences not received; retrying in %s s with %s requests.") % (lang, cand, len(left), RETRY_WAIT, RETRY_JOBS))
                        time.sleep(RETRY_WAIT)
                        for t2, (p, f, ws) in edge_fetch(mod, cand, miss(), adir, td, stat, True, RETRY_JOBS).items():
                            n2 = natural(p)
                            got[t2] = clip(p, cand, f, ws)
                            if n2:
                                nat.append(n2)
                    if miss():
                        log(msg("edge-tts %s %s: %d sentences not received.") % (lang, cand, len(miss())))
                why = msg("Microsoft neural, online (edge-tts)") + (msg(" with --voice") if w else "")
            if miss():
                cands, why2 = mac_candidates(lang, vs, None if "Neural" in w else w or None, chosen, gender)
                for cv in cands:
                    rest = miss()
                    if not rest:
                        break
                    try:
                        with ThreadPoolExecutor(8) as ex:
                            out = list(ex.map(lambda it: synth(cv[0], it[1], td / f"{lang}-{it[0]}.wav"), enumerate(rest)))
                    except Exception as e:
                        log(msg("macOS %s %s failed (%s).") % (lang, cv[0], type(e).__name__))
                        continue
                    for t2, p in zip(rest, out):
                        if p:
                            got[t2] = clip(p, cv[0])
                            n2 = natural(p)
                            if n2:
                                nat.append(n2)
                why = msg("%s; the rest: %s") % (why, why2) if any("Neural" in g[1] for g in got.values()) else why2
                if mod and EDGE_ALT.get(lang) and EDGE_ALT[lang] not in tried and miss():
                    adir = (cdir / "audio" / lang) if cdir else (td / "audio" / lang)
                    for t2, (p, f, ws) in edge_fetch(mod, EDGE_ALT[lang], miss(), adir, td, stat).items():
                        n2 = natural(p)
                        got[t2] = clip(p, EDGE_ALT[lang], f, ws)
                        if n2:
                            nat.append(n2)
            if miss():
                log(msg("WARNING: no recording for %s (%d sentences without audio; %s). No mechanical voice is used. Download a high-quality "
                        "voice: System Settings › Accessibility › %s › System voice › ⓘ › %s › a Premium or Enhanced voice; "
                        "then build again. The page uses the device's voice for this language.")
                    % (lang_name(lang), len(miss()), why, voice_setting(), lang_name(lang)))
                continue
            count = {}
            for g in got.values():
                if not g[1].startswith("quran:"):
                    count[g[1]] = count.get(g[1], 0) + 1
            name = max(count, key=count.get) if count else "quran:" + reciter
            qn = msg(", recording for %s paragraphs (verse %s)") % (stat["quran"], reciter) if stat.get("quran") else ""
            alt = {}
            if primary:
                alt = {t2: g[1] for t2, g in got.items() if (t2 in qa and not g[1].startswith("quran:")) or (t2 not in qa and g[1] != primary)}
            if alt:
                log(msg("WARNING: %s: %d sentences with a fallback voice (Microsoft %s gave none or the verse recording was not available); "
                        "running the same command again requests and completes only these.") % (lang_name(lang), len(alt), primary))
            if len(count) > 1:
                log(msg("WARNING: %s: mixed voices: %s") % (lang_name(lang), ", ".join(f"{v} {n}" for v, n in count.items())))
            # Natural gap: from this build's raw sentences; if all came from the previous HTML, the measurement saved in the cache
            if idx is not None:
                if nat:
                    idx.setdefault("nat", {})[lang] = [round(statistics.median(x[0] for x in nat), 3),
                                                       round(statistics.median(x[1] for x in nat), 3)]
                elif (idx.get("nat") or {}).get(lang):
                    nat = [tuple(idx["nat"][lang])]
            PAD = pad_for(nat)
            if fmt == "mp3":
                mp = mp3_build([got[t2] for t2 in uniq], PAD, td) if all(got[t2][2] and got[t2][3] for t2 in uniq) else None
                if mp:
                    data, spans, sil, starts = mp
                    wt = {t2: [[round(max(0.0, t + a), 2), k] for t, k in got[t2][4]] for t2, a in zip(uniq, starts) if got[t2][4]}
                    res[lang] = {"voice": name, "t": dict(zip(uniq, spans)), "w": wt, **UTF16, "pad": list(PAD), "sil": sil, "fmt": "mp3", "q": qkey, "alt": alt,
                                 "mime": "audio/mpeg", "b64": base64.b64encode(data).decode()}
                    log(msg("audio %s: %s (%s), %d sentences (cache %s, Microsoft %s), MP3 (no re-encoding), ~%.2f s between sentences, "
                            "%.1f min, %.2f MB") % (lang, name, why, len(uniq), stat["cache"], stat["net"], sum(PAD) + 2 * MARGIN,
                                                    spans[-1][1] / 60, len(data) / 1e6))
                    continue
                log(msg("%s: MP3 works only with Microsoft voices (this language has a macOS voice, a Quran recording or an undecodable "
                        "recording); this language is AAC.") % lang_name(lang))
            pcm = [got[t2][0] for t2 in uniq]
            lead, tail = (b"\0\0" * int(x * RATE) for x in PAD)
            buf, table, pos = bytearray(), {}, 0
            for text, p in zip(uniq, pcm):
                chunk = lead + p + tail
                n = len(chunk) // 2
                table[text] = [round(pos / RATE, 3), round((pos + n) / RATE, 3)]
                buf += chunk
                pos += n
            n = int(SIL * RATE)
            sil = [round(pos / RATE, 3), round((pos + n) / RATE, 3)]
            buf += b"\0\0" * n
            wav, m4a = td / f"{lang}.wav", td / f"{lang}.m4a"
            with wave.open(str(wav), "wb") as f:
                f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE); f.writeframes(bytes(buf))
            subprocess.run(["afconvert", "-f", "m4af", "-d", CODEC, "-b", str(BITRATE), str(wav), str(m4a)], check=True)
            data = m4a.read_bytes()
            res[lang] = {"voice": name, "t": table, "w": {t2: [[round(max(0.0, t) + PAD[0], 2), k] for t, k in got[t2][4]] for t2 in uniq if got[t2][4]}, **UTF16, "pad": list(PAD), "sil": sil, "fmt": "aac", "q": qkey, "alt": alt,
                         "b64": base64.b64encode(data).decode()}
            log(msg("audio %s: %s (%s), %d sentences (cache %s, previous HTML %s, Microsoft %s%s), %.2f s between sentences, %.1f min, "
                    "%.2f MB m4a") % (lang, name, why, len(uniq), stat["cache"], stat["old"], stat["net"], qn, sum(PAD) + 2 * MARGIN,
                                      pos / RATE / 60, len(data) / 1e6))
        if cdir and idx is not None:
            _save_index(cdir, idx)
    return res


def html_of(res):
    """<script> blocks for the page: the time table (JSON) and each language's audio (base64, in its own block: a big text does not go into the JSON)."""
    if not res:
        return ""
    meta = {l: {k: r[k] for k in ("voice", "t", "w", "wu", "pad", "sil", "fmt", "mime", "q", "alt") if k in r and r[k] not in ("", {})} for l, r in res.items()}
    js = json.dumps(meta, ensure_ascii=False).replace("</", "<\\/")
    return (f'<script type="application/json" id="audmap">{js}</script>'
            + "".join(f'<script type="text/plain" id="aud-{l}">{r["b64"]}</script>' for l, r in res.items()))


def texts_of(html_path, tabs=None):
    """Sentences the page will read (audio_texts.mjs, hidden browser: ReadAloud's script()), by the sentence's language. tabs: "tr,de" tabs to record,
    else all. None if that fails."""
    try:
        r = subprocess.run(["node", str(HERE / "audio_texts.mjs"), str(pathlib.Path(html_path).resolve())] + ([tabs] if tabs else []),
                           capture_output=True, text=True)
    except FileNotFoundError:
        print(msg("Audio skipped: node (Node.js) not found."))
        return None
    if r.returncode:
        print(r.stderr.strip())
        return None
    return json.loads(r.stdout)


if __name__ == "__main__":
    # python3 reader_audio.py cache-list | cache-clean
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "cache-list":
        cache_list()
    elif cmd == "cache-clean":
        cache_clean()
        cache_list()
    elif cmd == "ayah-words" and len(sys.argv) > 2:
        for n, w in ayah_words(sys.argv[2]):
            print(n, w)
    else:
        print(msg("usage: reader_audio.py cache-list | cache-clean | ayah-words <surah:ayah>"))
