# Finiquito: anular, filtrar y pagar — diseño y contrato

Equipo omen-saa-2. Fecha: 2026-12-02. Estado: **diseño aprobado por el usuario; DDL e2-127 pendiente de autorización.**

Pantalla: `rrh/forms/procesos/liquidacion` (lista y formulario). Backend: `RHH.LQDC`, `LiquidacionRest` (`/rest/lqdc`), `LiquidacionHaberesServiceImpl`.

## 1. Lo que pidió el usuario

1. **Anular** un finiquito, siempre que no se haya pagado. Decidido: solo **antes de «Ejecutar salida»**.
2. **Filtrar** la lista: **Activos** (por defecto), **Anulados**, **Todos**.
3. Un botón **«Pagar finiquito»** que registre el pago en la bandeja de Tesorería. Así el sistema sabe solo si ya se pagó y deja de permitir la anulación.

## 2. Cómo se sabe si está pagado (sin pedírselo al usuario)

El finiquito se paga por el mismo circuito que la nómina individual y la liquidación de excolaboradores: `PagoProgramadoService.registrarPagoDeOrigenExterno` con un **origen nuevo** `OrigenPagoExterno.RHH_FINIQUITO = "RHH_FINIQUITO"` y `idOrigen = LQDCCDGO`.

- **Pago vivo**: un `PGS.PGTR` con `PGTRORGN = 'RHH_FINIQUITO'`, `idOrigen = LQDCCDGO` y estado distinto de RECHAZADO y de ANULADO. Si existe, **no se puede anular** el finiquito: primero hay que anular o rechazar el pago en Tesorería.
- **Pagado**: Tesorería confirma el pago (CONFIRMADO). La sincronización pasa el finiquito a **PAGADA (5)** y guarda la fecha.

## 3. DDL — script e2-127 (pendiente de autorización)

`RHH.LQDC`:

| Columna | Tipo | Uso |
|---|---|---|
| `LQDCPGTR` | NUMBER | Id del pago en `PGS.PGTR` (sin FK, igual que `LQEXPGTR`) |
| `LQDCFCPG` | DATE | Fecha del pago confirmado |
| `LQDCUSAN` | VARCHAR2(60) | Usuario que anuló |
| `LQDCFCAN` | TIMESTAMP | Fecha y hora de la anulación |
| `LQDCMTAN` | VARCHAR2(500) | Motivo de la anulación, obligatorio |

`RHH.CFNM`:

| Columna | Tipo | Uso |
|---|---|---|
| `CFNMPRLQ` | NUMBER | Producto de pago (`PGS.PRDP`) con el que Tesorería paga los finiquitos |

El producto se valida igual que `CFNMPRPG` en `resolverProductoPagoNominaIndividual`:

- que exista y esté ACTIVO;
- que la cuenta de su grupo sea la cuenta de la línea `RhhLineaAsiento.LIQUIDACIONES_POR_PAGAR` de la plantilla de liquidación (`CFNMPLLQ`).

Así, el asiento del pago que genera Tesorería debita «liquidaciones por pagar» y acredita el banco, y cierra lo que abrió el asiento del finiquito. La cuenta nunca va en el código.

## 4. Endpoints nuevos (`/rest/lqdc`)

Errores: mismo estilo que los demás procesos de `LiquidacionRest`.

- 400: usuario inválido (`UsuarioInvalidoException`).
- 500: con el texto del `IncomeException`. El FE lo muestra tal cual.

### 4.1. `POST /rest/lqdc/anular/{id}?usuarioRegistro={usuario}`

Body: `{ "motivo": "texto" }`. Respuesta 200: la `Liquidacion` actualizada.

Reglas, en este orden y todas en una sola transacción (`REQUIRED`):

