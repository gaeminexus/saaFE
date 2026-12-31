# Inventario de niveles de la matriz del área financiera — saaFE

> Documento de **solo lectura**: no cambia código ni `permisos.ts`. Es la base para diseñar los nodos
> nuevos del árbol de permisos. Los ids los asigna el usuario; aquí solo hay nombres propuestos.
> Fotografía del código al 2026-12-29: los números de línea ubican, no son contrato. Todo dato marcado
> «no verificado» no se comprobó contra el código.

## Alcance y convenciones

- Matriz del cliente: ~190 opciones de menú (filas 5 a 193) × 4 perfiles. Las columnas se citan siempre
  en el orden de la matriz: **F4** Jefe Financiero, **F3** Jefe de Contabilidad y TH, **F2** Asistente
  Senior, **F1** Asistente Junior. No se copian nombres de personas.
- Niveles: **SA** sin acceso, **C** consulta, **R** registro, **M** registro y modificación, **A** autorización.
- Lectura de niveles que se asumió para proponer nodos: C = abrir y consultar (el nodo de la pantalla);
  R = REGISTRAR; M = REGISTRAR + MODIFICAR; A = AUTORIZAR. Dónde esa lectura no cuadra, está en la sección D
  del módulo.
- Clases de acción (ítem 2): REGISTRAR (crear/cargar/generar), MODIFICAR (editar, eliminar, anular,
  reversar), AUTORIZAR (aprobar, autorizar, cerrar, confirmar, reabrir), OTRA (no encaja; se explica).
- Estructura por módulo: **A** mapeo (ítem 1), **B** acciones de las pantallas con nivel no uniforme
  (ítem 2), **C** nodos hijos propuestos (ítem 3), **D** dudas sin resolver (ítem 4).
  Orden de módulos: cnt, tsr, cxp, cxc, crd, rrh (con los reportes de las filas 151-153).

## Cómo se verifican los permisos hoy (hallazgos transversales)

1. **El menú verifica; la ruta no.** Cada `NavItem` del menú lleva `idPermiso` y, al hacer clic en una hoja,
   `shared/basics/menu/forms/menu-list/menu-list.component.ts` llama a `PermisosService.ejecutarSiPermitido`.
   `authGuard` y `authChildGuard` (`shared/guard/auth.guard.ts`) comprueban solo la sesión: toda pantalla
   es alcanzable por URL sin permiso.
2. **Un `idPermiso` ausente nunca bloquea** (`PermisosService.verificar`), y con el interruptor de permisos
   apagado (rubro 7) tampoco se llama al backend. Es la «activación incremental».
3. **Casi ningún componente verifica al entrar.** Verifican solo acciones sueltas: anulaciones de
   anticipos, parte de Gestión de Documentos (11 puntos), vacaciones, permisos, anticipos de RRHH, cierre
   y reapertura de período contable, y la navegación a pantallas hijas en Créditos. En los módulos cnt,
   tsr, cxp y cxc ningún componente verifica al entrar.
4. **Filas «SIN NODO».** Son las que el menú no cubre con un nodo propio: reutilizan el nodo de otra fila o
   de su padre, o no tienen `idPermiso`. Detalle en la tabla A de cada módulo.
5. **Pantallas fuera del menú pero con ruta** (alcanzables por URL, sin fila en la matriz): se mencionan en
   la sección A o D del módulo donde importan.

## Resumen por módulo (cifras de cada fragmento)

| Módulo | Filas | Mapeadas | SIN NODO propio | NO ENCONTRADA | Pantallas no uniformes (ítem 2) | Dudas (ítem 4) |
|---|---|---|---|---|---|---|
| cnt | 5-26 | 22 | 1 (fila 22) | 0 | 15 | 22 |
| tsr | 27-57 | 31 | 0 (la 48 reutiliza el nodo de la 47) | 0 | 21 | 15 |
| cxp | 58-75 | 18 | 6 (60, 61, 70, 71, 73, 74) | 0 | 13 | 18 |
| cxc | 76-93 | 18 | 3 (91, 92, 93) | 0 | 12 | 12 |
| crd | 94-150 | 57 | 20 (4 sin `idPermiso` en el menú: 132, 139, 147, 148) | 0 | 16 | 16 |
| rrh + reportes | 151-193 | 43 | 1 (fila 189) | 0 | 39 | ~28 |

## Lo más relevante para diseñar los nodos

- **Autorizar sin A en la matriz.** Hay acciones de aprobar, cerrar o confirmar en filas que la matriz no
  marca con A: Aprobación de pagos y confirmación manual (tsr 44 y 46), Conciliación Contable (tsr 55),
  Bandeja de Contabilidad (crd 141), varias de RRHH (168, 169, 177, 178, 184, 186, 188, 192, 193) y
  Confirmar Asiento (cnt 16).
- **A sin acción que la respalde.** Negociaciones (cxp 75) y Financiar Factura (cxc 88) no tienen
  ninguna acción de aprobar o autorizar; en Emitir (cxc 83-85) el único botón graba, autoriza en el SRI y
  contabiliza en una sola llamada, así que A no se distingue de R.
- **Pantallas con C que escriben.** Documentos Electrónicos (cxc 87), Consulta Documentos (cxp 64, botón
  Anular) y varias de Créditos (jubilar y pago de jubilados, Reversar en Consulta de Cobros, etc.) son C en
  las cuatro columnas pero tienen acciones que cambian datos.
- **R distinto de M sin botones que los separen.** Asientos Dinámico (cnt 16) usa un solo botón para crear y
  editar; Centro de Costos Grid (cnt 9) tiene M pero no puede registrar.
- **Nodos existentes que cubren dos clases a la vez.** En Seguimiento de Novedades (cnt 21 y 22) los nodos
  1569 y 1570 mezclan registrar/modificar y autorizar/modificar.

---

# CNT (Contabilidad) — filas 5 a 26

Convenciones: rutas relativas a `src/app`. Todas las rutas CNT cuelgan de `menucontabilidad` (`app.routes.ts:43-181`),
con `canActivate: [authGuard]` y `canActivateChild: [authChildGuard]` en el padre (solo sesión, no permiso).
Todo nodo menciona su id entre paréntesis. "Entrada" = la pantalla verifica un permiso al abrirse. Ninguna de las 22 pantallas
CNT verifica permiso al entrar (se buscó `ejecutarSiPermitido`, `verificar(`, `Permisos.` en cada componente y sus diálogos):
alcanzables por URL con solo sesión. Las verificaciones existentes son en acciones (se indican).
Constantes: `Permisos.*` en `shared/model/permisos.ts`. CNT no usa `PermisosRrh`.

## A. ÍTEM 1 — Mapeo (una fila por fila N)

| N | Opción (módulo > principal > sub) | Componente | Ruta | Constante = id | ¿Menú verifica? | ¿Componente verifica? | F4/F3/F2/F1 | Nota |
|---|---|---|---|---|---|---|---|---|
| 5 | Contabilidad > Parametrización > Naturaleza de Cuentas | modules/cnt/forms/parametrizacion/naturaleza-cuentas/naturaleza-cuentas.component.ts | menucontabilidad/naturaleza-cuentas | CNT_NATURALEZA_DE_CUENTAS = 1256 | Sí (idPermiso 1256, menucontabilidad.component.ts:23) | No (ni entrada ni acciones). Add/edit/delete los hace el componente compartido `shared/basics/table/forms/table-basic-hijos` por `ServiceLocator`; sin gancho de permiso | C/M/C/C | Existe otra ruta `naturaleza-cuentas1` (con resolver y canDeactivate) al mismo componente, fuera del menú |
| 6 | Contabilidad > Parametrización > Plan de Cuentas – Plan Árbol | modules/cnt/forms/parametrizacion/plan-arbol/plan-arbol.component.ts (+ dialog/plan-cuenta-add-edit) | menucontabilidad/plan-cuentas | CNT_PLAN_ARBOL = 1258; hijo CNT_AGREGAR_EDITAR_CUENTA = 1259 | Sí (1258, padre 1257) | Parcial: `onAdd` (:705,:738) y `onEdit` (:764) verifican 1259; `onDelete` (:790) NO verifica | C/M/C/C | Nodo hijo 1259 ya existe |
| 7 | Contabilidad > Parametrización > Plan de Cuentas – Plan Grid | modules/cnt/forms/parametrizacion/plan-grid/plan-grid.component.ts | menucontabilidad/plan-grid | CNT_PLAN_GRID = 1260 | Sí (1260) | No verifica nada (agregar, editar, eliminar, eliminar seleccionadas sin permiso); abre el mismo diálogo PlanCuentaAddEdit | C/M/C/C | 1259 está bajo Plan Árbol, no bajo Plan Grid |
| 8 | Contabilidad > Parametrización > Centro de Costos – Árbol | modules/cnt/forms/parametrizacion/centro-arbol/centro-arbol.component.ts (+ centro-arbol-form) | menucontabilidad/centro-costos/arbol | CNT_CENTRO_COSTOS_ARBOL = 1262; hijo CNT_FORMULARIO_CENTRO_ARBOL = 1263 | Sí (1262, padre 1261) | Parcial: `onAdd` (:276), `onAddNivel1` (:315), `onEdit` (:358), `onConfigCxp` (:380) verifican 1263; `onDelete` (:393) NO | C/M/C/C | |
| 9 | Contabilidad > Parametrización > Centro de Costos – Grid | modules/cnt/forms/parametrizacion/centro-grid/centro-grid.component.ts (+ centro-grid-form) | menucontabilidad/centro-costos/grid | CNT_CENTRO_COSTOS_GRID = 1264; hijo CNT_FORMULARIO_CENTRO_GRID = 1265 | Sí (1264) | Parcial: `onEdit` (:227) y `onConfigCxp` (:251) verifican 1265; `onDelete` (:259) NO; `onAdd` (:215) solo muestra un aviso | C/M/C/C | El Grid no crea centros (ver D) |
| 10 | Contabilidad > Parametrización > Tipos de Asientos – General | modules/cnt/forms/parametrizacion/tipo-asiento-general-grid/tipo-asiento-general-grid.component.ts (+ tipo-asiento-dialog) | menucontabilidad/tipos-asientos/general | CNT_GENERAL = 1267; hijo CNT_FORMULARIO_TIPO_DE_ASIENTO = 1268 | Sí (1267, padre 1266) | Parcial: `editar` (:142) y `nuevo` (:237) verifican 1268; `cambiarEstado` (:111) y `eliminar` (:~190) NO | C/M/C/C | |
| 11 | Contabilidad > Parametrización > Tipos de Asientos – Sistema | modules/cnt/forms/parametrizacion/tipo-asiento-sistema-grid/tipo-asiento-sistema-grid.component.ts (+ tipo-asiento-sistema-dialog) | menucontabilidad/tipos-asientos/sistema | CNT_SISTEMA = 1269; hijo CNT_FORMULARIO_TIPO_DE_ASIENTO_SISTEMA = 1270 | Sí (1269) | Parcial: `editar` (:144) y `nuevo` (:241) verifican 1270; `cambiarEstado` y `eliminar` NO | C/M/C/C | |
| 12 | Contabilidad > Parametrización > Plantillas – General | modules/cnt/forms/parametrizacion/plantilla-general/plantilla-general.component.ts (+ detalle-plantilla-dialog) | menucontabilidad/plantillas/general (data sistema: 0) | CNT_PLANTILLAS_GENERAL = 1272; hijo CNT_DETALLE_DE_PLANTILLA = 1273 | Sí (1272, padre 1271) | Parcial: solo abrir el diálogo de detalle (alta y edición de línea) verifica 1273 (`abrirDialogoConPlanes` :1076). Cabecera (nueva/guardar/eliminar plantilla) y `eliminarDetalle` NO | C/M/C/C | |
| 13 | Contabilidad > Parametrización > Plantillas – Sistema | mismo componente que la fila 12 (data sistema: 1) | menucontabilidad/plantillas/sistema | CNT_PLANTILLAS_SISTEMA = 1274 | Sí (1274) | Igual que fila 12, pero verifica el nodo 1273 que cuelga de GENERAL (no existe hijo bajo SISTEMA) | C/M/C/C | |
| 14 | Contabilidad > Parametrización > Períodos Contables | modules/cnt/forms/parametrizacion/periodo-contable/periodo-contable.component.ts | menucontabilidad/periodo-contable | CNT_PERIODOS_CONTABLES = 1275 | Sí (1275) | No verifica nada | C/M/C/C | Tiene canDeactivate. Incluye botones Mayorizar/Desmayorizar período |
| 15 | Contabilidad > Parametrización > Reportes Contables (configuración) | modules/cnt/forms/parametrizacion/reportes-contables/reportes-contables.component.ts | menucontabilidad/parametrizacion/reportes-contables | CNT_REPORTES_CONTABLES = 1276 | Sí (1276) | No verifica nada | C/M/C/C | Pantalla maestro-detalle de configuración de reportes |
| 16 | Contabilidad > Procesos > Asientos Dinámico | modules/cnt/forms/asientos-contables-dinamico/asientos-contables-dinamico.ts (+ dialog/subdetalle-asiento-dialog, dialog/motivo-cierre-dialog) | menucontabilidad/procesos/asientos-dinamico y .../asientos-dinamico/:id | CNT_ASIENTOS_DINAMICO = 1278; hijo CNT_SUBDETALLE_DE_ASIENTO = 1279 | Sí (1278, padre 1277) | Parcial: `abrirSubdetallesDialog` (:2938) verifica 1279; `volverAReporte` (:3055) verifica 1280. Ninguna acción de asiento (grabar, confirmar, anular, reversar, copiar) verifica | C/M/M/R | 3062 líneas; el listado (filas 17/23) abre esta pantalla verificando 1278 |
| 17 | Contabilidad > Procesos > Listado de Asientos | modules/cnt/forms/reporte-listado-asientos/reporte-listado-asientos.component.ts | menucontabilidad/reportes/listado-asientos | CNT_LISTADO_DE_ASIENTOS = 1280 | Sí (1280 en menu Procesos, :135) | Parcial: `editarAsiento` (:717) y `copiarAsiento` (:750) verifican 1278; resto es consulta/exportación | C/C/C/C | MISMA ruta y componente que la fila 23 (ver D). El menú de Procesos apunta a `/menucontabilidad/reportes/listado-asientos`, no a `listado-asientos` |
| 18 | Contabilidad > Procesos > Mayorización - Proceso | modules/cnt/forms/mayorizacion-proceso/mayorizacion-proceso.component.ts | menucontabilidad/mayorizacion-proceso | CNT_MAYORIZACION_PROCESO = 1281 | Sí (1281) | No verifica nada | C/M/C/C | canDeactivate. Un solo botón "Ejecutar Proceso" |
| 19 | Contabilidad > Procesos > Detalle Mayorización | modules/cnt/forms/detalle-mayorizacion/detalle-mayorizacion.component.ts | menucontabilidad/procesos/detalle-mayorizacion | CNT_DETALLE_MAYORIZACION = 1282 | Sí (1282) | No (solo consulta/exporta) | C/C/C/C | |
| 20 | Contabilidad > Procesos > Cierre de Períodos | modules/cnt/forms/cierre-periodo/cierre-periodo.component.ts (+ dialog/motivo-cierre-dialog, dialog/excepciones-cierre-dialog) | menucontabilidad/procesos/cierre-periodo | CNT_CIERRE_DE_PERIODOS = 1558; hijos CNT_CERRAR_PERIODO = 1559, CNT_REABRIR_PERIODO = 1560 | Sí (1558) | Acciones sí: `cerrar` (:240) verifica 1559; `reabrir` (:358) verifica 1560. Entrada no | A/A/C/C | Comentario "cualquiera de los dos de manera independiente" (ver C y D). Nodos creados por C17 (permisos.ts:315-320) |
| 21 | Contabilidad > Procesos > Seguimiento Novedades | modules/cnt/forms/seguimiento-novedades/seguimiento-novedades.component.ts (+ detalle-novedad/, decisiones-tomadas/, referencias/, dialog/accion-novedad-dialog) | menucontabilidad/procesos/seguimiento-novedades | CNT_SEGUIMIENTO_NOVEDADES = 1563; hijos CNT_SN_* = 1564-1571 | Sí (1563) | Acciones sí (todas las que cambian datos verifican un CNT_SN_*, detalle en B). Entrada no | C/M/M/R | Nombre del menú 21 caracteres |
| 22 | Contabilidad > Procesos > Seguimiento Novedades v2 | modules/cnt/forms/seguimiento-novedades-v2/seguimiento-novedades-v2.component.ts (+ detalle-novedad-v2/, dialog/justificar-novedad-v2-dialog, nota-novedad-v2-dialog, hecho-credito-v2-dialog) | menucontabilidad/procesos/seguimiento-novedades-v2 | SIN NODO propio: el menú reutiliza CNT_SEGUIMIENTO_NOVEDADES = 1563 (menucontabilidad.component.ts:182, comentario "mismo permiso que la v1") | Sí (idPermiso 1563, el mismo de la fila 21) | Muy parcial: `hechoCredito` (detalle-novedad-v2:249) verifica 1566; el diálogo de justificar consulta 1569 solo para mostrar la opción de asiento (justificar-novedad-v2-dialog:539); el diálogo de hecho de crédito consulta CRD_CONDONACION_DE_VALORES=1488 (hecho-credito-v2-dialog:667). Resto sin verificar | C/M/M/R | Los dos menús comparten permiso: no se puede dar un nivel distinto a v1 y v2 |
| 23 | Contabilidad > Reportes > Listado de Asientos | mismo componente que la fila 17 (reporte-listado-asientos.component.ts) | menucontabilidad/reportes/listado-asientos | CNT_REPORTES_LISTADO_DE_ASIENTOS = 1284 | Sí (1284 en menu Reportes, :170) | Igual que fila 17 | C/C/C/C | Misma ruta que 17; dos nodos distintos para una pantalla |
| 24 | Contabilidad > Reportes > Balance General | modules/cnt/forms/reporte-balance-general/reporte-balance-general.component.ts | menucontabilidad/reportes/balance-general | CNT_BALANCE_GENERAL = 1285 | Sí (1285) | No | C/C/C/C | `generarBalance` es POST /dtmt/generarBalance (llena tabla temporal; es consulta) |
| 25 | Contabilidad > Reportes > Mayor Analítico | modules/cnt/forms/reporte-mayor-analitico/reporte-mayor-analitico.component.ts | menucontabilidad/reportes/mayor-analitico | CNT_MAYOR_ANALITICO = 1286; hijo CNT_ASIENTO_DEL_MAYOR = 1287 | Sí (1286) | Parcial: abrir asiento relacionado (:463) verifica 1287 | C/C/C/C | `generarReporte` POST /myan/generarReporte (temporal) |
| 26 | Contabilidad > Reportes > Mayor Analítico V2 | modules/cnt/forms/mayor-analitico-v2/mayor-analitico-v2.component.ts | menucontabilidad/reportes/mayor-analitico-v2 | CNT_MAYOR_ANALITICO_V2 = 1288; hijo CNT_MAYOR_ANALITICO_V2_ASIENTO_DEL_MAYOR = 1289 | Sí (1288) | Parcial: abrir asiento relacionado (:543) verifica 1289 | C/C/C/C | |

Resumen mapeo: 22 filas mapeadas; 1 SIN NODO propio (fila 22); 0 NO ENCONTRADA.
Rutas registradas en `app.routes.ts` sin entrada de menú ni fila en la matriz (no se mapean, solo se anotan): `listado-asientos` (ListadoAsientosComponent, con nuevoAsiento/editarAsiento/copiarAsiento verificando 1278), `procesos/mayorizacion` (MayorizacionComponent), `naturaleza-cuentas1`.

## B. ÍTEM 2 — Acciones (solo pantallas con niveles no uniformes: filas 5-16, 18, 20, 21, 22)

Base REST: `ws-cnt.ts` con `API_URL` (`ServiciosCnt`); se escribe `/prefijo` (p. ej. `/ntrl`). `idPermiso propio hoy` = nodo que la acción verifica; "ninguno" = no verifica.

### Fila 5 — Naturaleza de Cuentas (los botones los pinta `table-basic-hijos`; ejecuta `ServiceLocator` -> `NaturalezaCuentaService`)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Agregar (+) | REGISTRAR | table-basic-hijos `add()` -> `ejecutaServicio(ADD)` | NaturalezaCuentaService.add: POST /ntrl (con reintentos POST /ntrl/save) | ninguno |
| Editar (fila) | MODIFICAR | `edit()` -> `ejecutaServicio(EDIT)` | NaturalezaCuentaService.update: PUT /ntrl (reintentos POST /ntrl, POST /ntrl/update) | ninguno |
| Eliminar (fila) | MODIFICAR | `delete()` -> `ejecutaServicio(REMOVE)` | NaturalezaCuentaService.delete: DELETE /ntrl/{id}; luego confirma "inactivar naturaleza y sus cuentas" (naturaleza-cuentas.component.ts:293-314) | ninguno |
| Aceptar inactivación (diálogo) | MODIFICAR | `onOperacionCompletada` | inactivaNaturalezaCuenta: POST /ntrl/inactivaNaturalezaCuenta | ninguno |

### Fila 6 — Plan Árbol
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nueva cuenta / Agregar hijo (+) | REGISTRAR | `onAdd` (:~690) -> diálogo PlanCuentaAddEdit -> guardar | PlanCuentaService.add: POST /plnn | CNT_AGREGAR_EDITAR_CUENTA (1259) |
| Editar cuenta | MODIFICAR | `onEdit` (:763) -> mismo diálogo | PlanCuentaService.update: PUT /plnn (el diálogo también hace PUT /plnn al padre, plan-cuenta-add-edit:324) | 1259 |
| Eliminar cuenta | MODIFICAR | `onDelete` (:790) | PlanCuentaService.delete: DELETE /plnn/{codigo} | ninguno |

### Fila 7 — Plan Grid
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nueva cuenta (+) / Agregar hija (menú de fila) | REGISTRAR | `onAddInternal` (:408) -> PlanCuentaAddEdit | POST /plnn | ninguno |
| Editar (lápiz / menú de fila) | MODIFICAR | `onEdit` (:473) | PUT /plnn | ninguno |
| Eliminar (menú de fila) | MODIFICAR | `onDelete` (:489) | DELETE /plnn/{codigo} | ninguno |
| Eliminar seleccionadas | MODIFICAR | `onDeleteSelected` (:523) | DELETE /plnn/{codigo} por cuenta | ninguno |

### Fila 8 — Centro de Costos Árbol
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo nivel 1 / Agregar hijo / (+) | REGISTRAR | `onAddNivel1` (:310), `onAddHijo` (:341), `onAdd` (:~255) -> CentroArbolFormComponent | CentroCostoService.add: POST /cncs (centro-arbol-form:236) | CNT_FORMULARIO_CENTRO_ARBOL (1263) |
| Editar | MODIFICAR | `onEdit` (:353) -> CentroArbolFormComponent | CentroCostoService.update: PUT /cncs (form:180) | 1263 |
| Sustento e IVA (CXP) | MODIFICAR (configura reglas por centro; ver diálogo abajo) | `onConfigCxp` (:375) -> CentroCostoCxpDialogComponent | ver diálogo | 1263 (abrir) |
| Eliminar | MODIFICAR | `onDelete` (:393) | CentroCostoService.delete: DELETE /cncs/{codigo} | ninguno |

### Fila 9 — Centro de Costos Grid
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo (botón) | OTRA: no registra; solo muestra un aviso para usar el árbol (centro-grid.component.ts:215) | `onAdd` | ninguno | ninguno |
| Editar nombre | MODIFICAR | `onEdit` (:226) -> CentroGridFormComponent | CentroCostoService.update: PUT /cncs (centro-grid-form:80) | CNT_FORMULARIO_CENTRO_GRID (1265) |
| Sustento e IVA (CXP) | MODIFICAR | `onConfigCxp` (:250) | ver diálogo | 1265 (abrir) |
| Eliminar | MODIFICAR | `onDelete` (:259) | DELETE /cncs/{codigo} | ninguno |

### Diálogo CentroCostoCxpDialog (abierto desde filas 8 y 9)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Agregar sustento | REGISTRAR | `agregarSustento` | CentroCostoCxpService: POST /ccsi/sustentos | ninguno (hereda la verificación de apertura) |
| Quitar sustento | MODIFICAR | `quitarSustento` | DELETE /ccsi/sustentos/{id} | ninguno |
| Agregar cuenta IVA por tarifa | REGISTRAR | `agregarIva` | POST /ccsi/iva | ninguno |
| Quitar cuenta IVA | MODIFICAR | `quitarIva` | DELETE /ccsi/iva/{id} | ninguno |

### Filas 10 y 11 — Tipos de Asientos General / Sistema (mismos métodos en ambos grids; ambos usan TipoAsientoService sobre /plnt)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo tipo | REGISTRAR | `nuevo` (general :237, sistema :241) -> diálogo | TipoAsientoService.create: POST /plnt | 1268 (general) / 1270 (sistema) |
| Editar | MODIFICAR | `editar` (general :142, sistema :144) | update: PUT /plnt | 1268 / 1270 |
| Activar/Inactivar (icono de estado) | MODIFICAR | `cambiarEstado` | cambiarEstado -> update: PUT /plnt {codigo, estado} | ninguno |
| Eliminar | MODIFICAR | `eliminar` | delete: DELETE /plnt/{id} | ninguno |

### Filas 12 y 13 — Plantillas General / Sistema (mismo componente; PlantillaService /plns y DetallePlantillaService /dtpl)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nueva plantilla | REGISTRAR | `nuevaPlantilla` (:270) | (solo limpia el formulario) | ninguno |
| Guardar plantilla (alta) | REGISTRAR | `guardarPlantilla` (:309) rama sin código | PlantillaService.add: POST /plns (:408) | ninguno |
| Guardar plantilla (edición) | MODIFICAR | `guardarPlantilla` rama con código | PlantillaService.update: PUT /plns (:446) | ninguno |
| Eliminar plantilla | MODIFICAR | `eliminarPlantilla` (:504) | PlantillaService.delete: DELETE /plns/{codigo} | ninguno |
| Agregar detalle | REGISTRAR | `agregarDetalle` (:685) -> DetallePlantillaDialog | DetallePlantillaService.add: POST /dtpl (:704) | CNT_DETALLE_DE_PLANTILLA (1273), al abrir el diálogo |
| Editar detalle | MODIFICAR | `editarDetalle` (:874) -> mismo diálogo | update: PUT /dtpl (:1147) | 1273 |
| Eliminar detalle | MODIFICAR | `eliminarDetalle` (:879) | delete: DELETE /dtpl/{codigo} (:900) | ninguno |

Nota: `guardarPlantilla` es un solo botón que crea o actualiza según haya código.

### Fila 14 — Períodos Contables (PeriodoService, /prdo)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo período | REGISTRAR | `nuevoPeriodo` / `guardarPeriodo` (rama nueva) | crearPeriodo: POST /prdo (:349) | ninguno |
| Editar / Guardar período | MODIFICAR | `editarPeriodo` / `guardarPeriodo` | update: PUT /prdo (:363) | ninguno |
| Eliminar período | MODIFICAR | `eliminarPeriodo` (:~440) | delete: DELETE /prdo/{codigo} | ninguno |
| Mayorizar período | OTRA: cambia el estado del período a MAYORIZADO; no es registrar, modificar datos ni cerrar | `mayorizar` (:385) | POST /prdo/mayorizar/{codigo} | ninguno |
| Desmayorizar período | OTRA: reversa la mayorización (ver D) | `desmayorizar` (:410) | POST /prdo/desmayorizar/{codigo} | ninguno |

### Fila 15 — Reportes Contables (configuración; ReporteContableService /rprt, DetalleReporteContableService /dtrp)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo reporte / Guardar maestro (alta) | REGISTRAR | `nuevoReporte` / `guardarMaestro` (:156) | rprtSvc.add: POST /rprt | ninguno |
| Guardar maestro (edición) | MODIFICAR | `guardarMaestro` (:157) | rprtSvc.update: PUT /rprt | ninguno |
| Eliminar reporte | MODIFICAR | `eliminarReporte` (:187) | rprtSvc.delete: DELETE /rprt/{codigo} | ninguno |
| Nuevo detalle / Guardar detalle (alta) | REGISTRAR | `nuevoDetalle` / `guardarDetalle` (:249) | dtrpSvc.add: POST /dtrp | ninguno |
| Editar detalle / Guardar (edición) | MODIFICAR | `editarDetalle` / `guardarDetalle` (:250) | dtrpSvc.update: PUT /dtrp | ninguno |
| Eliminar detalle | MODIFICAR | `eliminarDetalle` (:280) | dtrpSvc.delete: DELETE /dtrp/{codigo} | ninguno |

### Fila 16 — Asientos Dinámico (AsientoService /asnt, DetalleAsientoService /dtas, SubdetalleAsientoService /sdas)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo asiento | REGISTRAR | `nuevoAsiento` (:2211) | (solo reinicia el formulario) | ninguno |
| Grabar Cabecera (asiento nuevo) | REGISTRAR | `grabarCabecera` (:918) rama sin código | AsientoService.crearAsiento: POST /asnt (:953) | ninguno |
| Actualizar Cabecera (asiento existente) | MODIFICAR | `grabarCabecera` rama con código | AsientoService.actualizarAsiento: PUT /asnt (:952) | ninguno |
| Agregar cuenta al debe/haber + Grabar Detalle (líneas nuevas) | REGISTRAR | `agregarCuentaAlGrid` (:710) + `grabarDetalle` (:1008) | DetalleAsientoService.add: POST /dtas (:1331, :1546) | ninguno |
| Grabar Detalle (líneas existentes) | MODIFICAR | `grabarDetalle` | update: PUT /dtas (:1567) | ninguno |
| Quitar cuenta + Grabar Detalle | MODIFICAR | `eliminarCuentaGrid` (:814) + `grabarDetalle` | DetalleAsientoService.delete: DELETE /dtas/{codigo} (:1594) | ninguno |
| Subdetalles (activo fijo) | REGISTRAR (alta/edición/baja de subdetalle al grabar el detalle) | `abrirSubdetallesDialog` (:2934) | SubdetalleAsientoService: POST/PUT /sdas, DELETE /sdas/{id} (:2998, :3038) | CNT_SUBDETALLE_DE_ASIENTO (1279), solo al abrir el diálogo |
| Copiar Asiento | REGISTRAR (crea un asiento nuevo INCOMPLETO) | `copiarAsiento` (:2754) | AsientoService.generaCopia: GET /asnt/generaCopia/{id}?usuario= (graba) | ninguno |
| Confirmar Asiento | AUTORIZAR | `confirmarAsiento` (:2447) | actualizarAsiento: PUT /asnt (estado ACTIVO, :2509) | ninguno |
| Anular Asiento (período abierto) | MODIFICAR | `anularAsiento` (:2548) -> `ejecutarAnulacion` | actualizarAsiento: PUT /asnt (estado 2, :2727) | ninguno |
| Anular con reverso (período cerrado) | MODIFICAR | `anularAsiento` -> diálogo MotivoCierre | AsientoService.anularConReverso: POST /asnt/anular/{id}?usuario&motivo&fechaReverso | ninguno |
| Reversar Asiento | MODIFICAR | `reversarAsiento` (:2805) | AsientoService.generaReversion: GET /asnt/generaReversion/{id}?usuario= (graba) | ninguno |

### Fila 18 — Mayorización - Proceso (MayorizacionService /myrz)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Ejecutar Proceso con proceso = Mayorizar | REGISTRAR (genera saldos mayorizados) | `ejecutarProceso` (:97) | MayorizacionService.mayorizacion: GET /myrz/mayorizacion/{empresa}/{desde}/{hasta}/{proceso}?usuario | ninguno |
| Ejecutar Proceso con proceso = Desmayorizar | MODIFICAR (reversa lo mayorizado) | `ejecutarProceso` (mismo botón; decide el combo `proceso`, 1 o 3) | desmayorizacion: GET /myrz/desmayorizacion/{empresa}/{desde}/{hasta}/{proceso} | ninguno |

### Fila 20 — Cierre de Períodos (CierrePeriodoService /prdo)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Cerrar período (con diálogo de excepciones de candado y motivo) | AUTORIZAR | `cerrar` (:238) -> `controlarAntesDeCerrar` -> `ejecutar` | cerrar: POST /prdo/cerrar?idEmpresa&anio&mes&usuario&motivo (cuerpo opcional con excepciones) | CNT_CERRAR_PERIODO (1559) |
| Reabrir período | AUTORIZAR | `reabrir` (:356) -> `ejecutar` | reabrir: POST /prdo/reabrir?idEmpresa&anio&mes&usuario&motivo | CNT_REABRIR_PERIODO (1560) |
(Consultar controles / candado son GET de solo lectura y no se listan.)

### Fila 21 — Seguimiento Novedades v1 (SeguimientoNovedadesService; /nvdd /rqnv /rsnv /vnnv /adnv /dcsn)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Cargar lote del mes / decisiones (JSON) | REGISTRAR | seguimiento-novedades.component `cargarArchivo` (:233) | cargarLote: POST /nvdd/cargaLote; cargarDecisiones: POST /nvdd/cargaDecisiones (simula y luego carga) | CNT_SN_CARGAR_NOVEDADES (1564) |
| Nueva versión (de una novedad) | REGISTRAR | detalle-novedad `nuevaVersion` (:528) | accionNovedad: POST /nvdd/{id}/nuevaVersion | 1564 |
| Enviar el mes | OTRA: pasa novedades de BORRADOR a ENVIADA; no registra ni autoriza | `enviarMes` | enviar: POST /nvdd/enviar | CNT_SN_ENVIAR_NOVEDADES (1565) |
| Enviar a ASOPREP (una novedad) | OTRA (igual) | detalle `enviar` (:208) | POST /nvdd/enviar (ids=[codigo]) | 1565 |
| Responder requerimiento | REGISTRAR | detalle `responder` (:224) | accionRequerimiento: POST /rqnv/{id}/responder | CNT_SN_RESPONDER_REQUERIMIENTO (1566) |
| Marcar "El documento no existe" | REGISTRAR | `noExiste` (:250) | POST /rqnv/{id}/noExiste | 1566 |
| Adjuntar | REGISTRAR | `adjuntar` (:455) | registrarAdjunto: POST /adnv | 1566 |
| Aceptar respuesta | AUTORIZAR | `aceptar` (:295) | revisarRespuesta: POST /rsnv/{id}/aceptar | CNT_SN_REVISAR_RESPUESTA (1567) |
| Observar respuesta | AUTORIZAR (revisión que rechaza o pide corrección) | `observar` (:311) | POST /rsnv/{id}/observar | 1567 |
| Registrar decisión | REGISTRAR | `registrarDecision` (:326) | registrarDecision: POST /dcsn/registrar?idEmpresa | CNT_SN_REGISTRAR_DECISION (1568) |
| Asientos de ajuste | REGISTRAR | `registrarAjuste` (:387) | accionNovedad: POST /nvdd/{id}/ajuste | CNT_SN_REGISTRAR_AJUSTE (1569) |
| Aplicar (requerimiento) | REGISTRAR | `aplicar` (:280) | POST /rqnv/{id}/aplicar | 1569 |
| Vincular asiento de origen / decisión existente | REGISTRAR | `vincularAsientoOrigen` (:424), `vincularDecision` (:408) | POST /nvdd/{id}/vincular | 1569 |
| Quitar vínculo (desvincular) | MODIFICAR | `desvincular` (:440) | desvincular: POST /vnnv/{id}/anular | 1569 |
| Ya no aplica (requerimiento) | MODIFICAR | `noAplica` (:266) | POST /rqnv/{id}/noAplica | CNT_SN_CERRAR_NOVEDAD (1570) |
| Anular novedad | MODIFICAR | `anular` (:511) | POST /nvdd/{id}/anular | 1570 |
| Cerrar novedad | AUTORIZAR | `cerrar` (:485) | POST /nvdd/{id}/cerrar | 1570 |
| Reabrir novedad | AUTORIZAR | `reabrir` (:501) | POST /nvdd/{id}/reabrir | 1570 |
| Cerrar informativas (del mes) | AUTORIZAR | `cerrarInformativas` | POST /nvdd/cerrarInformativas | 1570 |
| Marcar adjunto copiado al expediente | OTRA (marca de control, no cambia el negocio) | `marcarCopiado` (:470) | POST /adnv/{id}/copiadoExpediente | CNT_SN_VER_TRAZABILIDAD (1571) |
| Marcar decisión copiada ("Ya está en el expediente") | OTRA (igual) | `marcarDecisionCopiada` (:367) | POST /dcsn/{id}/copiada | ninguno |

