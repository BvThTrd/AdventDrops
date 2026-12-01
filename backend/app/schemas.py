from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.auth.pow import MAX_DIFFICULTY

HEX64 = r"^[0-9a-f]{64}$"


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PowSolution(RequestModel):
    algorithm: Literal["SHA-256"]
    challenge: str = Field(pattern=HEX64)
    number: int = Field(ge=0, le=MAX_DIFFICULTY)
    salt: str = Field(min_length=8, max_length=200)
    signature: str = Field(pattern=HEX64)


class PowChallengeOut(BaseModel):
    algorithm: str
    challenge: str
    maxnumber: int
    salt: str
    signature: str


class JoinIn(RequestModel):
    code: str = Field(min_length=1, max_length=64)
    pow: PowSolution


class SessionOut(BaseModel):
    active: bool
    can_create: bool = False
    uses_left: int = 0


class EditExchangeIn(RequestModel):
    token: str = Field(min_length=1, max_length=64)
    pow: PowSolution


class EditExchangeOut(BaseModel):
    calendar_id: int