1. Validar el usuario primero (`usuarioValidacionService.validar`).
2. Motivo obligatorio, de al menos 10 caracteres sin contar espacios. Se trunca a 500.
3. Estado BORRADOR (1), CALCULADA (2) o APROBADA (3). Si no: «El finiquito N está en estado X: solo se anula en borrador, calculado o aprobado».
4. Salida **no** ejecutada **por este finiquito**:
   - En BORRADOR o CALCULADA no se revisa el contrato. «Ejecutar salida» exige APROBADA, así que uno de estos nunca cerró el contrato. Si el contrato está `CERRADO`, lo cerró **otro** finiquito y este es un duplicado. Caso real: el finiquito 41, ORA-20003 en la v1 del e2-126.
   - En APROBADA, se bloquea si el contrato está `CERRADO` o el empleado CESANTE: «Ya se ejecutó la salida: el finiquito no se puede anular desde la pantalla».
   - Si el contrato está `CERRADO` y el finiquito tiene `VNPG` ligados, se bloquea: devolverlos a RETENIDO a alguien que ya salió los deja sin pagar. Mensaje: «El finiquito tiene N valores no pagados ligados y el colaborador ya salió: corríjalo con Sistemas».
   - En el FE, `SalidaEjecutada` mira el contrato y el empleado, no el finiquito. Para decidir si se muestra Anular, usar esta misma regla y no `SalidaEjecutada` a secas.
5. Sin pago vivo `RHH_FINIQUITO` (§2). Si hay uno: «El finiquito tiene el pago N.º P en Tesorería en estado E: anúlelo o recháelo en Tesorería antes de anular el finiquito».
6. Si tiene asiento (`ASNTCDGO`), se anula con `asientoService.anulaAsiento(idAsiento, usuario, "Anulación del finiquito N: " + motivo)`. Si el período está mayorizado, ese método reversa; no hay que hacer nada aparte. **`ASNTCDGO` se conserva** como pista.
7. Los `RHH.VNPG` con `VNPGLQDC = id` y estado FINIQUITADO (5) vuelven a RETENIDO (2) con `VNPGLQDC = NULL`. Es el inverso del enganche de `calcular`, en `LiquidacionHaberesServiceImpl`, alrededor de la línea 855.
8. `LQDCESTD = 6` (ANULADA), con `LQDCUSAN`, `LQDCFCAN` (hora del servidor) y `LQDCMTAN`. No se borran los rubros (`TMLQ`).

Un finiquito ANULADO no se aprueba, no se contabiliza, no se ejecuta su salida y no se paga: los controles de estado ya existentes lo cubren. Si se vuelve a «Calcular» con el mismo contrato y la misma fecha de salida, `localizaLiquidacion` reutiliza la fila y la deja en CALCULADA: es el camino para «des-anular». Al recalcular una fila ANULADA se limpian `LQDCUSAN`, `LQDCFCAN`, `LQDCMTAN`, `ASNTCDGO`, `LQDCPGTR`, `LQDCFCPG`, `LQDCFCAP` y `LQDCUSAP`. Sin eso, la contabilización rechazaría el finiquito porque «ya tiene asiento», y el pago tomaría como pasivo un asiento anulado. La pista del asiento se conserva en el propio asiento anulado, cuyo motivo cita el número del finiquito, y en el log del servidor.

`calcular` rechaza, igual que APROBADA, un finiquito REGISTRADA_EN_SUT (4) o PAGADA (5) del mismo contrato y fecha. Si no, se recalcularía a CALCULADA encima del pago. Este ajuste y el anterior los aprobó el árbitro el 2026-12-02, a propuesta del BE.

### 4.2. `POST /rest/lqdc/pagar/{id}?usuarioRegistro={usuario}&idUsuario={idPjrq}`

Body vacío. Respuesta 200: `{ "liquidacion": {...}, "idPago": 123 }`.

1. Validar el usuario primero; `idUsuario` es obligatorio porque `registrarPagoDeOrigenExterno` lo exige.
2. Estado APROBADA (3), **contabilizada** (`ASNTCDGO` no nulo) y con la **salida ejecutada** (contrato `CERRADO` y empleado CESANTE).
   - Sin el asiento del finiquito no existe el pasivo que el pago cancela.
   - Sin la salida, el pago confirmado pasaría el finiquito a PAGADA y «Ejecutar salida», que exige APROBADA, ya no podría correr.
   - Así Anular, que va antes de la salida, y Pagar, que va después, no se cruzan.
   - Decisión del árbitro del 2026-12-02, por un choque que detectó el FE. Mensaje: «Ejecute la salida antes de pagar el finiquito».
