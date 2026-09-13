"""El extractor, contra la Orden de Trabajo real.

El material de prueba es el PDF auténtico de la OT 2026-0133, no uno fabricado
para la ocasión. Un extractor probado sólo contra documentos que uno mismo
inventó demuestra que funciona con lo que uno imaginó, y este formato trae
cosas que nadie imaginaría: dibuja cada celda dos veces, parte las etiquetas en
varias líneas, escribe «Cilente» donde quiso decir «Cliente» y fecha con el
mes abreviado peruano, «Set».

Lo que estas pruebas protegen por encima de todo es la abstención: un campo que
el documento deja en blanco tiene que llegar como ``None``, nunca como cero ni
como «NO». Perder esa diferencia convierte «el documento no lo dice» en «el
documento dice que no», que es una afirmación que nadie hizo.
"""

from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from services import ot_document_extractor as extractor

PDF_REAL = Path(__file__).resolve().parent / 'fixtures' / 'ot_2026-0133.pdf'


@pytest.fixture(scope='module')
def analisis():
    return extractor.extraer(PDF_REAL.read_bytes())


def valor(analisis, campo):
    return analisis.campos[campo].valor


# --- el documento real -------------------------------------------------------

def test_the_document_is_read(analisis):
    assert analisis.estado == extractor.ESTADO_ANALIZADO
    assert analisis.paginas == 1
    assert analisis.aviso is None


@pytest.mark.parametrize('campo,esperado', [
    ('doc_tipo', 'ORDEN DE TRABAJO'),
    ('doc_numero', '2026-0133'),
    ('doc_fecha_emision', date(2026, 9, 11)),
    ('cantidad', 1),
    ('lugar_entrega', 'TOP SOLUTION'),
    ('area_responsable', 'PRODUCCION'),
    ('doc_fecha_inicio', date(2026, 9, 11)),
    ('doc_fecha_termino', date(2026, 9, 13)),
])
def test_each_general_field(analisis, campo, esperado):
    assert valor(analisis, campo) == esperado
    assert analisis.campos[campo].confianza == extractor.CONFIANZA_CELDA


def test_the_supply_description_comes_from_the_box_below_its_heading(analisis):
    """«Suministro» rotula un recuadro, no tiene valor a su derecha."""
    assert valor(analisis, 'suministro') == (
        'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV. (OT 26-0092)'
    )


# --- la errata de la plantilla -----------------------------------------------

def test_the_client_is_found_despite_the_typo_in_the_template(analisis):
    """El documento dice «Cilente». La plantilla, no este ejemplar."""
    assert valor(analisis, 'cliente_documental') == 'MORA HOUSE CONSTRUCTOR S.A.C.'


def test_a_value_found_through_a_typo_is_not_reported_as_certain(analisis):
    """Acertamos, pero no con certeza: tiene que verse en la revisión."""
    campo = analisis.campos['cliente_documental']
    assert campo.confianza == extractor.CONFIANZA_ALIAS
    assert campo.metodo == extractor.METODO_ALIAS


def test_a_multi_line_value_is_joined(analisis):
    """«MORA HOUSE CONSTRUCTOR» y «S.A.C.» son dos líneas de la misma celda."""
    assert 'CONSTRUCTOR S.A.C.' in valor(analisis, 'cliente_documental')


# --- lo que el documento no dice ---------------------------------------------

@pytest.mark.parametrize('campo', [
    'ruc_cliente', 'doc_presupuesto', 'doc_orden_compra',
])
def test_a_blank_text_field_is_none_and_not_an_empty_guess(analisis, campo):
    assert valor(analisis, campo) is None
    assert analisis.campos[campo].metodo == extractor.METODO_NO_ENCONTRADO


@pytest.mark.parametrize('campo', ['peso_acero_kg', 'peso_perneria_kg'])
def test_an_absent_weight_is_none_and_never_zero(analisis, campo):
    """Un peso que el documento no declara no es un peso de cero kilos."""
    assert valor(analisis, campo) is None


def test_an_empty_cell_does_not_take_the_next_label_as_its_value(analisis):
    """El fallo más traicionero de este formato.

    Si la celda de valor está vacía y se sigue buscando, se acaba tomando la
    etiqueta siguiente —o la sección de abajo— como si fuera el dato. Sale un
    RUC que dice «Suministro» y parece correcto.
    """
    for campo in ('ruc_cliente', 'doc_orden_compra', 'doc_presupuesto'):
        assert valor(analisis, campo) is None


