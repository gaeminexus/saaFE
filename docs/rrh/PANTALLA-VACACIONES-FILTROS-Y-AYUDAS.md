# RHH: pantalla de Vacaciones — filtros que funcionen y botones que se expliquen (laptop2, 2026-12-23)

Equipo `lap-saa-2`. Pedido del usuario: «los filtros de búsqueda no funcionan correctamente, solo busca los
empleados por número de cédula, al escoger el estado TODAS se desaparece el texto. Que aparezcan los textos sobre los
botones y que expliquen lo que va a realizarse. Que los filtros por fecha funcionen […] si quiero ver las solicitudes
de un mes, que aparezcan todos los empleados que cumplan las condiciones».

**Solo FRONTEND.** El backend no cambia: `selectByCriteria` de `slct` ya acepta `DATE` con `IGUAL`, `MAYOR_IGUAL`,
`MENOR_IGUAL` y `BETWEEN` (`EntityDaoImpl` l.~267, `LocalDate.parse` con `yyyy-MM-dd`).

Archivos: `saaFE/src/app/modules/rrh/forms/gestion/vacaciones/vacaciones-list.component.{ts,html}` y, solo para el
punto 6, `rrh/forms/procesos/novedades-nomina/novedades-nomina.component.{ts,html}`.

## Lo que pasa hoy (leído en el código)

- **Colaborador:** «Identificación» hace `LIKE` sobre `empleado.identificacion`, y «Código empleado» busca por el
  código interno, que el usuario no conoce. La tarjeta «Saldo de vacaciones» también busca solo por identificación
  (`buildEmpleadoCriteria`).
- **Estado:** se usa `app-inline-autocomplete` con `etiquetaVacio="Todos"`. Al elegir «Todos», el valor queda `null`
  y el campo se ve vacío. Además, el filtro arranca en «Solicitada», así que las aprobadas no salen si no se cambia.
- **Fechas:** hay cuatro campos, inicio desde/hasta y fin desde/hasta. Para ver «las vacaciones de diciembre» hay que
  adivinar cuál usar. Una solicitud del 28-nov al 3-dic no sale filtrando el inicio en diciembre.
- **Acciones:** cinco íconos sin texto (ver, editar, aprobar, rechazar, cancelar), todos visibles en todas las filas,
  aunque la acción no aplique al estado.

## Cambios

1. **Colaborador por cédula o nombre.**
   - Reemplazar «Identificación» y «Código empleado» por un solo filtro **«Colaborador»**, con el mismo
     `app-inline-autocomplete` y el mismo `buscarPor` que ya usa `vacaciones-form` («Escriba cédula o nombre»).
     Copiar de ahí la carga de empleados acotada a la empresa.
   - Al elegir uno, el criterio es `empleado.codigo IGUAL`. Vacío = todos los colaboradores.
   - **La tarjeta «Saldo de vacaciones»** usa el mismo selector en vez del campo de identificación, y al elegir carga
     el saldo (`loadSaldo`). Se quita el botón «Buscar» de la tarjeta, o queda solo si el selector lo necesita.
2. **Estado.**
   - Un `mat-select` con las opciones **«Todos»**, Solicitada, Aprobada, Rechazada y Anulada. «Todos» se ve escrito y
     no agrega criterio.
   - El valor inicial y el de «Limpiar» es **«Todos»**.
3. **Fechas por periodo.** Se reemplazan los cuatro campos por:
   - **«Mes»**, un selector opcional mes/año. Al elegirlo llena «Desde» y «Hasta» con el primer y el último día de
     ese mes;
   - **«Desde»** y **«Hasta»**, que traen las solicitudes **cuyo rango toca el periodo**:
     - con los dos: `fechaDesde MENOR_IGUAL hasta` **y** `fechaHasta MAYOR_IGUAL desde`;
     - solo «Desde»: `fechaHasta MAYOR_IGUAL desde`;
     - solo «Hasta»: `fechaDesde MENOR_IGUAL hasta`;
   - «Año» se queda igual. Si se llena junto con «Desde»/«Hasta», se aplican los dos.
   - Las fechas van como `yyyy-MM-dd` (`toISODateOrEmpty`, que ya existe). Revisar que escribir la fecha a mano sin
     el calendario también la tome; hoy hay `capturar*Raw` y `sync*FromRaw` para eso: conservar ese mecanismo.
   - Sin colaborador, el filtro trae a **todos** los colaboradores que cumplan.
