"""The retention sweep runs for as long as the server does, not only when it starts (LGPD)."""

import asyncio

import pytest

from codeexpert.api import app as app_module


def _sweeps_until(count: int, purge) -> int:
    """Run the sweep loop with no wait between rounds until `purge` ran `count` times."""
    calls = 0

    def counting() -> None:
        nonlocal calls
        calls += 1
        purge()

    async def scenario() -> None:
        task = asyncio.create_task(app_module._sweep_retention(0))
        while calls < count:
            await asyncio.sleep(0.001)
        task.cancel()

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(app_module, "_purge_expired", counting)
        asyncio.run(asyncio.wait_for(scenario(), timeout=5))
    return calls


def test_the_sweep_repeats_instead_of_running_once() -> None:
    assert _sweeps_until(3, lambda: None) >= 3


def test_a_store_that_fails_does_not_stop_the_next_sweep(monkeypatch) -> None:
    def unreachable(settings):
        raise ConnectionError("database down")

    monkeypatch.setattr(app_module, "build_classroom_store", unreachable)

    # _purge_expired logs the failure and returns, so the loop goes on.
    app_module._purge_expired()
    assert _sweeps_until(2, app_module._purge_expired) >= 2
