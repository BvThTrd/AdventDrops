# Security policy

## Reporting a vulnerability

Report vulnerabilities privately through GitHub: open the Security tab of this repository and
choose "Report a vulnerability". Do not open a public issue.

Include what is affected, the steps to reproduce, and the impact you expect. You will get an
answer within 7 days.

## Scope

- The application code in this repository (server and pages).
- The container image built from it.

Out of scope: deployments run by third parties, denial of service by sheer volume, and findings
that require an already compromised server or admin account.

## Secrets

This repository never contains real secrets. Runtime secrets (admin password hash, TOTP secret,
app secret, the optional Spotify client secret) are provided as environment variables at deploy
time. If you find something that looks
like a live secret, report it the same way.