### Fila 22 — Seguimiento Novedades v2 (NovedadesV2Service; base /nvdd2)
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Justificar movimientos (selección o fila) / siguiente paso | REGISTRAR | detalle-novedad-v2 `justificar` (:~170) / `justificarLinea` / `abrirJustificar` | POST /nvdd2/justificar | ninguno (el diálogo oculta la opción de asiento si no tiene 1569) |
| Responder pedido | REGISTRAR | `responder` | POST /nvdd2/pedidos/{id}/responder | ninguno |
| Escribir respuesta (nota) | REGISTRAR | `escribirNota` (:265) | POST /nvdd2/{id}/notas | ninguno |
| Hecho de crédito (nuevo / desde nota / desde pedido) | REGISTRAR | `hechoCredito` (:246) | POST /nvdd2/hechos | CNT_SN_RESPONDER_REQUERIMIENTO (1566) al abrir; el diálogo consulta CRD_CONDONACION_DE_VALORES (1488) para la condonación |
| Anular nota | MODIFICAR | `anularNota` (:277) | POST /nvdd2/notas/{id}/anular | ninguno |
| Anular justificación | MODIFICAR | `anularJustificacion` | POST /nvdd2/justificaciones/{id}/anular | ninguno |
| Anular respuesta | MODIFICAR | `anularRespuesta` | POST /nvdd2/respuestas/{id}/anular | ninguno |
| Anular el hecho | MODIFICAR | `anularHecho` | POST /nvdd2/hechos/{id}/anular | ninguno |
| Cerrar la novedad | AUTORIZAR | `cerrar` (:358) | POST /nvdd2/{id}/cerrar | ninguno |
| Reabrir | AUTORIZAR | `reabrir` (:372) | POST /nvdd2/{id}/reabrir | ninguno |
| Dar por conocidas (informativas marcadas) | AUTORIZAR (equivale al cierre de informativas de v1) | seguimiento-novedades-v2.component `darPorConocidas` (:~160) | POST /nvdd2/informativas/conocidas | ninguno |

## C. ÍTEM 3 — Nodos hijos propuestos (solo nombres, sin ids)

Criterio: lectura C/R/M/A pedida en el brief. Regla "solo nodos que alguna columna use distinto".

### Filas 5 a 15 (C/M/C/C: solo F3 distinto)
Solo hay dos comportamientos (abrir y consultar, o registrar+modificar), por lo que basta UN nodo hijo por pantalla que cubra REGISTRAR y MODIFICAR (incluye eliminar/inactivar). No hace falta separar REGISTRAR de MODIFICAR (ninguna columna tiene R sola).

| Fila | Padre (constante) | Nodo hijo | Acciones de B que cubre | Columnas | Nota |
|---|---|---|---|---|---|
| 5 | CNT_NATURALEZA_DE_CUENTAS | `AGREGAR/EDITAR NATURALEZA` (nuevo) | Agregar, Editar, Eliminar, Aceptar inactivación | F3 | Hoy sin ningún hijo |
| 6 | CNT_PLAN_ARBOL | REUTILIZAR CNT_AGREGAR_EDITAR_CUENTA | Agregar, Editar | F3 | `onDelete` no lo verifica hoy: Eliminar cuenta queda fuera del nodo salvo que se cablee |
| 7 | CNT_PLAN_GRID | `AGREGAR/EDITAR CUENTA` (nuevo; el 1259 cuelga de Plan Árbol) | Agregar, Editar, Eliminar, Eliminar seleccionadas | F3 | |
| 8 | CNT_CENTRO_COSTOS_ARBOL | REUTILIZAR CNT_FORMULARIO_CENTRO_ARBOL | Agregar/nivel 1/hijo, Editar, Sustento e IVA | F3 | Eliminar no lo verifica hoy; el diálogo CXP (quitar/agregar) se cubre con la verificación de apertura |
| 9 | CNT_CENTRO_COSTOS_GRID | REUTILIZAR CNT_FORMULARIO_CENTRO_GRID | Editar nombre, Sustento e IVA | F3 | Eliminar no lo verifica hoy. No hay acción de registrar en esta pantalla |
| 10 | CNT_GENERAL | REUTILIZAR CNT_FORMULARIO_TIPO_DE_ASIENTO | Nuevo, Editar | F3 | Activar/Inactivar y Eliminar no lo verifican hoy |
| 11 | CNT_SISTEMA | REUTILIZAR CNT_FORMULARIO_TIPO_DE_ASIENTO_SISTEMA | Nuevo, Editar | F3 | idem |
| 12 | CNT_PLANTILLAS_GENERAL | `AGREGAR/EDITAR PLANTILLA` (nuevo) para la cabecera; detalle: REUTILIZAR CNT_DETALLE_DE_PLANTILLA | Cabecera: Nueva, Guardar (alta y edición), Eliminar. Detalle: Agregar, Editar | F3 | Eliminar detalle no verifica hoy |
| 13 | CNT_PLANTILLAS_SISTEMA | `AGREGAR/EDITAR PLANTILLA` (nuevo, bajo SISTEMA); el detalle hoy verifica 1273 de GENERAL | idem fila 12 | F3 | Decidir si el detalle de Sistema usa un nodo propio (hoy depende del de GENERAL) |
| 14 | CNT_PERIODOS_CONTABLES | `AGREGAR/EDITAR PERIODO` (nuevo) | Nuevo, Editar, Eliminar | F3 | Mayorizar/Desmayorizar período (OTRA) no entran en este nodo: ver D |
| 15 | CNT_REPORTES_CONTABLES | `AGREGAR/EDITAR REPORTE` (nuevo) | Maestro y detalle: nuevo, guardar (alta/edición), eliminar | F3 | |

### Fila 16 — Asientos Dinámico (C/M/M/R): R distinto de M, hacen falta dos nodos
| Nodo hijo (padre CNT_ASIENTOS_DINAMICO) | Acciones de B que cubre | Columnas |
|---|---|---|
| `REGISTRAR ASIENTO` (nuevo) | Nuevo asiento, Grabar Cabecera (alta), Grabar Detalle (líneas nuevas), Copiar Asiento | F1, F2, F3 (M incluye R) |
| `MODIFICAR ASIENTO` (nuevo) | Actualizar Cabecera, Grabar Detalle (líneas existentes), Quitar cuenta, Anular (simple y con reverso), Reversar | F2, F3 |
| REUTILIZAR CNT_SUBDETALLE_DE_ASIENTO | Subdetalles (activo fijo) | F1, F2, F3 si se decide (sin ese nodo no entran a subdetalle) |
Confirmar Asiento (AUTORIZAR) no se propone nodo: ninguna columna tiene A en esta fila (ver D).

### Fila 18 — Mayorización - Proceso (C/M/C/C)
| Nodo hijo (padre CNT_MAYORIZACION_PROCESO) | Acciones que cubre | Columnas |
|---|---|---|
| `EJECUTAR MAYORIZACION` (nuevo) | Ejecutar Proceso (Mayorizar y Desmayorizar) | F3 |
Si se quisiera distinguir mayorizar de desmayorizar harían falta dos nodos, pero el matriz no lo pide (solo F3 tiene M).

### Fila 20 — Cierre de Períodos (A/A/C/C)
| Nodo | Acciones que cubre | Columnas |
|---|---|---|
| REUTILIZAR CNT_CERRAR_PERIODO (1559) | Cerrar período (con excepciones de candado y motivo) | F4, F3 |
| REUTILIZAR CNT_REABRIR_PERIODO (1560) | Reabrir período | F4, F3 (ver D si A incluye reabrir) |
Respuesta a la pregunta del encargo: CNT_CERRAR_PERIODO YA cubre autorizar. No existe un paso aparte "autorizar": en esta pantalla el acto de autorizar es `cerrar` (un solo clic con motivo, `cierre-periodo.component.ts:238`) y la verificación ya está cableada. "Cualquiera de los dos de manera independiente" se cumple dando 1559 (y 1560) a F4 y a F3; la pantalla no tiene doble firma ni flujo de aprobación entre dos personas. F2 y F1 (C) solo tienen la pantalla (1558), sin 1559/1560.

### Filas 21 y 22 — Seguimiento Novedades (C/M/M/R)
Existen los nodos 1564-1571 pero mezclan clases: 1570 (CERRAR NOVEDAD) cubre AUTORIZAR (cerrar, reabrir, cerrar informativas) y MODIFICAR (anular novedad, ya no aplica); 1569 (REGISTRAR AJUSTE) cubre REGISTRAR y MODIFICAR (desvincular). Para que R (F1) y M (F2, F3) puedan diferir hace falta separar MODIFICAR:
| Nodo hijo (padre CNT_SEGUIMIENTO_NOVEDADES) | Acciones que cubre | Columnas |
|---|---|---|
| REUTILIZAR CNT_SN_CARGAR_NOVEDADES (1564) | Cargar lote/decisiones, Nueva versión | F1, F2, F3 |
| REUTILIZAR CNT_SN_RESPONDER_REQUERIMIENTO (1566) | Responder, Marcar no existe, Adjuntar; en v2 Hecho de crédito | F1, F2, F3 |
| REUTILIZAR CNT_SN_REGISTRAR_DECISION (1568) | Registrar decisión | F1, F2, F3 |
| REUTILIZAR CNT_SN_REGISTRAR_AJUSTE (1569) | Asientos de ajuste, Aplicar, Vincular | F1, F2, F3 |
| `MODIFICAR NOVEDAD` (nuevo) | Quitar vínculo (hoy en 1569), Ya no aplica y Anular novedad (hoy en 1570); en v2 todas las anulaciones (nota, justificación, respuesta, hecho) | F2, F3 |
| REUTILIZAR CNT_SN_ENVIAR_NOVEDADES (1565) | Enviar el mes / Enviar a ASOPREP (clase OTRA) | no determinable con la matriz (ver D) |
| REUTILIZAR CNT_SN_REVISAR_RESPUESTA (1567), CNT_SN_CERRAR_NOVEDAD (1570) | Aceptar/Observar, Cerrar/Reabrir/Cerrar informativas (AUTORIZAR) | ninguna columna (nadie tiene A) |
| REUTILIZAR CNT_SN_VER_TRAZABILIDAD (1571) | Marcar copiado | no determinable |
Para v2 (fila 22) las acciones de justificar, responder pedido, escribir nota, anular, cerrar, reabrir y dar por conocidas hoy no verifican ningún nodo: habría que cablearlas a los nodos de arriba. Hoy v2 no tiene nodo propio y sus hijos serían los de la v1 (ver D).

## D. ÍTEM 4 — Dudas de la matriz (una por línea)

- Fila 20: el comentario "cualquiera de los dos de manera independiente" no corresponde a ningún mecanismo del código: `cerrar` es un solo clic con motivo (cierre-periodo.component.ts:238-244), sin co-firma. Dar 1559 a F4 y a F3 lo cumple, sin más. Confirmar que no se espera doble autorización.
- Fila 20: A abarca dos nodos, CNT_CERRAR_PERIODO y CNT_REABRIR_PERIODO (cierre-periodo.component.ts:240, :358). La matriz no dice si A incluye reabrir.
- Fila 20: para cerrar, el período debe estar mayorizado (`puedeCerrar`, cierre-periodo.component.ts:205-206), y mayorizar es una acción de la fila 18 donde F4 tiene C y F3 tiene M. F4 (A) puede cerrar un período que solo F3 puede mayorizar.
- Fila 16: ninguna columna tiene A, pero la pantalla tiene "Confirmar Asiento" (AUTORIZAR; asientos-contables-dinamico.ts:2447, cambia el estado a ACTIVO) y es el paso que hace efectivo el asiento. Con C/M/M/R nadie queda con nivel A.
- Fila 16: "Grabar Cabecera" y "Grabar Detalle" son un único botón y un único método que crean o actualizan según haya código (asientos-contables-dinamico.ts:918-953, :1008). R (F1) y M (F2/F3) no se pueden separar por botón; F1 podría editar un asiento INCOMPLETO existente con el mismo botón.
- Filas 5 y 6-7 (y otras grillas): el botón "Guardar" de plantillas (fila 12/13, plantilla-general.component.ts:309) y de períodos (fila 14) es único para crear y editar; solo hay una columna con M, así que no genera conflicto hoy, pero R solo no sería separable.
- Fila 5: add/edit/delete los ejecuta el componente compartido `table-basic-hijos` (no pasa por el componente de la pantalla); un nodo requiere un gancho en ese componente compartido (afecta a cualquier otra pantalla que lo use). No verificado qué otras pantallas lo usan fuera de CNT.
- Fila 9: M en Centro de Costos Grid, pero la grilla no registra: el botón Nuevo solo muestra un aviso para usar el árbol (centro-grid.component.ts:215-223). En esta pantalla M solo sirve para editar, eliminar y configurar CXP.
- Fila 7: Plan Grid con M, pero no verifica ningún permiso y el nodo hijo 1259 cuelga de Plan Árbol (permisos.ts:15), no de Plan Grid.
- Filas 8, 9, 10, 11, 6: Eliminar (y Activar/Inactivar en 10/11) no verifica permiso hoy aunque Agregar/Editar sí (centro-arbol:393, centro-grid:259, tipo-asiento-general-grid, tipo-asiento-sistema-grid, plan-arbol:790). M incluye eliminar según la lectura asumida; el nodo existente hoy no lo cubre.
- Fila 14: Mayorizar/Desmayorizar período en Períodos Contables (POST /prdo/mayorizar, periodo-contable.component.ts:385, :410) no encajan en R ni M; además duplican la función de la fila 18 (GET /myrz/mayorizacion). Con F3 en M en la 14 y en M en la 18 no queda claro si F3 puede mayorizar desde la 14.
- Fila 18: la pantalla tiene un solo botón "Ejecutar Proceso" (mayorizacion-proceso.component.ts:97); mayorizar y desmayorizar se eligen en un combo, así que M (registrar+modificar) no se distingue de R y no hay acción de modificar propiamente dicha.
- Fila 11 y 13: Tipos de Asientos y Plantillas de tipo Sistema con M para F3; si "Sistema" son registros del sistema que no deberían alterarse, F3 con M los modifica igual (mismos métodos que General). Confirmar la intención.
- Fila 13: el detalle de Plantillas Sistema verifica el nodo 1273 que cuelga de GENERAL (plantilla-general.component.ts:1076); no hay nodo de detalle bajo SISTEMA.
- Filas 17 y 23: dos filas de la matriz con la misma ruta y el mismo componente (`menucontabilidad/reportes/listado-asientos`, ReporteListadoAsientosComponent; menucontabilidad.component.ts:135 y :170). El menú de Procesos verifica el nodo 1280 y el de Reportes el 1284, pero la pantalla no verifica ninguno al entrar: quien tenga SA en un nodo y C en el otro entra por el que le sirva, y quien tenga SA en ambos entra por URL. Hoy ambas filas son C/C/C/C, sin conflicto.
- Filas 17 y 23: desde el listado, "editar" y "copiar" abren Asientos Dinámico verificando CNT_ASIENTOS_DINAMICO (reporte-listado-asientos.component.ts:717, :750), no 1280/1284. Con C en la fila 16 para F4 el listado deja entrar a la pantalla pero no registrar ni modificar.
- Filas 21 y 22: ninguna columna tiene A, pero existen acciones AUTORIZAR (Cerrar novedad, Reabrir, Cerrar informativas, Aceptar/Observar respuesta; detalle-novedad.component.ts:295, :485, :501). Nadie podría hacerlas con C/M/M/R.
- Filas 21 y 22: el nodo CNT_SN_CERRAR_NOVEDAD (1570) agrupa AUTORIZAR (cerrar, reabrir) con MODIFICAR (anular, ya no aplica; detalle-novedad.component.ts:266, :511). Con M en F2/F3 y sin A, "M" no puede incluir 1570 sin también dar cerrar/reabrir.
- Filas 21 y 22: CNT_SN_REGISTRAR_AJUSTE (1569) agrupa REGISTRAR con MODIFICAR (desvincular, detalle-novedad.component.ts:440-451). R (F1) no se separa de M para esa acción.
- Fila 21: "Enviar" (BORRADOR a ENVIADA, nodo 1565) es clase OTRA; la matriz no dice a qué nivel pertenece.
- Fila 22: v2 no tiene nodo propio; el menú reutiliza 1563 (menucontabilidad.component.ts:182). Las filas 21 y 22 no pueden recibir niveles distintos. Además, de las acciones de v2 casi ninguna verifica permiso hoy (solo `hechoCredito`, detalle-novedad-v2:249).
- Fila 22: el diálogo de hecho de crédito verifica `CRD_CONDONACION_DE_VALORES` (1488, de CRÉDITOS) para mostrar la condonación (hecho-credito-v2-dialog:667); esa capacidad depende de un nodo de otro módulo, fuera de la matriz CNT.
- Filas 24-26 (y 19): sin dudas de nivel; son consulta. `generarBalance` y `generarReporte` son POST que llenan tablas temporales (reporte-balance.service.ts:21, reporte-myan.service.ts:22), pero no registran información del negocio.


---

# TSR (Tesorería), filas 27 a 57

Rutas: todas bajo `menutesoreria` (en `app.routes.ts` el hijo de `login/menutesoreria`; el menú usa `/menutesoreria/...`). Componentes desde `src/app/modules/tsr/`. Menú: `menu/menutesoreria/menutesoreria.component.ts`.

Hechos transversales verificados:
- Los 31 nodos de las filas tienen constante `Permisos.TSR_*` (ids 1291 a 1336, `shared/model/permisos.ts:46-92`) y el menú pasa `idPermiso` en cada hoja (menutesoreria.component.ts:72-441). No hay filas SIN NODO.
- Ninguna ruta de tsr verifica permiso (solo `authGuard`). Ningún componente de las filas 27-57 llama a `ejecutarSiPermitido`/`verificar` al entrar. Los únicos usos en tsr son (a) navegaciones a otra pantalla o (b) diálogos de anulación de anticipos, listados abajo.
- Ninguna acción de registrar/modificar/autorizar de estas pantallas tiene `idPermiso` propio hoy, salvo las 3 anulaciones de anticipo (ids 1307, 1309, 1311).
- Router: "Titulares" del menú abre `TitularesV2Component` (`forms/titulares-v2/`); la ruta `parametrizacion/titulares-v2` solo redirige a `parametrizacion/titulares` (app.routes.ts ~264). `forms/titulares/titulares.component.ts` (v1) NO está en ninguna ruta ni importado por otro archivo: huérfano.
- "Cajas" (lógicas/físicas) se dio de baja; "Cobros" fuera del menú (rutas vivas por URL, sin nodo). No son filas de la matriz.

## Sección A. Mapeo (ÍTEM 1)

Notación: Menú = sí significa que la hoja tiene `idPermiso` y `menu-list` lo verifica al clic. "Comp." = verificación del componente al entrar / en acciones. Niveles F4/F3/F2/F1.

| N | Opción | Componente | Ruta | Constante = id | Menú | Comp. | Niveles | Nota |
|---|---|---|---|---|---|---|---|---|
| 27 | TSR > Parametrización > Bancos > Nacionales y Extranjeros | forms/bancos/bancos-nacionales-extranjeros.component.ts | parametrizacion/bancos/nacionales-extranjeros | TSR_NACIONALES_Y_EXTRANJEROS = 1293 | sí | no | C/M/C/C | Agregar/editar/eliminar sobre `/bext` |
| 28 | TSR > Parametrización > Bancos > Mis Bancos > Bancos | forms/bancos/bancos.component.ts | parametrizacion/bancos/mis-bancos/bancos | TSR_MIS_BANCOS_BANCOS = 1295 | sí | no | C/M/C/C | Solo crear y editar; no hay eliminar |
| 29 | ... Mis Bancos > Cuentas Bancarias | forms/cuentas-bancarias/cuentas-bancarias.component.ts | parametrizacion/bancos/mis-bancos/cuentas-bancarias | TSR_CUENTAS_BANCARIAS = 1296 | sí | no | A/M/C/C | Ver duda D1 |
| 30 | ... Chequeras > Solicitud Chequera | forms/chequeras/solicitud-chequera/solicitud-chequera.component.ts | parametrizacion/bancos/mis-bancos/chequeras/solicitud | TSR_SOLICITUD_CHEQUERA = 1298 | sí | no | A/A/R/R | No hay acción de aprobar; ver D2 |
| 31 | ... Chequeras > Recepción Chequera | forms/chequeras/recepcion-chequera/recepcion-chequera.component.ts | parametrizacion/bancos/mis-bancos/chequeras/recepcion | TSR_RECEPCION_CHEQUERA = 1299 | sí | no | C/C/R/R | |
| 32 | ... Chequeras > Cheques | forms/chequeras/chequera/chequera.component.ts (`ChequeraComponent`) | parametrizacion/bancos/mis-bancos/chequeras/cheques | TSR_CHEQUES = 1300 | sí | no | C/C/M/R | La ruta hermana `.../chequeras/chequera` (sin entrada de menú, sin nodo) carga el MISMO componente; el componente no lee la ruta, así que ambas ofrecen lo mismo. Ver D4 |
| 33 | TSR > Parametrización > Titulares | forms/titulares-v2/titulares-v2.component.ts | parametrizacion/titulares | TSR_TITULARES = 1301 | sí | no | C/M/M/M | El menú usa v2. v1 huérfano (forms/titulares/titulares.component.ts) |
| 34 | TSR > Parametrización > Cajas Chicas | forms/caja-chica/parametrizacion/cajas-chicas.component.ts | parametrizacion/caja-chica | TSR_CAJAS_CHICAS = 1302 | sí | no | C/M/M/R | |
| 35 | TSR > Procesos > Estado de Cuenta | forms/estado-cuenta-titular/estado-cuenta-titular.component.ts | procesos/estado-cuenta-titular | TSR_ESTADO_DE_CUENTA = 1304 | sí | no | C/C/C/C | Solo consulta y exportación (botones revisados) |
| 36 | Procesos > Anticipos > Clientes | forms/anticipos/anticipos-clientes/anticipos-clientes.component.ts | procesos/anticipos/clientes | TSR_CLIENTES = 1306 | sí | Sí en la acción Anular: `ejecutarSiPermitido(TSR_ANULAR_ANTICIPO)` (ts:399) | C/M/M/R | |
| 37 | Procesos > Anticipos > Proveedores | forms/anticipos/anticipos-proveedores/anticipos-proveedores.component.ts | procesos/anticipos/proveedores | TSR_PROVEEDORES = 1308 | sí | Sí en Anular: `TSR_PROVEEDORES_ANULAR_ANTICIPO` (ts:454) | C/M/M/R | |
| 38 | Procesos > Anticipos > Seguimiento | forms/anticipos/seguimiento-anticipos/seguimiento-anticipos.component.ts | procesos/anticipos/seguimiento | TSR_SEGUIMIENTO = 1310 | sí | Sí en Anular: `TSR_SEGUIMIENTO_ANULAR_ANTICIPO` (ts:195) | C/C/C/C | Tiene acciones; ver D9 |
| 39 | Procesos > Registrar > Ingresos | forms/registrar/registro-ingreso/registro-ingreso.component.ts | procesos/registrar/ingresos | TSR_INGRESOS = 1313 | sí | no | C/M/M/R | |
| 40 | Procesos > Registrar > Egresos | forms/registrar/registro-egreso/registro-egreso.component.ts | procesos/registrar/egresos | TSR_EGRESOS = 1314 | sí | Solo el atajo "Ir a pagos" verifica `TSR_APROBACION_DE_PAGOS` (ts:549) | C/M/M/R | |
| 41 | Procesos > Caja Chica > Gastos | forms/caja-chica/gastos/gastos-caja-chica.component.ts | procesos/caja-chica/gastos | TSR_GASTOS = 1316 | sí | Solo "ver adjuntos" verifica `TSR_ADJUNTOS_DEL_MOVIMIENTO` (ts:666) | C/C/C/R | Hijo existente: TSR_ADJUNTOS_DEL_MOVIMIENTO = 1317 |
| 42 | Procesos > Caja Chica > Reposición | forms/caja-chica/reposicion/reposicion-caja-chica.component.ts | procesos/caja-chica/reposicion | TSR_REPOSICION = 1318 | sí | no | A/M/R/R | La pantalla solo registra el pedido ("queda pendiente de aprobación en tesorería", ts:160). La aprobación real es otra pantalla: fila 44. Ver D5 |
| 43 | Procesos > Caja Chica > Cierre | forms/caja-chica/cierre/cierre-caja-chica.component.ts | procesos/caja-chica/cierre | TSR_CIERRE = 1319 | sí | no | A/M/R/R | "Confirmar cierre" es la autorización real |
| 44 | Pagos por transferencia > Aprobación de pagos | forms/procesos/aprobacion-pagos/aprobacion-pagos.component.ts (+ dialog asignar-cuenta-destino) | pagos/aprobacion (alias `procesos/aprobacion-pagos`, redirect) | TSR_APROBACION_DE_PAGOS = 1321 | sí | no | C/M/R/R | Cuelga del padre TSR_PAGOS_POR_TRANSFERENCIA = 1320. Ver D6 |
| 45 | ... Generación de archivo | forms/pagos-transferencia/archivo-banco/archivo-banco.component.ts | pagos/archivo-banco | TSR_GENERACION_DE_ARCHIVO = 1322 | sí | Solo navegaciones: `TSR_RECEPCION_Y_CONFIRMACION`, `TSR_CONSULTA_Y_GESTION` (ts:288,296) | C/M/R/R | |
| 46 | ... Recepción y confirmación | forms/pagos-transferencia/confirmacion/confirmacion.component.ts | pagos/confirmacion | TSR_RECEPCION_Y_CONFIRMACION = 1323 | sí | no | C/M/R/R | |
| 47 | ... Consulta y gestión | forms/pagos-transferencia/consulta/consulta.component.ts | pagos/consulta | TSR_CONSULTA_Y_GESTION = 1324 | sí | no | C/C/C/C | Tiene anular y revertir; ver D10 |
| 48 | ... Seguimiento de pagos | forms/pagos-transferencia/seguimiento/seguimiento.component.ts | pagos/seguimiento y pagos/seguimiento/:id | SIN NODO propio: el menú reutiliza `TSR_CONSULTA_Y_GESTION` = 1324 (menutesoreria.component.ts:354-363) | sí (con el id de la fila 47) | no | C/C/C/C | Tiene anular y revertir; ver D10 |
| 49 | Cheques > Cheques generados | forms/pagos/procesos/generados/cheques-generados.component.ts | procesos/pagos/procesos/cheques-generados | TSR_CHEQUES_GENERADOS = 1326 | sí | Solo navega a otro módulo con `destino.idPermiso` (ts:231) | C/C/C/C | Tiene "Marcar impresos"; ver D8 |
| 50 | Cheques > Cheques impresos | forms/pagos/procesos/impresos/cheques-impresos-proc.component.ts | procesos/pagos/procesos/cheques-impresos | TSR_CHEQUES_IMPRESOS = 1327 | sí | Igual (ts:241) | C/C/C/C | Tiene "Marcar entregados"; ver D8 |
| 51 | Cheques > Cheques entregados | forms/pagos/procesos/entregados/cheques-entregados-proc.component.ts | procesos/pagos/procesos/cheques-entregados | TSR_CHEQUES_ENTREGADOS = 1328 | sí | Igual (ts:193) | C/C/C/C | Solo consulta |
| 52 | Cheques > Consulta de cheques | forms/pagos/consultas/cheques/consultas-cheques.component.ts | procesos/pagos/consulta/cheques | TSR_CONSULTA_DE_CHEQUES = 1329 | sí | Igual (ts:198) | C/C/C/C | Solo consulta |
| 53 | Extractos Bancarios > Cargar Extracto | forms/generales/cargar-extracto-bancario/cargar-extracto-bancario.component.ts | procesos/extractos-bancarios/cargar | TSR_CARGAR_EXTRACTO = 1331 | sí | Solo "ver detalle" verifica `TSR_DETALLE_DE_EXTRACTO` (ts:388) | C/C/M/R | |
| 54 | Extractos Bancarios > Consulta de Extractos | forms/generales/consulta-extractos-bancarios/consulta-extractos-bancarios.component.ts | procesos/extractos-bancarios/consulta | TSR_CONSULTA_DE_EXTRACTOS = 1332 | sí | Ver detalle verifica `TSR_DETALLE_DE_EXTRACTO` (ts:191) | C/C/C/C | Hijo existente TSR_DETALLE_DE_EXTRACTO = 1333 (ruta `procesos/extractos-bancarios/detalle`) |
| 55 | Extractos Bancarios > Conciliación Contable | forms/generales/conciliacion-contable/conciliacion-contable.component.ts (+ ajuste-conciliacion-dialog) | procesos/conciliacion-contable | TSR_CONCILIACION_CONTABLE = 1334 | sí | no | C/M/M/C | Contiene cerrar/reabrir mes; ver D7 |
| 56 | Extractos Bancarios > Conciliación — Cierre | forms/generales/conciliacion-cierre/conciliacion-cierre.component.ts | procesos/conciliacion/cierre | TSR_CONCILIACION_CIERRE = 1335 | sí | Solo navega a Consulta y gestión (ts:296) | A/M/M/C | Es el cierre de partidas en tránsito (`/cnct/transito`), NO el cierre de mes (ese está en fila 55). Ver D7 |
| 57 | Extractos Bancarios > Tablero de Cumplimiento | forms/generales/tablero-cumplimiento-extractos/tablero-cumplimiento-extractos.component.ts | procesos/extractos-bancarios/tablero | TSR_TABLERO_DE_CUMPLIMIENTO = 1336 | sí | no | C/C/C/C | Tiene generar y recalcular período; ver D11 |

Conteo: 31 filas mapeadas; 0 SIN NODO propio de pantalla (la fila 48 comparte el nodo de la 47); 0 NO ENCONTRADA.

## Sección B. Acciones de pantallas no uniformes (ÍTEM 2)

Pantallas no uniformes: 27, 28, 29, 30, 31, 32, 33, 34, 36, 37, 39, 40, 41, 42, 43, 44, 45, 46, 53, 55, 56 (21). Omitidas por uniformes: 35, 38, 47, 48, 49-52, 54, 57. Las URL salen de `service/ws-tsr.ts` (`/bext`, `/bnco`, `/cnbc`, `/chqr`, `/dtch`, `/ttlr`, `/prrl`, `/prcc`, `/ctbn`, `/cjch`, `/mvch`, `/crch`, `/ptch`, `/antc`, `/antp`, `/ingr`, `/egrs`, `/exbc`, `/cnct`, `/cteb`) y de `cxp/service/ws-cxp.ts` (`/pgtr`). Todas con prefijo `environment.apiUrl`. Las acciones sin "idPermiso" tienen "ninguno".

### 27 Nacionales y Extranjeros (bancos-nacionales-extranjeros.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso hoy |
|---|---|---|---|---|
| Guardar (nuevo) | REGISTRAR | guardar() :171 | BancoExternoService.add: POST /bext | ninguno |
| Guardar (edición) | MODIFICAR | guardar() :171 | BancoExternoService.update: PUT /bext | ninguno |
| Editar (icono) | MODIFICAR | editar(row) | carga el formulario; guarda por guardar() | ninguno |
| Eliminar | MODIFICAR | eliminar(row) :240 | BancoExternoService.delete: DELETE /bext/{id} | ninguno |

### 28 Mis Bancos > Bancos (bancos.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nuevo / Guardar | REGISTRAR | abrirCreacion() :192, confirmarCreacion() :211 | BancoService.add: POST /bnco | ninguno |
| Guardar edición (fila) | MODIFICAR | editar(b), confirmarEdicion() :287 | BancoService.update: PUT /bnco | ninguno |

### 29 Cuentas Bancarias (cuentas-bancarias.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nueva cuenta / Guardar | REGISTRAR | nuevaCuenta() :572, guardar() :365 | CuentaBancariaService.add: POST /cnbc | ninguno |
| Editar / Actualizar | MODIFICAR | activarEdicion() :566, actualizar() :596 | CuentaBancariaService.update: PUT /cnbc | ninguno |

(El estado de la cuenta es un select del formulario, rubro 50; no hay botón de activar/aprobar.)

### 30 Solicitud Chequera (solicitud-chequera.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Solicitar | REGISTRAR | solicitar() :192 | ChequeraService.add: POST /chqr | ninguno |
| Actualizar (edición) | MODIFICAR | editar() :249, solicitar() :192 | ChequeraService.update: PUT /chqr | ninguno |
| Anular (fila) | MODIFICAR | anularChequera(row) :296 | ChequeraService.anular: POST /chqr/anular/{id} | ninguno |

No existe ninguna acción de aprobar/autorizar la solicitud (revisado `aprob|autoriz|confirm` en forms/chequeras: solo el texto "Sí, anular chequera").

### 31 Recepción Chequera (recepcion-chequera.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar recepción | REGISTRAR | registrarRecepcion() :198 | ChequeraService.registrarRecepcion: POST /chqr/registrarRecepcion | ninguno |

### 32 Cheques (chequera.component.ts, compartido con la ruta "chequera")
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Anular chequera (fila) | MODIFICAR | anularChequera() :270 | ChequeraService.anular: POST /chqr/anular/{id} | ninguno |
| Anular cheque (fila, diálogo AnularChequeDialogComponent "Anular cheque") | MODIFICAR | anularCheque() :315 | ChequeService.anular: POST /dtch/anular/{id} | ninguno |

No hay acción de registrar ni de autorizar en esta pantalla (el resto es consulta y exportación).

