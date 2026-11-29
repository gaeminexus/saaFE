# L-6 — Paso de «datos faltantes» antes de generar las G

**Equipo 2 (`omen-saa-2`), 2026-11-28.** Pedido del líder: versión de producción del lunes 30-nov
(`AUDITORIA-CONTROLES-VERSION-PRODUCCION.md` §3.1 L-6, filas J10, I03 e I04). Rama BE `omen2-l6-datos-faltantes`
y rama FE `omen2-l6-fe-datos-faltantes`. Lo integra `omen-saa-1-arb`.

> ⚠️ **Esta rama se apila sobre L-3 y L-5.** Las tres tocan `GeneracionReportesServiceImpl` (L-3 y L-6), y L-6
> usa el helper `DatosPersonalesG` de L-5. Antes de programar, el árbitro del equipo 2 mergea en esta rama
> `omen2-l3-validacion-g-bloquea` y `omen2-l5-fuente-unica-g41-g45`, ya commiteadas. **Integrar L-6 trae L-3
> y L-5.**

## 1. Servicio nuevo: `DatosFaltantesGService` (`rpr`)

`@Local` `com.saa.ejb.rpr.service.DatosFaltantesGService` + `@Stateless` `...serviceImpl.DatosFaltantesGServiceImpl`.

`ResultadoFaltantesG listar(Long mes, Long anio) throws Throwable`

### El universo: los mismos sujetos que van a entrar a las G del mes
**No se inventa una consulta.** Se usan las mismas selecciones que usan los generadores, llamando a los mismos
servicios o DAO con los mismos parámetros de corte:
- **G41/G42:** los partícipes con saldo de cuenta al corte. Es la selección que arma `GeneracionG42ServiceImpl`,
  de la que la G41 toma su universo (`g42`).
- **G43:** los cesantes o liquidados del mes. Es la selección de `GeneracionG43ServiceImpl`.
- **G44:** los jubilados. Es la selección de `GeneracionG44ServiceImpl`.
- **G45/G46:** los sujetos de crédito del mes. Es la selección de `GeneracionG45ServiceImpl`.

Si alguna de esas selecciones solo existe **dentro** del método `generar` y no se puede llamar sin grabar nada,
se extrae a un método de lectura sin cambiar su lógica. Si extraerla obliga a cambiar la lógica, **parar y
reportar**: no se duplica la consulta a mano.

### Qué se marca como faltante

| Estructuras | Campo (`campo`) | Faltante si… |
|---|---|---|
| G41, G45 | `FECHA_NACIMIENTO` | `DatosPersonalesG.fechaNacimiento(ficha, extr)` da nulo (vacía, de relleno antes de 1901 o futura, en la ficha y en EXTR) |
| G41, G45 | `GENERO` | `DatosPersonalesG.genero(...)` da nulo |
| G41, G45 | `ESTADO_CIVIL` | `DatosPersonalesG.estadoCivil(...)` da nulo |
| G41 | `FECHA_INGRESO_FONDO` | `DatosPersonalesG.fechaIngreso(prtcfcif, primerAporte)` da nulo: sin `PRTCFCIF` **y** sin aportes |
| G43 | `FECHA_SALIDA` | `PRTC.PRTCFCSL` nula: la G43 inventaría la fecha de término como la de liquidación menos un día (`GeneracionG43ServiceImpl` ~l.218) |
| G44 | `FECHA_JUBILACION` | la fecha de jubilación que lee la G44 es nula: la G44 pondría el relleno 01/01/2026 (`GeneracionG44ServiceImpl` ~l.198-207 y ~l.333-342) |

- Un partícipe que entra a varias G sale **una vez por campo**, con todas sus estructuras en `estructuras`.
- No se agrega ninguna otra regla, como ubicación o patrimonio: son prioridad 2 (J11).
- Los datos se resuelven con **la misma regla** que usan los generadores tras el L-5. Así, lo que lista el paso
  de faltantes es exactamente lo que saldría vacío en la G.

## 2. Contrato de API

