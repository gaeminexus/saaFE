# L-4 — Datos obligatorios del partícipe en el backend y en los tres formularios

**Equipo 2 (`omen-saa-2`), 2026-11-28.** Pedido del líder: versión de producción del lunes 30-nov
(`AUDITORIA-CONTROLES-VERSION-PRODUCCION.md` §3.1 L-4, filas J01–J07 y J14). Base: `origin/ear/siguiente`
`f1d4069c`. Rama BE `omen2-l4-obligatorios-participe`; rama FE `omen2-l4-fe-obligatorios-participe`. Lo integra
`omen-saa-1-arb`. `crd` entra al alcance del equipo 2 solo para este pedido y el L-5, por autorización del
usuario del 2026-11-28.

## 1. Dónde se valida: en el guardado de la FICHA, no en todo guardado

Hoy los guardados de la ficha son `POST/PUT /entd` → `EntidadServiceImpl.saveSingle(entidad, usuario)`,
`POST/PUT /prtc` → `ParticipeServiceImpl.saveSingle(participe, usuario)` y `POST/PUT /extr` →
`ExterServiceImpl.saveSingle(exter)`.

`saveSingle(entidad, usuario)` también lo llama un proceso interno: `AporteServiceImpl:640`, la jubilación, que
cambia `idEstado` y regraba la entidad. Si la validación nueva entra en `saveSingle`, jubilar a un partícipe
antiguo con la ficha incompleta empieza a fallar en un proceso de `crd` que no es nuestro. **Decisión:** la
validación de obligatorios corre en **métodos nuevos de la ficha**, que llaman solo los REST:

| REST | Hoy llama | Pasa a llamar |
|---|---|---|
| `POST`/`PUT /entd` | `entidadService.saveSingle(registro, usuario)` | `entidadService.saveFicha(registro, usuario)` |
| `POST`/`PUT /prtc` | `participeService.saveSingle(registro, usuario)` | `participeService.saveFicha(registro, usuario)` |
| `POST`/`PUT /extr` | `exterService.saveSingle(registro)` | `exterService.saveFicha(registro)` |

Cada `saveFicha` valida primero y, si pasa, llama al `saveSingle` de hoy. **Los `saveSingle` no cambian**, y
la validación de sexo y modalidad que ya existe (`ValidacionFichaParticipe.validar`) sigue donde está.
`save(List)` tampoco cambia. Los REST masivos, si los hay, quedan fuera.

## 2. Qué se exige

Una clase nueva de reglas puras, **`com.saa.ejb.crd.util.ObligatoriosFichaParticipe`**: métodos `static`, sin
EJB ni base, para poder probarla sin framework. La unicidad, que sí necesita base, se consulta en el servicio.

### 2.1 Identificación (ENTD `numeroIdentificacion`, EXTR `cedula`), por la FORMA del número

No se usa el catálogo `TipoIdentificacion`: sus códigos no están medidos y no hay tiempo de medirlos.

| Forma (después de `trim`) | Regla |
|---|---|
| vacía o nula | `IDENTIFICACION_OBLIGATORIA` |
| 10 dígitos | **cédula**: provincia `01`–`24` o `30`; tercer dígito `< 6`; módulo 10 con coeficientes `2,1,2,1,2,1,2,1,2` (si el producto es ≥ 10, se le resta 9); verificador = `(10 − suma % 10) % 10`. Si falla: `CEDULA_INVALIDA` |
| 13 dígitos | **RUC**, según el tercer dígito. `< 6`: persona natural, los 10 primeros pasan la cédula y los 3 últimos son `> 000`. `6`: público, módulo 11 con coeficientes `3,2,7,6,5,4,3,2` sobre los 8 primeros y verificador en la posición 9. `9`: sociedad, módulo 11 con coeficientes `4,3,2,7,6,5,4,3,2` sobre los 9 primeros y verificador en la posición 10. En módulo 11, verificador = `11 − suma % 11`, y si da 11 vale 0. Si falla: `RUC_INVALIDO` |
| solo dígitos, con otro largo | `IDENTIFICACION_INVALIDA` |
| con letras (pasaporte) | se acepta; solo se exige que no esté vacía |

Se guarda el número **trimeado**: el §25 del estado del equipo 2 ya documentó duplicados creados por un espacio.

**Unicidad**, consultada antes de grabar:
- ENTD: `entidadDaoService.selectByNumeroIdentificacion(trim)` u otra consulta que compare con `trim` en la base.
  Si existe otra entidad (`codigo` distinto del que se graba, o cualquiera en un alta), el error es
  `IDENTIFICACION_YA_REGISTRADA`.
- EXTR: `exterService.selectByCedula(trim)`, con la misma regla. El PK de EXTR es la propia cédula (ver
  `ExterServiceImpl.saveSingle`): en EXTR la unicidad es por construcción, así que basta con no permitir que un
  `POST` pise una fila existente.
- El mensaje **no** repite la cédula ni el nombre de la entidad existente. Dice solo el código de entidad.

### 2.2 Datos personales: solo si NO es una persona jurídica

Persona jurídica = RUC con tercer dígito 6 o 9. A todo lo demás (cédula, RUC de persona natural, pasaporte) se le
exigen sus datos personales.

