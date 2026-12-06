# Remote access over Tailscale — design

**Intent.** Rivendell runs on the home PC (the agent, the courses and Claude Code live there). The student wants to
use it from a tablet or another touchscreen laptop, at home and away (e.g. at KSE). The PC is the brain; the other
device is a screen and a pen.

**Why it is a security change.** Whoever can open Rivendell drives the user's Claude Code, which can read files and
run commands on the PC. Today the server refuses everything but this PC on purpose (`isLocalHost`/`isAllowedOrigin`,
bound to 127.0.0.1). Remote access must keep that guarantee for everyone except the user's own paired devices.

## Approaches
- **A. Tailscale (chosen).** A private network between the user's own devices, from anywhere, nothing opened to the
  internet; `tailscale serve` gives HTTPS at `https://<pc-name>.<tailnet>.ts.net`. Costs one app install per device.
- B. Public link (Cloudflare Tunnel + email login): no install on devices, but reachable from the whole internet with
  only a login in front of something that controls the PC. Rejected.
- C. Port forwarding: plain exposure of the PC. Rejected.

## Design
- **Transport.** The server stays bound to 127.0.0.1. Tailscale Serve proxies `https://<host>.ts.net` →
  `http://127.0.0.1:4646`. The user runs Serve once (guide below); the app does not install or configure Tailscale.
- **Remote host.** Proxied requests also arrive from 127.0.0.1, so local vs remote is decided by the `Host` header,
  never by the socket address. Allowed remote hosts: the PC's own Tailscale name, detected from
  `tailscale status --json` (`Self.DNSName`) at start, or set by `RIVENDELL_REMOTE_HOST`. Origin must be
  `https://<that host>`. Any other Host/Origin is refused as today.
- **Pairing (second lock).** On the PC, Settings → "Connect a device" shows a QR code with
  `https://<host>/pair#<code>`: a random one-time code, valid 5 minutes, single use. The device sends the code and a
  name it chooses; the server answers with a device token (256-bit random), stored **hashed** in
  `~/Rivendell/devices.json` (name, created, last seen), set as an `HttpOnly; Secure; SameSite=Strict` cookie.
  Every remote HTTP request and WebSocket upgrade needs a valid token; requests on the local host need none.
  Settings lists paired devices with "Remove". Wrong/expired codes are refused; 5 wrong codes in a row lock pairing
  for 5 minutes.
- **Agent endpoints stay local.** `/mcp` and `/mcp-prep/*` are for the agent on the PC only: always refused on the
  remote host, token or not.
- **One active screen.** PC and tablet may both be open. The most recently opened one is active; the other shows
  "Rivendell is open on <device> — Use here" and takes over on click. This avoids two people writing one board.
- **Touch.** Correct viewport meta; the layout works down to 768 px wide; the ⇄ side switch and the collapsible Ent
  strip help on small screens. Stylus already works on the board.
- **Instructions (`docs/remote-access.md`, linked from README and from Settings).** Step by step, with screenshots
  where useful:
  1. install Tailscale on the PC (Windows) and sign in;
  2. in the Tailscale admin console, turn on MagicDNS and HTTPS certificates;
  3. run `tailscale serve --bg 4646` once (and how to check/stop it);
  4. keep the PC awake when plugged in (Windows power settings), and what happens if it sleeps;
  5. install Tailscale on the tablet/laptop with the same account;
  6. open Settings → Connect a device on the PC, scan the QR on the tablet, name it;
  7. remove a lost device; troubleshooting (not connecting, certificate warning, PC asleep).
  Settings shows the detected address and whether Serve answers, so the user can see what's missing.

## Non-goals
Access without Tailscale; several students; the app installing or configuring Tailscale itself.

## Left to the builder
Exact Settings UI, QR library choice, wording of the take-over screen.
