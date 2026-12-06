import { afterEach, describe, expect, it } from "vitest";
import { classifyRequest, detectRemoteHost, isForwarded, parseTailscaleStatus } from "../src/server/access";

const R = "pc.tail1.ts.net";

describe("classifyRequest", () => {
  it("treats this machine's own page as local", () => {
    expect(classifyRequest({ host: "127.0.0.1:4646", forwarded: false }, R)).toBe("local");
    expect(classifyRequest({ host: "localhost:4646", origin: "http://localhost:4646", forwarded: false }, R)).toBe("local");
  });
  it("never trusts a proxied request as local (Tailscale may rewrite Host)", () => {
    expect(classifyRequest({ host: "127.0.0.1:4646", forwarded: true }, R)).toBe("remote");
    expect(classifyRequest({ host: "127.0.0.1:4646", forwarded: true }, null)).toBe("forbidden");
  });
  it("accepts the PC's Tailscale name, ignoring case and port", () => {
    expect(classifyRequest({ host: "PC.Tail1.ts.net:443", forwarded: true }, R)).toBe("remote");
    expect(classifyRequest({ host: R, origin: `https://${R}`, forwarded: true }, R)).toBe("remote");
  });
  it("refuses other origins and plain http on the remote name", () => {
    expect(classifyRequest({ host: R, origin: "https://evil.com", forwarded: true }, R)).toBe("forbidden");
    expect(classifyRequest({ host: R, origin: `http://${R}`, forwarded: true }, R)).toBe("forbidden");
    expect(classifyRequest({ host: "127.0.0.1", origin: "https://evil.com", forwarded: false }, R)).toBe("forbidden");
  });
  it("refuses unknown hosts and the remote name when none is configured", () => {
    expect(classifyRequest({ host: "attacker.example", forwarded: false }, R)).toBe("forbidden");
    expect(classifyRequest({ host: R, forwarded: true }, null)).toBe("forbidden");
    expect(classifyRequest({ forwarded: false }, R)).toBe("forbidden");
  });
});

describe("isForwarded", () => {
  it("spots proxy headers", () => {
    expect(isForwarded({})).toBe(false);
    for (const h of ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded", "tailscale-user-login", "tailscale-user-name"])
      expect(isForwarded({ [h]: "x" })).toBe(true);
  });
});

describe("tailscale host", () => {
  afterEach(() => delete process.env.RIVENDELL_REMOTE_HOST);
  it("reads the PC's DNS name from tailscale status", () => {
    expect(parseTailscaleStatus(JSON.stringify({ Self: { DNSName: "PC.Tail1.ts.net." } }))).toBe(R);
    expect(parseTailscaleStatus("not json")).toBeNull();
    expect(parseTailscaleStatus("{}")).toBeNull();
  });
  it("is null when tailscale is not there", async () => {
    expect(await detectRemoteHost(() => Promise.reject(new Error("ENOENT")))).toBeNull();
  });
  it("uses the environment without running tailscale", async () => {
    process.env.RIVENDELL_REMOTE_HOST = "Override.ts.net";
    let ran = false;
    expect(
      await detectRemoteHost(() => {
        ran = true;
        return Promise.resolve("{}");
      }),
    ).toBe("override.ts.net");
    expect(ran).toBe(false);
  });
});
