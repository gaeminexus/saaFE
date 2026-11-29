import { DecimalPipe } from '@angular/common';
import { Component, Inject, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import { ComprobanteCobroService } from '../../service/comprobante-cobro.service';
import { CphdService } from '../../service/cphd.service';
import { RespaldoCobroComponent } from '../pagos/respaldo-cobro.component';

export type ModoCuentaHerederos = 'pago' | 'compensacion' | 'castigo';

export interface AccionCuentaHerederosDialogData {
  modo: ModoCuentaHerederos;
  idCuenta: number;
  idEntidad: number;
  nombreParticipe: string;
  /** Saldo menos lo registrado sin aprobar: lo máximo que se puede mover ahora. */
  saldoDisponible: number;
}

function hoyLocal(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

const TEXTOS: Record<ModoCuentaHerederos, { titulo: string; icono: string; boton: string; ayuda: string }> = {
  pago: {
    titulo: 'Pago de los herederos',
    icono: 'payments',
    boton: 'Registrar pago',
    ayuda: 'Los herederos pagan parte o todo el saldo. Queda REGISTRADO y contabilidad lo aprueba; el asiento es banco contra la cuenta por cobrar.',
  },
  compensacion: {
    titulo: 'Compensación manual',
    icono: 'swap_horiz',
    boton: 'Registrar compensación',
    ayuda:
      'Se descuenta de lo que se iba a entregar a los herederos, solo contra el «excedente de desgravamen por entregar». El valor del sepelio no se puede compensar. Contabilidad la aprueba.',
  },
  castigo: {
    titulo: 'Castigo de lo incobrable',
    icono: 'gavel',
    boton: 'Registrar castigo',
    ayuda:
      'Salida de lo incobrable. Exige la decisión escrita completa: el documento, el responsable y el motivo. Contabilidad lo aprueba. Es una regla contable nueva: confirme con el contador antes de usarlo.',
  },
};

/**
 * Acción sobre una cuenta por cobrar a los herederos: pago (con cuenta bancaria, referencia y comprobante, como en el
 * desgravamen), compensación manual o castigo (con documento, responsable y motivo). Registra el movimiento REGISTRADO; la
 * aprobación es de contabilidad. Los errores del BE (SEPELIO_NO_COMPENSABLE, TIPO_NO_COMPENSABLE, VALOR_MAYOR_QUE_SALDO…) salen
 * tal cual. Cierra con `true` si se registró.
 */
@Component({
  selector: 'app-accion-cuenta-herederos-dialog',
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
    RespaldoCobroComponent,
  ],
  template: `
    <div class="ac">
      <div class="cab"><mat-icon>{{ txt.icono }}</mat-icon><h2 mat-dialog-title>{{ txt.titulo }}</h2></div>
      <mat-dialog-content>
        <p class="part"><b>{{ data.nombreParticipe }}</b> · cuenta {{ data.idCuenta }} · disponible <b>{{ data.saldoDisponible | number: '1.2-2' }}</b></p>
        <p class="ayuda">{{ txt.ayuda }}</p>

        <div class="fila">
          <mat-form-field appearance="outline">
            <mat-label>Valor {{ data.modo === 'castigo' ? '(vacío = todo el saldo)' : '*' }}</mat-label>
            <input matInput type="number" step="0.01" min="0.01" [ngModel]="valorTexto()" (ngModelChange)="valorTexto.set($event)" name="valorCphd" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Fecha (opcional; por defecto hoy)</mat-label>
            <input matInput type="date" [max]="hoy" [ngModel]="fecha()" (ngModelChange)="fecha.set($event)" name="fechaCphd" />
          </mat-form-field>
        </div>
        @if (valorExcede()) { <p class="error" role="alert">El valor no puede pasar de lo disponible ({{ data.saldoDisponible | number: '1.2-2' }}).</p> }

        @if (data.modo === 'pago') {
          <app-respaldo-cobro [requerido]="true" [monto]="valorNumero()"></app-respaldo-cobro>
        }

        @if (data.modo === 'castigo') {
          <div class="archivo">
            <label class="etiqueta">Documento de la decisión * (PDF, imagen o Word)</label>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.gif,.doc,.docx" (change)="elegirArchivo($event)" />
            @if (archivo(); as a) { <span class="nombre">{{ a.name }}</span> }
            @if (errorArchivo()) { <p class="error" role="alert">{{ errorArchivo() }}</p> }
          </div>
          <mat-form-field appearance="outline" class="ancho">
            <mat-label>Responsable de la decisión (usuario) *</mat-label>
            <input matInput maxlength="100" [ngModel]="responsable()" (ngModelChange)="responsable.set($event)" name="respCphd" />
          </mat-form-field>
          <mat-form-field appearance="outline" class="ancho">
            <mat-label>Motivo *</mat-label>
            <textarea matInput rows="3" maxlength="1000" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoCphd"></textarea>
          </mat-form-field>
        }

        @if (errorEnvio()) { <p class="error" role="alert">{{ errorEnvio() }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="enviando()" (click)="cancelar()">Cancelar</button>
        <button mat-flat-button color="primary" type="button" [disabled]="!puedeRegistrar()" (click)="registrar()">
          @if (enviando()) { <mat-spinner diameter="18"></mat-spinner> } @else { {{ txt.boton }} }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .ac { width: min(680px, 94vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cab { display: flex; align-items: center; gap: 0.6rem; }
      h2 { margin: 0; font-size: 1.15rem; }
      .part { margin: 0.2rem 0; }
      .ayuda { color: #475569; font-size: 0.88rem; margin: 0 0 0.7rem; }
      .fila { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; }
      .ancho { width: 100%; }
      .error { color: #b71c1c; font-size: 0.88rem; margin: 0.2rem 0 0.5rem; }
      .archivo { margin: 0.4rem 0 0.8rem; }
      .etiqueta { display: block; font-size: 0.85rem; color: #475569; margin-bottom: 0.25rem; }
      .nombre { margin-left: 0.5rem; font-size: 0.85rem; color: #166534; }
    `,
  ],
})
export class AccionCuentaHerederosDialogComponent {
  private servicio = inject(CphdService);
  private comprobantes = inject(ComprobanteCobroService);

