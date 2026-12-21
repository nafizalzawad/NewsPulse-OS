import { describe, expect, it } from "vitest";
import { ChromiumBrowserPool } from "./browser-pool.js";

describe("SEC-04 ChromiumBrowserPool egress & SSRF guard", () => {
  it("blocks file://, cloud metadata IPs, data:text/html, and non-font loopback ports", () => {
    const pool = new ChromiumBrowserPool({
      allowedAssetOrigins: ["https://assets.newspulse.bd"],
    });

    // Blocked attack vectors
    expect(pool.isRequestUrlAllowed("file:///etc/passwd")).toBe(false);
    expect(
      pool.isRequestUrlAllowed("file:///usr/local/share/fonts/newspulse/../../etc/passwd"),
    ).toBe(false);
    expect(pool.isRequestUrlAllowed("FILE:///C:/Windows/win.ini")).toBe(false);
    expect(pool.isRequestUrlAllowed("http://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(pool.isRequestUrlAllowed("http://metadata.google.internal/computeMetadata/v1/")).toBe(
      false,
    );
    expect(pool.isRequestUrlAllowed("http://127.0.0.1:6379/")).toBe(false);
    expect(pool.isRequestUrlAllowed("http://localhost:3000/api/internal")).toBe(false);
    expect(pool.isRequestUrlAllowed("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(pool.isRequestUrlAllowed("https://evil.example.com/steal.png")).toBe(false);

    // Allowed local font/artifact serving & allowlisted R2 origin
    expect(pool.isRequestUrlAllowed("http://127.0.0.1:4010/fonts/hind-siliguri-700.ttf")).toBe(
      true,
    );
    expect(pool.isRequestUrlAllowed("http://127.0.0.1:4010/artifacts/card.jpg")).toBe(true);
    expect(pool.isRequestUrlAllowed("https://assets.newspulse.bd/renders/card.jpg")).toBe(true);
    expect(pool.isRequestUrlAllowed("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(true);
    expect(pool.isRequestUrlAllowed("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(pool.isRequestUrlAllowed("about:blank")).toBe(true);
  });
});
