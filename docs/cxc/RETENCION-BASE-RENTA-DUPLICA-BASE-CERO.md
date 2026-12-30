# CXC: la retención emitida duplica la base 0 % en la base de renta (laptop2, 2026-12-29)

Equipo `lap-saa-2`. El usuario aprobó la corrección el 2026-12-29.

## El caso

Llegaron dos reclamos de proveedores:
- una nota de venta (02) de 9,90, toda con tarifa 0 %, salió con una base de renta de **19,80**;
- una factura (01) con productos de tarifa 0 % también salió con la base inflada.

## La causa (verificada en el código)

`saaFE/src/app/modules/cxc/forms/emitir/retencionesv2/retencionesv2.component.ts` l.~321 (`onSelectDocumentoRetenido`):

```ts
this.docResTSinImpuestos = this.rd(subtotal + subcero);  // "base gravada + base cero"
```

Y la base de renta es `docResTSinImpuestos` (l.~393). El comentario supone que `subtotal` es solo la base gravada. **En los
documentos de compra no es así:**

| Documento retenido | Quién graba el `subtotal` | Qué contiene |
|---|---|---|
| Factura de compra (01), por carga de XML | `ProcesoCargaDocumentosServiceImpl` l.~2306 | `totalSinImpuestos`: **incluye** la base 0 |
| Nota de venta manual (02) | `FacturaCompraServiceImpl` l.~594 | el subtotal digitado; `subcero` es una parte de él |
| NC compra (04) y ND compra (05) | `ProcesoCargaDocumentosServiceImpl` l.~3487 y l.~3642 | `totalSinImpuestos`: **incluye** la base 0 |
| Carga histórica de facturas | `CargaHistoricaDocumentoServiceImpl` l.~434 | la suma de todas las bases: **incluye** la base 0 |
| **Liquidación de compra emitida (03)** | `liquidaciones.component.ts` l.~714 → `LiquidacionCompraServiceImpl` l.~925 | `subtotalGravado`: **no incluye** la base 0, que va en `subcero` |

Así que, para los tipos 01, 02, 04 y 05, la base de renta queda inflada exactamente por el valor de `subcero`. Para el
tipo 03, la fórmula actual es correcta.

## La corrección

**Solo FRONTEND**, en `retencionesv2.component.ts`, `onSelectDocumentoRetenido`:

- si el documento retenido es una **liquidación de compra emitida** (tipo `03`, la `LiquidacionEmitir` del selector):
  `docResTSinImpuestos = subtotal + subcero`, como hoy;
- en **cualquier otro tipo** (01, 02, 04 y 05): `docResTSinImpuestos = subtotal`;
- cambiar el comentario de l.~313 y el de l.~392 para que digan la regla real;
- `docResIVACero` sigue siendo `subcero`, solo para mostrarlo. Las bases de IVA y del total no cambian;
- **decidir el tipo por el documento elegido, no por el combo.** Si el selector ya devuelve un objeto distinto para
  la liquidación, usar eso. Si la única forma de saberlo es `idDocumento.codigo`, usarlo, y decir en el reporte cuál
  se usó;
- si para el tipo 03 el selector devuelve una entidad de cxp (cargada por XML, donde `subtotal` incluye la base 0) y
  no la `LiquidacionEmitir`, **reportarlo y detenerse**.

El backend no cambia. Graba lo que manda la pantalla (`baseImponible`, `docResTSinImpuestos`).

## Retenciones ya emitidas

Las que salieron con la base inflada se listan con la consulta R1. Las emitidas por el sistema ya están autorizadas
por el SRI, así que el sistema no las corrige. El contador decide caso por caso:
- **con un porcentaje mayor a 0**, se le retuvo de más al proveedor. Hay que anular la retención en el SRI y emitir una
  nueva con la base correcta;
- **con un porcentaje de 0**, el valor retenido está bien. Solo está mal la base que se informó.

