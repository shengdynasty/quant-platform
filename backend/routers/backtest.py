import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from models.database import get_db, BacktestRun
from models.schemas import BacktestRequest
from services import backtest_engine
from services.data_service import get_macro_data

router = APIRouter(prefix="/backtest", tags=["backtest"])


def _get_risk_free_rate(db: Session) -> float:
    data = get_macro_data("FEDFUNDS", "2020-01-01", db)
    if data:
        return float(data[-1]["value"]) / 100
    return 0.05


@router.post("/run")
def run_backtest(req: BacktestRequest, db: Session = Depends(get_db)):
    try:
        rfr = _get_risk_free_rate(db)
        result = backtest_engine.run_backtest(
            tickers=req.tickers,
            start_date=req.start_date,
            end_date=req.end_date,
            strategy_type=req.strategy_type,
            parameters=req.parameters,
            initial_capital=req.initial_capital,
            position_size=req.position_size,
            slippage_bps=req.slippage_bps,
            commission_per_trade=req.commission_per_trade,
            db=db,
            risk_free_rate=rfr,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    metrics = result["metrics"]
    run = BacktestRun(
        strategy_name=req.strategy_type,
        tickers=",".join(req.tickers),
        start_date=req.start_date,
        end_date=req.end_date,
        params_json=json.dumps(req.parameters),
        results_json=json.dumps(metrics),
        sharpe_ratio=metrics.get("sharpe_ratio"),
        cagr=metrics.get("cagr"),
        max_drawdown=metrics.get("max_drawdown"),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    return {
        "run_id": run.id,
        "strategy_name": req.strategy_type,
        "tickers": req.tickers,
        "start_date": req.start_date,
        "end_date": req.end_date,
        **result,
    }


@router.get("/history")
def get_history(limit: int = 20, db: Session = Depends(get_db)):
    runs = db.query(BacktestRun).order_by(BacktestRun.timestamp.desc()).limit(limit).all()
    return [
        {
            "id": r.id,
            "timestamp": str(r.timestamp),
            "strategy_name": r.strategy_name,
            "tickers": r.tickers,
            "sharpe_ratio": r.sharpe_ratio,
            "cagr": r.cagr,
            "max_drawdown": r.max_drawdown,
        }
        for r in runs
    ]


@router.get("/{run_id}")
def get_run(run_id: int, db: Session = Depends(get_db)):
    run = db.query(BacktestRun).filter(BacktestRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Backtest run not found")
    return {
        "id": run.id,
        "timestamp": str(run.timestamp),
        "strategy_name": run.strategy_name,
        "tickers": run.tickers,
        "start_date": run.start_date,
        "end_date": run.end_date,
        "params": json.loads(run.params_json or "{}"),
        "metrics": json.loads(run.results_json or "{}"),
    }
