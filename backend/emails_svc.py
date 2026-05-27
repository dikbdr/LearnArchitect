"""Resend email service — async, non-blocking."""
import os
import asyncio
import logging
import resend
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
SENDER_EMAIL = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
SUPPORT_EMAIL = os.environ.get("SUPPORT_EMAIL", "gomixings@gmail.com")
APP_NAME = os.environ.get("APP_NAME", "LearnArchitect by DikSoft")

if RESEND_API_KEY:
    resend.api_key = RESEND_API_KEY


def _wrap(title: str, body_html: str, cta_text: str = None, cta_url: str = None) -> str:
    cta_block = ""
    if cta_text and cta_url:
        cta_block = f"""
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
          <tr><td style="background:#FFD859;border:2px solid #1A1A1A;box-shadow:4px 4px 0 #1A1A1A;border-radius:6px;">
            <a href="{cta_url}" style="display:inline-block;padding:12px 22px;color:#1A1A1A;text-decoration:none;font-weight:800;letter-spacing:0.02em;">{cta_text}</a>
          </td></tr>
        </table>
        """
    return f"""
    <div style="font-family:Helvetica,Arial,sans-serif;background:#F6F5F2;padding:32px;color:#1A1A1A;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width:560px;width:100%;background:#FFFFFF;border:2px solid #1A1A1A;box-shadow:6px 6px 0 #1A1A1A;border-radius:8px;padding:28px;">
        <tr><td>
          <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;">{APP_NAME}</div>
          <h1 style="font-family:Helvetica,Arial,sans-serif;margin:6px 0 14px;font-size:26px;letter-spacing:-0.02em;">{title}</h1>
          <div style="font-size:15px;line-height:1.6;color:#1A1A1A;">{body_html}</div>
          {cta_block}
          <p style="margin-top:28px;font-size:12px;color:#666;">Questions? Reply to this email or write to <a href="mailto:{SUPPORT_EMAIL}" style="color:#1A1A1A;">{SUPPORT_EMAIL}</a>.</p>
          <p style="margin-top:18px;font-size:11px;color:#999;">DikSoft™ · © {datetime.now(timezone.utc).year}</p>
        </td></tr>
      </table>
    </div>
    """


async def _send(to: str, subject: str, html: str, attachments: list = None):
    if not RESEND_API_KEY:
        logger.warning("RESEND_API_KEY missing — skipping email to %s", to)
        return None
    params = {"from": f"{APP_NAME} <{SENDER_EMAIL}>", "to": [to], "subject": subject, "html": html}
    if attachments:
        params["attachments"] = attachments
    try:
        result = await asyncio.to_thread(resend.Emails.send, params)
        logger.info("Email sent to %s: %s", to, result.get("id") if isinstance(result, dict) else result)
        return result
    except Exception as e:
        logger.error("Failed to send email to %s: %s", to, e)
        return None


async def send_welcome(to: str, name: str, app_url: str):
    html = _wrap(
        f"Welcome, {name} 👋",
        "<p>You just unlocked your AI Learning Architect. Type any topic, pick a level, and we'll build a complete path with lessons, projects, quizzes & a roadmap.</p>"
        "<p><strong>Free plan</strong> gives you 1 learning path. Upgrade anytime for more.</p>",
        "Generate my first path",
        f"{app_url}/generate",
    )
    return await _send(to, "Welcome to LearnArchitect", html)


async def send_pending_reminder(to: str, name: str, topic: str, path_id: str, app_url: str, remaining: int):
    html = _wrap(
        f"You left off in {topic}",
        f"<p>Hey {name} — you have <strong>{remaining}</strong> lesson{'s' if remaining != 1 else ''} pending in your <em>{topic}</em> path. Want to wrap it up?</p>"
        "<p>Even 10 minutes today keeps the momentum alive.</p>",
        "Resume learning",
        f"{app_url}/path/{path_id}",
    )
    return await _send(to, f"Resume your {topic} path", html)


async def send_weekly_summary(to: str, name: str, paths_count: int, lessons_done: int, app_url: str):
    html = _wrap(
        f"Your week in learning, {name}",
        f"<p>Here's your weekly snapshot:</p>"
        f"<ul><li><strong>{paths_count}</strong> learning path{'s' if paths_count != 1 else ''}</li>"
        f"<li><strong>{lessons_done}</strong> lessons completed</li></ul>"
        "<p>Keep going — small wins compound.</p>",
        "Open dashboard",
        f"{app_url}/dashboard",
    )
    return await _send(to, "Your weekly LearnArchitect summary", html)


async def send_purchase_receipt(to: str, name: str, plan: str, credits: int, amount: float, app_url: str):
    html = _wrap(
        "Payment received 🎉",
        f"<p>Hi {name},</p>"
        f"<p>Your <strong>{plan}</strong> plan is now active. <strong>${amount:.2f}</strong> was charged successfully.</p>"
        f"<p>You now have <strong>{credits}</strong> learning-path credits.</p>",
        "Start a new path",
        f"{app_url}/generate",
    )
    return await _send(to, f"{plan} plan activated", html)


async def send_premium_contact(name: str, email: str, message: str):
    """Notify support that a user is interested in Premium."""
    html = _wrap(
        "Premium inquiry",
        f"<p><strong>{name}</strong> ({email}) is interested in the Premium plan.</p>"
        f"<blockquote style='border-left:4px solid #1A1A1A;padding-left:12px;color:#444;'>{message}</blockquote>",
    )
    return await _send(SUPPORT_EMAIL, f"Premium inquiry from {name}", html)


async def send_mock_pdf(to: str, name: str, topic: str, qtype: str, pdf_bytes: bytes):
    """Email a mock-questions PDF as attachment."""
    import base64
    html = _wrap(
        f"Your {qtype} mock for {topic}",
        f"<p>Hi {name},</p>"
        f"<p>Attached is your <strong>{qtype.title()}</strong> mock for the <em>{topic}</em> learning path — "
        f"complete with model answers, tips and difficulty ratings.</p>"
        "<p>Practice on your own first, then compare. Good luck!</p>",
    )
    attachments = [{
        "filename": f"{topic[:40].replace(' ', '_')}_{qtype}_mock.pdf",
        "content": base64.b64encode(pdf_bytes).decode("ascii"),
    }]
    return await _send(to, f"{qtype.title()} mock — {topic}", html, attachments=attachments)
