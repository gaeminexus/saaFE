# N-8 — SRI: sustento tributario, centro de costo obligatorio y sustento del XML de retención

**Equipo 2 (`omen-saa-2`), 2026-11-28.** Pedido del líder (`AUDITORIA-CONTROLES-VERSION-PRODUCCION.md` §3.2 N-8,
filas A19, G01 y G03; D-126, C37). Base `origin/ear/siguiente`. Rama BE `omen2-n8` (y FE si el ítem 0 lo pide). Lo
integra `omen-saa-1-arb`.

Todo lo que cambia el resultado va apagado por propiedad, por regla del integrador.

## a) Compra con IVA y sin centro de costo → sustento 02 (G01)
**Hoy** (`cxp/serviceImpl/SustentoTributarioServiceImpl.evaluar` ~l.192-197): si la compra tiene IVA y su asiento no
tiene centro de costo, sale **01** (crédito tributario), con un aviso. Así se toma crédito de IVA sin derecho: D-126
solo lo da a los centros con crédito (arriendos).

**Con `saa.sri.sustentoSinCentroCosto02=true`** (default false): en ese mismo caso sale **02** (costo o gasto). La
regla nueva es `REGLA_IVA_SIN_CENTRO_02`. El aviso sigue, con el texto cambiado a «se aplicó 02 por no tener centro».
Si falta el rubro de centros con crédito (`REGLA_IVA_SIN_PARAMETRO`), queda como hoy.

## b) Centro de costo obligatorio en compras y gastos (A19)
**Hoy** solo el cargador histórico lo exige (`CargaHistoricaDocumentoServiceImpl.cargarCompra` ~l.393). La factura de
compra, la carga de documentos y el asiento manual no lo exigen.

**Con `saa.cxp.centroCostoObligatorio=true`** (default false):
- **Factura de compra** (`FacturaCompraServiceImpl`, y `ProcesoCargaDocumentosServiceImpl` cuando contabiliza una
  compra): no se contabiliza si las líneas de gasto o costo de su asiento no tienen centro de costo. Responde 400 con
  `CENTRO_COSTO_OBLIGATORIO: <documento>: N linea(s) de gasto sin centro de costo`.
- **Asiento manual** (`cnt`): la misma regla en las líneas de cuentas de gasto. ⚠ `AsientoContableServiceImpl` es
  `cnt` y lo comparte `omen-saa-1`. Antes de tocarlo, el ítem 0 dice exactamente dónde y le avisamos al integrador. Si
  prefiere, la regla queda en un helper nuestro y él la engancha.

### ✅ Medición FE (omen-saa-2-fe, 2026-11-28), que cambia el alcance de (b)
- **Ninguna pantalla de compras de `cxp`** captura el centro de costo, ni por línea ni por documento. Eso incluye la
  bandeja de Gestión de Documentos (`registrarBD`), el registro por lote de la carga del SRI (`registrarLote`), la
  bandeja electrónica y la nota de venta o factura manual. La cuenta la pone el backend según el **grupo de producto**.
- **Tampoco en `tsr`:** ni en los gastos de caja chica ni en los egresos e ingresos.
- **El asiento manual de `cnt` sí lo captura por línea** (`detalle.centroCosto = {codigo}`), pero solo muestra el
  selector si la cuenta tiene `naturalezaCuenta.manejaCentroCosto = 1`. Su `validarCentrosCostos()`
  (`asientos-contables-dinamico.ts:2041-2064`) **existe y nadie lo llama**: hoy no es obligatorio.
- El catálogo existe: `cnt/service/centro-costo.service.ts`; solo se eligen los de tipo 2 (movimiento).

**Consecuencia:** si el backend exige el centro en las compras, **no se registra ninguna compra**, y el usuario no
tiene dónde corregirlo. Por eso (b) se parte en dos:
- **(b1) Asiento manual:** se exige el centro en las líneas cuya cuenta tiene `manejaCentroCosto = 1`. Es el criterio
  que **ya usa el sistema**, no «cuenta de gasto». En el BE, detrás de la propiedad; en el FE, se conecta
  `validarCentrosCostos()` al guardar. Puede avanzar ya.
- **(b2) Compras (cxp) y gastos (tsr):** ⛔ **espera la decisión del usuario sobre de dónde sale el centro.**
  Alternativas:
  1. un selector de centro por documento en la bandeja, en el lote y en la factura manual (FE en tres lugares; el BE
     lo aplica a las líneas de gasto);
  2. un centro por defecto por grupo de producto (DDL más una pantalla de mantenimiento, sin FE por documento).

  Sin una de las dos, (b2) no se programa.

