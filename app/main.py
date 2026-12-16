from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import Base, engine
from app import models
from app.routers import auth, employees, shifts, availability, schedules, stats

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield

app = FastAPI(title=settings.app_name, version="1.0.0",
              description="ShiftFlow backend: employee and shift management, availability, validation and schedule optimization.",
              lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins,
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
app.include_router(auth.router)
app.include_router(employees.router)
app.include_router(shifts.router)
app.include_router(availability.router)
app.include_router(schedules.router)
app.include_router(stats.router)

@app.get("/health", tags=["system"])
def health():
    return {"status": "ok", "service": "shiftflow-api"}
