import { Component, Inject, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { AccionSolicitud } from '../../model/solicitud/solicitud-prestamo';

export type ModoDecisionSolicitud = 'aprobar' | 'rechazar' | 'devolver' | 'excepcion';

export interface DecisionSolicitudDialogData {
  modo: ModoDecisionSolicitud;
  idSolicitud: number;
  /** Aprobar: el nivel que aprueba es el último (se exige empresa y se ofrece la fecha contable). */
  esUltimoNivel?: boolean;
  /** Empresa de la sesión; el último nivel la necesita. */
  idEmpresa?: number | null;
}

/** Lo que devuelve el diálogo: el cuerpo de la acción sin el usuario (lo pone quien llama). */
export type DecisionSolicitudResultado = Omit<AccionSolicitud, 'usuario'>;

function hoyLocal(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

const TEXTOS: Record<ModoDecisionSolicitud, { titulo: string; boton: string; icono: string; ayuda: string }> = {
  aprobar: { titulo: 'Aprobar solicitud', boton: 'Aprobar', icono: 'check_circle', ayuda: 'Registra la decisión de su nivel. El número y la fecha del acta son obligatorios.' },
  rechazar: { titulo: 'Rechazar solicitud', boton: 'Rechazar', icono: 'block', ayuda: 'La solicitud queda RECHAZADA y no se puede reabrir. Motivo y acta obligatorios.' },
  devolver: { titulo: 'Devolver para corrección', boton: 'Devolver', icono: 'undo', ayuda: 'Vuelve a crédito para corregir; se invalidan las aprobaciones de nivel. El motivo es obligatorio; el acta, opcional.' },
  excepcion: { titulo: 'Excepción de capacidad de pago', boton: 'Registrar excepción', icono: 'gavel', ayuda: 'Solo la registra un usuario del nivel Comité. Permite que la solicitud avance aunque la capacidad no alcance. Motivo obligatorio.' },
};

/**
 * Decisión sobre una solicitud en aprobación. Aprobar y rechazar exigen el número y la fecha del acta (no futura); devolver, el
 * motivo (y el acta si se indica); la excepción, el motivo. El último nivel que aprueba pide además la empresa y, opcional, la
 * fecha contable. Los errores del servidor los muestra quien abre el diálogo.
 */
@Component({
  selector: 'app-decision-solicitud-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <div class="ds">
      <div class="cab"><mat-icon>{{ txt.icono }}</mat-icon><h2 mat-dialog-title>{{ txt.titulo }} {{ data.idSolicitud }}</h2></div>
      <mat-dialog-content>
        <p class="ayuda">{{ txt.ayuda }}</p>

        @if (pideActa) {
          <div class="fila">
            <mat-form-field appearance="outline">
              <mat-label>Número de acta {{ actaObligatoria ? '*' : '' }}</mat-label>
              <input matInput maxlength="50" [ngModel]="numeroActa()" (ngModelChange)="numeroActa.set($event)" name="numActa" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Fecha del acta {{ actaObligatoria ? '*' : '' }}</mat-label>
              <input matInput type="date" [max]="hoy" [ngModel]="fechaActa()" (ngModelChange)="fechaActa.set($event)" name="fecActa" />
            </mat-form-field>
          </div>
          @if (fechaFutura()) { <p class="error" role="alert">La fecha del acta no puede ser futura.</p> }
        }

        @if (pideMotivo) {
          <mat-form-field appearance="outline" class="ancho">
            <mat-label>Motivo *</mat-label>
            <textarea matInput rows="3" maxlength="1000" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoDecision"></textarea>
          </mat-form-field>
        }

        @if (data.modo === 'aprobar') {
          <mat-form-field appearance="outline" class="ancho">
            <mat-label>Observación</mat-label>
            <input matInput maxlength="500" [ngModel]="observacion()" (ngModelChange)="observacion.set($event)" name="obsAprobar" />
          </mat-form-field>
          @if (data.esUltimoNivel) {
            <p class="nota">Es el último nivel: al aprobar nace el préstamo con la empresa de su sesión{{ data.idEmpresa ? '' : ' (no se encontró la empresa de la sesión)' }}.</p>
            <mat-form-field appearance="outline" class="ancho">
              <mat-label>Fecha contable (opcional; por defecto hoy)</mat-label>
              <input matInput type="date" [max]="hoy" [ngModel]="fechaContable()" (ngModelChange)="fechaContable.set($event)" name="fecContable" />
            </mat-form-field>
          }
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-flat-button color="primary" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">{{ txt.boton }}</button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .ds { width: min(560px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cab { display: flex; align-items: center; gap: 0.6rem; }
      h2 { margin: 0; font-size: 1.15rem; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; }
      .nota { color: #64748b; font-size: 0.85rem; margin: 0 0 0.5rem; }
      .error { color: #b71c1c; margin: 0 0 0.5rem; font-size: 0.88rem; }
      .ancho { width: 100%; }
      .fila { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; }
    `,
  ],
})
export class DecisionSolicitudDialogComponent {
  readonly hoy = hoyLocal();
  readonly txt;

  numeroActa = signal('');
  fechaActa = signal('');
  motivo = signal('');
  observacion = signal('');
  fechaContable = signal('');

  fechaFutura = computed(() => !!this.fechaActa() && this.fechaActa() > this.hoy);

  constructor(
    private dialogRef: MatDialogRef<DecisionSolicitudDialogComponent, DecisionSolicitudResultado>,
    @Inject(MAT_DIALOG_DATA) public data: DecisionSolicitudDialogData,
  ) {
    this.txt = TEXTOS[data.modo];
  }

  get pideActa(): boolean {
    return this.data.modo !== 'excepcion';
  }
  get actaObligatoria(): boolean {
    return this.data.modo === 'aprobar' || this.data.modo === 'rechazar';
  }
  get pideMotivo(): boolean {
    return this.data.modo !== 'aprobar';
  }

  puedeConfirmar = computed(() => {
    if (this.pideMotivo && !this.motivo().trim()) return false;
    if (this.pideActa) {
      const hayAlgo = !!this.numeroActa().trim() || !!this.fechaActa();
      if (this.actaObligatoria && (!this.numeroActa().trim() || !this.fechaActa())) return false;
      // En devolver el acta es opcional, pero si se indica uno de los dos campos hay que indicar los dos.
      if (hayAlgo && (!this.numeroActa().trim() || !this.fechaActa())) return false;
      if (this.fechaFutura()) return false;
    }
    if (this.data.modo === 'aprobar' && this.data.esUltimoNivel && !this.data.idEmpresa) return false;
    return true;
  });

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    if (!this.puedeConfirmar()) return;
    const r: DecisionSolicitudResultado = {};
    if (this.pideMotivo) r.motivo = this.motivo().trim();
    if (this.pideActa && this.numeroActa().trim()) {
      r.numeroActa = this.numeroActa().trim();
      r.fechaActa = this.fechaActa();
    }
    if (this.data.modo === 'aprobar') {
      if (this.observacion().trim()) r.observacion = this.observacion().trim();
      if (this.data.esUltimoNivel) {
        r.idEmpresa = this.data.idEmpresa ?? undefined;
        if (this.fechaContable()) r.fechaContable = this.fechaContable();
      }
    }
    this.dialogRef.close(r);
  }
}
