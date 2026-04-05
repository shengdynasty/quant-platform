from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from models.database import get_db
from models.schemas import PortfolioOptimizeRequest
from services import portfolio_service

router = APIRouter(prefix="/portfolio", tags=["portfolio"])


@router.post("/optimize")
def optimize(req: PortfolioOptimizeRequest, db: Session = Depends(get_db)):
    from datetime import datetime
    end = req.end_date or datetime.now().strftime("%Y-%m-%d")
    try:
        result = portfolio_service.optimize_portfolio(
            tickers=req.tickers,
            start=req.start_date,
            end=end,
            db=db,
            risk_free_rate=req.risk_free_rate,
            max_weight=req.max_weight,
            min_weight=req.min_weight,
        )
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
