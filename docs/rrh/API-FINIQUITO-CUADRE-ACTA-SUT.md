# Finiquito: cuadre con el acta del Ministerio (SUT)

Equipo omen-saa-2. Fecha: 2026-12-02. Pedido del usuario: «que la liquidación cuadre al centavo».

Caso real: el finiquito del LQDC 41 contra el acta del SUT del 13-nov-2026. Las diferencias están explicadas una por una en `saaBE/docs/logica-negocio/rhh/sql/e2-128`. Las de **datos** se corrigen con los scripts e2-129 (acumulados de enero y marzo) y e2-130 (causal de renuncia y anticipo de apertura). Este documento cubre las del **sistema**. Rama: `omen2-finiquito-anular-pagar` en los dos repos, sobre lo ya entregado.

## S1. Vacaciones contadas dos veces (BE)

`calculaFiniquito`, en el tramo de vacaciones, suma tres partes:

1. el saldo de `SLDV`;
2. los meses cerrados que no se acreditaron;
3. los días del mes de salida.

Pero la acreditación de vacaciones ya puede haber acreditado hasta la fecha de salida. En el caso real, el banner dice «Última acreditación: corte 13/11/2026», y el `SLDV` de 2026 trae 13.0417 días, que son 10 meses más 13 días. Entonces el tramo 3 vuelve a sumar los 13 días: 0.5417 días.

**Regla:** los tramos 2 y 3 cuentan solo los días **posteriores al corte de la última acreditación** que ya entró en el saldo. Si el corte es igual o posterior a la fecha de salida, los dos tramos dan 0.

El BE averigua dónde guarda la acreditación su fecha de corte; el banner la lee de algún lado. Esperado en el caso real: **15.1717 días**, igual que el acta.

## S2. Fondo de reserva pendiente (BE)

El finiquito no tiene fondo de reserva. El acta paga el de los días pendientes del mes de salida: 303.33 × 8.33 % = 25.27.

**Regla:** se usa el mismo criterio del rol para el fondo de reserva del colaborador:

- el derecho desde el aniversario (`fechaAniversarioFondosReserva`);
- el porcentaje del parámetro del año;
- si se mensualiza o se acumula en el IESS.

Se aplica sobre la remuneración pendiente de los días con derecho.

- **Si se mensualiza:** es un rubro de INGRESO del finiquito.
- **Si se acumula en el IESS:** es un rubro INFORMATIVO, que no suma al neto, porque el empleador lo paga al IESS.

Rol del motor nuevo: `FINIQUITO_FONDO_RESERVA`, con su concepto semilla y su línea en la plantilla de liquidación. Si hace falta una línea nueva, el árbitro escribe el script de semilla con la cuenta que dé el contador; **nunca un número de cuenta en el código**.

## S3. Descuentos recurrentes como rubros (BE)

Hoy `calculaFiniquito` suma `saldoDescuentos(...)` al total de descuentos **sin generar rubro**. La pantalla y el acta muestran menos descuentos de los que se restan. Y el asiento tampoco los ve: `contabilizarLiquidacion` arma el HABER con los rubros EGRESO más el neto, así que no cuadraría.

**Regla:**

- Por cada descuento recurrente vigente con saldo, se genera un rubro EGRESO con su concepto (`DSRC.CPNMCDGO`), una descripción legible (por ejemplo «Anticipo ANTE-201») y el valor del saldo.
- Se elimina la suma aparte, para que nada se reste dos veces.
- En la contabilización, cada uno va a la línea que usa el rol para ese mismo concepto. Si no hay una regla por concepto, va a `CUENTAS_POR_COBRAR_EMPLEADOS`, como hoy.
- El BE verifica cómo contabiliza el rol esos conceptos y lo replica.

## S4. Rubros manuales y ajuste de un rubro (BE + FE + DDL)

El acta puede llevar valores que el cálculo no tiene: la bonificación voluntaria, el préstamo quirografario del mes o una diferencia de centavos del SUT. Para que cuadre **al centavo**, en estado CALCULADA se permite:

- **agregar** un rubro manual (concepto, descripción, valor);
- **ajustar** el valor de un rubro calculado, con un motivo obligatorio.

Los totales y el neto se recalculan. Al aprobar, todo queda fijo.

**DDL e2-131** (la autorización está en el pedido del usuario de «todos los cambios»; el árbitro lo escribe), en `RHH.TMLQ`:

| Columna | Tipo | Uso |
|---|---|---|
| `TMLQMNAL` | VARCHAR2(1) | `S` si el rubro es manual |
| `TMLQVLCL` | NUMBER(18,2) | El valor que dio el cálculo, cuando se ajustó |
| `TMLQMTAJ` | VARCHAR2(300) | El motivo del rubro manual o del ajuste |

**Endpoints** en `/rest/lqdc`, todos con `?usuarioRegistro=` y solo en estado CALCULADA:

- `POST /{id}/rubro`, con body `{ "idConcepto", "descripcion", "valor", "motivo" }`.
- `PUT /{id}/rubro/{idDetalle}`, con body `{ "valor", "motivo" }`: ajusta un rubro y guarda el valor original en `TMLQVLCL`.
- `DELETE /{id}/rubro/{idDetalle}`: solo para rubros manuales.

Cada uno responde con el finiquito y sus rubros.

**Recalcular** conserva los rubros manuales y **descarta los ajustes**: un recálculo vuelve a los valores del cálculo, y eso se avisa en la pantalla.

