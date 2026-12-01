"""Single Google Drive browsing layer for the three OT workspace file tabs.

Fotografías, Reportes and Documentos all answer the same question — which
files already live inside *this* OT's Drive structure — so they share one
folder resolution, one listing call and one metadata normalisation.  A mode
only decides which subfolder of the OT is read, which files are acceptable and
how the tab presents them; authentication, paging, OT scoping and the
candidate shape are written once, here.

Drive stays the byte truth: nothing in this module downloads a file or copies
its content anywhere.  It returns references and metadata only.
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
import os
import re
import unicodedata


MODE_PHOTOS = 'photos'
MODE_REPORTS = 'reports'
MODE_DOCUMENTS = 'documents'

#: Browser-renderable images. The photo picker never offers anything else, so
#: a PDF stored beside the photographs cannot be published as evidence.
IMAGE_EXTENSIONS = {
    '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tif', '.tiff',
    '.heic', '.heif', '.svg', '.avif',
}
DRIVE_FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder'
DRIVE_SHORTCUT_MIME_TYPE = 'application/vnd.google-apps.shortcut'
GOOGLE_EXPORTABLE_MIME_TYPES = {
    'application/vnd.google-apps.document',
    'application/vnd.google-apps.spreadsheet',
    'application/vnd.google-apps.presentation',
    'application/vnd.google-apps.drawing',
}


@dataclass(frozen=True)
class DrivePickerMode:
    """What one workspace tab expects to find in the OT's Drive folder."""

    key: str
    label: str
    #: Folder names tried inside the OT folder, best name first.
    folder_names: tuple
    #: Environment variable that may override the preferred folder name.
    env_name: str
    #: How the tab renders the result: a photo gallery or a document list.
    presentation: str
    #: Images belong to Fotografías only; the document tabs exclude them so a
    #: photograph is never published as a report.
    accepts_images: bool
    #: Documentos takes anything related to the OT (images included).
    accepts_any: bool = False


MODES = {
    MODE_PHOTOS: DrivePickerMode(
        key=MODE_PHOTOS,
        label='Fotografías',
        folder_names=('FOTOGRAFIAS',),
        env_name='DRIVE_FOTOGRAFIAS_FOLDER_NAME',
        presentation='gallery',
        accepts_images=True,
    ),
    MODE_REPORTS: DrivePickerMode(
        key=MODE_REPORTS,
        label='Reportes',
        # La carpeta que se agrega dentro de la carpeta de la OT en Drive.
        folder_names=('REPORTE', 'REPORTES'),
        env_name='DRIVE_REPORTES_FOLDER_NAME',
        presentation='documents',
        accepts_images=False,
    ),
    MODE_DOCUMENTS: DrivePickerMode(
        key=MODE_DOCUMENTS,
        label='Documentos',
        folder_names=('DOCUMENTOS', 'OTROS_DOCUMENTOS', 'OTROS DOCUMENTOS'),
        env_name='DRIVE_OTROS_DOCUMENTOS_FOLDER_NAME',
        presentation='documents',
        accepts_images=False,
        accepts_any=True,
    ),
}

#: Tracking category stored in ``documentos_seguimiento`` for each document
#: mode. Fotografías has its own table and is deliberately absent.
DOCUMENT_CATEGORY_MODES = {
    'reportes': MODE_REPORTS,
    'otros': MODE_DOCUMENTS,
}


def get_mode(mode_key):
    mode = MODES.get(str(mode_key or ''))
    if mode is None:
        raise ValueError('La categoría de archivos de Drive no es válida.')
    return mode


def normalize_folder_name(value):
    normalized = unicodedata.normalize('NFKD', str(value or ''))
    normalized = ''.join(
        character for character in normalized
        if not unicodedata.combining(character)
    )
    return re.sub(r'[^A-Z0-9]+', '_', normalized.upper()).strip('_')


def expected_folder_names(mode_key):
    """Folder names accepted for a mode, with the env override first."""
    mode = get_mode(mode_key)
    custom_name = str(os.environ.get(mode.env_name) or '').strip()
    names = list(mode.folder_names)
    if custom_name:
        names.insert(0, custom_name)
    return tuple(dict.fromkeys(names))


def matching_category_folders(service, ot_folder_id, mode_key):
    from controllers.reporte_fotografico_controller import get_drive_subfolders

    expected = {
        normalize_folder_name(name)
        for name in expected_folder_names(mode_key)
    }
    return [
        folder
        for folder in get_drive_subfolders(service, ot_folder_id)
        if normalize_folder_name(folder.get('name')) in expected
    ]


def is_image(file_data):
    name = str(file_data.get('name') or '').strip()
    mime_type = str(file_data.get('mimeType') or '').strip().lower()
    return (
        mime_type.startswith('image/')
        or Path(name).suffix.lower() in IMAGE_EXTENSIONS
    )


