import { MatDialog } from '@angular/material/dialog';
import { Observable, of, switchMap } from 'rxjs';

import { CobroDuplicadoDialogComponent } from '../dialog/cobros/cobro-duplicado-dialog.component';
import { ResultadoOperacionCobro } from '../service/cobro-credito.service';

/** Prefijo con el que el backend (L-9) rechaza un cobro con referencia «9»/«09» que ya existe. */
export const PREFIJO_POSIBLE_COBRO_DUPLICADO = 'POSIBLE_COBRO_DUPLICADO';

/** Campos opcionales que aceptan `registrar` y `reenviar` para omitir el control con motivo. */
export interface OmisionCobroDuplicado {
  omitirControlDuplicado?: boolean;
  motivoOmision?: string;
}

/**
 * El backend antepone «Error al registrar el cobro: » / «Error al reenviar el cobro N: » al código: se reconoce con
 * `includes`, no con `startsWith`.
 */
export function esPosibleCobroDuplicado(mensaje: string | undefined | null): boolean {
  return !!mensaje && mensaje.includes(PREFIJO_POSIBLE_COBRO_DUPLICADO);
}

/** El texto desde el código (sin el prefijo «Error al … cobro: »). */
export function textoDesdeCodigoDuplicado(mensaje: string): string {
  const i = mensaje.indexOf(PREFIJO_POSIBLE_COBRO_DUPLICADO);
  return i >= 0 ? mensaje.slice(i) : mensaje;
}

/**
 * L-9 — envía la solicitud; si el backend responde `POSIBLE_COBRO_DUPLICADO`, abre el diálogo con el texto del backend:
 * El código se busca con `includes` (el backend lo antepone con «Error al … cobro: »).
 * - «No registrar» → devuelve la respuesta original (el llamador la muestra como cualquier otro rechazo);
 * - «Es otro depósito: registrar con motivo» → reenvía el MISMO cuerpo con `omitirControlDuplicado: true` y
 *   `motivoOmision`, y devuelve esa respuesta (`OMISION_SIN_MOTIVO` y demás errores salen tal cual).
 * Cualquier otra respuesta pasa sin tocarse.
 */
export function enviarConOmisionDeDuplicado<S extends OmisionCobroDuplicado, T>(
  dialog: MatDialog,
  solicitud: S,
  enviar: (s: S) => Observable<ResultadoOperacionCobro<T>>,
): Observable<ResultadoOperacionCobro<T>> {
  return enviar(solicitud).pipe(
    switchMap((resp) => {
      if (resp.exito || !esPosibleCobroDuplicado(resp.mensaje)) return of(resp);
      return dialog
        .open(CobroDuplicadoDialogComponent, {
          data: { mensaje: textoDesdeCodigoDuplicado(resp.mensaje ?? '') },
          width: '560px',
          maxWidth: '95vw',
          disableClose: true,
        })
        .afterClosed()
        .pipe(
          switchMap((motivo?: string) =>
            motivo ? enviar({ ...solicitud, omitirControlDuplicado: true, motivoOmision: motivo }) : of(resp),
          ),
        );
    }),
  );
}
