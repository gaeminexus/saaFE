# Estado de cuenta con el detalle de pagos — diseño y contrato (laptop2, 2026-12-18)

> Pedido del líder del 18-dic-2026: *«estado de cuenta con el detalle de cómo y cuándo se pagó cada factura»*.
> Diseño y contrato escritos por el árbitro `lap-saa-2-arb`, verificados contra saaBE `main` `49cdc999` y saaFE
> `main` `a9d25ef`. Espejo en `saaFE/docs/cxp/API-ESTADO-CUENTA-DETALLE-PAGOS.md` (las dos copias son iguales).

## 1. Qué se hace y qué no

Se **reutiliza** el reporte de documentos por tercero (omen-saa-1, `b59d6d32`, 3-dic). No hay reporte nuevo.

- **Backend:** el reporte recibe cuatro arreglos: rango sin tope con titular, anticipo cruzado con número, forma
  «Sin registrar», saldo a favor. También una cabecera de titular y una columna de observación en el Excel.
- **Frontend:** la pantalla «Estado de Cuenta de Titular» exporta, además del resumen de hoy, el archivo del
  reporte con el detalle. El título del PDF de resumen se parte en líneas.

**Reglas que no se negocian:**
- Solo lectura. No hay scripts ni cambios de datos.
- No cambia `CarteraCalculo`.
- No cambia la respuesta de `/saldo`, `/factura` ni `/consultaDocumentos`. Solo se **agregan** campos.
- Nada de consultas por factura: todo va por bloques (`porIds`).
- Se mantienen los permisos de cada pantalla.

## 2. Hechos verificados en el código (no re-preguntar)

| # | Hecho | Dónde |
|---|---|---|
| H1 | `MAX_DIAS = 366` se aplica siempre, con o sin titular | `ejb/cxp/util/DocumentosTerceroCalculo.java:31,89` |
| H2 | Los dos reportes leen el anticipo con `left join a.anticipo an` → `an.numeroDoc`. El cruce estándar llena `anticipoOrigen` (`APLCANTO` / `APLPANTO`) | `ReporteDocumentosCxcServiceImpl.java:~87`, `ReporteDocumentosCxpServiceImpl.java:76`; entidades `AplicacionPagoCxc:172`, `AplicacionPagoCxp:178` |
| H3 | `nombreForma(null)` devuelve `null` → la celda queda vacía | `DocumentosTerceroCalculo.java:339` |
| H4 | El código 4 es «Débito automático» en `nombreForma`, en `AplicacionPagoCxp` y en el FE. Solo el comentario de `AplicacionPagoCxc` (líneas 46 y 179) dice «Tarjeta». En clientes no hay registros con 4 | — |
| H5 | El orden ya es el pedido: documentos por fecha de emisión y, dentro de cada uno, movimientos por fecha. Las aplicaciones no activas ya se excluyen | `DocumentosTerceroCalculo.armar` |
| H6 | Los `.jrxml` del reporte están en sintaxis **compacta**, sin `query`, y se llenan desde una colección | `rep/{cxc,cxp}/RPRT_DCMN_TRCR{,_XLS}.jrxml` |
| H7 | Los totales del PDF suman `total`, `iva`, …, `saldo` de las filas; el anexo (sección 2) deja esos campos en null | `RPRT_DCMN_TRCR.jrxml:37-55` |
| H8 | La pantalla filtra en local: fechas sobre `d.fecha`, texto, tipos, monto, «solo con saldo» y estado (`TODOS`, `PENDIENTE`, `PARCIAL`, `PAGADA`). Su «Saldo por cobrar/pagar» suma `saldoPendiente` **solo de las facturas** (incluye liquidaciones y notas de venta en proveedor) | `estado-cuenta-titular.component.ts:116-150, 311-356` |
| H9 | La pantalla del reporte (`reporte-documentos.component.ts:86`) repite el tope de 366 días en el FE | — |

## 3. Cambios del backend (saaBE)

