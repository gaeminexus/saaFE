import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, forkJoin, of } from 'rxjs';

import { MotivoDialogComponent, MotivoDialogData } from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { NOMBRE_DESTINO_EXCESO, FilaDsflPendiente, RegistroDsfl } from '../../../model/fallecimiento';
import { FallecimientoService } from '../../../service/fallecimiento.service';
import { CphdService } from '../../../service/cphd.service';
import { DetalleCuentaHerederos, FilaMovimientoPendiente, MovimientoCuentaHerederos, NOMBRE_TIPO_MOVIMIENTO_CPHD } from '../../../model/fallecimiento';
import { RecepcionValorSeguro } from '../../../model/recepcion-valor-seguro';
import { RecepcionValorSeguroService } from '../../../service/recepcion-valor-seguro.service';
import { nombreTipoOperacionCobro } from '../../../model/cobros/catalogos-cobro';
import { CobroCredito, FilaBandejaAprobacion, RespuestaCobroCreditoDetalle } from '../../../model/cobros/cobro-credito';
import { CobroCreditoService } from '../../../service/cobro-credito.service';
import { ComprobanteViewerComponent } from '../../../dialog/cobros/comprobante-viewer.component';
import { CobroPetroPaso1Component } from '../../archivos-petro/carga/detalle-consulta-carga/cobro-petro-paso1/cobro-petro-paso1.component';

/**
 * Bandeja de contabilidad (§5.1 de docs/crd/API-COBROS-APROBACION-CONTABILIDAD.md).
 *
 * Lista COMBINADA: cobros de crédito y cargas Petro pendientes en una sola lista — un tercer tipo
 * de fila, no un tercer mecanismo. La aprobación del archivo Petro se movió acá desde la pantalla
 * de carga; lo que se queda ahí es *procesar* el archivo ya aprobado.
 *
 * La fila de `bandejaAprobacion()` es deliberadamente pobre (tipo, id, descripción, valor, quién y
 * cuándo la registró) porque cobro de crédito y carga Petro no comparten modelo. El detalle —y el
 * comprobante, que es lo único que contabilidad realmente necesita ver— se pide aparte al abrir la
 * fila: lista + panel de detalle, no una grilla que ya lo tenga todo.
 */
@Component({
  selector: 'app-bandeja-contabilidad',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule, ComprobanteViewerComponent, CobroPetroPaso1Component],
  templateUrl: './bandeja-contabilidad.component.html',
  styleUrl: './bandeja-contabilidad.component.scss',
})
export class BandejaContabilidadComponent {
  private cobros = inject(CobroCreditoService);
  private recepcionesSeguro = inject(RecepcionValorSeguroService);
  private fallecimiento = inject(FallecimientoService);
  private cphd = inject(CphdService);
  private funcionesDatos = inject(FuncionesDatosService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);

  cargando = signal(false);
  filas = signal<FilaBandejaAprobacion[]>([]);
  filaSeleccionada = signal<FilaBandejaAprobacion | null>(null);

  cargandoDetalle = signal(false);
  detalle = signal<RespuestaCobroCreditoDetalle | null>(null);
  errorDetalle = signal<string | null>(null);

  procesando = signal(false);

  /** Recepciones de valores de seguro pendientes, por código: el detalle sale de la propia lista. */
  recepcionesPorId = signal<Map<number, RecepcionValorSeguro>>(new Map());
  errorRecepciones = signal(false);

  /** Registros de fallecimiento (DSFL) pendientes, por código. `errorFallecimiento`: la consulta falló. */
  dsflPorId = signal<Map<number, FilaDsflPendiente>>(new Map());
  errorFallecimiento = signal(false);

  /** Movimientos de las cuentas por cobrar a herederos (CPHD) pendientes de aprobar, por código de movimiento. */
  movPorId = signal<Map<number, FilaMovimientoPendiente>>(new Map());
  detalleMov = signal<MovimientoCuentaHerederos | null>(null);
  cargandoMov = signal(false);
  errorMov = signal<string | null>(null);
  readonly tipoMovimientoCphd = NOMBRE_TIPO_MOVIMIENTO_CPHD;
  detalleDsfl = signal<RegistroDsfl | null>(null);
  cargandoDsfl = signal(false);
  errorDsfl = signal<string | null>(null);