### 33 Titulares (titulares-v2.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Crear titular / Guardar (nuevo) | REGISTRAR | crearNuevoTitular(), guardarTitular() :~525 | TitularService.add: POST /ttlr | ninguno |
| Editar / Guardar (existente) | MODIFICAR | abrirEdicion(), guardarTitular() | TitularService.update: PUT /ttlr | ninguno |
| Agregar rol | REGISTRAR | agregarRolAlTitular() :~716 | PersonaRolService.add: POST /prrl | ninguno |
| Editar saldo/días crédito del rol | MODIFICAR | editarDatosRol() :~986 | PersonaRolService.update: PUT /prrl | ninguno |
| Eliminar rol | MODIFICAR | eliminarRol() :~918 | PersonaRolService.delete: DELETE /prrl/{id} | ninguno |
| Agregar cuenta contable al rol | REGISTRAR | agregarCuentaARol() :~799 | PersonaCuentaContableService.add: POST /prcc | ninguno |
| Editar saldo de cuenta | MODIFICAR | editarSaldoCuenta() :~833 | PersonaCuentaContableService.update: PUT /prcc | ninguno |
| Eliminar cuenta del rol | MODIFICAR | eliminarCuentaRol() :~892 | PersonaCuentaContableService.delete: DELETE /prcc/{id} | ninguno |
| Guardar cuenta bancaria (nueva) | REGISTRAR | guardarCuentaBancaria() :~1353 | CuentaBancariaTitularService.add: POST /ctbn | ninguno |
| Guardar cuenta bancaria (edición) | MODIFICAR | guardarCuentaBancaria() | CuentaBancariaTitularService.update: PUT /ctbn | ninguno |
| Eliminar cuenta bancaria | MODIFICAR | eliminarCuentaBancaria() :~1377 | CuentaBancariaTitularService.delete: DELETE /ctbn/{id} | ninguno |

(Líneas aproximadas con "~": ubicadas por grep del servicio, no verificadas método a método.)

### 34 Cajas Chicas (cajas-chicas.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nueva caja / Guardar | REGISTRAR | nuevaCaja(), guardar() :185 (llama :211) | CajaChicaService.registrar: POST /cjch/registrar | ninguno |
| Editar / Guardar | MODIFICAR | editarCaja(), guardar() (llama :248) | CajaChicaService.update: PUT /cjch | ninguno |
| Dar de baja | MODIFICAR | darDeBaja() (llama :293) | CajaChicaService.anular: POST /cjch/anular/{id} | ninguno |
| Reactivar | MODIFICAR | reactivar() :307 | CajaChicaService.activar: POST /cjch/activar/{id} | ninguno |

### 36 Anticipos Clientes (anticipos-clientes.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Procesar anticipo | REGISTRAR | procesarAnticipo() :247 | AnticipoService.procesarCliente: POST /antc/procesar | ninguno |
| Anular (fila + diálogo AnularAnticipoDialog) | MODIFICAR | anularAnticipo() :372, abrirDialogoAnulacion() :397 | AnticipoService.verificarAnulacionCliente: GET /antc/verificarAnulacion/{id}; anularCliente: POST /antc/anular/{id} | TSR_ANULAR_ANTICIPO = 1307 |

### 37 Anticipos Proveedores (anticipos-proveedores.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Procesar anticipo | REGISTRAR | procesarAnticipo() :287 | procesarProveedor: POST /antp/procesar | ninguno |
| Anular (fila + diálogo) | MODIFICAR | anularAnticipo() :427, :454 | verificarAnulacionProveedor: GET /antp/verificarAnulacion/{id}; anularProveedor: POST /antp/anular/{id} | TSR_PROVEEDORES_ANULAR_ANTICIPO = 1309 |

### 39 Registrar Ingresos (registro-ingreso.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar | REGISTRAR | registrar() :222 | IngresoService.procesar: POST /ingr/procesar | ninguno |
| Anular (fila de la consulta) | MODIFICAR | confirmarAnulacion() :347 (llama :361) | IngresoService.anular: POST /ingr/anular/{id} | ninguno |

### 40 Registrar Egresos (registro-egreso.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar | REGISTRAR | registrar() :438 | EgresoService.procesar: POST /egrs/procesar | ninguno |
| Anular (fila) | MODIFICAR | confirmarAnulacion() :703 (llama :717) | EgresoService.anular: POST /egrs/anular/{id} | ninguno |
| Ir a pagos | OTRA: solo navega a Aprobación de pagos | irAPagos() :548 | router | TSR_APROBACION_DE_PAGOS = 1321 (existente, del nodo de la fila 44) |

### 41 Caja Chica Gastos (gastos-caja-chica.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar gasto | REGISTRAR | registrarGasto() :455 | MovimientoCajaChicaService.gasto: POST /mvch/gasto | ninguno |
| Adjuntar archivo al gasto | REGISTRAR | tras registrar (ts:507-513) | PathCajaChicaService.add: POST /ptch (más subida de archivo por FileService) | ninguno |
| Anular movimiento (fila) | MODIFICAR | confirmarAnulacion() :627 (llama :647) | MovimientoCajaChicaService.anular: POST /mvch/anular/{id} | ninguno |
| Adjuntos (ver/eliminar, diálogo) | MODIFICAR (eliminar) / consulta (ver) | verAdjuntos() :~666; eliminar() en adjuntos-movimiento-dialog.component.ts:111 | PathCajaChicaService.delete: DELETE /ptch/{id} | TSR_ADJUNTOS_DEL_MOVIMIENTO = 1317 (verifica al abrir el diálogo) |

### 42 Caja Chica Reposición (reposicion-caja-chica.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Guardar reposición | REGISTRAR | guardar() :139 | MovimientoCajaChicaService.reposicion: POST /mvch/reposicion | ninguno |
| Guardar apertura (misma pantalla cuando la caja no tiene saldo, `esApertura` :54) | REGISTRAR | guardar() | MovimientoCajaChicaService.apertura: POST /mvch/apertura | ninguno |

Esta pantalla no aprueba: deja el pago pendiente; la aprobación está en `/menutesoreria/pagos/aprobacion` (fila 44; comentario de cabecera del componente).

### 43 Caja Chica Cierre (cierre-caja-chica.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nuevo cierre / Preparar | REGISTRAR | abrirNuevo(), prepararCierre() :207 | CierreCajaChicaService.preparar: POST /crch/preparar | ninguno |
| Confirmar cierre | AUTORIZAR | confirmarCierre() :242 | CierreCajaChicaService.confirmar: POST /crch/confirmar/{id} | ninguno |
| Anular cierre (fila) | MODIFICAR | anularCierre() :292 (llama :305) | CierreCajaChicaService.anular: POST /crch/anular/{id} | ninguno |

### 44 Aprobación de pagos (aprobacion-pagos.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Aprobar pagos | AUTORIZAR | aprobar() :383 | PagoProgramadoService.aprobar: POST /pgtr/aprobar | ninguno |
| Asignar cuenta de destino (diálogo) | REGISTRAR (completa el pedido antes de aprobar) | asignarCuenta() :365; el diálogo llama asignarCuentaDestino (dialog ts:181) | POST /pgtr/cuentaDestino/{idPago} | ninguno |
| Anular pago (fila) | MODIFICAR | anularPago() :430 (llama :444) | PagoProgramadoService.anular: POST /pgtr/anular/{idPago} | ninguno |

### 45 Generación de archivo (archivo-banco.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Generar archivo | REGISTRAR (genera lote) | generarArchivo() :161 (llama :170) | PagoProgramadoService.generarLote: POST /pgtr/lote | ninguno |
| (Re)descargar lote | solo lectura, se omite | getArchivoLote | GET /pgtr/lote/{id}/archivo | |

### 46 Recepción y confirmación (confirmacion.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Subir respuesta del banco | REGISTRAR (carga) | subirRespuesta() (llama :397) | PagoProgramadoService.cargarRespuesta: POST /pgtr/lote/{idLote}/respuesta | ninguno |
| Confirmar pagos manualmente | AUTORIZAR (confirmar; genera aplicación, asiento y movimiento bancario, según doc del servicio) | confirmarPagosManualmente() :305 (llama :349) | PagoProgramadoService.confirmarManual: POST /pgtr/confirmarManual | ninguno |

### 53 Cargar Extracto (cargar-extracto-bancario.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Validar archivo | REGISTRAR (paso previo; no persiste, solo resumen) | validarArchivo() :240 | ExtractoBancarioService.validarImportacion: POST /exbc/importar/validar/{idCuenta} | ninguno |
| Confirmar carga | REGISTRAR | confirmarCarga() :279 | confirmarImportacion: POST /exbc/importar/confirmar/{idCuenta} | ninguno |
| Recargar extracto (borra el anterior y sus movimientos) | MODIFICAR | recargarExtracto() :322 | recargarImportacion: POST /exbc/recargar/{idCuenta}/{idPeriodo} | ninguno |

(El nombre exacto del método de "confirmar" en el servicio no se verificó; la URL sí, service ts:95.)

### 55 Conciliación Contable (conciliacion-contable.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Conciliar seleccionados | REGISTRAR | conciliarSeleccionados() :537 (llama :544) | ConciliacionContableService.conciliar: POST /cnct/conciliar | ninguno |
| Conciliar como ajuste (diálogo AjusteConciliacion) | REGISTRAR | conciliarComoAjuste() :508 (llama :522) | conciliarAjuste: POST /cnct/conciliarAjuste | ninguno |
| Confirmar sugerencia / Confirmar todas | REGISTRAR | confirmarSugerencia() :589, confirmarTodasLasSugerencias() :626 (llaman conciliar) | POST /cnct/conciliar | ninguno |
| Descartar sugerencia | OTRA: solo quita de la lista en memoria (ts:616) | descartarSugerencia() | sin llamada | |
| Deshacer grupo | MODIFICAR | deshacerGrupo() :742 | deshacer: POST /cnct/deshacer/{idGrupo} | ninguno |
| Verificar cuenta | AUTORIZAR (verificación de la conciliación de la cuenta; clasificación propuesta) | verificarCuenta() :763 | verificar: POST /cnct/verificar/{idConciliacion} | ninguno |
| Cerrar mes | AUTORIZAR | cerrarMes() :240 | cerrarMes: POST /cnct/cerrarMes/{idEmpresa}/{idPeriodo} | ninguno |
| Reabrir mes | AUTORIZAR | reabrirMes() :266 | reabrirMes: POST /cnct/reabrirMes/{idEmpresa}/{idPeriodo} | ninguno |
| Abrir período | OTRA: al abrir el período la pantalla llama `generarPeriodo` (crea el control si no existe, ts:161) | cargarControlPeriodo() :157 | ControlExtractoBancarioService.generarPeriodo: POST /cteb/generar/{idEmpresa}/{idPeriodo} | ninguno |

### 56 Conciliación Cierre (conciliacion-cierre.component.ts)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Preparar cierre | OTRA: lectura de preparación, no persiste | prepararCierre() :540 | ConciliacionCierreService.preparar: GET /cnct/transito/preparar/{idCuenta}/{idPeriodo} | ninguno |
| Cerrar conciliación | AUTORIZAR | cerrarConciliacion() :687 (llama :719) | cerrar: POST /cnct/transito/cerrar | ninguno |
| Anular cierre histórico (fila) | MODIFICAR | anularCierreHistorico() :502 (llama :522) | anular: POST /cnct/transito/anular/{idCierre} | ninguno |

## Sección C. Nodos hijos propuestos (ÍTEM 3)

Convención: M = REGISTRAR + MODIFICAR; cuando F-columnas con M no tienen ninguna con R solo, basta un nodo combinado. Las columnas indicadas son las que la lectura "C/R/M/A" del brief asignaría; lo que no cuadra va en la sección D.

| Pantalla (padre) | Nodo propuesto | Cubre | Columnas |
|---|---|---|---|
| 27 (TSR_NACIONALES_Y_EXTRANJEROS) | AGREGAR/EDITAR/ELIMINAR BANCO EXTERNO | guardar nuevo, guardar edición, eliminar | F3 |
| 28 (TSR_MIS_BANCOS_BANCOS) | AGREGAR/EDITAR BANCO | alta y edición (sin eliminar) | F3 |
| 29 (TSR_CUENTAS_BANCARIAS) | AGREGAR/EDITAR CUENTA BANCARIA | guardar nueva, actualizar | F3 (F4 queda en duda D1) |
| 30 (TSR_SOLICITUD_CHEQUERA) | SOLICITAR CHEQUERA | solicitar | F2, F1 (y F4/F3 si "A" las incluye; D2) |
| 30 | (ninguno) para editar y anular chequera: ninguna columna tiene M, ver D2 | | |
| 31 (TSR_RECEPCION_CHEQUERA) | REGISTRAR RECEPCION CHEQUERA | registrarRecepcion | F2, F1 |
| 32 (TSR_CHEQUES) | ANULAR CHEQUE | anular cheque | F2 (M) |
| 32 | ANULAR CHEQUERA | anular chequera (también existe en fila 30 con otro padre) | F2 (M) |
| 33 (TSR_TITULARES) | AGREGAR/EDITAR TITULAR | titular, roles, cuentas contables, cuentas bancarias (alta, edición y eliminación) | F3, F2, F1 (idénticas, un solo nodo) |
| 34 (TSR_CAJAS_CHICAS) | AGREGAR CAJA CHICA | registrar nueva caja | F3, F2, F1 |
| 34 | EDITAR/DAR DE BAJA CAJA CHICA | update, anular, activar | F3, F2 |
| 36 (TSR_CLIENTES) | REGISTRAR ANTICIPO | procesar anticipo | F3, F2, F1 |
| 36 | reutilizar TSR_ANULAR_ANTICIPO = 1307 | anular | F3, F2 |
| 37 (TSR_PROVEEDORES) | REGISTRAR ANTICIPO | procesar anticipo | F3, F2, F1 |
| 37 | reutilizar TSR_PROVEEDORES_ANULAR_ANTICIPO = 1309 | anular | F3, F2 |
| 39 (TSR_INGRESOS) | REGISTRAR INGRESO | registrar | F3, F2, F1 |
| 39 | ANULAR INGRESO | anular | F3, F2 |
| 40 (TSR_EGRESOS) | REGISTRAR EGRESO | registrar | F3, F2, F1 |
| 40 | ANULAR EGRESO | anular | F3, F2 |
| 41 (TSR_GASTOS) | REGISTRAR GASTO | registrar gasto y adjuntar archivo | F1 |
| 41 | reutilizar TSR_ADJUNTOS_DEL_MOVIMIENTO = 1317 | abrir/eliminar adjuntos | (hoy lo verifica al abrir el diálogo; ver D3) |
| 42 (TSR_REPOSICION) | REGISTRAR REPOSICION | reposición y apertura | F3, F2, F1 |
| 43 (TSR_CIERRE) | PREPARAR CIERRE | preparar | F3, F2, F1 |
| 43 | ANULAR CIERRE | anular | F3 (M) |
| 43 | CONFIRMAR CIERRE | confirmar (AUTORIZAR) | F4 (A) |
| 44 (TSR_APROBACION_DE_PAGOS) | ASIGNAR CUENTA DESTINO | asignar cuenta | F3, F2, F1 |
| 44 | ANULAR PAGO | anular | F3 (M) |
| 44 | APROBAR PAGOS | aprobar (AUTORIZAR) | ninguna columna lo usa; no se propone hasta resolver D6 |
| 45 (TSR_GENERACION_DE_ARCHIVO) | GENERAR ARCHIVO DE PAGOS | generarLote | F3, F2, F1 |
| 46 (TSR_RECEPCION_Y_CONFIRMACION) | CARGAR RESPUESTA DEL BANCO | cargarRespuesta | F3, F2, F1 |
| 46 | CONFIRMAR PAGOS MANUALMENTE | confirmarManual (AUTORIZAR) | ninguna columna con A; ver D6 |
| 53 (TSR_CARGAR_EXTRACTO) | CARGAR EXTRACTO | validar y confirmar carga | F2, F1 |
| 53 | RECARGAR EXTRACTO | recargar (borra y reemplaza) | F2 (M) |
| 55 (TSR_CONCILIACION_CONTABLE) | CONCILIAR MOVIMIENTOS | conciliar, ajuste, sugerencias, deshacer grupo | F3, F2 (M; idénticas) |
| 55 | CERRAR/REABRIR MES y VERIFICAR CUENTA | AUTORIZAR | ninguna columna con A; no se propone, ver D7 |
| 56 (TSR_CONCILIACION_CIERRE) | CERRAR CONCILIACION | cerrar | F4 (A) |
| 56 | ANULAR CIERRE DE CONCILIACION | anular cierre histórico | F3, F2 (M) |

Nodos ya existentes que cubren acciones: 1307, 1309, 1311 (anulación de anticipos; el 1311 es de la fila 38, uniforme), 1317, 1333.

## Sección D. Dudas (ÍTEM 4)

- D1 (fila 29): F4 = A pero la pantalla no tiene ninguna acción de autorizar; solo Guardar/Actualizar (cuentas-bancarias.component.html:327-360). El estado es un select del formulario (ts:94, rubro 50).
- D2 (fila 30): F4 y F3 = A, F2/F1 = R. No hay acción de aprobar la solicitud de chequera en solicitud-chequera.component.ts (la solicitud se crea con POST /chqr y listo). Además las acciones MODIFICAR (editar :249, anular :296) existen y ninguna columna tiene M. Un A sin R ni M deja a F4/F3 sin poder solicitar.
- D3 (fila 41): existen Anular movimiento (:627) y eliminar adjunto, pero ninguna columna tiene M (F1 R; F4/F3/F2 C). El nodo existente 1317 verifica "ver adjuntos" y hoy no distingue ver de eliminar.
- D4 (fila 32): F1 = R, F2 = M, pero ChequeraComponent solo ofrece anular cheque y anular chequera (más consulta y exportación): no hay ninguna acción de registrar. Además el mismo componente se sirve en `.../chequeras/chequera` (sin menú, sin nodo): un nodo ANULAR no distingue por qué ruta se entró.
- D5 (fila 42): F4 = A, F3 = M, pero Reposición solo registra el pedido (reposicion-caja-chica.component.ts:154-160). La aprobación de la reposición es de la fila 44 (Aprobación de pagos), donde F4 = C. M de F3 sin acción de modificar.
- D6 (filas 44 y 46): "Aprobar pagos" (fila 44, POST /pgtr/aprobar) y "Confirmar pagos manualmente" (fila 46, POST /pgtr/confirmarManual) son AUTORIZAR, pero ninguna de las dos filas tiene A en ninguna columna; en la fila 44 F4 = C. En esas filas F3 = M sin acción modificar propia aparte de anular.
- D7 (filas 55 y 56): Cerrar mes, Reabrir mes y Verificar cuenta (AUTORIZAR) viven en la fila 55 (Conciliación Contable), donde ninguna columna es A. La fila 56 (A solo para F4) corresponde a otra pantalla: cierre de partidas en tránsito (`/cnct/transito/cerrar`). Si el "cierre" de la matriz se refiere al cierre de mes, la fila apunta a una pantalla distinta de la que el menú llama así. En la fila 56, F3/F2 = M sin R (la única acción que crea es cerrar, que es A) y F4 = A sin R/M.
- D8 (filas 49 y 50): ambas C/C/C/C, pero Cheques generados tiene "Marcar impresos" (POST /dtch/imprimir, ts:183) y Cheques impresos tiene "Marcar entregados" (POST /dtch/entregar, ts:183): acciones que cambian el estado del cheque con nivel C.
- D9 (fila 38): C/C/C/C, pero Seguimiento de anticipos tiene Anular (POST /antc|/antp /anular/{id}, nodo 1311) y "Solicitar devolución" (POST /antc/solicitarDevolucion, ts:266-274; la aprobación sale por la fila 44).
- D10 (filas 47 y 48): C/C/C/C, pero Consulta y gestión (consulta.component.ts:239 anular, :308 revertir) y Seguimiento de pagos (seguimiento.component.ts:159 anular, :188 revertir) ofrecen Anular y Revertir pago (POST /pgtr/anular/{id}, /pgtr/revertirConfirmado/{id}). Fila 48 no tiene nodo propio: comparte 1324 con la 47, por lo que un nivel distinto en la matriz no se puede cumplir sin crear nodo.
- D11 (fila 57): C/C/C/C, pero el Tablero ofrece "Generar período" (POST /cteb/generar/{emp}/{per}) y "Recalcular" (POST /cteb/recalcular/{emp}/{per}) (tablero ts:104, :201).
- D12 (filas 45, 33 y 34): R vs M. En la fila 45 F3 = M, pero la pantalla solo tiene acciones REGISTRAR (generar lote) y consultas; M sin acción modificar. En las filas 33 (F3, F2, F1 = M) y 34 la distinción R/M sí existe en el código, pero en 33 las tres columnas son idénticas.
- D13 (fila 53): F2 = M, F1 = R. La distinción existe (recargar extracto es MODIFICAR, borra y reemplaza), pero Validar archivo (previo a Confirmar) también lo ejecuta F1; Recargar pide primero validar (ts:322, usa `resumen`).
- D14 (fila 43): F4 = A (confirmar), F2/F1 = R (preparar), F3 = M (anular). Confirmar cierre depende de un cierre preparado en la misma pantalla (`cierreActual()`, ts:242-243): F4 con solo A no puede iniciar el flujo; y F3 (M) no puede confirmar.
- D15 (fila 48 y menú): el menú reutiliza el idPermiso 1324 para "Seguimiento de pagos" (comentario del propio menú, menutesoreria.component.ts:355-359); la fila 48 de la matriz no se puede cumplir con un nivel distinto al de la fila 47.


---

# CXP (Cuentas por Pagar) — filas 58 a 75

Rutas de archivo desde `src/app`. Menú: `modules/cxp/menu/menucuentasxpagar/menucuentasxpagar.component.ts`. Rutas: `app.routes.ts` líneas 1057-1190, padre `menucuentaxpagar` (con `canActivate: [authGuard]` en cada hija; ninguna verifica permisos). Constantes en `shared/model/permisos.ts:93-122` (ids 1337-1366). Prefijo REST de las acciones de carga/registro: `PROCESS_URL = environment.apiUrl/carga-documentos` (`modules/cxp/service/carga-documentos.service.ts:14`); resto: `ServiciosCxp.RS_*` en `modules/cxp/service/ws-cxp.ts`.

Hallazgos generales del módulo:
- Todas las hojas del menú CXP tienen `idPermiso`. Ninguna ruta verifica permiso. Ningún componente verifica al ENTRAR; solo verifican en ACCIONES: Gestión de Documentos (11 puntos), Consulta Documentos (1), Negociaciones (4) y el historial de abonos (2 navegaciones).
- Los nodos hijos `CXP_REGISTRO_DE_BLOQUEANTES` (1349), `CXP_ERROR_DE_REGISTRO` (1350) y `CXP_ERROR_DE_VALIDACION_XML` (1351) existen en el árbol pero ningún archivo de `src/app` los usa (búsqueda en todo `src/app`, solo aparecen en `permisos.ts`).
- Reportes: "Documentos x proveedor" SÍ existe (fila 74, ver sección A).
- `Parametrización > Proveedores` está comentada en el menú (junto con `Productos`, líneas 27-37 del menú), pero la ruta `menucuentaxpagar/parametrizacion/proveedores` sigue registrada (`app.routes.ts:1073-1076`) y el componente existe, así que es alcanzable por URL. No está en las filas 58-75 de la matriz y no tiene nodo en `Permisos`. `parametrizacion/productos` no tiene ruta registrada (solo el comentario del menú).
- Ruta vieja `pagos/transferencias` redirige a `pagos/solicitud`; `pagos/transferencias-legacy` (`PagosTransferenciaComponent`, sin nodo ni entrada de menú) sigue alcanzable por URL. No pertenece a ninguna fila de la matriz.

---

## Sección A — ÍTEM 1, mapeo

| N | Opción | Componente | Ruta (bajo `menucuentaxpagar/`) | Constante = id | ¿Menú verifica? | ¿Componente verifica? | F4/F3/F2/F1 | Nota |
|---|---|---|---|---|---|---|---|---|
| 58 | CXP > Parametrización > Grupos de Productos | `modules/cxp/forms/parametrizacion/grupos-productos-pago/grupos-productos-pago.component.ts` | `parametrizacion/grupos-productos` | `CXP_GRUPOS_DE_PRODUCTOS` = 1339 | Sí (hoja) | No (ni al entrar ni en acciones) | C/M/C/C | La pantalla maneja grupos Y productos (alta, edición, baja, mover producto). |
| 59 | CXP > Parametrización > Datos SRI | `modules/cxp/forms/parametrizacion/datos-sri-cxp/datos-sri-cxp.component.ts` | `parametrizacion/datos-sri` | `CXP_DATOS_SRI` = 1340 | Sí | No | C/M/C/C | Listados SRI y sus detalles (dos niveles maestro-detalle). |
| 60 | CXP > Procesos > Carga de TXT | `modules/cxp/forms/procesos/carga-txt/carga-txt.component.ts` | `procesos/carga-txt` | SIN NODO propio. El menú usa `CXP_BANDEJA_ELECTRONICA` = 1342 (comentario en menú líneas 49-50: "no se inventa uno nuevo") | Sí, con el id de Bandeja Electrónica | No | C/M/M/R | Pantalla creada al separarla de la bandeja. Comparte nodo con filas 61 y 62. |
| 61 | CXP > Procesos > Consulta de Cargas | `modules/cxp/forms/procesos/consulta-cargas/consulta-cargas.component.ts` | `procesos/consulta-cargas` | SIN NODO propio. Menú usa `CXP_BANDEJA_ELECTRONICA` = 1342 | Sí, con el id de Bandeja | No | C/C/C/C | Solo lectura (buscar, exportar CSV, abrir la carga en la bandeja). Uniforme: se omite de B y C. |
| 62 | CXP > Procesos > Bandeja Electrónica | `modules/cxp/forms/procesos/bandeja-electronica/bandeja-electronica.component.ts` | `procesos/bandeja-electronica` | `CXP_BANDEJA_ELECTRONICA` = 1342 | Sí | No | C/M/M/R | Hoy es "solo para trabajar los documentos ya cargados" (comentario `app.routes.ts:1083-1084`). Ver nota de métodos sin botón en sección B. |
| 63 | CXP > Procesos > Gestión de Documentos | `modules/cxp/forms/procesos/gestion-documentos/gestion-documentos.component.ts` (1743 líneas; diálogos en `forms/procesos/dialogs/`) | `procesos/gestion-documentos` | `CXP_GESTION_DE_DOCUMENTOS` = 1343 | Sí | No al entrar. SÍ en 11 puntos de acción (lista abajo) | C/M/M/R | Hijos existentes: 1344 CLASIFICAR_PRODUCTOS, 1345 SUBIR_XML, 1346 REGISTRAR_DOCUMENTO, 1347 MOTIVO, 1348 REEMBOLSOS_DE_FACTURA, 1349-1351 (sin uso). |
| 64 | CXP > Procesos > Consulta Documentos | `modules/cxp/forms/procesos/consulta-documentos/consulta-documentos.component.ts` | `procesos/consulta-documentos` | `CXP_CONSULTA_DOCUMENTOS` = 1352 | Sí | No al entrar. Sí en Anular (`:602-603`, `CXP_ANULAR_DOCUMENTO_DE_COMPRA` = 1353) | C/C/C/C | Uniforme, se omite de B y C, pero la pantalla tiene una acción de anular con su nodo propio: ver duda D1. |
| 65 | CXP > Procesos > Nota de Venta (Manual) | `modules/cxp/forms/procesos/nota-venta-compra-manual/nota-venta-compra-manual.component.ts` | `procesos/nota-venta-compra-manual` | `CXP_NOTA_DE_VENTA_MANUAL` = 1354 | Sí | No | C/M/M/R | Una sola acción de escritura (Guardar). |
| 66 | CXP > Procesos > Proposición de Pago | `modules/cxp/forms/procesos/proposicion-pago/proposicion-pago.component.ts` | `procesos/proposicion-pago` | `CXP_PROPOSICION_DE_PAGO` = 1355 | Sí | No | C/M/R/R | Solo registra proposiciones (POST). |
| 67 | CXP > Procesos > Sustento tributario (ATS) | `modules/cxp/forms/procesos/sustento-tributario/sustento-tributario.component.ts` | `procesos/sustento-tributario` | `CXP_SUSTENTO_TRIBUTARIO_ATS` = 1356 | Sí | No | C/M/M/C | Una sola acción de escritura: corregir el sustento de una factura (PUT). |
| 68 | CXP > Pagos > Solicitud de pago | `modules/cxp/forms/pagos/solicitud-pago/solicitud-pago.component.ts` | `pagos/solicitud` | `CXP_SOLICITUD_DE_PAGO` = 1358 | Sí | No | C/C/R/R | El menú dice "Solicitud de pago" (reapuntada: el resto del circuito pasó a Tesorería). |
| 69 | CXP > Pagos > Cruce de Anticipo | `modules/cxp/forms/pagos/cruce-anticipo-proveedor/cruce-anticipo-proveedor.component.ts` (+ historial embebido `forms/pagos/historial-abonos-factura/historial-abonos-factura.component.ts`) | `pagos/cruce-anticipo` | `CXP_CRUCE_DE_ANTICIPO` = 1359 | Sí | No al entrar. El historial verifica solo al NAVEGAR a Cruce de Anticipo (`historial...:142-143`) y a Pagos (`:165-166`, `CXP_SOLICITUD_DE_PAGO`) | C/M/R/R | |
| 70 | CXP > Pagos > Cruce de Nota de Crédito | `modules/cxp/forms/pagos/cruce-nota-credito/cruce-nota-credito.component.ts` | `pagos/cruce-nota-credito` | SIN NODO propio. Menú usa `CXP_PAGOS` = 1357 (grupo) | Sí, con el id del grupo Pagos | No | C/M/R/R | Cualquiera con permiso al grupo Pagos entra. |
| 71 | CXP > Pagos > Devolución Saldo a Favor | `modules/cxp/forms/pagos/devolucion-anticipo/devolucion-anticipo.component.ts` | `pagos/devolucion-anticipo` | SIN NODO propio. Menú usa `CXP_PAGOS` = 1357 | Sí, con el id del grupo Pagos | No | C/M/R/R | |
| 72 | CXP > Reportes > Dashboard | `modules/cxp/forms/reportes/dashboard-cxp/dashboard-cxp.component.ts` | `reportes/dashboard` | `CXP_DASHBOARD` = 1361 | Sí | No | C/C/C/C | Solo lectura. |
| 73 | CXP > Reportes > Cuentas por Pagar | `modules/cxp/forms/reportes/cartera/cartera.component.ts` | `reportes/cartera` (con `data.tipo = 'POR_PAGAR'`) | SIN NODO propio. Menú usa `CXP_REPORTES` = 1360 (grupo) | Sí, con el id del grupo Reportes | No | C/C/C/C | Solo lectura (consultar, exportar CSV). |
| 74 | CXP > Reportes > Documentos x proveedor | `modules/cxp/forms/reportes/reporte-documentos/reporte-documentos.component.ts` | `reportes/documentos` | SIN NODO propio. Menú usa `CXP_REPORTES` = 1360 | Sí, con el id del grupo Reportes | No | C/C/C/C | ENCONTRADA: existe en el menú (línea 156-161) con ese nombre exacto, ruta y componente. Solo lectura (consultar y descargar archivo vía `reporteDocumentos`, `reporte-documentos.service.ts:45`). |
| 75 | CXP > Negociaciones > Administrar Negociaciones | `modules/cxp/forms/negociaciones/negociaciones.component.ts` (+ `detalle-negociacion/detalle-negociacion.component.ts`, diálogos `adendum-dialog`, `pago-dialog`) | `negociaciones` y `negociaciones/detalle/:id` | `CXP_ADMINISTRAR_NEGOCIACIONES` = 1363 | Sí | No al entrar. Sí en: abrir detalle (`CXP_DETALLE_DE_NEGOCIACION` = 1364, `negociaciones.component.ts:175-176` y `:249-250`), registrar pago (`CXP_PAGO` = 1365, `detalle...:254-255`), adendum (`CXP_ADENDUM` = 1366, `:276-277`) | A/C/C/C | La ruta `negociaciones/detalle/:id` es alcanzable por URL sin pasar por el nodo 1364. |

Contados: 18 filas mapeadas; SIN NODO propio: 60, 61, 70, 71, 73, 74 (6 filas; 60 y 61 comparten el nodo de Bandeja 1342, 70 y 71 usan el del grupo Pagos, 73 y 74 el del grupo Reportes; en las 6 el menú SÍ tiene `idPermiso`, ninguna está sin él); NO ENCONTRADA: 0.

### Los 11 puntos de verificación existentes en Gestión de Documentos (fila 63), `gestion-documentos.component.ts`

| # | Línea | Método | Nodo verificado | Qué protege |
|---|---|---|---|---|
| 1 | 684-685 | `abrirClasificacionProductos` | `CXP_CLASIFICAR_PRODUCTOS` (1344) | abrir el diálogo "Clasificar productos" del lote |
| 2 | 1063-1064 | `abrirSelectorXml` | `CXP_SUBIR_XML` (1345) | abrir el diálogo de subir XML (el POST `cargarXml` ocurre después, sin nueva verificación) |
| 3 | 1137-1138 | `registrar` | `CXP_REGISTRAR_DOCUMENTO` (1346) | abrir el diálogo de registro (el POST `registrarBD` ocurre después) |
| 4 | 1238-1239 | `anularDocumento` (rama sin comprobante vivo) | `CXP_MOTIVO` (1347) | anular un documento que no tiene comprobante detrás |
| 5 | 1271-1272 | `conPermisoDeAnularComprobante` (1.ª verificación) | `CXP_MOTIVO` (1347) | anular con comprobante (rama de `anularDocumento` con aviso, y `completarAnulacion`) |
| 6 | 1273 | `conPermisoDeAnularComprobante` (2.ª, anidada) | `CXP_ANULAR_DOCUMENTO_DE_COMPRA` (1353, nodo de Consulta Documentos) | idem: exige los dos nodos (comentario `:1266`) |
| 7 | 1354-1355 | `irAAnularComprobante` | `CXP_CONSULTA_DOCUMENTOS` (1352) | navegar a Consulta Documentos desde el diálogo de aviso |
| 8 | 1368-1369 | `anularContabilidad` | `CXP_MOTIVO` (1347) | anular solo el asiento |
| 9 | 1438-1439 | `recontabilizarComo` | `CXP_REGISTRAR_DOCUMENTO` (1346) | abrir el diálogo "recontabilizar como" |
| 10 | 1496-1497 | `abrirResolverReemplazar` | `CXP_SUBIR_XML` (1345) | resolver novedad con REEMPLAZAR |
| 11 | 1594-1595 | `abrirDialogoReembolsos` | `CXP_REEMBOLSOS_DE_FACTURA` (1348) | abrir el diálogo de documentos de reembolso |

Sin verificación en Gestión (llegan a la REST sin nodo): `descargarXmlLote`, `registrarLote`, `recontabilizar`, `resolverNovedad('MANTENER')`, `revertir`, `onToggleReembolso`, y las acciones internas del diálogo de reembolsos (agregar/editar/eliminar/contabilizar).

---

## Sección B — ÍTEM 2, acciones (solo pantallas no uniformes: 58, 59, 60, 62, 63, 65, 66, 67, 68, 69, 70, 71, 75)

Clase por lectura mía; las dudosas lo indican en la columna "Clase". "idPermiso propio hoy" = nodo que el componente verifica antes de ejecutarla; "ninguno" = no verifica.