# --- alcance, en tres estados ------------------------------------------------

def test_the_scope_indicators(analisis):
    esperado = {
        'tratamiento': True, 'accesorios': False, 'perneria': False,
        'plantilla': False, 'pintura': False, 'sistema': False,
        'montaje': False, 'transporte': True,
    }
    obtenido = {nombre: valor(analisis, nombre) for nombre in esperado}
    assert obtenido == esperado


def test_no_and_not_reported_are_different_things():
    """La distinción entera del alcance, en una línea."""
    assert extractor.parse_tres_estados('NO') is False
    assert extractor.parse_tres_estados('') is None
    assert extractor.parse_tres_estados(None) is None
    assert extractor.parse_tres_estados('SI') is True


def test_an_unexpected_mark_is_not_forced_into_a_yes_or_a_no():
    assert extractor.parse_tres_estados('QUIZÁ') is None


# --- Sub-OT ------------------------------------------------------------------

def test_the_sub_ot_table_is_a_collection(analisis):
    assert analisis.sub_ot == [{
        'numero': '2026-0133-1',
        'descripcion': 'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV. (OT 26-0092)',
        'cantidad': 1,
    }]


def test_the_scope_block_below_is_not_read_as_more_sub_ot(analisis):
    """El barrido tiene que parar al acabarse la tabla.

    Debajo viene «SI | Accesorios | NO | Perneria», que repartido en tres
    columnas parece una fila perfectamente válida.
    """
    assert len(analisis.sub_ot) == 1
    assert all(fila['numero'].startswith('2026-') for fila in analisis.sub_ot)


# --- fechas ------------------------------------------------------------------

@pytest.mark.parametrize('crudo,esperado', [
    ('11/09/2026', date(2026, 9, 11)),
    ('11-09-2026', date(2026, 9, 11)),
    ('11-Set-26', date(2026, 9, 11)),      # el mes peruano
    ('11-Sep-26', date(2026, 9, 11)),
    ('1-ENE-2027', date(2027, 1, 1)),
    ('13-Set-26', date(2026, 9, 13)),
])
def test_the_date_formats_the_documents_actually_use(crudo, esperado):
    assert extractor.parse_fecha(crudo) == esperado


@pytest.mark.parametrize('crudo', [
    '', None, '11-Xyz-26', '32/09/2026', '11 de setiembre', 'pendiente', '2026',
])
def test_a_date_that_does_not_fit_is_discarded_instead_of_guessed(crudo):
    assert extractor.parse_fecha(crudo) is None


# --- números -----------------------------------------------------------------

@pytest.mark.parametrize('crudo,esperado', [
    ('1.234,56', Decimal('1234.56')),
    ('1,234.56', Decimal('1234.56')),
    ('750', Decimal('750')),
    ('750 kg', Decimal('750')),
])
def test_the_weight_separators_both_ways(crudo, esperado):
    assert extractor.parse_decimal(crudo) == esperado


@pytest.mark.parametrize('crudo', ['', None, 'n/a', '-', 'por definir'])
def test_a_weight_that_is_not_a_number_is_none(crudo):
    assert extractor.parse_decimal(crudo) is None


# --- lo que no se puede leer -------------------------------------------------

def test_a_pdf_without_a_text_layer_says_so_instead_of_returning_nothing():
    """Un documento escaneado no da nada, y decirlo es la respuesta correcta.

    Devolver campos vacíos sería indistinguible de un análisis correcto de un
    documento en blanco. Aquí no se hace reconocimiento óptico.
    """
    from pypdf import PdfWriter

    from io import BytesIO

    escritor = PdfWriter()
    escritor.add_blank_page(width=595, height=842)
    buffer = BytesIO()
    escritor.write(buffer)

    resultado = extractor.extraer(buffer.getvalue())

    assert resultado.estado == extractor.ESTADO_SIN_TEXTO
    assert 'manualmente' in resultado.aviso
    assert resultado.campos == {}


def test_a_file_that_is_not_a_pdf_is_reported_not_raised():
    resultado = extractor.extraer(b'esto no es un PDF, es un texto cualquiera')

    assert resultado.estado == extractor.ESTADO_ERROR
    assert resultado.aviso


