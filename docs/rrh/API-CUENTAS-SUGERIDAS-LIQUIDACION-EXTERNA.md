# Contrato: cuentas sugeridas por plantilla para la liquidación de ex trabajadores (P3 H05, puntos 1 y 2)

**Equipo 2 (`omen-saa-2`), 2026-11-29.** BE `omen2-p3-rhh` (993c6bc9). Diseño:
`saaBE/docs/logica-negocio/general/P3-E2-DISENO-CORTO-POR-ITEM.md`, H05. **BE y FE van en el mismo EAR.**

## Por qué
`liquidacion-externa.ts` (~l.76-94, `CUENTAS_SUGERIDAS_POR_CONCEPTO`) sugiere cuentas **escritas como número en el
código**: 2514, 2.5.08 y 2.5.09, que son las provisiones del personal **activo**. Cuando hay una sola sugerencia, la
asigna sola. Eso viola la regla de plantillas y es el origen del caso D-202: un finiquito de ex trabajador consumió
provisiones del activo. **El mapa se elimina.**

## Endpoint: `GET /rest/lqex/cuentasSugeridas/{idEmpresa}`
No lleva cuerpo ni query. `idEmpresa` es la empresa de la sesión.

**200:**
```json
{
  "sugerencias": [
    { "tipoConcepto": 3, "idPlanCuenta": 123, "cuentaContable": "2.5.02…", "nombreCuenta": "…", "lineaPlantilla": 46 }
  ],
  "avisos": ["texto", "…"]
}
```
- **Conceptos** (`RhhConceptoLiquidacionExterna`):
  - 2 (vacaciones no gozadas), 3 (décimo tercero) y 4 (décimo cuarto) van a la **línea 46**, la provisión de la
    administración anterior (2.5.02);
  - 6 (bonificación por desahucio) va a la línea 60;
  - 7 (indemnización por despido) va a la línea 61.
  
  Los demás conceptos **no traen entrada**: el usuario elige la cuenta a mano, como cualquier campo sin sugerencia.
- **Nunca devuelve** las provisiones del personal activo, las líneas 40, 41 y 42.
- **Sin la línea configurada** (falta el `e2-121`), o con la cuenta marcadora, el concepto no aparece y llega **un
  aviso** que nombra la línea 46.
- **Sin plantilla de liquidación configurada:** `sugerencias` llega vacío, con un aviso.
- **500** solo ante un fallo inesperado, con texto.

## Qué hace el FE (`rrh/model/liquidacion-externa.ts` y `liquidacion-excolaboradores-form.component.ts`)
1. **Elimina `CUENTAS_SUGERIDAS_POR_CONCEPTO`** y todo número de cuenta literal.
2. **Pide las sugerencias al cargar el formulario:** una llamada por empresa, que se cachea en el componente.
3. **Por cada `tipoConcepto` presente,** sugiere esa cuenta con `idPlanCuenta`. Con una sola sugerencia la puede
   asignar sola, como hoy. Un concepto sin entrada queda **sin cuenta**, para que el usuario la elija.
4. **Muestra los `avisos`:** un aviso no bloqueante en el formulario o un snackbar.
5. **Si la llamada falla,** el formulario sigue funcionando sin sugerencias, con un aviso del error. No bloquea.

Se pierden las sugerencias que el mapa daba para los conceptos 1, 22, 23, 24 y 25. Lo hace a propósito el BE: no hay
una línea de plantilla equivalente de una sola cuenta, y la equivalencia no se inventa.

---

## Cambio por H05 (3), opción B (decisión del usuario, 2026-11-29). BE `omen2-p3-h05-reparto` fdee7a94
Cada concepto del 2 al 6 se reparte entre **«anterior al SAA»** (2.5.02, línea 46) y **«SAA»** (la provisión del
concepto). El corte es la fecha de arranque del SAA, 2025-06-01. **El operador digita las dos partes**, y el FE solo
propone el reparto.

### Endpoint: `GET /rest/lqex/cuentasSugeridas/{idEmpresa}?fechaSalida=yyyy-MM-dd`
- `fechaSalida` es opcional: es la fecha de salida de la liquidación. Sin ella, o antes del corte, solo sale la parte
  anterior. Un formato inválido da **400**.
- **200:**
```json
{ "sugerencias": [ { "tipoConcepto": 3, "idPlanCuenta": 1, "cuentaContable": "…", "nombreCuenta": "…",
                     "lineaPlantilla": 46, "parte": "ANTERIOR" },
                   { "tipoConcepto": 3, "idPlanCuenta": 2, "cuentaContable": "…", "nombreCuenta": "…",
                     "lineaPlantilla": 40, "parte": "SAA" } ],
  "avisos": ["…"],
  "fechaArranqueSaa": "2025-06-01",
  "salidaDesdeElCorte": true }
```
- `parte` puede ser `ANTERIOR` (línea 46), `SAA` (40, 41, 42, 43, 45) o `UNICA`, que es el concepto 7 en la línea 61.
- **Antes del corte, o sin fecha:** los conceptos del 2 al 6 traen **una** sugerencia, ANTERIOR.
- **Desde el corte:** traen **dos**, ANTERIOR y SAA.
- **Línea sin configurar:** esa sugerencia no sale, y va un aviso que nombra la línea.

### Qué hace el FE en el formulario
1. **Pide las sugerencias con `fechaSalida`** y las vuelve a pedir cuando esa fecha cambia.
2. **Con dos sugerencias para un concepto, NO asigna la cuenta sola.** Cuando `salidaDesdeElCorte`:
   - al elegir un concepto del 2 al 6, ofrece **«Repartir entre anterior y SAA»**, que agrega **dos filas del mismo
     concepto**, cada una con su cuenta sugerida, ANTERIOR y SAA;
   - el operador puede seguir con una sola fila;
   - la descripción de cada fila dice «(anterior al SAA)» o «(SAA)».
3. **Ayuda editable de reparto por días.** Con el valor total del concepto, se propone
   `anterior = total × díasAntes ÷ díasTotal` y `SAA = total − anterior`, redondeados a 2 decimales y con la diferencia
   en la parte SAA. La ventana de cada concepto es:

   | Concepto | Ventana |
   |---|---|
   | décimo tercero | 1-dic al 30-nov |
   | décimo cuarto | 1-ago al 31-jul (Sierra) |
   | vacaciones y fondos de reserva | desde el último aniversario por `fechaIngreso`, si está; si no, desde el inicio del año de servicio |
   | desahucio | años de servicio |

   - En todos, el inicio es `max(inicio de la ventana, fechaIngreso)` y el fin es `fechaSalida`.
   - El corte sale de `fechaArranqueSaa`, **nunca escrito en el código**.
   - **Es solo una propuesta:** el operador puede cambiar los dos valores. El FE no bloquea por la proporción.
4. **Muestra los `avisos`.**
5. **El rechazo del BE** llega en `enviarATesoreria` como texto con el concepto y las líneas permitidas. Se muestra el
   texto del servidor. Y si la respuesta de `enviarATesoreria` trae `avisos`, también se muestran.