### Fila 58 — Grupos de Productos (`grupos-productos-pago.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo grupo / Guardar grupo (alta) | REGISTRAR | `nuevoGrupo` / `guardarGrupo` (`:306`, `:364`) | `GrupoProductoPagoService.add` POST `{RS_GRPP}` = `/grpp` | ninguno |
| Guardar grupo (edición) | MODIFICAR | `guardarGrupo` | `GrupoProductoPagoService.update` PUT `/grpp` | ninguno |
| Eliminar grupo | MODIFICAR | `eliminarGrupo` (`:413`) | `GrupoProductoPagoService.delete` DELETE `/grpp/{id}` | ninguno |
| Nuevo producto / Guardar (alta) | REGISTRAR | `nuevoProducto` / `guardarProducto` (`:492`, `:542`) | `ProductoPagoService.add` POST `/prdp` | ninguno |
| Editar producto (guardar) | MODIFICAR | `editarProducto` / `guardarProducto` | `ProductoPagoService.update` PUT `/prdp` | ninguno |
| Eliminar producto | MODIFICAR | `eliminarProducto` (`:603`) | `ProductoPagoService.delete` DELETE `/prdp/{id}` | ninguno |
| Mover producto a otro grupo | MODIFICAR | `moverProducto` (`:634`) | `ProductoPagoService.update` PUT `/prdp` | ninguno |

### Fila 59 — Datos SRI (`datos-sri-cxp.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo listado / Guardar (alta) | REGISTRAR | `nuevoListado` / `guardarListado` (`:148`, `:163`) | `ListadoSriCxpService.add` POST `/lsriCompra` | ninguno |
| Guardar listado (edición) | MODIFICAR | `guardarListado` | `ListadoSriCxpService.update` PUT `/lsriCompra` | ninguno |
| Eliminar listado | MODIFICAR | `eliminarListado` (`:191`) | `ListadoSriCxpService.delete` DELETE `/lsriCompra/{id}` | ninguno |
| Nuevo detalle / Guardar (alta) | REGISTRAR | `nuevoDetalle` / `guardarDetalle` (`:265`, `:294`) | `DetalleSriCxpService.add` POST `/tsriCompra` | ninguno |
| Editar detalle (guardar) | MODIFICAR | `editarDetalle` / `guardarDetalle` | `DetalleSriCxpService.update` PUT `/tsriCompra` | ninguno |
| Eliminar detalle | MODIFICAR | `eliminarDetalle` (`:328`) | `DetalleSriCxpService.delete` DELETE `/tsriCompra/{id}` | ninguno |

### Fila 60 — Carga de TXT (`carga-txt.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Cargar (procesar TXT) | REGISTRAR | `cargar` (`:127`) | `CargaDocumentosService.cargarTxt` POST `/carga-documentos/cargarTxt` | ninguno |

(Quitar archivo, Cargar otro, Ir a bandeja: no escriben.)

### Fila 62 — Bandeja Electrónica (`bandeja-electronica.component.ts` / `.html`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| No aceptar seleccionados (con motivo, diálogo `NoAceptarDocumentosDialog`) | MODIFICAR | `noAceptarSeleccionados` (`:250`) | `DocumentoCxpService.noAceptar` POST `/dcxp/noAceptar` | ninguno |
| Revertir el "no aceptado" (botón icono) | MODIFICAR | `revertirNoAceptado` (`:279`) | `DocumentoCxpService.revertirNoAceptado` POST `/dcxp/revertirNoAceptado/{id}` | ninguno |
| Marcar / desmarcar reembolso (botón icono) | MODIFICAR | `toggleReembolso` (`:306`) | `CargaDocumentosService.marcarReembolso` POST `/carga-documentos/marcarReembolso/{id}` | ninguno |

Métodos que existen en el .ts pero NO tienen disparador en el .html (verificado: `registrarEnBD`, `abrirSelectorXml`, `resolverNovedad`, `abrirResolverReemplazar`, `revertir`, `confirmarProductosYRegistrar` solo se llaman entre ellos; el único botón visible del bloque de productos es "Confirmar" `.html:235`, que depende de `registrarEnBD`): no se listan como acciones de la pantalla. Quedan como código sin uso desde la UI: `registrarEnBD` (POST `/carga-documentos/registrarBD/{id}`), `crearProductosYRegistrar` (POST `/carga-documentos/crearProductosYRegistrar/{id}`), `cargarXml`, `resolverNovedad`, `revertir`. Ver duda D5.

### Fila 63 — Gestión de Documentos (`gestion-documentos.component.ts` y diálogos)

Base REST: `/carga-documentos` = `PROCESS_URL`.

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Descargar XML del lote (botón de cabecera) | REGISTRAR (genera datos: baja XML del SRI) | `descargarXmlLote` (`:605`) | `CargaDocumentosService.descargarXmlLote` POST `/carga-documentos/descargarXmlLote/{idCarga}` | ninguno |
| Registrar lote (botón de cabecera; pide centro de costo) | REGISTRAR | `registrarLote` (`:625`) | `registrarLote` POST `/carga-documentos/registrarLote/{idCarga}` | ninguno |
| Clasificar productos del lote (botón de cabecera; diálogo `ClasificarProductosDialog`, botón Guardar) | MODIFICAR (asigna grupo a productos existentes; tu lectura puede ser REGISTRAR) | `abrirClasificacionProductos` (`:681`) + `guardar` del diálogo (`:139`) | `clasificarProductosLote` POST `/carga-documentos/clasificarProductosLote` (el diálogo también lee `productosSinClasificarLote` GET y `gruposProducto` GET) | `CXP_CLASIFICAR_PRODUCTOS` |
| Subir XML (fila, pendiente de XML; diálogo `SubirXmlDialog`) | REGISTRAR | `abrirSelectorXml` (`:1062`) → carga `:1086` | `cargarXml` POST `/carga-documentos/cargarXml/{idDocumentoCxp}` | `CXP_SUBIR_XML` (solo al abrir el diálogo) |
| Registrar (fila; diálogo `RegistrarDocumentoDialog`: seguro, intermediario, observación, centro de costo) | REGISTRAR | `registrar` (`:1136`) → `registrarBD` (`:1157`) | `registrarBD` POST `/carga-documentos/registrarBD/{idDocumentoCxp}` | `CXP_REGISTRAR_DOCUMENTO` (al abrir el diálogo) |
| Recontabilizar (fila decontabilizada) | MODIFICAR (regenera asiento) | `recontabilizar` (`:1402`) | `recontabilizar` POST `/carga-documentos/recontabilizar/{id}` | ninguno |
| Recontabilizar como… (fila; diálogo `RecontabilizarComoDialog`: normal/intermediario/seguros) | MODIFICAR | `recontabilizarComo` (`:1436`) | `recontabilizarComo` POST `/carga-documentos/recontabilizarComo/{id}` | `CXP_REGISTRAR_DOCUMENTO` (nodo de clase REGISTRAR sobre una acción de modificar: ver D6) |
| Resolver novedad > Mantener | MODIFICAR | `resolverNovedad(d,'MANTENER')` (`:1471`) | `resolverNovedad` POST `/carga-documentos/resolverNovedad/{id}` | ninguno |
| Resolver novedad > Reemplazar (diálogo `SubirXmlDialog`) | MODIFICAR | `abrirResolverReemplazar` (`:1495`) → `resolverNovedad` (`:1471`) | `resolverNovedad` POST `/carga-documentos/resolverNovedad/{id}` (accion REEMPLAZAR) | `CXP_SUBIR_XML` |
| Anular documento (fila; diálogos `AnularConAvisoDialog` / motivo) | MODIFICAR | `anularDocumento` (`:1222`) → `enviarAnulacionDocumento` (`:1280`) | `anularDocumento` POST `/carga-documentos/anularDocumento/{id}` | `CXP_MOTIVO`; con comprobante vivo además `CXP_ANULAR_DOCUMENTO_DE_COMPRA` |
| Completar anulación (pestaña de anulados con comprobante vivo) | MODIFICAR | `completarAnulacion` (`:1255`) | `anularDocumento` POST `/carga-documentos/anularDocumento/{id}` | `CXP_MOTIVO` + `CXP_ANULAR_DOCUMENTO_DE_COMPRA` |
| Anular contabilidad (pestaña de registrados) | MODIFICAR | `anularContabilidad` (`:1365`) | `anularContabilidad` POST `/carga-documentos/anularContabilidad/{id}` | `CXP_MOTIVO` |
| Revertir registro (pestaña de registrados) | MODIFICAR | `revertir` (`:1614`) | `revertir` POST `/carga-documentos/revertir/{id}` | ninguno |
| Marcar / desmarcar "Reemb." (casilla) | MODIFICAR | `onToggleReembolso` (`:1532`) | `marcarReembolso` POST `/carga-documentos/marcarReembolso/{id}` | ninguno |
| Ir a anular el comprobante en Consulta Documentos (desde el aviso) | OTRA (navegación) | `irAAnularComprobante` (`:1353`) | ninguna (router) | `CXP_CONSULTA_DOCUMENTOS` |
| Diálogo Documentos de reembolso (botón icono de fila) | OTRA (abre el diálogo) | `abrirDialogoReembolsos` (`:1591`) | ninguna | `CXP_REEMBOLSOS_DE_FACTURA` |
| · en el diálogo: Agregar / Guardar sustento | REGISTRAR | `agregar` (`reembolsos-factura.component.ts:108`) + `guardar` de `reembolso-dialog` (`:226`) | `ReembolsoFacturaCompraService.add` POST `/rmbf` | ninguno propio (cubierto solo por la apertura) |
| · Editar sustento (guardar) | MODIFICAR | `editar` (`:112`) + `guardar` | `ReembolsoFacturaCompraService.update` PUT `/rmbf` | ninguno propio |
| · Eliminar sustento | MODIFICAR | `eliminar` (`:129`) | `ReembolsoFacturaCompraService.delete` DELETE `/rmbf/{id}` | ninguno propio |
| · Contabilizar reembolso | REGISTRAR (genera asiento; tu lectura puede ser AUTORIZAR/confirmar) | `contabilizar` (`:155`) | `contabilizarReembolso` POST `/carga-documentos/contabilizarReembolso/{idFactura}` | ninguno propio |
| · Crear producto "por clasificar" desde el diálogo de sustento | REGISTRAR | `crearProductoPorClasificar` (`reembolso-dialog:154`) | `crearProductoPorClasificar` POST `/carga-documentos/crearProductoPorClasificar` | ninguno propio |
| · Recalcular totales (se dispara solo al cargar/editar) | OTRA (efecto automático) | `recalcularTotalesReembolso` (`reembolsos-factura:92`, `:140`) | POST `/carga-documentos/recalcularTotalesReembolso/{idFactura}` | ninguno |

### Fila 65 — Nota de Venta (Manual) (`nota-venta-compra-manual.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Guardar (registrar nota de venta manual) | REGISTRAR | `guardar` (`:343`) | `FacturaCompraService.registrarManual` POST `/fctc/manual` | ninguno |

(Imprimir, agregar/quitar fila y forma de pago son locales hasta guardar.)

### Fila 66 — Proposición de Pago (`proposicion-pago.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Guardar proposición de una cuota | REGISTRAR | `guardarProposicion` (`:384`) | `ProposicionPagoXCuotaService.add` POST `/prpd` | ninguno |

### Fila 67 — Sustento tributario (ATS) (`sustento-tributario.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Guardar (por fila) el sustento de una factura | MODIFICAR (corrige un dato ya registrado) | `guardarFila` (`:167`) | `SustentoTributarioService.corregir` PUT `/fctc/sustento/{idFactura}` (param sustento) | ninguno |

### Fila 68 — Solicitud de pago (`solicitud-pago.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Registrar pago (solicitud) | REGISTRAR | `registrarPago` (`:471`) | `PagoProgramadoService.registrar` POST `/pgtr` | ninguno |

(El mismo servicio tiene `anular` POST `/pgtr/anular/{id}`, pero esta pantalla no lo llama.)

### Fila 69 — Cruce de Anticipo (`cruce-anticipo-proveedor.component.ts` + `historial-abonos-factura.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Confirmar cruce de anticipos | REGISTRAR | `confirmar` (`cruce-anticipo...:297`) | `AplicacionPagoCxpService.cruzarAnticipos` POST `/aplp/anticipos` | ninguno |
| Reversar un abono (historial embebido; diálogo de motivo) | MODIFICAR | `confirmarReverso` → `revertir` (`historial...:107`, `:~123`) | `AplicacionPagoCxpService.revertir` POST `/aplp/revertir/{idAplicacion}` | ninguno |
| Ir a Cruce de Anticipo / ir a Pagos (desde el historial) | OTRA (navegación) | `irACruceAnticipo`, `irAPagos` (`historial:141`, `:163`) | ninguna | `CXP_CRUCE_DE_ANTICIPO` / `CXP_SOLICITUD_DE_PAGO` |

Nota: el historial de abonos también se monta dentro de Consulta Documentos (fila 64).

### Fila 70 — Cruce de Nota de Crédito (`cruce-nota-credito.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Cruzar nota de crédito | REGISTRAR | `cruzar` (`:309`) | `NotaCreditoSaldoService.cruzar` POST `/aplp/cruzarNotaCredito` | ninguno |
| Revertir cruce (diálogo de motivo) | MODIFICAR | `revertir` (`:351`) | `AplicacionPagoCxpService.revertir` POST `/aplp/revertir/{idAplicacion}` | ninguno |

### Fila 71 — Devolución Saldo a Favor (`devolucion-anticipo.component.ts`)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Registrar devolución | REGISTRAR | `registrar` (`:243`) | `DevolucionAnticipoService.registrar` POST `/dvpr/registrar` | ninguno |
| Anular devolución (diálogo de motivo) | MODIFICAR | `anularDevolucion` (`:386`) | `DevolucionAnticipoService.anular` POST `/dvpr/anular/{id}` | ninguno |

### Fila 75 — Administrar Negociaciones (`negociaciones.component.ts`, `detalle-negociacion.component.ts`, diálogos)

| Acción | Clase | Método | Servicio.método y URL REST | idPermiso propio hoy |
|---|---|---|---|---|
| Nueva negociación / Guardar (alta) | REGISTRAR | `nueva` (`:149`) / `guardar` (`:196`) | `NegociacionProveedorService.add` POST `/ngcp` | ninguno al crear; tras guardar abre el detalle con `CXP_DETALLE_DE_NEGOCIACION` (`:249-250`) |
| Editar cabecera (guardar) | MODIFICAR | `editar` (`:155`) / `guardar` | `NegociacionProveedorService.update` PUT `/ngcp` | ninguno |
| Eliminar negociación | MODIFICAR | `eliminar` (`:260`) | `NegociacionProveedorService.delete` DELETE `/ngcp/delete/{id}` | ninguno |
| Ver detalle (botón y clic de fila) | OTRA (abrir/consultar) | `verDetalle` (`:174`) | ninguna | `CXP_DETALLE_DE_NEGOCIACION` |
| Nueva cuota / Guardar cuota | REGISTRAR | `nuevaCuota` (`detalle:163`) / `guardarCuota` (`:221`) | `FormaPagoNegociacionService.add` POST `/fpng` | ninguno |
| Editar cuota (guardar) | MODIFICAR | `editarCuota` (`:172`) / `guardarCuota` | `FormaPagoNegociacionService.update` PUT `/fpng` | ninguno |
| Eliminar cuota | MODIFICAR | `eliminarCuota` (`:242`) | `FormaPagoNegociacionService.delete` DELETE `/fpng/delete/{id}` | ninguno |
| Registrar pago de una cuota (diálogo `PagoDialog`) | REGISTRAR | `abrirRegistrarPago` (`:250`) + `guardar` del diálogo (`pago-dialog:72`) | `PagoNegociacionService.add` POST `/pgng` | `CXP_PAGO` |
| Anular pago | MODIFICAR | `eliminarPago` (`:265`) | `PagoNegociacionService.delete` DELETE `/pgng/delete/{id}` | ninguno |
| Nuevo adendum (diálogo `AdendumDialog`) | REGISTRAR | `abrirAdendum()` (`:272`) + `guardar` (`adendum-dialog:76`) | `AdendumNegociacionService.add` POST `/adng` | `CXP_ADENDUM` (al abrir) |
| Editar adendum (diálogo) | MODIFICAR | `abrirAdendum(ad)` + `guardar` | `AdendumNegociacionService.update` PUT `/adng` | `CXP_ADENDUM` (al abrir) |
| Anular adendum | MODIFICAR | `eliminarAdendum` (`:287`) | `AdendumNegociacionService.update` PUT `/adng` con `estado: 0` | ninguno |
| Subir documento (adjunto) | REGISTRAR | `guardarDocumento` (`:318`) | `FileService.uploadFileCustomPath` (sube el archivo) + `PathNegociacionService.add` POST `/ptng` | ninguno |
| Eliminar documento | MODIFICAR | `eliminarDocumento` (`:351`) | `PathNegociacionService.delete` DELETE `/ptng/delete/{id}` | ninguno |

No hay ninguna acción de aprobar/autorizar en las negociaciones: se buscó por "aprob", "autoriz" y por el campo `estado` (el estado solo se edita en el formulario: 1 Activa, 0 Inactiva, 2 Suspendida, `negociaciones.component.ts:337`; `model/negociacion-proveedor.ts:19`). Ver duda D8.

---

## Sección C — ÍTEM 3, nodos hijos propuestos (solo nombres)

Criterio: C = nodo de la pantalla; R = REGISTRAR; M = REGISTRAR + MODIFICAR; A = AUTORIZAR. Donde ninguna columna distingue REGISTRAR de MODIFICAR (todas las que escriben tienen M o todas R), basta un solo nodo por pantalla. Las columnas se dan como F4/F3/F2/F1.

**58 Grupos de Productos** (padre `CXP_GRUPOS_DE_PRODUCTOS`). Solo F3 tiene M; nadie tiene solo R. Un nodo: `AGREGAR/EDITAR GRUPOS Y PRODUCTOS` — cubre todas las acciones de B (alta, edición, baja y mover, de grupos y productos). Columnas: F3. (Si se quiere separar, `ELIMINAR GRUPO O PRODUCTO` también solo F3, pero nadie lo usaría distinto.)

**59 Datos SRI** (padre `CXP_DATOS_SRI`). Un nodo: `AGREGAR/EDITAR LISTADOS Y DETALLES SRI` — cubre alta/edición/baja de listado y detalle. Columnas: F3.

**60 Carga de TXT** (la pantalla no tiene nodo propio; hoy comparte `CXP_BANDEJA_ELECTRONICA`; el padre real propuesto sería un nodo `CARGA DE TXT` que aún no existe: pendiente de decisión). Un nodo hijo: `CARGAR ARCHIVO TXT` — cubre "Cargar". Columnas: F3, F2, F1.

**62 Bandeja Electrónica** (padre `CXP_BANDEJA_ELECTRONICA`). Un nodo: `NO ACEPTAR/REVERTIR DOCUMENTO` y otro `MARCAR REEMBOLSO` solo si se quiere separar; con las columnas actuales basta uno: `GESTIONAR DOCUMENTOS DE BANDEJA` — cubre No aceptar, Revertir no aceptado, Marcar reembolso (las tres son MODIFICAR). Columnas: F3, F2. F1 (R) no tendría ninguna acción de la pantalla: ver D5.

**63 Gestión de Documentos** (padre `CXP_GESTION_DE_DOCUMENTOS`). Existentes que se reutilizan:
- `CXP_SUBIR_XML` (1345): subir XML (R) y reemplazar XML (M). Hoy lo exigen las dos acciones; si F1 (R) debe subir pero no reemplazar, hay que separar (ver D6).
- `CXP_REGISTRAR_DOCUMENTO` (1346): registrar (R). Hoy también protege `recontabilizarComo` (M).
- `CXP_CLASIFICAR_PRODUCTOS` (1344): clasificar productos del lote.
- `CXP_MOTIVO` (1347): anular documento, completar anulación y anular contabilidad (todo MODIFICAR; exige además 1353 cuando hay comprobante).
- `CXP_REEMBOLSOS_DE_FACTURA` (1348): abrir el diálogo de reembolsos.
Nodos nuevos (acciones sin nodo hoy):
- `REGISTRAR LOTE` — cubre Descargar XML del lote y Registrar lote. Columnas: F3, F2, F1.
- `REVERTIR REGISTRO` — cubre Revertir registro. Columnas: F3, F2 (acción MODIFICAR, F1 es R).
- `RECONTABILIZAR DOCUMENTO` — cubre Recontabilizar y Recontabilizar como (hoy esta última cuelga de 1346). Columnas: F3, F2.
- `RESOLVER NOVEDAD` — cubre Resolver novedad Mantener (y Reemplazar si se decide moverlo de 1345). Columnas: F3, F2.
- `MARCAR REEMBOLSO` — cubre la casilla "Reemb.". Columnas: F3, F2.
- `EDITAR REEMBOLSO DE FACTURA` (hijo de `CXP_REEMBOLSOS_DE_FACTURA`) — cubre agregar/editar/eliminar sustento y contabilizar dentro del diálogo; hoy solo se verifica abrir. Columnas: F3, F2 como M; F1 (R) solo podría agregar y contabilizar, no editar/eliminar: si se quiere esa separación serían dos nodos (`AGREGAR REEMBOLSO` F3/F2/F1 y `EDITAR/ELIMINAR REEMBOLSO` F3/F2). Duda abierta, ver D7.
Los nodos `CXP_REGISTRO_DE_BLOQUEANTES` (1349), `CXP_ERROR_DE_REGISTRO` (1350) y `CXP_ERROR_DE_VALIDACION_XML` (1351) hoy no se usan; ninguna acción de la sección B los necesita.

**65 Nota de Venta (Manual)** (padre `CXP_NOTA_DE_VENTA_MANUAL`). Un nodo: `REGISTRAR NOTA DE VENTA` — cubre Guardar. Columnas: F3, F2, F1.

**66 Proposición de Pago** (padre `CXP_PROPOSICION_DE_PAGO`). Un nodo: `REGISTRAR PROPOSICION DE PAGO` — cubre Guardar proposición. Columnas: F3, F2, F1.

**67 Sustento tributario (ATS)** (padre `CXP_SUSTENTO_TRIBUTARIO_ATS`). Un nodo: `CORREGIR SUSTENTO TRIBUTARIO` — cubre Guardar sustento por fila. Columnas: F3, F2 (F1 en C).

**68 Solicitud de pago** (padre `CXP_SOLICITUD_DE_PAGO`). Un nodo: `REGISTRAR SOLICITUD DE PAGO` — cubre Registrar pago. Columnas: F2, F1 (F4 y F3 en C).

**69 Cruce de Anticipo** (padre `CXP_CRUCE_DE_ANTICIPO`). Dos nodos: `CRUZAR ANTICIPO` (Confirmar cruce) para F3, F2, F1; `REVERSAR CRUCE DE ANTICIPO` (Reversar un abono) para F3. Nota: el reverso vive en el historial embebido, que también aparece en Consulta Documentos.

**70 Cruce de Nota de Crédito** (la pantalla no tiene nodo propio; hoy `CXP_PAGOS`. El padre real propuesto sería un nodo `CRUCE DE NOTA DE CREDITO` que aún no existe). Dos nodos: `CRUZAR NOTA DE CREDITO` (F3, F2, F1) y `REVERTIR CRUCE DE NOTA DE CREDITO` (F3).

**71 Devolución Saldo a Favor** (sin nodo propio; hoy `CXP_PAGOS`; mismo pendiente). Dos nodos: `REGISTRAR DEVOLUCION DE SALDO` (F3, F2, F1) y `ANULAR DEVOLUCION DE SALDO` (F3).

**75 Administrar Negociaciones** (padre `CXP_ADMINISTRAR_NEGOCIACIONES`). Existentes: `CXP_DETALLE_DE_NEGOCIACION` (ver detalle), `CXP_PAGO` (registrar pago de cuota) y `CXP_ADENDUM` (abrir adendum). Las columnas F3, F2, F1 son C y F4 es A, así que ninguna columna usa de forma distinta los nodos de escritura bajo la lectura vigente; lo único que se distingue es C frente a A, y no hay acción de autorizar. No propongo nodos nuevos hasta resolver D8 y D9. Las acciones sin nodo hoy son: crear/editar/eliminar negociación, cuotas, anular pago, anular adendum, documentos.

---

## Sección D — ÍTEM 4, dudas de la matriz

- D1 (fila 64, Consulta Documentos, C/C/C/C): la pantalla tiene el botón Anular documento (`consulta-documentos.component.html:225`, `consulta-documentos.component.ts:568`, POST `/fctc/anular/{id}`, `/ntcc/anular/{id}`, `/ntdc/anular/{id}`, `/lqcc/anular/{id}`) que ya verifica un nodo propio (`CXP_ANULAR_DOCUMENTO_DE_COMPRA`, `:602-603`); un C en todas las columnas no dice quién anula.
- D2 (fila 60, Carga de TXT, C/M/M/R): la pantalla tiene una sola acción de escritura (`cargar`, `carga-txt.component.ts:127`), no hay acción de MODIFICAR que distinga M de R.
- D3 (fila 60): la matriz da C a F4 en una pantalla que solo carga un archivo; el nodo de la pantalla (C) no tiene sentido para consultar nada (no lista resultados previos; eso es la fila 61).
- D4 (fila 61 y 60): la matriz las trata como pantallas distintas (60 con niveles, 61 todo C), pero en el árbol ambas comparten `CXP_BANDEJA_ELECTRONICA` (1342) y el menú las mapea al mismo id (`menucuentasxpagar.component.ts`, hojas Carga de TXT, Consulta de Cargas, Bandeja Electrónica). Con un solo nodo no se pueden dar niveles distintos a las tres filas (60: C/M/M/R, 61: C/C/C/C, 62: C/M/M/R).
- D5 (fila 62, Bandeja, C/M/M/R): F1 tiene R, pero la pantalla no tiene ninguna acción de REGISTRAR enlazada en el HTML (solo No aceptar, Revertir no aceptado y Marcar reembolso, todas MODIFICAR); el registro y la carga de XML desde la bandeja existen como métodos pero sin botón (`bandeja-electronica.component.ts:295`, `:343`, `:441`, `:488`). Efectivamente F1 no podría hacer nada en esta pantalla.
- D6 (fila 63, Gestión, C/M/M/R): `CXP_REGISTRAR_DOCUMENTO` protege tanto Registrar (REGISTRAR, `gestion-documentos.component.ts:1137`) como Recontabilizar como (MODIFICAR, `:1438`), y `CXP_SUBIR_XML` protege Subir XML (REGISTRAR, `:1063`) y Reemplazar XML (MODIFICAR, `:1496`); F1 con R podría ejecutar esas dos acciones de modificación hoy.
- D7 (fila 63): las acciones internas del diálogo de reembolsos (agregar/editar/eliminar sustento y contabilizar, `reembolsos-factura.component.ts:108-160`) no tienen verificación propia; solo abrir el diálogo está protegido (`gestion-documentos.component.ts:1594`). Además "contabilizar reembolso" genera un asiento y puede leerse como confirmar/AUTORIZAR; la matriz no tiene A en esta pantalla.
- D8 (fila 75, Negociaciones, A/C/C/C): F4 tiene A, pero la pantalla no tiene acción de aprobar/autorizar/cerrar (búsqueda en `negociaciones.component.ts`, `detalle-negociacion.component.ts` y los dos diálogos; el único campo de estado es 1 Activa / 0 Inactiva / 2 Suspendida y se edita a mano en el formulario, `negociaciones.component.ts:337`, `model/negociacion-proveedor.ts:19`). El comentario de la matriz no se puede cumplir con un nodo de autorizar que no existe.
- D9 (fila 75): F4 tiene A pero ninguna columna tiene R o M, y la pantalla es un CRUD completo (alta/edición/baja de negociación, cuotas, pagos, adendum, documentos). Si autorizar requiere registrar antes, F4 no podría crear las negociaciones; F3/F2/F1 con C no podrían crearlas tampoco, de modo que nadie registraría.
- D10 (fila 75): `CXP_DETALLE_DE_NEGOCIACION` (1364) es un nodo hijo que gobierna abrir el detalle (`negociaciones.component.ts:175-176`); bajo la lectura "C = abrir y consultar el nodo de la pantalla", F1-F3 con C no tendrían el hijo 1364 y no podrían ver cuotas, pagos ni adendums. La ruta `negociaciones/detalle/:id` no verifica nada (`app.routes.ts`).
- D11 (fila 65, Nota de Venta, C/M/M/R): una sola acción de escritura (`guardar`, POST `/fctc/manual`, `nota-venta-compra-manual.component.ts:343`), sin acción de MODIFICAR que distinga M de R. Anular una nota de venta se hace en Consulta Documentos (`consulta-documentos.component.ts:855`, `aplicaAnulacion` incluye nota de venta), que es C/C/C/C.
- D12 (fila 66, Proposición de Pago, C/M/R/R): solo existe registrar (POST `/prpd`, `proposicion-pago.component.ts:384`); no hay acción de editar ni eliminar proposiciones, así que M (F3) no se distingue de R.
- D13 (fila 67, ATS, C/M/M/C): la única escritura es corregir el sustento de una factura ya registrada (PUT `/fctc/sustento/{id}`, `sustento-tributario.component.ts:167`); no hay acción de REGISTRAR, así que M tiene sentido pero no existe nivel R para esta pantalla.
- D14 (fila 68, Solicitud de pago, C/C/R/R): F3 (Jefe de Contabilidad) tiene solo C, pero la pantalla también se usa para registrar; correcto como dato, pero el historial de abonos navega a esta pantalla con `CXP_SOLICITUD_DE_PAGO` (`historial-abonos-factura.component.ts:165-166`) y la anulación de pagos no está en esta pantalla (el servicio la tiene, `pago-programado.service.ts:121`, pero no se llama aquí): nadie con C/R podría anular un pago desde CXP.
- D15 (filas 70 y 71): las dos pantallas no tienen nodo propio, el menú usa el del grupo `CXP_PAGOS` (1357, `menucuentasxpagar.component.ts:128`, `:134`); los niveles de la matriz (C/M/R/R) no se pueden aplicar mientras no existan sus nodos de pantalla.
- D16 (filas 73 y 74): no tienen nodo propio, el menú usa el del grupo `CXP_REPORTES` (1360); los niveles (C/C/C/C) igualan a los del grupo, pero un nodo compartido impide distinguirlas del resto de reportes si más adelante cambian.
- D17 (fila 58, Grupos de Productos, C/M/C/C): la pantalla mezcla dos entidades (grupos y productos) en una sola, con altas, ediciones y bajas de ambas; con M en F3 y C en el resto, un solo nodo funciona, pero la matriz no distingue "maestro de grupos" de "maestro de productos".
- D18 (fila 69, Cruce de Anticipo, C/M/R/R): el reverso de un abono (acción MODIFICAR) vive en un componente embebido compartido con Consulta Documentos (fila 64, C/C/C/C). Un nodo hijo bajo 1359 no controlaría el reverso cuando se invoca desde Consulta Documentos.


---

# CXC (Cuentas por Cobrar) — filas 76 a 93

Convenciones: rutas relativas a `src/app`. Prefijo de ruta completo: `/menucuentasxcobrar/...` (padre `menucuentasxcobrar`, `app.routes.ts:936`, con `authGuard` + `authChildGuard`, que solo comprueban sesión). Menú: `modules/cxc/menu/menucuentasxcobrar/menucuentasxcobrar.component.ts` (todas las hojas llevan `idPermiso`). Constantes en `shared/model/permisos.ts:124-154` (`Permisos.CXC_*`). Ninguna pantalla de CXC verifica permiso AL ENTRAR (no hay `ejecutarSiPermitido` en `ngOnInit` de ningún componente de la lista); solo algunas acciones concretas lo hacen (se indican). Las pantallas de Emitir (facturas, NC, ND, retenciones) no llaman a `PermisosService` en ningún punto.

## A. ÍTEM 1 — Mapeo