3. Neto mayor que 0. Si es 0 o negativo: «El neto del finiquito es N: no hay nada que pagar. Un neto negativo es una cuenta por cobrar al excolaborador».
4. **Idempotente**: si ya hay un pago vivo `RHH_FINIQUITO` para el finiquito, se devuelve ese y no se crea otro.
5. Beneficiario: la cuenta bancaria principal del empleado (`CBEM` con la marca de principal), con nombre, identificación, banco, tipo y número, igual que `GeneracionOrdenPagoServiceImpl.registraPagoDeUnDetalle`. Sin cuenta principal: «El colaborador no tiene cuenta bancaria principal registrada».
6. Desglose: una línea con el producto `CFNMPRLQ` (§3), por el valor neto, con el concepto «Finiquito N - [nombre]».
7. Observación «Finiquito N»; fecha programada, hoy; `debitoAutomatico = false`.
8. Guarda `LQDCPGTR = idPago`. El estado sigue en APROBADA hasta que Tesorería confirme.

### 4.3. Sincronización del pago

Mismo patrón que `LiquidacionExternaServiceImpl.sincronizarPago`, con `REQUIRES_NEW` por cada finiquito:

- **Pago CONFIRMADO**: `LQDCESTD = 5` (PAGADA) y `LQDCFCPG` = fecha del pago. No genera asiento, porque ya lo hizo Tesorería con el desglose.
- **Pago RECHAZADO o ANULADO**: `LQDCPGTR = NULL`, y el estado sigue en APROBADA. Se puede volver a pagar o anular.

Se dispara en dos lugares:

- en `GET /rest/lqdc/getAll` y `getId`, para los finiquitos con `LQDCPGTR` no nulo y estado APROBADA, sin que un fallo en uno corte la lista;
- en `POST /rest/lqdc/sincronizarPago/{id}?usuarioRegistro=`.

### 4.4. Campos nuevos en la entidad `Liquidacion` (JSON)

`idPago` (LQDCPGTR), `fechaPago` (LQDCFCPG), `usuarioAnulacion`, `fechaAnulacion`, `motivoAnulacion`.

Opcional, como `@Transient`: `estadoPago`, el estado del pago vivo (texto). Así el FE muestra «En Tesorería: por aprobar» sin otra llamada.

## 5. Frontend

**Lista:**

- Selector **Activos / Anulados / Todos**, con Activos por defecto. «Activos» es todo estado distinto de ANULADA (6).
- El filtro se recuerda con `EstadoListaService`, igual que los demás filtros de la lista.
- La pastilla «Anulada» ya existe (`liquidacion-list.component.ts`, línea 118).

**Formulario: botón Anular**

- Visible solo con estado 1, 2 o 3, con `SalidaEjecutada` distinto de `'si'` y sin `idPago`.
- Abre un diálogo con el motivo obligatorio (mínimo 10 caracteres) y la advertencia: «Se anulará el finiquito y, si está contabilizado, su asiento. Los valores no pagados que absorbió vuelven a quedar retenidos».
- Al terminar, recarga el finiquito.

**Formulario: botón Pagar finiquito**

- Visible con estado APROBADA, asiento, neto mayor que 0, sin `idPago` y con `SalidaEjecutada === 'si'`. Si el valor es `'desconocido'`, se muestra deshabilitado con el aviso «Ejecute la salida antes de pagar».
- Pide confirmación mostrando el valor y la cuenta bancaria del colaborador.
- Con `idPago`, muestra «Pago N.º P en Tesorería» y el estado del pago.

**Estado PAGADA:** ya tiene etiqueta y color. Muestra la fecha de pago. Ni Anular ni Pagar aparecen.

**Anulada:** muestra quién anuló, cuándo y el motivo. Ningún botón de proceso.

## 6. Datos previos al despliegue

- Correr e2-127 (DDL) en pruebas y luego en producción.
- Crear o identificar el producto de pago de finiquitos y cargar `CFNMPRLQ`. El script lo prepara el árbitro: primero una lectura de la cuenta de la línea LIQUIDACIONES_POR_PAGAR y de los productos que ya existen con esa cuenta. Si se crea uno nuevo, nace **inactivo** y se activa con el despliegue, porque un segundo producto activo en la misma cuenta detiene los desembolsos.
- El finiquito 41 se anula ya con e2-126, sin esperar este desarrollo.
