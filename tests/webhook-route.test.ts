import { beforeEach, describe, expect, it, vi } from "vitest";
import { computePaystackSignature } from "@/lib/paystack/signature";
import { createFakeDb } from "./fake-db";

const SECRET = "sk_test_webhook";
let fake = createFakeDb();
const sync = vi.fn();

vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ PAYSTACK_SECRET_KEY: SECRET }) }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => fake.client }));
vi.mock("@/lib/payments/sync", () => ({ syncPaystackPayment: (ref: string) => sync(ref) }));

const { POST } = await import("@/app/api/paystack/webhook/route");

const REF = "LS_abcdefghijklmnop1234";
function request(body: string, signature?: string) {
  return new Request("https://example.com/api/paystack/webhook", {
    method: "POST",
    headers: signature ? { "x-paystack-signature": signature } : {},
    body,
  });
}
const event = JSON.stringify({ event: "charge.success", data: { id: 1, reference: REF, amount: 100000, status: "success" } });

describe("Paystack webhook", () => {
  beforeEach(() => {
    fake = createFakeDb();
    sync.mockReset().mockResolvedValue({ ok: true, giftStatus: "verified", username: "beulah" });
  });

  it("rejects requests without a valid signature and touches nothing", async () => {
    const res = await POST(request(event));
    expect(res.status).toBe(401);
    const res2 = await POST(request(event, computePaystackSignature(event, "sk_test_wrong")));
    expect(res2.status).toBe(401);
    expect(fake.calls).toHaveLength(0);
    expect(sync).not.toHaveBeenCalled();
  });

  it("re-verifies with Paystack instead of trusting the payload", async () => {
    const res = await POST(request(event, computePaystackSignature(event, SECRET)));
    expect(res.status).toBe(200);
    expect(sync).toHaveBeenCalledWith(REF);
    expect(fake.calls.find((c) => c.table === "webhook_events" && c.op === "insert")).toBeTruthy();
  });

  it("acknowledges duplicate deliveries without processing them twice", async () => {
    fake = createFakeDb({ "webhook_events:insert": { error: { code: "23505" } } });
    const res = await POST(request(event, computePaystackSignature(event, SECRET)));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ duplicate: true });
    expect(sync).not.toHaveBeenCalled();
  });

  it("asks Paystack to retry when verification is unavailable", async () => {
    sync.mockResolvedValue({ ok: false, error: "provider_error" });
    const res = await POST(request(event, computePaystackSignature(event, SECRET)));
    expect(res.status).toBe(503);
    expect(fake.calls.some((c) => c.table === "webhook_events" && c.op === "delete")).toBe(true);
  });

  it("ignores references that are not ours", async () => {
    const other = JSON.stringify({ event: "charge.success", data: { id: 2, reference: "T12345" } });
    const res = await POST(request(other, computePaystackSignature(other, SECRET)));
    expect(res.status).toBe(200);
    expect(sync).not.toHaveBeenCalled();
  });
});
