"""When a tracking photograph was taken, and how that instant is published.

Two problems live here.

The first is the timezone contract. ``fotos_seguimiento.fecha_actualizacion``
holds a *naive* UTC datetime (see ``utc_now``), and ``datetime.isoformat`` on a
naive value emits ``2026-09-08T20:26:00`` with no offset at all. A browser reads
that as local time, so a photograph published at 3:26 p.m. in Lima was shown as
8:26 p.m. — the five hours the operator reported. Nothing is corrected by
arithmetic; the instant is simply published with the marker it always had.

The second is the meaning of the date. The Timestamp camera app names its files
after the moment of capture, in Unix milliseconds — ``1786980558188.jpg`` is
2026-08-17 15:29:18.188 UTC. Publishing such a file to TSM months later must not
move it to the day it was linked. When the name carries no such instant there is
    nothing to recover from the name; a newly verified EXIF capture may supply
    the instant, otherwise the answer is the day the operator published it.

The display timezone (America/Lima) is applied by the browser, which always
carries a full timezone database; the server stays zone-free and only ever
speaks UTC.
"""

import re
from datetime import datetime, timezone

#: Exactly thirteen digits and nothing else before the extension. A looser rule
#: would read ``d3d7a188-663b-433e-8776-...`` or an ordinary ``20260817.jpg`` as
#: an instant and invent a capture date for a photograph that never reported one.
EPOCH_MS_BASENAME = re.compile(r'^(\d{13})$')

#: A 13-digit number is only an epoch if it lands in a plausible window. The
#: check exists so a future widening of the pattern cannot silently accept
#: nonsense, and so a corrupt name cannot date a photograph to the year 12000.
MIN_CAPTURE_YEAR = 2000
MAX_CAPTURE_YEAR = 2100

#: What the effective date of a photograph means, for the card to label.
SOURCE_CAPTURE = 'capture'
SOURCE_UPLOAD = 'upload'


def capture_from_filename(name):
    """The capture instant encoded in a Timestamp-app filename, as naive UTC.

    ``None`` for every other name, including UUIDs, ordinary camera names and
    numbers of any other length.
    """
    text = str(name or '').strip()
    if not text:
        return None
    # Drive reports a bare name; anything before a separator would be a path
    # segment and never part of the instant.
    stem = text.rsplit('/', 1)[-1]
    dot = stem.rfind('.')
    if dot > 0:
        stem = stem[:dot]
    match = EPOCH_MS_BASENAME.match(stem)
    if not match:
        return None
    try:
        moment = datetime.fromtimestamp(int(match.group(1)) / 1000, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None
    if not (MIN_CAPTURE_YEAR <= moment.year <= MAX_CAPTURE_YEAR):
        return None
    return moment.replace(tzinfo=None)


def to_utc_iso(value):
    """A stored datetime as an offset-aware ISO string, or ``None``.

    Naive values are the UTC this schema stores; aware values are converted
    rather than trusted, so one shape reaches the client either way.
    """
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc).isoformat()
    return value.astimezone(timezone.utc).isoformat()


def effective_photo_date(name, published_at, verified_capture=None):
    """The date a photograph belongs to, and what that date means.

    Priority is the one the operators asked for: a filename that carries the
    moment of capture wins, followed by capture with recorded provenance;
    otherwise the photograph is dated by publication in TSM. Returns
    ``(iso, source)``. Historical captures of unknown origin are not inferred.
    """
    captured = capture_from_filename(name)
    if captured is not None:
        return (to_utc_iso(captured), SOURCE_CAPTURE)
    if verified_capture is not None:
        return (to_utc_iso(verified_capture), SOURCE_CAPTURE)
    return (to_utc_iso(published_at), SOURCE_UPLOAD)
