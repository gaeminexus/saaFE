# API — Mayorización con usuario y aviso de redondeos (L-12)

**Equipo:** omen-saa-1 · **Creado:** 2026-11-30 · Espejo del backend (`MayorizacionRest.java`, rama `ear/siguiente`,
lote L-12). Si cambia uno, cambia el otro. Pantalla: Contabilidad › Procesos › Mayorización - Proceso
(`mayorizacion-proceso.component.ts`).

## Mayorizar

```
GET /rest/mayorizacion/mayorizacion/{empresa}/{periodoDesde}/{periodoHasta}/{proceso}?usuario=<usuario>
```

| Parámetro | Obligatorio | Qué es |
|---|---|---|
| `empresa`, `periodoDesde`, `periodoHasta`, `proceso` | sí | Como siempre (`proceso` 1 = mayorizar, 2 = mayorizar cierre) |
| `usuario` | no para el backend, **sí para el FE** | Usuario de la sesión. **Sin él no se regularizan los redondeos del mes antes de mayorizar** |

- El FE siempre lo manda (`usuarioSesion()`, igual que U-2/U-4). Si no hay sesión **no llama**: `usuarioSesion()` lanza
  `SesionPerdidaError`, avisa a `SesionPerdidaService` (sale a /login) y la pantalla muestra el mensaje.
- Respuesta `200` con cuerpo literal `OK` (no es JSON: el FE lo pide como `text`).
- **Cabecera `X-Aviso-Redondeos`** (opcional): si la regularización no pudo hacerse (sin plantilla, período cerrado, etc.)
  la mayorización **igual responde OK** y esta cabecera trae el motivo (avisos unidos con ` | `, sin acentos, máx. 1500
  caracteres). **No es un error**: el FE muestra un aviso (snackbar de 15 s + banner «Aviso de redondeos» en la pantalla
  hasta la siguiente ejecución).
- Errores: `500` con el texto `Error al obtener mayorización: …`, que la pantalla muestra tal cual.
- La cabecera solo es legible desde el navegador porque el FE y el backend comparten origen (mismo WAR / proxy de
  desarrollo). Si algún día se sirven desde orígenes distintos, el backend tendrá que exponerla con
  `Access-Control-Expose-Headers: X-Aviso-Redondeos`.

## Desmayorizar

`GET /rest/mayorizacion/desmayorizacion/{empresa}/{desde}/{hasta}/{proceso}` — **sin cambios** (no lleva usuario).

## FE

- `src/app/modules/cnt/service/mayorizacion.service.ts`: `mayorizacion(...)` ahora devuelve
  `Observable<ResultadoMayorizacion>` (`{ aviso: string | null }`) en vez de `Observable<void | null>`. Único llamador:
  `mayorizacion-proceso.component.ts`.
