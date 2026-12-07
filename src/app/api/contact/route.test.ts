import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const sendMock = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

function request(body: object) {
  return new Request("https://example.com/api/contact", {
    method: "POST",
    headers: { "x-forwarded-for": "203.0.113.5" },
    body: JSON.stringify(body),
  });
}

const valid = { name: "A", email: "a@example.com", message: "Hello there!" };

describe("POST /api/contact", () => {
  beforeEach(() => {
    sendMock.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    sendMock.mockClear();
  });

  it("rejects a request without a Turnstile token", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    const res = await POST(request(valid));
    expect(res.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects a token Cloudflare says is invalid", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.spyOn(global, "fetch").mockResolvedValue(
      Response.json({ success: false }),
    );
    const res = await POST(request({ ...valid, token: "bad" }));
    expect(res.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends when the token verifies", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("RESEND_FROM_EMAIL", "from@example.com");
    vi.stubEnv("CONTACT_EMAIL", "to@example.com");
    vi.stubEnv("RESEND_API_KEY", "key");
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(Response.json({ success: true }));
    const res = await POST(request({ ...valid, token: "good" }));
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledOnce();
    const sent = fetchSpy.mock.calls[0][1]?.body as URLSearchParams;
    expect(sent.get("remoteip")).toBe("203.0.113.5");
  });
});
