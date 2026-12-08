#!/usr/bin/env bash
# Replays the README's Docker install on the CI runner: build, setup, up, then checks.
set -euo pipefail

BASE="http://127.0.0.1:8080"
cleanup() {
  docker compose logs --no-color > docker-smoke.log 2>&1 || true
  docker compose down -v --remove-orphans > /dev/null 2>&1 || true
  rm -f .env
}
trap cleanup EXIT

fail() { echo "FAIL: $*"; exit 1; }

docker compose config --quiet
relaxed=$(NO_NEW_PRIVILEGES=false docker compose config)
grep -q 'no-new-privileges:false' <<< "$relaxed" || fail "NO_NEW_PRIVILEGES=false does not reach the compose file"
docker compose build
setuid_files=$(docker run --rm advent-drops:local find / -xdev -perm /6000 -type f 2>/dev/null || true)
[ -z "$setuid_files" ] || fail "setuid or setgid programs left in the image: $setuid_files"

# The real setup service (root, no network, project folder mounted), with scripted answers
# instead of a person typing; the TOTP code is computed from the QR payload.
docker compose run --rm -T setup python - <<'PY'
from pathlib import Path

from pyotp.totp import TOTP
import pyotp

from app.setup_wizard import run_setup

answers = iter(["8080", "", "ca"])
passwords = iter(["ci password 1234", "ci password 1234"])
qr = {}


def read(prompt):
    if "6-digit" in prompt:
        return TOTP(pyotp.parse_uri(qr["uri"]).secret).now()
    return next(answers)


run_setup(
    Path("/setup/.env"),
    read=read,
    read_secret=lambda prompt: next(passwords),
    show=print,
    show_qr=lambda uri: qr.update(uri=uri),
)
PY

[ -f .env ] || fail "setup did not write .env"
[ "$(stat -c '%a' .env)" = "600" ] || fail ".env is not mode 600"
[ "$(stat -c '%u' .env)" = "$(id -u)" ] || fail ".env is not owned by the project folder owner"
grep -qx 'PORT=8080' .env || fail "the chosen port is not in .env"
grep -qx 'PUBLIC_BASE_URL=http://127.0.0.1:8080' .env || fail "the address does not follow the port"

docker compose up -d
for _ in $(seq 1 60); do
  if curl -fsS "$BASE/healthz" > /dev/null 2>&1; then break; fi
  sleep 1
done

check() {
  local expected=$1 path=$2 code
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE$path")
  [ "$code" = "$expected" ] || fail "$path answered $code, expected $expected"
  echo "ok $path $code"
}
check 200 /healthz
check 200 /
check 200 /join
check 404 /docs
check 404 /openapi.json
check 308 /admin
check 200 /admin/

headers=$(curl -sI "$BASE/")
echo "$headers" | grep -qi '^content-security-policy:' || fail "no Content-Security-Policy header"
if echo "$headers" | grep -qi '^server:'; then fail "Server header present"; fi

CODE=$(docker compose exec -T app python -m app.cli invite create --label CI --uses 1 | sed -n 's/^Code: //p')
[ -n "$CODE" ] || fail "invite create printed no code"

docker compose exec -T -e CODE="$CODE" app python - <<'PY'
import os

import httpx
from altcha.v1 import solve_challenge

# Inside the container the app always listens on 8000; browsers send the public address as Origin.
with httpx.Client(
    base_url="http://127.0.0.1:8000", headers={"origin": os.environ["PUBLIC_BASE_URL"]}
) as http:
    challenge = http.get("/api/pow/challenge", params={"purpose": "join"}).json()
    found = solve_challenge(
        challenge["challenge"], challenge["salt"], challenge["algorithm"], challenge["maxnumber"]
    )
    pow_solution = {
        "algorithm": challenge["algorithm"],
        "challenge": challenge["challenge"],
        "number": found.number,
        "salt": challenge["salt"],
        "signature": challenge["signature"],
    }
    response = http.post("/api/join", json={"code": os.environ["CODE"], "pow": pow_solution})
    assert response.status_code == 200, response.text
    assert response.json() == {"active": True, "can_create": True, "uses_left": 1, "has_invite": True}
    print("ok join with the new invite")
PY

docker compose exec -T app python - <<'PY'
import os

import httpx
from pyotp.totp import TOTP

with httpx.Client(
    base_url="http://127.0.0.1:8000", headers={"origin": os.environ["PUBLIC_BASE_URL"]}
) as http:
    code = TOTP(os.environ["ADMIN_TOTP_SECRET"]).now()
    response = http.post("/api/admin/login", json={"password": "ci password 1234", "code": code})
    assert response.status_code == 200, response.text
    assert response.json() == {"active": True}
    print("ok admin sign-in at /admin with password and code")
PY

for _ in $(seq 1 30); do
  if docker compose logs backup 2>&1 | grep -q "Backup written"; then break; fi
  sleep 1
done
docker compose logs backup 2>&1 | grep -q "Backup written" || fail "the backup service wrote nothing"

echo "docker smoke test passed"
