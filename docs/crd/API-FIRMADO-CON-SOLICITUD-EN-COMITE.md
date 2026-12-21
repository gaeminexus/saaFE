# CRD: subir el firmado exigido con la solicitud en aprobación (laptop2, 2026-12-21)

Equipo `lap-saa-2`. Pedido del usuario: corregir el defecto. Se basa en el trabajo de omen-saa-1 del 2026-12-17
(`API-DOCUMENTOS-IMPRESOS-POR-MONTO.md`, commits `ca67d307`/`aef27657` y saaFE `a7ff68f`), sin cambiarlo.

## El defecto

Con `saa.crd.licitudFondosAntesDeAprobar` encendida (lo está en producción desde el 2026-12-17):

1. Una solicitud de USD 10.000 o más pasa a **EN_APROBACION (2)** (al comité) sin el formulario de licitud firmado.
2. En EN_APROBACION, la solicitud **no admite adjuntos**:
   - el BE lo bloquea con `AdjuntoRest.post`, que llama a `exigeEditable` y responde `SOLICITUD_NO_EDITABLE` (solo
     acepta INGRESADA (1) y DEVUELTA (3));
   - en el FE, la tarjeta «Documentos que se firman» de `solicitud-edit` va con `permiteSubir=false`.
3. Cuando el comité aprueba el último nivel, `SolicitudPrestamoServiceImpl.aprobarSolicitud` crea el préstamo y lo
   aprueba en la misma transacción. `PrestamoServiceImpl` (~l.563) exige el firmado, y el préstamo recién creado no
   tiene adjuntos. La aprobación falla con 409 `LICITUD_SIN_FIRMA`.
4. La única salida hoy es devolver la solicitud, subir el firmado y reenviarla.

## La corrección

**Con la solicitud en EN_APROBACION (2) se puede crear, y solo crear, un adjunto cuyo tipo sea el firmado exigido de
un documento aplicable a la solicitud.** Lo demás sigue cerrado, igual que hoy:
- los otros tipos de adjunto;
- modificar o borrar adjuntos;
- requisitos, perfil, datos y comentarios;
- los demás estados (APROBADA, RECHAZADA, DESISTIDA).

«Firmado exigido aplicable a la solicitud» = existe en `CRD.DOIM` una fila **activa** (`estado = 1`) con
`exigeFirmado = 1`, `idTipoAdjunto` = el tipo del adjunto y `aplica` en `S` o `A`.

- **No se mira el monto.** Si alguien sube el firmado de una solicitud que no lo necesitaba, no hace daño.
- **No depende de la propiedad.** Con la exigencia apagada también se deja subir, porque el documento sirve igual.

### BACKEND

1. **`SolicitudPrestamoService.exigeEditableParaAdjunto(Long idSolicitud, Long idTipoAdjunto)`**, método nuevo:
   - INGRESADA (1) o DEVUELTA (3): pasa, igual que `exigeEditable`;
   - EN_APROBACION (2) y el tipo es un firmado exigido aplicable a la solicitud: pasa;
   - en cualquier otro caso: el mismo error de hoy (`SOLICITUD_NO_EDITABLE`, con la misma respuesta HTTP vía
     `RespuestaSolicitudHija`);
   - con `saa.crd.solicitudesSeparadas` apagada o sin `idSolicitud`, no hace nada, como `exigeEditable`.

   La pregunta «¿es firmado exigido aplicable a la solicitud?» va en `DocumentoImpresoService`, por ejemplo
   `esFirmadoExigidoDeSolicitud(Long idTipoAdjunto)`. La decisión pura, en `ReglaDocumentoImpreso`, para poder
   probarla sin servidor.
2. **`AdjuntoRest.post`**: cambia `exigeEditable(idSolicitud)` por
   `exigeEditableParaAdjunto(idSolicitud, registro.getTipoAdjunto() != null ? registro.getTipoAdjunto().getCodigo() : null)`.
   `put` y `delete` no cambian.
3. **Pruebas sin framework**, siguiendo el modelo de `tools/pruebas/` (puede ir dentro de un `.sh` existente de
   omen-saa-1 solo si es el de `ReglaDocumentoImpreso`; si no, uno nuevo `correr-pruebas-firmadoencomite.sh`). Cada
   estado (1, 2, 3, 4, 5, 6) cruzado con «tipo firmado» y «otro tipo»: solo pasan 1 y 3 con cualquiera, y 2 con el
   firmado.

### Contrato para el FE

- `POST /SaaBE/rest/adjn` con `idSolicitud` (o el campo que use hoy la subida de la solicitud) y `tipoAdjunto.codigo`
  = el `idTipoAdjunto` del documento aplicable: con la solicitud en EN_APROBACION ahora responde **201**, igual que
  en INGRESADA.
- Cualquier otro tipo en EN_APROBACION sigue respondiendo el error `SOLICITUD_NO_EDITABLE` de hoy.
- `GET /doim/aplicables/solicitud/{id}` no cambia: `firmadoCargado` ya cuenta los adjuntos de la solicitud.

### FRONTEND

1. **`documentos-firmados.component`** acepta subir a una **solicitud**, además de a un préstamo:
   - un `input` nuevo `idSolicitud`, alternativo a `idPrestamo`;
   - con `idSolicitud`, el archivo y la fila se crean como adjunto de la solicitud, **igual que hoy los crea la
     sección Adjuntos de la solicitud** (misma carpeta de archivos, mismos campos de la fila; copiar de esa
     pantalla, no inventar);
   - el comportamiento con `idPrestamo` no cambia.
2. **`solicitud-edit`**: la tarjeta va con `permiteSubir = true` y con `idSolicitud` cuando la solicitud está en
   INGRESADA (1), EN_APROBACION (2) o DEVUELTA (3).
   - En los otros estados queda como hoy: solo lectura con `ayudaSubirFirmado`.
   - Cambia el texto de ayuda: «La solicitud ya no admite adjuntos: el firmado se carga con la solicitud Ingresada,
     en aprobación o Devuelta.»
   - Al subir, se vuelven a pedir los aplicables (el `(cambio)` que ya usa el préstamo).
3. Un error del BE se muestra tal cual.

## Despliegue

Sin scripts ni propiedades. El FE va **junto con el BE o después**: antes, el BE rechazaría la subida en estado 2.

## Prueba de humo, la hace el líder

- La solicitud de USD 10.000 o más que está en comité: subir el firmado desde la tarjeta → «Firmado cargado».
  Después, el comité aprueba sin `LICITUD_SIN_FIRMA`.
- En la misma solicitud en comité, intentar subir otro tipo de adjunto desde la sección Adjuntos: sigue rechazado.
