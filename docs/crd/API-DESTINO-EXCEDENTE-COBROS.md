# Contrato: destino elegible del excedente en cobros personales (CBCR)

**Equipo 2 (`omen-saa-2`), 2026-11-29.** BE `omen2-destino-excedente`, con base `ear/siguiente` 3a72f640. Diseño:
`saaBE/docs/logica-negocio/crd/P3-E2-DESTINO-EXCEDENTE-CBCR.md`. **El BE y el FE van en el mismo EAR.** La propiedad
`saa.cobros.destinoExcedente` está apagada por defecto.

## 1. `GET /rest/cnfg/destinoExcedente`
```json
{ "habilitado": false }
```
- **Con `habilitado = false`, la pantalla queda idéntica a la de hoy:** no hay diálogo, ni llamadas nuevas, ni campos
  nuevos en la solicitud.
- **Si la llamada falla,** se trata como `false` y se avisa sin bloquear.

## 2. `GET /rest/cbcr/tiposAporteExcedente/{idEntidad}`
```json
[ { "idTipoAporte": 11, "nombre": "CESANTIA" }, { "idTipoAporte": 9, "nombre": "JUBILACION" } ]
```
- Trae solo los tipos 11 y 9 que el partícipe tiene. Es el mismo predicado con que el BE valida.
- **Con la propiedad apagada,** responde `[]`.
- **500** con texto (es una lectura: no tiene rechazos de negocio).

## 3. Campos nuevos en `DetalleCobroCredito` de la solicitud (`POST /rest/cbcr`)

| Campo | Tipo | Uso |
|---|---|---|
| `destinoExcedente` | `'DEVOLUCION'` opcional | Una línea de devolución. Va **sin** `idPrestamo`, `idTipoAporte`, `periodoDevengo`, `idAcuerdo`, `modalidad`, `aportes` ni `sinDevengo` |
| `sinDevengo` | `boolean` opcional | En una línea de aporte de tipo 11 o 9: `true` y **sin** `periodoDevengo` |

**Reglas del BE**, que el FE respeta para no provocar un rechazo:
- como máximo **una** línea DEVOLUCION por cobro;
- el cobro necesita al menos una línea que no sea de devolución;
- un mismo tipo de aporte no se repite en el cobro;
- `valor` (el total del cobro) es igual a la suma de **todas** las líneas, con la devolución incluida;
- **`tipoOperacion` se calcula sin contar la línea DEVOLUCION:**
  - préstamo + devolución da `PAGO_CUOTA`;
  - dos préstamos + devolución, `PAGO_MULTIPLE`;
  - préstamo + aporte `sinDevengo`, `COBRO_MIXTO`, como hoy.

**Rechazos.** Desde la rama BE `omen2-destino-excedente-4xx` (691b54e4), responden **400 o 409** con texto. Antes eran
500.
- El cuerpo es «Error al registrar el cobro: CODIGO: …», o el prefijo que corresponda a cada endpoint («Error al procesar
  el cobro N: », «Error al anular…», «Error al reversar…»).
- El texto se muestra con `err.error.text` cuando llega como texto.
- El FE no cambia: `normalizarError` toma el 400 como rechazo de negocio por el prefijo «Error al », y el 409 lo muestra
  como hoy el 500.

