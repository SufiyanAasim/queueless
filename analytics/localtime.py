"""Clock of the organisation, shared by every analytics step.

Event timestamps are UTC epoch milliseconds. Hours and weekdays only make sense
on the local clock, and they must match backend/src/utils/localTime.js. Pakistan
has no daylight saving time, so a fixed offset is exact.
"""
from __future__ import annotations
from datetime import datetime, timedelta, timezone

import pandas as pd

LOCAL_TZ = timezone(timedelta(hours=5), "PKT")


def to_epoch_ms(local: datetime) -> int:
    """Epoch milliseconds of a naive local wall-clock time."""
    return int(local.replace(tzinfo=LOCAL_TZ).timestamp() * 1000)


def to_utc_iso(local: datetime) -> str:
    """The same moment in the format the backend writes (UTC, ending in Z)."""
    utc = local.replace(tzinfo=LOCAL_TZ).astimezone(timezone.utc)
    return utc.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def local_datetimes(epoch_ms: pd.Series) -> pd.Series:
    """Naive local datetimes for a column of epoch milliseconds."""
    return (pd.to_datetime(pd.to_numeric(epoch_ms, errors="coerce"), unit="ms", utc=True)
            .dt.tz_convert(LOCAL_TZ).dt.tz_localize(None))
