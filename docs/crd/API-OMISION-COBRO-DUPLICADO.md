# Omisión explícita del control de cobro duplicado — contrato de API

**Origen:** c45-1 (DS-01), lote 6. **Estado:** backend programado (compila; sin probar contra Oracle ni desplegado).

## Qué es el control

Al procesar un cobro (`POST /rest/cbcr/{id}/procesar`), si el préstamo de alguna línea ya tiene un evento **vigente** de la **misma
fecha** del depósito y el **mismo valor** que **no pertenece a ningún cobro** (pago manual, Petro, pensión, acuerdo), el proceso se
rechaza antes de escribir nada: procesar el cobro aplicaría el mismo pago dos veces.

Antes, el control no tenía excepción y el mensaje pedía anular un evento que podía ser válido. Ahora hay una **omisión explícita**.

## Petición

```
POST /rest/cbcr/{id}/procesar
Content-Type: application/json

{
  "usuario": "jperez",
  "reproceso": false,
  "omitirControlDuplicado": true,
  "motivoOmision": "Son dos pagos distintos: el de ventanilla del 12 y el descuento de Petro del mismo día"
}
```

| Campo | Obligatorio | Qué es |
|---|---|---|
| `usuario` | sí | Quien procesa (se valida, U-2) |
| `reproceso` | no | El modo re-proceso de siempre |
| `omitirControlDuplicado` | no | `true` = procesar aunque haya un evento suelto coincidente. Sin el campo, o en `false`, el control rechaza como siempre |
| `motivoOmision` | sí, si se omite | No vacío después de `trim`; sin largo mínimo |

Si `omitirControlDuplicado` es `true` y **no hay** coincidencia, la omisión no hace nada y no deja constancia.

## Respuesta

- Sin coincidencia, o con coincidencia y omisión con motivo: `200` con el `ResultadoProcesoCobro` de siempre.
- Error (todos **500 con texto**, igual que hoy; el FE muestra el texto del error):

| Prefijo del texto | Cuándo | Qué hacer |
|---|---|---|
| `POSIBLE_COBRO_DUPLICADO:` | hay un evento suelto coincidente y no se omitió | Si es el mismo dinero, anular ese evento. Si son dos pagos distintos, reintentar con la omisión y un motivo |
| `OMISION_SIN_MOTIVO:` | `omitirControlDuplicado = true` con `motivoOmision` vacío | Pedir el motivo |

El mensaje de `POSIBLE_COBRO_DUPLICADO` nombra el préstamo, el evento coincidente (código y tipo), la fecha y el valor, y termina con: «Si es el
mismo dinero, anule ese evento antes de procesar; si son dos pagos distintos, procese con la omisión explícita (omitirControlDuplicado =
true) y su motivo.»

## Constancia (sin tabla nueva)

Cada coincidencia omitida deja un texto que **empieza con el marcador fijo** `[OMISION-COBRO-DUPLICADO]`:

```
[OMISION-COBRO-DUPLICADO] cobro 69, préstamo 8085, evento coincidente 42 (PAGO_MANUAL), omitido por jperez: Son dos pagos distintos...
```

- En la observación del cobro (`CRD.CBCR.CBCROBSR`), una línea por préstamo omitido.
- En la huella de cada préstamo (`CRD.PRST.PRSTOBSR`), con la línea habitual «[fecha usuario] OMISION CONTROL COBRO DUPLICADO $valor - …».
- Ambas se truncan por la izquierda a 2000 bytes. El SQL `crd/sql/390_MEDICION_OMISIONES_COBRO_DUPLICADO.sql` las lista por el marcador.

Si el cobro tiene varias líneas con coincidencia, se registran todas (el control sin omisión rechaza por la primera).

## Pantalla de cobros (FE)

1. Al procesar, **no** mostrar el botón de omisión de entrada.
2. Si la respuesta es un error cuyo texto empieza con `POSIBLE_COBRO_DUPLICADO`, mostrar un diálogo con el texto completo del error y dos salidas:
   - **Cancelar** (deja el cobro como está; el usuario anula el evento suelto por su pantalla).
   - **Procesar de todas formas**: pide el motivo (obligatorio, no vacío) y reenvía el mismo `POST …/procesar` con
     `omitirControlDuplicado: true` y `motivoOmision`.
3. Conservar `reproceso` si el procesar original lo llevaba.
4. Mostrar la observación del cobro tras el proceso, donde queda la constancia.

El FE reconoce el error por el **prefijo** `POSIBLE_COBRO_DUPLICADO` del texto.

## Fase 2 (no programada)

