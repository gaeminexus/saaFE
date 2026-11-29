# L-3 — La validación de las G bloquea la presentación

**Equipo 2 (`omen-saa-2`), 2026-11-28.** Pedido del líder: versión de producción del lunes 30-nov,
`MENSAJE-EQUIPO-DESARROLLO-PRODUCCION-29112026` y `AUDITORIA-CONTROLES-VERSION-PRODUCCION.md` §3.1 L-3
(filas I02, I09, I10, I11, I16). Base: `origin/ear/siguiente` `f1d4069c`. Rama BE
`omen2-l3-validacion-g-bloquea`; rama FE `omen2-l3-fe-descarga-preliminar` (sobre saaFE `origin/main`).
Lo integra `omen-saa-1-arb`.

## 1. Estado nuevo de la ejecución: 4 = CON ERRORES DE VALIDACIÓN

`RPR.EJRC.EJRCESTD` no tiene rubro: son literales en `GeneracionReportesServiceImpl:21-23` y en el
javadoc de `EjecucionReporte.estado`. Se agrega el **4**. Sin DDL: la columna es `NUMBER`.

| Código | Nombre | Cuándo |
|---|---|---|
| 1 | EN PROCESO | sin cambio |
| 2 | CON NOVEDADES | algún reporte falló al generarse (sin cambio) |
| 3 | COMPLETO | todos generados **y** la validación previa sin ningún ERROR |
| **4** | **CON ERRORES DE VALIDACIÓN** | todos generados, pero la validación dio al menos un ERROR, **o no se pudo correr** |

- Si la validación lanza una excepción, la ejecución queda en **4**, no en 3. Hoy queda en 3 con
  «no se pudo correr la validación previa»: así se pasa como completa algo que nadie validó.
- Las observaciones (`EJRCOBSR`, 500 caracteres) llevan el resumen de `validacionService.resumen(...)`, igual que hoy.
- **Re-ejecutar sin `regenerar` una ejecución en 4 la regenera entera**, como el C50 con una DESACTUALIZADA. Las
  observaciones de la nueva empiezan con `REGENERADA SIN PEDIRLO: la ejecucion N tenia errores de validacion. `.
  Corregir el dato del partícipe no cambia las tablas CGxx ya grabadas: volver a validar sin regenerar daría
  el mismo error.
- `ValidacionEstructurasGServiceImpl.ultimaEjecucion` (`:216`) busca hoy la ejecución del mes anterior con
  `EJRCESTD = 3`. Pasa a `EJRCESTD in (3, 4)`: si el mes anterior quedó en 4, las reglas de encadenamiento
  igual tienen contra qué comparar.
- **Candado C51:** `CandadoCierreContableServiceImpl.fallasDeLasG` ya rechaza todo estado distinto de 3
  (`G_NO_COMPLETA`) y además cuenta los ERROR de la validación (`G_VALIDACION_ERRORES`). Con el 4 sigue
  bloqueando sin cambiar nada; solo el texto «hay reportes pendientes o con novedades» queda impreciso para el
  4. **No lo tocamos: el archivo es de `omen-saa-1`.** Le pasamos el código 4.

## 2. Reglas nuevas, todas en nivel ERROR (`ValidacionEstructurasGServiceImpl`)

Notación: `d` = detalles de la ejecución, `dAnt` = detalles de la ejecución del mes anterior.

| # | Regla (texto de la observación) | Condición | Ejemplo |
|---|---|---|---|
| a | `Valor negativo en una columna numérica` | Para **cada** detalle G40–G51 de `d`, cada columna `NUMBER` de su tabla `RPR.CGxx` (de `ALL_TAB_COLUMNS`, `OWNER = 'RPR'`), salvo las que terminan en `CDGO` o `EJRD`: `x.<col> < 0`. Una observación por (estructura, columna), con la columna en el texto: `Valor negativo en CG42VLAP` | código de operación si la tabla tiene `CGxxNMOP`; si no, `ENTIDAD_41`/`ENTIDAD_45` o la columna de identificación que ya use la regla de esa G. Si no hay ninguna, sin ejemplos |
| b | `Operación que está en la G48 y en la G49 del mismo mes` | G48 y G49 en `d`: fila de CG49 de este mes con `CG49NMOP` presente en CG48 de este mes | `x.CG49NMOP` |
| c | `Operación de la G48 del mes anterior que no está en la G48 ni en la G49 de este mes` | G48 en `dAnt` y en `d`: fila de **CG48 del mes anterior** cuya operación no está en CG48 ni en CG49 de este mes. Si este mes no tiene G49, se compara solo contra la CG48 | `a.CG48NMOP` |
| d | `Operación repetida en la G48` | `CG48NMOP` con más de una fila en la G48 de este mes. La cantidad es el número de operaciones repetidas, no de filas | la operación |
| e | `Alta de la G46 que no está en la G48 de este mes` | G46 y G48 en `d`: fila de CG46 cuya operación no está en la CG48 de este mes **y tampoco en su CG49**: la concedida y cancelada en el mes no está en la G48, y no es error | `x.CG46NMOP` |