| N | Opción | Componente | Ruta | Constante = id | ¿Menú verifica? | ¿Componente verifica? | F4/F3/F2/F1 | Nota |
|---|---|---|---|---|---|---|---|---|
| 76 | CXC > Parametrización > Grupos de Productos | `modules/cxc/forms/parametrizacion/grupos-productos-cobro/grupos-productos-cobro.component.ts` | `parametrizacion/grupos-productos` (`app.routes.ts:943`) | `CXC_GRUPOS_DE_PRODUCTOS` = 1369 | Sí (menú:24) | No | C/M/C/C | Edita grupos y, en la misma pantalla, productos del grupo. |
| 77 | CXC > Parametrización > Datos Facturador | `.../parametrizacion/datos-facturador/datos-facturador.component.ts` | `parametrizacion/datos-facturador` (:948) | `CXC_DATOS_FACTURADOR` = 1370 | Sí | No | C/M/C/C | Una sola pantalla con 4 niveles: facturador (con firma electrónica), establecimientos, puntos de emisión, numeraciones. |
| 78 | CXC > Parametrización > Datos SRI | `.../parametrizacion/datos-sri/datos-sri.component.ts` | `parametrizacion/datos-sri` (:953) | `CXC_DATOS_SRI` = 1371 | Sí | No | C/M/C/C | Listados SRI + sus detalles (con cuenta contable). |
| 79 | CXC > Cobros > Registrar Cobro | `.../cobros/registrar-cobro/registrar-cobro.component.ts` | `cobros/registrar` (:1013) | `CXC_REGISTRAR_COBRO` = 1373 | Sí | No al entrar. Otras pantallas (Consulta de Cobros `consulta-cobros.component.ts:196`, Abonos `abonos-factura.component.ts:175`) validan este nodo antes de navegar aquí. | C/M/M/R | Solo cobro por transferencia sobre una factura. |
| 80 | CXC > Cobros > Cruce de Anticipo | `.../cobros/cruce-anticipo-cliente/cruce-anticipo-cliente.component.ts` | `cobros/cruce-anticipo` (:1018) | `CXC_CRUCE_DE_ANTICIPO` = 1374 | Sí | No al entrar. `abonos-factura.component.ts:163` valida este nodo antes de navegar aquí. | C/M/R/R | Aplica uno o varios anticipos del cliente a una factura. |
| 81 | CXC > Cobros > Consulta de Cobros | `.../cobros/consulta-cobros/consulta-cobros.component.ts` | `cobros/consulta` (:1023) | `CXC_CONSULTA_DE_COBROS` = 1375 | Sí | Solo en acciones: «Nuevo cobro» valida `CXC_REGISTRAR_COBRO` (:196) y «Anular cobro» valida `CXC_MOTIVO` = 1376 (:244) | C/C/C/C | Uniforme (se omite en B). Ver duda D1. |
| 82 | CXC > Emitir > Facturas | `.../emitir/facturas-ingreso/facturas-ingreso.component.ts` | `emitir/facturas` (:958) | `CXC_FACTURAS` = 1380 | Sí | No | C/M/M/R | |
| 83 | CXC > Emitir > Notas de Crédito | `.../emitir/notas-credito/notas-credito.component.ts` | `emitir/notas-credito` (:963) | `CXC_NOTAS_DE_CREDITO` = 1381 | Sí | No | C/A/R/R | |
| 84 | CXC > Emitir > Notas de Débito | `.../emitir/notas-debito/notas-debito.component.ts` | `emitir/notas-debito` (:968) | `CXC_NOTAS_DE_DEBITO` = 1382 | Sí | No | C/A/R/R | |
| 85 | CXC > Emitir > Liquidación en Compras | `.../emitir/liquidaciones/liquidaciones.component.ts` | `emitir/liquidaciones` (:973) | `CXC_LIQUIDACION_EN_COMPRAS` = 1383 | Sí | Solo en acciones: Anular valida `CXC_ANULAR_DOCUMENTO_DE_COMPRA` = 1384 (:991); «Emitir retención» valida `CXC_RETENCIONES` (:1095) | C/A/M/R | La pantalla trae además un listado con cargar/eliminar. |
| 86 | CXC > Emitir > Retenciones | `.../emitir/retencionesv2/retencionesv2.component.ts` | `emitir/retenciones-v2` (:983) y `emitir/retenciones` (:978), AMBAS al mismo `Retencionesv2Component` | `CXC_RETENCIONES` = 1385 | Sí (menú:101 apunta a `retenciones-v2`) | No | C/M/M/R | El componente v1 `emitir/retenciones/retenciones.component.ts` existe pero NO está enrutado ni importado en ningún otro archivo. Pantalla de retenciones emitidas a proveedores (el titular es proveedor), no retenciones recibidas. |
| 87 | CXC > Gestionar > Documentos Electrónicos | `.../gestionar/consulta-documentos-electronicos/consulta-documentos-electronicos.component.ts` | `gestionar/documentos-electronicos` (:993) | `CXC_DOCUMENTOS_ELECTRONICOS` = 1387 | Sí | Solo 3 acciones: anular (`CXC_DOCUMENTOS_ELECTRONICOS_ANULAR_DOCUMENTO_DE_COMPRA` = 1388, :473), actualizar estado (`CXC_ACTUALIZAR_ESTADO_RESULTADO` = 1389, :520), consulta al SRI (`CXC_CONSULTA_AL_SRI` = 1390, :708) | C/C/C/C | Uniforme (se omite en B). Ver duda D2. |
| 88 | CXC > Gestionar > Financiar Factura | `.../gestionar/financiar-factura/financiar-factura.component.ts` | `gestionar/financiar-factura` (:1003) | `CXC_FINANCIAR_FACTURA` = 1391 | Sí | No | A/M/M/R | |
| 89 | CXC > Reportes > Dashboard de Ventas | `modules/cxc/reportes/dash-ventas/dash-ventas.component.ts` | `reportes/dash-ventas` (:1040) | `CXC_DASHBOARD_DE_VENTAS` = 1397 | Sí | No | C/C/C/C | Uniforme. |
| 90 | CXC > Reportes > ATS y Cuadre 103/104 | `modules/cxc/reportes/ats/ats.component.ts` | `reportes/ats` (:1028) | `CXC_ATS_Y_CUADRE_103_104` = 1398 | Sí | No | C/M/M/R | La misma pantalla trae la generación del ATS y las consultas de cuadre 103/104. |
| 91 | CXC > Reportes > Detalle del ATS | `modules/cxc/reportes/ats-detalle/ats-detalle.component.ts` | `reportes/ats-detalle` (:1034) | SIN NODO PROPIO: el menú (:146) le pone `CXC_ATS_Y_CUADRE_103_104` = 1398, el mismo nodo de la fila 90 | Sí, con el nodo de la fila 90 | No | C/C/C/C | Consecuencia: quien tenga SA en la fila 90 queda sin Detalle del ATS aunque la matriz le dé C en la 91. Uniforme. |
| 92 | CXC > Reportes > Cuentas por Cobrar | `modules/cxp/forms/reportes/cartera/cartera.component.ts` (componente de CXP, compartido) | `reportes/cartera` (:1059), `data: { tipo: 'POR_COBRAR' }` | SIN NODO PROPIO: el menú (:152) usa el nodo padre `CXC_REPORTES` = 1396 | Sí, con el nodo padre Reportes | No | C/C/C/C | Misma pantalla que CXP > Reportes > Cuentas por Pagar (fila 73), con `data.tipo` distinto. |
| 93 | CXC > Reportes > Documentos por cliente | `modules/cxp/forms/reportes/reporte-documentos/reporte-documentos.component.ts` (componente de CXP, compartido) | `reportes/documentos` (:1065), `data: { modulo: 'cxc' }` | SIN NODO PROPIO: el menú (:158) usa `CXC_REPORTES` = 1396 | Sí, con el nodo padre Reportes | No | C/C/C/C | GEMELA ENCONTRADA: es el MISMO componente que la fila 74 de CXP (Documentos x proveedor, ruta `/menucuentaxpagar/reportes/documentos`, `menucuentasxpagar.component.ts:158-161`, nodo `CXP_REPORTES`). Solo cambia `data.modulo` ('cxc' vs 'cxp'), que decide etiqueta Cliente/Proveedor y endpoint. Consulta y descarga PDF/Excel. |

Pantallas con ruta pero sin entrada de menú (existen nodos en el árbol, pero ningún menú los alcanza):
- Consulta de Facturas: `gestionar/facturas` -> `consulta-facturas.component.ts`; nodos `CXC_CONSULTA_FACTURAS` 1392, hijo `..._ANULAR_DOCUMENTO_DE_COMPRA` 1393 (usado :247), y `CXC_ABONOS_A_FACTURA` 1377 (usado :375 para navegar a Abonos).
- Anticipo: `gestionar/anticipos` -> `anticipo.component.ts`; nodos `CXC_ANTICIPOS` 1394, hijo `CXC_ANTICIPOS_MOTIVO` 1395 (usado :455 para anular).
- Abonos de factura: `cobros/abonos-factura` -> `abonos-factura.component.ts`; nodos `CXC_ABONOS_A_FACTURA` 1377, hijo `..._MOTIVO` 1378 (usado :139); además valida 1373 y 1374 antes de navegar.
Ninguna de las tres corresponde a una fila 76-93 de la matriz; se mencionan porque comparten acciones de cobro/anulación con las filas 79, 80, 81, 87. Las rutas son alcanzables por URL sin pasar por menú.

## B. ÍTEM 2 — Acciones (solo pantallas no uniformes: 76, 77, 78, 79, 80, 82, 83, 84, 85, 86, 88, 90)

URLs: `API_URL` + sufijo de `modules/cxc/service/ws-cxc.ts`. El borrado es `DELETE <base>/<id>` (el guardado sin id es `POST <base>`, con id `PUT <base>`; verificado en los servicios de parametrización, 4 de ellos por patrón idéntico). "idPermiso propio hoy" = nodo que la acción valida; "ninguno" = no valida nada.

### 76 Grupos de Productos (`grupos-productos-cobro.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo grupo / Guardar (grupo nuevo) | REGISTRAR | `nuevoGrupo` / `guardarGrupo` (:329-330) | `GrupoProductoCobroService.add` POST `/grpc` | ninguno |
| Guardar (grupo existente) | MODIFICAR | `guardarGrupo` | `.update` PUT `/grpc` | ninguno |
| Eliminar grupo | MODIFICAR | `eliminarGrupo` (:370) | `.delete` DELETE `/grpc/{id}` | ninguno |
| Nuevo producto / Guardar (nuevo) | REGISTRAR | `nuevoProducto` / `guardarProducto` (:524-525) | `ProductoCobroService.add` POST `/pccc` | ninguno |
| Editar / Guardar producto existente | MODIFICAR | `editarProducto` / `guardarProducto` | `.update` PUT `/pccc` | ninguno |
| Eliminar producto | MODIFICAR | `eliminarProducto` (:564) | `.delete` DELETE `/pccc/{id}` | ninguno |
Nota: «Seleccionar cuenta contable» (`abrirSelectorCuenta`) solo abre un buscador.

### 77 Datos Facturador (`datos-facturador.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo facturador / Guardar (nuevo) | REGISTRAR | `nuevoFacturador` / `guardarFacturador` (:304-305) | `FacturadorService.add` POST `/fcdr` | ninguno |
| Guardar facturador existente | MODIFICAR | `guardarFacturador` | `.update` PUT `/fcdr` | ninguno |
| Cargar firma electrónica | REGISTRAR (OTRA, ver nota) | `onArchivoFirmaSeleccionado` (:242 sube a `firmas/electronicas`) | subida de archivo; endpoint de subida no verificado | ninguno |
| Nuevo / Guardar establecimiento | REGISTRAR | `guardarEstablecimiento` (:411-412) | `EstablecimientoService.add` POST `/estb` | ninguno |
| Editar establecimiento | MODIFICAR | `editarEstablecimiento`/`guardarEstablecimiento` | `.update` PUT `/estb` | ninguno |
| Eliminar establecimiento | MODIFICAR | `eliminarEstablecimiento` (:445) | `.delete` DELETE `/estb/{id}` | ninguno |
| Nuevo / Guardar punto de emisión | REGISTRAR | `guardarPuntoEmision` (:551-552) | `PuntoEmisionService.add` POST `/ptem` | ninguno |
| Editar punto de emisión | MODIFICAR | `guardarPuntoEmision` | `.update` PUT `/ptem` | ninguno |
| Eliminar punto de emisión | MODIFICAR | `eliminarPuntoEmision` (:585) | `.delete` DELETE `/ptem/{id}` | ninguno |
| Nueva / Guardar numeración | REGISTRAR | `guardarNumeracion` (:693-694) | `NumeracionPuntoEmisionService.add` POST `/nxpe` | ninguno |
| Editar numeración | MODIFICAR | `guardarNumeracion` | `.update` PUT `/nxpe` | ninguno |
| Eliminar numeración | MODIFICAR | `eliminarNumeracion` (:727) | `.delete` DELETE `/nxpe/{id}` | ninguno |
Nota: la firma electrónica y la numeración (secuenciales) son datos sensibles para el SRI; la matriz no los distingue.

### 78 Datos SRI (`datos-sri.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo / Guardar listado (nuevo) | REGISTRAR | `guardarListado` (:180-181) | `ListadoSriService.add` POST `/lsri` | ninguno |
| Guardar listado existente | MODIFICAR | `guardarListado` | `.update` PUT `/lsri` | ninguno |
| Eliminar listado | MODIFICAR | `eliminarListado` (:216) | `.delete` DELETE `/lsri/{id}` | ninguno |
| Nuevo / Guardar detalle (nuevo) | REGISTRAR | `guardarDetalle` (:341-342) | `DetalleSriService.add` POST `/tsri` | ninguno |
| Editar detalle | MODIFICAR | `editarDetalle`/`guardarDetalle` | `.update` PUT `/tsri` | ninguno |
| Eliminar detalle | MODIFICAR | `eliminarDetalle` (:375) | `.delete` DELETE `/tsri/{id}` | ninguno |

### 79 Registrar Cobro (`registrar-cobro.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Confirmar cobro | REGISTRAR | `confirmar` (:180) | `AplicacionPagoCxcService.cobroTransferencia` POST `/aplc/cobroTransferencia` | ninguno (la pantalla se protege solo desde el menú o desde quien navega a ella) |
No hay acción de modificar, anular ni autorizar en esta pantalla (la anulación está en Consulta de Cobros, fila 81).

### 80 Cruce de Anticipo (`cruce-anticipo-cliente.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Confirmar cruce | REGISTRAR | `confirmar` (:260) | `AplicacionPagoCxcService.cruzarAnticipos` POST `/aplc/anticipos` | ninguno |
Existe también `cruzarAnticipo` (un solo anticipo) POST `/aplc/anticipo`, usado por otras pantallas, no por esta (no verificado quién lo llama).

### 82 Facturas (`facturas-ingreso.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Generar Factura | REGISTRAR (ver nota) | `generaFactura` (:732 llama `procesarCompleta`) | `FacturaEmitirService.procesarCompleta` POST `/fctr/procesarCompleta` | ninguno |
| Nueva Factura / Agregar detalle / quitar línea | OTRA (solo estado local de la pantalla, no llaman al backend) | `nueva`, `addProducto`, `eliminaDetalle` | ninguno | ninguno |
Nota (verificado en backend para NC: `NotaCreditoRest.java:122-134`; para las demás es la misma forma de respuesta en el cliente): «procesarCompleta» graba el documento, lo envía y autoriza ante el SRI y genera el asiento contable en una sola llamada; la pantalla no tiene «guardar borrador», ni editar un documento ya emitido (tras emitir, `deshabilitado = true`). Los métodos `grabarFactura`, `add`, `update` del servicio existen pero la pantalla no los llama.

### 83 Notas de Crédito (`notas-credito.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Emitir nota de crédito | REGISTRAR y AUTORIZAR en un solo paso (ver D5) | `generaNotaCredito` (:326; llama `procesarCompleta` :402) | `NotaCreditoEmitirService.procesarCompleta` POST `/ntcr/procesarCompleta` | ninguno |
| Nueva / agregar detalle / quitar | OTRA (estado local) | `nueva`, `addProducto` | ninguno | ninguno |
La respuesta trae `idAsiento`/`asiento` (`notas-credito.component.ts:~415`), es decir, la misma llamada contabiliza. Reintentar autorización, anular, contabilizar y reenviar mail de una NC NO están en esta pantalla: están en Documentos Electrónicos (fila 87, `consulta-documentos-electronicos.component.ts:390-491,662`).

### 84 Notas de Débito (`notas-debito.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Emitir nota de débito | REGISTRAR y AUTORIZAR en un solo paso (ver D5) | `generaNotaDebito` (:338 llama `procesarCompleta`) | `NotaDebitoEmitirService.procesarCompleta` POST `/ntdb/procesarCompleta` | ninguno |
| Nueva / agregar detalle / quitar | OTRA (estado local) | `nueva`, `addProducto` | ninguno | ninguno |
Mismo comentario que NC: las demás operaciones del documento viven en Documentos Electrónicos.

### 85 Liquidación en Compras (`liquidaciones.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Guardar / emitir liquidación | REGISTRAR y AUTORIZAR en un solo paso | `guardar` (:664; `procesarCompleta` :772) | `LiquidacionEmitirService.procesarCompleta` POST `/lqcs/procesarCompleta` | ninguno |
| Cargar documento del listado | OTRA (solo lectura / carga en pantalla) | `cargarDocumento` (:517) | `getById` GET `/lqcs/getId/{id}` | ninguno |
| Eliminar (sin número asignado) | MODIFICAR | `eliminar` (:846; delete :867) | `.delete` DELETE `/lqcs/{id}` | ninguno |
| Reintentar autorización | AUTORIZAR | `reintentarAutorizacion` (:907) | `.reintentarAutorizacion` POST `/lqcs/reintentarAutorizacion/{id}` | ninguno |
| Consultar estado SRI | OTRA (consulta y actualiza el estado local del documento desde el SRI) | `consultarEstadoSri` | `.consultarYActualizarEstado` GET `/lqcs/consultarYActualizarEstado/{id}` | ninguno |
| Reenviar email | OTRA | `reenviarEmail` (:933) | `.reenviarEmail` POST `/lqcs/reenviarEmail` | ninguno |
| Crear documento CXP | REGISTRAR | `crearDocumentoCxp` (:953) | `.crearDocumentoCxp` POST `/lqcs/crearDocumentoCxp/{id}` | ninguno |
| Anular | MODIFICAR | `anularLiquidacion` (:972; anular :1002) | `.anular` POST `/lqcs/anular` | `CXC_ANULAR_DOCUMENTO_DE_COMPRA` = 1384 |
| Emitir retención | OTRA (navega a la pantalla de Retenciones con datos precargados) | `emitirRetencion` (:1087) | ninguno (solo `router.navigate`) | `CXC_RETENCIONES` = 1385 |
Existe `contabilizar` POST `/lqcs/contabilizar/{id}` en el servicio, llamado solo desde Documentos Electrónicos, no desde esta pantalla.

### 86 Retenciones (`retencionesv2.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Emitir Retención | REGISTRAR y AUTORIZAR en un solo paso | `generaRetencionV2` (:500 `procesarCompleta`) | `RetencionV2EmitirService.procesarCompleta` POST `/rtv2/procesarCompleta` | ninguno |
| Reenviar al SRI (visible solo con documento en estado 3, 4 o 6) | AUTORIZAR | `reenviarAlSri` (:625; `puedeReenviarSRI` :620) | `.reenviarSRI` POST `/rtv2/reenviarSRI/{idRetencion}` | ninguno |
| Nueva / agregar línea / quitar | OTRA (estado local) | `nueva`, `addDetalle` | ninguno | ninguno |
Anular, reintentar autorización, reenviar mail y contabilizar de retenciones están en Documentos Electrónicos, no aquí.

### 88 Financiar Factura (`financiar-factura.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Generar plan de cuotas | OTRA (cálculo local; no se vio llamada HTTP en el método; no verificado al 100%) | `generarPlan` | ninguno | ninguno |
| Aplicar ajuste final | OTRA (cálculo local) | `aplicarAjusteFinal` | ninguno | ninguno |
| Guardar financiación | REGISTRAR (reemplaza la forma de pago de la factura: ver D6) | `guardarFinanciacion` (:216) | `FacturaEmitirService.guardarFormaPagoFactura` POST `/fctr/guardarFormaPagoFactura` | ninguno |
Carga la lista de facturas con `FacturaEmitirService.selectByCriteria` POST `/fctr/selectByCriteria/` (:126, solo lectura).

### 90 ATS y Cuadre 103/104 (`ats.component.ts`)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Generar ATS | REGISTRAR (genera el archivo; si el backend lo persiste, no verificado) | `generarAts` (:137) | `AtsService.generar` POST `/ats/generar` | ninguno |
| Ver detalle | OTRA (navega a Detalle del ATS, fila 91) | `verDetalle` (:178) | `AtsService.detalle` POST `/ats/detalle` (en la otra pantalla) | ninguno |
| Consultar cuadres 103/104 | solo lectura (no se lista como acción) | `consultarCuadres` | `CuadreSriService` GET `/cuadresri/104/{idFacturador}` y `/cuadresri/103/{idFacturador}` | ninguno |
| Descargar ZIP | solo lectura (no se lista) | `descargarZip` | ninguno | ninguno |

## C. ÍTEM 3 — Nodos hijos propuestos

Solo nombres; sin ids. Lectura: C = nodo de la pantalla; R = REGISTRAR; M = REGISTRAR+MODIFICAR; A = AUTORIZAR.

| Padre (constante) | Nodo propuesto | Acciones que cubre (sección B) | Columnas que lo tendrían |
|---|---|---|---|
| `CXC_GRUPOS_DE_PRODUCTOS` | AGREGAR/EDITAR GRUPO Y PRODUCTO | Guardar/eliminar grupo y producto (nuevo, existente, eliminar) | F3 (única con M). Si se prefiere separar REGISTRAR de MODIFICAR bastan 2 nodos, pero solo F3 los usa, por lo que uno basta. |
| `CXC_DATOS_FACTURADOR` | AGREGAR/EDITAR FACTURADOR | Guardar facturador y cargar firma | F3 |
| `CXC_DATOS_FACTURADOR` | AGREGAR/EDITAR ESTABLECIMIENTO Y PUNTO DE EMISION | Guardar/eliminar establecimiento y punto de emisión | F3 |
| `CXC_DATOS_FACTURADOR` | AGREGAR/EDITAR NUMERACION | Guardar/eliminar numeración | F3 (propuesta separada solo si el negocio quiere tratar secuenciales distinto; la matriz no lo pide: ver D4) |
| `CXC_DATOS_SRI` | AGREGAR/EDITAR LISTADO Y DETALLE SRI | Guardar/eliminar listado y detalle | F3 |
| `CXC_REGISTRAR_COBRO` | CONFIRMAR COBRO | Confirmar cobro | F1, F2, F3 |
| `CXC_CRUCE_DE_ANTICIPO` | CONFIRMAR CRUCE DE ANTICIPO | Confirmar cruce | F1, F2, F3 |
| `CXC_FACTURAS` | EMITIR FACTURA | Generar Factura | F1, F2, F3 |
| `CXC_NOTAS_DE_CREDITO` | EMITIR NOTA DE CREDITO | Emitir NC (graba + SRI + asiento) | F1, F2, F3 |
| `CXC_NOTAS_DE_DEBITO` | EMITIR NOTA DE DEBITO | Emitir ND | F1, F2, F3 |
| `CXC_LIQUIDACION_EN_COMPRAS` | EMITIR LIQUIDACION | Guardar/emitir, crear documento CXP | F1, F2, F3 |
| `CXC_LIQUIDACION_EN_COMPRAS` | ELIMINAR LIQUIDACION | Eliminar (sin número) | F2, F3 |
| `CXC_LIQUIDACION_EN_COMPRAS` | `CXC_ANULAR_DOCUMENTO_DE_COMPRA` (YA EXISTE, 1384; reutilizar) | Anular | F2, F3 |
| `CXC_LIQUIDACION_EN_COMPRAS` | REINTENTAR AUTORIZACION | Reintentar autorización | F3 (A) |
| `CXC_RETENCIONES` | EMITIR RETENCION | Emitir Retención | F1, F2, F3 |
| `CXC_RETENCIONES` | REENVIAR RETENCION AL SRI | Reenviar al SRI | F3 si se la considera AUTORIZAR; si es M, F2 y F3 (D7) |
| `CXC_FINANCIAR_FACTURA` | GUARDAR FINANCIACION | Guardar financiación | F1, F2, F3, F4 según D6 |
| `CXC_ATS_Y_CUADRE_103_104` | GENERAR ATS | Generar ATS | F1, F2, F3 |

Notas de la sección C:
- 83, 84: la columna A de F3 NO se puede separar en un nodo AUTORIZAR distinto de EMITIR porque la pantalla tiene un único botón que registra y autoriza (D5). Hoy un nodo EMITIR cubre R y A a la vez.
- 91, 92, 93 son uniformes (C/C/C/C) y no necesitan nodos hijos; pero ver D8 sobre nodos compartidos.
- Las filas con C en todas las columnas para pantallas con acciones sin nodo (81, 87) NO se proponen aquí por quedar fuera de la regla de la sección B; ver D1 y D2.

## D. ÍTEM 4 — Dudas de la matriz

- D1 (fila 81, C/C/C/C): la pantalla contiene «Anular cobro» (`consulta-cobros.component.ts:244-262`, `AplicacionPagoCxcService.revertir`, POST `/aplc/revertir/{id}`), una acción MODIFICAR que reversa asiento y movimiento bancario, y «Nuevo cobro» (:196). Con todos en C ninguna columna tendría anular; hoy lo valida el nodo `CXC_MOTIVO` (1376).
- D2 (fila 87, C/C/C/C): la pantalla tiene acciones de autorizar/modificar: reintentar autorización (`consulta-documentos-electronicos.component.ts:390-394`), reenviar mail (:404-423), anular (:487-491, con nodo 1388), actualizar estado (nodo 1389), reenviar al SRI (:574), contabilizar (:662-666), consulta al SRI (nodo 1390). Reintentar autorización, reenviar mail, reenviar SRI y contabilizar no validan ningún permiso hoy (solo 3 de las acciones lo hacen: líneas 472, 519, 707).
- D3 (fila 76, 77, 78, C/M/C/C): sin duda sobre R vs M (nadie tiene R solo), pero hay acciones de ELIMINAR (MODIFICAR) en las tres pantallas; confirmar que eliminar entra en M.
- D4 (fila 77): la pantalla agrupa firma electrónica, establecimientos, puntos de emisión y numeraciones (secuenciales de comprobantes fiscales) bajo un solo nivel M; no se ve que la matriz distinga.
- D5 (filas 83, 84, 85; F3 = A): en NC, ND y Liquidación el único botón de emisión («Emitir»/«Guardar») llama `procesarCompleta`, que graba, autoriza ante el SRI y contabiliza en una sola llamada (`NotaCreditoRest.java:122-134`; `liquidaciones.component.ts:665-666` comenta «esta pantalla solo emite»). No existe una acción separada «autorizar» ni «guardar borrador» en la pantalla. Quien tiene R (F1, F2) hoy dispararía también la autorización al SRI. Las acciones de autorización posteriores están en otro lugar: reintentar autorización en Liquidación (:907) y en Documentos Electrónicos (fila 87, uniforme C). Conclusión del código: «autorizar» = enviar al SRI y contabilizar está fusionado con «registrar»; no hay un punto donde A difiera de R salvo en reintentar autorización de Liquidación. Además F2 = R en 83/84 y M en 85: en 83 y 84 no hay acciones de modificar (después de emitir, la pantalla queda `deshabilitado`), y en 85 la M de F2 se apoya en eliminar sin número y anular.
- D6 (fila 88, A/M/M/R): la pantalla no tiene aprobación, cierre ni confirmación aparte; solo `guardarFinanciacion` -> POST `/fctr/guardarFormaPagoFactura` (`financiar-factura.component.ts:216`). «A» en F4 no tiene acción que lo distinga de M; tampoco R (F1) se distingue de M, ya que hay un único botón guardar. En el código solo se vio guardar sobre facturas ya emitidas (lista por `selectByCriteria`); no se vio una acción de modificar o eliminar un plan ya guardado.
- D7 (fila 86; F3/F2 = M, F1 = R): no hay acción de modificar en la pantalla; solo «Emitir Retención» y «Reenviar al SRI» (autorizar). R y M son indistinguibles salvo que se tome «Reenviar al SRI» como M. Aclaración de alcance: «Retenciones» de CXC es emisión de retenciones sobre documentos de compra (Liquidación) (`liquidaciones.component.ts:1087-1110` navega ahí). Las rutas `emitir/retenciones` y `emitir/retenciones-v2` apuntan al mismo componente; el componente v1 no se usa.
- D8 (filas 79, 80; F3 y F2 = M o R): son pantallas solo de registro (`confirmar`, un botón); no hay acción de modificar; M y R no se distinguen. Fila 82: F2 y F3 = M pero la pantalla solo emite (sin editar un documento emitido). Fila 90: M en F3 y F2 sin acción de modificar (solo generar ATS y consultar cuadres).
- D9 (fila 90): la matriz dice «ATS y Cuadre 103/104» con M/M/R, pero la pantalla solo tiene una acción de generación (REGISTRAR) y consultas de cuadre (solo lectura); M no tiene acciones.
- D10 (fila 91): el menú usa para «Detalle del ATS» el mismo nodo de la fila 90 (`menucuentasxcobrar.component.ts:146`), por lo que no puede tener nivel distinto al de la 90. Hoy coincide (C en las 4 columnas en la fila 91 frente a C/M/M/R en 90; un nodo no puede dar C a F2 en una y M en la otra: el menú abre ambas con el mismo permiso).
- D11 (filas 92 y 93): comparten el nodo padre `CXC_REPORTES` (1396) y los componentes con CXP; no tienen nodo propio. Para CXP la fila 74 (Documentos x proveedor) usa el mismo componente con `CXP_REPORTES`. Si la matriz quisiera un permiso distinto para cada lado, el componente no verifica nada por sí mismo.
- D12 (filas 82-86): Emitir tiene nodos en el árbol para anular (`CXC_ANULAR_DOCUMENTO_DE_COMPRA` bajo Liquidación) pero NC, ND, Facturas y Retenciones no ofrecen anular desde su pantalla; anular un documento de esos tipos solo es posible desde Documentos Electrónicos (fila 87) o Consulta de Facturas (fuera de menú).


---

# CRD (Créditos) — filas de la matriz 94 a 150

Alcance: `src/app/modules/crd/` y rutas `menucreditos` en `src/app/app.routes.ts` (líneas 1196-1486). Menú: `modules/crd/menucreditos/menucreditos.component.ts`. Todas las rutas hijas de `menucreditos` llevan `authGuard`/`authChildGuard` (solo sesión). Constantes = `Permisos.*` de `shared/model/permisos.ts` (CRD ids 1399-1491 y 1561).

Hechos transversales verificados:
- Ninguna de las pantallas de las filas 94-150 llama a `ejecutarSiPermitido`/`verificar` AL ENTRAR (grep sobre `modules/crd`). Lo que sí hay son verificaciones en ACCIONES de navegación hacia pantallas hijas (se anotan en la columna "Componente verifica").
- El menú de Solicitudes y Desembolsos NO tiene nodos propios: reutiliza los de Préstamos (1438 Ingreso, 1439 Consulta, 1441 Dash) (comentarios en `menucreditos.component.ts` líneas ~219-222 y ~265).
- «Niveles de Aprobación», «Documentos por monto», «Aprobación desembolsos» y «Pruebas Security Data» usan todos `CRD_PARAMETRIZACION` = 1404 (el nodo del grupo).
- «Bandas de Cartera», «Calificación de Riesgo», «Parámetros de CRD» y «Cuentas por Aporte» se agregan al menú solo para el usuario 1 (constructor, líneas ~507-527) y además sus rutas llevan `usuarioUnoGuard`; NO tienen fila en el rango 94-150 de la matriz (el rango salta de «Info. General Fondo» a «Tipos»... sin ellas). «Documentos por monto» (ruta `documentos-por-monto`) tampoco tiene fila.

## Sección A — Ítem 1: mapeo

Columna "Menú verifica": SÍ = el `NavItem` tiene `idPermiso` (el clic en la hoja llama `ejecutarSiPermitido`); NO = sin `idPermiso` (nunca bloquea). "Comp." = ¿el componente verifica al entrar / en acciones?

