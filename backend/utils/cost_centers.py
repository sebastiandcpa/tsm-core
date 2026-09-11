"""Catálogo de centros de costo de TSM.

Fuente de verdad única del proyecto para los códigos CCO/CCA/CCV. No hay copia
en el frontend: la SPA lo consume por `GET /api/v1/cost-centers`, igual que
hace con el resto de catálogos del dominio.

Es un catálogo cerrado y estable de la organización, no datos operativos, así
que vive en código y no en una tabla: no lo mantiene el usuario, no cambia por
OT y no tiene historial. Si algún día la empresa necesita administrarlo desde
la aplicación, esta función pasa a leer la tabla y el resto del sistema no se
entera.
"""

#: Grupos, en el orden en que la organización los enuncia.
GROUPS = (
    ('CC-OPERATIVO', 'Operativo'),
    ('CC-ADMINISTRATIVO', 'Gastos administrativos'),
    ('CC-VENTAS', 'Gastos de ventas'),
)

#: (código, área, grupo). El código es el identificador operativo que se
#: teclea en el requerimiento y el que se imprime en el Excel.
COST_CENTERS = (
    ('CCO-001', 'INGENIERÍA', 'CC-OPERATIVO'),
    ('CCO-002', 'PRODUCCIÓN', 'CC-OPERATIVO'),
    ('CCO-003', 'CALIDAD', 'CC-OPERATIVO'),
    ('CCO-004', 'OPERATIVO GRATING', 'CC-OPERATIVO'),
    ('CCA-001', 'CONTABILIDAD', 'CC-ADMINISTRATIVO'),
    ('CCA-002', 'LOGÍSTICA', 'CC-ADMINISTRATIVO'),
    ('CCA-003', 'RECURSOS HUMANOS', 'CC-ADMINISTRATIVO'),
    ('CCA-004', 'TESORERÍA', 'CC-ADMINISTRATIVO'),
    ('CCA-005', 'ADMINISTRACIÓN', 'CC-ADMINISTRATIVO'),
    ('CCA-006', 'ALMACÉN', 'CC-ADMINISTRATIVO'),
    ('CCA-007', 'ADMINISTRACIÓN GRATING', 'CC-ADMINISTRATIVO'),
    ('CCA-008', 'COSTOS Y PRESUPUESTOS', 'CC-ADMINISTRATIVO'),
    ('CCA-009', 'PLANEAMIENTO Y CONTROL DE LA PRODUCCIÓN', 'CC-ADMINISTRATIVO'),
    ('CCV-001', 'MARKETING', 'CC-VENTAS'),
    ('CCV-002', 'COMERCIAL', 'CC-VENTAS'),
    ('CCV-003', 'COMERCIAL GRATING', 'CC-VENTAS'),
)

#: Longitud máxima del código; la columna de base de datos se dimensiona con
#: holgura sobre este valor.
MAX_CODE_LENGTH = max(len(code) for code, _, _ in COST_CENTERS)

_BY_CODE = {code: (code, area, group) for code, area, group in COST_CENTERS}


def normalize(value):
    """Normaliza lo que teclea el usuario: sin espacios sobrantes y en mayúsculas.

    Devuelve `None` si no hay nada que normalizar. Normalizar NO valida: que el
    texto tenga forma de código no lo convierte en un centro de costo real.
    """
    if value is None:
        return None
    text = str(value).strip().upper()
    return text or None


def find(value):
    """Centro de costo del catálogo, o `None` si el código no existe.

    Devuelve `(codigo, area, grupo)`; sólo se aceptan códigos del catálogo, de
    modo que un `CCO-999` bien formado se rechaza igual que cualquier otro
    texto.
    """
    code = normalize(value)
    if code is None:
        return None
    return _BY_CODE.get(code)


def area_of(code):
    """Área del centro de costo, o `None` si el código no pertenece al catálogo."""
    entry = find(code)
    return entry[1] if entry else None


def as_payload():
    """Catálogo agrupado, listo para serializar hacia la SPA."""
    return [
        {
            'codigo': group_code,
            'nombre': label,
            'centros': [
                {'codigo': code, 'area': area}
                for code, area, group in COST_CENTERS
                if group == group_code
            ],
        }
        for group_code, label in GROUPS
    ]