### ✅ (b2) DECIDIDO por el usuario, 2026-11-28: selector de centro de costo por documento, en todas las pantallas necesarias
El (b1) del asiento manual también entra con el EAR.

**Regla única para el BE, igual en todos los puntos:**
- El centro **se aplica a las líneas del asiento cuya cuenta tiene `naturalezaCuenta.manejaCentroCosto = 1`**. Es el
  mismo criterio de (b1) y del FE del asiento manual. Las demás líneas (banco, proveedor, IVA, retenciones) quedan sin
  centro, como hoy.
- **Sin la propiedad** (`saa.cxp.centroCostoObligatorio=false`, por defecto): si llega `idCentroCosto`, se aplica. Si no
  llega, el documento se graba igual que hoy. No se rechaza nada.
- **Con la propiedad en true:** si alguna línea con `manejaCentroCosto = 1` queda sin centro, la respuesta es **400**
  `CENTRO_COSTO_OBLIGATORIO: <documento>: N linea(s) sin centro de costo`, y no se graba nada.
- `idCentroCosto` tiene que ser un centro **activo y de tipo 2 (movimiento)**. Si no lo es, 400
  `CENTRO_COSTO_INVALIDO: <id>`. Esta validación corre siempre que el campo llegue.
- Como el centro queda en las líneas (`DTAS`), `SustentoTributarioServiceImpl.centrosDelAsiento` lo ve sin cambios. El
  sustento por centro (D-126) empieza a funcionar con datos reales.

**Contrato. El nombre del campo es `idCentroCosto` (Long) en todos los puntos:**

| Pantalla FE | Endpoint | Cambio en el cuerpo |
|---|---|---|
| cxp Gestión de Documentos y bandeja electrónica: diálogo «registrar documento» | `POST /registrarBD/{id}` | `+ idCentroCosto` |
| cxp Carga del SRI: registrar lote | `POST /registrarLote/{idCarga}` | `+ idCentroCosto`, que se aplica a **todos** los documentos del lote. Un documento con otro centro se registra solo |
| cxp Nota de venta / factura de compra manual | `registrarManual` (`factura-compra.service.ts:72`) | `+ idCentroCosto` a nivel de documento |
| tsr Gastos de caja chica | `registrarGasto` | `+ idCentroCosto` |
| tsr Registro de egreso | el endpoint de `registro-egreso` (~l.452) | `+ idCentroCosto` (opcional en el FE si ninguna línea lo necesita; lo exige el BE con la propiedad) |

| cxp bandeja: clasificar productos nuevos y registrar (cuando `registrarBD` responde `requiereProductos`) | `POST /carga-documentos/crearProductosYRegistrar/{idDocumentoCxp}` | `+ idCentroCosto` (lo encontró el FE el 2026-11-28; contabiliza igual que `registrarBD`) |

El ingreso de tesorería no lleva centro: no es gasto.

**Cuerpos exactos que manda el FE** (medidos por `omen-saa-2-fe`; `idUsuario` lo pone el servicio con el usuario de
la sesión):
1. `POST /carga-documentos/registrarBD/{id}`: `{ idEmpresa, idUsuario, esIntermediario?, idProductoIntermediario?, observacionAdicional?, idCentroCosto }`
2. `POST /carga-documentos/registrarLote/{idCargaTxt}`: `{ idEmpresa, idUsuario, idCentroCosto }`
3. `POST /fctc/manual`: `{ idEmpresa, idUsuario, idTitular, numEstablecimiento, numPtoEmision, secuencial, autorizacion?, fecha, observacion?, idCentroCosto, subtotal, subcero, descuento, pIVA, vIVA, total, detalles, formasPago? }`
4. `POST /mvch/gasto`: `{ idCaja, fecha, valor, descripcion, observacion, idTitular?, numeroDocumento?, idCentroCosto, idUsuario, (tipoDocumento+idDocumento | idProducto) }`
5. `POST /egrs/procesar`: `{ idEmpresa, idTitular?, idProductoPago, descripcion, valor, fecha, idCuentaDestinoTitular?, idAnticipo?, observacion?, idCentroCosto?, idUsuario }`
6. `POST /carga-documentos/crearProductosYRegistrar/{idDocumentoCxp}`: `{ idEmpresa, idUsuario, productosConGrupo, idCentroCosto }`

