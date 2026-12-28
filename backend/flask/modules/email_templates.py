"""
Email templates (BEST_ON_MARKET_INSIGHTS §1).

Email clients do not run Tailwind and mostly ignore <style> blocks, so these
are hand-inlined tables. The palette mirrors CLAUDE.md's light mode (gray
surfaces, indigo accent, pastel -50 tints) and the bonsai principle applies
here too: one number is the hero, everything else is muted supporting text.

Every template returns (subject, html, text). The plain-text part is not a
formality - it is what deliverability scoring and screen readers use.
"""

import html as _html

from modules.mailer import base_url

ACCENT = "#4f46e5"       # indigo-600
INK = "#111827"          # gray-900
BODY = "#374151"         # gray-700
MUTED = "#6b7280"        # gray-500
LINE = "#e5e7eb"         # gray-200
SURFACE = "#f9fafb"      # gray-50


def _shell(title, preheader, content_html, unsubscribe_url, unsubscribe_label):
    """Shared frame: brand mark, content, footer with the escape hatch.

    `unsubscribe_url=None` is for service mail (a billing notice), which has
    nothing to unsubscribe from - the footer then carries only the label."""
    footer_links = (
        f''' &middot;
            <a href="{unsubscribe_url}" style="color:{MUTED};text-decoration:underline;">Unsubscribe</a> &middot;
            <a href="{base_url()}/settings/notifications" style="color:{MUTED};text-decoration:underline;">Email settings</a>'''
        if unsubscribe_url else ""
    )
    return f"""\
<div style="margin:0;padding:0;background:{SURFACE};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">{preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{SURFACE};padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid {LINE};border-radius:12px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        <tr><td style="padding:24px 28px 0 28px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="width:32px;height:32px;background:{SURFACE};border:1px solid {LINE};border-radius:999px;text-align:center;vertical-align:middle;font-size:16px;color:{INK};">花</td>
            <td style="padding-left:10px;font-size:14px;font-weight:600;color:{INK};">Hanabira</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:20px 28px 28px 28px;">
          <h1 style="margin:0 0 16px 0;font-size:20px;line-height:1.3;font-weight:700;color:{INK};">{title}</h1>
          {content_html}
        </td></tr>
        <tr><td style="padding:16px 28px 24px 28px;border-top:1px solid {LINE};">
          <p style="margin:0;font-size:12px;line-height:1.6;color:{MUTED};">
            {unsubscribe_label}{footer_links}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</div>"""


def _button(href, label):
    return (
        f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 4px 0;">'
        f'<tr><td style="background:{ACCENT};border-radius:8px;">'
        f'<a href="{href}" style="display:inline-block;padding:11px 22px;font-size:14px;font-weight:600;'
        f'color:#ffffff;text-decoration:none;">{label}</a>'
        f"</td></tr></table>"
    )


def _hero_number(value, label):
    """The one element that gets all the visual care."""
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:{SURFACE};border-radius:10px;margin:0 0 18px 0;">'
        f'<tr><td align="center" style="padding:22px 16px;">'
        f'<div style="font-size:44px;line-height:1;font-weight:700;color:{INK};">{value}</div>'
        f'<div style="margin-top:6px;font-size:13px;color:{MUTED};">{label}</div>'
        f"</td></tr></table>"
    )


# --------------------------------------------------------------------------
# 1. Reviews due - the daily hook
# --------------------------------------------------------------------------

def reviews_due_email(due_count, streak_days, unsubscribe_url, path=None):
    """`path` (notifications.review_path) overrides the flashcards link."""
    url = f"{base_url()}{path or '/japanese/flashcards'}"
    plural = "review" if due_count == 1 else "reviews"
    subject = f"{due_count} {plural} ready"

    streak_line = ""
    if streak_days and streak_days > 1:
        streak_line = (
            f'<p style="margin:0 0 4px 0;font-size:14px;line-height:1.6;color:{BODY};">'
            f"You are on a <strong style=\"color:{INK};\">{streak_days}-day streak</strong>. "
            f"A few minutes keeps it alive.</p>"
        )

    content = (
        _hero_number(due_count, f"{plural} due now")
        + streak_line
        + f'<p style="margin:0;font-size:14px;line-height:1.6;color:{BODY};">'
          f"Clearing these now takes the pressure off tomorrow - the pile only grows when it waits.</p>"
        + _button(url, "Start reviewing")
    )
    html = _shell(
        f"{due_count} {plural} are ready for you",
        f"{due_count} {plural} due on Hanabira",
        content,
        unsubscribe_url,
        "You get this because daily review reminders are on",
    )
    text = (
        f"{due_count} {plural} are ready for you.\n\n"
        + (f"You are on a {streak_days}-day streak.\n\n" if streak_days and streak_days > 1 else "")
        + f"Start reviewing: {url}\n\nUnsubscribe: {unsubscribe_url}\n"
    )
    return subject, html, text


# --------------------------------------------------------------------------
# 2. Weekly progress - the email no competitor can write
# --------------------------------------------------------------------------

#: Study language names for subject lines and copy.
LANG_NAMES = {"ja": "Japanese"}


def _clip(title, limit=60):
    """A place title short enough for one line of an email row."""
    title = " ".join(str(title).split())
    return title if len(title) <= limit else title[: limit - 3].rstrip() + "..."


