// The student's paired devices (tablet, second laptop). A device proves itself with a long random token; only its
// SHA-256 hash is stored. New devices join with a one-time code shown as a QR code on the PC.
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { writeJsonAtomic } from "./fsjson";
import path from "node:path";

export type Device = { id: string; name: string; created: string; lastSeen: string };
type Stored = Device & { hash: string };

export const CODE_TTL_MS = 5 * 60_000;
export const LOCK_MS = 5 * 60_000;
const MAX_FAILS = 5;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const strip = ({ hash: _hash, ...d }: Stored): Device => d;

export class DeviceStore {
  private devices: Stored[] = [];
  private pairing: { code: string; expiresAt: number } | null = null;
  private fails = 0;
  private lockedUntil = 0;

  constructor(private readonly file: string) {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as { devices?: Stored[] };
      this.devices = Array.isArray(raw.devices) ? raw.devices.filter((d) => typeof d.hash === "string" && typeof d.id === "string") : [];
    } catch {
      this.devices = [];
    }
  }

  startPairing(now: number): { code: string; expiresAt: number } {
    let code = "";
    for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    this.pairing = { code, expiresAt: now + CODE_TTL_MS };
    return { ...this.pairing };
  }

  claim(code: string, name: string, now: number): { ok: true; token: string; device: Device } | { ok: false; reason: "invalid" | "expired" | "locked" } {
    if (now < this.lockedUntil) return { ok: false, reason: "locked" };
    if (this.lockedUntil && now >= this.lockedUntil) {
      this.lockedUntil = 0;
      this.fails = 0;
    }
    const p = this.pairing;
    const matches = p !== null && code.length === p.code.length && timingSafeEqual(Buffer.from(code.toUpperCase()), Buffer.from(p.code));
    if (!matches) {
      if (++this.fails >= MAX_FAILS) this.lockedUntil = now + LOCK_MS;
      return { ok: false, reason: "invalid" };
    }
    this.pairing = null; // single use, even when expired
    if (now > p.expiresAt) return { ok: false, reason: "expired" };
    this.fails = 0;
    const token = randomBytes(32).toString("base64url");
    const stamp = new Date(now).toISOString();
    const stored: Stored = { id: randomUUID(), name: name.trim().slice(0, 40) || "Device", created: stamp, lastSeen: stamp, hash: sha256(token) };
    this.devices.push(stored);
    this.save();
    return { ok: true, token, device: strip(stored) };
  }

  verify(token: string, now: number): Device | null {
    if (!token) return null;
    const h = sha256(token);
    const d = this.devices.find((x) => x.hash === h);
    if (!d) return null;
    const stamp = new Date(now).toISOString();
    // write at most once a minute: lastSeen is for the device list, not an audit log
    if (Date.parse(stamp) - Date.parse(d.lastSeen) > 60_000) {
      d.lastSeen = stamp;
      this.save();
    }
    return strip(d);
  }

  list(): Device[] {
    return this.devices.map(strip);
  }

  remove(id: string): boolean {
    const before = this.devices.length;
    this.devices = this.devices.filter((d) => d.id !== id);
    if (this.devices.length === before) return false;
    this.save();
    return true;
  }

  private save(): void {
    writeJsonAtomic(this.file, { devices: this.devices });
  }
}
