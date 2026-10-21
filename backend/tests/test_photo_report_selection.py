"""A photograph can belong to only one process in a report."""

import pytest

from controllers.reporte_fotografico_controller import _parse_selected_images


@pytest.mark.parametrize('image_id', ['drive-photo-1', 'local_abc123'])
def test_one_photo_cannot_be_assigned_to_two_processes(image_id):
    with pytest.raises(ValueError, match='más de un proceso'):
        _parse_selected_images([
            f'HABILITADO::{image_id}::foto.jpg',
            f'ARMADO::{image_id}::foto-renombrada.jpg',
        ])


def test_repeated_photo_in_one_process_is_included_once_even_with_another_label():
    selected = _parse_selected_images([
        'HABILITADO::drive-photo-1::foto.jpg',
        'HABILITADO::drive-photo-1::foto.jpg',
        'HABILITADO::drive-photo-1::otro-nombre.jpg',
    ])
    assert [(item['process_name'], item['image_id'], item['image_label']) for item in selected] == [
        ('HABILITADO', 'drive-photo-1', 'foto.jpg'),
    ]


def test_distinct_photos_keep_their_process_and_selection_order():
    selected = _parse_selected_images([
        'HABILITADO::drive-photo-1::foto.jpg',
        'ARMADO::drive-photo-2::foto.jpg',
        'ARMADO::local_abc123::foto-local.jpg',
    ])
    assert [(item['process_name'], item['image_id']) for item in selected] == [
        ('HABILITADO', 'drive-photo-1'), ('ARMADO', 'drive-photo-2'), ('ARMADO', 'local_abc123'),
    ]
