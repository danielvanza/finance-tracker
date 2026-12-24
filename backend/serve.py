"""Production entry: the API under /api and the built UI at /, on one port.

`uvicorn serve:app` with FRONTEND_DIST pointing at frontend/dist. The app has no sign-in of its own:
bind it to loopback and put something in front that signs people in (docs/adr/0001-safety-rules.md, rule 1).
The files under /assets have their hash in the name: they are sent compressed and a browser keeps them for a year.
"""

import os
from pathlib import Path

from fastapi import FastAPI, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.types import Scope

from main import app as api


class _BuiltFiles(StaticFiles):
    def file_response(
        self, full_path: str | os.PathLike[str], stat_result: os.stat_result, scope: Scope, status_code: int = 200
    ) -> Response:
        response = super().file_response(full_path, stat_result, scope, status_code)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


dist = Path(os.environ["FRONTEND_DIST"]).resolve()

# safety: no sign-in here, the service listens on loopback only (docs/adr/0001-safety-rules.md, rule 1)
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", api)
app.mount("/assets", GZipMiddleware(_BuiltFiles(directory=dist / "assets")))


@app.get("/{rest:path}", include_in_schema=False)
def spa(rest: str):
    candidate = (dist / rest).resolve()
    if rest and candidate.is_relative_to(dist) and candidate.is_file():
        return FileResponse(candidate)
    return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
