import { Resend } from "resend";

function escape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMessage(message: string) {
  return escape(message)
    .replace(
      /https?:\/\/[^\s&]+/g,
      (url) =>
        `<a href="${url}" style="color: #007bff; text-decoration: underline;">${url}</a>`,
    )
    .split("\n")
    .join("<br>");
}

async function verifyTurnstile(token: string, ip: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.error("TURNSTILE_SECRET_KEY is not set");
    return false;
  }
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body: form },
    );
    const result: { success?: boolean } = await res.json();
    return result.success === true;
  } catch (error) {
    console.error("Turnstile verification error:", error);
    return false;
  }
}

export async function POST(request: Request) {
  let body: { name?: string; email?: string; message?: string; token?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const { name, email, message } = body;
  if (!name || !email || !message) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!body.token || !(await verifyTurnstile(body.token, ip ?? null))) {
    return Response.json(
      { error: "The message didn't send." },
      { status: 400 },
    );
  }

  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.CONTACT_EMAIL;
  if (!from || !to || !process.env.RESEND_API_KEY) {
    return Response.json(
      { error: "Email configuration missing" },
      { status: 500 },
    );
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from,
      to,
      subject: `${name} | JunctionTech Inquiry`,
      html: `
        <div style="font-family: sans-serif; font-size: 16px; line-height: 1.6; color: #333; max-width: 600px;">
          <div style="white-space: pre-wrap;">${formatMessage(message)}</div>
          <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #eee; color: #666; font-size: 14px;">
            From: ${escape(name)} (${escape(email)})
          </div>
        </div>
      `,
      replyTo: email,
    });
    if (error) throw new Error(error.message);
    return Response.json({ success: true });
  } catch (error) {
    console.error("Email error:", error);
    return Response.json({ error: "Error sending email" }, { status: 500 });
  }
}
