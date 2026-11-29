# L-6 — Datos faltantes: ninguna G sale definitiva mientras falte un dato del partícipe

**Equipo 2 (`omen-saa-2`), 2026-11-28. Reescrito el mismo día tras la medición del ítem 0 (ver §0).** Pedido del
líder: versión de producción del lunes 30-nov (`AUDITORIA-CONTROLES-VERSION-PRODUCCION.md` §3.1 L-6, filas J10,
I03 e I04). Rama BE `omen2-l6-datos-faltantes` (trae L-3 y L-5); rama FE `omen2-l6-fe-datos-faltantes`. Lo
integra `omen-saa-1-arb`. **Integrar L-6 trae L-3 y L-5.**

## 0. Por qué el chequeo va DESPUÉS de generar, y no antes (decisión del árbitro)

El pedido dice «antes de generar». Medido en el código por `omen-saa-2-be` (ítem 0), antes de generar no se
puede saber exactamente quién entra a las G:

- **G43:** su universo es «estaba en la CG42 del mes anterior y ya no está en la CG42 **de esta ejecución**». Esa
  CG42 todavía no existe antes de generar.
- **G45:** su universo sale de la CG46 **de esta ejecución**, más los garantes de la G50 y los pendientes del
  SG45. Tampoco existe antes, y `generar()` empieza con un `delete`.
- **G41:** reporta solo las altas y los cambios de estado del universo de la G42, no a todos. Hacer el chequeo
  sobre la G42 completa pediría datos de partícipes que no van en el archivo.

Las salidas que había eran tres, y todas malas: dejar la G43 y la G45 sin chequeo; reimplementar a mano la
selección de los generadores, duplicando lógica de producción; o mirar las filas CGxx ya grabadas, donde la
fecha de término de la G43 y el 01/01/2026 de la G44 ya están inventados y el faltante no se ve.

**La decisión es chequear después de generar, sobre los sujetos reales de la ejecución** (sus filas CG41, CG43,
CG44 y CG45), **pero contra el dato de origen** (ficha ENTD/PRTC, EXTR y el histórico de la G44), no contra lo
grabado en la G. Así:

- el universo es exacto: solo quien va en los archivos, sin falsos positivos y sin duplicar consultas;
- se detecta el relleno: el chequeo mira el origen, no el valor inventado;
- **con un faltante, la ejecución nunca queda COMPLETA**: queda en **4** (L-3). El FE la descarga solo como
  `_PRELIMINAR` y el candado C51 rechaza el cierre. Es decir, **no sale la versión definitiva**, que es lo que
  protege el pedido. Lo que cambia frente a la letra del pedido es que la ejecución preliminar sí se crea;
- el circuito queda así: generar → lista de faltantes con enlace a la ficha → completar → generar otra vez. La
  ejecución en 4 se regenera entera sola (L-3) → si no falta nada, queda en 3.

⚠ **Diferencia con la prueba J-5 de la auditoría** («`/ejrc/ejecutar` definitivo se rechaza»). Con este diseño,
`/ejrc/ejecutar` no se rechaza: genera y deja la ejecución en 4 con la lista. Se le avisa al integrador y al líder.

## 1. Servicio nuevo: `DatosFaltantesGService` (`rpr`)

`@Local` `com.saa.ejb.rpr.service.DatosFaltantesGService` + `@Stateless` `...serviceImpl.DatosFaltantesGServiceImpl`.

`ResultadoFaltantesG listar(Long codigoEjecucion) throws Throwable`, anotado
`@TransactionAttribute(REQUIRES_NEW)`. Es de solo lectura, con el mismo motivo que `validar` en L-3: si una
consulta falla, no debe dejar la transacción del llamador en rollback-only.

### Sujetos y qué se marca

| Estructura | Sujetos (filas de la ejecución) | Campo | Faltante si… (contra el ORIGEN) |
|---|---|---|---|
| G41 | `CG41` del detalle G41: entidad por `CG41IDPR` | `FECHA_NACIMIENTO`, `GENERO`, `ESTADO_CIVIL` | `DatosPersonalesG.fechaNacimiento / genero / estadoCivil(ficha, EXTR)` da nulo |
| G41 | ídem | `FECHA_INGRESO_FONDO` | `DatosPersonalesG.fechaIngreso(PRTCFCIF, selectFechaPrimerAporte)` da nulo |
| G45 | `CG45` del detalle G45: entidad por `CG45IDSJ` | `FECHA_NACIMIENTO`, `GENERO`, `ESTADO_CIVIL` | ídem, con `DatosPersonalesG` |
| G43 | `CG43` del detalle G43: entidad por `CG43IDPR` | `FECHA_SALIDA` | `PRTC.PRTCFCSL` es nula **o** no es anterior a `CG43FCLQ`, la fecha de liquidación de la fila. Son exactamente los dos casos en que `GeneracionG43ServiceImpl` (~l.213-218) inventa la fecha de término como liquidación − 1 |
| G44 | `CG44` del detalle G44: cédula `CG44IDJB` | `FECHA_JUBILACION` | la fecha del histórico (`historicoG44Service.selectByIdentificacion(cédula)`, `HistoricoG44.getFechaJubilacion()`) es nula, vacía o no parsea con **la misma lista de formatos** que usa la G44 para esa clase de sujeto. Es exactamente el caso en que pone 01/01/2026 |