| N | Opción | Componente (desde src/app) | Ruta (menucreditos/…) | Constante = id | Menú | Comp. | F4/F3/F2/F1 | Nota |
|---|---|---|---|---|---|---|---|---|
| 94 | Créditos > Históricos > DELTA21 | modules/crd/forms/historicos/exters/exters.component.ts | `extr` | CRD_DELTA21 = 1401 | SÍ | No / No | C/C/C/C | Nombre de menú «DELTA21», componente «Exters». |
| 95 | Históricos > Aportes Por Revisar | modules/crd/forms/historicos/aportes-por-revisar/aportes-por-revisar.component.ts | `aportes-revisar` | CRD_APORTES_POR_REVISAR = 1402 | SÍ | No / No | C/C/C/C | |
| 96 | Históricos > Partícipes Inicial | modules/crd/forms/historicos/base-inicial-participes/base-inicial-participes.component.ts | `participe-inicial` | CRD_PARTICIPES_INICIAL = 1403 | SÍ | No al entrar. En acción: al ir al Dash del partícipe verifica CRD_DASH_DEL_PARTICIPE (:199) | C/C/C/C | |
| 97 | Parametrización > Info. General Fondo | modules/crd/forms/parametrizacion/informacion-general-fondo/informacion-general-fondo.component.ts | `informacion-general-fondo` (authGuard) | CRD_INFORMACION_GENERAL_DEL_FONDO = 1405 | SÍ | No / No | SA/SA/SA/SA | |
| 98 | Parametrización > Tipos | modules/crd/forms/parametrizacion/tipos-crd/tipos-crd.component.ts | `tiposCrd` (canDeactivate) | CRD_TIPOS = 1406 | SÍ | No / No | SA×4 | |
| 99 | Parametrización > Estados | modules/crd/forms/parametrizacion/estados-crd/estados-crd.component.ts | `estadosCrd` | CRD_ESTADOS = 1407 | SÍ | No / No | SA×4 | |
| 100 | Parametrización > Listados | modules/crd/forms/parametrizacion/listados-crd/listados-crd.component.ts | `listadosCrd` | CRD_LISTADOS = 1408 | SÍ | No al entrar. En acción: verifica CRD_PROCESOS_VARIOS = 1409 (:451) | SA×4 | |
| 101 | Parametrización > Cierre de Cartera | modules/crd/forms/cierre-cartera/cierre-cartera.component.ts | `cierre-cartera` (authGuard) | CRD_CIERRE_DE_CARTERA = 1412 | SÍ | No al entrar. En acción: «Reabrir» verifica CRD_REABRIR_CARTERA = 1561 (:467) | SA×4 | El nodo hijo 1561 ya existe. |
| 102 | Parametrización > Niveles de Aprobación | modules/crd/forms/parametrizacion/niveles-aprobacion/niveles-aprobacion.component.ts | `niveles-aprobacion` (authGuard) | CRD_PARAMETRIZACION = 1404 (reusa el del grupo, sin nodo propio) | SÍ (con 1404) | No / No | SA×4 | Comentario del menú: «Reusa el permiso de Parametrización hasta que exista uno propio». |
| 103 | Parametrización > Aprobación desembolsos | modules/crd/forms/desembolsos/parametrizacion/niveles-desembolso.component.ts | `desembolso-niveles` (authGuard) | CRD_PARAMETRIZACION = 1404 (SIN NODO propio) | SÍ (con 1404) | No / No | SA×4 | Existe en menú (Parametrización) y ruta. |
| 104 | Parametrización > Pruebas Security Data | modules/crd/forms/parametrizacion/pruebas-security-data/pruebas-security-data.component.ts | `pruebas-security-data` (authGuard) | CRD_PARAMETRIZACION = 1404 (SIN NODO propio) | SÍ (con 1404) | No / No | SA×4 | |
| 105 | Partícipes > Administrar | modules/crd/forms/entidad-participe/participe-info/participe-info.component.ts | `participe-info` | CRD_ADMINISTRAR = 1416 | SÍ | No / No | SA×4 | |
| 106 | Partícipes > Consulta | modules/crd/forms/entidad-participe/entidad-consulta/entidad-consulta.component.ts | `entidad-consulta` | CRD_CONSULTA = 1417 | SÍ | No al entrar. En acciones verifica CRD_EDICION_DE_PARTICIPE 1421 (:717), CRD_INFORMACION_DEL_PARTICIPE 1422 (:734), CRD_DASH_DEL_PARTICIPE 1424 (:753), CRD_AUDITORIA 1418 (:907,987,1009,1031,1063) | C/C/C/C | |
| 107 | Partícipes > Listado General | modules/crd/forms/entidad-participe/navegacion-cascada/navegacion-cascada.component.ts | `navegacion-cascada` | CRD_LISTADO_GENERAL = 1419 | SÍ | No / No | C×4 | |
| 108 | Partícipes > Consolidado | modules/crd/forms/entidad-participe/consolidado/consolidado.component.ts | `consolidado` | CRD_CONSOLIDADO = 1420 | SÍ | No / No | C×4 | |
| 109 | Partícipes > Jubilados – Jubilar Partícipe | modules/crd/forms/entidad-participe/jubilados/jubilar-participe/jubilar-participe.component.ts | `jubilar-participe` | CRD_JUBILAR_PARTICIPE = 1430 | SÍ | No / No | C×4 | Pantalla de ESCRITURA con matriz C (ver D). |
| 110 | Partícipes > Jubilados – Pago Jubilados | modules/crd/forms/entidad-participe/jubilados/proceso-pago-jubilados/proceso-pago-jubilados.component.ts | `jubilados` | CRD_PAGO_JUBILADOS = 1431 | SÍ | No al entrar. En acción: ver Dash verifica CRD_DASH_DEL_PARTICIPE (:853) | C×4 | Pantalla de ESCRITURA con matriz C (ver D). La ruta se llama `jubilados`, el menú «Pago Jubilados». |
| 111 | Contratos > Ingreso | modules/crd/forms/contrato/contrato-edit/contrato-edit.component.ts | `contrato-edit`, `contrato-edit/:id` (authGuard, canDeactivate) | CRD_INGRESO = 1433 | SÍ | No al entrar. En acción: verifica CRD_INFORMACION_DEL_PARTICIPE (:326) | SA×4 | CRD_INGRESO también lo verifican contrato-consulta (:409,417) y contrato-dash (:325) al editar/crear. |
| 112 | Contratos > Administrar | modules/crd/forms/contrato/contrato-consulta/contrato-consulta.component.ts | `contrato-consulta` (authGuard) | CRD_CONTRATOS_ADMINISTRAR = 1434 | SÍ | No al entrar; Editar/Nuevo verifican CRD_INGRESO | SA×4 | El menú dice «Administrar», el componente «consulta». |
| 113 | Contratos > Dash | modules/crd/forms/contrato/contrato-dash/contrato-dash.component.ts | `contrato-dash` (authGuard) | CRD_DASH = 1435 | SÍ | No al entrar; «Ver aportes» verifica CRD_APORTES_DASH 1436 (:317), editar verifica CRD_INGRESO (:325) | SA×4 | `aportes-dash` es hijo (CRD_APORTES_DASH). |
| 114 | Solicitudes > Ingreso | modules/crd/forms/solicitudes/solicitud-edit/solicitud-edit.component.ts | `solicitud-edit`, `solicitud-edit/:id` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_INGRESO = 1438 | SÍ (con 1438) | No / No | SA×4 | Existe (menú grupo «Solicitudes», idPermiso del grupo = CRD_PRESTAMOS 1437). Con `saa.crd.solicitudesSeparadas` apagada la pantalla muestra aviso (comentario del menú). |
| 115 | Solicitudes > Aprobación | modules/crd/forms/solicitudes/solicitud-bandeja/solicitud-bandeja.component.ts | `solicitud-bandeja` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_INGRESO = 1438 | SÍ (con 1438) | No / No | SA×4 | Menú «Aprobación», ruta/componente «bandeja». |
| 116 | Solicitudes > Comité | modules/crd/forms/solicitudes/solicitud-comite/solicitud-comite.component.ts | `solicitud-comite`, `solicitud-comite/:id` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | SA×4 | |
| 117 | Solicitudes > Sesiones de comité | modules/crd/forms/solicitudes/sesion-comite/sesion-comite.component.ts | `sesion-comite` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | SA×4 | |
| 118 | Solicitudes > Consulta | modules/crd/forms/solicitudes/solicitud-consulta/solicitud-consulta.component.ts | `solicitud-consulta` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | SA×4 | |
| 119 | Solicitudes > Dash | modules/crd/forms/solicitudes/solicitud-dashboard/solicitud-dashboard.component.ts | `solicitud-dash` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_DASH = 1441 | SÍ (con 1441) | No / No | SA×4 | |
| 120 | Desembolsos > Por desembolsar | modules/crd/forms/desembolsos/por-desembolsar/por-desembolsar.component.ts | `por-desembolsar` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_INGRESO = 1438 | SÍ (con 1438) | No / No | SA×4 | |
| 121 | Desembolsos > Sin pagaré | modules/crd/forms/desembolsos/sin-pagare/sin-pagare.component.ts | `desembolso-sin-pagare` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | SA×4 | |
| 122 | Desembolsos > Observados | modules/crd/forms/desembolsos/observados/observados.component.ts | `desembolso-observados` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | SA×4 | |
| 123 | Desembolsos > Desembolsos | modules/crd/forms/desembolsos/desembolsos/desembolsos.component.ts | `desembolsos` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | SA×4 | |
| 124 | Desembolsos > Resumen | modules/crd/forms/desembolsos/resumen/resumen-desembolsos.component.ts | `desembolso-resumen` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_DASH = 1441 | SÍ (con 1441) | No / No | SA×4 | |
| 125 | Préstamos > Ingreso | modules/crd/forms/prestamo/prestamo-edit/prestamo-edit.component.ts | `prestamo-edit` (authGuard, canDeactivate) | CRD_PRESTAMOS_INGRESO = 1438 | SÍ | No / No | SA×4 | Otros componentes verifican 1438 al navegar a prestamo-edit (prestamo-consulta.component.ts:1019,1029,1056). |
| 126 | Préstamos > Consulta | modules/crd/forms/prestamo/prestamo-consulta/prestamo-consulta.component.ts | `prestamo-consulta` (authGuard) | CRD_PRESTAMOS_CONSULTA = 1439 | SÍ | No al entrar; Detalle verifica CRD_DETALLE_DEL_PRESTAMO 1440 (:997) | SA×4 | El nodo 1439 lo comparten 114-124 (Solicitudes/Desembolsos) y la fila 131 (ver D). |
| 127 | Préstamos > CxC herederos | modules/crd/forms/cuentas-herederos/cuentas-herederos.component.ts | `cuentas-herederos` (authGuard) | SIN NODO propio; menú usa CRD_AUDITORIA = 1418 (nodo de Partícipes > Consulta > Auditoría) | SÍ (con 1418) | No al entrar; las acciones (pago/compensación/castigo) verifican CRD_AUDITORIA (:281) | SA×4 | El nodo que usa pertenece a otra rama (fila 106 es C×4). Ver D. |
| 128 | Préstamos > Dash | modules/crd/forms/prestamo/prestamo-dash/prestamo-dash.component.ts | `prestamo-dash` (authGuard) | CRD_PRESTAMOS_DASH = 1441 | SÍ | No al entrar; ir a Consulta verifica 1439 (:1033) | SA×4 | |
| 129 | Préstamos > Consulta Cuotas | modules/crd/forms/prestamo/cuota-consulta/cuota-consulta.component.ts | `cuota-consulta` (authGuard) | CRD_CONSULTA_CUOTAS = 1442 | SÍ | No al entrar; detalle verifica CRD_CONSULTA_CUOTAS_DETALLE_DEL_PRESTAMO 1443 (:375) | SA×4 | |
| 130 | Préstamos > Reporte Valores Insolutos | modules/crd/forms/prestamo/repote-valores-insolutos/repote-valores-insolutos.component.ts | `repote-valores-insolutos` (authGuard) | CRD_REPORTE_VALORES_INSOLUTOS = 1444 | SÍ | No / No | C/C/SA/SA | Typo «Repote» en menú, ruta y archivo. Solo lectura + exportar. |
| 131 | Préstamos > Préstamos Cancelados | modules/crd/forms/prestamo/reporte-prestamos-cancelados/reporte-prestamos-cancelados.component.ts (+ detalle-prestamo-cancelado-dialog.component.ts) | `reporte-prestamos-cancelados` (authGuard) | SIN NODO propio; menú usa CRD_PRESTAMOS_CONSULTA = 1439 | SÍ (con 1439) | No / No | C/C/SA/SA | Solo lectura (filtros, PDF, CSV, ver detalle). Comparte nodo con fila 126 (SA×4). Ver D. |
| 132 | Préstamos > Seguros | modules/crd/forms/polizas-seguro/polizas-seguro.component.ts (+ dialogs/) | `polizas-seguro` | SIN NODO | NO (sin `idPermiso`; comentario: el nodo no existe todavía) | No / No | C/C/SA/SA | Reemplaza a «Asignación de Seguros» (retirada del menú; su nodo CRD_ASIGNACION_DE_SEGUROS 1445 y CRD_ASIGNAR_SEGURO 1446 siguen en el árbol, componente `forms/asignacion-seguros` conservado). Escribe (ver B). |
| 133 | Cobros > Archivos Petro – Carga Aportes | modules/crd/forms/archivos-petro/carga/carga-aporte-back/carga-aporte-back.component.ts | `archivos-petro/carga/carga-aportes-back` (canDeactivate) | CRD_CARGA_APORTES = 1450 | SÍ | No al entrar; tras validar navega al detalle verificando CRD_DETALLE_DE_CARGA 1452 (:573) | C/C/SA/SA | Existen además rutas `archivos-petro/carga/carga-aportes` y `carga-aportes`/`carga-aportes-back` (otro componente `carga-aportes.component.ts`, versión previa) alcanzables por URL fuera del menú. Escribe (ver B). |
| 134 | Cobros > Archivos Petro – Consulta Carga | modules/crd/forms/archivos-petro/carga/consulta-archivos-petro/consulta-archivos-petro.component.ts | `archivos-petro/carga/consulta` | CRD_CONSULTA_CARGA = 1451 | SÍ | No al entrar; «Ver detalle» verifica 1452 (:267), «Ver por Partícipe» verifica CRD_AFECTACION_POR_PARTICIPE 1457 (:282) | C/C/SA/SA | Botón «Procesar» sin verificación (ver B). |
| 135 | Cobros > Archivos Petro – Generar Archivo | modules/crd/forms/archivos-petro/generar/generar-archivo-petro/generar-archivo-petro.component.ts | `archivos-petro/generar/proceso` | CRD_GENERAR_ARCHIVO = 1461 | SÍ | No al entrar; tras generar navega al detalle verificando CRD_DETALLE_DE_GENERACION 1463 (:247) | C/C/SA/SA | Escribe (ver B). |
| 136 | Cobros > Archivos Petro – Consulta Generación | modules/crd/forms/archivos-petro/generar/consulta-generacion-archivo/consulta-generacion-archivo.component.ts | `archivos-petro/generar/consulta` | CRD_CONSULTA_GENERACION = 1462 | SÍ | No al entrar; «Ver detalle» verifica 1463 (:290) | C/C/SA/SA | Tiene «Eliminar» sin verificación (ver B). |
| 137 | Cobros > Cruce de Valores | modules/crd/forms/cruce-de-valores/cruce-de-valores.component.ts | `cruce-de-valores` | CRD_CRUCE_DE_VALORES = 1466 | SÍ | No al entrar; en acciones verifica CRD_PAGO_DE_PRESTAMO 1467 (:1144), CRD_ABONO_A_CAPITAL 1470 (:1162), CRD_PRECANCELACION 1472 (:1180). «Confirmar cruce» NO verifica | C/C/SA/SA | Escribe (ver B). |
| 138 | Cobros > Devolución de Aportes | modules/crd/forms/devolucion-aportes/devolucion-aportes.component.ts (+ 6 diálogos en la misma carpeta) | `devolucion-aportes` | CRD_DEVOLUCION_DE_APORTES = 1476 | SÍ | No / No (el nodo 1476 lo verifica contrato/aportes-dash.component.ts:208 al navegar hacia esta pantalla) | C/C/SA/SA | Escribe (ver B). |
| 139 | Cobros > Valores de Seguro | modules/crd/forms/recepcion-valores-seguro/recepcion-valores-seguro.component.ts | `recepcion-valores-seguro` (authGuard) | SIN NODO | NO (sin `idPermiso`) | No / No | C/C/SA/SA | Menú «Valores de Seguro», componente «recepción valores seguro». Escribe (ver B). |
| 140 | Cobros > Cobros Personales | modules/crd/forms/cobros-personales/cobros-personales.component.ts | `cobros-personales` | CRD_COBROS_PERSONALES = 1477 | SÍ | No al entrar; verifica CRD_COBROS_PERSONALES_PAGO_DE_PRESTAMO 1478 (:2194), _ABONO_A_CAPITAL 1479 (:2214), _PRECANCELACION 1480 (:2234). «Confirmar pago» NO verifica | C/C/SA/SA | Escribe (ver B). Archivo de ~2200+ líneas. |
| 141 | Cobros > Bandeja de Contabilidad | modules/crd/forms/cobros/bandeja-contabilidad/bandeja-contabilidad.component.ts | `bandeja-contabilidad` | CRD_BANDEJA_DE_CONTABILIDAD = 1483 | SÍ | No / No | C/M/C/C | Agrupa cuatro tipos de pendientes (cobros, recepciones de seguro, movimientos de cuentas de herederos, registros de fallecimiento). Ver B. |
| 142 | Cobros > Auditoría de Bandas | modules/crd/forms/auditoria-bandas/auditoria-bandas.component.ts | `auditoria-bandas` | CRD_AUDITORIA_DE_BANDAS = 1484 | SÍ | No / No | C/M/C/C | Una sola acción que escribe (Recalcular distribución). Ver B. |
| 143 | Cobros > Proceso de Crédito | modules/crd/forms/cobros/proceso-credito/proceso-credito.component.ts | `proceso-credito` | CRD_PROCESO_DE_CREDITO = 1485 | SÍ | No / No | C/C/SA/SA | Escribe (ver B). |
| 144 | Cobros > Consulta de Cobros | modules/crd/forms/cobros/consulta-cobros/consulta-cobros.component.ts | `consulta-cobros` | CRD_CONSULTA_DE_COBROS = 1486 | SÍ | No / No | C×4 | Tiene botón «Reversar» (escritura). Ver D. |
| 145 | Cobros > Seguimiento de Cobros | modules/crd/forms/cobros/seguimiento-cobros/seguimiento-cobros.component.ts | `seguimiento-cobros` | CRD_SEGUIMIENTO_DE_COBROS = 1487 | SÍ | No / No | C×4 | Solo lectura/CSV (botones: mes anterior/siguiente, actualizar, filtros, exportar CSV). |
| 146 | Cobros > Condonación de Valores | modules/crd/forms/acuerdos/acuerdo-condonacion/acuerdo-condonacion.component.ts | `acuerdo-condonacion` | CRD_CONDONACION_DE_VALORES = 1488 | SÍ | No / No | C/C/SA/SA | Escribe (ver B). |
| 147 | Cobros > Plazo Vencido | modules/crd/forms/plazo-vencido/plazo-vencido.component.ts | `plazo-vencido` | SIN NODO | NO (sin `idPermiso`; D24) | No / No | C/C/SA/SA | Escribe (ver B). |
| 148 | Cobros > Acceso App Móvil | modules/crd/forms/acceso-app-movil/acceso-app-movil.component.ts | `acceso-app-movil` | SIN NODO | NO (sin `idPermiso`) | No / No (no revisado el contenido) | SA×4 | El menú NO le asigna idPermiso. |
| 149 | Simuladores > Crédito Nuevo | modules/crd/forms/simulador-credito/simulador-credito.component.ts | `simulador-credito` | CRD_CREDITO_NUEVO = 1490 | SÍ | No / No | SA×4 | |
| 150 | Simuladores > Préstamo Existente | modules/crd/forms/simulador-prestamo/simulador-prestamo.component.ts | `simulador-prestamo` | CRD_PRESTAMO_EXISTENTE = 1491 | SÍ | No / No | SA×4 | |

Búsquedas hechas para filas dudosas (grep «comité», «desembolso», «herederos», «sesion», «solicitud» sobre `menucreditos.component.ts` y `app.routes.ts`): todas EXISTEN como pantalla, menú y ruta; ninguna es NO ENCONTRADA. Total NO ENCONTRADA: 0.

Pantallas del menú CRD sin fila en 94-150 (informativo): «Bandas de Cartera» (CRD_BANDAS_DE_CARTERA 1410), «Calificación de Riesgo» (1411), «Parámetros de CRD» (1413), «Cuentas por Aporte» (1414) — solo usuario 1; «Documentos por monto» (usa 1404). Retiradas del menú con permiso conservado: «Pago Cuota» (1464/1465), «Asignación de Seguros» (1445/1446), «Archivos Descuentos» (sin pantalla).

## Sección B — Ítem 2: acciones (pantallas no uniformes)

Convención: URL = método + `${API_URL}` + constante `ServiciosCrd.RS_*` (en `modules/crd/service/ws-crd.ts`) o `ServiciosAsoprep.RS_ASGN` (`asoprep/service/ws-asgn.ts`) + ruta del servicio. «idPermiso propio hoy» = si la acción verifica un nodo.

### B.130 Reporte Valores Insolutos (repote-valores-insolutos.component.ts)
Sin acciones que cambien datos: consultar, limpiar, exportar CSV/PDF (lectura). Servicios: `detallePrestamoService.getByMesAnio`, `exterService.getAll`.

### B.131 Préstamos Cancelados (reporte-prestamos-cancelados.component.ts)
Sin acciones que cambien datos: filtros, PDF (`descargarPdf`), CSV (`exportarCsv`), «Ver detalle» (diálogo de lectura).

### B.132 Seguros (polizas-seguro.component.ts + dialogs/)
Servicio `PolizaSeguroService` (`service/poliza-seguro.service.ts`), base `ServiciosCrd.RS_POSG` = `${API_URL}/posg`.

| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Guardar (suma asegurada de una fila) | MODIFICAR | `guardarSumaAsegurada` (:138) | `actualizarSumaAsegurada` — PUT `/posg/sumaAsegurada` | Ninguno |
| Cargar Excel de suma asegurada: «Confirmar» | REGISTRAR | `confirmarCargaExcel` (:215) | `cargarSumaAseguradaExcel(archivo, true, usuario)` — POST `/posg/sumaAsegurada/carga` (el paso previo `previsualizarCargaExcel` :196 usa `confirmar=false`, solo valida) | Ninguno |
| Generar listado | REGISTRAR | `generarListado` (:343) | `generarListado` — POST `/posg/listado` | Ninguno |
| (Diálogo detalle) Guardar documento | MODIFICAR | `guardarDocumento` (detalle-documento-seguro-dialog.component.ts:175) | `registrarDocumento` — PUT `/posg/{id}/documento` | Ninguno |
| (Diálogo detalle) Liberar a pago | AUTORIZAR | `liberarAPago` (:215) | `liberarAPago` — POST `/posg/{id}/liberar` | Ninguno |
| (Diálogo detalle) Anular | MODIFICAR | `anular` (:235) | `anular` — POST `/posg/{id}/anular` | Ninguno |
| (Diálogo detalle) Confirmar distribución | AUTORIZAR | `confirmarDistribucion` (:297) | `distribuir` — POST `/posg/{id}/distribuir` | Ninguno |
| (Diálogo detalle) Registrar débito / factura y Registrar nota de crédito | REGISTRAR | `registrarNotaDebito` (:424), `registrarNotaCredito` (:429) → `registrarNota` (:475) | `registrarNota` — POST `/posg/{idFactura}/nota` | Ninguno |
| (Diálogo nota) Marcar desde Excel | REGISTRAR | `onArchivoExcel` → `marcarDesdeExcel` (registrar-nota-seguro-dialog.component.ts:114) | `marcarDesdeExcel` — POST `/posg/{idFactura}/novedades/marcar-excel` | Ninguno |

No se listan (lectura): consultar suma/preview, exportar Excel, buscar documentos, ver detalle, novedades/exportes, bajas broker Excel.

### B.133 Archivos Petro – Carga Aportes (carga-aporte-back.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Validar Archivo (confirma «Validar y Cargar») | REGISTRAR | `validarArchivo` (:479) → `guardarArchivoEnServidor` (:516) | `ServiciosAsoprep.validaDatosArchivoPetro` — POST (multipart) `${RS_ASGN}/validarArchivoPetro` | Ninguno (solo el salto al detalle verifica 1452) |

### B.134 Archivos Petro – Consulta Carga (consulta-archivos-petro.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Procesar (aplica pagos de la carga) | OTRA — aplica los pagos del archivo a cuotas/aportes (afecta saldos y contabilidad); cercana a AUTORIZAR (confirmar) | `procesarCarga` (:292) | `aplicarPagosArchivoPetro` — POST `${RS_ASGN}/aplicarPagosArchivoPetro/{id}?usuario=…[&motivoExcepcionAlerta=…]` | Ninguno |

Pantallas hijas abiertas desde esta (cada una con su nodo propio ya existente, no son parte de la fila 134 pero concentran la escritura de la carga): Detalle de carga (CRD_DETALLE_DE_CARGA 1452, componente `detalle-consulta-carga.component.ts`, 3000+ líneas; su navegación SÍ verifica 1452). Dentro del detalle, SIN verificación propia salvo donde se indica: «Procesar archivo» (`procesarArchivo` :1056, mismo POST aplicarPagosArchivoPetro), «Revalidar carga» (`abrirRevalidarCarga` :3168 → diálogo; verifica CRD_REVALIDAR_CARGA 1456; POST `${RS_ASGN}/revalidarCarga/{id}?usuario=`), «Corregir registro» (`corregirRegistro` :839; verifica CRD_COINCIDENCIAS_DE_ENTIDAD 1453; GET `${RS_ASGN}/actualizaCodigoPetroEntidad/{codigoPetro}/{idParticipeXCarga}/{idEntidad}` — una escritura con GET), destino del sobrante (`abrirDestinoSobrante` :1961; POST/PUT `${RS_DSSB}?usuario=`, POST `${RS_DSSB}/anular/{id}?usuario=`), afectación financiera de cuotas (verifica 1455; POST/PUT/DELETE sobre `afectacion-valores-participe-carga.service`, `RS_AVPC` = `/avpc`), marcar/anular descuento indebido (`descuento-indebido-seccion`), y el sub-componente `cobro-petro-paso1` (agregar/anular transferencia: POST/DELETE `${RS_ASGN}/transferencias`; confirmar recepción: POST `${RS_ASGN}/confirmarRecepcion/{idCarga}`; reversar recepción: POST `${RS_ASGN}/reversarRecepcion/{idCarga}`). El detalle por partícipe (CRD_AFECTACION_POR_PARTICIPE 1457) verifica 1458 y 1459 en sus acciones.

### B.135 Archivos Petro – Generar Archivo (generar-archivo-petro.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Generar (botón «generar-button», dos pasos) | REGISTRAR | `generarArchivo` (:197) | (1) `generacionArchivoPetroService.add` — POST `${RS_GNAP}` (`/gnap`) cabecera; (2) `generarArchivo` — POST `${RS_GNAP}/generarArchivo/{codigoGeneracion}` | Ninguno (solo el salto al detalle verifica 1463) |

«Vista previa» (`cargarPreview`) es lectura.

### B.136 Archivos Petro – Consulta Generación (consulta-generacion-archivo.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Eliminar (cabecera, detalle y TXT) | MODIFICAR | `eliminarGeneracion` (:349) | `generacionArchivoPetroService.eliminar` — DELETE `${RS_GNAP}/eliminar/{codigo}?usuario=` | Ninguno |

«Descargar TXT» (`descargarArchivo` :336, GET `${RS_GNAP}/descargarArchivo/{codigo}?usuario=`) es lectura (manda el usuario de sesión; no verificado si el backend deja traza).

### B.137 Cruce de Valores (cruce-de-valores.component.ts)
Servicios: `OperacionesPagoPrestamoService` (`RS_PRST` = `/prst`, `RS_APRT` = `/aprt`), `CobroCreditoService` (`RS_CBCR` = `/cbcr`).
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Confirmar cruce (aplica aportes a préstamos, uno a uno) | REGISTRAR | `confirmarCruce` (:870) → `iniciarCruce` (:936) → `procesarSiguiente` | `pagarConAportes` — POST `/prst/pagarConAportes` | Ninguno |
| Pago (diálogo `PagoPrestamoDialogComponent`): modo efectivo | REGISTRAR | `abrirPago` (:1143) | `cobroCreditoService.registrar` — POST `/cbcr/registrar` (tipoOperacion PAGO_CUOTA; queda pendiente de la Bandeja) | CRD_PAGO_DE_PRESTAMO 1467 |
| Pago (mismo diálogo): modo aportes | REGISTRAR | `abrirPago` → diálogo (pago-prestamo-dialog.component.ts:500) | `pagarConAportes` — POST `/prst/pagarConAportes` | 1467 |
| Abono a capital (diálogo): efectivo / 100 % aportes | REGISTRAR | `abrirAbonoCapital` (:1161) | efectivo: POST `/cbcr/registrar`; aportes: `abonarCapitalConAportes` — POST `/prst/abonarCapitalConAportes` (abono-capital-dialog.component.ts:595) | CRD_ABONO_A_CAPITAL 1470 |
| Precancelación (diálogo): efectivo / aportes | REGISTRAR | `abrirPrecancelacion` (:1179) | efectivo: POST `/cbcr/registrar` (precancelacion-dialog.component.ts:569); aportes: `precancelar` — POST `/prst/precancelar` (:460) | CRD_PRECANCELACION 1472 |
| Historial: Anular operación | MODIFICAR | `abrirHistorial` (:1197) → `ejecutarAnulacion` (historial-operaciones-dialog.component.ts:~118) | `anularOperacion` — POST `/prst/anularOperacion` | Ninguno |
| (Garantes/excedente según caso) Registrar aporte | REGISTRAR | desde el diálogo de pago con excedente (`registrarAporte`, solo visto en cobros-personales.component.ts:2035 y destino-excedente) | `registrarAporte` — POST `/aprt/registrarAporte` | Ninguno |

El texto «Registrar aporte» en esta pantalla: no verificado que se dispare desde el cruce; está confirmado solo en Cobros Personales (B.140).

### B.138 Devolución de Aportes (devolucion-aportes.component.ts)
Servicio `DevolucionAporteService`, `RS_DVAP` = `/dvap`.
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Registrar devolución (partícipe vivo) | REGISTRAR | `registrar` (:651) → :882 | `registrar` — POST `/dvap/registrar` | Ninguno |
| Registrar devolución (partícipe fallecido, reparto entre beneficiarios) | REGISTRAR | `registrar` → `registrarBeneficiarios` (:813) | `registrarParaBeneficiarios` — POST `/dvap/registrarParaBeneficiarios` | Ninguno |
| Reemitir pago | MODIFICAR | `reemitirPago` (diálogo reemitir-pago-dialog.component.ts:175) | `reemitirPago` — POST `/dvap/{id}/reemitirPago` | Ninguno |
| Anular (devolución) | MODIFICAR | `anular` (:930, llamada :955) | `anular` — POST `/dvap/anular/{id}` | Ninguno |

«Imprimir informe de necesidad de pago» (`imprimirInformeNecesidadPago`) genera un PDF con Jasper: lectura. `sincronizar` (POST `/dvap/sincronizar`) existe en el servicio pero no tiene botón en esta pantalla (no verificado uso fuera).

### B.139 Valores de Seguro (recepcion-valores-seguro.component.ts)
Servicio `RecepcionValorSeguroService`, `RS_RVSG` = `/rvsg`.
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Registrar (recepción del valor de seguro; queda pendiente de aprobación en Bandeja) | REGISTRAR | `registrar` (:300) | `recepciones.registrar` — POST `/rvsg/registrar` | Ninguno |
| Anular (recepción) | MODIFICAR | `anular` (~:245-263) | `recepciones.anular` — POST `/rvsg/{id}/anular` | Ninguno |

### B.140 Cobros Personales (cobros-personales.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Confirmar pago (cobro en efectivo con comprobante) | REGISTRAR | `confirmarPago` (:1430) → `registrarCobro` (~:1756) | `cobroCreditoService.registrar` — POST `/cbcr/registrar` | Ninguno |
| Confirmar pago (cuenta de aportes) | REGISTRAR | `confirmarPago` (:1430) (~:1635) | `pagarConAportes` — POST `/prst/pagarConAportes` | Ninguno |
| Registrar aporte (destino del excedente) | REGISTRAR | `confirmarPago` → :2035 | `registrarAporte` — POST `/aprt/registrarAporte` | Ninguno |
| Pago (efectivo/aportes), Abono a capital, Precancelación (diálogos) | REGISTRAR | `abrirPago` / `abrirAbonoCapital` / `abrirPrecancelacion` (:2194, :2214, :2234) | igual que B.137: `/cbcr/registrar`, `/prst/pagarConAportes`, `/prst/abonarCapitalConAportes`, `/prst/precancelar` | 1478 / 1479 / 1480 |
| Historial: Anular operación | MODIFICAR | `abrirHistorial` → diálogo | `anularOperacion` — POST `/prst/anularOperacion` | Ninguno |

Los nodos hijos CRD_COBROS_PERSONALES_COBRO_REGISTRADO 1481 y _RECIBO_DE_OPERACION 1482 existen en el árbol; no verificado en este fragmento dónde se usan.

### B.141 Bandeja de Contabilidad (bandeja-contabilidad.component.ts) — matriz C/M/C/C
Cuatro tipos de pendientes; cada uno con Aprobar / Rechazar (y Anular en dos).
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Aprobar cobro | AUTORIZAR | `aprobar` (:395) | `CobroCreditoService.aprobar` — POST `/cbcr/{id}/aprobar` | Ninguno |
| Rechazar cobro | AUTORIZAR (decisión de aprobación; no hay otra clase que lo cubra) | `rechazar` (:411) | `rechazar` — POST `/cbcr/{id}/rechazar` | Ninguno |
| Aprobar recepción de valor de seguro | AUTORIZAR | `aprobarRecepcion` (:350) | `RecepcionValorSeguroService.aprobar` — POST `/rvsg/{id}/aprobar` | Ninguno |
| Rechazar recepción de valor de seguro | AUTORIZAR | `rechazarRecepcion` (:367) | `rechazar` — POST `/rvsg/{id}/rechazar` | Ninguno |
| Aprobar movimiento (cuenta por cobrar de herederos) | AUTORIZAR | `aprobarMovimiento` (:231) | `CphdService.aprobarMovimiento` — POST `/cphd/mov/aprobar/{id}` | Ninguno |
| Rechazar movimiento | AUTORIZAR | `rechazarMovimiento` (:248) | `rechazarMovimiento` — POST `/cphd/mov/rechazar/{id}` | Ninguno |
| Anular movimiento | MODIFICAR | `anularMovimiento` (:252) | `anularMovimiento` — POST `/cphd/mov/anular/{id}` | Ninguno |
| Aprobar registro de fallecimiento (faltante del desgravamen) | AUTORIZAR | `aprobarFallecimiento` (:290) | `FallecimientoService.aprobar` — POST `/dsfl/aprobar/{id}` | Ninguno |
| Rechazar registro de fallecimiento | AUTORIZAR | `rechazarFallecimiento` (:308) | `rechazar` — POST `/dsfl/rechazar/{id}` | Ninguno |
| Anular registro de fallecimiento | MODIFICAR | `anularFallecimiento` (:312) | `anular` — POST `/dsfl/anular/{id}` | Ninguno |

Esta pantalla no tiene acción REGISTRAR.

### B.142 Auditoría de Bandas (auditoria-bandas.component.ts) — matriz C/M/C/C
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Recalcular distribución | OTRA — reconstruye la tabla de auditoría CRD.DSBN de un origen a partir de pagos y aportes; el diálogo de confirmación dice que no modifica asientos, pagos, aportes ni cuotas. Se asimila a MODIFICAR | `confirmarYRecalcularDistribucion` (:262) → `recalcularDistribucion` (:~285) | `AuditoriaBandasService.recalcularDistribucion` — POST `${RS_DSBN}/recalcularDistribucion?origen=…&idOrigen=…&usuario=…` (`RS_DSBN` = `/dsbn`) | Ninguno |

Todo lo demás (orígenes, cuadre, diferencia, detalle, exportar) es lectura. Existe un modo `environment.mockAuditoriaBandas` en el servicio (datos simulados).

### B.143 Proceso de Crédito (proceso-credito.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Procesar (cobro aprobado: aplica pagos, bandas y asientos) | AUTORIZAR (ejecuta el proceso de un cobro ya aprobado; no hay clase que lo cubra mejor) | `procesar` (:150) | `procesar` — POST `/cbcr/{id}/procesar` | Ninguno |
| Anular | MODIFICAR | `anular` (:182) | `anular` — POST `/cbcr/{id}/anular` | Ninguno |
| Guardar y reenviar a contabilidad (corregir un cobro rechazado) | MODIFICAR | `guardarYReenviar` (:262) | `reenviar` — POST `/cbcr/{id}/reenviar` | Ninguno |
| Corregir y reenviar (abre edición) | (no cambia datos por sí sola) | `abrirEdicion` | — | — |

### B.146 Condonación de Valores (acuerdo-condonacion.component.ts)
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Registrar acuerdo (condona intereses/mora; puede incluir depósito) | REGISTRAR | `confirmar` (:667) → :755 | `AcuerdoCondonacionService.registrar` — POST `${RS_ACCN}/registrar` (`/accn`) | Ninguno |
| Registrar otro acuerdo | (reinicia el formulario) | `nuevoAcuerdo` | — | — |

«Previsualizar» (GET `/accn/previsualizar/{idPrestamo}?fecha=`) es lectura.

### B.147 Plazo Vencido (plazo-vencido.component.ts)
Servicio `PlazoVencidoService`, `RS_PLVN` = `/plvn`.
| Acción | Clase | Método | Servicio.método y URL | idPermiso propio |
|---|---|---|---|---|
| Declarar plazo vencido | REGISTRAR (declaración formal; podría leerse como AUTORIZAR — ver D) | `declararPlazoVencido` (:433) | `declarar` — POST `/plvn/declarar` | Ninguno |
| Liquidar | REGISTRAR | `liquidar` (:522) | `liquidar` — POST `/plvn/{id}/liquidar` | Ninguno |
| Recalcular liquidación (diálogo reliquidar) | MODIFICAR | `recalcularLiquidacion` (:789) → `reliquidar-declaracion-dialog.component.ts:127` | `reliquidar` — POST `/plvn/{id}/reliquidar` | Ninguno |
| Revertir | MODIFICAR | `revertir` (:808) | `revertir` — POST `/plvn/{id}/revertir` | Ninguno |

Descargas de memorando/liquidación/documentos masivos y tabla de amortización: lectura. «Ver versiones» (`verVersiones`): lectura.

## Sección C — Ítem 3: nodos hijos propuestos

Criterio aplicado (brief): solo nodos que alguna columna use de forma distinta. En el rango, las únicas pantallas con niveles distintos entre columnas son 141 y 142 (F3 = M, resto = C). Las filas 130-140, 143, 146, 147 son C/C/SA/SA: ninguna columna tiene R/M/A, así que bajo la regla no corresponde proponer nodo (ver D, que lo cuestiona).

Nodos YA existentes que cubren acciones de estas pantallas (reutilizar, sin proponer nuevos): CRD_PAGO_DE_PRESTAMO 1467, CRD_ABONO_A_CAPITAL 1470, CRD_PRECANCELACION 1472 (Cruce de Valores); CRD_COBROS_PERSONALES_PAGO_DE_PRESTAMO 1478, _ABONO_A_CAPITAL 1479, _PRECANCELACION 1480 (Cobros Personales); CRD_REVALIDAR_CARGA 1456, CRD_DETALLE_DE_CARGA 1452, CRD_COINCIDENCIAS_DE_ENTIDAD 1453, CRD_AFECTACION_FINANCIERA_DE_CUOTAS 1455 (detalle de la carga Petro); CRD_DETALLE_DE_GENERACION 1463.

### Padre CRD_BANDEJA_DE_CONTABILIDAD (1483) — fila 141
| Nodo propuesto | Acciones que cubre (sección B.141) | Columnas que lo tendrían (según matriz) |
|---|---|---|
| ANULAR PENDIENTE DE CONTABILIDAD | Anular movimiento, Anular registro de fallecimiento (MODIFICAR) | F3 (M). F4/F2/F1 = C no. |
| APROBAR/RECHAZAR PENDIENTE DE CONTABILIDAD | Aprobar y Rechazar cobro, recepción de seguro, movimiento de herederos y registro de fallecimiento (AUTORIZAR) | Ninguna columna lo tiene según la matriz (F3 = M, no A). Se propone solo si la decisión de la duda D-141 lo requiere. |

No hay nodo REGISTRAR: la pantalla no registra.

### Padre CRD_AUDITORIA_DE_BANDAS (1484) — fila 142
| Nodo propuesto | Acciones que cubre (B.142) | Columnas |
|---|---|---|
| RECALCULAR DISTRIBUCION DE BANDAS | Recalcular distribución | F3 (M). F4/F2/F1 (C) no. |

### Pantallas C/C/SA/SA (130-140, 143, 146, 147)
Sin nodos propuestos por la regla. Referencia de lo que habría que cubrir si se decidiera restringir las escrituras: ver B (cada pantalla). Nota: «Seguros» (132), «Valores de Seguro» (139) y «Plazo Vencido» (147) ni siquiera tienen nodo de pantalla; el nodo padre haría falta primero.

## Sección D — Ítem 4: dudas de la matriz