  readonly nombreTipoOperacionCobro = nombreTipoOperacionCobro;

  totalPendientes = computed(() => this.filas().length);

  constructor() {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.filaSeleccionada.set(null);
    this.detalle.set(null);
    forkJoin({
      filas: this.cobros.bandejaAprobacion(),
      recepciones: this.recepcionesSeguro.pendientes(),
      // `null` = la consulta falló (por ejemplo, la propiedad del BE apagada): se avisa, no se hace pasar por «no hay».
      fallecimientos: this.fallecimiento.pendientes().pipe(catchError(() => of(null))),
      cuentasHerederos: this.cphd.pendientes().pipe(catchError(() => of(null))),
    }).subscribe(({ filas, recepciones, fallecimientos, cuentasHerederos }) => {
      this.cargando.set(false);
      // `null` = la consulta falló: se avisa, no se hace pasar por «no hay pendientes».
      this.errorRecepciones.set(recepciones === null);
      this.recepcionesPorId.set(new Map((recepciones ?? []).map((r) => [r.codigo, r])));
      const filasRecepcion: FilaBandejaAprobacion[] = (recepciones ?? []).map((r) => ({
        tipo: 'RECEPCION_SEGURO',
        id: r.codigo,
        descripcion: r.entidad?.razonSocial ?? '—',
        valor: r.valor,
        usuarioRegistro: r.usuarioRegistro ?? '',
        fechaRegistro: r.fechaRegistro ?? r.fecha,
      }));
      this.errorFallecimiento.set(fallecimientos === null);
      this.dsflPorId.set(new Map((fallecimientos ?? []).map((f) => [f.id, f])));
      const filasFallecimiento: FilaBandejaAprobacion[] = (fallecimientos ?? []).map((f) => ({
        tipo: 'FALLECIMIENTO',
        id: f.id,
        descripcion: `${f.tipoRegistro === 1 ? 'Desgravamen' : 'Devolución post-deceso'} — ${f.nombreParticipe ?? '—'}`,
        valor: f.valor ?? 0,
        usuarioRegistro: f.usuarioRegistro ?? '',
        fechaRegistro: f.fechaRegistro as FilaBandejaAprobacion['fechaRegistro'],
      }));
      this.movPorId.set(new Map((cuentasHerederos ?? []).map((m) => [m.id, m])));
      const filasHerederos: FilaBandejaAprobacion[] = (cuentasHerederos ?? []).map((m) => ({
        tipo: 'CUENTA_HEREDEROS',
        id: m.id,
        descripcion: `${NOMBRE_TIPO_MOVIMIENTO_CPHD[m.tipoMovimiento] ?? m.tipo} — ${m.nombreParticipe ?? '—'}`,
        valor: m.valor ?? 0,
        usuarioRegistro: m.usuarioRegistro ?? '',
        fechaRegistro: m.fechaRegistro as FilaBandejaAprobacion['fechaRegistro'],
      }));
      this.filas.set([...filas, ...filasRecepcion, ...filasFallecimiento, ...filasHerederos]);
    });
  }

  /** Recepción de seguro de la fila seleccionada, o `null` si la fila es de otro tipo. */
  recepcionSeleccionada(): RecepcionValorSeguro | null {
    const fila = this.filaSeleccionada();
    return fila?.tipo === 'RECEPCION_SEGURO' ? this.recepcionesPorId().get(fila.id) ?? null : null;
  }

  etiquetaTipo(tipo: FilaBandejaAprobacion['tipo']): string {
    return tipo === 'CARGA_PETRO' ? 'Carga Petro' : tipo === 'RECEPCION_SEGURO' ? 'Seguro' : tipo === 'FALLECIMIENTO' ? 'Fallecimiento' : tipo === 'CUENTA_HEREDEROS' ? 'Herederos' : 'Cobro';
  }

