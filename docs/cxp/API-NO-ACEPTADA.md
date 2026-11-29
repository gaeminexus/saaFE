# API — «No aceptada» de documentos electrónicos CXP (lote #21)

Espejo del contrato del backend (`DocumentoCxpRest`, base `/SaaBE/rest/dcxp`; BE `ear/siguiente` 01cf0253).

## POST `/dcxp/noAceptar`
Body `{"ids":[101,102],"motivo":"servicio no recibido","idUsuario":7}` — motivo obligatorio (hasta 500).
- 200 `{exito, marcados:[ids], omitidos:[{idDocumentoCxp, motivo}], mensaje}`. Un documento que no se puede marcar NO hace fallar el lote: vuelve en `omitidos`.
- 400 sin usuario válido · 409 `{"error":"…"}` si falta el motivo o los ids.

## POST `/dcxp/revertirNoAceptado/{id}`
Body `{"idUsuario":7}` → 200 `{exito, idDocumentoCxp, estadoDocumento (al que vuelve), mensaje}`; 409 si el documento no está en estado 8.

## Datos
- `GET /crtx/buscar`: cada carga trae `noAceptados`; `pendientes` = total − registrados − noAceptados.
- `DocumentoCxp.estadoDocumento = 8` (NO_ACEPTADO) + `estadoAnteriorNoAceptado`, `motivoNoAceptado`, `fechaNoAceptado`, `usuarioNoAceptado`, `fechaReversionNoAceptado`, `usuarioReversionNoAceptado` (fechas como arreglo de Jackson).
- Se marca desde 1 LEIDO, 2 XML_CARGADO, 4 ERROR, 5 NOVEDAD, 6 REVERTIDO. Nunca desde 3, 7 ni 8.

## Front (`bandeja-electronica`)
Selección múltiple + «No aceptada (n)» → diálogo de motivo obligatorio (`no-aceptar-documentos-dialog`); los `omitidos` se muestran con su razón. «Revertir» (icono ↩) sobre documentos en 8. Contadores Registrados / Pendientes / No aceptados en el resumen de la carga (calculados con los documentos de la carga) y columna «No aceptados» en el historial (la muestra si el backend trae `noAceptados`). Filtro por estado (incluye «NO ACEPTADA»).
