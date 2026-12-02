import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize, firstValueFrom } from 'rxjs';

import { MotivoDialogComponent, MotivoDialogData } from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import { FileService } from '../../../../../shared/services/file.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { ComprobanteViewerComponent } from '../../../dialog/cobros/comprobante-viewer.component';
import { PagareFirmado } from '../../../model/pagare-firmado';
import { AdjuntoService } from '../../../service/adjunto.service';
import { PrestamoService } from '../../../service/prestamo.service';
import { SolicitudPrestamoService } from '../../../service/solicitud-prestamo.service';
import { TipoAdjuntoService } from '../../../service/tipo-adjunto.service';

/** Código alterno del tipo de adjunto (script 447). */
export const CODIGO_ALTERNO_PAGARE_FIRMADO = 'PAGARE_FIRMADO';
/** Estado APROBADO del préstamo: la orden de desembolso todavía sin pagar. */
const ESTADO_APROBADO = 14;

/**
 * Pagaré firmado del préstamo (docs/logica-negocio/crd/API-PAGARE-FIRMADO.md): se sube el archivo con el flujo de adjuntos de siempre
 * (tipo `PAGARE_FIRMADO`) y luego se registra la firma. Solo se registra/anula con el préstamo APROBADO (14); el candado de Tesorería es del BE.
 */
@Component({
  selector: 'app-pagare-firmado',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    ComprobanteViewerComponent,
  ],
  template: `
    @if (visible()) {
      <mat-card class="pf">
        <mat-card-header>
          <mat-icon mat-card-avatar>draw</mat-icon>
          <mat-card-title>Pagaré firmado</mat-card-title>
          <mat-card-subtitle>Sin el pagaré firmado registrado, Tesorería no puede pagar el desembolso (cuando la regla esté encendida).</mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          @if (cargando()) { <mat-spinner diameter="24"></mat-spinner> }

          @if (estado()?.registrado) {
            <p class="ok">
              <mat-icon>check_circle</mat-icon>
              Firmado el <b>{{ fecha(estado()!.fechaFirma) }}</b> · registró {{ estado()!.usuario || '—' }} el {{ fechaHora(estado()!.fechaRegistro) }}
            </p>
          } @else if (esAprobado()) {
            <div class="registro">
              <div class="archivo">
                @if (estado()?.idAdjunto) {
                  <p class="nota"><mat-icon>attach_file</mat-icon> Ya hay un archivo subido: <b>{{ estado()!.nombreArchivo }}</b>. Si elige otro, reemplaza a ese.</p>
                }
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.gif,.doc,.docx,.xls,.xlsx,.txt" (change)="elegirArchivo($event)" [disabled]="trabajando()" />
              </div>
              <mat-form-field appearance="outline" class="fecha">
                <mat-label>Fecha de firma</mat-label>
                <input matInput type="date" [max]="hoy" [ngModel]="fechaFirma()" (ngModelChange)="fechaFirma.set($event)" name="pfFecha" [disabled]="trabajando()" />
              </mat-form-field>
              <button mat-flat-button color="primary" type="button" [disabled]="trabajando() || !puedeRegistrar()" (click)="registrar()">
                @if (trabajando()) { <mat-spinner diameter="18"></mat-spinner> } @else { <mat-icon>task_alt</mat-icon> }
                Registrar pagaré firmado
              </button>
            </div>
          } @else {
            <p class="nota">Aún no hay pagaré firmado registrado.</p>
          }

          @if (estado()?.idAdjunto) {
            <div class="ver">
              <mat-icon>description</mat-icon>
              <span>{{ estado()!.nombreArchivo }}</span>
              <button mat-button type="button" (click)="alternarVisor()"><mat-icon>visibility</mat-icon> {{ visor() ? 'Ocultar' : 'Ver' }}</button>
              @if (estado()?.registrado && esAprobado()) {
                <button mat-stroked-button color="warn" type="button" [disabled]="trabajando()" (click)="anular()"><mat-icon>undo</mat-icon> Anular registro</button>
              }
            </div>
            @if (visor()) { <app-comprobante-viewer [ruta]="visor()!"></app-comprobante-viewer> }
          } @else if (estado()?.registrado && esAprobado()) {
            <button mat-stroked-button color="warn" type="button" [disabled]="trabajando()" (click)="anular()"><mat-icon>undo</mat-icon> Anular registro</button>
          }

          @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
        </mat-card-content>
      </mat-card>
    }
  `,
  styles: [
    `
      .pf { margin: 12px 0; }
      .registro { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
      .registro .fecha { width: 190px; margin-bottom: -1.25em; }
      .ok { display: flex; align-items: center; gap: 8px; color: #15803d; margin: 4px 0; }
      .nota { display: flex; align-items: center; gap: 6px; color: #64748b; margin: 4px 0; font-size: 13px; }
      .ver { display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
      .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; }
    `,
  ],
})
export class PagareFirmadoComponent {
  private prestamoService = inject(PrestamoService);
  private adjuntoService = inject(AdjuntoService);
  private tipoAdjuntoService = inject(TipoAdjuntoService);
  private solicitudService = inject(SolicitudPrestamoService);
  private archivos = inject(FileService);
  private fechas = inject(FuncionesDatosService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);

