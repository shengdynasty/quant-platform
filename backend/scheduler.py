from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger

scheduler = AsyncIOScheduler()


def start_scheduler():
    from models.database import SessionLocal
    from services.data_service import refresh_stale_tickers
    from services.factor_service import refresh_factor_data

    async def _refresh_prices():
        db = SessionLocal()
        try:
            refresh_stale_tickers(db)
        finally:
            db.close()

    async def _refresh_factors():
        db = SessionLocal()
        try:
            refresh_factor_data(db)
        finally:
            db.close()

    scheduler.add_job(_refresh_prices, IntervalTrigger(hours=24), id="refresh_prices", replace_existing=True)
    scheduler.add_job(_refresh_factors, IntervalTrigger(days=7), id="refresh_factors", replace_existing=True)
    scheduler.start()


def stop_scheduler():
    if scheduler.running:
        scheduler.shutdown()
