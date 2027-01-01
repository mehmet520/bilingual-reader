# Removes the recorded audio embedded by build_reader.py --audio; the page reads aloud with Web Speech again, nothing else
# changes. Usage: python3 strip_audio.py <html> [--in-place]
#   Default: writes <name>-no-audio.html next to it (the original stays). --in-place: rewrites the file itself.
import argparse, json, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from reader_messages import msg  # noqa: E402
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "sayfa-cekirdegi" / "scripts"))
from whole_file import stoppable, write_whole  # noqa: E402

BLOCKS = re.compile(r'<script type="application/json" id="audmap">.*?</script>|<script type="text/plain" id="aud-[a-z]+">[^<]*</script>', re.S)


def no_audio_info(text):
    """buildinfo (how the page was made) of a copy without its audio: no audio type, voices or recorded languages"""
    def fix(m):
        try:
            d = json.loads(m.group(2).replace("<\\/", "</"))
        except ValueError:
            return m.group(0)
        d.update(audio="none", audio_langs=[], voices={})
        return m.group(1) + json.dumps(d, ensure_ascii=False).replace("</", "<\\/") + m.group(3)
    return re.sub(r'(<script type="application/json" id="buildinfo">)(.*?)(</script>)', fix, text, flags=re.S)


def main():
    ap = argparse.ArgumentParser(description=msg("Removes the recorded audio from a reading file."))
    ap.add_argument("html", type=pathlib.Path)
    ap.add_argument("--in-place", action="store_true")
    a = ap.parse_args()
    src = a.html.expanduser().resolve()
    text = src.read_text()
    out_text, n = BLOCKS.subn("", text)
    out_text = no_audio_info(out_text)
    if not n:
        print(msg("%s: no recorded audio, file unchanged.") % src)
        return
    out = src if a.in_place else src.with_name(src.stem + "-no-audio.html")
    write_whole(out, out_text)
    print(msg("%s  audio blocks=%d size %.2f MB -> %.2f MB") % (
        out, n, src.stat().st_size / 1e6 if not a.in_place else len(text.encode()) / 1e6, out.stat().st_size / 1e6))


if __name__ == "__main__":
    stoppable()
    main()
