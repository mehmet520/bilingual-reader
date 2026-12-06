# -*- coding: utf-8 -*-
"""font_info.py - what a font file is, without third-party modules: TrueType/OpenType family name, license text and the
characters it has (name and cmap tables). WOFF2 is compressed: its characters come from a sidecar <file>.chars.txt
(hexadecimal code points, as written for the skill's own fonts), its name is not read.

  python3 font_info.py FONT    -> JSON {"format", "family", "license", "arabic": number of Arabic letters}"""
import json, os, struct, sys

AR_RANGE = ((0x0600, 0x06FF), (0x0750, 0x077F), (0x0870, 0x08FF), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF))


def _tables(b):
    if b[:4] not in (b"\x00\x01\x00\x00", b"OTTO", b"true"):
        raise ValueError("not a TrueType or OpenType font")
    n = struct.unpack(">H", b[4:6])[0]
    t = {}
    for i in range(n):
        tag, _, off, ln = struct.unpack(">4sIII", b[12 + 16 * i:28 + 16 * i])
        t[tag.decode("latin-1")] = (off, ln)
    return t


def _names(b, t):
    off, _ = t["name"]
    _, count, so = struct.unpack(">HHH", b[off:off + 6])
    out = {}
    for i in range(count):
        pid, _, lid, nid, ln, o = struct.unpack(">6H", b[off + 6 + 12 * i:off + 18 + 12 * i])
        raw = b[off + so + o:off + so + o + ln]
        s = raw.decode("utf-16-be", "replace") if pid in (0, 3) else raw.decode("mac_roman", "replace")
        if nid not in out or (pid == 3 and lid == 0x409):            # English (Windows) wins
            out[nid] = s
    return out


def _cmap(b, t):
    off, _ = t["cmap"]
    n = struct.unpack(">H", b[off + 2:off + 4])[0]
    subs = [struct.unpack(">HHI", b[off + 4 + 8 * i:off + 12 + 8 * i]) for i in range(n)]
    best = None
    for pid, eid, o in subs:                                         # full Unicode first, then the BMP
        fmt = struct.unpack(">H", b[off + o:off + o + 2])[0]
        rank = {12: 0, 4: 1}.get(fmt)
        if rank is not None and pid in (0, 3) and (best is None or rank < best[0]):
            best = (rank, off + o, fmt)
    cps = set()
    if not best:
        return cps
    _, o, fmt = best
    if fmt == 12:
        groups = struct.unpack(">I", b[o + 12:o + 16])[0]
        for g in range(groups):
            s, e, _ = struct.unpack(">III", b[o + 16 + 12 * g:o + 28 + 12 * g])
            cps.update(range(s, e + 1))
        return cps
    seg2 = struct.unpack(">H", b[o + 6:o + 8])[0]; k = seg2 // 2
    ends = struct.unpack(f">{k}H", b[o + 14:o + 14 + seg2])
    starts = struct.unpack(f">{k}H", b[o + 16 + seg2:o + 16 + 2 * seg2])
    deltas = struct.unpack(f">{k}h", b[o + 16 + 2 * seg2:o + 16 + 3 * seg2])
    ro = o + 16 + 3 * seg2
    ranges = struct.unpack(f">{k}H", b[ro:ro + seg2])
    for i in range(k):
        for c in range(starts[i], ends[i] + 1):
            if c == 0xFFFF:
                continue
            if ranges[i] == 0:
                g = (c + deltas[i]) & 0xFFFF
            else:
                gi = ro + 2 * i + ranges[i] + 2 * (c - starts[i])
                g = struct.unpack(">H", b[gi:gi + 2])[0]
                g = (g + deltas[i]) & 0xFFFF if g else 0
            if g:
                cps.add(c)
    return cps


def info(path):
    """{"format": ttf|otf|woff2, "family": name or None, "license": text or None, "chars": set of code points}"""
    b = open(path, "rb").read()
    if b[:4] == b"wOF2":
        side = path + ".chars.txt"
        chars = {int(x, 16) for x in open(side).read().split()} if os.path.exists(side) else set()
        return {"format": "woff2", "family": None, "license": None, "chars": chars}
    t = _tables(b)
    nm = _names(b, t) if "name" in t else {}
    return {"format": "otf" if b[:4] == b"OTTO" else "ttf", "family": nm.get(16) or nm.get(1),
            "license": nm.get(13) or nm.get(0), "chars": _cmap(b, t) if "cmap" in t else set()}


def arabic_count(chars):
    return sum(1 for c in chars if any(a <= c <= z for a, z in AR_RANGE))


if __name__ == "__main__":
    i = info(sys.argv[1])
    print(json.dumps({"format": i["format"], "family": i["family"], "license": i["license"],
                      "arabic": arabic_count(i["chars"])}, ensure_ascii=False))
