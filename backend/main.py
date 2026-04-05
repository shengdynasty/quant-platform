import os
from contextlib import asynccontextmanager
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from models.database import create_tables
from routers import data, backtest, factors, options, portfolio, ai, notebook
from scheduler import start_scheduler, stop_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(
    title="Quant Research Platform",
    description="Local Bloomberg Terminal — backtesting, factors, options, portfolio optimization, AI analyst",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                   "http://localhost:5174", "http://127.0.0.1:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(data.router)
app.include_router(backtest.router)
app.include_router(factors.router)
app.include_router(options.router)
app.include_router(portfolio.router)
app.include_router(ai.router)
app.include_router(notebook.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "quant-platform"}
