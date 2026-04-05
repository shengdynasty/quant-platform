from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List

from models.database import get_db
from services import data_service

router = APIRouter(prefix="/data", tags=["data"])


@router.get("/price")
def get_price(
    ticker: str = Query(..., description="Ticker symbol, e.g. AAPL"),
    start: str = Query(..., description="Start date YYYY-MM-DD"),
    end: str = Query(..., description="End date YYYY-MM-DD"),
    db: Session = Depends(get_db),
):
    data = data_service.get_price_data(ticker, start, end, db)
    if not data:
        raise HTTPException(status_code=404, detail=f"No price data found for {ticker}")
    return {"ticker": ticker.upper(), "data": data}


@router.get("/macro")
def get_macro(
    series: str = Query(..., description="FRED series ID, e.g. CPIAUCSL"),
    start: str = Query("2015-01-01", description="Start date YYYY-MM-DD"),
    db: Session = Depends(get_db),
):
    data = data_service.get_macro_data(series, start, db)
    return {"series": series.upper(), "data": data}


@router.get("/tickers")
def get_tickers(db: Session = Depends(get_db)):
    tickers = data_service.get_cached_tickers(db)
    return {"tickers": tickers, "count": len(tickers)}


@router.get("/macro/snapshot")
def get_macro_snapshot(db: Session = Depends(get_db)):
    snapshot = data_service.get_latest_macro_snapshot(db)
    return snapshot
