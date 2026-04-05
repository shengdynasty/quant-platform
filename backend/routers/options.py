from fastapi import APIRouter
from models.schemas import OptionsPriceRequest, OptionsPriceResponse, OptionsPayoffRequest
from services import options_service

router = APIRouter(prefix="/options", tags=["options"])


@router.post("/price")
def price_option(req: OptionsPriceRequest):
    result = options_service.black_scholes(
        spot=req.spot,
        strike=req.strike,
        days_to_expiry=req.days_to_expiry,
        risk_free_rate=req.risk_free_rate,
        implied_vol=req.implied_vol,
        option_type=req.option_type,
    )
    return result


@router.post("/payoff")
def payoff(req: OptionsPayoffRequest):
    points = options_service.payoff_diagram(
        strategy=req.strategy,
        spot=req.spot,
        strike=req.strike,
        days_to_expiry=req.days_to_expiry,
        risk_free_rate=req.risk_free_rate,
        implied_vol=req.implied_vol,
        strike2=req.strike2,
        strike3=req.strike3,
        strike4=req.strike4,
        premium_paid=req.premium_paid,
    )
    return {"strategy": req.strategy, "points": points}