1. Filas 132-140, 143, 146, 147 (C/C/SA/SA): con las pantallas abiertas a F4/F3 como «C», todas las acciones de escritura de la sección B (registrar, anular, aprobar, eliminar, generar) siguen disponibles para F4 y F3 si el nodo de pantalla es lo único que se verifica; ningún nodo hijo permitiría distinguir «consultar» de «escribir» sin que alguna columna lo use. Pantallas cuya única o principal función es escribir: 133 Carga Aportes (única acción: validar y cargar el archivo, carga-aporte-back.component.ts:479), 135 Generar Archivo (generar-archivo-petro.component.ts:197), 137 Cruce de Valores (:870), 138 Devolución de Aportes (:651), 140 Cobros Personales (:1430), 146 Condonación (acuerdo-condonacion.component.ts:667) — «C» no tiene sentido en pantallas que solo registran.
2. Fila 134 (Consulta Carga, C/C/SA/SA): contiene «Procesar» (consulta-archivos-petro.component.ts:292), que aplica pagos; una pantalla de «consulta» con una acción que escribe saldos y contabilidad.
3. Fila 136 (Consulta Generación, C/C/SA/SA): contiene «Eliminar» (consulta-generacion-archivo.component.ts:349, DELETE `/gnap/eliminar/{id}`).
4. Fila 144 (Consulta de Cobros, C×4): contiene «Reversar» (consulta-cobros.component.ts:143-154, POST `/cbcr/{id}/reversar`), que revierte pagos aplicados, bandas y asientos; las cuatro columnas quedarían con acceso.
5. Filas 109 y 110 (Jubilar Partícipe / Pago Jubilados, C×4): son pantallas de escritura — jubilar-participe.component.ts:860 (registra devolución), :875 (`procesarJubilacion`, POST `/aprt/procesarJubilacion`), :938 (alta de valor de pago de pensión); proceso-pago-jubilados.component.ts:415, :435, :585 (add/update de asignación) y :826 (`pagarRetenidos`). C = solo consulta no cuadra con lo que hacen.
6. Fila 141 (Bandeja de Contabilidad, C/M/C/C): las acciones principales son AUTORIZAR (aprobar/rechazar en bandeja-contabilidad.component.ts:231, 290, 350, 395 y rechazos) y MODIFICAR (anular :252, :312). No existe acción REGISTRAR y ninguna columna tiene A; con la lectura asumida (M = registrar + modificar, sin autorizar), F3 podría anular pero no aprobar, que es la razón de ser de la bandeja. Duda: ¿F3 = M pretendía aprobar?
7. Fila 142 (Auditoría de Bandas, C/M/C/C): la única acción que escribe es «Recalcular distribución» (auditoria-bandas.component.ts:262-290), que reconstruye una tabla de auditoría; no hay registrar. M se cumple solo en el sentido de modificar datos derivados, no datos de negocio.
8. Fila 131 (Préstamos Cancelados, C/C/SA/SA): usa el nodo CRD_PRESTAMOS_CONSULTA = 1439 (menú, `menucreditos.component.ts` ~l.350), el mismo de la fila 126 (Préstamos > Consulta, SA×4) y de las filas 116-118, 121-123 (SA×4). Un mismo nodo no puede ser C para F4/F3 y SA para ellos en 126.
9. Fila 127 (CxC herederos, SA×4): el menú la ata a CRD_AUDITORIA = 1418, que es la rama «Partícipes > Consulta > Auditoría» (fila 106 es C×4) y que usa entidad-consulta.component.ts en cinco acciones (:907-1063). Un SA en 127 choca con C en 106 sobre el mismo nodo; además cuentas-herederos.component.ts:281 verifica 1418 en sus acciones de pago/compensación/castigo.
10. Filas 114-124 (Solicitudes y Desembolsos): comparten nodos con Préstamos (1438, 1439, 1441); si alguna vez se asignan niveles distintos a «Solicitudes» y «Préstamos», no habrá nodo que lo permita. Hoy todas son SA×4, coherente.
11. Filas 102, 103, 104: las tres (más «Documentos por monto», sin fila) usan CRD_PARAMETRIZACION = 1404, que es el nodo del grupo completo; un cambio de nivel en una afecta al grupo.
12. Fila 143 (Proceso de Crédito, C/C/SA/SA): sus acciones son «Procesar» (AUTORIZAR/ejecutar), «Anular» y «Guardar y reenviar»; con C en F4/F3 no queda claro quién puede procesar. Mismo problema que 1 para el proceso que es el paso siguiente a la Bandeja (141) donde F3 = M.
13. Fila 147 (Plazo Vencido, C/C/SA/SA): «Declarar plazo vencido» (plazo-vencido.component.ts:433) es una declaración formal con memorando; no está claro si es REGISTRAR o AUTORIZAR. No tiene nodo ni `idPermiso`.
14. Filas 132, 139, 147, 148: sin nodo en el árbol y sin `idPermiso` en el menú (el menú lo dice en comentarios: «lo crea el frente de seguridad»). Hoy son accesibles para cualquier usuario con sesión aunque la matriz diga C/C/SA/SA (132, 139, 147) o SA×4 (148). Fila 148 Acceso App Móvil: contenido no revisado.
15. Fila 133: además de la ruta del menú (`…/carga-aportes-back`) siguen registradas `archivos-petro/carga/carga-aportes`, `carga-aportes` y `carga-aportes-back` (app.routes.ts ~1274-1330); son alcanzables por URL sin pasar por el nodo 1450.
16. Filas 94-96 y 105-108: no se verificó si hay acciones de escritura en 94-96 (Exters, Aportes por Revisar, Base inicial partícipes) más allá de que no aparecen llamadas add/update/delete en sus .ts; 107/108/106 no tienen escrituras a primera vista, 106 abre fichas con verificaciones propias (1421, 1422, 1424, 1418).

## Resumen de conteos
- Filas mapeadas: 57 (94-150).
- SIN NODO propio: 20 en total. 4 sin nodo y sin `idPermiso` en el menú (132, 139, 147, 148). 16 sin nodo propio pero con `idPermiso` prestado en el menú (102, 103, 104, 114-124, 127, 131).
- NO ENCONTRADA: 0.
- Pantallas no uniformes (sección B): 16 (130-143, 146, 147). 130 y 131 no tienen acciones que cambien datos; las otras 14 sí.


---

# RRH + Reportes (filas 151 a 193)

Rutas: las de RRH cuelgan de `menurecursoshumanos/` (app.routes.ts:512 en adelante, todas con `canActivate: [authGuard]`, ninguna con guard de permiso). Las de Reportes cuelgan de `reportes/` (app.routes.ts:26-40). Todo `src/app/...`.
Abreviaturas: P = `Permisos.RRH_*` (shared/model/permisos.ts:249-314); PR = `PermisosRrh.*` (modules/rrh/model/permisos-rrh.ts). Los ids coinciden. Menú RRH = modules/rrh/menu/menurecursoshumanos/menurecursoshumanos.component.ts. Menú Reportes = modules/rpr/menu/menureportes/menureportes.component.ts.
Niveles = F4/F3/F2/F1 tal cual la matriz.

## Sección A. Mapeo (ítem 1)

Observaciones generales verificadas:
- En todas las filas el MENÚ verifica (cada hoja tiene `idPermiso`), salvo 189 (idPermiso `undefined`).
- La RUTA nunca verifica. Solo los componentes citados en la columna "Verifica componente" llaman a `ejecutarSiPermitido`/`verificar`.
- Los componentes de parametrización (154-166), migración (174-175), roles, órdenes, planillas, proyección, salidas, utilidades, reportes NO llaman a `PermisosService` en ningún punto (grep sobre modules/rrh/forms y modules/rpr/forms).

