# Excedente de Petro sin dueño → 5.3.90.90 Otros ingresos al confirmar la recepción (N-14, D-218)

**Equipo:** omen-saa-1 · **Creado:** 2026-11-29 · Espejo del backend (`saaBE/docs/logica-negocio/petro/N14-EXCEDENTE-SIN-DUENO-A-OTROS-INGRESOS.md`,
rama `ear/siguiente`). Si cambia uno, cambia el otro. No confundir con `API-EXCEDENTE-PETRO-A-APORTES.md` (excedente que SÍ tiene dueño).

## Contrato

`POST /rest/asgn/confirmarRecepcion/{idCarga}` — `SolicitudConfirmarRecepcion` con dos campos **opcionales** nuevos (junto a `motivoExcepcionAlerta` de L-10):

| Campo | Efecto |
|---|---|
| `excedenteAOtrosIngresos` (boolean) | Aprueba llevar a otros ingresos el excedente de las transferencias sobre lo descontado |
| `motivoExcedente` (string) | **Obligatorio** con la bandera («hace falta motivoExcedente») |

- Sin la bandera, si Σ transferencias > total descontado se rechaza como siempre, y el mensaje ahora termina en «… Si el sobrante no tiene dueño (D-218), repita con
  `excedenteAOtrosIngresos = true` y `motivoExcedente`». Un **faltante** (transferencias menores) sigue rechazándose sin opción.
- Con la bandera y motivo: confirma, y el asiento transitorio lleva **D** bancos por Σ transferencias / **H** `2.3.01.15.01` por lo descontado / **H** `5.3.90.90` por el
  excedente. El `mensaje` de la respuesta agrega «Excedente sin dueño de $X llevado a otros ingresos (D-218); motivo: …» y la respuesta trae `idAsiento` y `numeroAsiento`.
- Con la contabilidad de CRD desactivada no se puede. El reverso de la recepción anula el asiento entero, con su línea de otros ingresos.
- **La novedad C25 NO se crea desde aquí**: la abre a mano quien confirma, con el código del asiento de la respuesta.

## Pantalla (FE) — `cobro-petro-paso1` (confirmar recepción; se embebe en la bandeja de contabilidad)

- **Antes** el botón de confirmar quedaba deshabilitado con cualquier diferencia, así que el rechazo del backend nunca se alcanzaba. Ahora, si
  `diferencia = totalArchivo − totalTransferencias < −0,01` (hay excedente), el botón se habilita («Confirmar recepción (excedente a otros ingresos)») con un aviso
  del excedente; un **faltante** sigue bloqueado como antes.
- Con excedente se abre `ExcedenteOtrosIngresosDialogComponent`: muestra el texto del excedente y una advertencia clara (se reconoce como **ingreso de ASOPREP**, no
  se devuelve ni se asigna a ningún partícipe), y pide un motivo obligatorio. Con motivo, envía `excedenteAOtrosIngresos: true` y `motivoExcedente`.
- Respaldo por la respuesta: si por un estado desactualizado el envío sin bandera se rechaza con la pista `excedenteAOtrosIngresos`, se abre el mismo diálogo (texto sin la
  instrucción final) y se reintenta.
- **Con L-10 en el mismo envío:** si además la carga tiene alerta de cuadre sin excepción, el diálogo de la alerta se abre aparte y el motivo de la alerta ya dado viaja
  junto con el del excedente en el reintento (no se pide dos veces).
- Éxito con excedente: aviso de 20 s con el `mensaje` del backend, el asiento (número e id) y el recordatorio de abrir a mano la novedad C25.
- Código: `src/app/modules/crd/dialog/archivos-petro/excedente-otros-ingresos-dialog.component.ts`, `cobro-petro-paso1.component.ts/.html`, `model/cobro-petro.ts` (`ConfirmarRecepcionRequest`).