`idCentroCosto` puede ser nulo en todos cuando la obligatoriedad está apagada.

**El FE:**
- Un componente compartido de selección, `selector-centro-costo`, con el catálogo de `cnt/service/centro-costo.service.ts`
  (solo activos y de tipo 2, igual que `isCentroSeleccionable` del asiento manual).
- Se usa en las cinco pantallas. Es **requerido** en compras y en caja chica.
- Un 400 que empiece con `CENTRO_COSTO_OBLIGATORIO` o `CENTRO_COSTO_INVALIDO` se muestra tal cual.

### La obligatoriedad la gobierna el BE también en el FE (pedido del integrador, 2026-11-28)
Para que contabilidad no se trabe el lunes si las naturalezas con `manejaCentroCosto = 1` no están bien configuradas en
la base unificada:
- **Endpoint nuevo** `GET /rest/cncs/obligatorio` en el REST de centros de costo (`cnt`). Es un método aditivo, sin
  tocar los demás, y responde 200 `{"obligatorio": true|false}` = `saa.cxp.centroCostoObligatorio`. Una sola propiedad
  gobierna compras, gastos y asiento manual.
- **El FE** consulta ese endpoint al abrir cada pantalla:
  - asiento manual (b1): la validación al agregar al grid y al grabar corre **solo si `obligatorio` es true**;
  - selectores de (b2): son **requeridos solo si `obligatorio` es true**. Si es false, son opcionales, pero si se elige
    un centro igual viaja.
  - Si el endpoint falla, se trata como `false`: no se bloquea la operación por una falla de lectura, y el backend sigue
    siendo la última palabra cuando la propiedad está encendida.

⚠ **Orden de despliegue: el FE va junto con el BE o después, nunca antes.** Si el DTO del backend es una entidad,
Jackson rechaza un campo desconocido (`idCentroCosto`).

### ÍTEM 0, medición antes de programar
- **Dónde vive el centro de costo:** en las líneas del asiento (`DTAS`, como sugiere `centrosDelAsiento`) o en la
  factura. ¿Quién lo pone? ¿El FE lo manda por línea, o sale de una plantilla?
- **Qué es una «línea de gasto o costo»:** cómo distingue hoy el sistema una cuenta de gasto (raíz del plan, naturaleza
  o tipo de cuenta). Copiar el criterio que ya exista (por ejemplo, el del cargador histórico) y no inventar uno.
- Si las pantallas de registro de compras del FE y del asiento manual **ya tienen** el campo de centro de costo por
  línea. Si no lo tienen, hace falta FE, y se dice cuál pantalla.
- `AsientoContableServiceImpl`: el punto exacto donde iría la regla, y si hay cambios de otro equipo en ese archivo en
  `ear/siguiente`.

## c) El XML de retención toma el sustento de la factura (G03)
**Hoy** (`cxc/serviceImpl/RetencionV2ServiceImpl.generarXMLContentRetencionV2` ~l.433):
`writeElement(writer, "codSustento", "02", 6)`, con el valor **fijo**. Una retención de arriendos declara sustento 02
aunque la compra sea 01.

**Con `saa.sri.retencionSustentoDeLaFactura=true`** (default false): `codSustento` sale del **sustento guardado del
documento sustento**. Es el mismo valor que `SustentoTributarioServiceImpl` le grabó a la compra (`sustentoGuardado`):
hay que medir la columna en FCTC, LQCC, etc. Se agrega a la consulta que arma `doc[]`. Si es nulo, se usa `02`, como
hoy, y se escribe en el log.
- **Solo el XML nuevo.** Las retenciones ya autorizadas no se tocan.

## Pruebas
- **Sin framework:** la decisión de sustento con y sin centro, con y sin IVA.
- **Del líder, en su copia (las tres propiedades en true):**
  - una factura de arriendos con IVA da una retención con `codSustento` 01;
  - una factura sin centro de costo se rechaza con `CENTRO_COSTO_OBLIGATORIO`;
  - una compra con IVA sin centro, con solo `sustentoSinCentroCosto02`, da 02.
  - Con las propiedades en false, todo queda igual.
- `mvn -o -q compile`.
- **Propiedades nuevas para la lista del pase:** `saa.sri.sustentoSinCentroCosto02`, `saa.cxp.centroCostoObligatorio` y
  `saa.sri.retencionSustentoDeLaFactura`, todas con default false.
