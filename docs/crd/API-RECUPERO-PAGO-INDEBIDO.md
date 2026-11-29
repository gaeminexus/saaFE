# Recupero de un pago indebido a un partícipe (N-6b, D-251)

**Equipo:** omen-saa-1 · **Creado:** 2026-11-29 · Espejo del backend (`saaBE/docs/logica-negocio/crd/N6-CUENTAS-INDIVIDUALES.md` §3, rama `ear/siguiente`;
`AporteRest`, `@Path("aprt")`). Si cambia uno, cambia el otro.

## Regla (D-251)

Un pago duplicado o sin sustento a un partícipe se **debita de su cuenta individual**: **cesantía personal (tipo 11) si tiene saldo; si no alcanza, jubilación
personal (tipo 9)**. Siempre con el **aporte NEGATIVO en el módulo además del asiento** (D `2.1…` del tipo / H contrapartida por defecto «cuentas por regularizar»,
plantilla 40 papel 3). Si entre las dos no alcanza: `SALDO_APORTES_INSUFICIENTE` con los dos saldos (el caso D-250, cesantía en cero y el partícipe devuelve el
dinero, es una cuenta por cobrar y se rechaza aquí). No corre con período cerrado.

## Endpoint

```
POST /rest/aprt/recuperarPagoIndebido        Content-Type: application/json
```

| Campo | | |
|---|---|---|
| `idEmpresa`, `idEntidad`, `valor`, `fecha` (`yyyy-MM-dd`), `motivo`, `usuario`, `referencia` | obligatorios | `referencia` = préstamo, cobro u operación del pago indebido; **llave de idempotencia por partícipe**. La fecha es la del aporte negativo y la del asiento |
| `alternoPlantillaContrapartida`, `auxContrapartida` | opcionales | el FE **no** los manda (contrapartida por defecto) |
| `simular` | opcional, **true por defecto** | el FE lo manda siempre explícito |

Respuesta (`ResultadoRecuperoPagoIndebido`): `simulado`, `yaRegistrado`, `valor`, `deCesantia`, `deJubilacion`, `idAsiento`, `aportes[]` (ids de los APRT negativos),
`lineas[]` (texto, p. ej. «D 2.1.01.05.01 92.00») y `mensaje`. **Idempotente**: con la misma referencia, `yaRegistrado = true` y no se graba nada.
Errores: 400 con texto plano (`Error al recuperar el pago indebido: …`, `SALDO_APORTES_INSUFICIENTE`, usuario inválido), que el FE muestra tal cual.

## Pantalla (FE)

- **Dónde:** Estado de cuenta de aportes del partícipe (`/menucreditos/aportes-dash/:codigoEntidad`), botón **«Recuperar pago indebido»** en el encabezado.
- **Permiso:** `CRD_DEVOLUCION_DE_APORTES` (1476): es el que ya protege la otra operación que debita la cuenta individual con asiento. La pantalla de aportes no tenía permiso propio.
- **Diálogo** (`RecuperarPagoIndebidoDialogComponent`): valor, fecha (por defecto hoy), referencia y motivo, todos obligatorios.
  1. **Simular** (`simular=true`): muestra el reparto (cuánto de cesantía, cuánto de jubilación), el total y las líneas del asiento. Si se edita cualquier dato, la simulación se invalida.
  2. **Registrar** (`simular=false`, solo tras simular): muestra el asiento. Si `yaRegistrado = true` avisa que ya existía y no repite (tampoco en la simulación).
  3. Al registrar algo nuevo, se recarga el estado de cuenta.
- El usuario va siempre el de la sesión.
- Código: `model/recupero-pago-indebido.ts`, `service/recupero-pago-indebido.service.ts`, `dialog/aportes/recuperar-pago-indebido-dialog.component.ts`,
  `forms/contrato/aportes-dash/aportes-dash.component.*` (todo bajo `src/app/modules/crd/`).