```sql
-- R1) Retenciones de renta emitidas a documentos con base 0 %, y la base que les correspondía (solo lectura)
SELECT r.ID AS id_retencion, r.NUMERO AS retencion, r.FECHA, r.ESTADO, r.ESTADOEMISION,
       t.TTLRIDNT AS proveedor_ident, d.TIPODOCRETEN, d.NUMDOCRETEN, d.CODRETENCION, d.PORCENTAJERETEN,
       d.DOCRESTSINIMPUESTOS, d.DOCRESIVACERO, d.BASEIMPONIBLE, d.VALORRETEN,
       ROUND(d.DOCRESTSINIMPUESTOS - d.DOCRESIVACERO, 2)                              AS base_correcta,
       ROUND((d.DOCRESTSINIMPUESTOS - d.DOCRESIVACERO) * d.PORCENTAJERETEN / 100, 2) AS valor_correcto,
       ROUND(d.VALORRETEN - (d.DOCRESTSINIMPUESTOS - d.DOCRESIVACERO) * d.PORCENTAJERETEN / 100, 2) AS retenido_de_mas,
       f.SUBTOTAL AS subtotal_documento_compra
FROM CBR.DRV2 d
JOIN CBR.RTV2 r ON r.ID = d.RETENCIONV2
LEFT JOIN TSR.TTLR t ON t.TTLRCDGO = r.PROVEEDOR
LEFT JOIN PGS.FCTC f ON f.TITULAR = r.PROVEEDOR AND f.NUMERO = d.NUMDOCRETEN AND f.TIPOCOMPROBANTE = d.TIPODOCRETEN
WHERE d.CODIMPUESTO = '1'
  AND d.TIPODOCRETEN IN ('01', '02', '04', '05')
  AND NVL(d.DOCRESIVACERO, 0) > 0
  AND ABS(d.BASEIMPONIBLE - d.DOCRESTSINIMPUESTOS) < 0.01
ORDER BY r.FECHA, r.NUMERO;
```

**Cómo leerla:**
- una fila es una retención cuya base de renta salió igual al total inflado;
- `base_correcta` es la que debió ir; si la fila tiene `subtotal_documento_compra`, debe coincidir con ella;
- `retenido_de_mas > 0` marca las que perjudicaron al proveedor;
- la columna `ESTADO` sirve para descartar las anuladas;
- `TSR.TTLR.TTLRIDNT` es la identificación del proveedor (verificado en `Titular.java`).

## Asiento de la nota de débito a clientes (revisado, sin defecto)

`AsientoContableServiceImpl` l.~2154 usa `nd.getSubtotal() + nd.getSubcero()`, el mismo patrón. Pero esa ND es de
**cxc** (la emitimos nosotros), y la única que graba su `subtotal` es la pantalla de emisión
(`notas-debito.component.ts` l.~262 y l.~302). Esa pantalla graba en `subtotal` **solo la base gravada** y en
`subcero` la base 0. La suma es el total sin impuestos y el asiento es **correcto**. Ni la carga de XML ni la
histórica escriben la ND de cxc.

## Resultado de R1 (2026-12-29) y consulta corregida R2

El usuario corrió R1 y salieron 6 filas, de 2025-06 a 2026-06. **Ninguna está inflada.** En las seis,
`DOCRESTSINIMPUESTOS` es igual al `SUBTOTAL` del documento de compra. La suma `subtotal + subcero` entró en la pantalla
con el commit `1d2b5dc5` del **2026-08-04**, y las seis retenciones son anteriores. **R1 da falsos positivos:**
supone que toda retención con base 0 salió inflada, y eso solo vale desde esa fecha.

R2 compara contra el documento de compra. Una fila de R2 es una retención cuya base de renta **no** es el subtotal del
documento:

```sql
-- R2) Retenciones de renta (factura o nota de venta) cuya base no es el subtotal del documento de compra (solo lectura)
SELECT r.ID AS id_retencion, r.NUMERO AS retencion, r.FECHA, r.ESTADO, t.TTLRIDNT AS proveedor_ident,
       d.TIPODOCRETEN, d.NUMDOCRETEN, d.CODRETENCION, d.PORCENTAJERETEN,
       f.SUBTOTAL AS subtotal_documento, f.SUBCERO AS base_cero_documento,
       d.BASEIMPONIBLE, d.VALORRETEN,
       ROUND(f.SUBTOTAL * d.PORCENTAJERETEN / 100, 2)                 AS valor_correcto,
       ROUND(d.VALORRETEN - f.SUBTOTAL * d.PORCENTAJERETEN / 100, 2)  AS retenido_de_mas
FROM CBR.DRV2 d
JOIN CBR.RTV2 r ON r.ID = d.RETENCIONV2
LEFT JOIN TSR.TTLR t ON t.TTLRCDGO = r.PROVEEDOR
JOIN PGS.FCTC f ON f.TITULAR = r.PROVEEDOR AND f.NUMERO = d.NUMDOCRETEN AND f.TIPOCOMPROBANTE = d.TIPODOCRETEN
WHERE d.CODIMPUESTO = '1'
  AND d.TIPODOCRETEN IN ('01', '02')
  AND r.FECHA >= DATE '2026-08-01'
  AND ABS(d.BASEIMPONIBLE - f.SUBTOTAL) >= 0.01
ORDER BY r.FECHA, r.NUMERO;
```

Una retención con dos códigos de renta para el mismo documento (la base repartida) también sale en R2, sin que sea un
error. Esos casos se miran a mano.
