from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core import errors
from app.core.config import Settings
from app.routers.allocation import router as allocation_router
from app.routers.assistant import router as assistant_router
from app.routers.buddy import buddy_router, link_router
from app.routers.demo import router as demo_router
from app.routers.health import router as health_router
from app.routers.intake import router as intake_router
from app.routers.portal import router as portal_router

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


errors.install(app)
app.include_router(health_router)
app.include_router(portal_router)
app.include_router(link_router)
app.include_router(buddy_router)
app.include_router(assistant_router)
app.include_router(allocation_router)
app.include_router(intake_router)
app.include_router(demo_router)
