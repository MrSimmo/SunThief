---
id: ST-002
title: Serve the game over HTTPS on the local network
status: for-review
priority: P1
created: 2026-12-26
updated: 2026-12-26
depends_on: [ST-001]
spec: –
adrs: []
---

## Summary
The operator can open the game on a phone or tablet on the same network. HTTPS is needed because browsers only allow WebGPU and offline play in a secure context.

## Context
Operator request, 2026-12-26: "Please make it accessible over the lan for me via https so i can test". `mkcert` 1.4.4 is installed and has had a root certificate since 2026-09-17.

## Acceptance criteria
- [x] AC1 — `node tools/serve.mjs --lan` serves the game over HTTPS on the network, with a certificate that matches this Mac's address and `.local` name.
- [x] AC2 — On the network it serves only `app/` and the public root certificate: not `/dev/`, nothing outside, and never a private key.
- [x] AC3 — Malformed requests get an error reply and the server keeps running.
- [x] AC4 — Without `--lan` it still listens on this Mac only, as before.

## Constraints
- No change to system trust settings or the firewall. No certificate or key in git.

## Verification
- `tests/unit/serve.test.mjs`, and a browser run against the network address.

## Out of scope
- Access from outside the local network.

## Activity

### 2026-12-26 12:03 — Opus 5.6 — Started
Plan: a `--lan` flag on the existing server, a certificate from the existing mkcert root, and hardened request handling.
Base branch: ticket/ST-001-build-sunthief → `ticket/ST-002-lan-https`

### 2026-12-26 12:03 — Opus 5.6 — Decision
**ST-002 D1:** Reuse the existing mkcert root and serve its public certificate at `/trust` for devices that do not have it. **Rejected:** a plain self-signed certificate (browsers refuse offline play with one, even after the warning is accepted). **Deciding factor:** offline play is the main thing to test. **Reverse by:** deleting `.certs/`. **Review:** none

### 2026-12-26 12:03 — Opus 5.6 — Finding
A malformed address such as `/%` made the old server exit. Harmless on localhost, not on a network. Fixed and tested.

### 2026-12-26 12:03 — Opus 5.6 — Test evidence
`node --test 'tests/unit/*.test.mjs'`
```
ℹ pass 30
ℹ fail 0
```
From this Mac through its network addresses, checking the certificate against the root:
```
both addresses and the .local name    200 cert-verify=0
/trust                                200 cert-verify=0
/dev/view.html                        404
browser: secure true, webgpu true, offline copy true; network off: plays
```
Not proven: a connection from another device. Traffic from this Mac to itself does not pass the firewall, which is on. It allows signed downloaded software, and this copy of Node is signed.

### 2026-12-26 12:07 — Opus 5.6 — Finding
Attack pass by a fresh reviewer: no way found to read anything outside `app/` and the public root. Two defects, both fixed and tested: an interrupted download left its file open, which could in time exhaust the server; and a missing `root.pem` let one request to `/trust` stop it. It now refuses to start instead. It also drops clients that stall for a minute, which is not covered by a test.

### 2026-12-26 12:07 — Opus 5.6 — Test evidence
`node --test 'tests/unit/*.test.mjs'`: 32 pass, 0 fail. The two new tests fail on the previous version of the server.
| Case | Expected | Actual | Result |
|---|---|---|---|
| 26 hostile paths, Host headers and methods | No file outside `app/` | 400, 403, 404 or 405 | Pass |
| 300 idle or half-sent connections | Still answers | Home page in 5 ms | Pass |
| Plain HTTP and aborted handshakes on the HTTPS port | Still answers | Same | Pass |
| 30 interrupted downloads | No files left open | 0 | Pass |

### 2026-12-26 12:07 — Opus 5.6 — What shipped
Behaviour: `node tools/serve.mjs --lan` serves the game over HTTPS on the local network, port 8443. Without the flag nothing changes.
Files: `tools/serve.mjs`, `tests/unit/serve.test.mjs`, `README.md`, `.gitignore`.
Commits: `ticket/ST-002-lan-https`.
Verified by: the evidence above and a browser run online and offline through the network address.
Known limits: a connection from another device is not yet confirmed. The certificate names this Mac's current addresses, so a new address needs a new certificate. It expires on 2029-03-26.
Follow-ups: none.

### 2026-12-26 14:34 — operator — Decision
**ST-002 D2:** Merge to `main`: "Please commit all and merge to main so i can push to github and deploy to pages." The operator pushes. **Review:** none
