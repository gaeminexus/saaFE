# Normalizar el saldo otros (`DTPRSLOT`) sin respaldo — C35-02 como pantalla (N-5)

**Equipo:** omen-saa-1 · **Creado:** 2026-11-29 · Espejo del backend (`saaBE/docs/logica-negocio/crd/N5-NORMALIZAR-SALDO-OTROS.md`, rama
`ear/siguiente`; `PrestamoRest`, `@Path("prst")`). Si cambia uno, cambia el otro.

## Para qué

El cierre de cartera bloquea (C35, `SALDO_OTROS_SIN_RESPALDO`) si hay cuotas con `DTPRSLOT` que no respaldan los pagos. Este endpoint
reemplaza el SQL manual C35-02: deja `DTPRSLOT` = lo respaldado por sus pagos (solo baja), con rastro en `CRD.HDTP` (motivo
`SLOT_SIN_RESPALDO_C35`) y **sin asientos**; no toca pagos, estados, saldos ni capital.

## Endpoints

```
POST /rest/prst/normalizarSaldoOtros?idEmpresa=&anio=&mes=&usuario=&motivo=&simular=true|false
POST /rest/prst/reversarNormalizacionSaldoOtros?idEmpresa=&idPrestamo=&usuario=&motivo=&simular=true|false
```
Sin cuerpo. `simular` es **true por defecto** (el FE lo manda siempre explícito). Aplicar (`simular=false`) exige `motivo` y `usuario` válido y la cartera del
mes abierta (si no: `CARTERA_CERRADA`). La normalización es idempotente (la segunda corrida responde «nada que normalizar») y todo-o-nada.

Respuesta (`ResultadoNormalizacionSaldoOtros`): `simulado`, `cuotas`, `prestamos`, `total` (suma de residuos), `normalizadas`, `mensaje`,
`detalle[]` (`idPrestamo`, `operacion`, `estadoPrestamo`, `numeroCuota`, `valorActual`, `respaldado`, `valorNuevo`) y, en el reverso, `omitidas[]`
(las cuotas que no se restauraron, con su motivo: solo se restaura la que sigue en lo respaldado).

Errores: de negocio **400 con texto plano** (p. ej. `Error al normalizar el saldo otros: …`, `CARTERA_CERRADA`); usuario inválido 400; lo inesperado 500. El
FE los muestra tal cual (`mensajeDeError`, como en L-9). El motivo libre no se guarda en una columna (HDTP solo guarda el código del motivo): va en la respuesta y en el log.

## Pantallas (FE)

- **Cierre de cartera** (`cierre-cartera.component`): si la previsualización trae la advertencia del bloqueo C35 («… DTPRSLOT … sin pagos que lo respalden …»; sin código) o el
  ejecutar responde `SALDO_OTROS_SIN_RESPALDO`, aparece **«Revisar y normalizar»** (en el bloque de advertencias y en el banner de error). Abre
  `NormalizarSaldoOtrosDialogComponent`: llama con `simular=true` y muestra la tabla; **«Normalizar»** pide un motivo obligatorio y llama con `simular=false`;
  al cerrar tras aplicar, **vuelve a previsualizar**. Un control ya omitido («CONTROL C35 OMITIDO») no cuenta como bloqueo.
- **Consulta de préstamos** (`prestamo-consulta`): botón por fila «Revertir la normalización del saldo otros» (mismo permiso que editar el préstamo,
  `CRD_PRESTAMOS_INGRESO`) que abre el mismo diálogo en modo reverso: simula, muestra la tabla y las `omitidas`, y con motivo aplica.
- Código: `model/normalizacion-saldo-otros.ts`, `service/normalizacion-saldo-otros.service.ts`, `dialog/cierre-cartera/normalizar-saldo-otros-dialog.component.ts`,
  `util/excepciones-cierre-cartera.ts` (`esBloqueoSaldoOtros`), todo bajo `src/app/modules/crd/`.
