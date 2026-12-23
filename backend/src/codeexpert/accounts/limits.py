"""Too many failed sign-ins: a per-key window kept in memory.

In memory on purpose for now: one process serves the API (docs/adr/0011), and
a restart forgetting the count only gives an attacker a few more tries. Several
processes would need the count in the database.
"""

import math
import threading
import time
from collections import deque
from collections.abc import Callable


class AttemptLimiter:
    def __init__(
        self,
        *,
        max_failures: int,
        window_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._max = max_failures
        self._window = window_seconds
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str, now: float) -> deque[float]:
        failures = self._failures.get(key, deque())
        while failures and now - failures[0] >= self._window:
            failures.popleft()
        return failures

    def _wait(self, failures: deque[float], now: float) -> int | None:
        if len(failures) < self._max:
            return None
        return max(1, math.ceil(self._window - (now - failures[0])))

    def retry_after(self, key: str) -> int | None:
        """Seconds to wait before `key` may try again, or `None` when it may now."""
        with self._lock:
            now = self._clock()
            return self._wait(self._recent(key, now), now)

    def record(self, key: str) -> None:
        with self._lock:
            now = self._clock()
            self._failures[key] = self._recent(key, now)
            self._failures[key].append(now)

    def take(self, key: str) -> int | None:
        """Record an attempt if `key` is under the limit, else return the seconds to wait.

        Checking and recording under one lock: with `retry_after` then `record`,
        concurrent requests (sync routes run in a thread pool) could all pass the
        check before any of them is recorded.
        """
        with self._lock:
            now = self._clock()
            failures = self._recent(key, now)
            wait = self._wait(failures, now)
            if wait is None:
                failures.append(now)
                self._failures[key] = failures
            return wait

    def clear(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)


class AuthLimits:
    """The three windows the session routes use, built once per app.

    Per e-mail, a password guesser is stopped on one account. Per IP, one
    machine is stopped on many. The IP windows are generous because the deploy
    may put every teacher behind the proxy's address (see docs/adr/0021).
    """

    def __init__(self) -> None:
        self.login_by_email = AttemptLimiter(max_failures=10, window_seconds=15 * 60)
        self.login_by_ip = AttemptLimiter(max_failures=100, window_seconds=15 * 60)
        self.signup_by_ip = AttemptLimiter(max_failures=20, window_seconds=60 * 60)
