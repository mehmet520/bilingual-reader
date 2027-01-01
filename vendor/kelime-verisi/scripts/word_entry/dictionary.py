"""dictionary.py - simplemma's dictionary forms, its dictionaries opened in a few hundredths of a second instead of one to three seconds: only the language asked for,
once in a process. The library unpacks all entries of a language before the first word is looked up (German: 1.1 million); its memory-frugal reader looks a word up
in the packed data, but first reads through all of it to find the places where reading can begin. Those places stand in lookup/<language>.idx, made once from
the library's own data file; the forms are the library's, and nothing in _vendor is changed.
  lemmatize(word, lang)                          the form; ValueError for a language without data
  python3 -m word_entry.dictionary               (in scripts/) writes lookup/*.idx again: after another simplemma release or another language's data
An index that is missing, damaged or belongs to another data file is not used: the library then finds the places itself, as slow as before."""
import array, functools, pathlib, struct, sys, zlib

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "_vendor"))
from simplemma import Lemmatizer  # noqa: E402
from simplemma.strategies import DefaultStrategy  # noqa: E402
from simplemma.strategies.dictionaries import dictionary_factory as _data, frontcode  # noqa: E402
from simplemma.strategies.dictionaries.stream_dictionary_factory import StreamMap  # noqa: E402

LOOKUP = HERE / "lookup"
MAGIC = b"WLX1"


def _mark(lang):
    """The beginning of an index: for which data file it was made"""
    d = (_data.DATA_FOLDER / (lang + ".plzma")).read_bytes()
    return MAGIC + struct.pack("<II", len(d), zlib.crc32(d))


def _pack(m):
    """The places of a StreamMap: where each block begins, its first key, and the key and value before it"""
    parts = [array.array("I", [b[0] for b in m._blocks])]
    if sys.byteorder == "big":
        parts[0].byteswap()
    parts = [parts[0].tobytes()] + [b"\0".join(p) for p in (m._firsts, [b[1] for b in m._blocks], [b[2] for b in m._blocks])]
    return b"".join(struct.pack("<I", len(p)) + p for p in parts)


def _unpack(data):
    parts, i = [], 0
    while i < len(data):
        n, = struct.unpack_from("<I", data, i)
        parts.append(data[i + 4:i + 4 + n]); i += 4 + n
    at = array.array("I")
    at.frombytes(parts[0])
    if sys.byteorder == "big":
        at.byteswap()
    firsts, keys, values = (p.split(b"\0") for p in parts[1:])
    return firsts, list(zip(at, keys, values, strict=True))


class _Indexed(StreamMap):
    """The library's reader with the places read from the index"""
    __slots__ = ()

    def __init__(self, lang, index):
        self._data = _data._read_decompressed(lang)
        self._rev, self._count, self._pos = frontcode._read_header(self._data)
        self._firsts, self._blocks = _unpack(index)


class _Dictionaries:
    """What simplemma asks for a language's dictionary"""
    @functools.lru_cache(maxsize=None)
    def get_dictionary(self, lang):
        if lang not in _data.SUPPORTED_LANGUAGES:
            raise ValueError("no data for the language " + lang)
        try:
            d = (LOOKUP / (lang + ".idx")).read_bytes()
        except FileNotFoundError:
            d = b""
        mark = _mark(lang)
        if d.startswith(mark):
            try:
                return _Indexed(lang, zlib.decompress(d[len(mark):]))
            except (ValueError, zlib.error, struct.error):      # a ValueError would read as "no data for this language"
                pass
        return StreamMap(lang)


_forms = Lemmatizer(lemmatization_strategy=DefaultStrategy(dictionary_factory=_Dictionaries()))
lemmatize = _forms.lemmatize


if __name__ == "__main__":
    LOOKUP.mkdir(exist_ok=True)
    for lang in sorted(_data.SUPPORTED_LANGUAGES):
        f = LOOKUP / (lang + ".idx")
        f.write_bytes(_mark(lang) + zlib.compress(_pack(StreamMap(lang)), 9))
        print("%s: %d KB" % (f, f.stat().st_size // 1024))