| N | Opción | Componente (desde src/app) | Ruta | Constante = id | Menú verifica | Componente verifica | Niveles | Nota |
|---|---|---|---|---|---|---|---|---|
| 151 | Reportes > Créditos > Super de Bancos | modules/rpr/forms/reportes-super-bancos/reportes-super-bancos.component.ts (embebe `app-reportes-del-mes`: modules/rpr/forms/reportes-super-bancos/reportes-del-mes/reportes-del-mes.component.ts, html:375) | `reportes/creditos/super-bancos` (app.routes.ts:30) | P.RPR_SUPER_DE_BANCOS = 1494 (padre RPR_CREDITOS 1493) | Sí (menureportes:43) | No | M/M/SA/SA | Genera archivos G40-G51 (TXT) y reportes del mes (estructuras/estados/flujo). Ver sección B. |
| 152 | Reportes > Créditos > Informes Mensuales | modules/rpr/forms/informes-mensuales-credito/informes-mensuales-credito.component.ts | `reportes/creditos/informes-mensuales` (app.routes.ts:35) | P.RPR_INFORMES_MENSUALES = 1495 | Sí (menureportes:49) | No | M/M/SA/SA | Genera 3 reportes de cartera (CPRM/CJBM/CCPM) y los regenera borrando la ejecución. |
| 153 | Reportes > Recursos Humanos > Reportes de Recursos Humanos | modules/rrh/forms/procesos/reportes-nomina/reportes-nomina.component.ts | `menurecursoshumanos/procesos/reportes-nomina` | P.RRH_REPORTES_DE_NOMINA = 1547 (mismo nodo que la fila 187) | Sí (menureportes:60, atajo cross-módulo con ese id) | No | C/C/C/C | Es un atajo: la misma pantalla que «Reportes de nómina» (fila 187). No tiene nodo propio de RPR. El menú de Reportes navega a `/menurecursoshumanos/...`. Uniforme: sin sección B. |
| 154 | RRH > Parametrización > Conceptos de nómina | modules/rrh/forms/parametrizacion/conceptos-nomina/conceptos-nomina.component.ts | `parametrizacion/conceptos-nomina` | PR.CONCEPTOS_NOMINA = P.RRH_CONCEPTOS_DE_NOMINA = 1498 | Sí | No | C/M/C/C | Tabla genérica `app-table-basic-hijos` (add/edit true, remove false). |
| 155 | ... > Parámetros anuales | .../parametros-anuales/parametros-anuales.component.ts | `parametrizacion/parametros-anuales` | 1499 RRH_PARAMETROS_ANUALES | Sí | No | C/M/C/C | Formulario con un solo «Guardar» (POST o PUT según exista) y «Duplicar año anterior». |
| 156 | ... > Tabla de impuesto a la renta | .../tabla-impuesto-renta/tabla-impuesto-renta.component.ts | `parametrizacion/tabla-impuesto-renta` | 1500 RRH_TABLA_DE_IMPUESTO_A_LA_RENTA | Sí | No | C/M/C/C | Tabla genérica con add/edit/remove true. |
| 157 | ... > Topes de gastos personales | .../topes-gastos-personales/topes-gastos-personales.component.ts | `parametrizacion/topes-gastos-personales` | 1501 RRH_TOPES_DE_GASTOS_PERSONALES | Sí | No | C/M/C/C | add/edit/remove true. |
| 158 | ... > Causales de terminación | .../causales-terminacion/causales-terminacion.component.ts | `parametrizacion/causales-terminacion` | 1502 RRH_CAUSALES_DE_TERMINACION | Sí | No | C/M/C/C | add/edit true, remove false. |
| 159 | ... > Configuración de nómina | .../configuracion-nomina/configuracion-nomina.component.ts | `parametrizacion/configuracion-nomina` | 1503 RRH_CONFIGURACION_DE_NOMINA | Sí | No | C/M/C/C | Un solo «Guardar» (add/update). |
| 160 | ... > Formatos de marcación | .../formatos-marcacion/formatos-marcacion.component.ts | `parametrizacion/formatos-marcacion` | 1504 RRH_FORMATOS_DE_MARCACION | Sí | No | C/M/C/C | Maestro (add/edit) + detalle (add/edit/remove). |
| 161 | ... > Formatos del archivo bancario | .../formatos-archivo-bancario/formatos-archivo-bancario.component.ts | `parametrizacion/formatos-archivo-bancario` | 1505 RRH_FORMATOS_DEL_ARCHIVO_BANCARIO | Sí | No | C/M/C/C | Maestro (add/edit) + detalle (add/edit/remove). Fuera de orden en el menú (aparece antes de Departamentos). |
| 162 | ... > Departamentos | modules/rrh/forms/parametrizacion/catalogos/catalogo-rrh.component.ts (genérico, `data.catalogo='departamentos'`) | `parametrizacion/departamentos` | 1506 RRH_DEPARTAMENTOS | Sí | No | C/M/C/C | Un componente para 162-166; definición en catalogos/catalogos-rrh.config.ts. permiteBorrar=false. |
| 163 | ... > Cargos y puestos | catalogo-rrh (`'cargos'`) | `parametrizacion/cargos` | 1507 RRH_CARGOS_Y_PUESTOS | Sí | No | C/M/C/C | permiteBorrar=false. |
| 164 | ... > Departamento — Cargo | catalogo-rrh (`'departamento-cargo'`) | `parametrizacion/departamento-cargo` | 1508 RRH_DEPARTAMENTO_CARGO | Sí | No | C/M/C/C | permiteBorrar=true (config:153): único catálogo que borra. |
| 165 | ... > Tipos de contrato | catalogo-rrh (`'tipos-contrato'`) | `parametrizacion/tipos-contrato` | 1509 RRH_TIPOS_DE_CONTRATO | Sí | No | C/M/C/C | permiteBorrar=false. |
| 166 | ... > Turnos y horarios | catalogo-rrh (`'turnos'`) | `parametrizacion/turnos` | 1510 RRH_TURNOS_Y_HORARIOS | Sí | No | C/M/C/C | permiteBorrar=false. |
| 167 | RRH > Personal > Colaboradores | modules/rrh/forms/personal/colaboradores/colaboradores.component.ts (+ ficha: personal/ficha/*) | `personal/colaboradores`; ficha `personal/ficha/:codigo`, `.../contratos/:codigoContrato`, `.../cuentas-bancarias/:codigoCuenta` | 1512 RRH_COLABORADORES; hijos ya existentes 1513 FICHA_DEL_COLABORADOR, 1514 FORMULARIO_DE_CONTRATO, 1515 FORMULARIO_DE_CUENTA_BANCARIA | Sí | Sí: `abrir()` verifica 1513 (colaboradores.component.ts:188); ficha-colaborador verifica 1549 al ir a liquidación (:235); `seccion-ficha` verifica 1514/1515 al abrir contrato/cuenta (:168). Crear colaborador (`confirmarCreacion`) y guardar datos personales no verifican. | C/M/M/R | Hay nodos hijos ya cableados para abrir ficha y formularios; el alta mínima y la edición de datos personales no. |
| 168 | RRH > Personal > Vacaciones | modules/rrh/forms/gestion/vacaciones/vacaciones-list.component.ts (+ vacaciones-form.component.ts, vacaciones-aprobacion-dialog.component.ts) | `gestion/vacaciones` (el menú lo cuelga de Personal pero la ruta es `gestion/`) | 1516 RRH_VACACIONES; hijos 1517 FORMULARIO_DE_VACACIONES, 1518 APROBACION_DE_VACACIONES | Sí | Sí: nuevo/ver/editar con 1517; aprobar/rechazar/anular aprobación con 1518 (list:282-318, 482) | C/M/M/R | Ver sección B. El form además consulta 1557 (`puedeAcreditar`, form:126) para un bloque de acreditar. |
| 169 | RRH > Personal > Permisos y licencias | modules/rrh/forms/gestion/permisos-licencias/permisos-licencias-list.component.ts (+ form, permisos-aprobacion-dialog) | `gestion/permisos-licencias` | 1519 RRH_PERMISOS_Y_LICENCIAS; hijos 1520 FORMULARIO_DE_PERMISO, 1521 APROBACION_DE_PERMISOS | Sí | Sí: 1520 y 1521 (list:347, 368) | C/M/M/R | Ver B. |
| 170 | RRH > Asistencia > Marcaciones | modules/rrh/forms/asistencia/marcaciones/marcaciones.component.ts | `asistencia/marcaciones` | 1523 RRH_MARCACIONES | Sí | Solo el atajo a Resumen diario verifica 1525 (:294); crear/editar/eliminar no | C/M/M/R | Ver B. |
| 171 | RRH > Asistencia > Importación de marcaciones - Importar | modules/rrh/forms/asistencia/importacion-marcaciones/importacion-marcaciones.component.ts | `asistencia/importacion` | 1524 RRH_IMPORTACION_DE_MARCACIONES (el grupo y la hoja «Importar» usan el mismo id, menú:197/202) | Sí | No | C/M/M/R | «Importación de marcaciones» es un grupo con dos hojas (Importar, Horas extra). |
| 172 | RRH > Asistencia > Importación de marcaciones - Horas extra | modules/rrh/forms/procesos/horas-extra/horas-extra.component.ts | `procesos/horas-extra` (ruta de Procesos, menú en Asistencia) | PR.HORAS_EXTRA = P.RRH_HORAS_EXTRA = 1526. Existe también 1538 RRH_PROCESOS_HORAS_EXTRA sin uso en menú | Sí (menú:208) | No | C/A/M/R | Ver B: acción «Aprobar horas extra». Comentario en permisos-rrh.ts:76: en el árbol de BD 1526 sigue colgando de ASISTENCIA (1522), no de 1524. |
| 173 | RRH > Asistencia > Resumen diario | modules/rrh/forms/asistencia/resumen-diario/resumen-diario.component.ts | `asistencia/resumen-diario` | 1525 RRH_RESUMEN_DIARIO | Sí | Sí: atajos a 1526 y 1523 (:270, 278) | C/C/C/C | Uniforme. Nota: la pantalla tiene «Consolidar» y «Corregir» (modifican datos) pese a ser C en todos. |
| 174 | RRH > Migración de apertura > Saldos de apertura | modules/rrh/forms/migracion/saldos-apertura.component.ts | `migracion/saldos-apertura` | 1528 RRH_SALDOS_DE_APERTURA | Sí | No | C/M/C/C | Ver B. |
| 175 | ... > Acumulados | modules/rrh/forms/migracion/acumulados.component.ts | `migracion/acumulados` | 1529 RRH_ACUMULADOS | Sí | No | C/M/C/C | Pantalla de solo consulta/exportar (ver D). |
| 176 | RRH > Procesos > Períodos de nómina | modules/rrh/forms/procesos/periodo-nomina/periodos-nomina.component.ts (lista, alta) y periodo-nomina-dash.component.ts (acciones); diálogos motivo-dialog.component.ts, previsualizacion-asiento-dialog.component.ts | `procesos/periodos-nomina`; dash `procesos/periodo/:codigo` (no verificada la ruta exacta, ver app.routes.ts:752) | 1531 RRH_PERIODOS_DE_NOMINA; hijos 1532 DASH_DEL_PERIODO, 1533 PREVISUALIZACION_DEL_ASIENTO | Sí | Sí: abrir dash con 1532 (periodos-nomina:172); previsualizar asiento con 1533 (dash:268); ir a Novedades IESS con 1535 (dash:315). Validar/calcular/aprobar/contabilizar/cerrar/reabrir NO verifican. | A/M/SA/SA | Comentario matriz: «para cerrar el período». Ver B y D. |
| 177 | RRH > Procesos > Novedades del período | modules/rrh/forms/procesos/novedades-nomina/novedades-nomina.component.ts | `procesos/novedades-nomina` | PR.NOVEDADES_NOMINA = 1534 RRH_NOVEDADES_DEL_PERIODO; hijo 1572 RRH_APROBAR_NOVEDAD | Sí | Sí: `verificar(1572)` al construir, solo muestra selección/botón Aprobar (:219) | C/M/R/R | Ver B. |
| 178 | ... > Novedades del mes (IESS) | modules/rrh/forms/procesos/novedades-iess/novedades-iess.component.ts (+ nueva-novedad-dialog.component.ts) | `procesos/novedades-iess` | 1535 RRH_NOVEDADES_DEL_MES_IESS | Sí | No | C/M/R/R | Ver B. |
| 179 | ... > Planilla de control (IESS) | modules/rrh/forms/procesos/planilla-control-iess/planilla-control-iess.component.ts | `procesos/planilla-control-iess` | 1536 RRH_PLANILLA_DE_CONTROL_IESS | Sí | No | C/M/R/R | Solo consulta y exportar CSV (ver D). |
| 180 | ... > Planillas del IESS | modules/rrh/forms/procesos/planillas-iess/planillas-iess.component.ts (+ registrar-planilla-dialog, pagar-planilla-dialog) | `procesos/planillas-iess` | 1537 RRH_PLANILLAS_DEL_IESS | Sí | No | C/M/R/R | Ver B. |
| 181 | ... > Proyección de impuesto a la renta | modules/rrh/forms/procesos/proyeccion-ir/proyeccion-ir.component.ts | `procesos/proyeccion-ir` | 1539 RRH_PROYECCION_DE_IMPUESTO_A_LA_RENTA | Sí | No | C/M/C/C | Ver B. |
| 182 | ... > Descuentos recurrentes | modules/rrh/forms/procesos/descuentos-recurrentes/descuentos-recurrentes.component.ts | `procesos/descuentos-recurrentes` | 1540 RRH_DESCUENTOS_RECURRENTES | Sí | No | C/M/C/C | Ver B. |
| 183 | ... > Roles de pago | modules/rrh/forms/procesos/roles-pago/roles-pago.component.ts | `procesos/roles-pago` | 1541 RRH_ROLES_DE_PAGO | Sí | No | C/M/C/C | Ver B. |
| 184 | ... > Órdenes de pago | modules/rrh/forms/procesos/ordenes-pago/ordenes-pago.component.ts | `procesos/ordenes-pago` | 1542 RRH_ORDENES_DE_PAGO | Sí | No | C/M/C/C | Ver B. |
| 185 | ... > Valores no pagados | modules/rrh/forms/procesos/valores-no-pagados/valores-no-pagados.component.ts (+ registrar-valor-no-pagado-dialog) | `procesos/valores-no-pagados` | 1543 RRH_VALORES_NO_PAGADOS; hijos 1544 REGISTRAR_VALOR_NO_PAGADO, 1545 MOTIVO | Sí | Sí: registrar con 1544 (:179); anular con 1545 (:209) | C/M/C/C | Ver B. |
| 186 | ... > Pago de beneficios sociales | modules/rrh/forms/procesos/pago-beneficios-sociales/pago-beneficios-sociales.component.ts | `procesos/pago-beneficios-sociales` | 1546 RRH_PAGO_DE_BENEFICIOS_SOCIALES | Sí | No | C/M/C/C | Ver B. |
| 187 | ... > Reportes de nómina | modules/rrh/forms/procesos/reportes-nomina/reportes-nomina.component.ts | `procesos/reportes-nomina` | 1547 RRH_REPORTES_DE_NOMINA | Sí | No | C/C/C/C | Uniforme (misma pantalla que la 153). |
| 188 | ... > Liquidación | modules/rrh/forms/procesos/liquidacion/liquidacion-list.component.ts y liquidacion-form.component.ts (+ rubro-finiquito-dialog.component.ts) | lista `procesos/liquidacion`; form `procesos/liquidacion/:codigo` (data title «Finiquito») | 1548 RRH_LIQUIDACION; hijo 1549 FORMULARIO_DE_LIQUIDACION | Sí | Sí: lista abre el form con 1549 (list:146, 154); ficha del colaborador también (:235). Las acciones dentro del form no verifican. | C/M/R/C | Ver B y D. |
| 189 | ... > Liquidaciones anteriores | modules/rrh/forms/procesos/liquidacion-excolaboradores/liquidacion-excolaboradores-list.component.ts y ...-form.component.ts | `procesos/liquidaciones-excolaboradores` y `/:codigo` | **SIN NODO**: PR.LIQUIDACIONES_EXCOLABORADORES y PR.FORMULARIO_LIQUIDACION_EXCOLABORADOR = `undefined` (permisos-rrh.ts:120-121); no están en Permisos | **No**: el menú la tiene sin `idPermiso` efectivo (menú:355 usa la constante `undefined`) | La lista llama `ejecutarSiPermitido(PR.FORMULARIO_LIQUIDACION_EXCOLABORADOR)` (list:139, 147) pero con `undefined` no bloquea | C/M/R/C | Pantalla creada después de sept-2026. |
| 190 | ... > Salidas oficiales | modules/rrh/forms/procesos/salidas-oficiales/salidas-oficiales.component.ts | `procesos/salidas-oficiales` | 1550 RRH_SALIDAS_OFICIALES | Sí | No | C/M/R/C | Ver B. |
| 191 | ... > Reparto de utilidades | modules/rrh/forms/procesos/utilidades/utilidades.component.ts | `procesos/utilidades` | 1551 RRH_REPARTO_DE_UTILIDADES | Sí | No | C/C/C/C | Uniforme. Tiene botón «Calcular» (POST /utld/calcular) que el backend rechaza si no reparten (utilidad.service.ts:12). |
| 192 | ... > Anticipos a trabajadores | modules/rrh/forms/procesos/anticipos/anticipos.component.ts (+ anticipo-form-dialog, aprobar-anticipo-dialog, registrar-devolucion-dialog, devoluciones-anticipo-dialog) | `procesos/anticipos` | 1552 RRH_ANTICIPOS_A_TRABAJADORES; hijos 1553 FORMULARIO_DE_ANTICIPO, 1554 APROBAR_ANTICIPO, 1555 DEVOLUCION_DE_ANTICIPO, 1556 MOTIVO | Sí | Sí: nuevo anticipo 1553 (:139); aprobar 1554 (:235); anular 1556 (:266) y anular devolución 1556 (devoluciones dialog:126). Registrar devolución y Cerrar por finiquito NO verifican; 1555 no tiene ningún uso en el código. | C/M/R/R | Ver B y D. |
| 193 | ... > Acreditar vacaciones | modules/rrh/forms/procesos/acreditar-vacaciones/acreditar-vacaciones.component.ts | `procesos/acreditar-vacaciones` | 1557 RRH_ACREDITAR_VACACIONES | Sí (y el chip del banner del menú, menú:61) | No en el componente de pantalla (el bloque análogo en vacaciones-form sí: form:126, 163) | C/M/C/C | Ver B. |

Conteo de la sección A: 43 filas mapeadas; SIN NODO: 1 (189); NO ENCONTRADA: 0.

## Sección B. Acciones por pantalla no uniforme (ítem 2)

Omitidas por uniformes: 153, 173, 187, 191. Pantallas no uniformes: 39 (151, 152, 154-172, 174-186, 188-190, 192, 193).
Método genérico de las pantallas con `app-table-basic-hijos` (154, 156-158, 160 maestro y detalle, 161 ídem, 162-166): el componente hijo llama `serviceLocatorService.ejecutaServicio(entidad, datos, AccionesGrid.ADD|EDIT|REMOVE)` (shared/basics/table/forms/table-basic-hijos/table-basic-hijos.component.ts:387) y el locator (shared/basics/service-locator/service-locator-rrh.service.ts) llama a `servicio.add/update/delete`. Convención de URL en esos servicios: ADD = POST `{RS}`, EDIT = PUT `{RS}`, REMOVE = DELETE `{RS}/{codigo}`. `{RS}` = `environment.apiUrl` + sufijo. Ninguna de las acciones tiene `idPermiso` propio hoy ni el componente genérico verifica permisos.

### B.1 Parametrización (154-166)

| N | Acción | Clase | Método del componente | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|---|
| 154 | Agregar concepto | REGISTRAR | tabla genérica ADD | ConceptoNominaService.add: POST `/cpnm` | No |
| 154 | Editar concepto | MODIFICAR | tabla genérica EDIT | PUT `/cpnm` | No |
| 155 | Guardar (alta del año) | REGISTRAR | `guardar()` parametros-anuales.component.ts:147 | ParametroNominaService.add: POST `/prnm` | No |
| 155 | Guardar (año existente) | MODIFICAR | `guardar()` (:175) | .update: PUT `/prnm` | No |
| 155 | Duplicar año anterior | REGISTRAR | `duplicarAnioAnterior()` :125 | (carga datos y los vuelve a guardar vía add: POST `/prnm`; no verificado si crea directo) | No |
| 156 | Agregar tramo | REGISTRAR | tabla genérica ADD | TablaImpuestoRentaService.add: POST `/tbir` | No |
| 156 | Editar tramo | MODIFICAR | tabla genérica EDIT | PUT `/tbir` | No |
| 156 | Eliminar tramo | MODIFICAR | tabla genérica REMOVE | DELETE `/tbir/{codigo}` | No |
| 157 | Agregar/Editar/Eliminar tope | REGISTRAR/MODIFICAR/MODIFICAR | tabla genérica | POST/PUT `/tpgp`; DELETE `/tpgp/{codigo}` | No |
| 158 | Agregar/Editar causal | REGISTRAR/MODIFICAR | tabla genérica | CausalTerminacionService.add/update: POST/PUT `/cstr` (remove=false) | No |
| 159 | Guardar configuración | REGISTRAR (alta) / MODIFICAR (existente) | `guardar()` configuracion-nomina.component.ts:123 | ConfiguracionNominaService.add / .update: POST / PUT `/cfnm` | No |
| 160 | Agregar/Editar formato (maestro) | REGISTRAR/MODIFICAR | tabla genérica | FormatoMarcacionService: POST/PUT `/fmrc` | No |
| 160 | Agregar/Editar/Eliminar detalle del formato | REGISTRAR/MODIFICAR/MODIFICAR | tabla genérica (detalle) | DetalleFormatoMarcacionService: POST/PUT `/dfmr`; DELETE `/dfmr/{codigo}` | No |
| 161 | Agregar/Editar formato bancario (maestro) | REGISTRAR/MODIFICAR | tabla genérica | FormatoArchivoBancarioService: POST/PUT `/fmbn` | No |
| 161 | Agregar/Editar/Eliminar detalle | REGISTRAR/MODIFICAR/MODIFICAR | tabla genérica (detalle) | DetalleFormatoBancarioService: POST/PUT `/dfmb`; DELETE `/dfmb/{codigo}` | No |
| 162 | Agregar/Editar departamento | REGISTRAR/MODIFICAR | catalogo-rrh (tabla genérica) | DepartamentoService.add/update: POST/PUT `/dprt` | No |
| 163 | Agregar/Editar cargo | REGISTRAR/MODIFICAR | idem | CargoService: POST/PUT `/crgo` | No |
| 164 | Agregar/Editar/Eliminar departamento-cargo | REGISTRAR/MODIFICAR/MODIFICAR | idem (permiteBorrar=true) | DepartamentoCargoService: POST/PUT `/dptc`; DELETE `/dptc/{codigo}` | No |
| 165 | Agregar/Editar tipo de contrato | REGISTRAR/MODIFICAR | idem | TipoContratoEmpleadoService: POST/PUT `/tpce` | No |
| 166 | Agregar/Editar turno | REGISTRAR/MODIFICAR | idem | TurnoService: POST/PUT `/trno` | No |

Nota: los endpoints exactos `add/update/delete` de 154, 157, 160-166 se dedujeron de la convención del servicio de causales (causal-terminacion.service.ts:32-56) y de los `RS_*` que usa cada servicio; no abrí cada uno de esos servicios para confirmar el verbo. Verificados los `RS_` de cada servicio.

### B.2 Personal (167-169)

167 Colaboradores
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo colaborador (alta mínima: identificación y nombre) | REGISTRAR | `confirmarCreacion()` colaboradores.component.ts:154 | EmpleadoService.add: POST `/mpld` | No |
| Abrir ficha | OTRA (navegación; es solo consulta) | `abrir()` :186 | navega | Sí, 1513 |
| Guardar datos personales | MODIFICAR | `guardar()` ficha/datos-personales.component.ts:85 | EmpleadoService.update: PUT `/mpld` | No |
| Agregar/Editar/Eliminar carga familiar | REGISTRAR/MODIFICAR/MODIFICAR | sección «cargas-familiares» (seccion-ficha, permiteBorrar=true) | POST/PUT/DELETE `/crgf` | No |
| Nuevo/Editar contrato | REGISTRAR/MODIFICAR | `guardar()` ficha/contrato-form.component.ts:176 | ContratoEmpleadoService.add/update: POST/PUT `/cnte` | Sí al abrir el form (1514); el guardar no |
| Nueva/Editar cuenta bancaria; Eliminar | REGISTRAR/MODIFICAR | `guardar()` ficha/cuenta-bancaria-form.component.ts:177; sección permiteBorrar=true | POST/PUT/DELETE `/cbem` | Sí al abrir (1515) |
| Gastos personales (agregar/editar/eliminar) | REGISTRAR/MODIFICAR/MODIFICAR | sección «gastos-personales» | POST/PUT/DELETE `/gspr` | No |
| Conceptos fijos (agregar/editar/eliminar) | REGISTRAR/MODIFICAR/MODIFICAR | sección «conceptos-fijos» | POST/PUT/DELETE `/cpxm` | No |
| Novedades IESS del colaborador (agregar/editar/eliminar) | REGISTRAR/MODIFICAR/MODIFICAR | sección «novedades-iess» (:445) | POST/PUT/DELETE `/nvis` | No |
| Historial de cargos | OTRA (la sección es `permiteBorrar=false`; no verificado si agrega/edita) | sección «historial-cargos» | `/hscg` | No |
| Ir a Liquidación desde la ficha (pastilla) | OTRA (navegación) | `irA()` ficha-colaborador.component.ts:233 | navega | Sí, 1549 |

168 Vacaciones
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nueva solicitud | REGISTRAR | `onNuevo()` list:281 → `onGuardar()` form:358 | SolicitudVacacionesService.add: POST `/slct` | Sí, 1517 (al abrir) |
| Editar solicitud (solo Solicitada) | MODIFICAR | `onEditar()` list:311 → `onGuardar()` | .update: PUT `/slct` | Sí, 1517 |
| Aprobar | AUTORIZAR | `onAprobar()` list:334 → `openAprobacionDialog('approve')` :478; `actualizarEstado` :525 | .aprobar: POST `/slct/aprobar/{id}` (descuenta saldo y crea novedad) | Sí, 1518 |
| Rechazar | AUTORIZAR | `onRechazar()` :343 | .rechazar: POST `/slct/rechazar/{id}` | Sí, 1518 |
| Anular aprobación / cancelar | MODIFICAR (revierte una aprobación; devuelve saldo) | `onCancelar()` :352 | .anularAprobacion: POST `/slct/anularAprobacion/{id}` | Sí, 1518 (el mismo nodo de aprobar) |
| Acreditar vacaciones (bloque dentro del form) | AUTORIZAR/OTRA (proceso anual) | `confirmarYAcreditar()` form:159 | SaldoVacacionesService.acreditar: POST `/sldv/acreditar` | Sí, 1557 (`verificar` y `ejecutarSiPermitido`) |

169 Permisos y licencias
| Acción | Clase | Método | Servicio y URL | idPermiso propio hoy |
|---|---|---|---|---|
| Nuevo permiso | REGISTRAR | `onNuevo()` list:305; form `onGuardar` → `permisoLicenciaService.add` (form:319) | POST `/ptcn` | Sí, 1520 |
| Editar permiso | MODIFICAR | `onEditar()` :309; form :321 | PUT `/ptcn` | Sí, 1520 |
| Aprobar | AUTORIZAR | `onAprobar()` :321; diálogo `onConfirm()` permisos-aprobacion-dialog:234 → `aprobar` (:251) | PUT `/ptcn` con `estado=APROBADA` | Sí, 1521 |
| Rechazar | AUTORIZAR | `onRechazar()` :329; dialog :255 | PUT `/ptcn` con `estado=RECHAZADA` | Sí, 1521 |
| Cancelar | MODIFICAR (cambia a ANULADA) | `onCancelar()` :337; dialog :259 | PUT `/ptcn` con `estado=ANULADA` | Sí, 1521 |

### B.3 Asistencia (170-172)

170 Marcaciones
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Agregar marcación manual | REGISTRAR | `confirmarCreacion()` marcaciones.component.ts:194 | MarcacionesService.add: POST `/mrcc` | No |
| Editar marcación | MODIFICAR | `confirmarEdicion()` :248 | .update: PUT `/mrcc` | No |
| Eliminar marcación | MODIFICAR | `eliminar()` :278 | .delete: DELETE `/mrcc/{codigo}` | No |

171 Importación de marcaciones - Importar
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Previsualizar archivo | OTRA (genera datos de lectura sin grabar; no se lista como modificación) | `previsualizar()` importacion-marcaciones.component.ts:112 | CargaMarcacionesService.previsualizar: POST `/crmr/previsualizar` (multipart) | No |
| Confirmar importación | REGISTRAR | `confirmar()` :129 | .confirmar: POST `/crmr/confirmar` (multipart) | No |
| Anular carga | MODIFICAR | `anular()` :152 | .anular: POST `/crmr/anular/{idCarga}` | No |

172 Horas extra
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Aprobar horas extra seleccionadas (en lote) | AUTORIZAR | `aprobarSeleccionadas()` horas-extra.component.ts:178 | HoraExtraService.aprobar: POST `/hrex/aprobar?usuarioRegistro=` (cuerpo: ids) | No |
Solo hay esa acción de escritura (seleccionar pendientes/limpiar/exportar son de lectura).

### B.4 Migración (174; 175 sin acciones, ver D)

174 Saldos de apertura
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Cargar archivo del corte | REGISTRAR | `cargar()` saldos-apertura.component.ts:94 | SaldoAperturaService.cargar: POST `/slap/cargar` | No |
| Validar corte | OTRA (valida, no escribe; ver nota) | `validar()` :139 | POST `/slap/validar` | No |
| Aplicar corte | AUTORIZAR (confirma y aplica los saldos) | `aplicar()` :157 | POST `/slap/aplicar` (no abrí la línea exacta; el servicio arma `/slap` + ruta, service:93) | No |
| Revertir corte | AUTORIZAR (deshace) | `revertir()` :172 | POST `/slap/revertir` | No |

### B.5 Procesos (176-186, 188-190, 192-193)

176 Períodos de nómina
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Crear período (alta en línea por mes) | REGISTRAR | `confirmarCreacion()` periodos-nomina.component.ts:199 | PeriodoNominaService.add: POST `/prdn` (no verificado el verbo exacto) | No |
| Validar | OTRA (verifica, no escribe) | `validar()` dash:189 | POST `/prdn/validar/{id}` | No |
| Calcular | REGISTRAR | `calcular()` :198 | POST `/prdn/calcular/{id}?usuario=` | No |
| Recalcular / Excluir / Reincorporar colaborador del período | MODIFICAR | `onRecalcularEmpleado` :413, `onExcluirEmpleado` :371, `onReincorporarEmpleado` :388 | PeriodoNominaService.recalcularEmpleado / excluirEmpleado / reincorporarEmpleado: POST `/prdn/...` (rutas no listadas una a una) | No |
| Aprobar período | AUTORIZAR | `aprobar()` :209 | POST `/prdn/aprobar/{id}?usuario=` (genera roles) | No |
| Contabilizar rol | AUTORIZAR (genera asiento) | `contabilizar()` :216 | POST `/prdn/contabilizar/{id}?usuario=` | No |
| Contabilizar provisiones | AUTORIZAR | `contabilizarProvisiones()` :233 | POST `/prdn/contabilizarProvisiones/{id}?usuario=` | No |
| Cerrar período | AUTORIZAR | `cerrar()` :297 | POST `/prdn/cerrar/{id}?usuario=` (escribe acumulados) | No |
| Reabrir período (pide motivo, `motivo-dialog`) | AUTORIZAR | `reabrir()` :322 | POST `/prdn/reabrir/{id}` cuerpo `{motivo}` | No |
| Descontabilizar (pide motivo) | AUTORIZAR/MODIFICAR | `descontabilizar()` :339 | POST `/prdn/descontabilizar/{id}` cuerpo `{motivo}` | No |
| Previsualizar asiento (rol/provisiones) | OTRA (solo lectura; no se lista) | `previsualizarRol/Provisiones` :251/255 | GET `/prdn/previsualizarAsiento/{id}/{tipo}` | Sí, 1533 |
(El verbo POST de las acciones por `proceso()` lo asumo del nombre del helper `proceso` (service:185); no leí la línea del `http.post`.)

177 Novedades del período
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Agregar novedad (fila, borrador) | REGISTRAR | `confirmarBorrador()` novedades-nomina.component.ts (add en :493) | NovedadNominaService.add: POST `/nvnm` | No |
| Editar novedad | MODIFICAR | `confirmarEdicion()` (update en :606) | PUT `/nvnm` | No |
| Eliminar novedad / Deshacer última fila | MODIFICAR | `eliminarFila()` (:659), `deshacerUltimaFila()` (:539) | DELETE `/nvnm/{id}` | No |
| Aprobar novedades seleccionadas | AUTORIZAR | `aprobarSeleccionadas()` (llamada en :695) | NovedadNominaService.aprobar: POST `/nvnm/aprobar?usuario=` | Sí, 1572 (solo muestra/oculta el botón; el componente no la reverifica al ejecutar) |

178 Novedades del mes (IESS)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nueva novedad | REGISTRAR | `nueva()` + `guardar()` del diálogo nueva-novedad-dialog (componente:487) | NovedadIessService.registrar: POST `/nvis/registrar` | No |
| Marcar enviada | AUTORIZAR (confirma envío al IESS) | `ejecutar('marcarEnviada')` (:447) | POST `/nvis/marcarEnviada/{codigo}` | No |
| Marcar aceptada | AUTORIZAR | `ejecutar('marcarAceptada')` | POST `/nvis/marcarAceptada/{codigo}` | No |
| Marcar rechazada (con motivo) | AUTORIZAR | `ejecutar('marcarRechazada')` (:437) | POST `/nvis/marcarRechazada/{codigo}` | No |
| Anular (con motivo) | MODIFICAR | `ejecutar('anular')` (:438) | POST `/nvis/anular/{codigo}` | No |
| Exportar batch IESS | REGISTRAR (genera archivo; marca envío) | `exportar(tipo)` (:535) | POST `/nvis/exportarBatch` | No |

179 Planilla de control (IESS): sin acciones de escritura en el componente (solo `exportarCsv()` :163; `PlanillaControlIessService` declara registrar/conciliar/pagar/etc. pero la pantalla no los usa). Ver D.

180 Planillas del IESS
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar planilla (diálogo con renglones) | REGISTRAR | `registrar(fila)` + `guardar()` de registrar-planilla-dialog | PlanillaIessService.registrar: POST `/plis/registrar` | No |
| Conciliar | AUTORIZAR | `conciliar(p)` | POST `/plis/conciliar/{id}` | No |
| Pagar (diálogo) | AUTORIZAR | `pagar(p)` + `confirmar()` de pagar-planilla-dialog | POST `/plis/pagar/{id}` | No |
| Reversar pago | MODIFICAR (revierte) | `reversarPago(p)` | POST `/plis/reversarPago/{id}` | No |
| Anular | MODIFICAR | `anular(p)` | POST `/plis/anular/{id}` | No |

181 Proyección de impuesto a la renta
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Proyectar (un colaborador) | REGISTRAR (genera proyección) | `proyectar()` proyeccion-ir.component.ts:116 | ProyeccionImpuestoRentaService.proyectar: POST `/pyir/proyectar` | No |
| Proyectar a todos | REGISTRAR | `proyectarTodos()` :133 | POST `/pyir/proyectarTodos/{anio}` | No |

182 Descuentos recurrentes
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Crear descuento (con su plan de cuotas) | REGISTRAR | `confirmarCreacion()` descuentos-recurrentes.component.ts:324 y :342 | DescuentoRecurrenteService.add: POST `/dsrc`; CuotaDescuentoService.add: POST `/ctds` | No |
| Generar propuesta de cuotas | OTRA (calcula en pantalla, no lo escribe todavía) | `generarPropuesta()` | local | No |
| Editar cuota | MODIFICAR | `confirmarEdicionCuota()` (:422) | CuotaDescuentoService.update: PUT `/ctds` | No |
| Eliminar cuota | MODIFICAR | `eliminarCuota()` (:438) | DELETE `/ctds/{codigo}` | No |

183 Roles de pago
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Regenerar roles del período | REGISTRAR | `regenerar()` roles-pago.component.ts:177 (botón visible por `puedeRegenerar()`) | RolPagoService.generar: POST `/rlpg/generar/{idPeriodo}` | No |
| Registrar recepción de roles | MODIFICAR (marca entrega) | `registrarRecepcion()` (:222) | POST `/rlpg/registrarRecepcion` | No |
| Verificar rol contra su nómina | OTRA (solo comprueba) | `verificar(rol)` :199 | GET/POST `/rlpg/verificar/{id}` | No |

184 Órdenes de pago
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Generar orden de pago | REGISTRAR | `generar()` ordenes-pago.component.ts | OrdenPagoNominaService.generar: POST `/rdpg/generar` | No |
| Confirmar (fecha de acreditación) | AUTORIZAR | `confirmar()` (:258) | POST `/rdpg/confirmar/{id}` | No |
| Actualizar pagos (sincronizar con tesorería) | MODIFICAR | `actualizarPagos()` (:281) | POST `/rdpg/sincronizarPagos/{id}` | No |
| Reenviar pago de un detalle | MODIFICAR | `reenviar()` (:349) | DetalleOrdenPagoNominaService.reenviar: POST `/drpg/reenviar/{idDetalle}` | No |
| Descargar archivo bancario | OTRA (genera y baja el archivo) | `descargarArchivo()` (:233) | `/rdpg/archivoBancario/{id}` | No |

185 Valores no pagados
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar valor no pagado (diálogo) | REGISTRAR | `registrar()` (:179) → `guardar()` del diálogo (:168) | ValorNoPagadoService.registrar: POST `/vnpg/registrar` | Sí, 1544 |
| Anular valor (con motivo) | MODIFICAR | `anular()` (:209-217) | POST `/vnpg/anular/{id}` | Sí, 1545 |

186 Pago de beneficios sociales
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Calcular/generar liquidación (décimo 3.º, 4.º, fondos de reserva) | REGISTRAR | `calcular()` (:257-260) | LiquidacionBeneficioSocialService.generarDecimoTercero / generarDecimoCuarto / generarFondosReserva: POST `/lqbs/generarDecimoTercero/{anio}`, `/lqbs/generarDecimoCuarto/{anio}/{region}`, `/lqbs/generarFondosReserva/{anio}` | No |
| Generar orden | REGISTRAR | `generar()` | OrdenBeneficioSocialService: POST `/odbs/generar` | No |
| Enviar a tesorería | AUTORIZAR | `enviarATesoreria()` | POST `/odbs/enviarATesoreria/{id}` | No |
| Confirmar pago | AUTORIZAR | `confirmarPago()` | POST `/odbs/confirmarPago/{id}` | No |
| Anular orden (con motivo) | MODIFICAR | `anular()` (:439) | POST `/odbs/anular/{id}` | No |

188 Liquidación (lista y form)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nueva liquidación (abrir form) | OTRA (navegación) | `nuevo()` list | navega | Sí, 1549 |
| Simular | OTRA (cálculo sin grabar) | `simular()` form:265 | LiquidacionService.simular: POST `/lqdc/simular` | No |
| Calcular (grabar el finiquito) | REGISTRAR | `calcular()` | POST `/lqdc/calcular` | No |
| Agregar / ajustar / quitar rubro (diálogo rubro-finiquito) | MODIFICAR | `agregarRubro()` :340-353, `ajustarRubro()` :384, `quitarRubro()` :407 | POST `/lqdc/{id}/rubro`; PUT `/lqdc/{id}/rubro/{idDetalle}`; DELETE `/lqdc/{id}/rubro/{idDetalle}` | No |
| Aprobar | AUTORIZAR | `ejecutar('aprobar')` :310 | POST `/lqdc/aprobar/{id}` | No |
| Ejecutar salida | AUTORIZAR | `ejecutar('ejecutarSalida')` :311 | POST `/lqdc/ejecutarSalida/{id}` | No |
| Contabilizar | AUTORIZAR | `ejecutar('contabilizar')` :312 | POST `/lqdc/contabilizar/{id}` | No |
| Pagar | AUTORIZAR | `pagar()` :517 | POST `/lqdc/pagar/{id}` | No |
| Anular (con motivo) | MODIFICAR | `anular()` :470 | POST `/lqdc/anular/{id}` | No |

189 Liquidaciones anteriores (ex-colaboradores)
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Registrar liquidación | REGISTRAR | `guardar()` form:550 | LiquidacionExternaService.registrar: POST `/lqex/registrar` | No (constante `undefined`) |
| Actualizar liquidación | MODIFICAR | `guardar()` form:551 | PUT `/lqex/actualizar` | No |
| Enviar a tesorería | AUTORIZAR | `enviarATesoreria()` form:607 | POST `/lqex/enviarATesoreria/{id}` | No |
| Sincronizar estado del pago | OTRA (actualiza estado desde tesorería) | `sincronizarPago()` form:625, list `actualizarEstado()` :155 | POST `/lqex/sincronizarPago/{id}?usuario=` | No |
| Anular (con motivo) | MODIFICAR | `anular()` form:685 | POST `/lqex/anular/{id}` | No |
| Repartir entre anterior y SAA / asignar cuenta / agregar-quitar concepto | MODIFICAR (edición del form antes de guardar) | métodos del form | local, se graba con registrar/actualizar | No |

190 Salidas oficiales
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Generar RDEP | REGISTRAR | `generarRdep()` salidas-oficiales.component.ts:126 | SalidaOficialService.generarRdep: POST `/slof/generarRdep/{anio}` | No |
| Registrar presentación (fecha) | MODIFICAR (confirma una presentación ya hecha) | `confirmarPresentacion()` | POST `/slof/registrarPresentacion/{id}` | No |

192 Anticipos a trabajadores
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Nuevo anticipo (diálogo) | REGISTRAR | `nuevoAnticipo()` :139 → `guardar()` anticipo-form-dialog:144 | AnticipoTrabajadorService.solicitar: POST `/ante/solicitar` | Sí, 1553 |
| Aprobar anticipo (diálogo aprobar-anticipo) | AUTORIZAR | `aprobar()` :235 → dialog :59 | .aprobar: POST `/ante/aprobar/{id}` | Sí, 1554 |
| Registrar devolución (diálogo registrar-devolucion) | REGISTRAR | `registrarDevolucion()` :213 → `registrar()` del diálogo | DevolucionAnticipoService.registrar: POST `/dvan/registrar` | **No** (existe 1555 RRH_DEVOLUCION_DE_ANTICIPO, sin ningún uso en el código) |
| Anular anticipo (con motivo) | MODIFICAR | `anular()` :266-273 | POST `/ante/anular/{id}` | Sí, 1556 |
| Cerrar por finiquito | AUTORIZAR | `cerrarPorFiniquito()` :193 | POST `/ante/cerrarPorFiniquito` | No |
| Anular una devolución (diálogo devoluciones-anticipo) | MODIFICAR | `anular()` dialog:126 | POST `/dvan/anular/{id}` | Sí, 1556 |
| Registrar nueva devolución desde el diálogo de devoluciones | REGISTRAR | `registrarNueva()` | (abre el diálogo de registrar devolución) POST `/dvan/registrar` | No |

193 Acreditar vacaciones
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Acreditar período anual | AUTORIZAR (proceso anual, con confirmación) | `confirmarYAcreditar()` → `acreditar()` componente:40-51 | SaldoVacacionesService.acreditar: POST `/sldv/acreditar` | No en esta pantalla (sí 1557 en el bloque de vacaciones-form) |
| Revertir acreditación | AUTORIZAR | `confirmarYRevertir()` | POST `/sldv/revertirAcreditacion` | No |

### B.6 Reportes (151, 152)

151 Super de Bancos
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Generar archivos G40-G51 del mes | REGISTRAR | `generarArchivos()` reportes-super-bancos.component.ts:459 | EjecucionReporteService.ejecutar: POST `/ejrc/ejecutar` | No |
| Regenerar archivos | MODIFICAR (re-ejecuta sobre la ejecución existente con `regenerar:true`) | `regenerarArchivos()` → `generarArchivos(true)` | POST `/ejrc/ejecutar` con `regenerar:true` | No |
| Validar / ver faltantes | OTRA (solo comprueba) | :566 / :541 | GET `/ejrc/validar/{id}`, `/ejrc/faltantes/{id}` | No |
| Descargar TXT | OTRA (descarga) | `descargarTxt`, `descargarTodosTxt` | — | No |
| Reportes del mes (B17, flujo de efectivo, estado financiero oficial) | REGISTRAR (generan datos/estructura) | `reportes-del-mes.component.ts` :508, :535, :552, :597 | POST `/esrp/generar`, `/esrp/archivo`, `/flef/generar`, `/flef/excel`, `/flef/comparativo`, estado oficial `encabezado/imprimir` (URL no verificada) | No |

152 Informes Mensuales
| Acción | Clase | Método | Servicio y URL | idPermiso |
|---|---|---|---|---|
| Generar los 3 reportes del período | REGISTRAR | `generar()` informes-mensuales-credito.component.ts:249 | EjccService.ejecutar: POST `/ejcc/ejecutar` | No |
| Regenerar (elimina la ejecución y vuelve a generar) | MODIFICAR | `regenerar()` :285 | EjccService.delete: DELETE `/ejcc/{codigo}` y luego `ejecutar` | No |
| Consultar, resumen financiero, exportar CSV/PDF | OTRA (lectura, no se lista) | — | GET `/ejcc/resumenFinanciero/{codigo}` | No |

## Sección C. Nodos hijos propuestos (ítem 3)

Lectura aplicada: C = abrir la pantalla; R = REGISTRAR; M = REGISTRAR + MODIFICAR; A = AUTORIZAR. Nombres en MAYÚSCULAS y sin tildes; padre = constante de la pantalla.

### C.1 Parametrización 154-166 (solo F3 = M; F4/F2/F1 = C)
Una columna usa distinto a las demás (F3), basta un nodo por pantalla que cubra REGISTRAR+MODIFICAR (no hay columna R sin M). Para las pantallas con remover (156, 157, 160 detalle, 161 detalle, 164) la eliminación va en el mismo nodo (M = REGISTRAR + MODIFICAR, y eliminar es MODIFICAR).

| Fila | Padre | Nodo propuesto | Cubre | Columnas |
|---|---|---|---|---|
| 154 | RRH_CONCEPTOS_DE_NOMINA 1498 | AGREGAR/EDITAR CONCEPTO DE NOMINA | agregar, editar | F3 |
| 155 | RRH_PARAMETROS_ANUALES 1499 | GUARDAR PARAMETROS ANUALES | guardar, duplicar año anterior | F3 |
| 156 | RRH_TABLA_DE_IMPUESTO_A_LA_RENTA 1500 | AGREGAR/EDITAR/ELIMINAR TRAMO DE IMPUESTO A LA RENTA | agregar, editar, eliminar | F3 |
| 157 | RRH_TOPES_DE_GASTOS_PERSONALES 1501 | AGREGAR/EDITAR/ELIMINAR TOPE DE GASTOS PERSONALES | idem | F3 |
| 158 | RRH_CAUSALES_DE_TERMINACION 1502 | AGREGAR/EDITAR CAUSAL DE TERMINACION | agregar, editar | F3 |
| 159 | RRH_CONFIGURACION_DE_NOMINA 1503 | GUARDAR CONFIGURACION DE NOMINA | guardar | F3 |
| 160 | RRH_FORMATOS_DE_MARCACION 1504 | AGREGAR/EDITAR FORMATO DE MARCACION | maestro y detalle | F3 |
| 161 | RRH_FORMATOS_DEL_ARCHIVO_BANCARIO 1505 | AGREGAR/EDITAR FORMATO DE ARCHIVO BANCARIO | maestro y detalle | F3 |
| 162 | RRH_DEPARTAMENTOS 1506 | AGREGAR/EDITAR DEPARTAMENTO | agregar, editar | F3 |
| 163 | RRH_CARGOS_Y_PUESTOS 1507 | AGREGAR/EDITAR CARGO | agregar, editar | F3 |
| 164 | RRH_DEPARTAMENTO_CARGO 1508 | AGREGAR/EDITAR/ELIMINAR DEPARTAMENTO-CARGO | agregar, editar, eliminar | F3 |
| 165 | RRH_TIPOS_DE_CONTRATO 1509 | AGREGAR/EDITAR TIPO DE CONTRATO | agregar, editar | F3 |
| 166 | RRH_TURNOS_Y_HORARIOS 1510 | AGREGAR/EDITAR TURNO | agregar, editar | F3 |

Nota: en 162-166 un único componente (`catalogo-rrh`) sirve las cinco pantallas; el nodo se decidiría con `data.catalogo` de la ruta.

### C.2 Personal y Asistencia (167-172)
| Fila | Padre | Nodo propuesto | Existe ya | Cubre | Columnas |
|---|---|---|---|---|---|
| 167 (C/M/M/R) | RRH_COLABORADORES 1512 | AGREGAR COLABORADOR (R) | No | alta mínima | F1 (R), F2, F3 |
| 167 | RRH_COLABORADORES 1512 | EDITAR COLABORADOR (M) | No | datos personales, cargas, gastos, conceptos fijos, novedades IESS, eliminar | F2, F3 |
| 167 | 1514 FORMULARIO_DE_CONTRATO / 1515 FORMULARIO_DE_CUENTA_BANCARIA | reutilizar | Sí (hijos de la ficha) | contratos/cuentas bancarias | segun matriz |
| 168 (C/M/M/R) | 1516 VACACIONES | reutiliza 1517 FORMULARIO_DE_VACACIONES para REGISTRAR; falta distinguir EDITAR | 1517 existe | nueva solicitud (R, F1) | F1, F2, F3 |
| 168 | 1516 | EDITAR SOLICITUD DE VACACIONES | No | editar solicitud | F2, F3 |
| 168 | 1516 | reutiliza 1518 APROBACION_DE_VACACIONES | Sí | aprobar, rechazar, anular aprobación | ver duda D |
| 169 (C/M/M/R) | 1519 PERMISOS_Y_LICENCIAS | reutiliza 1520 FORMULARIO_DE_PERMISO (REGISTRAR); EDITAR PERMISO nuevo | 1520 existe | nuevo / editar | F1 (R), F2, F3 |
| 169 | 1519 | reutiliza 1521 APROBACION_DE_PERMISOS | Sí | aprobar, rechazar, cancelar | ver D |
| 170 | 1523 MARCACIONES | AGREGAR MARCACION (R) | No | agregar | F1, F2, F3 |
| 170 | 1523 | EDITAR/ELIMINAR MARCACION (M) | No | editar, eliminar | F2, F3 |
| 171 | 1524 IMPORTACION_DE_MARCACIONES | CONFIRMAR IMPORTACION DE MARCACIONES (R) | No | confirmar importación | F1, F2, F3 |
| 171 | 1524 | ANULAR IMPORTACION DE MARCACIONES (M) | No | anular carga | F2, F3 |
| 172 | 1526 HORAS_EXTRA | APROBAR HORAS EXTRA (A) | No (1538 RRH_PROCESOS_HORAS_EXTRA es de otro padre y no se usa) | aprobar lote | F3 (A); F2 y F1 sin acción propia |

### C.3 Migración y Procesos
| Fila | Padre | Nodo propuesto | Cubre | Columnas |
|---|---|---|---|---|
| 174 (C/M/C/C) | 1528 SALDOS_DE_APERTURA | CARGAR SALDOS DE APERTURA | cargar, aplicar, revertir (según decisión de D), validar | F3 |
| 176 (A/M/SA/SA) | 1531 PERIODOS_DE_NOMINA | CREAR PERIODO DE NOMINA (R) | alta de período | F3 |
| 176 | 1531 | CALCULAR/EDITAR NOMINA DEL PERIODO (M) | calcular, recalcular, excluir, reincorporar | F3 |
| 176 | 1531 | CERRAR PERIODO DE NOMINA (A) | cerrar; reabrir y descontabilizar según D | F4 |
| 176 | 1531 | APROBAR/CONTABILIZAR PERIODO DE NOMINA (A) | aprobar período, contabilizar rol, contabilizar provisiones | F4 / F3 según D |
| 176 | 1532 / 1533 | reutilizar (abrir dash, previsualizar asiento) | Sí existen | F4, F3 |
| 177 (C/M/R/R) | 1534 NOVEDADES_DEL_PERIODO | AGREGAR NOVEDAD (R) | agregar | F1, F2, F3 |
| 177 | 1534 | EDITAR/ELIMINAR NOVEDAD (M) | editar, eliminar, deshacer | F3 |
| 177 | 1572 APROBAR_NOVEDAD | reutilizar | Sí (A) | aprobar | ver D |
| 178 (C/M/R/R) | 1535 NOVEDADES_DEL_MES_IESS | REGISTRAR NOVEDAD IESS (R) | nueva novedad | F1, F2, F3 |
| 178 | 1535 | EDITAR NOVEDAD IESS (M) | anular y marcar enviada/aceptada/rechazada, exportar batch (ver D) | F3 |
| 180 (C/M/R/R) | 1537 PLANILLAS_DEL_IESS | REGISTRAR PLANILLA DEL IESS (R) | registrar | F1, F2, F3 |
| 180 | 1537 | CONCILIAR/PAGAR/ANULAR PLANILLA DEL IESS (M) | conciliar, pagar, reversar, anular | F3 |
| 181 (C/M/C/C) | 1539 PROYECCION_DE_IMPUESTO_A_LA_RENTA | PROYECTAR IMPUESTO A LA RENTA | proyectar, proyectar a todos | F3 |
| 182 (C/M/C/C) | 1540 DESCUENTOS_RECURRENTES | AGREGAR/EDITAR DESCUENTO RECURRENTE | crear, editar/eliminar cuota | F3 |
| 183 (C/M/C/C) | 1541 ROLES_DE_PAGO | REGENERAR ROLES DE PAGO | regenerar, registrar recepción | F3 |
| 184 (C/M/C/C) | 1542 ORDENES_DE_PAGO | GENERAR ORDEN DE PAGO | generar, confirmar, actualizar pagos, reenviar | F3 |
| 185 (C/M/C/C) | 1543 VALORES_NO_PAGADOS | reutilizar 1544 REGISTRAR_VALOR_NO_PAGADO y 1545 MOTIVO | Sí existen | registrar / anular | F3 |
| 186 (C/M/C/C) | 1546 PAGO_DE_BENEFICIOS_SOCIALES | GENERAR PAGO DE BENEFICIOS SOCIALES | calcular, generar orden, enviar a tesorería, confirmar pago, anular | F3 |
| 188 (C/M/R/C) | 1548 LIQUIDACION | reutilizar 1549 FORMULARIO_DE_LIQUIDACION para abrir; faltan REGISTRAR LIQUIDACION (R: calcular) y EDITAR LIQUIDACION (M: rubros, anular) | 1549 existe | F2 (R), F3 (M) |
| 189 (C/M/R/C) | pantalla sin nodo | requiere nodo de la pantalla (propietario aún sin nombre en el árbol) y luego REGISTRAR LIQUIDACION ANTERIOR (R) y EDITAR LIQUIDACION ANTERIOR (M) | No | F2, F3 |
| 190 (C/M/R/C) | 1550 SALIDAS_OFICIALES | GENERAR SALIDA OFICIAL (R) y REGISTRAR PRESENTACION DE SALIDA OFICIAL (M) | No | F2 (R), F3 (M) |
| 192 (C/M/R/R) | 1552 ANTICIPOS_A_TRABAJADORES | reutilizar 1553 FORMULARIO_DE_ANTICIPO (R: solicitar), 1555 DEVOLUCION_DE_ANTICIPO (R: registrar devolución), 1554 APROBAR_ANTICIPO (A), 1556 MOTIVO (anular) | Sí existen | F1, F2 (R); F3 (M) |
| 193 (C/M/C/C) | 1557 ACREDITAR_VACACIONES | (se lee como M = acreditar y revertir) REGISTRAR/REVERTIR ACREDITACION DE VACACIONES | No | F3 |

### C.4 Reportes (151, 152; F4 y F3 M, F2 y F1 SA)
La pantalla ya es el nodo; F2/F1 con SA se resuelve con el nodo de la pantalla (1494, 1495). Para M frente a C no hay columna con C, así que no hace falta nodo hijo: M y C no coexisten. Si se quisiera distinguir, GENERAR REPORTE de cartera/super (R) y REGENERAR (M): nombres posibles GENERAR ARCHIVOS SUPER DE BANCOS y REGENERAR ARCHIVOS SUPER DE BANCOS (padre 1494), GENERAR INFORMES MENSUALES y REGENERAR INFORMES MENSUALES (padre 1495). Ninguna columna los usaría distinto, así que según la regla "nada que nadie use distinto" no se proponen.

## Sección D. Dudas de la matriz (ítem 4)

- 153: apunta a la misma pantalla que la 187 («Reportes de nómina», nodo 1547); en Reportes no hay nodo propio (menureportes:57-61). Si se quisiera un nivel distinto en Reportes que en RRH no se puede con un solo nodo.
- 153 / 187 / 173 / 191 son uniformes pero 173 tiene acciones de escritura (consolidar, corregir: resumen-diario.component.ts:163, 184, 202) y 191 tiene «Calcular» (utilidades.component.ts:137, POST `/utld/calcular`); las cuatro quedan en C para todos.
- 151/152: el nivel M no corresponde a un «modificar» propiamente dicho; las acciones son generar (registrar) y regenerar (borra la ejecución y vuelve a generar, informes-mensuales:285-297). No hay acción de autorizar ni de enviar: la pantalla solo genera y descarga archivos; el envío a la Superintendencia no está en el código revisado.
- 175: M para F3 pero la pantalla solo consulta y exporta (acumulados.component.ts:117-169; no hay add/update/delete en el componente aunque AcumuladoNominaService tiene `delete`, service:55).
- 179: R/M para F3/F2/F1 pero el componente solo tiene `exportarCsv()` (planilla-control-iess.component.ts:163); el servicio duplica registrar/conciliar/pagar/anular de `planilla-iess.service.ts` sin uso en la pantalla.
- 181: M en F3 pero la pantalla solo genera proyecciones (proyectar, proyectarTodos); no hay edición ni borrado.
- 154-166: F3 es M y las demás C; en pantallas sin eliminar (154, 158-163, 165, 166) M se reduce a agregar+editar. 164 es la única de 162-166 con «eliminar».
- 155 y 159: una sola acción «Guardar» (add o update según exista); no hay botón separado de registrar y modificar.
- 168 y 169: existen acciones de aprobación (nodos 1518 y 1521) pero la matriz no tiene A en ninguna columna (F4 C, F3 M, F2 M, F1 R); no queda dicho quién aprueba. Lo mismo en 192 (aprobar anticipo, nodo 1554) y 177 (aprobar novedad, nodo 1572, `puedeAprobar`, novedades-nomina.component.ts:219).
- 168: «Anular aprobación» devuelve saldo y borra la novedad creada (solicitud-vacaciones.service.ts:88); hoy usa el mismo nodo 1518 que aprobar.
- 170: F1 es R, F2/F3 son M. Hay acciones para distinguir REGISTRAR (agregar manual) de MODIFICAR (editar, eliminar), así que se cumple.
- 171: igual que 170: R (confirmar importación) frente a M (anular carga); se cumple.
- 172: A solo en F3, con F4 C y F2 M, F1 R. La pantalla tiene una sola acción de escritura (aprobar lote) y ninguna de registrar/modificar; los R y M de F1/F2 en «Horas extra» no tienen acción que los respalde. Además el nodo 1526 sigue colgando de ASISTENCIA (1522) y no de 1524 en el árbol de BD (permisos-rrh.ts:76).
- 176: F4 A pero sin M (A sin M donde autorizar normalmente exige registrar/calcular antes); F3 M pero el cierre (`cerrar`, dash:297) es A y F3 no lo tiene. Además la pantalla tiene varias acciones de tipo A además de «Cerrar»: aprobar período, contabilizar rol, contabilizar provisiones, reabrir, descontabilizar (periodo-nomina-dash.component.ts:209-339); el comentario de la matriz habla solo de «cerrar el período».
- 176: F2 y F1 SA; hoy el menú bloquea la entrada con 1531, pero la ruta `procesos/periodo/:codigo` no verifica y solo se verifica 1532 desde la lista; el botón Cerrar no verifica.
- 177: F2/F1 R y F3 M con 1572 (aprobar) distinguiendo solo mostrar el botón. Las novedades creadas por una solicitud de vacaciones no se pueden borrar desde la pantalla (comentario del commit reciente); no está relacionado con el nivel.
- 178: M para F3 pero las acciones «marcar enviada/aceptada/rechazada» son transiciones de estado (tipo AUTORIZAR), no modificaciones; la matriz no tiene A.
- 183: M para F3 y C para los demás; la pantalla no tiene «crear/editar rol»: solo regenerar, registrar recepción y verificar.
- 184: la acción «Confirmar» (acreditación) es AUTORIZAR; matriz sin A.
- 188: F2 R y F3 M, pero aprobar, ejecutar salida, contabilizar y pagar el finiquito son acciones A y la matriz no tiene A. F2 R implica poder calcular (registrar) pero no editar rubros ni anular (M).
- 189: SIN NODO; el menú no tiene `idPermiso` efectivo (permisos-rrh.ts:120-121), así que ninguna columna se puede hacer cumplir hoy. La fila 189 es R para F2 y C para F4/F1.
- 190: «Registrar presentación» no cambia datos de la salida más que una fecha; la matriz F3 M frente a F2 R: R = generar RDEP, M = registrar presentación; se puede cumplir, pero no hay edición.
- 192: F2 y F1 R, F3 M, F4 C. Hay A (aprobar anticipo, nodo 1554) y cerrar por finiquito que la matriz no cubre; el nodo 1555 DEVOLUCION_DE_ANTICIPO existe pero el código no lo usa.
- 193: M para F3, sin acción de modificar; las acciones son acreditar y revertir (A). Además el menú muestra un chip de aviso hacia esta pantalla (menurecursoshumanos.component.ts:57-61) con el mismo nodo.
- 174: M para F3 pero las acciones son cargar (R) y aplicar/revertir (A), no hay modificar.
- 186: M para F3; las acciones «enviar a tesorería» y «confirmar pago» son A, sin columna A en la matriz.
- 160/161: el comentario/ítem es una sola fila para maestro y detalle; con dos tablas, un solo nodo no distingue «editar cabecera» de «editar detalle».
- 162-166 se resuelven con el mismo componente `catalogo-rrh`; el nodo se decide por `data.catalogo`, no por la ruta, y el componente no consulta permisos.

## Resumen de verificación
- 43 filas mapeadas; SIN NODO: 1 (189); NO ENCONTRADA: 0.
- Pantallas con sección B: 39 (uniformes omitidas: 153, 173, 187, 191).
- Cosas no verificadas (marcadas en el texto): verbos HTTP exactos de `add/update/delete` en servicios de 154-166; `proceso()` de periodo-nomina (se asume POST); la URL exacta del estado financiero oficial; la ruta del dash de períodos.


---