| Código | HTTP | Cuándo |
|---|---|---|
| `DESTINO_EXCEDENTE_DESCONOCIDO` | 400 | `destinoExcedente` distinto de `DEVOLUCION` |
| `DEVOLUCION_DUPLICADA` | 400 | más de una línea DEVOLUCION |
| `COBRO_SOLO_DEVOLUCION` | 400 al registrar o reenviar, 409 al procesar | no hay otra línea aparte de la devolución |
| `DEVOLUCION_CON_CAMPOS` | 400 | la línea de devolución trae campos que no lleva |
| `SIN_DEVENGO_TIPO_NO_ADMITIDO` | 400 | `sinDevengo` en un tipo distinto de 11 o 9 |
| `SIN_DEVENGO_CON_PERIODO` | 400 | `sinDevengo` y `periodoDevengo` juntos |
| `TIPO_APORTE_NO_DEL_PARTICIPE` | 400 | el partícipe no tiene ese tipo de aporte |
| `SIN_DEVENGO_FUERA_DE_APORTE` | 400 | `sinDevengo` en una línea que no es de aporte |
| `TIPO_APORTE_REPETIDO` | 400 | el mismo tipo de aporte en dos líneas; aplica a todo aporte, no solo al excedente |
| `DESTINO_EXCEDENTE_NO_HABILITADO` | 409 | la propiedad está apagada |
| `DEVOLUCION_REQUIERE_CONTABILIDAD` | 409 | al procesar, con la contabilidad de CRD apagada |
| `LINEA_DEVOLUCION_NO_CONFIGURADA` | 409 | falta la línea 61 de la plantilla de aplicación, o su cuenta |
| `PRODUCTO_PAGO_DEVOLUCION_NO_RESUELTO` | 409 | no se resuelve el producto de pago de la devolución |
| `DEVOLUCION_YA_PAGADA` | 409 | al anular o reversar, la orden de la devolución ya se pagó |
| `DEVOLUCION_EN_ARCHIVO` | 409 | al anular o reversar, la orden está en un archivo enviado al banco |

Siguen en 500 el asiento descuadrado y cualquier error sin uno de estos códigos.

## 4. Qué hace el FE en `crd/forms/cobros-personales`
1. **Al cargar,** se llama a `GET /cnfg/destinoExcedente`. Con `false` no se hace nada más.
2. **El exigible a la fecha del pago, por préstamo,** son las cuotas vencidas más la del mes de la **fecha del pago**.
   Sale de la misma lógica de hoy (`cuotasVencidas`, `saldoPendienteDe`, ~:254-317), pero con el corte al último día
   del mes de la fecha del pago, y no del mes en curso.
3. **Al confirmar,** si en una línea de préstamo `monto > exigible + 0,005` sale un diálogo, uno por préstamo excedido.
   Muestra el excedente y tres opciones:

   | Opción | Qué hace |
   |---|---|
   | **Siguiente cuota** (por defecto) | Se deja todo en la línea del préstamo, como hoy. El motor lo aplica por prelación |
   | **A aporte** | La línea del préstamo baja al exigible y se agrega `{ idTipoAporte, sinDevengo: true, valor: excedente }`. El tipo sale de `tiposAporteExcedente`, que se pide una vez por partícipe. Con la lista vacía, la opción sale deshabilitada, con el texto «El partícipe no tiene aportes de cesantía ni de jubilación». Si el tipo elegido ya está en otra línea del cobro, el excedente **se suma a esa línea solo si ella también es `sinDevengo`**. Si no, la opción se rechaza con su motivo |
   | **Devolución** | La línea del préstamo baja al exigible y se agrega `{ destinoExcedente: 'DEVOLUCION', valor: excedente }`. Si ya hay una línea de devolución, el excedente se suma a ella |

4. **Cancelar el diálogo** vuelve al formulario sin enviar nada.
5. **El resumen antes de enviar** muestra la línea de devolución como «Devolución al partícipe (orden de pago en
   Tesorería)» y la de aporte como «Aporte <tipo>, sin período de devengo». **No va ningún número de cuenta.**
6. **El `periodoDevengo` de ~:1572** se sigue mandando como hoy en las líneas de aporte normales y **no** se manda en
   las `sinDevengo`.

## 5. Corrección de texto
`crd/dialog/destino-sobrante-dialog/destino-sobrante-dialog.component.html:75` dice: «Se lleva a socios por pagar y se
genera un pago programado en Tesorería.» Pasa a decir: «Se lleva a la cuenta de devolución al partícipe y se genera un
pago programado en Tesorería.».
- ⚠ Ese diálogo es del circuito de Petro, que es del equipo 1. La línea va en esta rama por pedido del integrador.

## 6. Verificación
- `npx ng build`, la de producción.
- Con el BE apagado, la pantalla no cambia y la solicitud es byte a byte la de hoy: sin `sinDevengo` ni
  `destinoExcedente`.
