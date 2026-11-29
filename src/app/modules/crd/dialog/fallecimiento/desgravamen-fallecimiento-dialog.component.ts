import { DecimalPipe } from '@angular/common';
import { Component, Inject, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';

import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../../shared/utils/mensaje-error.util';
import {
  NOMBRE_DESTINO_EXCESO,
  NOMBRE_TRATAMIENTO_FALTANTE,
  PreviaDesgravamen,
  TRATAMIENTO_CUENTA_POR_COBRAR,
  TRATAMIENTO_GARANTE_SALDO_VIVO,
} from '../../model/fallecimiento';
import { PrestamoVivoPreviaFallecimiento } from '../../model/estado-participe-acciones';
import { ComprobanteCobroService } from '../../service/comprobante-cobro.service';
import { EstadoParticipeAccionesService } from '../../service/estado-participe-acciones.service';
import { FallecimientoService } from '../../service/fallecimiento.service';
import { CphdService } from '../../service/cphd.service';
import { GarantePrestamoService } from '../../service/garante-prestamo.service';
import { RespaldoCobroComponent } from '../pagos/respaldo-cobro.component';

export interface DesgravamenFallecimientoDialogData {
  idEntidad: number;
  nombre: string;
  /** Si no viene, el diálogo ofrece los préstamos vivos del fallecido para elegir. */
  idPrestamo?: number;
}

function hoyLocal(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/**
 * «Desgravamen por fallecimiento»: el valor recibido de la aseguradora se reparte (de lo recibido, de cesantía, de jubilación),
 * se muestra lo que el registro no cubre y el exceso, y si hay exceso se elige su destino (obligatorio). Se registra con el
 * comprobante, la fecha del crédito y la cuenta bancaria; queda REGISTRADO y contabilidad lo aprueba.
 *
 * El faltante y las advertencias se muestran con el texto del BE tal cual y SIN lógica propia: la regla del faltante está en
 * cambio (irá a una cuenta por cobrar a los herederos), así que este diálogo no lo bloquea: decide el BE.
 */
@Component({
  selector: 'app-desgravamen-fallecimiento-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatRadioModule,
    MatSelectModule,
    RespaldoCobroComponent,
  ],
  template: `
    <div class="dsg-dialog">
      <div class="cabecera">
        <mat-icon class="icono">health_and_safety</mat-icon>
        <h2 mat-dialog-title>Desgravamen por fallecimiento</h2>
      </div>
      <mat-dialog-content>
        <p class="participe"><strong>{{ data.nombre }}</strong></p>

        @if (cargandoVivos()) {
          <div class="centro"><mat-spinner diameter="26"></mat-spinner><span>Consultando préstamos…</span></div>
        } @else if (errorVivos()) {
          <p class="error" role="alert">{{ errorVivos() }}</p>
        } @else {
          <mat-form-field appearance="outline" class="campo">
            <mat-label>Préstamo a desgravar *</mat-label>
            <mat-select [ngModel]="idPrestamo()" (ngModelChange)="elegirPrestamo($event)" name="prestamoDesgravar" [disabled]="!!data.idPrestamo">
              @for (p of vivos(); track p.idPrestamo) {
                <mat-option [value]="p.idPrestamo">{{ etiquetaPrestamo(p) }}</mat-option>
              }
            </mat-select>
            @if (!vivos().length) { <mat-hint>El fallecido no tiene préstamos vivos</mat-hint> }
          </mat-form-field>

          <div class="fila-valor">
            <mat-form-field appearance="outline" class="campo-valor">
              <mat-label>Valor recibido de la aseguradora *</mat-label>
              <input matInput type="number" step="0.01" min="0.01" [ngModel]="valorTexto()" (ngModelChange)="cambiarValor($event)" name="valorRecibido" />
            </mat-form-field>
            <button mat-stroked-button type="button" [disabled]="!puedeCalcular()" (click)="calcular()">
              @if (calculando()) { <mat-spinner diameter="18"></mat-spinner> } @else { Calcular reparto }
            </button>
          </div>

          @if (errorPrevia()) { <p class="error" role="alert">{{ errorPrevia() }}</p> }

          @if (previa(); as p) {
            <p class="sub">Reparto</p>
            <div class="reparto">
              <div><span class="l">Valor a la fecha del deceso ({{ fecha(p.fechaDeceso) }})</span><span class="v">{{ p.valorADeceso | number: '1.2-2' }}</span></div>
              <div><span class="l">De lo recibido</span><span class="v">{{ p.aplicadoDesgravamen | number: '1.2-2' }}</span></div>
              <div><span class="l">De cesantía (saldo {{ p.saldoCesantia | number: '1.2-2' }})</span><span class="v">{{ p.desdeCesantia | number: '1.2-2' }}</span></div>
              <div><span class="l">De jubilación (saldo {{ p.saldoJubilacion | number: '1.2-2' }})</span><span class="v">{{ p.desdeJubilacion | number: '1.2-2' }}</span></div>
              <div [class.porcobrar]="(p.porCobrar ?? 0) > 0.004">
                <span class="l">Pasa a cuenta por cobrar a los herederos</span><span class="v">{{ p.porCobrar | number: '1.2-2' }}</span>
              </div>
              <div [class.exceso]="(p.exceso ?? 0) > 0.004">
                <span class="l">Exceso</span><span class="v">{{ p.exceso | number: '1.2-2' }}</span>
              </div>
              @if ((p.excesoPorDescuentosPosterioresAlDeceso ?? 0) > 0.004) {
                <div><span class="l">…de ese exceso, por descuentos posteriores al deceso</span><span class="v">{{ p.excesoPorDescuentosPosterioresAlDeceso | number: '1.2-2' }}</span></div>
              }
            </div>
            @for (a of p.advertencias ?? []; track a) {
              <p class="aviso"><mat-icon>warning</mat-icon><span>{{ a }}</span></p>
            }

            @if (hayFaltante() && tratamientos().length) {
              <p class="sub">Qué pasa con el faltante *</p>
              <mat-radio-group class="destinos" [ngModel]="tratamiento()" (ngModelChange)="elegirTratamiento($event)" name="tratamientoFaltante">
                @for (t of tratamientos(); track t) {
                  <mat-radio-button [value]="t">{{ nombreTratamiento(t) }}</mat-radio-button>
                }
              </mat-radio-group>
              @if (tratamiento() === GARANTE) {
                <p class="nota">El depósito paga solo lo exigible a la fecha del deceso ({{ p.exigibleADeceso | number: '1.2-2' }}); el resto del préstamo sigue vivo a cargo del garante, con intereses y mora desde la reanudación (sin retroactivo).</p>
                @if (p.depositoCubreExigible === false) {
                  <p class="aviso"><mat-icon>warning</mat-icon><span>El depósito no cubre lo exigible a la fecha del deceso. Revise las advertencias de arriba antes de registrar.</span></p>
                }
                <div class="aviso-garante">
                  <label class="etiqueta">Aviso al garante (opcional · PDF, imagen o Word)</label>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,.gif,.doc,.docx" (change)="elegirAviso($event)" />
                  @if (aviso(); as a) { <span class="nombre-aviso">{{ a.name }}</span> }
                  @if (errorAviso()) { <p class="error" role="alert">{{ errorAviso() }}</p> }
                </div>
                <mat-form-field appearance="outline" class="campo">
                  <mat-label>Modalidad del abono *</mat-label>
                  <mat-select [ngModel]="modalidad()" (ngModelChange)="modalidad.set($event)" name="modalidadAbono">
                    <mat-option [value]="1">Reduce el plazo</mat-option>
                    <mat-option [value]="2">Reduce la cuota</mat-option>
                  </mat-select>
                </mat-form-field>
              }
            }

            @if (hayExceso()) {
              <p class="sub">Destino del exceso *</p>
              <mat-radio-group class="destinos" [ngModel]="destino()" (ngModelChange)="elegirDestino($event)" name="destinoExceso">
                @for (d of p.destinosExceso ?? []; track d) {
                  <mat-radio-button [value]="d">{{ nombreDestino(d) }}</mat-radio-button>
                }
              </mat-radio-group>
              @if (destino() === 'OTRO_PRESTAMO') {
                <mat-form-field appearance="outline" class="campo">
                  <mat-label>Otro préstamo del fallecido *</mat-label>
                  <mat-select [ngModel]="idPrestamoDestino()" (ngModelChange)="idPrestamoDestino.set($event)" name="prestamoDestino">
                    @for (o of otrosPrestamos(); track o.idPrestamo) {
                      <mat-option [value]="o.idPrestamo">{{ etiquetaPrestamo(o) }}</mat-option>
                    }
                  </mat-select>
                  @if (!otrosPrestamos().length) { <mat-hint>No tiene otros préstamos vivos</mat-hint> }
                </mat-form-field>
              }
            }

            <p class="sub">Registro</p>
            <mat-form-field appearance="outline" class="campo">
              <mat-label>Fecha del crédito en el banco *</mat-label>
              <input matInput type="date" [max]="hoy" [ngModel]="fechaCredito()" (ngModelChange)="fechaCredito.set($event)" name="fechaCredito" />
            </mat-form-field>
            <app-respaldo-cobro [requerido]="true" [monto]="valorNumero()"></app-respaldo-cobro>
            <mat-form-field appearance="outline" class="campo">
              <mat-label>Observación</mat-label>
              <textarea matInput rows="2" maxlength="500" [ngModel]="observacion()" (ngModelChange)="observacion.set($event)" name="obsDesgravamen"></textarea>
            </mat-form-field>
          }
        }

        @if (errorEnvio()) { <p class="error" role="alert">{{ errorEnvio() }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="enviando()" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="primary" type="button" [disabled]="!puedeRegistrar()" (click)="registrar()">
          @if (enviando()) { <mat-spinner diameter="18"></mat-spinner> } @else { Registrar }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .dsg-dialog { width: min(780px, 94vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #1565c0; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .participe { margin: 0 0 0.5rem; }
      .centro { display: flex; align-items: center; gap: 0.6rem; padding: 0.5rem 0; }
      .campo { width: 100%; }
      .fila-valor { display: flex; align-items: flex-start; gap: 0.8rem; }
      .campo-valor { flex: 1; }
      .sub { margin: 0.6rem 0 0.25rem; font-weight: 600; }
      .reparto { border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.4rem 0.7rem; }
      .reparto > div { display: flex; justify-content: space-between; gap: 1rem; padding: 2px 0; }
      .reparto .v { font-variant-numeric: tabular-nums; font-weight: 600; }
      .reparto .porcobrar { color: #b45309; }
      .reparto .exceso { color: #166534; }
      .aviso { display: flex; gap: 0.5rem; background: #fff8e1; border: 1px solid #ffe082; color: #5d4037; padding: 0.4rem 0.7rem; border-radius: 6px; margin: 0.3rem 0; }
      .destinos { display: flex; flex-direction: column; margin-bottom: 0.4rem; }
      .aviso-garante { margin: 0.4rem 0 0.8rem; }
      .etiqueta { display: block; font-size: 0.85rem; color: #475569; margin-bottom: 0.25rem; }
      .nombre-aviso { margin-left: 0.5rem; font-size: 0.85rem; color: #166534; }
      .nota { color: #475569; font-size: 0.85rem; margin: 0.2rem 0 0.5rem; }
      .error { color: #b71c1c; margin: 0.25rem 0 0.5rem; font-size: 0.88rem; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class DesgravamenFallecimientoDialogComponent implements OnInit {
  private funcionesDatos = inject(FuncionesDatosService);
  private comprobantes = inject(ComprobanteCobroService);
  private accionesParticipe = inject(EstadoParticipeAccionesService);
  private servicio = inject(FallecimientoService);
  private cphd = inject(CphdService);
  private garantes = inject(GarantePrestamoService);

  readonly hoy = hoyLocal();
  readonly respaldo = viewChild(RespaldoCobroComponent);

  vivos = signal<PrestamoVivoPreviaFallecimiento[]>([]);
  cargandoVivos = signal(true);
  errorVivos = signal('');

  idPrestamo = signal<number | null>(null);
  valorTexto = signal<number | string | null>(null);
  /** Valor con el que se calculó el reparto: si el usuario lo cambia hay que recalcular. */
  private valorCalculado = signal<number | null>(null);
  previa = signal<PreviaDesgravamen | null>(null);
  calculando = signal(false);
  errorPrevia = signal('');

  readonly GARANTE = TRATAMIENTO_GARANTE_SALDO_VIVO;
  /** Tratamiento del faltante elegido (solo cuenta si hay faltante). */
  tratamiento = signal<string | null>(null);
  /** 1 reduce plazo, 2 reduce cuota; obligatoria con GARANTE_SALDO_VIVO. */
  modalidad = signal<number | null>(null);
  aviso = signal<File | null>(null);
  errorAviso = signal('');
  /** El desgravamen ya quedó registrado (si el aviso falla, no se puede registrar de nuevo). */
  registrado = signal(false);
  destino = signal<string | null>(null);
  idPrestamoDestino = signal<number | null>(null);
  fechaCredito = signal('');
  observacion = signal('');
  enviando = signal(false);
  errorEnvio = signal('');

  valorNumero = computed(() => {
    const v = this.valorTexto();
    if (v === null || v === '' || v === undefined) return null;
    const n = Math.round(Number(v) * 100) / 100;
    return isNaN(n) || n <= 0 ? null : n;
  });

  puedeCalcular = computed(() => !!this.idPrestamo() && this.valorNumero() !== null && !this.calculando() && !this.enviando());

  hayExceso = computed(() => (this.previa()?.exceso ?? 0) > 0.004);
  hayFaltante = computed(() => (this.previa()?.porCobrar ?? 0) > 0.004);
  tratamientos = computed(() => this.previa()?.tratamientosPermitidos ?? []);

  otrosPrestamos = computed(() => this.vivos().filter((p) => p.idPrestamo !== this.idPrestamo()));

  puedeRegistrar = computed(() => {
    const p = this.previa();
    if (!p || this.enviando() || this.calculando() || this.registrado()) return false;
    // El reparto mostrado tiene que ser el del valor que se va a registrar.
    if (this.valorNumero() === null || this.valorNumero() !== this.valorCalculado()) return false;
    if (!this.fechaCredito() || this.fechaCredito() > this.hoy) return false;
    if (!this.respaldo()?.completo()) return false;
    if (this.hayFaltante() && this.tratamientos().length) {
      if (!this.tratamiento()) return false;
      if (this.tratamiento() === TRATAMIENTO_GARANTE_SALDO_VIVO && !this.modalidad()) return false;
    }
    if (this.hayExceso()) {
      if (!this.destino()) return false;
      if (this.destino() === 'OTRO_PRESTAMO' && !this.idPrestamoDestino()) return false;
    }
    return true;
  });

  constructor(
    private dialogRef: MatDialogRef<DesgravamenFallecimientoDialogComponent, boolean>,
    @Inject(MAT_DIALOG_DATA) public data: DesgravamenFallecimientoDialogData,
  ) {}

  ngOnInit(): void {
    if (this.data.idPrestamo) this.idPrestamo.set(this.data.idPrestamo);
    // Los préstamos vivos salen de la previa del fallecimiento (no hay un endpoint dedicado).
    this.accionesParticipe.previaFallecimiento(this.data.idEntidad).subscribe({
      next: (p) => {
        this.vivos.set(p.prestamosVivos ?? []);
        this.cargandoVivos.set(false);
      },
      error: (mensaje: string) => {
        this.errorVivos.set(mensaje);
        this.cargandoVivos.set(false);
      },
    });
  }

  etiquetaPrestamo(p: PrestamoVivoPreviaFallecimiento): string {
    return `Operación ${p.idAsoprep ?? p.idPrestamo}${p.producto ? ' · ' + p.producto : ''}`;
  }

  nombreDestino(d: string): string {
    return NOMBRE_DESTINO_EXCESO[d] ?? d;
  }

  fecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  elegirPrestamo(id: number): void {
    this.idPrestamo.set(id);
    this.reiniciarReparto();
  }

  cambiarValor(v: number | string | null): void {
    this.valorTexto.set(v);
  }

  elegirAviso(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (!f) return;
    const problema = this.cphd.problemaDelArchivo(f);
    this.errorAviso.set(problema ?? '');
    this.aviso.set(problema ? null : f);
  }

  nombreTratamiento(t: string): string {
    return NOMBRE_TRATAMIENTO_FALTANTE[t] ?? t;
  }

  elegirTratamiento(t: string): void {
    this.tratamiento.set(t);
    if (t !== TRATAMIENTO_GARANTE_SALDO_VIVO) {
      this.modalidad.set(null);
      this.aviso.set(null);
      this.errorAviso.set('');
    }
  }

  elegirDestino(d: string): void {
    this.destino.set(d);
    this.idPrestamoDestino.set(null);
  }

  private reiniciarReparto(): void {
    this.previa.set(null);
    this.valorCalculado.set(null);
    this.destino.set(null);
    this.idPrestamoDestino.set(null);
    this.errorPrevia.set('');
  }

  calcular(): void {
    const id = this.idPrestamo();
    const valor = this.valorNumero();
    if (!id || valor === null || !this.puedeCalcular()) return;
    this.calculando.set(true);
    this.errorPrevia.set('');
    this.servicio.previaDesgravamen(id, valor).subscribe({
      next: (p) => {
        this.calculando.set(false);
        this.previa.set(p);
        this.valorCalculado.set(valor);
        this.modalidad.set(null);
        const permitidos = p.tratamientosPermitidos ?? [];
        this.tratamiento.set(permitidos.includes(TRATAMIENTO_CUENTA_POR_COBRAR) ? TRATAMIENTO_CUENTA_POR_COBRAR : (permitidos[0] ?? null));
        this.destino.set(null);
        this.idPrestamoDestino.set(null);
      },
      error: (mensaje: string) => {
        this.calculando.set(false);
        this.previa.set(null);
        this.valorCalculado.set(null);
        this.errorPrevia.set(mensaje);
      },
    });
  }

  cancelar(): void {
    // Si ya se registró (y solo falló el aviso), cerrar es avisar que el desgravamen quedó registrado.
    this.dialogRef.close(this.registrado());
  }

  /**
   * El aviso al garante es opcional y se sube DESPUÉS de registrar, como adjunto de la entidad del GARANTE con el código del
   * registro como referencia. Si falla, el desgravamen ya está registrado: se avisa y se deja cerrar.
   */
  private subirAvisoYCerrar(idPrestamo: number, idRegistro: number | null): void {
    const archivo = this.aviso();
    if (!archivo || !idRegistro || this.tratamiento() !== TRATAMIENTO_GARANTE_SALDO_VIVO) {
      this.enviando.set(false);
      this.dialogRef.close(true);
      return;
    }
    const falla = (e: unknown) => {
      this.enviando.set(false);
      this.errorEnvio.set(`El desgravamen quedó registrado, pero el aviso al garante no se pudo subir: ${typeof e === 'string' ? e : 'error desconocido'}. Súbalo después desde el expediente del garante.`);
    };
    this.garantes.porPrestamo(idPrestamo).subscribe({
      next: (g) => {
        const idGarante = g?.idEntidad ?? null;
        if (!idGarante) return falla("el garante no es partícipe, no tiene entidad donde adjuntar");
        this.cphd.crearAvisoGarante(idGarante, idRegistro, archivo, usuarioSesion()).subscribe({
          next: () => {
            this.enviando.set(false);
            this.dialogRef.close(true);
          },
          error: falla,
        });
      },
      error: () => falla("no se pudo consultar al garante"),
    });
  }

  /**
   * Primero se archiva el comprobante (su ruta viaja en la solicitud) y luego se registra. Si el registro falla, el archivo ya
   * subido se descarta para no dejarlo huérfano.
   */
  registrar(): void {
    const idPrestamo = this.idPrestamo();
    const valor = this.valorNumero();
    const datos = this.respaldo()?.datos();
    if (!idPrestamo || valor === null || !datos?.cuenta || !datos.archivo || !this.puedeRegistrar()) return;

    this.enviando.set(true);
    this.errorEnvio.set('');
    const hoy = new Date();
    const carpeta = `fallecimientos/${hoy.getFullYear()}/${String(hoy.getMonth() + 1).padStart(2, '0')}`;

    this.comprobantes.archivar(datos.archivo, carpeta, `desgravamen-${idPrestamo}`).subscribe((archivado) => {
      if (archivado.error || !archivado.ruta) {
        this.enviando.set(false);
        this.errorEnvio.set(this.comprobantes.mensajeDeFallo(archivado.error ?? ''));
        return;
      }
      const ruta = archivado.ruta;
      this.servicio
        .registrarDesgravamen(idPrestamo, {
          valorRecibido: valor,
          fechaCredito: this.fechaCredito(),
          idCuentaBancaria: datos.cuenta!.codigo,
          referencia: datos.referencia,
          rutaRespaldo: ruta,
          ...(this.hayExceso() && this.destino() ? { destinoExceso: this.destino()! } : {}),
          ...(this.hayExceso() && this.destino() === 'OTRO_PRESTAMO' && this.idPrestamoDestino()
            ? { idPrestamoDestino: this.idPrestamoDestino()! }
            : {}),
          ...(this.hayFaltante() && this.tratamiento() ? { tratamientoFaltante: this.tratamiento()! } : {}),
          ...(this.hayFaltante() && this.tratamiento() === TRATAMIENTO_GARANTE_SALDO_VIVO && this.modalidad() ? { modalidadAbono: this.modalidad()! } : {}),
          ...(this.observacion().trim() ? { observacion: this.observacion().trim() } : {}),
          usuario: usuarioSesion(),
        })
        .subscribe({
          next: (registro) => {
            this.registrado.set(true);
            this.subirAvisoYCerrar(idPrestamo, registro?.codigo ?? null);
          },
          error: (mensaje: string) => {
            this.enviando.set(false);
            this.comprobantes.descartar(ruta);
            this.errorEnvio.set(mensajeDeError(mensaje, 'No se pudo registrar el desgravamen.'));
          },
        });
    });
  }
}