def is_allowed_document(file_data):
    """A document candidate: named, real, not a folder/shortcut, not an image."""
    name = str(file_data.get('name') or '').strip()
    mime_type = str(file_data.get('mimeType') or '').strip().lower()

    if not name or not file_data.get('id'):
        return False
    if is_image(file_data):
        return False
    return mime_type not in {DRIVE_FOLDER_MIME_TYPE, DRIVE_SHORTCUT_MIME_TYPE}


def is_allowed_photo(file_data):
    """A photo candidate: an actual image Drive can render as a thumbnail."""
    if not str(file_data.get('name') or '').strip() or not file_data.get('id'):
        return False
    return is_image(file_data)


def is_any_file(file_data):
    """Any real file (Documentos): named, with an id, not a folder or shortcut."""
    mime_type = str(file_data.get('mimeType') or '').strip().lower()
    if not str(file_data.get('name') or '').strip() or not file_data.get('id'):
        return False
    return mime_type not in {DRIVE_FOLDER_MIME_TYPE, DRIVE_SHORTCUT_MIME_TYPE}


def accepts(mode_key, file_data):
    mode = get_mode(mode_key)
    if mode.accepts_any:
        return is_any_file(file_data)
    if mode.accepts_images:
        return is_allowed_photo(file_data)
    return is_allowed_document(file_data)


def is_previewable(file_data):
    mime_type = str(file_data.get('mimeType') or '').lower()
    name = str(file_data.get('name') or '')
    return (
        mime_type == 'application/pdf'
        or mime_type in GOOGLE_EXPORTABLE_MIME_TYPES
        or name.lower().endswith('.pdf')
        or mime_type in {'image/jpeg', 'image/png', 'image/webp', 'image/gif'}
        or Path(name).suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp', '.gif'}
    )


def is_safe_preview_image(file_data):
    """Raster images are safe for the internal viewer; SVG is deliberately excluded."""
    mime_type = str(file_data.get('mimeType') or '').lower()
    suffix = Path(str(file_data.get('name') or '')).suffix.lower()
    return (
        mime_type in {'image/jpeg', 'image/png', 'image/webp', 'image/gif'}
        or suffix in {'.jpg', '.jpeg', '.png', '.webp', '.gif'}
    )


def safe_size(value):
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed >= 0 else None


def capture_details(file_data):
    """Capture in UTC and provenance, never the time a file reached Drive.

    An unzoned EXIF clock is a plant wall clock. The configured plant offset
    makes that interpretation explicit and independent of the server timezone.
    Historical rows are not rewritten; their unknown provenance stays unknown.
    """
    from services.photo_dates import capture_from_filename
    from utils.plant_time import PLANT_UTC_OFFSET
    metadata = file_data.get('imageMediaMetadata')
    exif_time = metadata.get('time') if isinstance(metadata, dict) else None
    if exif_time:
        for pattern in ('%Y:%m:%d %H:%M:%S%z', '%Y:%m:%d %H:%M:%S'):
            try:
                parsed = datetime.strptime(str(exif_time).strip(), pattern)
            except ValueError:
                continue
            if parsed.tzinfo is not None:
                return parsed.astimezone(timezone.utc).replace(tzinfo=None), 'exif_offset'
            return parsed - PLANT_UTC_OFFSET, 'exif_plant'
    named = capture_from_filename(file_data.get('name'))
    if named is not None:
        return named, 'timestamp'
    return None, None


def capture_datetime(file_data):
    return capture_details(file_data)[0]


def normalize_candidate(file_data, source, mode_key):
    """The one candidate shape every tab consumes."""
    mode = get_mode(mode_key)
    captured = capture_datetime(file_data) if mode.accepts_images else None
    return {
        'id': file_data['id'],
        'name': file_data['name'],
        'mime_type': file_data.get('mimeType') or 'application/octet-stream',
        'size': safe_size(file_data.get('size')),
        'modified_time': file_data.get('modifiedTime'),
        'capture_date': captured.replace(tzinfo=timezone.utc).isoformat() if captured else None,
        'created_time': file_data.get('createdTime'),
        'previewable': is_previewable(file_data),
        'thumbnail_url': str(file_data.get('thumbnailLink') or '').replace('=s220', '=s600') or None,
        'folder_id': source['id'],
        'folder_name': source['name'],
        'location_label': source['location_label'],
    }


def _empty_result():
    return {
        'folder_found': False,
        'ot_folder_found': False,
        'category_folder_found': False,
        'folder_id': None,
        'folder_name': None,
        'source_folders': [],
        'files': [],
    }


