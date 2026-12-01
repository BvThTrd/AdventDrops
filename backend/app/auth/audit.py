import logging

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.client_ip import client_ip
from app.models import AuthEvent

logger = logging.getLogger("app.security")


def user_agent(request: Request) -> str | None:
    return request.headers.get("user-agent", "")[:300] or None


def record(db: AsyncSession, request: Request, kind: str, detail: str = "") -> None:
    ip = client_ip(request)
    db.add(AuthEvent(kind=kind, ip=ip, user_agent=user_agent(request), detail=detail[:200]))
    if kind.endswith("_failed"):
        # Stable format so fail2ban or CrowdSec can ban at the firewall.
        logger.warning("auth_failed kind=%s ip=%s", kind, ip)
