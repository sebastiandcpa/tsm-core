"""The date a tracking photograph carries, and the timezone it travels in.

Two operator-visible defects are pinned here.

A photograph published in September was filed under September even when its
filename recorded the moment it was taken in August, because nothing read that
filename. And every instant left the API as a naive string — ``2026-09-08T20:26:00``
with no offset — so a browser read 20:26 UTC as 20:26 local and showed a 3:26
p.m. publication as 8:26 p.m.

Neither is repaired by arithmetic. The instant is published with the marker it
always had, and the capture time is read from the name that already contains it.
"""

from datetime import datetime, timedelta, timezone

import pytest

from services import photo_dates


LIMA = timezone(timedelta(hours=-5))

#: The two files the operator reported, and what they actually encode.
TIMESTAMP_FILES = [
    ('1786980558188.jpg', datetime(2026, 8, 17, 15, 29, 18, 188000)),
    ('1786980312854.jpg', datetime(2026, 8, 17, 15, 25, 12, 854000)),
]


@pytest.mark.parametrize('name, expected_utc', TIMESTAMP_FILES)
def test_a_timestamp_filename_is_the_moment_of_capture(name, expected_utc):
    captured = photo_dates.capture_from_filename(name)

    assert captured == expected_utc
    # The same instant on the plant's clock, which is what the gallery shows.
    lima = captured.replace(tzinfo=timezone.utc).astimezone(LIMA)
    assert (lima.year, lima.month, lima.day) == (2026, 8, 17)
    assert lima.hour == 10


def test_the_two_reported_photographs_land_on_the_same_august_morning():
    """Both files were taken minutes apart, and must group together."""
    first = photo_dates.capture_from_filename('1786980558188.jpg')
    second = photo_dates.capture_from_filename('1786980312854.jpg')

    assert first.replace(tzinfo=timezone.utc).astimezone(LIMA).strftime('%d/%m/%Y %H:%M:%S.%f')[:-3] == (
        '17/08/2026 10:29:18.188'
    )
    assert second.replace(tzinfo=timezone.utc).astimezone(LIMA).strftime('%d/%m/%Y %H:%M:%S.%f')[:-3] == (
        '17/08/2026 10:25:12.854'
    )


@pytest.mark.parametrize('name', [
    'd3d7a188-663b-433e-8776-1a2b3c4d5e6f.jpg',  # a Drive UUID name
    'IMG_20250903_083145_montaje.jpg',           # an ordinary camera name
    'avance-armado.jpg',
    '178698055818.jpg',                          # twelve digits
    '17869805581889.jpg',                        # fourteen digits
    '1786980558188x.jpg',
    'foto 1786980558188.jpg',
    '0000000000000.jpg',                         # 1970: outside the window
    '',
    None,
])
def test_only_a_bare_thirteen_digit_name_is_read_as_an_instant(name):
    """A looser rule would invent a capture date for a photograph without one."""
    assert photo_dates.capture_from_filename(name) is None


def test_a_naive_column_is_published_as_the_utc_it_holds():
    """The five-hour defect: the marker, not the hours, was missing."""
    stored = datetime(2026, 9, 8, 20, 26, 0)

    published = photo_dates.to_utc_iso(stored)

    assert published == '2026-09-08T20:26:00+00:00'
    # Read back, that is 3:26 p.m. in Lima — the time the operator published.
    assert datetime.fromisoformat(published).astimezone(LIMA).hour == 15


def test_an_aware_value_is_converted_rather_than_trusted():
    aware = datetime(2026, 9, 8, 15, 26, 0, tzinfo=LIMA)

    assert photo_dates.to_utc_iso(aware) == '2026-09-08T20:26:00+00:00'
    assert photo_dates.to_utc_iso(None) is None


def test_the_filename_wins_over_the_publication_date():
    iso, source = photo_dates.effective_photo_date(
        '1786980558188.jpg', datetime(2026, 9, 8, 20, 26, 0),
    )

    assert source == photo_dates.SOURCE_CAPTURE
    assert iso == '2026-08-17T15:29:18.188000+00:00'


def test_a_photograph_without_one_is_dated_by_its_publication():
    """No fabricated capture date: the honest answer is when it reached TSM."""
    iso, source = photo_dates.effective_photo_date(
        'd3d7a188-663b-433e-8776-1a2b3c4d5e6f.jpg', datetime(2026, 9, 8, 20, 26, 0),
    )

    assert source == photo_dates.SOURCE_UPLOAD
    assert iso == '2026-09-08T20:26:00+00:00'


def test_no_hour_arithmetic_lives_in_the_date_service():
    """A hardcoded -5 would be wrong the moment Peru or the server moved."""
    from pathlib import Path

    source = Path(photo_dates.__file__).read_text(encoding='utf-8')

    assert 'timedelta(hours=-5)' not in source
    assert 'timedelta(hours=5)' not in source
    assert '18000' not in source
    # The server never names a business timezone at all; the browser converts.
    assert 'ZoneInfo' not in source