4. **Textos en los botones.**
   - Cada botón de Acciones lleva `matTooltip`, que explica lo que va a hacer:
     - Ver: «Ver la solicitud sin modificarla».
     - Editar: «Modificar fechas u observación (solo mientras está Solicitada)».
     - Aprobar: «Aprobar: descuenta los días del saldo y crea la novedad “Vacaciones pagadas” en el periodo de
       nómina».
     - Rechazar: «Rechazar la solicitud pendiente: no descuenta días ni crea novedad».
     - Cancelar: con la solicitud **Aprobada**, «Anular la aprobación: borra la novedad de vacaciones pagadas,
       devuelve los días al saldo y deja la solicitud ANULADA (no se puede volver a aprobar; cree una nueva)»; con la
       solicitud **Solicitada**, «Anular la solicitud pendiente».
   - **Cada botón se muestra solo si la acción aplica al estado.** Usar las mismas reglas que ya tiene el componente
     (`canCancelar`, las de aprobar, rechazar y editar). Si una regla no existe, **repórtalo y no la inventes**.
   - Los botones de la barra (Limpiar, Buscar, Nueva solicitud) y el de la tarjeta de saldo también llevan tooltip.
   - El título del diálogo de cancelar una aprobada dice «Anular aprobación», no «Cancelar solicitud».
5. **Ordenar por** y **Aprobador** quedan como están.
6. **Novedades de nómina: proteger las líneas que vienen de una solicitud.**
   - En la tabla de captura, una fila cuyo concepto es «Vacaciones pagadas» y cuya descripción empieza con
     «Solicitud de vacaciones #» **no se puede borrar**: el botón se deshabilita y el tooltip dice «Esta novedad la
     creó la solicitud de vacaciones #N. Para corregirla, anule la aprobación en Gestión → Vacaciones».
   - Si se borrara aquí, los días no volverían al saldo y después la solicitud no se podría anular.
   - El resto de la pantalla no cambia.

## Verificación

- `ng build --configuration development` sin errores.
- **Sin probar en el navegador:** lo prueba el usuario. Casos:
  - filtrar diciembre de 2026 sin colaborador, con estado «Todos» → salen las cuatro de diciembre (#81 a #84);
  - escribir un apellido en «Colaborador» → aparece en la lista;
  - elegir «Todos» → el texto se ve;
  - pasar el mouse por cada botón → sale el texto;
  - una solicitud Aprobada no muestra Aprobar, Rechazar ni Editar.

## Agregado (2026-12-23, tarde) — Novedades: las anuladas no se ofrecen para aprobar

**Caso.** Al anular la aprobación de las solicitudes #83 y #84, sus novedades quedaron con `estado = 0` y
`aprobada = 'N'`, como debe ser. Pero `novedades-nomina.component.ts` l.~182 arma «Por aprobar» con
`aprobada !== 'S'`, **sin mirar el estado**. Por eso las ofrece para aprobar. El backend las rechaza («No se
pudieron aprobar las novedades seleccionadas»), y el usuario cree que algo anda mal.

7. **FRONTEND, `novedades-nomina.component.{ts,html}`:**
   - `pendientesAprobar` = `aprobada !== 'S'` **y** `estado` activo (`ESTADO_ACTIVO`, la constante que ya usa el
     componente). Las anuladas no entran en «Por aprobar» ni en «Seleccionar todas las pendientes».
   - En Captura, la etiqueta de la columna «Entra» para una fila con `estado` distinto de activo dice **«No ·
     anulada»**, en vez de «No · sin aprobar».
   - La fila anulada no se puede editar ni borrar. Tooltip: «Novedad anulada: no entra en el rol».
   - Revisar que «Entra» (l.~58) ya excluye las inactivas. Hoy lo hace.

8. **FRONTEND, `periodo-nomina-dash.component.ts` l.~169.** El aviso «Este período tiene N novedad(es) sin aprobar»
   cuenta `aprobada !== 'S'` sin mirar el estado. Por eso cuenta las anuladas de las solicitudes #83 y #84. Debe
   contar solo las activas: `aprobada !== 'S'` y `estado` activo, el mismo criterio del punto 7. Si el `.spec.ts`
   del componente cubre ese aviso, agregarle un caso con una anulada.