def _list_photo_candidates(service, ot_code):
    """Photographs offered by the picker.

    Delegates to ``get_unique_images_for_ot`` on purpose: the publish endpoint
    validates the operator's selection against that exact function, so reusing
    it is what guarantees the picker can never offer a file the save would
    reject.
    """
    from controllers.reporte_fotografico_controller import (
        get_ot_drive_folder,
        get_unique_images_for_ot,
    )

    ot_folder_id, ot_folder_name = get_ot_drive_folder(service, ot_code)
    if not ot_folder_id:
        return _empty_result(), []

    folder_found, images = get_unique_images_for_ot(service, ot_code)
    source = {
        'id': ot_folder_id,
        'name': ot_folder_name,
        'location_label': ot_folder_name or 'Carpeta de la OT',
    }
    result = {
        'folder_found': bool(folder_found),
        'ot_folder_found': True,
        'category_folder_found': bool(folder_found),
        'folder_id': ot_folder_id,
        'folder_name': ot_folder_name,
        'source_folders': [source],
    }
    return result, [(image, source) for image in images]


def _list_document_candidates(service, ot_code, mode_key):
    """Documents offered by the picker for one of the two document tabs.

    The themed subfolder is preferred; an OT migrated from the older layout
    keeps its root folder as the fallback so its existing files stay
    selectable.
    """
    from controllers.reporte_fotografico_controller import (
        _list_drive_files,
        get_ot_drive_folder,
    )

    ot_folder_id, ot_folder_name = get_ot_drive_folder(service, ot_code)
    if not ot_folder_id:
        return _empty_result(), []

    category_folders = matching_category_folders(service, ot_folder_id, mode_key)
    if category_folders:
        source_folders = [
            {
                'id': folder.get('id'),
                'name': folder.get('name'),
                'location_label': folder.get('name') or 'Subcarpeta',
            }
            for folder in category_folders
            if folder.get('id')
        ]
    else:
        source_folders = [
            {
                'id': ot_folder_id,
                'name': ot_folder_name,
                'location_label': 'Carpeta principal de la OT (estructura anterior)',
            },
        ]

    pairs = []
    for source in source_folders:
        query = (
            f"'{source['id']}' in parents and "
            f"mimeType!='{DRIVE_FOLDER_MIME_TYPE}' and trashed=false"
        )
        for file_data in _list_drive_files(
            service,
            query,
            'id, name, mimeType, size, modifiedTime, parents',
            order_by='name',
        ):
            pairs.append((file_data, source))

    result = {
        'folder_found': True,
        'ot_folder_found': True,
        'category_folder_found': bool(category_folders),
        'folder_id': ot_folder_id,
        'folder_name': ot_folder_name,
        'source_folders': source_folders,
    }
    return result, pairs


def list_ot_drive_candidates(service, ot_code, mode_key):
    """Every selectable file inside one OT's Drive folder, for one tab.

    The OT folder is resolved from the configured annual root, so a file
    belonging to another OT is never reachable — a mode narrows the search, it
    never widens it.
    """
    mode = get_mode(mode_key)
    ot_code = str(ot_code or '').strip()

    if mode.accepts_images:
        result, pairs = _list_photo_candidates(service, ot_code)
    else:
        result, pairs = _list_document_candidates(service, ot_code, mode.key)
    if not result.get('ot_folder_found'):
        return result

    candidates = []
    seen_ids = set()
    for file_data, source in pairs:
        if not accepts(mode.key, file_data):
            continue
        file_id = file_data.get('id')
        if not file_id or file_id in seen_ids:
            continue
        seen_ids.add(file_id)
        candidates.append(normalize_candidate(file_data, source, mode.key))

    candidates.sort(key=lambda item: str(item.get('name') or '').casefold())
    result['files'] = candidates
    return result


def _listing_kind(mode_key):
    return f'picker-{mode_key}'


def remember_candidate_thumbnails(ot_code, mode_key, result):
    """Guarda el enlace de miniatura de Drive de cada candidato listado.

    El navegador no puede pedir el `thumbnailLink` de Google (la política de
    seguridad sólo admite imágenes del mismo origen y el enlace exige sesión de
    Google), así que TSM Core sirve la miniatura. Guardar el enlace del listado
    permite validar que el archivo es de esta OT y pedirlo con una sola llamada.
    """
    from controllers.reporte_fotografico_controller import _store_drive_listing

    links = {
        str(file_data.get('id')): file_data.get('thumbnail_url')
        for file_data in result.get('files', [])
        if file_data.get('id') and file_data.get('thumbnail_url')
    }
    _store_drive_listing(_listing_kind(mode_key), ot_code, links)
    return links


def candidate_thumbnail_link(service, ot_code, mode_key, file_id):
    """El enlace de miniatura de un candidato de esta OT, o None si no lo es."""
    from controllers.reporte_fotografico_controller import _cached_drive_listing

    links = _cached_drive_listing(_listing_kind(mode_key), ot_code)
    if links is None:
        links = remember_candidate_thumbnails(
            ot_code, mode_key, list_ot_drive_candidates(service, ot_code, mode_key),
        )
    return links.get(str(file_id))


def serve_thumbnails_from(result, url_for_file):
    """Reemplaza el enlace de Google de cada candidato por la ruta propia."""
    for file_data in result.get('files', []):
        if file_data.get('thumbnail_url'):
            file_data['thumbnail_url'] = url_for_file(file_data['id'])
    return result