### `GET /rest/ejrc/faltantes/{mes}/{anio}` (nuevo, en `EjecucionReporteRest`)
200:
```json
{
  "mes": 7, "anio": 2026,
  "totalParticipes": 2,
  "totalCampos": 3,
  "faltantes": [
    { "codigoEntidad": 5160, "razonSocial": "…", "estructuras": ["G41", "G45"],
      "campo": "FECHA_NACIMIENTO", "descripcion": "Fecha de nacimiento vacía o de relleno (ficha y EXTR)" },
    { "codigoEntidad": 5160, "razonSocial": "…", "estructuras": ["G41"],
      "campo": "FECHA_INGRESO_FONDO", "descripcion": "Sin fecha de ingreso al fondo ni aportes" }
  ]
}
```
- Una lista vacía es que no falta nada. Se ordena por `razonSocial` y después por `campo`.
- Va `razonSocial` y **no** la cédula: la pantalla la necesita para que el usuario sepa a quién abrir. El
  `codigoEntidad` es lo que usa el enlace a la ficha.
- Si falla: 500 con texto plano `Error al listar datos faltantes: …`.

### `POST /rest/ejrc/ejecutar` (cambia)
El cuerpo suma un campo: `{ "mes", "anio", "usuario", "regenerar", "preliminar": false }`.
- Sin `preliminar`, o con `preliminar` en `false`: antes de generar (después del C17,
  `GeneracionReportesServiceImpl` ~l.59), llama a `listar`. Si `totalCampos > 0`, **no genera nada** y responde
  **400** con
  `DATOS_FALTANTES: 3 dato(s) faltante(s) en 2 participe(s); ver GET /ejrc/faltantes/7/2026`.
- Si `listar` lanza una excepción, tampoco genera: **500** con `No se pudo verificar los datos faltantes: …`.
  Falla cerrado.
- Con `preliminar: true`: genera igual. Si había faltantes, la ejecución queda en **4** (CON ERRORES DE
  VALIDACIÓN, del L-3) **aunque la validación previa dé 0 errores**, y sus observaciones empiezan con
  `PRELIMINAR: N dato(s) faltante(s). `. Para el FE, una ejecución en 4 se descarga solo con `_PRELIMINAR` (L-3).
- El caso «ya fueron generados» (estado 3) no cambia.

## 3. Frontend (pantalla Super de Bancos, `saaFE/src/app/modules/rpr/forms/reportes-super-bancos/`)
- Al elegir el mes, o con un botón «Revisar datos faltantes», llama a `GET /ejrc/faltantes/{mes}/{anio}`.
- Muestra la tabla: razón social, estructuras, campo y descripción, con un enlace por fila a la ficha del
  partícipe. El enlace usa la ruta existente de edición de entidad (`crd/.../entidad-edit` con su resolver), con
  `codigoEntidad`. No se inventa una ruta nueva.
- Si hay faltantes:
  - «Generar» queda deshabilitado, con el texto «Faltan N datos de M partícipes: complételos o genere una versión
    preliminar»;
  - aparece «Generar preliminar», que manda `preliminar: true` y pide confirmación.
- Si `POST /ejrc/ejecutar` devuelve 400 `DATOS_FALTANTES`, el FE recarga la lista y la muestra; no es un error
  genérico.

## 4. Pruebas
- **Del líder (§4 J-5):** borrar la fecha de nacimiento del partícipe de prueba en su copia. El paso lo lista, y
  `/ejrc/ejecutar` sin `preliminar` responde 400 y no crea ninguna ejecución. Con el dato completo, genera.
- **Riesgo para la regresión:** si julio tiene jubilados sin fecha de jubilación (el relleno 01/01/2026) o
  cesantes sin fecha de salida, el paso los lista y la generación **definitiva** de julio se rechaza. Es el
  comportamiento pedido, pero cambia la regresión común: o se completan esos datos en la copia, o se genera con
  `preliminar: true`. **Hay que decírselo al líder antes de que corra la regresión.**
- `mvn -o -q compile`.
