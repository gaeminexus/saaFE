# Contrato: estimación del sobrante y «Devuelto al partícipe» (P5b, punto 6)

**lap-saa-1-arb, 2026-12-31.** Diseño: `saaBE/docs/logica-negocio/petro/P5B-DESTINO-SOBRANTE-SIEMPRE.md` §2.5.
Contrato base del destino del sobrante (`/dssb`, cuerpo, estados): `saaFE/docs/crd/API-DESTINO-SOBRANTE.md`.
Backend: saaBE `CargaArchivoPetroServiceImpl.estimarDestinoSobrante` y `DestinoSobranteRest.estimacion`. Todo lo
de abajo se verificó leyendo el código. **El endpoint no se probó contra la base ni sobre el cable.**

Pantallas: `crd/forms/archivos-petro/carga/detalle-consulta-carga` y `crd/dialog/destino-sobrante-dialog`.

---

## 1. Antes de procesar: estimación (6a)

```
GET /SaaBE/rest/dssb/estimacion/{idCarga}/{idEntidad}
```

```
GET /SaaBE/rest/dssb/estimacion/{idCarga}/{idEntidad}?tipoDestino=3
```

- `idEntidad` es el `codigo` de la entidad del partícipe, el mismo que va en `entidad.codigo` del `POST /dssb`.
- **`tipoDestino`, opcional (1, 2 o 3)** (agregado el 2026-12-31). Estima **como si** ese fuera el destino del
  partícipe, sin registrarlo. Así el diálogo muestra cuánto se devolvería **mientras el operador elige** y antes de
  guardar.
  - Sin el parámetro, se usa el destino activo registrado.
  - Con un valor distinto de 1, 2 o 3 responde 400 con `{mensaje}`.
- Es **solo lectura**: no graba mora, estados ni nada. Se puede llamar las veces que haga falta.
- Calcula con la misma regla que usa el proceso. Sobrante = lo recibido en la fila (con el HS en PH/PP) menos lo
  exigible al corte, que es el último día del mes de afectación: atrasos, mora al corte y cuota del mes. Con varios
  préstamos en la fila, primero se cubren todos.
- **Solo hay sobrante con destino 2 (aporte) o 3 (devolución).** Con destino 1 o sin destino, todo va al préstamo y
  `sobrante` es 0, igual que en el proceso.

### 200

```json
{
  "idCarga": 520,
  "idEntidad": 12345,
  "tipoDestino": 3,
  "corte": "2026-12-31",
  "recibido": 1297.90,
  "exigible": 963.67,
  "sobrante": 334.23,
  "filas": [
    {
      "producto": "PH",
      "recibido": 1297.90,
      "incluyeHs": true,
      "prestamos": [ { "idPrestamo": 6152, "exigible": 963.67, "alPrestamo": 963.67 } ],
      "sobrante": 334.23
    }
  ],
  "avisos": []
}
```

| Campo | Tipo | Nota |
|---|---|---|
| `tipoDestino` | `1 \| 2 \| 3 \| null` | El destino con que **se estimó**: el del parámetro si vino; si no, el activo. `null` si no hay ninguno de los dos |
| `tipoDestinoRegistrado` | `1 \| 2 \| 3 \| null` | El destino **activo** registrado en la carga, venga o no el parámetro; `null` si no tiene |
| `corte` | `"yyyy-MM-dd"` (texto) | Último día del mes de afectación |
| `recibido`, `exigible`, `sobrante` | número, 2 decimales | Suma de las filas |
| `filas[].producto` | texto | Código Petro de la fila (PH, PP, PQ, PE…). **Las filas AH no aparecen** (ver avisos) |
| `filas[].incluyeHs` | booleano | `true` si el HS del partícipe se sumó a esta fila |
| `filas[].prestamos[]` | lista | En el **orden del reparto**: primero el préstamo de la primera cuota con saldo, después los demás. Puede venir vacía (sin préstamo activo o sin cuota pendiente) |
| `prestamos[].alPrestamo` | número | Lo que el proceso le aplicaría a ese préstamo |
| `filas[].sobrante` | número | Lo de esa fila que iría al destino |
| `avisos` | `string[]` | Texto listo para mostrar. Puede venir vacío |

**Avisos posibles** (se muestran tal cual, sin interpretarlos):
- la carga ya fue procesada (la cifra es solo referencial);
- afectación manual y destino a la vez en una fila: **esa fila no se estima, y el proceso se va a negar a correr**
  hasta que se anule uno de los dos;
- el partícipe no tiene préstamo activo en la fila: el monto iría al destino;
- el préstamo de la línea ARCH ya no está activo: el monto iría al destino;
- no hay cuota pendiente en los préstamos activos;
- el HS de la fila no tiene seguro en la cuota: iría entero al destino;
- las filas de aportes (AH) no entran en la estimación;
- el partícipe no tiene destino registrado (solo sin el parámetro `tipoDestino`);
- el partícipe no tiene filas de préstamo en la carga.

### Errores

| HTTP | Cuándo | Cuerpo |
|---|---|---|
| 400 | `tipoDestino` fuera de 1, 2 o 3 | `{"mensaje": "..."}` |
| 404 | No existe la carga o la entidad | `{"mensaje": "No existe la carga X o el partícipe Y."}` |
| 500 | La carga no tiene mes/año de afectación, o cualquier otro error | `{"mensaje": "Error al estimar el sobrante del destino: ..."}` |

Los errores llegan como JSON `{mensaje}` por `MensajeErrorJsonFilter`, no como texto plano.

### Trampas

- **Es una estimación.** El resultado real puede diferir en centavos si la mora cambia entre la estimación y el
  proceso, o si el proceso corre otro día. La pantalla debe decirlo: «Estimado al {corte}; el valor final se fija al
  procesar».
- **Puede tardar.** Hace una consulta por cuota de cada préstamo del partícipe. Hay que llamarlo por partícipe, al
  abrir el diálogo o al pulsar un botón, **nunca en bucle sobre toda la carga**.
- **No llamarlo mientras la carga se está procesando.** El servicio es `@Stateful`, el mismo de la aplicación, y
  puede responder 500 por acceso concurrente. La pantalla ya sabe si hay un proceso en curso por
  `GET /asgn/avanceAplicacionPetro/{idCarga}`.

## 2. Después de procesar: lo devuelto (6b)

No hay endpoint nuevo. `GET /dssb/selectByCarga/{idCarga}` ya trae lo necesario de cada destino:

| Campo | Columna | Uso |
|---|---|---|
| `valorAplicadoAportes` | `DSSBVLAH` | Lo aplicado que entró por una fila AH |
| `valorAplicadoPrestamos` | `DSSBVLPR` | Lo aplicado que entró por una fila de préstamo |
| `idPagoProgramado` | `DSSBPGTR` | Id de la orden de pago de la devolución (Tesorería, POR_APROBAR). `null` hasta que se contabiliza la carga |

**Cambio de pantalla** en `destino-sobrante-dialog.component.html` (hoy, en la l. 34, «Aplicado a préstamos»):

- **`tipoDestino === 3`:** «**Devuelto al partícipe:** {valorAplicadoAportes + valorAplicadoPrestamos}» y «**Orden
  de pago:** {idPagoProgramado}», o «pendiente» si viene `null`.
- **`tipoDestino` 1 o 2:** lo de hoy, sin cambio.

Sumar los dos valores con `?? 0` en cada uno.