Los archivos se pueden tocar solo dentro de esta lista:
- `ejb/cxp/util/DocumentosTerceroCalculo.java`
- `ejb/cxp/service/dto/FilaDocumentoTercero.java`
- `ejb/cxp/serviceImpl/ReporteDocumentosCxpServiceImpl.java`
- `ejb/cxc/serviceImpl/ReporteDocumentosCxcServiceImpl.java`
- `model/cxc/AplicacionPagoCxc.java` (**solo comentarios**)
- `rep/cxc/RPRT_DCMN_TRCR.jrxml`, `rep/cxc/RPRT_DCMN_TRCR_XLS.jrxml`, `rep/cxp/RPRT_DCMN_TRCR.jrxml` y `rep/cxp/RPRT_DCMN_TRCR_XLS.jrxml`, con sus `.jasper`
- `src/test/java/com/saa/ejb/cxp/util/DocumentosTerceroPruebas.java`

### B1. Rango sin tope con titular, y fechas opcionales con titular
- En `Filtro` se agrega `public boolean desdePedido`.
- En `filtro(...)`:
  - **Con `idTitular`:**
    - `desde` vacío → `desde = LocalDate.of(1900, 1, 1)` y `desdePedido = false`.
    - `hasta` vacío → `hasta = hoy`.
    - **No** se aplica `MAX_DIAS`.
  - **Sin `idTitular`:** todo como hoy. Las dos fechas son obligatorias y el tope es de 366 días, con el mismo mensaje.
- `MAX_DOCUMENTOS = 5000` se mantiene en todos los casos.
- `P_RANGO`:
  - con `desdePedido = false` → `"Todos los documentos emitidos hasta el dd/MM/yyyy"`;
  - en otro caso, como hoy.
- El `Content-Disposition` de los dos REST usa `filtro.desde`. Con `desdePedido = false`, el nombre del archivo
  lleva `inicio` en vez de `1900-01-01`. Es un cambio mínimo en el REST, permitido: `AplicacionPagoCxcRest` y
  `AplicacionPagoCxpRest`, solo esa línea.

### B2. Anticipo cruzado con número y fecha
- En la consulta de aplicaciones de **cada** servicio se agrega `left join a.anticipoOrigen ao`.
- **Las columnas nuevas van AL FINAL del `select`**, para no correr los índices posicionales que ya existen
  (`f[k + 22]` y los demás). Orden exacto, después de `an.numeroDoc`:
  `an.fechaAnticipo, ao.numeroDoc, ao.fechaAnticipo, a.observacion`. Son 4 columnas nuevas: `k+23` … `k+26`.
- En `movimientos(...)`, la rama del anticipo queda así:
  - si `an.numeroDoc` no es null, usa `an`;
  - si no, y `ao.numeroDoc` no es null, usa `ao`;
  - el texto es `"Anticipo " + numero + " (" + dd/MM/yyyy + ")"`, sin el paréntesis si la fecha es null.
- La rama solo entra si no hubo NC, ND ni retención, igual que hoy.
- El `else if` del anticipo tiene que considerar **también** `ao`. Hoy solo mira `f[k + 22]`.

### B3. Pago sin forma → «Sin registrar»
- Si `tipoDocPago == TipoDocPagoAplicacion.COBRO_DIRECTO` y la forma es null → `"Sin registrar"`.
- Las retenciones, NC, ND, anticipos y caja chica siguen sin forma: no la tienen.
- El cambio va en `DocumentosTerceroCalculo` (función pura, para poder probarla). **No** va en `nombreForma`, que
  también usan los trámites.

### B4. Código 4
Solo se cambian los dos comentarios de `AplicacionPagoCxc` (líneas ~46 y ~179) de «Tarjeta» a «Débito automático».
No se tocan datos ni lógica.

### B5. Observación del pago (solo Excel)
- Campo nuevo `movObservacion` (String) en `FilaDocumentoTercero`, con getter y setter.
- Se llena con `a.observacion` en las filas de movimiento. Los trámites van sin observación.
- Columna nueva **«Observación del pago»** en los dos `_XLS.jrxml`, **al final**. **No** va en el PDF.
- Llega también al JSON de `/consultaDocumentos` como campo agregado.

### B6. Saldo a favor (anticipos disponibles) — solo en el archivo
- **Constante:** `FilaDocumentoTercero.SALDO_A_FAVOR = 3`.
- **Cuándo se agrega:**
  - solo en `generar()` (el archivo), **no** en `filas()`, así que `/consultaDocumentos` no cambia;
  - solo con `idTitular` informado y sin corte pedido (`!filtro.cortePedido`).

  El motivo de la segunda condición: el saldo del anticipo es el de hoy y no se puede reconstruir a otra fecha.
