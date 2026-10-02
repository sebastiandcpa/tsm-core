"""Los logs del agente de asistencia no crecen sin límite."""

from scripts.supervise_attendance_agent import rotate


def test_rota_al_pasar_el_limite_y_conserva_tres_generaciones(tmp_path):
    log = tmp_path / 'attendance_agent.log'
    for generation in range(5):
        log.write_bytes(f'vuelta {generation}\n'.encode() * 10)
        assert rotate(log, max_bytes=50, keep=3) is True
    assert not log.exists()
    assert sorted(path.name for path in tmp_path.iterdir()) == [
        'attendance_agent.log.1', 'attendance_agent.log.2', 'attendance_agent.log.3',
    ]
    # La más reciente queda en .1; la más antigua conservada es la vuelta 2.
    assert (tmp_path / 'attendance_agent.log.1').read_text().startswith('vuelta 4')
    assert (tmp_path / 'attendance_agent.log.3').read_text().startswith('vuelta 2')


def test_un_log_pequeno_o_inexistente_no_se_toca(tmp_path):
    log = tmp_path / 'attendance_agent.log'
    assert rotate(log, max_bytes=50) is False
    log.write_bytes(b'corto\n')
    assert rotate(log, max_bytes=50) is False
    assert log.read_bytes() == b'corto\n'