**Conceptos permitidos:** los de tipo INGRESO o EGRESO de la empresa que tengan un rol del motor `FINIQUITO_*` o la marca de «manual de finiquito». El BE propone la forma, con un concepto semilla «Bonificación voluntaria».

- **Bonificación voluntaria:** no aporta al IESS (el acta la deja fuera del 9.45 %). Si es gravada para el impuesto a la renta lo dice el contador; mientras tanto, queda marcada como no gravada y configurable en el concepto.
- **Préstamo quirografario:** se ingresa como rubro manual EGRESO, con el concepto que usa el rol para ese descuento.

Su contabilización va a la línea de su concepto. Si falta una línea, va al script de semilla del árbitro.

## S5. Pantalla de causales (FE)

Grabar una causal desde RRHH → Parametrización → Causales de terminación da «Error al procesar la operación». El FE reproduce el error, encuentra la causa en el cuerpo de la respuesta HTTP y la corrige.

Si la causa está en el BE (por ejemplo, Jackson rechaza campos de etiqueta como `desahucioLabel`, porque ninguna entidad de rhh ignora propiedades desconocidas), lo reporta al árbitro con la evidencia y no lo arregla del lado equivocado.

Además, la pantalla debe mostrar el mensaje real del error, no el genérico.

## S6. Pantalla del finiquito (FE)

- Botón «Agregar rubro», con un diálogo de concepto, descripción, valor y motivo.
- Por rubro: «Ajustar» (valor y motivo) y, si es manual, «Quitar». Solo en CALCULADA.
- Un rubro ajustado muestra el valor calculado tachado y el valor nuevo, con el motivo en un tooltip.
- Los descuentos de S3 aparecen como rubros con su descripción.
- Aviso al recalcular: «Los ajustes se descartan; los rubros manuales se conservan».

## Resultado esperado en el caso real

Después de correr e2-129 y e2-130, y con S1 a S4:

1. Recalcular el finiquito con la fecha de salida del 13-nov-2026.
2. Agregar la bonificación voluntaria (612.61) y el préstamo quirografario (13.47).
3. Si queda una diferencia de centavos en vacaciones contra el SUT, ajustar ese rubro con el motivo «Cuadre con el acta SUT».

**Ingresos:**

| Rubro | Valor |
|---|---|
| Remuneración pendiente | 303.33 |
| Desahucio | 175.00 |
| Fondo de reserva | 25.27 |
| Décimo tercero | 666.94 |
| Décimo cuarto | 137.91 |
| Vacaciones | 353.96 |
| Bonificación voluntaria | 612.61 |
| **Total ingresos** | **2,275.02** |

**Descuentos:**

| Rubro | Valor |
|---|---|
| IESS | 28.66 |
| Anticipo | 665.13 |
| Préstamo quirografario | 13.47 |
| **Total descuentos** | **707.26** |

**Neto: 1,567.76**, igual que el acta.

## Decisiones tras verificar el código (2026-12-02, BE + árbitro)

- **S1.** El corte de la acreditación está en `RHH.CRVC.CRVCFCCR`, por empresa y año, no en `SLDV`.
  - Se toma la última corrida OK del año de la salida, solo si es de modalidad DEVENGO_MENSUAL y el colaborador tiene `SLDV` de ese año. Así no cuenta una corrida revertida.
  - El corte efectivo es el menor entre el corte y el fin del contrato.
  - En modalidad ANIVERSARIO, o sin corrida, se calcula como hasta hoy.
- **S2.** Se usa el rol del motor que ya existe, **26 = FINIQUITO_FONDOS_DE_RESERVA**.
  - Si el fondo se acumula en el IESS, el rubro es INFORMATIVO, queda fuera del neto y fuera del asiento del finiquito, porque se paga por la planilla del IESS.
  - Si se mensualiza, va a la línea 5 (GASTO_FONDOS_DE_RESERVA), la misma del rol.
- **S3.** Hoy `comprobarCuadre` **falla** siempre que hay saldo de descuentos.
  - Cada EGRESO va a la línea del rol según su concepto (`lineaDeDescuento`): quirografario a la 12, hipotecario a la 19, retención judicial a la suya y el resto a CxC empleados (14).
  - **Se corrige además el aporte personal**: iba a CxC empleados y pasa a la línea de IESS por pagar del rol.
- **S4.** Rol del motor nuevo **40 = FINIQUITO_MANUAL**, para el concepto «Bonificación voluntaria». El PDTR lo siembra el árbitro, con un control de que esté libre.
  - Conceptos permitidos: INGRESO o EGRESO con roles 23 a 31, 39 o 40, o con los roles de descuento del rol: 12, 13, 14, 15 y 16.
- **Semillas, a cargo del árbitro:**
  - las líneas 5, 12, 19, la de retención judicial y la del aporte personal en la plantilla de liquidación;
  - el PDTR 40 y el concepto «Bonificación voluntaria».
  - Las cuentas las da el contador.

### Contrato fijado para S4 (2026-12-02)

- `DetalleLiquidacion` en el JSON:
  - `manual`: "S" o "N", desde `TMLQMNAL`;
  - `valorCalculado`: null si el rubro no se ajustó, desde `TMLQVLCL`;
  - `motivoAjuste`: desde `TMLQMTAJ`.
- `GET /rest/lqdc/conceptosManuales?idEmpresa=` devuelve `List<ConceptoNomina>` con los conceptos permitidos. Si el BE lo saca de la empresa del finiquito, la variante es `GET /rest/lqdc/{id}/conceptosManuales`.
- En la pantalla, los EGRESO llevan una marca visible de descuento.