- **Universo:**
  - cliente: `AnticipoCliente`;
  - proveedor: `AnticipoProveedor`;
  - del titular y de la empresa, con `estado in (INGRESADO 1, CONFIRMADO 2)` y `saldo > CarteraCalculo.TOLERANCIA`.

  Es el mismo criterio de la pantalla, que excluye los estados 3 ANULADO y 4 MIGRADO. Usar las constantes de
  `EstadoAnticipoCliente` y `EstadoAnticipoProveedor`. Una consulta por titular, no por documento.
- **Fila** (como el anexo):
  - `seccion = 3`, `tipo = "Anticipo"`, `numero = numeroDoc`, `fecha = fechaAnticipo`;
  - `movValor = valor`, `sinAplicar = saldo`, `primera = TRUE`;
  - `total`, `saldo`, `pagado` y los demás importes, **null**.

  Así no entra en ningún total (H7).
- **Orden:** después del anexo del mismo tercero. El sort ya ordena por `seccion`.
- **En el PDF:** encabezado de sección «Saldo a favor — anticipos disponibles (informativo, no resta del saldo)», con
  número, fecha, valor y saldo, y subtotal propio del saldo.
- **En el Excel:** en la columna de sección, `3 → "Saldo a favor"`. Las expresiones que hoy dicen
  `seccion == 2 ? …` se revisan una por una para que la 3 se comporte como la 2.

### B7. Cabecera de titular en el PDF y el Excel
- **Parámetros nuevos**, solo cuando viene `idTitular`:
  - `P_TITULAR`: nombre;
  - `P_IDENTIFICACION`;
  - `P_ROL`: `"Cliente"` en cxc, `"Proveedor"` en cxp;
  - `P_SALDO`: texto `"Saldo por cobrar: 1.234,56"` o `"Saldo por pagar: …"`, igual a la suma de `saldo` de las
    filas de la sección 1.
- Se imprimen en el título, debajo del nombre del reporte, con
  `printWhenExpression $P{P_TITULAR} != null`. Sin titular, el reporte sale idéntico a hoy.
- `P_RANGO` y `P_SALDOS_AL` ya existen y se mantienen.

### B8. Plantillas
- Las cuatro se editan en sintaxis compacta. Después, para cada una:
  `compilar-jasper.bat <ruta-al-jrxml>` y `verificar-fill-jasper.bat <ruta-al-jasper>`.
- Además, exportar un PDF y un Excel reales por `generarReporteDesdeColeccion`, con filas armadas a mano con datos
  ficticios (las tres secciones, una factura con dos pagos y una retención) y **mirar el archivo**.
- Ningún `fontName="Tahoma"`. Ningún `<style>` anónimo dentro de un `element`.

### B9. Pruebas (`DocumentosTerceroPruebas`, se corren con `tools/pruebas/correr-pruebas-documentostercero.sh`)
Casos nuevos:
- rango de 500 días **con** titular → acepta; el mismo **sin** titular → 400;
- con titular y `desde` vacío → `desde = 1900-01-01` y `desdePedido = false`;
- forma «Sin registrar» en un pago directo sin forma, y vacía en una retención sin forma;
- una factura con dos pagos y una retención → tres filas de movimiento en orden de fecha, con el saldo correcto;
- el texto del anticipo desde `anticipoOrigen`. Si la función no es pura, extraer el armado del texto a un método
  estático de `DocumentosTerceroCalculo` y probar ese.

Las 29 verificaciones de hoy tienen que seguir pasando.

## 4. Contrato (lo que consume el FE)

Endpoints existentes. No cambia ninguna ruta.

```
GET /SaaBE/rest/aplc/reporteDocumentos      (cliente)
GET /SaaBE/rest/aplp/reporteDocumentos      (proveedor)
    ?idEmpresa=…&idTitular=…&desde=yyyy-MM-dd&hasta=yyyy-MM-dd&estado=TODOS|CON_SALDO|PAGADOS
    &formato=PDF|EXCEL&idUsuario=…        [&corte=yyyy-MM-dd — el estado de cuenta NO lo manda]
```