**D-207, la regla vieja de la G49 (`:157-160`):** «Cancelación de una operación que no estaba en la G48 del mes
anterior». La G49 de un mes puede traer una operación concedida y cancelada en ese mismo mes: el generador ya lo
permite (`GeneracionG49ServiceImpl.yaNoEstabaEnLaG48`). Hoy la validación lo marca como un ERROR falso. Se agrega
a la condición `and not exists (select 1 from RPR.CG46 n where n.CG46EJRD = <G46 de este mes> and n.CG46NMOP =
x.CG49NMOP)`, solo cuando `d` tiene G46.

**El helper:** `regla(...)` (`:316`) consulta siempre el detalle de `d`. Las reglas (c) y (d) necesitan otro
`from` (la G48 del mes anterior y un `group by`). Se agrega un helper paralelo que reciba el `from ... where`
ya armado, con el mismo `count` + 10 ejemplos. **`regla(...)` no cambia de firma.**

**Lo que no cambia:** el resto de reglas, la advertencia del conteo (`:114-118`), `cuadreContableG48` y el
formato de `ObservacionValidacionG` (`estructura`, `nivel`, `regla`, `cantidad`, `ejemplos`).

## 3. Contrato de API (lo que el FE consume)

### `POST /rest/ejrc/ejecutar` — sin cambio de cuerpo
`{ "mes": 7, "anio": 2026, "usuario": "x", "regenerar": false }` → 200 con la `EjecucionReporte`. La única
novedad es que `estado` puede venir en **4**. El 200 con `{"mensaje": "...ya fueron generados..."}` sigue
saliendo solo con 3.

### `GET /rest/ejrc/validar/{codigo}` — ya existe, sin cambio
200 → `[{ "estructura": "G48", "nivel": "ERROR"|"ADVERTENCIA", "regla": "texto", "cantidad": 3,
"ejemplos": "70632, 70633" }]`. Una lista vacía es sin observaciones. Si falla: 500 con texto plano.

### Regla de descarga del FE
- **Definitiva** solo si la ejecución está en **3** y `/ejrc/validar` no trae ningún `ERROR`.
- En cualquier otro caso (2, 4, o 3 con algún ERROR, o si `/ejrc/validar` falló) la descarga es **preliminar**:
  - el nombre del archivo lleva `_PRELIMINAR` antes de `.txt`: `G48M396831072026_PRELIMINAR.txt`;
  - el contenido no cambia.
- La pantalla muestra la tabla de observaciones (estructura, nivel, regla, cantidad, ejemplos), primero los ERROR.
- Las ADVERTENCIAS solas no vuelven preliminar la descarga.

## 4. Pruebas (de la auditoría, §4 G-1 y G-2; las corre el líder en su copia)
- G-1: duplicar una fila de la G48 de julio y poner un negativo en la G42. La ejecución queda en 4,
  `/ejrc/validar` nombra las reglas (a) y (d) y el FE descarga solo con `_PRELIMINAR`.
- G-2: las G de mayo (843), junio (864) y julio (867) dan 0 errores y quedan en 3, sin el ERROR falso de la
  operación concedida y cancelada en el mes.
- `mvn -o -q compile` en la rama. Las reglas son SQL contra la base, así que no hay prueba sin framework que
  valga: la prueba es G-1/G-2.

## 5. Riesgo que hay que decirle al líder
Si las G de mayo, junio o julio v9 tienen alguna fila que caiga en (a)–(e), esos meses quedan en 4 y el candado
C51 los rechaza. Sería un hallazgo real, no un defecto del cambio, pero rompería el «0 errores» de la regresión
común. G-2 lo dice en la primera corrida.
