"""run_pieces.py - runs the pieces of test_all.sh side by side and prints what they said, group by group. Usage (test_all.sh starts it):
run_pieces.py <repo> <folder of the run> <list> [-j N] [--only names]

The list has a line for each group (group, name, title) and, in the order of the log, one for each piece: number, group, name, seconds it takes, the
pieces it needs. A piece starts when the ones it needs have ended and a place is free; first the one behind which the longest way to the end lies, so that no
long piece is left over for last. Names of --only: groups or pieces; what they need runs too.
Without -j the number of places fits this machine: see places(). The counts go into <folder>/total: "passed failed skipped pieces-run".
Ctrl C, SIGTERM: every piece is ended with the programs it started."""
import os, re, signal, subprocess, sys, time

K, ROOT, LIST = sys.argv[1:4]
OPTIONS = dict(zip(sys.argv[4::2], sys.argv[5::2]))
PLACE = 700 * 2 ** 20                              # memory of one place: a headless browser with a reading page takes 480 MB, and the test that drives it


class Piece:
    def __init__(self, number, group, name, seconds, needs):
        self.number, self.group, self.name, self.seconds = int(number), group, name, float(seconds)
        self.needs = [n for n in needs.split(",") if n and n != "-"]
        self.process = self.took = None
        self.counts = [0, 0, 0]


def read_list():
    titles, pieces = {}, []
    with open(LIST, encoding="utf-8") as f:
        for line in f:
            kind, *row = line.rstrip("\n").split("\t")
            if kind == "group":
                titles[row[0]] = row[1]
            else:
                pieces.append(Piece(*row))
    return titles, pieces


def chosen(pieces, only):
    """The pieces to run. An unknown name ends the run: nothing is left out without a word"""
    by_name = {p.name: p for p in pieces}
    for p in pieces:
        for n in p.needs:
            if n not in by_name:
                sys.exit("piece %s needs %s, which is not in the list" % (p.name, n))
    if not only:
        return pieces
    groups, wanted, todo = {p.group for p in pieces}, set(), []
    for n in only.split(","):
        if n not in groups and n not in by_name:
            sys.exit("unknown group or piece: %s (groups: %s)" % (n, " ".join(dict.fromkeys(p.group for p in pieces))))
        todo += [p for p in pieces if n in (p.group, p.name)]
    while todo:
        p = todo.pop()
        if p not in wanted:
            wanted.add(p); todo += [by_name[n] for n in p.needs]
    return [p for p in pieces if p in wanted]


def places():
    """Up to 4 cores: one for each (GitHub's Mac has 3). More: two are left for the rest of the Mac, and no more than fit into the memory that is free now"""
    cores = os.cpu_count() or 4
    if cores <= 4:
        return cores
    free = 100
    try:
        said = subprocess.run(["/usr/bin/memory_pressure", "-Q"], capture_output=True, text=True, timeout=20).stdout
        free = int(re.search(r"free percentage: (\d+)%", said).group(1))
    except (OSError, AttributeError, subprocess.TimeoutExpired):
        pass
    memory = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    return max(2, min(cores - 2, int(memory * free / 100 / PLACE)))


def log_of(piece):
    return os.path.join(ROOT, "%d.log" % piece.number)


def start(piece):
    with open(log_of(piece), "wb") as log:
        piece.process = subprocess.Popen(["/bin/bash", os.path.join(K, "tests/groups/piece.sh"), str(piece.number)], stdin=subprocess.DEVNULL, stdout=log,
                                         stderr=subprocess.STDOUT, start_new_session=True)
    piece.began = time.time()


def end(piece):
    piece.took = time.time() - piece.began
    try:
        with open(os.path.join(ROOT, str(piece.number), "counts")) as f:
            piece.counts = [int(x) for x in f.read().split()]
    except (OSError, ValueError):
        piece.counts = [0, 1, 0]
        with open(log_of(piece), "a", encoding="utf-8") as log:
            log.write("  ✗ %s ended without its counts (it stopped early)\n" % piece.name)
            if os.environ.get("GITHUB_ACTIONS"):
                log.write("::error title=Failed check::%s ended without its counts\n" % piece.name)


def show(title, pieces):
    print(title)
    for p in pieces:
        with open(log_of(p), encoding="utf-8", errors="replace") as log:
            sys.stdout.write(log.read())
    sys.stdout.flush()


def stop(pieces):
    for p in pieces:
        if p.process and p.took is None:
            try:
                os.killpg(p.process.pid, signal.SIGKILL)
            except OSError:
                pass


def main():
    titles, pieces = read_list()
    run = chosen(pieces, OPTIONS.get("--only"))
    jobs = min(int(OPTIONS.get("-j") or places()), len(run))
    by_name = {p.name: p for p in run}
    after = {p.name: [q for q in run if p.name in q.needs] for p in run}

    def way(p):                                    # seconds from its start to the end of everything that waits for it
        return p.seconds + max([way(q) for q in after[p.name]], default=0)
    order = sorted(run, key=way, reverse=True) if jobs > 1 else run
    groups = list(dict.fromkeys(p.group for p in run))
    print("\nGroups: %s (%d pieces, %s)" % (" ".join(groups), len(run), "one after another" if jobs == 1 else "%d side by side" % jobs), flush=True)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    began, shown = time.time(), 0
    try:
        while any(p.took is None for p in run):
            for p in run:
                if p.process and p.took is None and p.process.poll() is not None:
                    end(p)
            places_left = jobs - sum(1 for p in run if p.process and p.took is None)
            for p in order:
                if places_left and not p.process and all(by_name[n].took is not None for n in p.needs):
                    start(p); places_left -= 1
            while shown < len(groups) and all(p.took is not None for p in run if p.group == groups[shown]):
                show(titles[groups[shown]], [p for p in run if p.group == groups[shown]]); shown += 1
            time.sleep(0.05)
    except (KeyboardInterrupt, SystemExit):
        stop(run)
        raise
    wall = time.time() - began
    print("\nGroup       passed  failed  skipped   time")
    for g in groups:
        rows = [p for p in run if p.group == g]
        print("%-10s %7d %7d %8d %5d s" % (g, *(sum(p.counts[i] for p in rows) for i in range(3)), sum(p.took for p in rows)))
    slow = sorted(run, key=lambda p: p.took, reverse=True)[:6]
    print("Longest: " + ", ".join("%s %d s" % (p.name, p.took) for p in slow))
    print("Time: %d s (%d:%02d), one after another %d s; -j %d" % (wall, wall // 60, wall % 60, sum(p.took for p in run), jobs))
    with open(os.path.join(ROOT, "total"), "w") as f:
        f.write("%d %d %d %s\n" % (*(sum(p.counts[i] for p in run) for i in range(3)), ",".join(p.name for p in run)))


main()