| Caso | Respuesta |
|---|---|
| OK | `200`, cuerpo binario. PDF: `application/pdf`. EXCEL: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
| Parámetros inválidos | `400`, JSON `{"mensaje": "..."}` |
| Sin documentos | `404`, JSON `{"mensaje": "No hay documentos en el rango"}` |
| Más de 5.000 documentos | `400`, `{"mensaje": "Hay más de 5000 documentos ..."}` |

**Cambios de contrato:**
- **Con `idTitular`, `desde` y `hasta` son opcionales** y no hay tope de días. Sin `idTitular`, como antes.
- `GET /aplc|aplp/consultaDocumentos`: cada fila trae el campo **nuevo** `movObservacion` (string o null). No
  trae filas de sección 3.

**Trampas para el FE:**
- El error de la descarga llega como `Blob`. `ReporteDocumentosService.error()` ya lo lee: no reescribir.
- `estado` del reporte no tiene `PENDIENTE` ni `PARCIAL` por separado. Ver §5.
- El reporte solo trae las facturas, sus movimientos, el anexo de NC/ND sin aplicar y el saldo a favor. **No** trae
  las retenciones, NC ni ND como documentos sueltos, que la pantalla sí lista. Su total es el saldo de facturas, que
  es lo mismo que suma la tarjeta «Saldo por cobrar/pagar» (H8).

## 5. Cambios del frontend (saaFE)

Los archivos se pueden tocar solo dentro de esta lista:
- `src/app/modules/tsr/forms/estado-cuenta-titular/estado-cuenta-titular.component.{ts,html,scss}`
- `src/app/modules/cxp/service/reporte-documentos.service.ts`
- `src/app/modules/cxp/forms/reportes/reporte-documentos/reporte-documentos.component.ts` (solo F4)
- `src/app/shared/services/export.service.ts` (solo F3)

### F1. Dos modos de exportación
- Los botones de exportar de hoy (CSV y PDF) pasan a un menú o grupo con dos bloques:
  - **«Resumen»**: CSV y PDF, exactamente lo de hoy.
  - **«Con detalle de pagos»**: PDF y Excel.
- Los dos bloques se muestran en los dos roles.
- «Con detalle de pagos» llama a
  `ReporteDocumentosService.descargar(rol === CLIENTE ? 'cxc' : 'cxp', filtro)`.
- **Filtro:**
  - `idEmpresa` de la sesión, igual que en `reporte-documentos.component.ts`;
  - `idTitular = titular().codigo`;
  - `idUsuario`, igual que en `reporte-documentos.component.ts`;
  - `desde` y `hasta` = `fDesde` y `fHasta` en `yyyy-MM-dd`; **vacíos si no están puestos**;
  - `corte` no se manda;
  - `estado`:
    - `TODOS` y sin «solo con saldo» → `TODOS`;
    - `PENDIENTE` o `PARCIAL`, o «solo con saldo» → `CON_SALDO`;
    - `PAGADA` → `PAGADOS`.
- `FiltroReporteDocumentos.desde` y `.hasta` pasan a opcionales (`string | null`). `parametros()` no las manda si
  vienen vacías.
- **Aviso antes de descargar.** Es un `snackBar` o un diálogo de confirmación, y no bloquea. Se muestra cuando hay
  filtros que el detalle no aplica:
  - texto;
  - monto desde/hasta;
  - tipos de documento;
  - estado `PENDIENTE` o `PARCIAL` (el detalle trae los dos juntos).

  Texto: *«El detalle de pagos no aplica estos filtros: …; incluye todas las facturas del titular en el rango y
  estado elegidos.»*
- Nombre del archivo: `EstadoCuenta_{titular}_{Rol}_detalle.{pdf|xlsx}`.
- Errores: mostrar el mensaje que entrega el servicio. Mientras descarga, deshabilitar los botones.
- La descarga del blob copia el patrón de `reporte-documentos.component.ts` `descargar()`.

### F2. Permisos
Los botones nuevos están donde ya están los de exportar, con la misma guarda. No se crean permisos.

