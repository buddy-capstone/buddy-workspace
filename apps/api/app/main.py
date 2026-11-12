from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import Settings
from app.routers.health import router as health_router
from app.routers.work_profiles import router as work_profiles_router
from app.routers.agent import router as agent_router

settings = Settings()

app = FastAPI(
    title="BUDDY API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.api_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(health_router)
app.include_router(work_profiles_router)
app.include_router(agent_router)
