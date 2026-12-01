import logging
import secrets

from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("app.errors")

COVER_HOSTS = (
    "https://*.scdn.co",
    "https://*.spotifycdn.com",
    "https://*.dzcdn.net",
    "https://*.mzstatic.com",
    "https://*.ytimg.com",
    "https://*.googleusercontent.com",
    "https://*.ggpht.com",
    "https://*.sndcdn.com",
    "https://resources.tidal.com",
)
PLAYER_HOSTS = (
    "https://open.spotify.com",
    "https://www.youtube-nocookie.com",
    "https://widget.deezer.com",
    "https://embed.music.apple.com",
    "https://w.soundcloud.com",
    "https://embed.tidal.com",
)


def _csp(img_src: str, frame_src: str) -> str:
    directives = {
        "default-src": "'self'",
        "script-src": "'self'",
        "style-src": "'self'",
        "img-src": img_src,
        "font-src": "'self'",
        "connect-src": "'self'",
        "worker-src": "'self' blob:",
        "frame-src": frame_src,
        "media-src": "'self'",
        "manifest-src": "'self'",
        "object-src": "'none'",
        "base-uri": "'none'",
        "form-action": "'self'",
        "frame-ancestors": "'none'",
    }
    return "; ".join(f"{name} {value}" for name, value in directives.items())


PUBLIC_CSP = _csp("'self' data: blob: " + " ".join(COVER_HOSTS), " ".join(PLAYER_HOSTS))
ADMIN_CSP = _csp("'self' data: " + " ".join(COVER_HOSTS), "'none'")

BASE_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "x-robots-tag": "noindex, nofollow",
}


class RequestIdMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        rid = secrets.token_hex(8)
        scope.setdefault("state", {})["request_id"] = rid

        async def send_with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["x-request-id"] = rid
            await send(message)

        await self.app(scope, receive, send_with_id)


class UnhandledErrorMiddleware:
    """Turns unexpected exceptions into a generic 500 inside the header middlewares.

    Starlette's own server-error handler runs outside every user middleware, so its
    responses would miss the request id and the security headers.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def send_tracking(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, send_tracking)
        except Exception:
            rid = scope.get("state", {}).get("request_id", "-")
            logger.exception("unhandled error request_id=%s path=%s", rid, scope["path"])
            if started:
                raise
            response = JSONResponse({"error": "internal_error", "request_id": rid}, status_code=500)
            await response(scope, receive, send)


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp, *, admin_prefix: str, hsts: bool) -> None:
        self.app = app
        self.admin_prefix = admin_prefix
        self.hsts = hsts

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers_to_set = self._headers_for(scope["path"])

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in headers_to_set.items():
                    if name == "cache-control" and name in headers:
                        continue
                    headers[name] = value
            await send(message)

        await self.app(scope, receive, send_with_headers)

    def _headers_for(self, path: str) -> dict[str, str]:
        is_admin = path == self.admin_prefix or path.startswith(f"{self.admin_prefix}/")
        is_api = path.startswith("/api/") or (is_admin and "/api/" in path)
        is_asset = "/assets/" in path and not is_api
        headers = dict(BASE_HEADERS)
        headers["content-security-policy"] = ADMIN_CSP if is_admin else PUBLIC_CSP
        private = is_admin or is_api or path in {"/join", "/edit"}
        headers["referrer-policy"] = "no-referrer" if private else "strict-origin"
        if is_asset:
            headers["cache-control"] = "public, max-age=31536000, immutable"
        elif is_api or is_admin:
            headers["cache-control"] = "no-store"
        else:
            headers["cache-control"] = "no-cache"
        if self.hsts:
            headers["strict-transport-security"] = "max-age=63072000; includeSubDomains"
        return headers
