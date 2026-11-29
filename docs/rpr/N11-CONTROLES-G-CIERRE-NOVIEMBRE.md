# N-11 — Controles de las G para el cierre de noviembre

**Equipo 2 (`omen-saa-2`), 2026-11-28.** Pedido del líder (`AUDITORIA-CONTROLES-VERSION-PRODUCCION.md` §3.2 N-11,
filas I05, I12, I14, I17 e I19). Base `origin/ear/siguiente` `9272ad9f`, que ya trae L-3 a L-6. Rama BE
`omen2-n11`; rama FE `omen2-n11-fe`. Lo integra `omen-saa-1-arb`.

**Regla del integrador:** lo que **cambie lo que generan las G** va apagado por propiedad (default `false`), y las
propiedades se anotan para la lista del pase. Las **reglas de validación** nuevas no llevan propiedad: van en ERROR, como
las de L-3, porque son controles y no cambian lo que se genera.

| Punto | Qué | Tipo | Propiedad |
|---|---|---|---|
| a | G44 con los jubilados al corte | cambia la generación | `saa.rpr.g44JubiladosAlCorte` (false) |
| b | G44 ↔ G42 | regla de validación ERROR | — |
| c | G49 contra las G49 presentadas | regla de validación ERROR | — |
| d | PENDIENTE de la G45 sin acuse no cuenta como presentado | cambia la generación y la validación | `saa.rpr.g45PendienteRequiereAcuse` (false) |
| e | Formato antes de descargar | regla de validación ERROR en BE + chequeo en FE | — |

Las propiedades se leen con el mismo mecanismo que ya usan las demás `saa.*` del proyecto. Hay que buscar cómo lo
hace, por ejemplo, `ModoCorteCartera` o `CandadoCierreContableService.activo()`, y copiarlo.

## a) La G44 con los jubilados al corte (I19)
**Hoy** (`GeneracionG44ServiceImpl` ~l.66): el universo es `entidadService.selectByIdEstado(JUBILADO_COMPLEMENTARIO)`,
o sea el estado de **hoy**, y la pensión es `vppcService.selectByEntidad(cod).get(0).getValorPagar()`, el VPPC
vigente **hoy**. Si se genera tarde o se regenera un mes pasado, la G44 sale con el padrón y la pensión de otro mes.

**No existe un historial de estados del partícipe.** La fuente del «jubilado al corte» son los **pagos de pensión del
período** (`CRD.PGPC`, `PagoPensionComplementaria`): el que tuvo pensión devengada en el mes era jubilado ese mes.

- **ÍTEM 0, medición obligatoria antes de programar.** Hay que medir y reportar:
  - qué campos de `PagoPensionComplementaria` dan el período (año/mes), la entidad, el estado (y cuál es «anulado») y
    el valor de la pensión del mes (bruto, el que corresponde a `valorPension`);
  - si ya existe una consulta por período en `PagoPensionComplementariaDaoService`. Hoy está
    `selectSumaRetenidoEnOrigenPorPeriodo(anio, mes)`, que puede servir de molde;
  - si un jubilado con la pensión **retenida** (C32, sin cuenta certificada) tiene igual su PGPC del mes. La G44 de hoy
    lo incluye por estado, y no debe desaparecer.

  Si PGPC no permite reconstruir el universo sin ambigüedad, **parar y reportar**.
- **Con la propiedad en true:** universo = entidades con PGPC del período no anulado, y la pensión = valor del PGPC del
  período. Con la propiedad en false, todo queda como hoy. Los ex-jubilados (`historicoG44Service.selectExJubilados`)
  no cambian.

## b) G44 ↔ G42 (I12)
Regla nueva en `ValidacionEstructurasGServiceImpl`, nivel ERROR:
`Sujeto que salió de la G42 (estaba en la del mes anterior) y no está en la G43 ni en la G44 de este mes`.
- Condición: filas de la CG42 del mes anterior (`dAnt`) cuya identificación (`CG42IDPR`) no está en la CG42, la CG43
  (`CG43IDPR`) ni la CG44 (`CG44IDJB`) de este mes.