### F3. Título del PDF de resumen (`ExportService.exportToPDF`, compartido por ~27 pantallas)
- Se agrega un parámetro **opcional** al final, `lineasCabecera?: string[]`.
- El título se parte con `doc.splitTextToSize(title, anchoPagina - 28)`.
- **Si el título cabe en una línea y no hay `lineasCabecera`**, todo queda en las mismas coordenadas de hoy: título
  en `y = 15`, «Generado el» en `y = 25`, tabla en `startY: 35`. **Esto es obligatorio:** las demás pantallas no
  pueden cambiar de aspecto.
- Si el título ocupa más líneas, o hay `lineasCabecera` (tamaño de fuente 10, una por renglón), se desplazan hacia
  abajo «Generado el» y el `startY` de la tabla.
- El fallback sin `autoTable` respeta el mismo desplazamiento.
- El estado de cuenta llama con:
  - `title = "Estado de Cuenta"`;
  - `lineasCabecera = [nombreTitular + " (" + rol + ")", "Identificación: …", etiquetaSaldo + ": …"]`.

  Si `titular()` trae la identificación, se usa; si no, ese renglón se omite.

### F4. Coherencia de la pantalla del reporte
En `reporte-documentos.component.ts:86`, el tope de 366 días se aplica **solo si no hay titular elegido**, igual que
el backend.

### F5. Verificación
- `npx ng build --configuration development` sin errores.
- Abrir otra pantalla que exporte a PDF con `ExportService` y confirmar en el código que pasa por la rama de una línea.

## 6. Verificación de aceptación (la hace el líder en producción, solo lectura)

- **Cliente con `CBR.FCTR.COMPRADOR = 83`:** 11 facturas de mayo 2025 a marzo 2026 (de la 531 a la 669). La 608, la
  623 y la 637 salen pagadas el 15-dic-2025 por transferencia; la 650, el 4-mar-2026. El total coincide con la
  pantalla.
- **Cliente con `COMPRADOR = 73`:** saldo 0,00 y un anticipo disponible de 6,98 en la sección «Saldo a favor».
- **Proveedor con retención, transferencia y anticipo:** las tres líneas, con su número; el saldo es el de la pantalla.
- **Otra pantalla con `ExportService`:** sale igual que antes.

## 7. Sobre la fecha de pago (no se cambia)

`movFecha` es `APLCFAPL` / `APLPFAPL`:
- en los cobros normales es el día del depósito;
- en las regularizaciones de 2025-2026 registradas en diciembre es la fecha del asiento de regularización, y la fecha
  real está en la referencia o en la observación.

No se tocan esas fechas: son de meses ya presentados. Por eso va la columna «Observación del pago» en el Excel
(B5). **El Excel no se entrega al cliente sin revisarlo**: la observación es texto interno.

## 8. Decisiones tomadas por el árbitro (el usuario puede objetarlas)

1. **Código 4** = «Débito automático» en los dos roles. Solo cambian comentarios.
2. **Sin fechas**, el backend arranca en el primer documento (`1900-01-01` interno). El FE no lo calcula.
3. **«Resumen»** sigue en CSV y PDF del lado del FE. El Excel real es el del detalle.
4. **El saldo a favor va solo en el archivo**, con titular y sin corte, para no tocar `/consultaDocumentos`.
5. **`PENDIENTE` y `PARCIAL` se mapean a `CON_SALDO`** y se avisa.
6. **(2026-12-18, a raíz de lo que encontró el FE.)** `pago-cuotas.component.ts:720` (crd) pasa un `\n` en el
   título de `exportToPDF`. Su ruta está retirada (`app.routes.ts:1217`, lote U3) y el título ya salía encimado
   con «Generado el». F3 se aplica tal cual: esa es la única pantalla que cambia de aspecto, y para mejor.
7. **El caso `PAGADA` con «solo con saldo» marcado** es contradictorio: la pantalla queda vacía. «Con detalle de
   pagos» usa la misma guarda que el resumen (`hayDatosParaExportar()`): si `documentosFiltrados()` está vacío, avisa
   y no descarga.

## 9. Estado

| Ítem | Estado |
|---|---|
| Diseño y contrato | escrito el 2026-12-18 |
| Backend B1–B9 | pendiente (`lap-saa-2-be`) |
| Frontend F1–F5 | pendiente (`lap-saa-2-fe`). Puede arrancar en paralelo: el contrato no depende de B6–B8 |
| EAR y nota de despliegue | pendiente (árbitro) |
