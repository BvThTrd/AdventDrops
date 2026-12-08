from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

NOT_FOUND_HTML = (
    b'<!doctype html><html lang="en"><head><meta charset="utf-8">'
    b'<meta name="robots" content="noindex"><title>Not found</title></head>'
    b"<body><p>Not found.</p></body></html>"
)


class AppError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str = "",
        *,
        headers: dict[str, str] | None = None,
        extra: dict[str, object] | None = None,
    ) -> None:
        super().__init__(code)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.headers = headers
        self.extra = extra or {}


def request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "-")


def not_found_response() -> Response:
    return Response(NOT_FOUND_HTML, status_code=404, media_type="text/html")


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError) -> Response:
        body: dict[str, object] = {
            "error": exc.code,
            "message": exc.message,
            "request_id": request_id(request),
            **exc.extra,
        }
        return JSONResponse(body, status_code=exc.status_code, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def _validation_error(request: Request, exc: RequestValidationError) -> Response:
        fields = sorted({".".join(str(part) for part in err["loc"][1:]) for err in exc.errors()})
        body = {"error": "invalid_request", "fields": fields, "request_id": request_id(request)}
        return JSONResponse(body, status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(request: Request, exc: StarletteHTTPException) -> Response:
        if exc.status_code == 404:
            return not_found_response()
        body = {"error": "http_error", "request_id": request_id(request)}
        return JSONResponse(body, status_code=exc.status_code, headers=exc.headers)
