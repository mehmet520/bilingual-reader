"""bounds.py - when a question must have ended, and the host's stop. Made once, where the question comes in; engines, tries, waits, requests and programs all ask
this one object, so that the time does not begin anew for each of them."""
import time

from .errors import APITimeoutError, Cancelled


class Bounds:
    """end: time.monotonic() at which it is over, None: open; stop: a function of the host, true: everything ends"""

    def __init__(self, seconds=None, stop=None):
        self.end = None if seconds is None else time.monotonic() + seconds
        self.stop = stop

    @classmethod
    def of(cls, deadline, stop):
        """A question's deadline: seconds, None, or the Bounds of the question it belongs to"""
        return deadline if isinstance(deadline, cls) else cls(deadline, stop)

    def within(self, seconds):
        """The same bounds with at most this many seconds from now: one request of the question"""
        b = Bounds(seconds, self.stop)
        if self.end is not None:
            b.end = min(b.end, self.end)
        return b

    def left(self):
        """Seconds until the end; inf without one"""
        return float("inf") if self.end is None else self.end - time.monotonic()

    def over(self):
        return self.left() <= 0

    def check(self):
        """Raises Cancelled after the host's stop, APITimeoutError when the time is over"""
        if self.stop and self.stop():
            raise Cancelled("stopped")
        if self.over():
            raise APITimeoutError("did not answer in time")
