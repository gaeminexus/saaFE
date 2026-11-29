# API — Cierre de período contable: candado y excepciones por código de control (C51)

**Equipo:** omen-saa-1 · **Creado:** 2026-11-28 · Espejo del contrato del backend
(`saaBE/docs/logica-negocio/cnt/C51-CANDADO-CIERRE-CONTABLE.md`, rama `ear/siguiente`). Si cambia uno, cambia el otro.
Pantalla: Contabilidad › Procesos › Cierre de Períodos (`cierre-periodo.component.ts`).

## 1. Qué cambió en la pantalla (lote L-2)

- **Se eliminó «Cerrar con diferencias» y el camino «Continuar sin controles».** Ya no se puede cerrar un mes con
  controles en ERROR confirmando con un clic.
- Al pulsar **Cerrar período** la pantalla consulta `GET /prdo/candado/{idEmpresa}/{anio}/{mes}`:
  - **Sin fallas:** confirmación normal (motivo del cierre) y `POST /prdo/cerrar` sin cuerpo, como siempre.
  - **Con fallas:** diálogo con la lista. Cada falla **excepcionable** pide un **motivo obligatorio**; las no
    excepcionables salen marcadas «No se puede excusar: regenere o corrija» y mientras exista alguna el botón
    **Cerrar con excepciones** queda deshabilitado. Con todos los motivos escritos se pide el motivo general del cierre y
    se envía el cuerpo `[{codigoControl, motivo}]`.
  - **Si `GET /prdo/candado` falla, no se cierra:** se muestra el error del backend y se ofrece **Reintentar**.
- Los errores del backend se muestran tal cual (`CIERRE_CANDADO: …`, `CIERRE_CANDADO_EXCEPCION`,
  `CIERRE_PROVISION_DESCUADRADA`, etc.).

## 2. `GET /prdo/candado/{idEmpresa}/{anio}/{mes}` (solo lectura)

No depende de que el candado esté encendido (`saa.cierres.candadoCierre`).

```json
{
  "idEmpresa": 1, "anio": 2026, "mes": 7,
  "candadoActivo": true,
  "bloquearia": true,
  "fallas": [
    { "origen": "CONTROL", "codigo": "BANCO_1.1.01.02", "descripcion": "…", "valor": -2351.20, "detalle": "…",
      "excepcionable": true, "cubierta": false, "motivoExcepcion": null },
    { "origen": "G", "codigo": "G_NO_VIGENTE", "descripcion": "…", "valor": null, "detalle": "…",
      "excepcionable": false, "cubierta": false, "motivoExcepcion": null }
  ]
}
```

- `origen`: `CONTROL` (semáforo de controles) o `G` (estructuras G40–G51).
- No excepcionables: `G_NO_GENERADAS`, `G_NO_COMPLETA`, `G_VALIDACION_ERRORES`, `G_NO_VIGENTE`.
- La pantalla usa `fallas[]` para decidir (vacío = sin diálogo). No usa `candadoActivo` ni `bloquearia` para saltarse el diálogo.
- Modelo TS: `ResultadoCandado` y `FallaCandado` en `src/app/modules/cnt/model/periodo.ts`.

## 3. `POST /prdo/cerrar?idEmpresa&anio&mes&usuario&ip&motivo` + cuerpo opcional

Cuerpo JSON **opcional**: `[{"codigoControl": "BANCO_1.1.01.02", "motivo": "conciliación pendiente, extracto del banco"}]`.

- `codigoControl` = `codigo` de la falla; el motivo es obligatorio y no vacío (si no: 400 `CIERRE_CANDADO_EXCEPCION`).
- Sin excepciones el FE manda **sin cuerpo** (`null`), igual que antes.
- Con el candado encendido, un ERROR sin excepción responde `CIERRE_CANDADO: …` con código y valor de cada falla.
- Las excepciones quedan en la bitácora `CNT.HCPR` (motivo del cierre + `CANDADO EXCEPCIONES: …`).
- Servicio: `CierrePeriodoService.candado(...)` y `CierrePeriodoService.cerrar(..., excepciones?)`.

## 4. Archivos del FE

- `src/app/modules/cnt/forms/cierre-periodo/cierre-periodo.component.ts` (flujo de cierre)
- `src/app/modules/cnt/forms/cierre-periodo/cierre-periodo.component.html` (botón deshabilitado mientras consulta)
- `src/app/modules/cnt/dialog/excepciones-cierre-dialog/excepciones-cierre-dialog.component.ts` (diálogo nuevo)
- `src/app/modules/cnt/service/cierre-periodo.service.ts` y `src/app/modules/cnt/model/periodo.ts`
