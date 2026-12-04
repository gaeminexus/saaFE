import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import { DocumentoCxp } from '../../../../model/documento-cxp';
import { ProductoPago } from '../../../../model/producto_pago';
import { FacturaCompraService } from '../../../../service/factura-compra.service';
import { cuentaDeProducto } from '../../../../util/cuenta-producto';
import { SelectorProductoIntermediarioComponent } from '../selector-producto-intermediario/selector-producto-intermediario.component';

export interface RecontabilizarIntermediarioResult {
  esIntermediario: boolean;
  idProductoIntermediario: number | null;
}

/**
 * Cambia la marca de intermediario de una factura con la contabilidad anulada y genera el asiento otra vez. Antes de
 * confirmar muestra la cuenta del grupo del producto elegido; también permite quitar la marca.
 */
@Component({
  selector: 'app-recontabilizar-intermediario-dialog',
  standalone: true,
  imports: [FormsModule, MaterialFormModule, MatDialogModule, SelectorProductoIntermediarioComponent],
  template: `
    <h2 mat-dialog-title>Recontabilizar como intermediario</h2>
    <mat-dialog-content>
      <p>Documento <strong>{{ data.documento.serieComprobante }}</strong>. Se generará un asiento contable nuevo.</p>

      @if (cargando()) {
        <mat-spinner diameter="28"></mat-spinner>
      } @else {
        @if (marcada()) {
          <mat-checkbox [ngModel]="quitar()" (ngModelChange)="quitar.set($event)">Quitar la marca de intermediario</mat-checkbox>
        }
        @if (sinDato()) {
          <p class="aviso">No se pudo leer si la factura ya está marcada como intermediario.</p>
        }

        @if (quitar()) {
          <p>La factura se contabilizará de la forma normal, con su detalle y su IVA.</p>
        } @else {
          <p class="ayuda">El total de la factura va a la cuenta del grupo del producto; no se registran el detalle ni el IVA. Una factura de intermediario no se declara en el ATS.</p>
          <app-selector-producto-intermediario [(idProducto)]="idProducto" (producto)="producto.set($event)" />
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" (click)="ref.close(null)">Cancelar</button>
      <button mat-raised-button color="primary" type="button" [disabled]="!puedeConfirmar" (click)="confirmar()">{{ textoConfirmar }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    mat-dialog-content { min-width: 460px; max-width: 90vw; }
    .ayuda { font-size: 0.82rem; color: #666; }
    .aviso { color: #8a5a00; font-size: 0.85rem; }
  `],
})
export class RecontabilizarIntermediarioDialogComponent implements OnInit {
  readonly data = inject<{ documento: DocumentoCxp }>(MAT_DIALOG_DATA);
  readonly ref = inject<MatDialogRef<RecontabilizarIntermediarioDialogComponent, RecontabilizarIntermediarioResult | null>>(MatDialogRef);
  private facturas = inject(FacturaCompraService);

  cargando = signal(true);
  /** La factura ya tiene la marca de intermediario. */
  marcada = signal(false);
  sinDato = signal(false);
  quitar = signal(false);
  idProducto = signal<number | null>(null);
  producto = signal<ProductoPago | null>(null);

  ngOnInit(): void {
    this.facturas.getById(this.data.documento.idDocumentoBD).subscribe({
      next: (f) => {
        const factura = f as { esIntermediario?: unknown; idProductoIntermediario?: number | null } | null;
        this.sinDato.set(!factura);
        this.marcada.set(Number(factura?.esIntermediario) === 1);
        if (this.marcada()) this.idProducto.set(factura?.idProductoIntermediario ?? null);
        this.cargando.set(false);
      },
      error: () => {
        this.sinDato.set(true);
        this.cargando.set(false);
      },
    });
  }

  get puedeConfirmar(): boolean {
    // Para marcar se exige haber visto el producto (y con él su cuenta).
    return !this.cargando() && (this.quitar() || this.producto() != null);
  }

  get textoConfirmar(): string {
    if (this.quitar()) return 'Quitar marca y recontabilizar';
    const cuenta = cuentaDeProducto(this.producto());
    return cuenta.ok ? 'Recontabilizar en la cuenta ' + cuenta.numero : 'Recontabilizar';
  }

  confirmar(): void {
    if (!this.puedeConfirmar) return;
    const quitar = this.quitar();
    this.ref.close({ esIntermediario: !quitar, idProductoIntermediario: quitar ? null : this.idProducto() });
  }
}
