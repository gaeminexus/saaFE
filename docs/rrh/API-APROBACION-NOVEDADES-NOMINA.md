# Contrato: aprobación de novedades de nómina por separado (RRHH #20, ítem 23)

**Equipo 2 (`omen-saa-2`), 2026-11-29.** Diseño BE: `saaBE/docs/logica-negocio/rhh/RRHH-20-MOTOR-NOMINA-9-17-18-23.md`.
Ramas: BE `omen2-rrhh-20`, FE `omen2-rrhh-20-fe`. **BE y FE van en el mismo EAR.**

## 1. Endpoint nuevo: `POST /rest/nvnm/aprobar?usuario=<nombre>`
- **Cuerpo:** `List<Long>`, los `codigo` de las novedades. Ejemplo: `[101, 102, 103]`.
- **`usuario`:** el **nombre** de la sesión, `usuarioSesion()`. Es obligatorio y tiene que existir. Nunca `''` ni `null`.
- **Todo o nada:** si una falla, no se aprueba ninguna.
- Una novedad que ya estaba aprobada no se toca: conserva su autor y su fecha, y no cuenta en el resultado.
- El servidor escribe juntos `aprobada='S'`, `usuarioAprueba` y `fechaAprobacion`, con la fecha del servidor. **El FE
  no los manda.**

| Respuesta | Cuerpo | Qué hace el FE |
|---|---|---|
| **200** | número, la cantidad aprobada | «N novedad(es) aprobada(s)», y recargar la lista |
| **400** | texto: lista vacía o usuario inválido | Mostrar el texto del servidor |
| **403** | texto: «No tiene permiso para aprobar novedades de nómina…» | Mostrar el texto. No reintentar |
| **404** | texto: «No existe la novedad N. No se aprobó ninguna de la tanda.» | Mostrar el texto y recargar |
| **500** | texto | Mostrar el texto, por ejemplo una novedad anulada o un período cerrado |

⚠ El `handleError` de `NovedadNominaService` devuelve `of(null)` y se traga el texto. El método nuevo
`aprobar(codigos, usuario)` tiene que dejar llegar el `HttpErrorResponse`, con su `status` y su texto, al componente.

## 2. La pantalla de novedades (`rrh/forms/procesos/novedades-nomina`)
- **Aprobar.** `aprobarSeleccionadas()` deja el `forkJoin` de `update(...)` con `aprobada:'S'`, `usuarioAprueba` y
  `fechaAprobacion`, y hace **una** llamada a `aprobar(codigos, usuarioSesion())`. Después recarga las novedades.
- **Permiso.**
  - `Permisos.RRH_APROBAR_NOVEDAD = 1572` en `shared/model/permisos.ts`, con su comentario de ruta
    `SAA > RECURSOS HUMANOS > PROCESOS > NOVEDADES DEL PERIODO > APROBAR NOVEDAD`.
  - La selección para aprobar y el botón «Aprobar» se muestran **solo** si
    `PermisosService.verificar(Permisos.RRH_APROBAR_NOVEDAD)` da `permitido`. Se verifica una vez al entrar.
  - Con el interruptor de permisos apagado, todos ven la acción, como hoy.
- **Captura y edición.**
  - El alta ya manda `aprobada:'N'`.
  - En la edición, el FE **no** cambia `aprobada`, `usuarioAprueba` ni `fechaAprobacion`: manda lo que trajo.
  - El aviso de «editar devuelve a pendiente» va en el §3.

## 3. Lo que cambia en el servidor con `saa.rhh.aprobacionNovedadSeparada=true` (apagada por defecto)
- `POST`/`PUT /rest/nvnm` ya **no** aprueban:
  - **Alta:** queda `aprobada='N'`, venga lo que venga.
  - **Edición:** los tres campos se conservan de lo guardado.
- **Editar una novedad aprobada** cambiando empleado, concepto, período, cantidad o valor la devuelve a **pendiente**.
  El FE muestra un aviso antes de guardar esa edición: «Esta novedad está aprobada. Si cambia el empleado, el concepto,
  la cantidad o el valor, volverá a quedar pendiente de aprobación.» El aviso va siempre, con la propiedad apagada o
  encendida: el FE no conoce la propiedad y el texto no daña.
- `aprobar` verifica el permiso **también en el servidor**, y sin él responde 403.

Con la propiedad apagada, `POST`/`PUT` siguen como hoy, y `aprobar` funciona igual, sin verificar el permiso en el
servidor.

## 4. Validaciones nuevas en `POST`/`PUT /rest/nvnm` (sin propiedad)
- **Ítem 18.** Si el empleado no tiene contrato vigente en el período, la respuesta es error con el texto «El empleado no
  tiene contrato vigente en el período …: la novedad no entraría en la nómina». Pasa en el alta, o cuando se cambia el
  empleado o el período.
- **El FE muestra el texto del servidor.** Hoy `add` y `update` pasan por `handleError`: verificar que el componente
  muestre el texto y no un mensaje genérico. Si hace falta, ajustarlo solo para estos dos métodos.

## 5. Antes de encender la propiedad
- Correr `e2-120`: crea el nodo 1572 en `SCP.PJRQ`.
- Asignar el permiso por pantalla al perfil que autoriza la nómina.
- Desplegar este FE.
