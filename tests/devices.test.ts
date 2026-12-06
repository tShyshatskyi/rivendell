import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DeviceStore } from "../src/server/devices";

const file = () => path.join(mkdtempSync(path.join(tmpdir(), "rv-dev-")), "devices.json");
const MIN = 60_000;

describe("DeviceStore", () => {
  it("pairs a device with a one-time code and verifies its token", () => {
    const s = new DeviceStore(file());
    const { code, expiresAt } = s.startPairing(0);
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect(expiresAt).toBe(5 * MIN);
    const r = s.claim(code, "  Tablet  ", 1000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.device.name).toBe("Tablet");
    expect(s.verify(r.token, 2000)?.id).toBe(r.device.id);
    expect(s.verify("wrong", 2000)).toBeNull();
  });

  it("uses each code once", () => {
    const s = new DeviceStore(file());
    const { code } = s.startPairing(0);
    expect(s.claim(code, "a", 1).ok).toBe(true);
    expect(s.claim(code, "b", 2)).toEqual({ ok: false, reason: "invalid" });
  });

  it("expires codes after 5 minutes", () => {
    const s = new DeviceStore(file());
    const { code } = s.startPairing(0);
    expect(s.claim(code, "a", 5 * MIN + 1)).toEqual({ ok: false, reason: "expired" });
  });

  it("locks claiming for 5 minutes after 5 wrong codes, even for the right one", () => {
    const s = new DeviceStore(file());
    const { code } = s.startPairing(0);
    for (let i = 0; i < 5; i++) expect(s.claim("AAAAAAAA", "x", 10).ok).toBe(false);
    expect(s.claim(code, "a", 20)).toEqual({ ok: false, reason: "locked" });
    const fresh = s.startPairing(5 * MIN + 30);
    expect(s.claim(fresh.code, "a", 5 * MIN + 40).ok).toBe(true);
  });

  it("names an unnamed device and caps long names", () => {
    const s = new DeviceStore(file());
    const r1 = s.claim(s.startPairing(0).code, "   ", 1);
    const r2 = s.claim(s.startPairing(0).code, "x".repeat(100), 1);
    expect(r1.ok && r1.device.name).toBe("Device");
    expect(r2.ok && r2.device.name.length).toBe(40);
  });

  it("keeps only a hash on disk and survives a restart", () => {
    const f = file();
    const s = new DeviceStore(f);
    const r = s.claim(s.startPairing(0).code, "Tablet", 1);
    if (!r.ok) throw new Error("claim failed");
    expect(readFileSync(f, "utf8")).not.toContain(r.token);
    const again = new DeviceStore(f);
    expect(again.verify(r.token, 5)?.name).toBe("Tablet");
    expect(again.list().map((d) => d.name)).toEqual(["Tablet"]);
    expect(JSON.stringify(again.list())).not.toContain("hash");
  });

  it("forgets a removed device", () => {
    const s = new DeviceStore(file());
    const r = s.claim(s.startPairing(0).code, "Tablet", 1);
    if (!r.ok) throw new Error("claim failed");
    expect(s.remove(r.device.id)).toBe(true);
    expect(s.verify(r.token, 2)).toBeNull();
    expect(s.remove(r.device.id)).toBe(false);
  });
});