- Ejemplo: `(select min(e.ENTDCDGO) from CRD.ENTD e where e.ENTDNMID = a.CG42IDPR)`.
- Solo si `dAnt` tiene G42 y `d` tiene G42. Se usa el helper `reglaDesde` de L-3.

## c) La G49 contra las G49 presentadas (I14)
Regla nueva, nivel ERROR: `Operación cancelada que ya se canceló en una G49 presentada antes`.
- Condición: fila de la CG49 de esta ejecución cuya `CG49NMOP` está en una G49 **presentada** de un período anterior:
  - en el histórico `RPR.HM49`, si existe (medir el nombre real de la tabla y la columna contra la entidad del histórico
    de la G49), **o**
  - en la CG49 de la ejecución con `EJRCESTD = 3` de cualquier período anterior.
- Si no hay tabla de histórico de la G49, va solo la segunda parte, y se dice en el reporte.

## d) PENDIENTE de la G45 sin acuse (I05)
**Hoy:** `SujetoReportadoG45.cuentaComoReportadoAntesDe` (~l.49-52) cuenta como ya presentado un sujeto con origen
`EJECUCION` o `PENDIENTE` de un período anterior. Igual lo hace la regla de la G46 en la validación (~l.91-92). Un
sujeto generado y nunca confirmado no se vuelve a reportar, y la G46 que lo usa se rechaza con «Identificación no
reportada en G45».

- **Con la propiedad en true:** solo cuentan `HM45` y `CONFIRMADO`, en los dos lugares: el método de
  `SujetoReportadoG45` y la condición SQL de la regla G46. Con false, todo queda como hoy.
- Se midió también el efecto: los sujetos PENDIENTE de meses anteriores vuelven a salir en la G45 del mes. Ese es el
  comportamiento correcto, porque la Super no los tiene.

## e) Formato antes de descargar (I17)
**El manual de estructuras de la Super no está en el repositorio.** Sin él no se pueden validar los **tipos** según el
manual. Lo que sí va:

- **BE (regla ERROR):** `Carácter fuera de ASCII en <columna>`. Para cada columna `VARCHAR2`/`CHAR` de cada `RPR.CGxx`
  de la ejecución (de `ALL_TAB_COLUMNS`, como la regla (a) de L-3), la condición es
  `REGEXP_LIKE(x.<col>, '[^ -~]')`: cualquier carácter fuera del ASCII imprimible, incluido el tabulador, que rompe el
  TXT. Va una observación por estructura y columna.
- **FE (`construirTxtG`), antes de armar el archivo:**
  1. cada fila tiene exactamente `cols.length` campos;
  2. cada columna de `numericColsMap[tipo]` es numérica después de `formatValTxt`;
  3. ninguna línea tiene caracteres fuera de `[\x20-\x7E]` ni tabuladores dentro de un campo.

  Si algo falla, el archivo sale con `_PRELIMINAR`, con la misma regla de L-3, y la pantalla lista los problemas
  (estructura, fila, columna, qué falla). **No se transliteran tildes automáticamente**: cambiar un nombre es una
  decisión del usuario, no del exportador.
- **Pendiente de decisión:** cuando llegue el manual, se compara columna por columna con `columnasMap` (incluido el
  orden de la G48, I18).

## Pruebas
- **Sin framework:** lo puro, es decir, el cálculo del universo al corte con datos en memoria si se puede separar y
  el chequeo de formato del FE.
- **Del líder, en su copia:**
  - con las dos propiedades en false, las G de mayo, junio y julio salen **iguales** a las de L-3 a L-6;
  - con `g44JubiladosAlCorte=true`, regenerar julio da una G44 con los jubilados de julio aunque el estado de hoy sea
    otro;
  - las reglas (b), (c) y (e) dan 0 ERROR en mayo, junio y julio v9. Si dan algún ERROR, es un hallazgo real que hay
    que mirar antes de presentar;
  - `control-paquetes-super.js` sin observaciones sobre lo que descarga el FE.
- `mvn -o -q compile`.
