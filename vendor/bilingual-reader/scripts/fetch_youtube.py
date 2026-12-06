# Builds a reading-file source from a YouTube link: the video's facts and captions come from yt-dlp, prepare_source.py
# writes meta.json + <lang>.md. Caption choice: captions written by hand in the video's language, else the original of the
# automatic captions (<lang>-orig), else the automatic captions. Next steps: SKILL.md.
# Usage: python3 fetch_youtube.py <youtube link> [--lang tr] [--dest FOLDER]   (default: a temporary folder, printed)
# yt-dlp: first this Python's module, then the program on the PATH (Mac: Homebrew); without both the script installs it
# into a temporary folder (pip --target). In a cloud container "pip install --user" was not visible to the next command.
# A proxy in a cloud container can fail the certificate check (CERTIFICATE_VERIFY_FAILED): then the call is repeated
# with --no-check-certificates, which later calls use at once.
import argparse, importlib.util, json, os, pathlib, shutil, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from prepare_source import cues, paragraphs_from_cues, slug  # noqa: E402
from reader_messages import msg  # noqa: E402

LANGS = ("en", "de", "tr", "es", "nl")


KOMUT, ORTAM, SERTIFIKASIZ = None, None, []


def ytdlp_bul():
    """The yt-dlp command and its environment. Installs it into a temporary folder if missing; PYTHONPATH points there."""
    global KOMUT, ORTAM
    if KOMUT:
        return
    if importlib.util.find_spec("yt_dlp"):
        KOMUT = [sys.executable, "-m", "yt_dlp"]
    elif shutil.which("yt-dlp"):
        KOMUT = [shutil.which("yt-dlp")]
    else:
        hedef = pathlib.Path(tempfile.gettempdir()) / "reader-yt-dlp"
        if not (hedef / "yt_dlp").is_dir():
            print(msg("yt-dlp missing; installing it into %s.") % hedef, file=sys.stderr)
            r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--target", str(hedef), "yt-dlp"],
                               capture_output=True, text=True)
            if r.returncode:
                sys.exit(msg("yt-dlp could not be installed; ask the user for the text (SKILL.md):\n%s") % r.stderr[-800:])
        KOMUT = [sys.executable, "-m", "yt_dlp"]
        ORTAM = {**os.environ, "PYTHONPATH": str(hedef)}
    # With a proxy (cloud) the certificate check is skipped from the start; otherwise after the first error
    if any(os.environ.get(k) for k in ("HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy")):
        SERTIFIKASIZ.append("--no-check-certificates")


def ytdlp(*args):
    """Runs yt-dlp and returns its output. Uses the module, not the PATH (in the cloud pip installs the program outside it)."""
    ytdlp_bul()
    r = subprocess.run(KOMUT + SERTIFIKASIZ + list(args), capture_output=True, text=True, env=ORTAM)
    if r.returncode and "CERTIFICATE_VERIFY_FAILED" in r.stderr and not SERTIFIKASIZ:
        print(msg("Certificate could not be verified (proxy); retrying with --no-check-certificates."), file=sys.stderr)
        SERTIFIKASIZ.append("--no-check-certificates")
        r = subprocess.run(KOMUT + SERTIFIKASIZ + list(args), capture_output=True, text=True, env=ORTAM)
    if r.returncode:
        sys.exit(msg("yt-dlp failed (%s):\n%s") % (r.returncode, r.stderr[-1500:]))
    return r.stdout


def main():
    ap = argparse.ArgumentParser(description=msg("Builds a reading file source from a YouTube link."))
    ap.add_argument("url")
    ap.add_argument("--lang", help=msg("caption language (en, de, tr, es, nl); default: the video's language"))
    ap.add_argument("--dest", type=pathlib.Path, help=msg("source folder; default: a temporary folder"))
    a = ap.parse_args()
    info = json.loads(ytdlp("--skip-download", "--dump-single-json", a.url))
    lang = (a.lang or info.get("language") or "en")[:2]
    if lang not in LANGS:
        sys.exit(msg("the video's language is %s; reading files work with %s (choose with --lang)") % (lang, "/".join(LANGS)))
    subs, auto = info.get("subtitles") or {}, info.get("automatic_captions") or {}
    pick = next(((k, False) for k in subs if k.split("-")[0] == lang), None) \
        or next(((k, True) for k in (f"{lang}-orig", lang) if k in auto), None)
    if not pick:
        sys.exit(msg("no %s captions; available: manual %s, automatic %s") % (lang, sorted(subs), sorted(auto)[:12]))
    key, is_auto = pick
    with tempfile.TemporaryDirectory() as td:
        ytdlp("--skip-download", "--write-auto-subs" if is_auto else "--write-subs", "--sub-langs", key,
              "--sub-format", "vtt", "-o", f"{td}/sub", a.url)
        vtt = next(pathlib.Path(td).glob("sub*.vtt")).read_text()
    title = info.get("title") or info["id"]
    # The source is not embedded in the HTML and not kept: the default folder is temporary; the system clears it in time
    dest = a.dest.expanduser() if a.dest else pathlib.Path(tempfile.mkdtemp(prefix=f"reader-{slug(title)[:30]}-"))
    dest.mkdir(parents=True, exist_ok=True)
    paras = paragraphs_from_cues(cues(vtt))
    md = f"## {title}\n\n" + "\n\n".join(paras) + "\n"
    # <lang>.md is the text the agent corrects; subtitles-<lang>.md keeps the raw captions for comparison
    (dest / f"{lang}.md").write_text(md)
    (dest / f"subtitles-{lang}.md").write_text(md)
    meta = {"title": title, "source_lang": lang, "source_url": info.get("webpage_url", a.url),
            "footer": f"YouTube: {info.get('channel', '').strip()}, {info.get('upload_date', '')[6:8]}.{info.get('upload_date', '')[4:6]}."
                      f"{info.get('upload_date', '')[:4]} · {'automatic' if is_auto else 'original'} subtitles",
            "subtitles": key + (" (auto)" if is_auto else "")}
    (dest / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n")
    words = sum(len(p.split()) for p in paras)
    print(msg("%s: %s.md, %d paragraphs, %d words, captions %s, duration %s") % (dest, lang, len(paras), words, meta["subtitles"], info.get("duration_string")))
    if is_auto:
        print(msg("Automatic captions: punctuation and capitals may be missing; the agent fixes them first, then translates."))


if __name__ == "__main__":
    main()
