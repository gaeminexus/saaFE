import { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { catchError, map, merge, of, switchMap, timer } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { PendienteALaFecha } from '../model/pagos/pendiente-a-la-fecha';
import { PendienteALaFechaService } from '../service/pendiente-a-la-fecha.service';

export type EstadoPendiente =
  | { tipo: 'calculando' }
  | { tipo: 'error'; mensaje: string }
  | {
      tipo: 'ok';
      datos: PendienteALaFecha;
      /** `cuotas[].total` por `idDetalle`. Una cuota que no está acá no debe nada. */
      porCuota: ReadonlyMap<number, number>;
    };

const CALCULANDO: EstadoPendiente = { tipo: 'calculando' };

export interface PendientesALaFecha {
  /** `yyyy-MM-dd` con la que se consulta: la fecha de pago, u hoy mientras no haya una. */
  fecha: Signal<string>;
  /**
   * Estado de la consulta de ese préstamo para la fecha vigente. Mientras llega la respuesta es
   * `calculando`: nunca devuelve el resultado de otra fecha ni el anterior a `recargar()`.
   */
  de(idPrestamo: number): EstadoPendiente;
  recargar(): void;
}

/**
 * Lo pendiente de uno o varios préstamos con la mora recalculada a la fecha de pago
 * (`GET /prst/pendienteALaFecha`). Vuelve a consultar al cambiar la fecha, la lista de préstamos o
 * al llamar a `recargar()`. Se crea en un contexto de inyección (campo de un componente).
 *
 * No tiene respaldo local a propósito: si la consulta falla, la pantalla se entera por `error` y no
 * muestra un monto calculado con la mora guardada en la cuota.
 */
export function pendientesALaFecha(
  ids: Signal<readonly number[]>,
  fechaPago: () => Date | null | undefined,
): PendientesALaFecha {
  const servicio = inject(PendienteALaFechaService);
  const recarga = signal(0);
  const respuestas = signal<Record<number, { clave: string; estado: EstadoPendiente }>>({});

  const fecha = computed(() => {
    const f = fechaPago();
    return aTexto(f && !isNaN(f.getTime()) ? f : new Date());
  });
  const clave = computed(() => `${fecha()}|${recarga()}`);
  const idsTexto = computed(() => [...new Set(ids())].sort((a, b) => a - b).join(','));

  effect((onCleanup) => {
    const lista = idsTexto();
    const claveConsulta = clave();
    if (!lista) return;
    const f = untracked(fecha);

    // La espera evita una llamada por tecla; el cleanup cancela lo que siga en vuelo.
    const consulta = timer(350)
      .pipe(
        switchMap(() =>
          merge(
            ...lista.split(',').map(Number).map((id) =>
              servicio.consultar(id, f).pipe(
                map((datos): [number, EstadoPendiente] => [
                  id,
                  { tipo: 'ok', datos, porCuota: new Map(datos.cuotas.map((c) => [c.idDetalle, c.total])) },
                ]),
                catchError((e) => of<[number, EstadoPendiente]>([id, { tipo: 'error', mensaje: describirError(e) }])),
              ),
            ),
          ),
        ),
      )
      .subscribe(([id, estado]) =>
        respuestas.update((actual) => ({ ...actual, [id]: { clave: claveConsulta, estado } })),
      );
    onCleanup(() => consulta.unsubscribe());
  });

  return {
    fecha,
    de: (idPrestamo) => {
      const r = respuestas()[idPrestamo];
      return r && r.clave === clave() ? r.estado : CALCULANDO;
    },
    recargar: () => recarga.update((n) => n + 1),
  };
}

/** Texto de un importe que depende de la consulta: nunca `$0.00` por no tener el dato. */
export function textoDePendiente(
  estado: EstadoPendiente,
  valor: (datos: PendienteALaFecha) => number,
  formato: (n: number) => string,
): string {
  switch (estado.tipo) {
    case 'ok':
      return formato(valor(estado.datos));
    case 'error':
      return 'No disponible';
    case 'calculando':
      return 'Calculando…';
  }
}

/** Lo pendiente de la cuota que se cobra a continuación: la primera con saldo, o 0 si ninguna debe. */
export function primerPendienteDe(datos: PendienteALaFecha): number {
  return datos.cuotas.find((c) => c.total > 0.004)?.total ?? 0;
}

/** Monto para cubrir las próximas 1, 2, 3… cuotas con saldo (`[0]` = una cuota). */
export function acumuladosDe(datos: PendienteALaFecha, maximo: number): number[] {
  const acumulados: number[] = [];
  let suma = 0;
  for (const cuota of datos.cuotas.filter((c) => c.total > 0.004).slice(0, maximo)) {
    suma = +(suma + cuota.total).toFixed(2);
    acumulados.push(suma);
  }
  return acumulados;
}

function aTexto(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** El BE responde 400/404/500 en texto plano; una página HTML no se muestra. */
function describirError(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : null;
  if (status === 0) return 'No hay conexión con el servidor.';
  const texto = mensajeDeError(error, '');
  if (texto && !texto.trimStart().startsWith('<')) return texto;
  return status ? `El servidor respondió con el error ${status}.` : 'El servidor no respondió como se esperaba.';
}