  seleccionar(fila: FilaBandejaAprobacion): void {
    this.filaSeleccionada.set(fila);
    this.detalle.set(null);
    this.errorDetalle.set(null);

    // El detalle de una recepción de seguro ya viene completo en la lista de pendientes.
    if (fila.tipo === 'RECEPCION_SEGURO') return;

    if (fila.tipo === 'CUENTA_HEREDEROS') {
      this.detalleMov.set(null);
      this.errorMov.set(null);
      const m = this.movPorId().get(fila.id);
      if (!m) return;
      this.cargandoMov.set(true);
      this.cphd.getId(m.idCuenta).subscribe({
        next: (d: DetalleCuentaHerederos) => {
          this.cargandoMov.set(false);
          if (this.filaSeleccionada() === fila) this.detalleMov.set((d.movimientos ?? []).find((x) => x.codigo === fila.id) ?? null);
        },
        error: (mensaje: string) => {
          this.cargandoMov.set(false);
          this.errorMov.set(mensaje);
        },
      });
      return;
    }

    if (fila.tipo === 'FALLECIMIENTO') {
      this.detalleDsfl.set(null);
      this.errorDsfl.set(null);
      this.cargandoDsfl.set(true);
      this.fallecimiento.getId(fila.id).subscribe({
        next: (r) => {
          this.cargandoDsfl.set(false);
          if (this.filaSeleccionada() === fila) this.detalleDsfl.set(r);
        },
        error: (mensaje: string) => {
          this.cargandoDsfl.set(false);
          this.errorDsfl.set(mensaje);
        },
      });
      return;
    }

    if (fila.tipo === 'CARGA_PETRO') {
      // Detalle y acciones (transferencias, confirmar recepción, reversar) los resuelve el propio
      // `CobroPetroPaso1Component` embebido en la plantilla — se le pasa `fila.id` como `idCarga`
      // y se autoabastece (docs/crd/API-COBRO-PETRO-DOS-PASOS.md). No hay "rechazar" simétrico acá:
      // en una fila pendiente la única acción es confirmar; si contabilidad no está de acuerdo,
      // simplemente no confirma.
      return;
    }

    this.cargandoDetalle.set(true);
    this.cobros.getId(fila.id).subscribe((resp) => {
      this.cargandoDetalle.set(false);
      if (!resp) {
        this.errorDetalle.set('No se pudo cargar el detalle de este cobro.');
        return;
      }
      this.detalle.set(resp);
    });
  }

  /** Préstamo #idAsoprep, o el tipo de aporte, según a cuál corresponda la línea. */
  nombreLineaDetalle(linea: RespuestaCobroCreditoDetalle['detalle'][number]): string {
    if (linea.prestamo) return `Préstamo #${linea.prestamo.idAsoprep ?? linea.prestamo.codigo}`;
    if (linea.tipoAporte) return linea.tipoAporte.nombre;
    return '—';
  }

  /** Registro de fallecimiento de la fila seleccionada, o `null` si la fila es de otro tipo. */
  dsflSeleccionado(): FilaDsflPendiente | null {
    const fila = this.filaSeleccionada();
    return fila?.tipo === 'FALLECIMIENTO' ? this.dsflPorId().get(fila.id) ?? null : null;
  }

  nombreDestinoExceso(d: string | null): string {
    return d ? (NOMBRE_DESTINO_EXCESO[d] ?? d) : '—';
  }

  /** Movimiento de cuenta por cobrar a herederos de la fila seleccionada. */
  movSeleccionado(): FilaMovimientoPendiente | null {
    const fila = this.filaSeleccionada();
    return fila?.tipo === 'CUENTA_HEREDEROS' ? this.movPorId().get(fila.id) ?? null : null;
  }