| Campo | ENTD (`/entd`) | PRTC (`/prtc`) | EXTR (`/extr`) | Código de error |
|---|---|---|---|---|
| Fecha de nacimiento | `fechaNacimiento` (String `ENTDFCNC`): tiene que **parsear como fecha**, ser ≥ 1901-01-01 y no ser futura | — | `fechaNacimiento` (LocalDateTime), con las mismas reglas | `FECHA_NACIMIENTO_OBLIGATORIA` / `FECHA_NACIMIENTO_INVALIDA` |
| Género | `sexo` M/F (ya normalizado por `ValidacionFichaParticipe`), no nulo | — | `genero` no vacío | `GENERO_OBLIGATORIO` |
| Estado civil | `estadoCivil` (FK `ESCVCDGO`) con `codigo` no nulo | — | `estadoCivil` no vacío | `ESTADO_CIVIL_OBLIGATORIO` |
| Estado | `idEstado` no nulo | — | `estado` no vacío | `ESTADO_OBLIGATORIO` |
| Tipo de partícipe | — | `tipoParticipante` con `codigo` no nulo | — | `TIPO_PARTICIPE_OBLIGATORIO` |
| Fecha de ingreso al fondo | — | `fechaIngresoFondo` (`PRTCFCIF`) no nula, no futura | — | `FECHA_INGRESO_FONDO_OBLIGATORIA` |

- **El parser de `ENTDFCNC`:** `ContratoAdhesionParametros.fechaNacimiento(...)` (`ejb/crd/util`, ~l.110) ya lee
  ese String. Hay que reusar su lógica o sacarla a un método compartido, sin escribir un tercer parser. Debe
  aceptar como mínimo `yyyy-MM-dd`, `yyyy-MM-ddTHH:mm[:ss[.SSS]]` y `dd/MM/yyyy`.
- PRTC lleva su `entidad`: `saveFicha(participe)` valida **también** los campos de ENTD de esa entidad. Los lee
  de la entidad que viene en el cuerpo si viene completa y, si no, del registro de la base por
  `participe.getEntidad().getCodigo()`.
- Se informan **todos** los campos que fallan, no solo el primero. Formato del mensaje (texto plano, como el
  resto de la casa):
  `DATOS_OBLIGATORIOS_PARTICIPE: FECHA_NACIMIENTO_OBLIGATORIA (Fecha de nacimiento); GENERO_OBLIGATORIO (Género)`.

### 2.3 HTTP
- Una falla de §2.1 o §2.2 → **400** con el mensaje de arriba. `/entd` ya devuelve 400 en su `catch (Throwable)`.
  `/prtc` y `/extr` devuelven hoy 500: hay que agregarles el 400 para estos errores. Para eso, una excepción
  propia (`DatosObligatoriosParticipeException extends IncomeException`) y un `catch` antes del genérico, como
  ya se hace con `UsuarioInvalidoException`.
- Los demás errores conservan el código que tienen hoy.

## 3. La restricción única en la base: `crd/sql/e2-113`
- `docs/logica-negocio/crd/sql/e2-113-identificacion-unica-entd.md`: SELECT de control de los duplicados
  (agrupados por `trim(ENTDNMID)`, **solo conteos y códigos de entidad**, nunca la cédula), y el
  `CREATE UNIQUE INDEX` sobre `trim(ENTDNMID)`. Lo **comentado** se corre solo cuando el SELECT dé 0.
- **La depuración de los duplicados no es parte del L-4.** Fusionar entidades con aportes y préstamos es un
  frente de `crd` con su propio diseño. Mientras haya duplicados, la unicidad la cuida el servicio (§2.1) y el
  índice espera.

## 4. Frontend (los tres formularios)
`entidad-edit`, `entidad-participe-info` y `participe-info` (en `saaFE/src/app/modules/crd/forms/entidad-participe/`)
marcan como **requeridos** los mismos campos de §2.2, con la misma excepción para persona jurídica. Eso incluye
`tipoParticipante` y la fecha de ingreso al fondo donde el formulario los tenga. Se agrega además un validador de
cédula y RUC de cliente con el mismo algoritmo de §2.1, y el formulario no envía si falla. El 400 del backend se
muestra **tal cual**: es la última palabra, y hay pantallas que no tienen todos los campos.

## 5. Pruebas
- **Sin framework (BE):** un `main` en `tools/pruebas/` con el estilo de `tools/pruebas/correr-pruebas-c5x.sh`
  sobre `ObligatoriosFichaParticipe`:
  - `1234567897` válida y `1234567890` inválida (los datos de prueba de la auditoría);
  - una cédula con provincia 25;
  - un RUC 13 dígitos natural válido y uno con `000` al final;
  - un RUC de sociedad válido y uno con el verificador cambiado (calcular los dos en la prueba, no copiarlos
    de la base);
  - un pasaporte alfanumérico;
  - las fechas `1800-01-01`, mañana y `31/12/1980`;
  - una ficha completa (pasa) y una a la que le falta cada campo (falla nombrando el campo).
- **Del líder, en su copia (§4 J-1, J-2):** `POST /entd`, `/prtc` y `/extr` sin cada campo, uno a la vez → 400
  con el nombre del campo. Cédula `1234567890` → 400 `CEDULA_INVALIDA`. Cédula existente → 400
  `IDENTIFICACION_YA_REGISTRADA`. Completo → 200.
- `mvn -o -q compile`.

## 6. Lo que este cambio deja afuera, a propósito
- Los registros ya grabados incompletos **no se corrigen**: se corrigen al editarlos, porque el `PUT` los va a
  rechazar hasta que estén completos. Eso es lo que pide el líder, y además hace que una edición menor (un
  teléfono) de un partícipe incompleto exija completar la ficha. Hay que decírselo al usuario.
- La jubilación (`AporteServiceImpl:640`) y los demás procesos internos no validan obligatorios.
- La ubicación del partícipe (J11) y las fechas laborales (J12) son prioridad 2 y no van.
