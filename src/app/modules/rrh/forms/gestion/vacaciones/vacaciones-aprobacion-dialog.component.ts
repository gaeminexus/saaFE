import { CommonModule } from '@angular/common';
import { Component, Inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { SolicitudVacaciones } from '../../../model/solicitud-vacaciones';

export interface VacacionesAprobacionData {
  action: 'approve' | 'reject' | 'cancel';
  item: SolicitudVacaciones;
}

@Component({
  selector: 'app-vacaciones-aprobacion-dialog',
  standalone: true,
  imports: [CommonModule, MaterialFormModule],
  templateUrl: './vacaciones-aprobacion-dialog.component.html',
  styleUrls: ['./vacaciones-aprobacion-dialog.component.scss'],
})
export class VacacionesAprobacionDialogComponent {
  observacion = signal<string>('');
  errorMsg = signal<string>('');

  constructor(
    private dialogRef: MatDialogRef<VacacionesAprobacionDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: VacacionesAprobacionData,
  ) {}

  onCancelar(): void {
    this.dialogRef.close(null);
  }

  onConfirmar(): void {
    const obs = this.observacion().trim();
    if ((this.data.action === 'reject' || this.data.action === 'cancel') && !obs) {
      this.errorMsg.set('Observacion es obligatoria');
      return;
    }

    this.dialogRef.close({ action: this.data.action, observacion: obs || null });
  }

  titulo(): string {
    if (this.data.action === 'approve') return 'Aprobar solicitud';
    if (this.data.action === 'reject') return 'Rechazar solicitud';
    return this.esAnulacionDeAprobada() ? 'Anular aprobación' : 'Cancelar solicitud';
  }

  /** Cancelar una solicitud APROBADA deshace la aprobación (novedad y saldo), no solo la cancela. */
  private esAnulacionDeAprobada(): boolean {
    return this.data.action === 'cancel' && (this.data.item?.estado ?? '').toString().toUpperCase() === 'APROBADA';
  }

  descripcion(): string {
    if (this.data.action === 'approve') {
      return 'Se marcara la solicitud como aprobada.';
    }
    if (this.data.action === 'reject') {
      return 'La solicitud sera rechazada con observacion.';
    }
    return this.esAnulacionDeAprobada()
      ? 'Se borrara la novedad de vacaciones pagadas, se devolveran los dias al saldo y la solicitud quedara ANULADA.'
      : 'La solicitud sera cancelada.';
  }
}
