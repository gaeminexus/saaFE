import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MaterialFormModule } from '../../modules/material-form.module';
import { SelectorCentroCostoComponent } from '../selector-centro-costo/selector-centro-costo.component';

export interface CentroCostoDialogData {
  titulo: string;
  /** Texto que dice a qué documentos se aplica el centro (p. ej. «se aplica a todos los documentos del lote»). */
  aviso?: string;
  textoConfirmar?: string;
}

export interface CentroCostoDialogResult {
  /** Centro elegido, o `null` si no se eligió (permitido solo si el backend no lo exige). */
  idCentroCosto: number | null;
}

/** N-8 (b2): pide UN centro de costo antes de una acción que contabiliza. Cancelar cierra con `null`. */
@Component({
  selector: 'app-centro-costo-dialog',
  standalone: true,
  imports: [MatDialogModule, MaterialFormModule, SelectorCentroCostoComponent],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>
    <mat-dialog-content>
      @if (data.aviso) {
        <p>{{ data.aviso }}</p>
      }
      <app-selector-centro-costo [(value)]="idCentroCosto" [requerido]="true" [(obligatorio)]="centroObligatorio" />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" (click)="ref.close(null)">Cancelar</button>
      <button mat-raised-button color="primary" type="button" [disabled]="centroObligatorio && idCentroCosto == null" (click)="ref.close({ idCentroCosto })">
        {{ data.textoConfirmar || 'Continuar' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class CentroCostoDialogComponent {
  idCentroCosto: number | null = null;
  centroObligatorio = false;

  constructor(
    public ref: MatDialogRef<CentroCostoDialogComponent, CentroCostoDialogResult | null>,
    @Inject(MAT_DIALOG_DATA) public data: CentroCostoDialogData,
  ) {}
}
