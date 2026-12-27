"""Subtitle languages for the immersion player."""

# Study languages whose subtitles the immersion player loads, and the YouTube
# caption codes each one accepts, in preference order.
SUBTITLE_LANGS = ("ja",)
SUBTITLE_LANG_LABEL = {"ja": "Japanese"}
_CAPTION_CODES = {}


def caption_codes(language):
    """YouTube caption codes to try for `language` (a study language or an
    exact code such as "en-US")."""
    return _CAPTION_CODES.get(language, [language])


def chosen_caption_code(language, available_manual, available_auto):
    """The code YouTube's transcript API picks for `language` - the first
    preferred code with any track, manual before generated - and whether that
    track is native or auto. (None, None) when there is no track."""
    for code in caption_codes(language):
        if code in available_manual:
            return code, "native"
        if code in available_auto:
            return code, "auto"
    return None, None