def test_an_empty_file_is_reported():
    assert extractor.extraer(b'').estado == extractor.ESTADO_ERROR


# --- el contrato de salida ---------------------------------------------------

def test_the_result_serializes_to_something_an_api_can_return(analisis):
    payload = analisis.to_dict()

    assert payload['estado'] == 'ANALIZADO'
    assert payload['analizador_version'] == extractor.ANALIZADOR_VERSION
    # Las fechas salen en ISO y los decimales en float: nada que json no sepa.
    assert payload['campos']['doc_fecha_emision']['valor'] == '2026-09-11'
    assert payload['campos']['ruc_cliente']['valor'] is None
    assert payload['sub_ot'][0]['cantidad'] == 1


def test_the_analyser_version_travels_with_the_result(analisis):
    """Sin ella, un reanálisis posterior no es comparable con éste."""
    assert analisis.analizador_version == extractor.ANALIZADOR_VERSION


def test_only_confident_enough_fields_are_meant_to_prefill(analisis):
    assert analisis.campos['doc_numero'].utilizable is True
    assert analisis.campos['cliente_documental'].utilizable is True
    assert analisis.campos['ruc_cliente'].utilizable is False


# --- Sub-OT en un único rectángulo (OT 2026-0119) -----------------------------

PDF_0119 = Path(__file__).resolve().parent / 'fixtures' / 'ot_2026-0119.pdf'


def test_sub_ot_rows_drawn_inside_one_tall_cell_are_still_separate_rows():
    """En esta plantilla todas las filas viven en un solo rectángulo alto.

    Leer «una celda = una fila» fundía las dos Sub-OT en una: números juntos,
    la descripción de la primera perdida y cantidad 63 en lugar de 6 y 3.
    """
    analisis = extractor.extraer(PDF_0119.read_bytes())

    assert [fila['numero'] for fila in analisis.sub_ot] == ['2026-0119-1', '2026-0119-2']
    assert [fila['cantidad'] for fila in analisis.sub_ot] == [6, 3]
    assert analisis.sub_ot[0]['descripcion'].startswith('Suministro de 06 TV')
    assert analisis.sub_ot[0]['descripcion'].endswith('02 TV 42')
    assert analisis.sub_ot[1]['descripcion'] == 'Suministro de 3 cercos, mallas y EEMM'


def test_a_description_wrapped_onto_a_second_line_stays_in_its_row():
    """Una línea sin número ni cantidad continúa la descripción de su fila."""
    from io import BytesIO

    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    textos = [
        (45, 780, 'Num Sub OT'), (150, 780, 'Descripcion Sub OT'), (450, 780, 'Cantidad'),
        (45, 750, '2026-0300-1'), (150, 750, 'POSTE DE 12 M'), (455, 750, '2'),
        (150, 738, 'CON BASE Y PERNOS'),
        (45, 720, '2026-0300-2'), (150, 720, 'CERCO PERIMETRICO'), (455, 720, '5'),
    ]
    operaciones = [
        '40 772 500 22 re S',
        '40 700 500 72 re S',
    ] + [
        f'BT /F1 8 Tf 1 0 0 1 {x} {y} Tm ({texto}) Tj ET' for x, y, texto in textos
    ]
    escritor = PdfWriter()
    pagina = escritor.add_blank_page(width=595, height=842)
    fuente = DictionaryObject({
        NameObject('/Type'): NameObject('/Font'),
        NameObject('/Subtype'): NameObject('/Type1'),
        NameObject('/BaseFont'): NameObject('/Helvetica'),
    })
    pagina[NameObject('/Resources')] = DictionaryObject({
        NameObject('/Font'): DictionaryObject({NameObject('/F1'): escritor._add_object(fuente)}),
    })
    flujo = DecodedStreamObject()
    flujo.set_data(chr(10).join(operaciones).encode('latin-1'))
    pagina[NameObject('/Contents')] = escritor._add_object(flujo)
    buffer = BytesIO()
    escritor.write(buffer)

    assert extractor.extraer(buffer.getvalue()).sub_ot == [
        {'numero': '2026-0300-1', 'descripcion': 'POSTE DE 12 M CON BASE Y PERNOS', 'cantidad': 2},
        {'numero': '2026-0300-2', 'descripcion': 'CERCO PERIMETRICO', 'cantidad': 5},
    ]
