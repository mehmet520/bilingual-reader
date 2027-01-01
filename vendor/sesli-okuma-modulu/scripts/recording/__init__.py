"""recording - what the recording of a page is made of, one file each: the voices, Microsoft, the Quran, the sound of a sentence, MP3, the cache. ../reader_audio.py puts it together"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[3] / "sayfa-cekirdegi" / "scripts"))   # the page core's whole_file
