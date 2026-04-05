from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session

from models.database import get_db
from models.schemas import FactorAnalysisRequest
from services import factor_service

router = APIRouter(prefix="/factors", tags=["factors"])


@router.post("/analyze")
def analyze_factors(req: FactorAnalysisRequest, db: Session = Depends(get_db)):
    try:
        result = factor_service.analyze_portfolio(
            holdings=[{"ticker": h.ticker, "weight": h.weight} for h in req.holdings],
            start_date=req.start_date,
            end_date=req.end_date,
            db=db,
        )
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/data")
def get_factor_data(db: Session = Depends(get_db)):
    df = factor_service.get_factor_data(db)
    if df.empty:
        return {"data": [], "message": "No factor data cached. Refresh to download."}
    # Return last 252 trading days
    df_recent = df.tail(252).reset_index()
    df_recent.columns = [str(c) for c in df_recent.columns]
    records = df_recent.to_dict(orient="records")
    return {"data": records}


@router.post("/refresh")
def refresh_factors(background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    background_tasks.add_task(factor_service.refresh_factor_data, db)
    return {"message": "Factor data refresh started in background."}
