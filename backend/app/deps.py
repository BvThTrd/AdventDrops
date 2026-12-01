from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Keys, Settings
from app.db import get_db
from app.resolver.service import Resolver


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_keys(request: Request) -> Keys:
    return request.app.state.keys


def get_resolver(request: Request) -> Resolver:
    return request.app.state.resolver


Db = Annotated[AsyncSession, Depends(get_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
KeysDep = Annotated[Keys, Depends(get_keys)]
ResolverDep = Annotated[Resolver, Depends(get_resolver)]