def _words(n):
    return f"{n} word" if n == 1 else f"{n} words"


def weekly_digest_email(stats, unsubscribe_url):
    """
    stats: {
      lang (ja|ko|zh, default ja), words_learned, kanji_learned (None hides
      the row), reviews_done, active_days, coverage_pct, coverage_delta,
      top_content (str|None), and what Hanabira saw this week:
      words_met, words_mined, grammar_practised,
      top_places [{title, words, path|None}]
    }
    """
    url = f"{base_url()}/user-dashboard"
    language = LANG_NAMES.get(stats.get("lang") or "ja", "Japanese")
    coverage_pct = stats.get("coverage_pct")
    coverage_delta = stats.get("coverage_delta")
    met = int(stats.get("words_met") or 0)
    met_is_hero = False

    # The hero is coverage when we have it - that is the honest comprehension
    # metric (§2), worded like the dashboard's Understanding card. Otherwise
    # fall back to words learned.
    if coverage_pct is not None:
        hero = _hero_number(f"{coverage_pct}%", f"of what's said in our {language} videos is in words you know")
        if coverage_delta:
            sign = "+" if coverage_delta > 0 else ""
            hero += (
                f'<p style="margin:0 0 18px 0;text-align:center;font-size:13px;color:{MUTED};">'
                f'<span style="color:#15803d;font-weight:600;">{sign}{coverage_delta} points</span> in the last 7 days</p>'
            )
    elif stats.get("words_learned") or not met:
        hero = _hero_number(stats.get("words_learned", 0), "words learned this week")
    else:
        # Nothing learned yet, but Hanabira saw them read: say that instead
        # of a zero.
        hero = _hero_number(met, "words met in what you read and watched")
        met_is_hero = True

    rows = [
        ("Words learned", stats.get("words_learned", 0)),
        ("Kanji learned", stats.get("kanji_learned", 0)),
        ("Words met while reading and watching", met),
        ("Words mined", stats.get("words_mined") or 0),
        ("Grammar points practised", stats.get("grammar_practised") or 0),
        ("Reviews completed", stats.get("reviews_done", 0)),
        ("Days studied", f"{stats.get('active_days', 0)} / 7"),
    ]
    # The tracking rows only appear when there is something to report.
    hidden = {label for label, value in rows[2:5] if not value}
    if met_is_hero:
        hidden.add("Words met while reading and watching")
    if "kanji_learned" in stats and stats["kanji_learned"] is None:
        hidden.add("Kanji learned")
    rows = [row for row in rows if row[0] not in hidden]
    row_html = "".join(
        f'<tr>'
        f'<td style="padding:9px 0;border-bottom:1px solid {LINE};font-size:14px;color:{BODY};">{label}</td>'
        f'<td align="right" style="padding:9px 0;border-bottom:1px solid {LINE};font-size:14px;font-weight:600;color:{INK};">{value}</td>'
        f"</tr>"
        for label, value in rows
    )

    places = [p for p in (stats.get("top_places") or []) if p.get("title") and p.get("words")]
    places_html = ""
    if places:
        items = ""
        for place in places:
            title = _html.escape(_clip(place["title"]))
            if place.get("path"):
                href = _html.escape(f"{base_url()}{place['path']}", quote=True)
                title = f'<a href="{href}" style="color:{INK};text-decoration:none;">{title}</a>'
            items += (
                f'<tr>'
                f'<td style="padding:6px 0;font-size:14px;color:{BODY};">{title}</td>'
                f'<td align="right" style="padding:6px 0 6px 12px;font-size:13px;color:{MUTED};white-space:nowrap;">{_words(place["words"])}</td>'
                f"</tr>"
            )
        places_html = (
            f'<p style="margin:22px 0 4px 0;font-size:12px;letter-spacing:0.04em;text-transform:uppercase;color:{MUTED};">Where you met them</p>'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{items}</table>'
        )

    tail = ""
    if stats.get("top_content"):
        tail = (
            f'<p style="margin:18px 0 0 0;font-size:14px;line-height:1.6;color:{BODY};">'
            f"Closest to your level right now: <strong style=\"color:{INK};\">{stats['top_content']}</strong>.</p>"
        )

    content = (
        hero
        + f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{row_html}</table>'
        + places_html
        + tail
        + _button(url, "See your dashboard")
    )
    subject = f"Your week in {language}"
    html = _shell(
        subject,
        "Your weekly Hanabira progress",
        content,
        unsubscribe_url,
        "You get this because weekly progress emails are on",
    )
    text_rows = "\n".join(f"- {label}: {value}" for label, value in rows)
    text_places = "".join(
        f"\n- {_clip(p['title'])} ({_words(p['words'])})"
        + (f": {base_url()}{p['path']}" if p.get("path") else "")
        for p in places
    )
    text = (
        f"{subject}\n\n"
        + (f"{coverage_pct}% of what's said in our {language} videos is in words you know.\n\n" if coverage_pct is not None else "")
        + (f"{met} words met in what you read and watched.\n\n" if met_is_hero else "")
        + text_rows
        + (f"\n\nWhere you met them:{text_places}" if places else "")
        + f"\n\nDashboard: {url}\n\nUnsubscribe: {unsubscribe_url}\n"
    )
    return subject, html, text
