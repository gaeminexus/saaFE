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
- **500** con texto.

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

**Rechazos** (500 con texto, que se muestra con `err.error.text` cuando llega como texto):
- `DESTINO_EXCEDENTE_NO_HABILITADO: …`, con la propiedad apagada;
- los de las reglas de arriba;
- un tipo de aporte que el partícipe no tiene.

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