Cuando se programe la pantalla, el error pasará a **409** con JSON estructurado `{codigo, mensaje, idPrestamo, idEvento, tipoEvento}`. Hoy
se queda en 500 con texto, porque un 409 con JSON podría mostrarse como JSON crudo en el FE actual.

## Lo que NO cambia

- La clave compuesta de «9»/«09» (validar) **no** lleva omisión: ahí el remedio es registrar el número del comprobante.
- El control de cobro duplicado solo mira cobros con préstamo (PAGO_CUOTA, PAGO_MULTIPLE, ABONO_CAPITAL, PRECANCELACION, COBRO_MIXTO).

## Qué necesita el FE para probar

- Un préstamo con un evento suelto (pago manual) de la misma fecha y valor que el depósito de un cobro aprobado (ver `c45-1`). Procesar sin
  omisión: error `POSIBLE_COBRO_DUPLICADO`. Con omisión y motivo: se procesa. Con omisión y motivo vacío: `OMISION_SIN_MOTIVO`.
- Revisar la observación del cobro y la del préstamo, y el SQL 390.

---

## L-9 — Registro y reenvío del cobro con referencia «9»/«09» (campos nuevos, FE)

**Origen:** L-9 (lote 36, saaBE `docs/logica-negocio/crd/L9-COBRO-DUPLICADO-REFERENCIA-9.md`, rama `ear/siguiente`).

Con referencia «9»/«09», `POST /cbcr/registrar` y `POST /cbcr/{id}/reenviar` rechazan con un error cuyo texto empieza por
`POSIBLE_COBRO_DUPLICADO: …` si hay otro cobro igual: mismo préstamo, valor de la línea y fecha de afectación (cualquier cuenta), o la
misma entidad, cuenta, fecha y valor (DS-01). Ambos aceptan dos campos **opcionales** nuevos en el cuerpo:

| Campo | Tipo | Qué es |
|---|---|---|
| `omitirControlDuplicado` | boolean | `true` = registrar igual |
| `motivoOmision` | string | Obligatorio con `true` (no vacío): sin él, `OMISION_SIN_MOTIVO`. Con motivo queda la constancia `[OMISION-COBRO-DUPLICADO] …` en la observación del cobro |

Modelos TS: `SolicitudRegistroCobro` y `SolicitudEdicionCobro` (`src/app/modules/crd/model/cobros/cobro-credito.ts`).

### Pantallas (FE)

Si el error empieza por `POSIBLE_COBRO_DUPLICADO` (se reconoce por el **prefijo**), se abre `CobroDuplicadoDialogComponent` con el texto del
backend y dos salidas:
- **No registrar**: cancela; se muestra el rechazo como cualquier otro error (y el comprobante ya subido se descarta como siempre).
- **Es otro depósito: registrar con motivo**: motivo obligatorio; reenvía el **mismo cuerpo** con `omitirControlDuplicado: true` y `motivoOmision`.

`OMISION_SIN_MOTIVO` y cualquier otro error se muestran tal cual. La lógica es única: `enviarConOmisionDeDuplicado(dialog, solicitud, enviar)`
en `src/app/modules/crd/util/omision-cobro-duplicado.ts`, usada en:
- `registrar`: `pago-prestamo-dialog`, `abono-capital-dialog`, `precancelacion-dialog` (`dialog/pagos/`) y `cobros-personales`.
- `reenviar`: `proceso-credito` (corregir y reenviar un cobro rechazado).

⚠️ `POST /cbcr/{id}/procesar` también acepta los campos (c45-1), pero **la pantalla de procesar todavía no tiene este diálogo** (no se
tocó en L-9). El registro de recepción de valores de seguro (`recepcion-valores-seguro`) usa otro servicio y no pasa por `/cbcr/registrar`.

### Forma real del error en registrar / reenviar (corrección L-9)

`CobroCreditoRest.respuestaErrorFechaAfectacion` responde un **String plano** (declarado `application/json`), no `{"mensaje": …}`, con un
prefijo: `Error al registrar el cobro: POSIBLE_COBRO_DUPLICADO: …` o `Error al reenviar el cobro {id}: …`. Es 500; 400 solo para
`FECHA_AFECTACION_*`, `PERIODO_CERRADO` y `CARTERA_CERRADA`. Por eso el FE:
- `CobroCreditoService.normalizarError` usa el cuerpo como mensaje cuando es un String (quita comillas JSON si las trae); con objeto sigue
  tomando `mensaje`. Un 400 con texto «Error al …» se trata como rechazo de negocio, no como `errorCliente`.
- Reconoce el código con `includes('POSIBLE_COBRO_DUPLICADO')` (no con `startsWith`) y el diálogo muestra el texto desde el código.