  idPrestamo = input<number | null>(null);
  idEntidad = input<number | null>(null);
  /** Estado del préstamo (14 = APROBADO). */
  idEstado = input<number | null>(null);
  /** Avisa al padre cuando cambia el registro. */
  cambio = output<PagareFirmado>();

  estado = signal<PagareFirmado | null>(null);
  cargando = signal(false);
  trabajando = signal(false);
  error = signal('');
  visor = signal<string | null>(null);
  archivo = signal<File | null>(null);
  readonly hoy = this.aIso(new Date());
  fechaFirma = signal(this.aIso(new Date()));

  esAprobado = computed(() => this.idEstado() === ESTADO_APROBADO);
  /** Visible con el préstamo APROBADO o cuando ya tiene registro. */
  visible = computed(() => !!this.idPrestamo() && (this.esAprobado() || !!this.estado()?.registrado));
  puedeRegistrar = computed(() => (!!this.archivo() || !!this.estado()?.idAdjunto) && !!this.fechaFirma());

  constructor() {
    effect(() => {
      const id = this.idPrestamo();
      this.idEstado(); // al cambiar de estado se vuelve a consultar
      untracked(() => {
        if (id) this.consultar(id);
        else this.estado.set(null);
      });
    });
  }

  private aIso(d: Date): string {
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  }

  fecha(f: unknown): string {
    return this.fechas.formatoFecha(f, 2) || '—';
  }

  fechaHora(f: unknown): string {
    const d = this.fechas.convertirFechaDesdeBackend(f as never);
    if (!d) return '—';
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
  }

  private consultar(id: number): void {
    this.cargando.set(true);
    this.prestamoService
      .pagareFirmado(id)
      .pipe(finalize(() => this.cargando.set(false)))
      .subscribe({
        next: (r) => this.estado.set(r),
        error: (e) => this.error.set(mensajeDeError(e, 'No se pudo consultar el pagaré firmado.')),
      });
  }

