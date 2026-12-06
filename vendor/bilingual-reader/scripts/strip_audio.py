# Removes the recorded audio embedded by build_reader.py --audio; the page reads aloud with Web Speech again, nothing else
# changes. Usage: python3 strip_audio.py <html> [--in-place]
#   Default: writes <name>-no-audio.html next to it (the original stays). --in-place: rewrites the file itself.
import argparse, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from reader_messages import msg  # noqa: E402

BLOCKS = re.compile(r'<script type="application/json" id="audmap">.*?</script>|<script type="text/plain" id="aud-[a-z]+">[^<]*</script>', re.S)


def main():
    ap = argparse.ArgumentParser(description=msg("Removes the recorded audio from a reading file."))
    ap.add_argument("html", type=pathlib.Path)
    ap.add_argument("--in-place", action="store_true")
    a = ap.parse_args()
    src = a.html.expanduser().resolve()
    text = src.read_text()
    out_text, n = BLOCKS.subn("", text)
    if not n:
        print(msg("%s: no recorded audio, file unchanged.") % src)
        return
    out = src if a.in_place else src.with_name(src.stem + "-no-audio.html")
    out.write_text(out_text)
    print(msg("%s  audio blocks=%d size %.2f MB -> %.2f MB") % (
        out, n, src.stat().st_size / 1e6 if not a.in_place else len(text.encode()) / 1e6, out.stat().st_size / 1e6))


if __name__ == "__main__":
    main()
