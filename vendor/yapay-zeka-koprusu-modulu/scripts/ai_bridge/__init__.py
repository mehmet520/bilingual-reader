"""ai_bridge - the AI bridge's record format, answer file and "read my question" lookup (yapay-zeka-koprusu-modulu skill).
README.md of the skill: the format, the page part (assets/ai-bridge.js) and the hooks."""
from .record import (SEP, END, HEAD_KEYS, prompts, text_rows, services, preamble, new_id, stamp, fence, build_record, entries,  # noqa: F401
                     parse_record, record_problems, answer_file_new, add_answer, latest)
from .page import head  # noqa: F401

__version__ = (__import__("pathlib").Path(__file__).resolve().parents[2] / "VERSION").read_text().strip()