  aprobarMovimiento(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'CUENTA_HEREDEROS' || this.procesando()) return;
    this.procesando.set(true);
    this.cphd.aprobarMovimiento(fila.id, usuarioSesion()).subscribe({
      next: () => {
        this.procesando.set(false);
        this.snackBar.open('Movimiento aprobado.', 'Cerrar', { duration: 5000 });
        this.cargar();
      },
      error: (mensaje: string) => {
        this.procesando.set(false);
        this.snackBar.open(mensaje, 'Cerrar', { duration: 15000 });
      },
    });
  }

  rechazarMovimiento(): void {
    this.decidirMovimiento('rechazar');
  }

  anularMovimiento(): void {
    this.decidirMovimiento('anular');
  }

  private decidirMovimiento(accion: 'rechazar' | 'anular'): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'CUENTA_HEREDEROS' || this.procesando()) return;
    const rechazar = accion === 'rechazar';
    const data: MotivoDialogData = {
      titulo: rechazar ? 'Rechazar movimiento de la cuenta por cobrar' : 'Anular movimiento de la cuenta por cobrar',
      advertencia: rechazar
        ? 'El movimiento queda rechazado y no mueve nada. Indique por qué se rechaza.'
        : 'El movimiento queda anulado. Indique por qué se anula.',
      textoConfirmar: rechazar ? 'Rechazar' : 'Anular',
    };
    this.dialog
      .open(MotivoDialogComponent, { width: '480px', data })
      .afterClosed()
      .subscribe((motivo?: string | null) => {
        if (!motivo) return;
        this.procesando.set(true);
        const llamada = rechazar
          ? this.cphd.rechazarMovimiento(fila.id, usuarioSesion(), motivo)
          : this.cphd.anularMovimiento(fila.id, usuarioSesion(), motivo);
        llamada.subscribe({
          next: () => {
            this.procesando.set(false);
            this.snackBar.open(rechazar ? 'Movimiento rechazado.' : 'Movimiento anulado.', 'Cerrar', { duration: 4000 });
            this.cargar();
          },
          error: (mensaje: string) => {
            this.procesando.set(false);
            this.snackBar.open(mensaje, 'Cerrar', { duration: 12000 });
          },
        });
      });
  }

  aprobarFallecimiento(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'FALLECIMIENTO' || this.procesando()) return;
    this.procesando.set(true);
    this.fallecimiento.aprobar(fila.id, usuarioSesion()).subscribe({
      next: () => {
        this.procesando.set(false);
        this.snackBar.open('Registro aprobado.', 'Cerrar', { duration: 5000 });
        this.cargar();
      },
      // Texto del BE tal cual (REGISTRO_DESACTUALIZADO, FLUJO_NO_DISPONIBLE, COBRO_NO_PROCESADO…).
      error: (mensaje: string) => {
        this.procesando.set(false);
        this.snackBar.open(mensaje, 'Cerrar', { duration: 15000 });
      },
    });
  }

  rechazarFallecimiento(): void {
    this.decidirFallecimiento('rechazar');
  }

  anularFallecimiento(): void {
    this.decidirFallecimiento('anular');
  }

  private decidirFallecimiento(accion: 'rechazar' | 'anular'): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'FALLECIMIENTO' || this.procesando()) return;
    const rechazar = accion === 'rechazar';
    const data: MotivoDialogData = {
      titulo: rechazar ? 'Rechazar registro de fallecimiento' : 'Anular registro de fallecimiento',
      advertencia: rechazar
        ? 'El registro queda rechazado y no mueve nada. Indique por qué se rechaza.'
        : 'El registro queda anulado. Indique por qué se anula.',
      textoConfirmar: rechazar ? 'Rechazar' : 'Anular',
    };
    this.dialog
      .open(MotivoDialogComponent, { width: '480px', data })
      .afterClosed()
      .subscribe((motivo?: string | null) => {
        if (!motivo) return;
        this.procesando.set(true);
        const llamada = rechazar
          ? this.fallecimiento.rechazar(fila.id, usuarioSesion(), motivo)
          : this.fallecimiento.anular(fila.id, usuarioSesion(), motivo);
        llamada.subscribe({
          next: () => {
            this.procesando.set(false);
            this.snackBar.open(rechazar ? 'Registro rechazado.' : 'Registro anulado.', 'Cerrar', { duration: 4000 });
            this.cargar();
          },
          error: (mensaje: string) => {
            this.procesando.set(false);
            this.snackBar.open(mensaje, 'Cerrar', { duration: 12000 });
          },
        });
      });
  }

  aprobarRecepcion(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'RECEPCION_SEGURO' || this.procesando()) return;

    this.procesando.set(true);
    this.recepcionesSeguro.aprobar(fila.id, { usuario: usuarioSesion() }).subscribe((resp) => {
      this.procesando.set(false);
      if (!resp.exito) {
        // Mensaje del servidor tal cual: incluye el 409 de contabilidad de CRD desactivada.
        this.snackBar.open(resp.mensaje ?? 'No se pudo aprobar la recepción.', 'Cerrar', { duration: 12000 });
        return;
      }
      this.snackBar.open('Recepción aprobada: el valor ya está en la cuenta del partícipe.', 'Cerrar', { duration: 5000 });
      this.cargar();
    });
  }

  rechazarRecepcion(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'RECEPCION_SEGURO' || this.procesando()) return;

    const data: MotivoDialogData = {
      titulo: 'Rechazar recepción de seguro',
      advertencia: 'La recepción queda rechazada y no genera asiento. Indique por qué se rechaza.',
      textoConfirmar: 'Rechazar',
    };

    this.dialog
      .open(MotivoDialogComponent, { width: '480px', data })
      .afterClosed()
      .subscribe((motivo?: string | null) => {
        if (!motivo) return;
        this.procesando.set(true);
        this.recepcionesSeguro.rechazar(fila.id, { usuario: usuarioSesion(), motivo }).subscribe((resp) => {
          this.procesando.set(false);
          if (!resp.exito) {
            this.snackBar.open(resp.mensaje ?? 'No se pudo rechazar la recepción.', 'Cerrar', { duration: 8000 });
            return;
          }
          this.snackBar.open('Recepción rechazada.', 'Cerrar', { duration: 4000 });
          this.cargar();
        });
      });
  }

  aprobar(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'COBRO_CREDITO' || this.procesando()) return;

    this.procesando.set(true);
    this.cobros.aprobar(fila.id, { usuario: usuarioSesion() }).subscribe((resp) => {
      this.procesando.set(false);
      if (!resp.exito) {
        this.snackBar.open(resp.mensaje ?? 'No se pudo aprobar el cobro.', 'Cerrar', { duration: 6000 });
        return;
      }
      this.snackBar.open('Cobro aprobado.', 'Cerrar', { duration: 4000 });
      this.cargar();
    });
  }

  rechazar(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.tipo !== 'COBRO_CREDITO' || this.procesando()) return;

    const data: MotivoDialogData = {
      titulo: 'Rechazar cobro',
      advertencia: 'El cobro vuelve a crédito para corregir y reenviar. Indique por qué se rechaza.',
      textoConfirmar: 'Rechazar',
    };

    this.dialog
      .open(MotivoDialogComponent, { width: '480px', data })
      .afterClosed()
      .subscribe((motivo?: string | null) => {
        if (!motivo) return;
        this.procesando.set(true);
        this.cobros.rechazar(fila.id, { usuario: usuarioSesion(), motivo }).subscribe((resp) => {
          this.procesando.set(false);
          if (!resp.exito) {
            this.snackBar.open(resp.mensaje ?? 'No se pudo rechazar el cobro.', 'Cerrar', { duration: 6000 });
            return;
          }
          this.snackBar.open('Cobro rechazado.', 'Cerrar', { duration: 4000 });
          this.cargar();
        });
      });
  }

  formatMoneda(n: number | null | undefined): string {
    return '$' + (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  formatFecha(fecha: unknown): string {
    return this.funcionesDatos.formatoFecha(fecha, 2) || '—';
  }

  /** Resalta cuando la fecha de pago y la de afectación contable no coinciden (docs/crd/API-FECHA-AFECTACION-COBRO.md §3.2). */
  fechasDifieren(cabecera: CobroCredito): boolean {
    const pago = this.funcionesDatos.convertirFechaDesdeBackend(cabecera.fecha as never);
    const afectacion = this.funcionesDatos.convertirFechaDesdeBackend(cabecera.fechaAfectacion as never);
    if (!pago || !afectacion) return false;
    return (
      pago.getFullYear() !== afectacion.getFullYear() ||
      pago.getMonth() !== afectacion.getMonth() ||
      pago.getDate() !== afectacion.getDate()
    );
  }
}
