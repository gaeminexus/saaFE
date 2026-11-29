import { MatDialog } from '@angular/material/dialog';
import { EMPTY, Observable, catchError, switchMap, throwError } from 'rxjs';

import { AlertaCuadreMotivoDialogComponent } from '../dialog/archivos-petro/alerta-cuadre-motivo-dialog.component';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';

/**
 * L-10 — carga Petro con alerta de cuadre (`CRD.CRAR.CRARALCD`, C46): confirmar la recepción y aplicar los pagos
 * exigen una excepción con motivo. Contrato: docs/crd/API-CARGA-PETRO-ALERTA-CUADRE.md.
 */

/** Código con el que el backend rechaza (puede venir con prefijo y como texto plano: se busca con `includes`). */
export const CODIGO_CARGA_CON_ALERTA_CUADRE = 'CARGA_CON_ALERTA_CUADRE';

/** Marca que el backend agrega al final de la alerta cuando ya se excusó: `<alerta> | EXCEPCION <fecha> <usuario>: <motivo>`. */
export const MARCA_EXCEPCION_ALERTA = ' | EXCEPCION ';

export interface AlertaCuadreCarga {
  /** Texto de la diferencia por sección (sin la excepción). */
  alerta: string;
  /** Presente si la alerta ya se excusó. */
  excepcion: { fecha: string; usuario: string; motivo: string } | null;
}

/** Separa la alerta de su excepción. Devuelve null si la carga no tiene alerta. */
export function interpretarAlertaCuadre(texto: string | null | undefined): AlertaCuadreCarga | null {
  const bruto = (texto ?? '').trim();
  if (!bruto) return null;
  const i = bruto.indexOf(MARCA_EXCEPCION_ALERTA);
  if (i < 0) return { alerta: bruto, excepcion: null };
  const alerta = bruto.slice(0, i).trim();
  const resto = bruto.slice(i + MARCA_EXCEPCION_ALERTA.length).trim();
  const corte = resto.indexOf(': ');
  const cabecera = corte >= 0 ? resto.slice(0, corte) : resto;
  const motivo = corte >= 0 ? resto.slice(corte + 2).trim() : '';
  const partes = cabecera.split(' ').filter((p) => p);
  return { alerta, excepcion: { fecha: partes[0] ?? '', usuario: partes.slice(1).join(' '), motivo } };
}

/** La carga tiene alerta y todavía NO se excusó: el próximo paso exige motivo. */
export function alertaPendienteDeExcepcion(texto: string | null | undefined): boolean {
  const a = interpretarAlertaCuadre(texto);
  return !!a && !a.excepcion;
}

/** Si el error trae `CARGA_CON_ALERTA_CUADRE`, devuelve la alerta que el backend citó; si no, null. */
export function alertaDeError(err: unknown): string | null {
  const texto = mensajeDeError(err, '');
  const i = texto.indexOf(CODIGO_CARGA_CON_ALERTA_CUADRE);
  if (i < 0) return null;
  let alerta = texto.slice(i + CODIGO_CARGA_CON_ALERTA_CUADRE.length).replace(/^[: ]+/, '');
  const fin = alerta.indexOf('. Para continuar');
  if (fin >= 0) alerta = alerta.slice(0, fin);
  return alerta.trim() || texto.slice(i);
}

/**
 * Ejecuta un paso de la carga (`enviar(motivo?)`):
 * - si ya se sabe que la carga tiene alerta SIN excepción, pide el motivo ANTES de llamar;
 * - si el backend igual responde `CARGA_CON_ALERTA_CUADRE`, abre el mismo diálogo y reintenta con el motivo.
 * Cualquier otro error se propaga igual que hoy. Si el usuario cancela el diálogo se llama a `alCancelar` y no se emite nada.
 */
export function ejecutarConExcepcionDeAlerta<T>(
  dialog: MatDialog,
  alertaConocida: string | null | undefined,
  enviar: (motivoExcepcionAlerta?: string) => Observable<T>,
  alCancelar: () => void,
  accion: string,
): Observable<T> {
  const pedirMotivo = (alerta: string): Observable<string | undefined> =>
    dialog
      .open(AlertaCuadreMotivoDialogComponent, {
        data: { alerta, accion },
        width: '620px',
        maxWidth: '95vw',
        disableClose: true,
        autoFocus: false,
      })
      .afterClosed();

  const conMotivo = (alerta: string): Observable<T> =>
    pedirMotivo(alerta).pipe(
      switchMap((motivo) => {
        if (!motivo) {
          alCancelar();
          return EMPTY;
        }
        return enviar(motivo);
      }),
    );

  if (alertaPendienteDeExcepcion(alertaConocida)) {
    return conMotivo(interpretarAlertaCuadre(alertaConocida)!.alerta);
  }
  return enviar().pipe(
    catchError((err) => {
      const alerta = alertaDeError(err);
      return alerta === null ? throwError(() => err) : conMotivo(alerta);
    }),
  );
}
