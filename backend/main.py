from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.deps import require_authenticated
from app.api.routes_auth import router as auth_router
from app.api.routes_dashboard import router as dashboard_router
from app.api.routes_matches import router as matches_router
from app.api.routes_imports import router as imports_router
from app.api.routes_league_settings import router as league_settings_router
from app.api.routes_admin_access import router as admin_access_router
from app.api.routes_players import router as players_router
from app.api.routes_predictions import router as predictions_router
from app.api.routes_reports import router as reports_router
from app.api.routes_teams import router as teams_router
from app.api.routes_tournaments import router as tournaments_router
from app.api.routes_venues import router as venues_router
from app.data.mpt20_seed import seed_mpt20_local_data
from app.data.store import store
from app.core.config import settings
from app.services.schema_validation_service import schema_validation_service

app = FastAPI()
# app = FastAPI(
#     title=settings.app_name,
#     version="1.0.0",
#     description="StatStrike Match Intelligence Engine backend API",
# )
@app.get("/")
def root():
    return {
        "message": "DashAnalysis API is running",
        "docs": "/docs"
    }
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_origin_regex=settings.allowed_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RuntimeError)
async def runtime_error_handler(_request: Request, exc: RuntimeError):
    message = str(exc)
    status_code = 400 if any(token in message.lower() for token in ("duplicate", "unique", "violates", "null value", "foreign key")) else 502
    return JSONResponse(status_code=status_code, content={"detail": message})


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
    }


@app.on_event("startup")
def validate_runtime_schema():
    schema_validation_service.validate()


@app.on_event("startup")
def seed_local_mpt20_data():
    seed_mpt20_local_data(store)


auth_dependencies = [Depends(require_authenticated)]

app.include_router(auth_router, prefix="/auth", tags=["Auth"])
app.include_router(tournaments_router, prefix="/tournaments", tags=["Tournaments"], dependencies=auth_dependencies)
app.include_router(teams_router, prefix="/teams", tags=["Teams"], dependencies=auth_dependencies)
app.include_router(venues_router, prefix="/venues", tags=["Venues"], dependencies=auth_dependencies)
app.include_router(players_router, prefix="/players", tags=["Players"], dependencies=auth_dependencies)
app.include_router(matches_router, prefix="/matches", tags=["Matches"], dependencies=auth_dependencies)
app.include_router(imports_router, prefix="/imports", tags=["Imports"], dependencies=auth_dependencies)
app.include_router(league_settings_router, prefix="/league-settings", tags=["League Settings"], dependencies=auth_dependencies)
app.include_router(admin_access_router, prefix="/admin", tags=["Admin Access"], dependencies=auth_dependencies)
app.include_router(dashboard_router, prefix="/analytics", tags=["Analytics"], dependencies=auth_dependencies)
app.include_router(predictions_router, prefix="/prediction", tags=["Prediction"], dependencies=auth_dependencies)
app.include_router(reports_router, prefix="/reports", tags=["Reports"], dependencies=auth_dependencies)
