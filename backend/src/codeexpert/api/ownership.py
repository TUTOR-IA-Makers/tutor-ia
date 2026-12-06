"""Whose question it is, whether it was deleted, and how many a teacher started in the last day.

The owner is the teacher id written into `draft.json` when the question is
created. Questions from before sessions existed have none and stay visible to
every teacher, so nothing already generated disappears (docs/adr/0021).

Deleting a question hides it rather than removing it: `deleted_at` is written
into the same `draft.json`, and from then on no teacher sees it. The run stays,
so it still counts towards the daily limit; removing it would let a teacher
delete and generate again past the quota.
"""

import json
import math
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta

from codeexpert.store import RunListing
from codeexpert.workspace import DRAFT

OWNER_KEY = "owner"
DELETED_KEY = "deleted_at"
GENERATION_WINDOW = timedelta(hours=24)
_RUN_ID_STAMP = "%Y%m%dT%H%M%SZ"


def owner_of(draft: dict) -> str | None:
    owner = draft.get(OWNER_KEY)
    return owner if isinstance(owner, str) and owner else None


def is_deleted(draft: dict) -> bool:
    return bool(draft.get(DELETED_KEY))


def visible_to(draft: dict, teacher_id: str) -> bool:
    if is_deleted(draft):
        return False
    owner = owner_of(draft)
    return owner is None or owner == teacher_id


def listing_visible_to(listing: RunListing, teacher_id: str) -> bool:
    raw = listing.artifacts.get(DRAFT)
    if raw is None:
        return False
    try:
        return visible_to(json.loads(raw), teacher_id)
    except (ValueError, AttributeError):
        return False


def started_at(run_id: str) -> datetime | None:
    """The run id starts with its creation time (`workspace.new_run_id`)."""
    try:
        return datetime.strptime(run_id.split("-", 1)[0], _RUN_ID_STAMP).replace(tzinfo=UTC)
    except ValueError:
        return None


def generation_retry_after(
    listings: Iterable[RunListing],
    teacher_id: str,
    limit: int,
    now: datetime,
    requested: int = 1,
) -> int | None:
    """Seconds until the teacher may start `requested` generations, or `None` when they may now.

    A rolling 24 hours rather than a calendar day: a day that resets at midnight
    UTC resets at 21h in Brasília, which no teacher would expect.

    A batch is all or nothing, so it waits until there is room for all of it.
    `requested` must not exceed `limit`: such a batch never fits, and the caller
    refuses it before asking.
    """
    if not 1 <= requested <= limit:
        raise ValueError(f"requested must be between 1 and {limit}, got {requested}.")
    since = now - GENERATION_WINDOW
    recent = sorted(
        stamp
        for listing in listings
        if DRAFT in listing.artifacts
        and _owned_by(listing.artifacts[DRAFT], teacher_id)
        and (stamp := started_at(listing.run_id)) is not None
        and stamp > since
    )
    if len(recent) + requested <= limit:
        return None
    # Generations leave the window oldest first; room for `requested` opens when
    # this one, the last that would still be in the way, leaves.
    blocking = recent[len(recent) + requested - limit - 1]
    return max(1, math.ceil((blocking + GENERATION_WINDOW - now).total_seconds()))


def _owned_by(raw: str, teacher_id: str) -> bool:
    try:
        return owner_of(json.loads(raw)) == teacher_id
    except (ValueError, AttributeError):
        return False
