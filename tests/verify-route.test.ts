import { beforeEach, describe, expect, it, vi } from "vitest";

const sync = vi.fn();
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/payments/sync", () => ({ syncPaystackPayment: (r: string) => sync(r) }));
const { POST } = await import("@/app/api/payments/verify/route");

const call = (body: unknown, origin = "https://littlesomething.test") =>
  POST(new Request("https://littlesomething.test/api/payments/verify", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));

describe("POST /api/payments/verify (after Paystack Popup)", () => {
  beforeEach(() => sync.mockReset().mockResolvedValue({ ok: true, giftStatus: "verified", username: "beulah" }));

  it("asks Paystack via the server and returns only the status", async () => {
    const res = await call({ reference: "LS_abcdefghijklmnop1234" });
    expect(await res.json()).toEqual({ ok: true, status: "verified" });
    expect(sync).toHaveBeenCalledWith("LS_abcdefghijklmnop1234");
  });
  it("ignores anything the popup claims about status", async () => {
    sync.mockResolvedValue({ ok: true, giftStatus: "pending", username: "beulah" });
    const res = await call({ reference: "LS_abcdefghijklmnop1234", status: "success" });
    expect((await res.json()).status).toBe("pending");
  });
  it("rejects bad references and cross-site calls", async () => {
    expect((await call({ reference: "T123" })).status).toBe(422);
    expect((await call({ reference: "LS_abcdefghijklmnop1234" }, "https://evil.example")).status).toBe(403);
    expect(sync).not.toHaveBeenCalled();
  });
  it("reports Paystack outages without guessing", async () => {
    sync.mockResolvedValue({ ok: false, error: "provider_error" });
    expect((await call({ reference: "LS_abcdefghijklmnop1234" })).status).toBe(503);
  });
});
