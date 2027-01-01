"""run_group.py - a program together with the processes it starts itself. A browser has a dozen of them; when only the browser is ended, they live on for a moment and
go on writing, for example into a profile folder that is just being deleted.
  run_group(command)      subprocess.run(command, capture_output=True, text=True, check=True); when it returns, fails or the script is stopped, every process of the
                          command has ended
  with Group(command) as g: ...      for a program one talks with, or that has a time limit: g.write(text), g.end_input(), for line in g.output(check), g.error_text();
                          when the block ends, in whatever way, every process of the command has ended; also when the script itself is killed (SIGKILL)
No module or tool of its own is needed: sys.path.insert(0, "<skills>/sayfa-cekirdegi/scripts"); from run_group import Group, run_group"""
import contextlib
import os
import queue
import signal
import subprocess
import threading
import time


@contextlib.contextmanager
def _signals_later():
    """A stop that comes while a program is being started is obeyed right after it: before, nobody would know the program yet, and it would live on"""
    came, were = [], {}
    if threading.current_thread() is threading.main_thread():  # only there Python obeys signals
        for s in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
            if signal.getsignal(s) not in (None, signal.SIG_IGN):
                were[s] = signal.signal(s, lambda n, _: came.append(n))
    try:
        yield
    finally:
        for s, was in were.items():
            signal.signal(s, was)
        for s in came[:1]:
            signal.raise_signal(s)


# Waits for the end of its input. A line more says that all is over; an end without it, that the script was killed: nobody else is left to end the group then.
# It stands in a session of its own, so that whoever kills the script's own process group does not hit it too.
WATCH = ["/bin/sh", "-c", 'read group && { read over || kill -9 "-$group"; }']


class Group:
    """A command in a process group of its own. Nothing here waits without an end: writing is done beside the caller, so a program that does not read its input holds
    nobody up, and output() gives the caller a turn at least ten times a second. process: the subprocess.Popen of the command itself."""

    def __init__(self, command, *, cwd=None, env=None):
        pipes = {"stdin": subprocess.PIPE, "stdout": subprocess.PIPE, "stderr": subprocess.PIPE, "encoding": "utf-8", "errors": "replace"}
        self._lines, self._texts, self._error, self._threads, self._over, self.process, self._watch = queue.Queue(), queue.Queue(), [], [], False, None, None
        try:
            with _signals_later():
                self._watch = subprocess.Popen(WATCH, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
                self.process = subprocess.Popen(command, cwd=cwd, env=env, start_new_session=True, **pipes)
                self._tell("%d" % self.process.pid)
            for work, stream in ((self._send, self.process.stdin), (self._receive, self.process.stdout), (self._complain, self.process.stderr)):
                self._threads.append((threading.Thread(target=work, daemon=True), stream))
                self._threads[-1][0].start()
        except BaseException:
            if self.process:
                self.end()
            elif self._watch:                                # the program could not be started
                self._watched()
            raise

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.end()

    # beside the caller --------------------------------------------------------------------------------------------------------------------------------------------
    def _send(self):
        try:
            while (text := self._texts.get()) is not None:
                self.process.stdin.write(text)
                self.process.stdin.flush()
            self.process.stdin.close()
        except (OSError, ValueError):  # it has ended or does not read any more: its output and its exit code tell why
            pass

    def _receive(self):
        try:
            for line in self.process.stdout:
                self._lines.put(line)
        except (OSError, ValueError):
            pass
        self._lines.put(None)

    def _complain(self):
        try:
            for line in self.process.stderr:
                self._error.append(line)
        except (OSError, ValueError):
            pass

    # the caller --------------------------------------------------------------------------------------------------------------------------------------------------
    def write(self, text):
        """Gives the text to the program; returns at once"""
        self._texts.put(text)

    def end_input(self):
        """The program's input ends after what was written"""
        self._texts.put(None)

    def output(self, check=lambda: None):
        """The lines of the program's output as they come, until the program has ended. check() is called before each line and while none comes; what it raises ends the
        wait. A process the program leaves behind may hold the output open: it is ended with the program."""
        while True:
            check()
            try:
                line = self._lines.get(timeout=0.1)
            except queue.Empty:
                if self.process.poll() is None:
                    continue
                self.end()  # the program is gone, and now all it left behind: what they had written comes, then the end
                while not self._lines.empty() and (line := self._lines.get()) is not None:
                    yield line
                return
            if line is None:
                return
            yield line

    def code(self, check=lambda: None):
        """Waits for the end of the program itself -> its exit code; check() as in output()"""
        while self.process.poll() is None:
            check()
            time.sleep(0.02)
        return self.process.returncode

    def error_text(self):
        """What the program wrote to its error output"""
        return "".join(self._error)

    def end(self, grace=0):
        """Ends every process of the group, also when the program itself has ended already; then the streams are closed. The second call does nothing.
        grace: seconds the program gets to end by itself first, now that its input ends."""
        if self._over:
            return
        self._over = True
        self._texts.put(None)
        end = time.monotonic() + grace
        try:
            while self.process.poll() is None and time.monotonic() < end:
                time.sleep(0.02)
        finally:
            self._kill()

    def _tell(self, line):
        try:
            self._watch.stdin.write(line.encode() + b"\n")
            self._watch.stdin.flush()
        except OSError:                                      # somebody ended it
            pass

    def _watched(self):
        """The watch is over"""
        self._tell("")
        try:
            self._watch.stdin.close()
        except OSError:
            pass
        self._watch.wait()

    def _kill(self):
        for _ in range(200):  # a killed process is gone a moment later: up to 2 s
            try:
                os.killpg(self.process.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):  # macOS answers "not permitted" for a group of which only ended processes are left
                break
            self.process.poll()
            time.sleep(0.01)
        self.process.wait()
        self._watched()
        for t, stream in self._threads:  # a stream is closed only when nobody reads it: a process that left the group could hold it open, and close() would wait for it
            t.join(1)
            if not t.is_alive():
                try:
                    stream.close()
                except OSError:
                    pass


def run_group(command):
    """Runs the command in a process group of its own, which is ended as a whole -> subprocess.CompletedProcess; an exit code other than 0 is a CalledProcessError"""
    with Group(command) as g:
        g.end_input()
        out = "".join(g.output())
        code = g.code()
    if code:
        raise subprocess.CalledProcessError(code, command, out, g.error_text())
    return subprocess.CompletedProcess(command, 0, out, g.error_text())