- **El parser de la G44:** se extrae de `GeneracionG44ServiceImpl` a un método `static` que reciba la lista de
  formatos como parámetro, porque hay dos listas: 7 formatos para jubilados y 6 para ex-jubilados. La G44 lo llama
  con su lista de siempre, **sin cambiar su comportamiento**. El chequeo usa la de jubilados para los de
  `selectByIdEstado(JUBILADO_COMPLEMENTARIO)` y la de ex-jubilados para los demás. Si distinguirlo desde la fila
  CG44 no es posible, se usa la lista de jubilados y se deja anotado.
- **Entidad desde la identificación:** la misma consulta que ya usan los generadores
  (`entidadService.selectByNumeroIdentificacion` o el `min(ENTDCDGO)` de la validación). Si hay varias entidades,
  se toma la de menor código, igual que hoy. Sin entidad, el chequeo usa solo EXTR.
- Un partícipe que aparece en varias G sale **una vez por campo**, con todas sus estructuras. El orden es
  `razonSocial` y después `campo`.
- **Mes de 2025 en la G44:** ahí el generador **omite** al sujeto sin fecha en vez de ponerle el relleno, así que
  no hay fila CG44 y el chequeo no lo ve. Es una limitación conocida y queda anotada; producción genera 2026 en
  adelante.

## 2. Contrato de API

### `GET /rest/ejrc/faltantes/{codigo}` (nuevo, en `EjecucionReporteRest`)
Se consulta por ejecución, con el mismo estilo que `/validar/{codigo}`. 200:
```json
{
  "codigoEjecucion": 867, "mes": 7, "anio": 2026,
  "totalParticipes": 2,
  "totalCampos": 3,
  "faltantes": [
    { "codigoEntidad": 5160, "razonSocial": "…", "estructuras": ["G41", "G45"],
      "campo": "FECHA_NACIMIENTO", "descripcion": "Fecha de nacimiento vacía o de relleno (ficha y EXTR)" },
    { "codigoEntidad": null, "razonSocial": null, "estructuras": ["G44"],
      "campo": "FECHA_JUBILACION", "descripcion": "Sin fecha de jubilación en el histórico: la G44 puso 01/01/2026" }
  ]
}
```
- Una lista vacía es que no falta nada.
- `codigoEntidad` puede venir nulo, por ejemplo un ex-jubilado de la G44 sin ENTD. En ese caso el FE no pone enlace.
- No va la cédula.
- Si falla: 500 con `Error al listar datos faltantes: …`.

### `POST /rest/ejrc/ejecutar`: el cuerpo NO cambia
`{ "mes", "anio", "usuario", "regenerar" }`. En el paso 7 de `GeneracionReportesServiceImpl`, cuando todos los
reportes salieron bien, se corren **la validación (L-3) y `listar` (L-6)**:

- **Estado 3**: solo sin ningún ERROR de validación **y** con `totalCampos == 0`.
- **Estado 4** en cualquier otro caso, incluido que `listar` lance una excepción: falla cerrado.
- Con faltantes, las observaciones llevan, **antes** del resumen de la validación,
  `DATOS FALTANTES: N dato(s) en M participe(s); ver GET /ejrc/faltantes/{codigo}. `. Si `listar` falló, llevan
  `no se pudo verificar los datos faltantes: …`.
- El campo `preliminar` y la respuesta 400 `DATOS_FALTANTES` de la versión anterior de este diseño **se
  descartan**.

## 3. Frontend (pantalla Super de Bancos, `saaFE/src/app/modules/rpr/forms/reportes-super-bancos/`)
- Cuando hay una ejecución cargada, el FE llama a `GET /ejrc/faltantes/{codigo}`. Lo hace después de generar y al
  consultar, junto con `/ejrc/validar/{codigo}` de L-3.
- Si hay faltantes, la pantalla muestra:
  - una tabla con razón social, estructuras, campo y descripción, con un enlace por fila a la ficha cuando hay
    `codigoEntidad`. El enlace usa la ruta existente de edición de entidad (`entidad-edit` con su resolver);
  - el aviso «Faltan N datos de M partícipes: complételos y vuelva a generar. Mientras tanto las G solo se
    descargan como preliminares».
- La descarga se rige por la regla de L-3: con el estado 4 sale `_PRELIMINAR`.
- «Generar» sigue habilitado, porque regenerar es justamente lo que limpia el 4.

## 4. Pruebas
- **Sin framework:** la agrupación por partícipe y campo, el armado del texto de las observaciones y el parser de
  la G44 con las dos listas. Hay que mostrar que da lo mismo que antes para cada formato de cada lista.
- **Del líder, adaptada de J-5:** borrar la fecha de nacimiento del partícipe de prueba en su copia y generar. La
  ejecución queda en 4, `/ejrc/faltantes/{codigo}` lo lista con el campo y el FE descarga solo `_PRELIMINAR`.
  Después se completa el dato y se genera otra vez: la ejecución se regenera sola y queda en 3.
- **Riesgo para la regresión:** si julio tiene jubilados sin fecha en el histórico (con el relleno 01/01/2026) o
  cesantes sin fecha de salida anterior a la liquidación, julio queda en 4 y el candado lo rechaza. Es el
  comportamiento pedido, pero cambia la regresión común: hay que completar esos datos en la copia. **Se le dice al
  líder antes de que corra la regresión.**
- `mvn -o -q compile`.
