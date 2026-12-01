from fastapi import Request

from app.errors import AppError

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


async def require_same_origin(request: Request) -> None:
    if request.method not in UNSAFE_METHODS:
        return
    if request.headers.get("origin") != request.app.state.settings.public_base_url:
        raise AppError(403, "bad_origin", "Cross-site request refused.")
