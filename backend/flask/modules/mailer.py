"""
Transactional email transport for Hanabira (BEST_ON_MARKET_INSIGHTS §1).

Standard-library SMTP only - no new dependency, no vendor lock-in. Everything
is read from the environment at send time so nothing lands on disk:

    SMTP_HOST          smtp.example.com        (required to send)
    SMTP_PORT          587                     (default 587)
    SMTP_USER          apikey / username       (optional - anonymous relay if unset)
    SMTP_PASSWORD      ...                     (optional)
    SMTP_SECURITY      starttls | ssl | none   (default starttls)
    MAIL_FROM          hello@hanabira.org      (required to send)
    MAIL_FROM_NAME     Hanabira                (default "Hanabira")
    MAIL_REPLY_TO      ...                     (optional)
    APP_BASE_URL       https://hanabira.org    (used to build links)

When SMTP_HOST or MAIL_FROM is missing, send_email() logs the intended
recipient and returns False instead of raising. That keeps dev and CI silent
and makes "notifications are not configured yet" a visible log line rather
than a crash inside a cron job.
"""

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

logger = logging.getLogger(__name__)

DEFAULT_BASE_URL = "https://hanabira.org"


def base_url() -> str:
    """Public origin used to build links inside emails (no trailing slash)."""
    return os.environ.get("APP_BASE_URL", DEFAULT_BASE_URL).rstrip("/")


def is_configured() -> bool:
    """True when enough environment is present to actually deliver mail."""
    return bool(os.environ.get("SMTP_HOST") and os.environ.get("MAIL_FROM"))


def send_email(to_address, subject, html_body, text_body, list_unsubscribe_url=None) -> bool:
    """
    Send one transactional email. Returns True on delivery, False otherwise.
    Never raises - callers are cron jobs iterating over many users, and one
    bad address must not abort the run.
    """
    if not to_address or "@" not in to_address:
        logger.warning("[MAILER] skipping invalid address: %r", to_address)
        return False

    if not is_configured():
        logger.warning(
            "[MAILER] not configured (SMTP_HOST/MAIL_FROM unset) - would have sent "
            "%r to %s",
            subject,
            to_address,
        )
        return False

    host = os.environ["SMTP_HOST"]
    port = int(os.environ.get("SMTP_PORT", "587"))
    user = os.environ.get("SMTP_USER")
    password = os.environ.get("SMTP_PASSWORD")
    security = os.environ.get("SMTP_SECURITY", "starttls").lower()
    mail_from = os.environ["MAIL_FROM"]
    from_name = os.environ.get("MAIL_FROM_NAME", "Hanabira")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((from_name, mail_from))
    msg["To"] = to_address
    reply_to = os.environ.get("MAIL_REPLY_TO")
    if reply_to:
        msg["Reply-To"] = reply_to
    if list_unsubscribe_url:
        # RFC 8058: lets Gmail/Outlook show a native one-click unsubscribe,
        # which keeps us out of spam folders far better than a footer link.
        msg["List-Unsubscribe"] = f"<{list_unsubscribe_url}>"
        msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    try:
        if security == "ssl":
            with smtplib.SMTP_SSL(host, port, context=ssl.create_default_context(), timeout=20) as smtp:
                if user and password:
                    smtp.login(user, password)
                smtp.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=20) as smtp:
                if security == "starttls":
                    smtp.starttls(context=ssl.create_default_context())
                if user and password:
                    smtp.login(user, password)
                smtp.send_message(msg)
        logger.info("[MAILER] sent %r to %s", subject, to_address)
        return True
    except Exception as e:
        logger.error("[MAILER] failed sending %r to %s: %s", subject, to_address, e)
        return False
