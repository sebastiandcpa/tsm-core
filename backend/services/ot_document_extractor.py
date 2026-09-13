"""Lee una Orden de Trabajo en PDF y propone los datos que declara.

Lo que devuelve es una **propuesta**, nunca un dato confirmado. Cada campo
viaja con su confianza y con el método por el que se obtuvo, y un campo que no
se pudo leer con seguridad se deja vacío en vez de adivinarse.

Por qué no se lee el texto a secas
----------------------------------

El orden del texto dentro de un PDF es el orden en que se dibujó, no el orden
en que se lee. En el documento real, «Fecha Emisión» va seguida del *número de
OT*, y el valor de un campo puede estar a decenas de líneas de su etiqueta.
Emparejar por orden de texto produce datos cruzados que parecen correctos.

Lo que sí funciona es la geometría. Estos documentos dibujan su tabla con
rectángulos —236 en el ejemplar de referencia—, así que cada celda existe de
verdad en el archivo. Sabiendo en qué celda cae cada texto, «el valor está en
la celda contigua a la de la etiqueta» deja de ser una heurística de distancias
y pasa a ser una lectura de la maqueta.

Tres detalles del formato real que el algoritmo tiene que tolerar:

* Cada celda se dibuja **dos veces**, relleno y borde, con rectángulos que
  difieren en décimas de punto. Sin deduplicarlos, el texto cae en uno y la
  búsqueda encuentra el otro, que parece una celda vacía.
* Los bordes entre celdas también son rectángulos. Uno demasiado estrecho no
  puede contener un valor: es una línea.
* Etiquetas y valores se parten en varias líneas dentro de la misma celda
  («Número de / OT», «MORA HOUSE CONSTRUCTOR / S.A.C.»).

Un PDF escaneado no tiene capa de texto y aquí no se hace reconocimiento
óptico: se informa ``SIN_TEXTO`` y se pide captura manual. Es preferible a
devolver campos vacíos que parezcan un análisis correcto.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

#: Versión del analizador. Viaja con cada extracción para que un reanálisis
#: posterior sea comparable con el anterior en vez de una incógnita.
ANALIZADOR_VERSION = '1'

ESTADO_ANALIZADO = 'ANALIZADO'
ESTADO_SIN_TEXTO = 'SIN_TEXTO'
ESTADO_ERROR = 'ERROR'

#: Métodos por los que se obtuvo un valor, de más a menos fiable.
METODO_CELDA = 'CELDA'
METODO_ALIAS = 'ALIAS'
METODO_NO_ENCONTRADO = 'NO_ENCONTRADO'

CONFIANZA_CELDA = 1.0
CONFIANZA_ALIAS = 0.6
CONFIANZA_NULA = 0.0

#: Por debajo de esto el formulario no se rellena: se deja el campo vacío para
#: que una persona lo escriba.
CONFIANZA_MINIMA = 0.6

#: Meses en español, incluido el **Set** peruano, que no es «Sep».
MESES = {
    'ENE': 1, 'FEB': 2, 'MAR': 3, 'ABR': 4, 'MAY': 5, 'JUN': 6,
    'JUL': 7, 'AGO': 8, 'SET': 9, 'SEP': 9, 'OCT': 10, 'NOV': 11, 'DIC': 12,
}

#: Un rectángulo más estrecho o más bajo que esto es un borde, no una celda.
MIN_ANCHO_CELDA = 15.0
MIN_ALTO_CELDA = 8.0

#: Dos rectángulos que difieren menos que esto en sus cuatro lados son el mismo.
TOLERANCIA_DUPLICADO = 1.0


class ExtractionError(RuntimeError):
    """El archivo no se pudo abrir como PDF."""


def normalizar(value) -> str:
    """Sin acentos, sin espacios de más y en mayúsculas.

    Es lo que permite que «Área responsable» y «AREA RESPONSABLE» sean la
    misma etiqueta, y lo que hace comparables las etiquetas partidas en varias
    líneas una vez unidas.
    """
    text = unicodedata.normalize('NFKD', str(value or ''))
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return re.sub(r'\s+', ' ', text).strip().upper()


@dataclass(frozen=True)
class Campo:
    """Un valor propuesto, con la constancia de cómo se obtuvo."""

    valor: object = None
    confianza: float = CONFIANZA_NULA
    metodo: str = METODO_NO_ENCONTRADO
    pagina: int | None = None

    @property
    def utilizable(self) -> bool:
        return self.valor is not None and self.confianza >= CONFIANZA_MINIMA

    def to_dict(self) -> dict:
        valor = self.valor
        if isinstance(valor, (date,)):
            valor = valor.isoformat()
        elif isinstance(valor, Decimal):
            valor = float(valor)
        return {
            'valor': valor,
            'confianza': self.confianza,
            'metodo': self.metodo,
            'pagina': self.pagina,
        }


@dataclass
class Extraccion:
    """El resultado completo del análisis de un documento."""

    estado: str
    campos: dict[str, Campo] = field(default_factory=dict)
    sub_ot: list[dict] = field(default_factory=list)
    paginas: int = 0
    analizador_version: str = ANALIZADOR_VERSION
    aviso: str | None = None

    def to_dict(self) -> dict:
        return {
            'estado': self.estado,
            'analizador_version': self.analizador_version,
            'paginas': self.paginas,
            'aviso': self.aviso,
            'campos': {k: v.to_dict() for k, v in self.campos.items()},
            'sub_ot': list(self.sub_ot),
        }


# --- conversión de valores ---------------------------------------------------

def parse_fecha(raw):
    """`11/09/2026` o `11-Set-26` -> date. Cualquier otra cosa, ``None``.

    El documento real usa los dos formatos a la vez: barras para la emisión y
    mes abreviado en español para inicio y término. Una fecha que no encaje en
    ninguno se descarta en lugar de adivinarse.
    """
    text = normalizar(raw)
    if not text:
        return None
    numeric = re.fullmatch(r'(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})', text)
    if numeric:
        day, month, year = (int(g) for g in numeric.groups())
        return _fecha(year, month, day)
    named = re.fullmatch(r'(\d{1,2})[ /-]([A-Z]{3,10})\.?[ /-](\d{2,4})', text)
    if named:
        day, month_name, year = named.groups()
        month = MESES.get(month_name[:3])
        if month is None:
            return None
        return _fecha(int(year), month, int(day))
    return None


def _fecha(year, month, day):
    if year < 100:
        year += 2000
    try:
        return date(year, month, day)
    except ValueError:
        return None


def parse_entero(raw):
    text = normalizar(raw).replace(' ', '')
    if not re.fullmatch(r'-?\d+', text):
        return None
    return int(text)


def parse_decimal(raw):
    """Acepta `1.234,56` y `1,234.56`; devuelve ``None`` si no es un número.

    Ausente es ``None``, nunca cero: un peso que el documento no declara no es
    un peso de cero kilos.
    """
    text = normalizar(raw).replace(' ', '').replace('KG', '')
    if not text:
        return None
    if ',' in text and '.' in text:
        # El separador decimal es el que aparece más a la derecha.
        if text.rfind(',') > text.rfind('.'):
            text = text.replace('.', '').replace(',', '.')
        else:
            text = text.replace(',', '')
    elif ',' in text:
        text = text.replace(',', '.')
    try:
        value = Decimal(text)
    except (InvalidOperation, ValueError):
        return None
    return value if value.is_finite() else None


#: Lo que cuenta como sí y como no. Nada más lo hace.
AFIRMATIVO = {'SI', 'SÍ', 'S', 'X', 'YES'}
NEGATIVO = {'NO', 'N'}


def parse_tres_estados(raw):
    """`SI` -> True, `NO` -> False, vacío -> ``None``.

    ``None`` significa **no informado**, que no es lo mismo que NO. Perder esa
    diferencia convierte «el documento no lo dice» en «el documento dice que
    no», que es una afirmación que nadie hizo.
    """
    text = normalizar(raw)
    if not text:
        return None
    if text in AFIRMATIVO:
        return True
    if text in NEGATIVO:
        return False
    return None


def parse_texto(raw):
    text = re.sub(r'\s+', ' ', str(raw or '')).strip()
    return text or None


# --- la maqueta --------------------------------------------------------------

@dataclass(frozen=True)
class Celda:
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def ancho(self) -> float:
        return self.x1 - self.x0

    @property
    def alto(self) -> float:
        return self.y1 - self.y0

    @property
    def area(self) -> float:
        return self.ancho * self.alto

    def contiene(self, x, y, margen=1.0) -> bool:
        return (self.x0 - margen <= x <= self.x1 + margen
                and self.y0 - margen <= y <= self.y1 + margen)

    def solape_vertical(self, other) -> float:
        return min(self.y1, other.y1) - max(self.y0, other.y0)

    def solape_horizontal(self, other) -> float:
        return min(self.x1, other.x1) - max(self.x0, other.x0)


class Pagina:
    """Una página con sus textos ubicados dentro de las celdas dibujadas."""

    def __init__(self, numero, runs, rects):
        self.numero = numero
        self.runs = runs
        self.celdas = self._depurar(rects)
        self._texto_por_celda = self._ubicar(runs)

    @staticmethod
    def _depurar(rects):
        celdas = []
        for x, y, w, h in rects:
            if w < 3 or h < 3:
                continue
            celda = Celda(x, y, x + w, y + h)
            # El marco que envuelve la página entera no es una celda.
            if celda.ancho > 500 and celda.alto > 300:
                continue
            # Relleno y borde de la misma celda llegan como dos rectángulos
            # casi idénticos; quedarse con los dos rompe la búsqueda.
            if any(
                abs(celda.x0 - o.x0) <= TOLERANCIA_DUPLICADO
                and abs(celda.y0 - o.y0) <= TOLERANCIA_DUPLICADO
                and abs(celda.x1 - o.x1) <= TOLERANCIA_DUPLICADO
                and abs(celda.y1 - o.y1) <= TOLERANCIA_DUPLICADO
                for o in celdas
            ):
                continue
            celdas.append(celda)
        return celdas

    def celda_en(self, x, y):
        """La celda más pequeña que contiene el punto.

        La más pequeña, porque las celdas están anidadas dentro de los marcos
        de sus bloques y el marco no dice nada útil.
        """
        candidatas = [c for c in self.celdas if c.contiene(x, y)]
        return min(candidatas, key=lambda c: c.area) if candidatas else None

    def _ubicar(self, runs):
        agrupado = {}
        for x, y, text in runs:
            # +2 sobre la línea base: el punto de anclaje del texto queda justo
            # en el borde inferior y podría caer fuera de su propia celda.
            celda = self.celda_en(x, y + 2)
            if celda is not None:
                agrupado.setdefault(celda, []).append((y, x, text))
        return agrupado

    def texto(self, celda) -> str:
        """El texto de una celda, en orden de lectura y unido en una línea."""
        partes = sorted(self._texto_por_celda.get(celda, []),
                        key=lambda p: (-p[0], p[1]))
        return ' '.join(p[2] for p in partes).strip()

    @property
    def celdas_con_texto(self):
        return list(self._texto_por_celda)

    def runs_de(self, celda):
        """Los textos de una celda con su posición, en orden de lectura.

        La tabla de Sub-OT no dibuja divisores de columna: una fila entera es
        una sola celda. Para repartirla en columnas hace falta la x de cada
        texto, no el texto ya unido.
        """
        return sorted(self._texto_por_celda.get(celda, []),
                      key=lambda p: (-p[0], p[1]))

    def buscar_etiqueta(self, textos):
        """La celda cuyo texto es exactamente una de estas etiquetas.

        Si hay varias —«Cantidad» aparece en la cabecera general y otra vez en
        la tabla de Sub-OT— gana la más alta de la página, que es la del bloque
        general. La tabla de Sub-OT se lee aparte, por su cabecera.
        """
        objetivos = {normalizar(t) for t in textos}
        encontradas = [c for c in self.celdas_con_texto
                       if normalizar(self.texto(c)) in objetivos]
        if not encontradas:
            return None
        return max(encontradas, key=lambda c: c.y1)

    def valor_de(self, etiqueta):
        """El valor que acompaña a una etiqueta: a su derecha, o debajo.

        Devuelve la cadena vacía cuando la celda existe pero está vacía, que es
        un hecho distinto de no encontrar la celda: significa que el documento
        dejó el campo sin informar.
        """
        derecha = self._contigua_derecha(etiqueta)
        if derecha is not None:
            # Aunque esté vacía. Una celda de valor en blanco es la respuesta
            # —el documento no informó ese campo—, no una razón para seguir
            # buscando: mirar debajo acabaría tomando la sección siguiente.
            return self.texto(derecha)
        abajo = self._contigua_abajo(etiqueta)
        if abajo is not None:
            # Sólo cuando la etiqueta no tiene nada a su derecha: es un rótulo
            # de bloque, como «Suministro» sobre su recuadro.
            return self.texto(abajo)
        return None

    def _contigua_derecha(self, etiqueta):
        mejor = None
        for celda in self.celdas:
            if celda == etiqueta or celda.x0 < etiqueta.x1 - 2:
                continue
            if celda.ancho < MIN_ANCHO_CELDA or celda.alto < MIN_ALTO_CELDA:
                continue
            if celda.solape_vertical(etiqueta) < etiqueta.alto * 0.4:
                continue
            if mejor is None or celda.x0 < mejor.x0:
                mejor = celda
        return mejor

    def _contigua_abajo(self, etiqueta):
        mejor = None
        for celda in self.celdas:
            if celda == etiqueta or celda.y1 > etiqueta.y0 + 2:
                continue
            if celda.ancho < MIN_ANCHO_CELDA or celda.alto < MIN_ALTO_CELDA:
                continue
            if celda.solape_horizontal(etiqueta) < etiqueta.ancho * 0.4:
                continue
            if mejor is None or celda.y1 > mejor.y1:
                mejor = celda
        return mejor


# --- el catálogo de campos ---------------------------------------------------

@dataclass(frozen=True)
class Definicion:
    """Qué buscar, con qué nombres, y cómo convertir lo que se encuentre."""

    etiquetas: tuple
    parser: object
    #: Etiquetas que sabemos que aparecen mal escritas en la plantilla real.
    #: Encontrar por aquí baja la confianza: acertamos, pero no con certeza.
    alias: tuple = ()


#: El documento de referencia trae «Cilente» en lugar de «Cliente». Es una
#: errata de la plantilla, no del ejemplar, así que aparecerá en todos.
CAMPOS = {
    'doc_numero': Definicion(('Numero de OT', 'N de OT', 'Nro OT'), parse_texto),
    'doc_fecha_emision': Definicion(('Fecha Emision',), parse_fecha),
    'cliente_documental': Definicion(('Cliente',), parse_texto, alias=('Cilente',)),
    'ruc_cliente': Definicion(('Ruc Cliente', 'RUC'), parse_texto),
    'doc_presupuesto': Definicion(
        ('Numero Presupuesto', 'Presupuesto'), parse_texto),
    'doc_orden_compra': Definicion(('O / C', 'O/C', 'Orden de Compra'), parse_texto),
    'cantidad': Definicion(('Cantidad',), parse_entero),
    'suministro': Definicion(('Suministro',), parse_texto),
    'lugar_entrega': Definicion(('Lugar de Entrega',), parse_texto),
    'area_responsable': Definicion(('Area responsable',), parse_texto),
    'doc_fecha_inicio': Definicion(('Fecha Inicio',), parse_fecha),
    'doc_fecha_termino': Definicion(('Fecha Termino',), parse_fecha),
    'peso_acero_kg': Definicion(('Peso Acero (kg)', 'Peso Acero'), parse_decimal),
    'peso_perneria_kg': Definicion(
        ('Peso Perneria (kg)', 'Peso Perneria'), parse_decimal),
}

#: Los indicadores de alcance, todos de tres estados.
ALCANCE = {
    'tratamiento': ('Tipo Tratamiento', 'Tratamiento'),
    'accesorios': ('Accesorios',),
    'perneria': ('Perneria',),
    'plantilla': ('Plantilla',),
    'pintura': ('Pintura',),
    'sistema': ('Sistema',),
    'montaje': ('Montaje',),
    'transporte': ('Transporte',),
}
for _nombre, _etiquetas in ALCANCE.items():
    CAMPOS[_nombre] = Definicion(_etiquetas, parse_tres_estados)

#: Tipos de documento que sabemos reconocer por su título.
TIPOS_CONOCIDOS = ('ORDEN DE TRABAJO',)

#: Cabeceras de la tabla de Sub-OT, en el orden de sus columnas.
CABECERA_SUB_OT = ('Num Sub OT', 'Descripcion Sub OT', 'Cantidad')


# --- lectura del archivo -----------------------------------------------------

RE_RECT = re.compile(
    rb'([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+re')


def _leer_paginas(content):
    """Devuelve las páginas con sus textos ubicados y sus celdas."""
    from pypdf import PdfReader
    from io import BytesIO

    try:
        reader = PdfReader(BytesIO(content))
    except Exception as error:  # pypdf lanza tipos variados según el defecto
        raise ExtractionError(str(error)) from error

    paginas = []
    for numero, page in enumerate(reader.pages, 1):
        runs = []

        def visitor(text, cm, tm, font_dict, font_size, _runs=runs):
            limpio = (text or '').strip()
            if limpio:
                _runs.append((round(tm[4], 2), round(tm[5], 2), limpio))

        try:
            page.extract_text(visitor_text=visitor)
            data = page.get_contents()
            crudo = data.get_data() if data is not None else b''
        except Exception as error:
            raise ExtractionError(str(error)) from error

        rects = [tuple(float(n) for n in m) for m in RE_RECT.findall(crudo)]
        paginas.append(Pagina(numero, runs, rects))
    return paginas


def _tipo_documento(paginas):
    """El título del documento: el texto más alto de la primera página."""
    for pagina in paginas:
        if not pagina.runs:
            continue
        _, _, texto = max(pagina.runs, key=lambda r: r[1])
        normalizado = normalizar(texto)
        if normalizado in TIPOS_CONOCIDOS:
            return Campo(normalizado, CONFIANZA_CELDA, METODO_CELDA, pagina.numero)
        if normalizado:
            # Se propone igual, pero marcado para revisión: puede ser otro
            # formulario cuya cabecera todavía no conocemos.
            return Campo(normalizado, CONFIANZA_ALIAS, METODO_ALIAS, pagina.numero)
    return Campo()


def _extraer_campo(paginas, definicion):
    for pagina in paginas:
        for etiquetas, confianza, metodo in (
            (definicion.etiquetas, CONFIANZA_CELDA, METODO_CELDA),
            (definicion.alias, CONFIANZA_ALIAS, METODO_ALIAS),
        ):
            if not etiquetas:
                continue
            etiqueta = pagina.buscar_etiqueta(etiquetas)
            if etiqueta is None:
                continue
            crudo = pagina.valor_de(etiqueta)
            valor = definicion.parser(crudo) if crudo else None
            if valor is None:
                # La etiqueta está pero su celda no dice nada, o dice algo que
                # no convierte. Es un campo sin informar, no un fallo.
                return Campo(None, CONFIANZA_NULA, METODO_NO_ENCONTRADO, pagina.numero)
            return Campo(valor, confianza, metodo, pagina.numero)
    return Campo()


def _extraer_sub_ot(paginas):
    """Las filas de la tabla de Sub-OT, tantas como haya.

    Esta tabla se comporta distinto del resto del documento: **no dibuja los
    divisores entre columnas**, y según la plantilla tampoco los de las filas.
    En unos ejemplares cada fila es su propia celda; en otros todas las filas
    viven dentro de un único rectángulo alto (OT 2026-0119), y una descripción
    puede caer además en un recuadro propio más pequeño. Por eso las filas no se
    toman de las celdas sino de las **líneas de texto**: textos a la misma altura
    son la misma fila, y cada texto va a la columna que empieza a su izquierda.

    El recorrido se limita a la zona de la tabla: las celdas contiguas bajo la
    cabecera con su mismo ancho. Sin esa cota, el barrido seguiría hacia abajo y
    convertiría el bloque de alcance —«SI | Accesorios | NO»— en Sub-OT
    inventadas.
    """
    for pagina in paginas:
        cabecera = _celda_cabecera_sub_ot(pagina)
        if cabecera is None:
            continue
        columnas = _columnas_sub_ot(pagina, cabecera)
        if columnas is None:
            continue
        zona = _zona_sub_ot(pagina, cabecera)
        if zona is None:
            continue
        filas = []
        for linea in _lineas_en(pagina, cabecera, zona):
            numero, descripcion, cantidad = _partes_sub_ot(linea, columnas)
            if not numero and not cantidad and descripcion and filas:
                # Una descripción larga partida en dos líneas: sigue su fila.
                anterior = filas[-1]
                anterior['descripcion'] = parse_texto(
                    f"{anterior['descripcion'] or ''} {descripcion}"
                )
                continue
            if not numero and not descripcion:
                continue
            filas.append({
                'numero': parse_texto(numero),
                'descripcion': parse_texto(descripcion),
                'cantidad': parse_entero(cantidad),
            })
        if filas:
            return filas
    return []


def _celda_cabecera_sub_ot(pagina):
    """La celda que contiene las tres cabeceras juntas."""
    objetivos = [normalizar(t) for t in CABECERA_SUB_OT]
    for celda in pagina.celdas_con_texto:
        texto = normalizar(pagina.texto(celda))
        if all(objetivo in texto for objetivo in objetivos):
            return celda
    return None


def _columnas_sub_ot(pagina, cabecera):
    """La x donde empieza cada columna, leída de los textos de cabecera."""
    xs = []
    for titulo in CABECERA_SUB_OT:
        objetivo = normalizar(titulo)
        encontrada = next(
            (x for _, x, texto in pagina.runs_de(cabecera)
             if normalizar(texto) == objetivo),
            None,
        )
        if encontrada is None:
            return None
        xs.append(encontrada)
    return xs if xs == sorted(xs) else None


def _zona_sub_ot(pagina, cabecera):
    """El alto que ocupa el cuerpo de la tabla: ``(y0, y1)`` o ``None``.

    Las celdas con el ancho de la cabecera, encadenadas hacia abajo sin huecos
    desde ella. Se comparan por solapamiento y no por los bordes exactos: la
    cabecera se dibuja con el borde exterior de la tabla y las filas con el
    interior, que difieren varios puntos.
    """
    anchas = sorted(
        (
            celda for celda in pagina.celdas
            if celda.y1 <= cabecera.y0 + 2
            and celda.alto >= MIN_ALTO_CELDA
            and celda.solape_horizontal(cabecera) >= cabecera.ancho * 0.8
        ),
        key=lambda c: -c.y1,
    )
    borde = cabecera.y0
    y0 = None
    for celda in anchas:
        if celda.y1 < borde - 3:
            break
        y0 = celda.y0 if y0 is None else min(y0, celda.y0)
        borde = min(borde, celda.y0)
    return None if y0 is None else (y0, cabecera.y0)


def _lineas_en(pagina, cabecera, zona):
    """Los textos del cuerpo de la tabla agrupados por línea, de arriba abajo."""
    y0, y1 = zona
    textos = sorted(
        (
            (y, x, texto) for x, y, texto in pagina.runs
            if cabecera.x0 - 2 <= x <= cabecera.x1 + 2
            and y0 - 1 <= y + 2 <= y1 + 1
        ),
        key=lambda r: (-r[0], r[1]),
    )
    lineas = []
    for y, x, texto in textos:
        # Textos de una misma fila pueden diferir en décimas de punto de altura.
        if lineas and abs(lineas[-1][0] - y) <= 3:
            lineas[-1][1].append((x, texto))
        else:
            lineas.append((y, [(x, texto)]))
    return [sorted(partes) for _, partes in lineas]


def _partes_sub_ot(linea, columnas):
    """Reparte los textos de una línea entre las tres columnas."""
    partes = ['', '', '']
    for x, texto in linea:
        indice = 0
        for posicion, inicio in enumerate(columnas):
            if x >= inicio - 3:
                indice = posicion
        partes[indice] = (partes[indice] + ' ' + texto).strip()
    return partes


def extraer(content: bytes) -> Extraccion:
    """Analiza el PDF y devuelve la propuesta, sin tocar la base de datos."""
    if not content:
        return Extraccion(ESTADO_ERROR, aviso='El archivo está vacío.')

    try:
        paginas = _leer_paginas(content)
    except ExtractionError as error:
        return Extraccion(
            ESTADO_ERROR,
            aviso=f'No se pudo abrir el documento como PDF: {error}',
        )

    if not any(pagina.runs for pagina in paginas):
        # Sin capa de texto no hay nada que leer, y aquí no se hace
        # reconocimiento óptico. Decirlo es más útil que devolver un análisis
        # vacío que parezca correcto.
        return Extraccion(
            ESTADO_SIN_TEXTO,
            paginas=len(paginas),
            aviso=(
                'No se pudo extraer automáticamente la información de este '
                'documento. Puedes completar los datos manualmente.'
            ),
        )

    campos = {'doc_tipo': _tipo_documento(paginas)}
    for nombre, definicion in CAMPOS.items():
        campos[nombre] = _extraer_campo(paginas, definicion)

    return Extraccion(
        ESTADO_ANALIZADO,
        campos=campos,
        sub_ot=_extraer_sub_ot(paginas),
        paginas=len(paginas),
    )
