import io
import zipfile
import requests
import numpy as np
import pandas as pd
import statsmodels.api as sm
from datetime import datetime, timedelta
from typing import List, Dict, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func

from models.database import FactorData
from services.data_service import get_price_data

FF_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_Factors_daily_CSV.zip"
MOM_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Momentum_Factor_daily_CSV.zip"


# ── Data Download & Parsing ───────────────────────────────────────────────────

def _parse_ff_csv(text: str) -> pd.DataFrame:
    """Parse Ken French CSV format: skip header lines, read date + 4 numeric columns."""
    rows = []
    for line in text.splitlines():
        parts = line.strip().split(",")
        if len(parts) >= 5 and parts[0].strip().isdigit() and len(parts[0].strip()) == 8:
            try:
                rows.append({
                    "date": parts[0].strip(),
                    "mkt_rf": float(parts[1]) / 100,
                    "smb": float(parts[2]) / 100,
                    "hml": float(parts[3]) / 100,
                    "rf": float(parts[4]) / 100,
                })
            except ValueError:
                continue
    return pd.DataFrame(rows)


def _parse_mom_csv(text: str) -> pd.DataFrame:
    """Parse momentum factor CSV."""
    rows = []
    for line in text.splitlines():
        parts = line.strip().split(",")
        if len(parts) >= 2 and parts[0].strip().isdigit() and len(parts[0].strip()) == 8:
            try:
                rows.append({"date": parts[0].strip(), "umd": float(parts[1]) / 100})
            except ValueError:
                continue
    return pd.DataFrame(rows)


def _download_zip_text(url: str, filename_hint: str) -> Optional[str]:
    try:
        resp = requests.get(url, timeout=30)
        resp.raise_for_status()
        with zipfile.ZipFile(io.BytesIO(resp.content)) as z:
            name = next((n for n in z.namelist() if n.endswith(".CSV") or n.endswith(".csv")), None)
            if name:
                return z.read(name).decode("latin-1")
    except Exception:
        pass
    return None


def refresh_factor_data(db: Session) -> bool:
    """Download and cache the latest FF factor data. Returns True on success."""
    ff_text = _download_zip_text(FF_URL, "FF3")
    if not ff_text:
        return False

    ff_df = _parse_ff_csv(ff_text)
    if ff_df.empty:
        return False

    # Try to add momentum
    mom_text = _download_zip_text(MOM_URL, "MOM")
    mom_df = _parse_mom_csv(mom_text) if mom_text else pd.DataFrame()
    mom_map = dict(zip(mom_df["date"], mom_df["umd"])) if not mom_df.empty else {}

    for _, row in ff_df.iterrows():
        existing = db.query(FactorData).filter(FactorData.date == row["date"]).first()
        umd = mom_map.get(row["date"])
        if existing:
            existing.mkt_rf = row["mkt_rf"]
            existing.smb = row["smb"]
            existing.hml = row["hml"]
            existing.rf = row["rf"]
            existing.umd = umd
        else:
            db.add(FactorData(
                date=row["date"],
                mkt_rf=row["mkt_rf"],
                smb=row["smb"],
                hml=row["hml"],
                rf=row["rf"],
                umd=umd,
            ))

    db.commit()
    return True


def get_factor_data(db: Session) -> pd.DataFrame:
    """Return cached factor data, refreshing if empty or stale (> 7 days)."""
    count = db.query(func.count(FactorData.id)).scalar()
    if count == 0:
        refresh_factor_data(db)

    rows = db.query(FactorData).order_by(FactorData.date).all()
    if not rows:
        return pd.DataFrame()

    data = [{
        "date": r.date,
        "Mkt-RF": r.mkt_rf,
        "SMB": r.smb,
        "HML": r.hml,
        "RF": r.rf,
        "UMD": r.umd,
    } for r in rows]

    df = pd.DataFrame(data)
    df.index = pd.to_datetime(df["date"], format="%Y%m%d")
    df = df.drop(columns=["date"])
    return df


# ── Factor Analysis ───────────────────────────────────────────────────────────

