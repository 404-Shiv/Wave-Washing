from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.app.api import (
    categories,
    datasets,
    health,
    integrations,
    models,
    rag_corpus,
    red_team,
    reports,
    security,
    settings as settings_api,
    targets,
)
from backend.app.core.config import get_settings
from backend.app.database import session as db_session
from backend.app.security_engine.attack_generator.dataset_loader import seed_builtin_test_cases


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db_session.init_db()
    db = db_session.SessionLocal()
    try:
        seed_builtin_test_cases(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    cfg = get_settings()
    app = FastAPI(
        title=f"{cfg.app_name} API",
        description="Local-first AI Security Testing & Vulnerability Assessment Laboratory",
        version=cfg.app_version,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.exception_handler(Exception)
    async def safe_exception_handler(_request: Request, _exc: Exception):
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal server error occurred."},
        )

    app.include_router(health.router)
    app.include_router(models.router)
    app.include_router(targets.router)
    app.include_router(categories.router)
    app.include_router(security.router)
    app.include_router(datasets.router)
    app.include_router(rag_corpus.router)
    app.include_router(red_team.router)
    app.include_router(reports.router)
    app.include_router(integrations.router)
    app.include_router(settings_api.router)

    # Single-command product mode: serve built frontend/dist directly if present
    dist_dir = (cfg.project_root / "frontend" / "dist").resolve()
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            if full_path.startswith("api/"):
                return JSONResponse(status_code=404, content={"detail": "Not found"})
            candidate = (dist_dir / full_path).resolve()
            if full_path and candidate.is_file():
                try:
                    candidate.relative_to(dist_dir)
                    return FileResponse(str(candidate))
                except ValueError:
                    pass
            return FileResponse(str(dist_dir / "index.html"))

    return app


app = create_app()