  readonly hoy = hoyLocal();
  readonly txt;
  readonly respaldo = viewChild(RespaldoCobroComponent);

  valorTexto = signal<number | string | null>(null);
  fecha = signal('');
  archivo = signal<File | null>(null);
  errorArchivo = signal('');
  responsable = signal('');
  motivo = signal('');
  enviando = signal(false);
  errorEnvio = signal('');

  valorNumero = computed(() => {
    const v = this.valorTexto();
    if (v === null || v === '' || v === undefined) return null;
    const n = Math.round(Number(v) * 100) / 100;
    return isNaN(n) || n <= 0 ? null : n;
  });

  valorExcede = computed(() => (this.valorNumero() ?? 0) > this.data.saldoDisponible + 0.004);

  puedeRegistrar = computed(() => {
    if (this.enviando() || this.valorExcede()) return false;
    if (this.fecha() && this.fecha() > this.hoy) return false;
    const castigo = this.data.modo === 'castigo';
    if (!castigo && this.valorNumero() === null) return false;
    if (castigo && this.valorTexto() !== null && this.valorTexto() !== '' && this.valorNumero() === null) return false;
    if (this.data.modo === 'pago' && !this.respaldo()?.completo()) return false;
    if (castigo && (!this.archivo() || !this.responsable().trim() || !this.motivo().trim())) return false;
    return true;
  });

  constructor(
    private dialogRef: MatDialogRef<AccionCuentaHerederosDialogComponent, boolean>,
    @Inject(MAT_DIALOG_DATA) public data: AccionCuentaHerederosDialogData,
  ) {
    this.txt = TEXTOS[data.modo];
  }

  elegirArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (!f) return;
    const problema = this.servicio.problemaDelArchivo(f);
    this.errorArchivo.set(problema ?? '');
    this.archivo.set(problema ? null : f);
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  registrar(): void {
    if (!this.puedeRegistrar()) return;
    this.enviando.set(true);
    this.errorEnvio.set('');
    const usuario = usuarioSesion();
    const fecha = this.fecha() || undefined;
    const valor = this.valorNumero();
    const fin = { next: () => this.cerrar(), error: (e: string) => this.fallar(e) };

    if (this.data.modo === 'compensacion') {
      this.servicio.compensacion(this.data.idCuenta, { valor: valor!, fecha, usuario }).subscribe(fin);
      return;
    }

    if (this.data.modo === 'castigo') {
      this.servicio
        .crearAdjuntoDecisionCastigo(this.data.idEntidad, this.data.idCuenta, this.archivo()!, this.motivo().trim(), usuario)
        .subscribe({
          next: (idAdjunto) =>
            this.servicio
              .castigo(this.data.idCuenta, {
                ...(valor !== null ? { valor } : {}),
                fecha,
                idAdjuntoDecision: idAdjunto,
                usuarioResponsable: this.responsable().trim(),
                motivo: this.motivo().trim(),
                usuario,
              })
              .subscribe(fin),
          error: (e: string) => this.fallar(e),
        });
      return;
    }

    // Pago: primero se archiva el comprobante (su ruta viaja en la solicitud); si el registro falla, se descarta.
    const datos = this.respaldo()?.datos();
    if (!datos?.cuenta || !datos.archivo) {
      this.fallar('Faltan los datos del respaldo del pago.');
      return;
    }
    const d = new Date();
    const carpeta = `cphd/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    this.comprobantes.archivar(datos.archivo, carpeta, `pago-cuenta-${this.data.idCuenta}`).subscribe((archivado) => {
      if (archivado.error || !archivado.ruta) {
        this.fallar(this.comprobantes.mensajeDeFallo(archivado.error ?? ''));
        return;
      }
      const ruta = archivado.ruta;
      this.servicio
        .pago(this.data.idCuenta, {
          valor: valor!,
          fecha,
          idCuentaBancaria: datos.cuenta!.codigo,
          referencia: datos.referencia,
          rutaRespaldo: ruta,
          usuario,
        })
        .subscribe({
          next: () => this.cerrar(),
          error: (e: string) => {
            this.comprobantes.descartar(ruta);
            this.fallar(e);
          },
        });
    });
  }

  private cerrar(): void {
    this.enviando.set(false);
    this.dialogRef.close(true);
  }

  private fallar(e: string): void {
    this.enviando.set(false);
    this.errorEnvio.set(e);
  }
}