def _interpret_loadings(alpha: float, alpha_pvalue: float, loadings: List[Dict]) -> str:
    lines = []

    # Alpha interpretation
    alpha_pct = alpha * 100
    sig = "statistically significant" if alpha_pvalue < 0.05 else "not statistically significant"
    if alpha_pct > 0:
        lines.append(
            f"Alpha of {alpha_pct:.2f}%/yr is positive and {sig} (p={alpha_pvalue:.3f}). "
            "This suggests the portfolio generates returns beyond what systematic risk factors explain."
        )
    else:
        lines.append(
            f"Alpha of {alpha_pct:.2f}%/yr is negative and {sig} (p={alpha_pvalue:.3f}). "
            "The portfolio underperforms after adjusting for factor exposures."
        )

    for l in loadings:
        beta = l["beta"]
        sig_l = "significant" if l["pvalue"] < 0.05 else "not significant"
        if l["factor"] == "Mkt-RF":
            direction = "high-beta (amplifies market moves)" if beta > 1.1 else ("low-beta / defensive" if beta < 0.9 else "near-market-neutral")
            lines.append(f"Market beta of {beta:.2f} — portfolio is {direction} (t={l['tstat']:.2f}, {sig_l}).")
        elif l["factor"] == "SMB":
            tilt = "small-cap tilt" if beta > 0.1 else ("large-cap tilt" if beta < -0.1 else "size-neutral")
            lines.append(f"SMB beta of {beta:.2f} — {tilt} (t={l['tstat']:.2f}, {sig_l}).")
        elif l["factor"] == "HML":
            tilt = "value tilt" if beta > 0.1 else ("growth tilt" if beta < -0.1 else "blended value/growth")
            lines.append(f"HML beta of {beta:.2f} — {tilt} (t={l['tstat']:.2f}, {sig_l}).")
        elif l["factor"] == "UMD":
            tilt = "momentum tilt (outperforms in trending markets)" if beta > 0.1 else ("contrarian tilt" if beta < -0.1 else "momentum-neutral")
            lines.append(f"Momentum beta of {beta:.2f} — {tilt} (t={l['tstat']:.2f}, {sig_l}).")

    return " ".join(lines)


def analyze_portfolio(
    holdings: List[Dict],  # [{"ticker": str, "weight": float}]
    start_date: str,
    end_date: Optional[str],
    db: Session,
) -> Dict:
    end_date = end_date or datetime.now().strftime("%Y-%m-%d")

    # Build portfolio returns
    frames = {}
    for h in holdings:
        ticker = h["ticker"].upper()
        weight = float(h["weight"])
        data = get_price_data(ticker, start_date, end_date, db)
        if data:
            s = pd.Series({d["date"]: d["close"] for d in data}, dtype=float)
            frames[ticker] = (s, weight)

    if not frames:
        raise ValueError("No price data for any holding.")

    # Total weight normalisation
    total_w = sum(v[1] for v in frames.values())
    price_series = {t: s.pct_change().dropna() for t, (s, _) in frames.items()}

    all_dates = sorted(set.intersection(*[set(s.index) for s in price_series.values()]))
    if len(all_dates) < 30:
        raise ValueError("Insufficient overlapping data (need 30+ days).")

    port_ret = pd.Series(0.0, index=all_dates)
    for t, (_, w) in frames.items():
        aligned = price_series[t].reindex(all_dates)
        port_ret += aligned * (w / total_w)

    port_ret.index = pd.to_datetime(port_ret.index)

    # Get factor data
    factors = get_factor_data(db)
    if factors.empty:
        raise ValueError("Factor data not available. Check network connection.")

    # Align
    common = port_ret.index.intersection(factors.index)
    if len(common) < 30:
        raise ValueError("Insufficient overlap between portfolio dates and factor data.")

    Y = (port_ret.loc[common] - factors.loc[common, "RF"]).dropna()
    X_raw = factors.loc[Y.index, ["Mkt-RF", "SMB", "HML", "UMD"]].dropna()
    Y = Y.loc[X_raw.index]

    X = sm.add_constant(X_raw)
    model = sm.OLS(Y, X).fit()

    alpha_daily = model.params["const"]
    alpha_ann = alpha_daily * 252
    factors_used = ["Mkt-RF", "SMB", "HML", "UMD"]

    loadings = [
        {
            "factor": f,
            "beta": round(float(model.params.get(f, 0)), 4),
            "tstat": round(float(model.tvalues.get(f, 0)), 4),
            "pvalue": round(float(model.pvalues.get(f, 1)), 4),
        }
        for f in factors_used
        if f in model.params
    ]

    interpretation = _interpret_loadings(alpha_ann, float(model.pvalues["const"]), loadings)

    return {
        "alpha_annualized": round(float(alpha_ann), 4),
        "alpha_tstat": round(float(model.tvalues["const"]), 4),
        "alpha_pvalue": round(float(model.pvalues["const"]), 4),
        "r_squared": round(float(model.rsquared), 4),
        "adj_r_squared": round(float(model.rsquared_adj), 4),
        "loadings": loadings,
        "interpretation": interpretation,
    }