  elegirArchivo(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0] ?? null;
    this.error.set('');
    if (f) {
      const problema = this.solicitudService.problemaDelArchivo(f);
      if (problema) {
        this.error.set(problema);
        (ev.target as HTMLInputElement).value = '';
        this.archivo.set(null);
        return;
      }
    }
    this.archivo.set(f);
  }

  /** Ver el archivo: se pide la fila del adjunto para saber su ruta. */
  alternarVisor(): void {
    if (this.visor()) {
      this.visor.set(null);
      return;
    }
    const id = this.estado()?.idAdjunto;
    if (!id) return;
    this.adjuntoService.getById(String(id)).subscribe({
      next: (a) => (a?.urlArchivo ? this.visor.set(a.urlArchivo) : this.error.set('El adjunto no tiene archivo.')),
      error: (e) => this.error.set(mensajeDeError(e, 'No se pudo abrir el archivo.')),
    });
  }

  async registrar(): Promise<void> {
    const id = this.idPrestamo();
    if (!id || this.trabajando()) return;
    const fecha = this.fechaFirma();
    if (!fecha) {
      this.error.set('Indique la fecha de firma.');
      return;
    }
    if (fecha > this.hoy) {
      this.error.set('La fecha de firma no puede ser futura.');
      return;
    }
    this.error.set('');
    this.trabajando.set(true);
    try {
      const archivo = this.archivo();
      if (archivo) await this.subir(id, archivo);
      else if (!this.estado()?.idAdjunto) throw new Error('Elija el archivo del pagaré firmado.');
      // Si el registro falla, el adjunto queda: el siguiente intento usa el ya subido.
      const r = await firstValueFrom(this.prestamoService.registrarPagareFirmado(id, usuarioSesion(), fecha));
      this.estado.set(r);
      this.archivo.set(null);
      this.visor.set(null);
      this.cambio.emit(r);
      this.snackBar.open('Pagaré firmado registrado', 'Cerrar', { duration: 5000 });
    } catch (e) {
      this.error.set(e instanceof Error && !(e as { status?: number }).status ? e.message : mensajeDeError(e, 'No se pudo registrar el pagaré firmado.'));
      // El archivo ya pudo haber quedado subido: se refresca para que el siguiente intento lo use.
      this.consultar(id);
    } finally {
      this.trabajando.set(false);
    }
  }

  /** Mismo flujo que los adjuntos de siempre: archivo en `/file/upload/custom` y fila en `POST /adjn` con préstamo y tipo. */
  private async subir(idPrestamo: number, archivo: File): Promise<void> {
    const tipos = (await firstValueFrom(this.tipoAdjuntoService.getAll())) ?? [];
    const tipo = tipos.find((t) => (t.codigoAlterno ?? '').trim().toUpperCase() === CODIGO_ALTERNO_PAGARE_FIRMADO && (t.estado == null || t.estado === 1));
    if (!tipo) throw new Error('Falta el tipo PAGARE FIRMADO: correr el script 447.');
    const dot = archivo.name.lastIndexOf('.');
    const ext = dot >= 0 ? archivo.name.slice(dot).toLowerCase() : '';
    const nombre = `pagare-firmado-${Date.now()}${ext}`;
    const resp = await firstValueFrom(this.archivos.uploadFileCustomPath(archivo, `crd/prestamos/${idPrestamo}`, nombre));
    if (!resp?.success || !resp.filePath) throw new Error(resp?.message || 'No se pudo subir el archivo.');
    const idEntidad = this.idEntidad();
    const fila = {
      tipoAdjunto: { codigo: tipo.codigo },
      prestamo: { codigo: idPrestamo },
      ...(idEntidad ? { entidad: { codigo: idEntidad } } : {}),
      nombreArchivo: archivo.name,
      urlArchivo: resp.filePath,
      mimeType: archivo.type || null,
      estado: 1,
      fechaRegistro: this.solicitudService.ahoraLocalIso(),
      usuarioRegistro: usuarioSesion(),
    };
    try {
      await firstValueFrom(this.adjuntoService.add(fila));
    } catch (e) {
      // La fila no se creó: el archivo huérfano se descarta.
      this.archivos.deleteFile(resp.filePath).subscribe({ error: () => undefined });
      throw e;
    }
  }

  anular(): void {
    const id = this.idPrestamo();
    if (!id) return;
    const data: MotivoDialogData = {
      titulo: 'Anular el registro del pagaré firmado',
      advertencia: 'Tesorería volverá a ver el pagaré como no firmado. Si la orden de desembolso ya está en un lote bancario, avise antes a Tesorería. Indique el motivo.',
      textoConfirmar: 'Anular registro',
    };
    this.dialog
      .open(MotivoDialogComponent, { width: '480px', data })
      .afterClosed()
      .subscribe((motivo?: string | null) => {
        if (!motivo) return;
        this.error.set('');
        this.trabajando.set(true);
        this.prestamoService
          .anularPagareFirmado(id, usuarioSesion(), motivo)
          .pipe(finalize(() => this.trabajando.set(false)))
          .subscribe({
            next: (r) => {
              this.estado.set(r);
              this.cambio.emit(r);
              this.snackBar.open('Registro del pagaré anulado', 'Cerrar', { duration: 5000 });
            },
            error: (e) => this.error.set(mensajeDeError(e, 'No se pudo anular el registro.')),
          });
      });
  }
}
