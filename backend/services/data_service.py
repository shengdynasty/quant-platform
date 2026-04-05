import os
import requests
import yfinance as yf
import pandas as pd
from datetime import datetime, timedelta
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func

from models.database import PriceData, MacroData

FRED_API_KEY = os.getenv("FRED_API_KEY", "")
FRED_BASE = "https://api.stlouisfed.org/fred/series/observations"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _is_cache_fresh(db: Session, ticker: str, hours: int = 24) -> bool:
    latest = db.query(func.max(PriceData.fetched_at)).filter(
        PriceData.ticker == ticker
    ).scalar()
    if latest is None:
        return False
    return datetime.utcnow() - latest < timedelta(hours=hours)


def _rows_to_list(rows) -> List[dict]:
    return [
        {
            "date": r.date,
            "open": r.open,
            "high": r.high,
            "low": r.low,
            "close": r.close,
            "volume": r.volume,
        }
        for r in rows
    ]


def _normalize_yf_df(df: pd.DataFrame) -> pd.DataFrame:
    """Flatten MultiIndex columns and lowercase."""
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = [col[0] for col in df.columns]
    df.columns = [c.lower().replace(" ", "_") for c in df.columns]
    # adj_close → close when present alongside close
    if "adj_close" in df.columns and "close" not in df.columns:
        df.rename(columns={"adj_close": "close"}, inplace=True)
    return df


# ── Price Data ────────────────────────────────────────────────────────────────

def get_price_data(ticker: str, start: str, end: str, db: Session) -> List[dict]:
    ticker = ticker.upper().strip()

    if _is_cache_fresh(db, ticker):
        rows = (
            db.query(PriceData)
            .filter(PriceData.ticker == ticker, PriceData.date >= start, PriceData.date <= end)
            .order_by(PriceData.date)
            .all()
        )
        if rows:
            return _rows_to_list(rows)

    return _fetch_and_cache(ticker, start, end, db)


def _fetch_and_cache(ticker: str, start: str, end: str, db: Session) -> List[dict]:
    try:
        df = yf.download(ticker, start=start, end=end, auto_adjust=True, progress=False)
        if df.empty:
            # Fallback to whatever is cached
            rows = (
                db.query(PriceData)
                .filter(PriceData.ticker == ticker, PriceData.date >= start, PriceData.date <= end)
                .order_by(PriceData.date)
                .all()
            )
            return _rows_to_list(rows)

        df = _normalize_yf_df(df)
        now = datetime.utcnow()

        for date_idx, row in df.iterrows():
            date_str = str(date_idx.date())
            existing = (
                db.query(PriceData)
                .filter(PriceData.ticker == ticker, PriceData.date == date_str)
                .first()
            )
            values = dict(
                open=float(row.get("open", 0) or 0),
                high=float(row.get("high", 0) or 0),
                low=float(row.get("low", 0) or 0),
                close=float(row.get("close", 0) or 0),
                volume=float(row.get("volume", 0) or 0),
                fetched_at=now,
            )
            if existing:
                for k, v in values.items():
                    setattr(existing, k, v)
            else:
                db.add(PriceData(ticker=ticker, date=date_str, **values))

        db.commit()

    except Exception:
        pass  # Return whatever is in cache

    rows = (
        db.query(PriceData)
        .filter(PriceData.ticker == ticker, PriceData.date >= start, PriceData.date <= end)
        .order_by(PriceData.date)
        .all()
    )
    return _rows_to_list(rows)


def get_cached_tickers(db: Session) -> List[str]:
    results = db.query(PriceData.ticker).distinct().all()
    return sorted([r[0] for r in results])


def refresh_stale_tickers(db: Session):
    """Called by the scheduler to refresh data older than 24h."""
    tickers = get_cached_tickers(db)
    end = datetime.now().strftime("%Y-%m-%d")
    for ticker in tickers:
        if not _is_cache_fresh(db, ticker):
            earliest = db.query(func.min(PriceData.date)).filter(
                PriceData.ticker == ticker
            ).scalar()
            if earliest:
                _fetch_and_cache(ticker, earliest, end, db)


# ── Macro Data ────────────────────────────────────────────────────────────────

MACRO_NAMES = {
    "GDP": "GDP (Billions USD)",
    "CPIAUCSL": "CPI (All Urban Consumers)",
    "FEDFUNDS": "Federal Funds Rate (%)",
    "UNRATE": "Unemployment Rate (%)",
}


def get_macro_data(series: str, start: str, db: Session) -> List[dict]:
    series = series.upper().strip()

    # Check cache freshness
    latest_fetch = db.query(func.max(MacroData.fetched_at)).filter(
        MacroData.series == series
    ).scalar()
    cache_fresh = latest_fetch and (datetime.utcnow() - latest_fetch < timedelta(hours=24))

    if cache_fresh:
        rows = (
            db.query(MacroData)
            .filter(MacroData.series == series, MacroData.date >= start)
            .order_by(MacroData.date)
            .all()
        )
        if rows:
            return [{"date": r.date, "value": r.value} for r in rows]

    return _fetch_fred(series, start, db)


def _fetch_fred(series: str, start: str, db: Session) -> List[dict]:
    if not FRED_API_KEY or FRED_API_KEY == "your_key_here":
        # Return cached data even if stale
        rows = (
            db.query(MacroData)
            .filter(MacroData.series == series, MacroData.date >= start)
            .order_by(MacroData.date)
            .all()
        )
        return [{"date": r.date, "value": r.value} for r in rows]

    try:
        resp = requests.get(
            FRED_BASE,
            params={
                "series_id": series,
                "api_key": FRED_API_KEY,
                "file_type": "json",
                "observation_start": start,
                "sort_order": "asc",
            },
            timeout=15,
        )
        resp.raise_for_status()
        observations = resp.json().get("observations", [])
        now = datetime.utcnow()

        for obs in observations:
            if obs["value"] == ".":
                continue
            date_str = obs["date"]
            value = float(obs["value"])
            existing = (
                db.query(MacroData)
                .filter(MacroData.series == series, MacroData.date == date_str)
                .first()
            )
            if existing:
                existing.value = value
                existing.fetched_at = now
            else:
                db.add(MacroData(series=series, date=date_str, value=value, fetched_at=now))

        db.commit()

    except Exception:
        pass

    rows = (
        db.query(MacroData)
        .filter(MacroData.series == series, MacroData.date >= start)
        .order_by(MacroData.date)
        .all()
    )
    return [{"date": r.date, "value": r.value} for r in rows]


def get_latest_macro_snapshot(db: Session) -> dict:
    """Get the most recent value for each key macro series."""
    snapshot = {}
    for series in ["FEDFUNDS", "CPIAUCSL", "UNRATE", "GDP"]:
        row = (
            db.query(MacroData)
            .filter(MacroData.series == series)
            .order_by(MacroData.date.desc())
            .first()
        )
        if row:
            snapshot[series] = {"date": row.date, "value": row.value, "label": MACRO_NAMES.get(series, series)}
        else:
            snapshot[series] = None
    return snapshot
