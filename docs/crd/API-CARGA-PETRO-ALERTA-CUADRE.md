# Carga Petro con alerta de cuadre: excepción con motivo (L-10)

**Equipo:** omen-saa-1 · **Creado:** 2026-11-29 · Espejo del backend
(`saaBE/docs/logica-negocio/petro/L10-CARGA-CON-ALERTA-EXIGE-MOTIVO.md`, rama `ear/siguiente`). Si cambia uno, cambia el otro.

## Regla

Si la carga tiene `alertaCuadre` (`CRD.CRAR.CRARALCD`, C46; texto de la diferencia por sección), dos pasos exigen una excepción con motivo:

| Paso | Llamada | Dónde va `motivoExcepcionAlerta` |
|---|---|---|
| Aplicar pagos (fase 3) | `POST /asgn/aplicarPagosArchivoPetro/{idCargaArchivo}?usuario=…` | parámetro de consulta (opcional) |
| Confirmar la recepción | `POST /asgn/confirmarRecepcion/{idCarga}` | campo del cuerpo `SolicitudConfirmarRecepcion` junto a `usuario`, `ip`, `observacion` (opcional) |

- Con alerta y sin motivo, los dos responden error con texto que **contiene** `CARGA_CON_ALERTA_CUADRE: <alerta>. Para continuar, indique el motivo de la excepción.`
  (puede venir con prefijo y como texto plano: el FE lo busca con `includes`).
- **Una sola excepción vale para los dos pasos**: si la alerta ya contiene ` | EXCEPCION `, no se vuelve a pedir. La excepción queda al final de la alerta:
  `<alerta> | EXCEPCION <aaaa-mm-dd> <usuario>: <motivo>`.
- Una carga nueva o reprocesada parte de cero; el reproceso del cuadre (`paraReproceso`) no se bloquea.

## Pantallas (FE)

1. **Banner de la alerta** (`AlertaCuadreBannerComponent`, `src/app/modules/crd/forms/archivos-petro/alerta-cuadre-banner/`): muestra la alerta y, si ya tiene
   excepción, el motivo, quién y cuándo; sin excepción avisa que hará falta un motivo. Aparece en el detalle de la carga (`detalle-consulta-carga`), en cada
   carga de la lista (`consulta-archivos-petro`) y en `carga-aporte-back`. Usa el campo `alertaCuadre` de `CargaArchivo` (modelo TS).
2. **Aplicar pagos** (las tres pantallas que llaman a `aplicarPagosArchivoPetro`: `carga-aporte-back`, `consulta-archivos-petro`, `detalle-consulta-carga`):
   si la carga tiene alerta SIN excepción, antes de llamar se abre `AlertaCuadreMotivoDialogComponent` (alerta + motivo obligatorio) y se manda
   `motivoExcepcionAlerta`. Si el backend igual responde `CARGA_CON_ALERTA_CUADRE`, se abre el mismo diálogo y se reintenta con el motivo.
3. **Confirmar recepción** (`cobro-petro-paso1`, embebido en `bandeja-contabilidad` solo con `idCarga`): esa pantalla no conoce la alerta, así que va por
   el camino de la respuesta: al recibir `CARGA_CON_ALERTA_CUADRE` abre el diálogo y reintenta con `motivoExcepcionAlerta` en el cuerpo.
4. Los demás errores se muestran como antes. «Cancelar» en el diálogo no llama a nada.

Lógica única: `ejecutarConExcepcionDeAlerta(...)` en `src/app/modules/crd/util/alerta-cuadre-carga.ts`.
