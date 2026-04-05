import os
from datetime import datetime
from sqlalchemy import (
    create_engine, Column, Integer, Float, String, Text, DateTime,
    UniqueConstraint, func
)
from sqlalchemy.orm import declarative_base, sessionmaker

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "..", "..", "data")
os.makedirs(DATA_DIR, exist_ok=True)

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{os.path.join(DATA_DIR, 'quant.db')}")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    echo=False,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class PriceData(Base):
    __tablename__ = "price_data"
    id = Column(Integer, primary_key=True, index=True)
    ticker = Column(String, index=True, nullable=False)
    date = Column(String, index=True, nullable=False)
    open = Column(Float)
    high = Column(Float)
    low = Column(Float)
    close = Column(Float)
    volume = Column(Float)
    fetched_at = Column(DateTime, default=datetime.utcnow)
    __table_args__ = (UniqueConstraint("ticker", "date", name="_ticker_date_uc"),)


class MacroData(Base):
    __tablename__ = "macro_data"
    id = Column(Integer, primary_key=True, index=True)
    series = Column(String, index=True, nullable=False)
    date = Column(String, index=True, nullable=False)
    value = Column(Float)
    fetched_at = Column(DateTime, default=datetime.utcnow)
    __table_args__ = (UniqueConstraint("series", "date", name="_series_date_uc"),)


class BacktestRun(Base):
    __tablename__ = "backtest_runs"
    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    strategy_name = Column(String)
    tickers = Column(String)
    start_date = Column(String)
    end_date = Column(String)
    params_json = Column(Text)
    results_json = Column(Text)
    sharpe_ratio = Column(Float)
    cagr = Column(Float)
    max_drawdown = Column(Float)


class FactorData(Base):
    __tablename__ = "factor_data"
    id = Column(Integer, primary_key=True, index=True)
    date = Column(String, unique=True, index=True, nullable=False)
    mkt_rf = Column(Float)
    smb = Column(Float)
    hml = Column(Float)
    rf = Column(Float)
    umd = Column(Float, nullable=True)


class ResearchNote(Base):
    __tablename__ = "research_notes"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    body = Column(Text, default="")
    tags = Column(String, default="")
    timestamp = Column(DateTime, default=datetime.utcnow)
    linked_analysis_id = Column(Integer, nullable=True)
    linked_analysis_type = Column(String, nullable=True)


def create_tables():
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
