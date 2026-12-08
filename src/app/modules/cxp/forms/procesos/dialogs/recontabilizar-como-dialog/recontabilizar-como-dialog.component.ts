import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatRadioModule } from '@angular/material/radio';

import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import { DocumentoCxp } from '../../../../model/documento-cxp';
import { ProductoPago } from '../../../../model/producto_pago';
import { FacturaCompraService } from '../../../../service/factura-compra.service';
import { cuentaDeProducto } from '../../../../util/cuenta-producto';
import { SelectorProductoIntermediarioComponent } from '../selector-producto-intermediario/selector-producto-intermediario.component';

export type ModoRecontabilizar = 'NORMAL' | 'INTERMEDIARIO' | 'SEGUROS';

export interface RecontabilizarComoResult {
  esIntermediario: boolean;
  idProductoIntermediario: number | null;
  esSeguro: boolean;
}

/** Campos de la factura (fctc/getId) que dicen cómo está marcada hoy. */
interface MarcaFactura {
  esIntermediario?: unknown;
  idProductoIntermediario?: number | null;
  estadoSeguro?: unknown;
  idDocumentoSeguro?: number | null;
}

/**
 * Cambia cómo se contabiliza una factura con la contabilidad anulada (normal, intermediario o seguros) y genera el asiento otra
 * vez. Preselecciona la marca actual; una factura enlazada a una póliza no puede salir de «seguros» desde CxP.
 */
@Component({
  selector: 'app-recontabilizar-como-dialog',
  standalone: true,
  imports: [FormsModule, MaterialFormModule, MatDialogModule, MatRadioModule, SelectorProductoIntermediarioComponent],
  template: `
    <h2 mat-dialog-title>Recontabilizar como…</h2>
    <mat-dialog-content>
      <p>Documento <strong>{{ data.documento.serieComprobante }}</strong>. Se generará un asiento contable nuevo.</p>

      @if (cargando()) {
        <mat-spinner diameter="28"></mat-spinner>
      } @else {
        @if (sinDato()) {
          <p class="aviso">No se pudo leer cómo está marcada hoy la factura. Elija la opción con cuidado.</p>
        }
        <mat-radio-group class="opciones" [ngModel]="modo()" (ngModelChange)="modo.set($event)" name="modoRecontabilizar">
          <mat-radio-button value="NORMAL" [disabled]="enlazada()">Normal (con detalle e IVA)</mat-radio-button>
          <mat-radio-button value="INTERMEDIARIO" [disabled]="enlazada()">Intermediario</mat-radio-button>
          <mat-radio-button value="SEGUROS">Factura de seguros (póliza)</mat-radio-button>
        </mat-radio-group>

        @if (enlazada()) {
          <p class="aviso">La factura está enlazada a una póliza: sigue como factura de seguros. El desenlace lo hace Crédito en Pólizas de seguro.</p>
        }

        @switch (modo()) {
          @case ('NORMAL') {
            <p class="ayuda">La factura se contabiliza con su detalle y su IVA.</p>
          }
          @case ('INTERMEDIARIO') {
            <p class="ayuda">El total de la factura va a la cuenta del grupo del producto; no se registran el detalle ni el IVA. Una factura de intermediario no se declara en el ATS.</p>
          }
          @case ('SEGUROS') {
            <p class="ayuda">Se contabiliza por el total a la cuenta de la póliza, no se declara en el ATS y no se podrá pagar hasta que Crédito la libere.</p>
          }
        }
        @if (modo() && modo() !== 'NORMAL') {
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
    .opciones { display: flex; flex-direction: column; margin-bottom: 8px; }
    .ayuda { font-size: 0.82rem; color: #666; }
    .aviso { color: #8a5a00; font-size: 0.85rem; }
  `],
})
export class RecontabilizarComoDialogComponent implements OnInit {
  readonly data = inject<{ documento: DocumentoCxp }>(MAT_DIALOG_DATA);
  readonly ref = inject<MatDialogRef<RecontabilizarComoDialogComponent, RecontabilizarComoResult | null>>(MatDialogRef);
  private facturas = inject(FacturaCompraService);

  cargando = signal(true);
  sinDato = signal(false);
  /** Enlazada a una póliza: no se puede salir de «seguros». */
  enlazada = signal(false);
  /** Sin dato de la factura queda sin elegir. */
  modo = signal<ModoRecontabilizar | null>(null);
  idProducto = signal<number | null>(null);
  producto = signal<ProductoPago | null>(null);

  ngOnInit(): void {
    this.facturas.getById(this.data.documento.idDocumentoBD).subscribe({
      next: (f) => {
        const marca = f as MarcaFactura | null;
        if (!marca) {
          this.sinDato.set(true);
        } else {
          this.enlazada.set(marca.idDocumentoSeguro != null);
          const seguro = this.enlazada() || Number(marca.estadoSeguro) > 0;
          const intermediario = Number(marca.esIntermediario) === 1;
          this.modo.set(seguro ? 'SEGUROS' : intermediario ? 'INTERMEDIARIO' : 'NORMAL');
          if (intermediario) this.idProducto.set(marca.idProductoIntermediario ?? null);
        }
        this.cargando.set(false);
      },
      error: () => {
        this.sinDato.set(true);
        this.cargando.set(false);
      },
    });
  }

  get puedeConfirmar(): boolean {
    if (this.cargando() || !this.modo()) return false;
    // Con intermediario o seguros se exige haber visto el producto (y con él su cuenta).
    return this.modo() === 'NORMAL' || this.producto() != null;
  }

  get textoConfirmar(): string {
    if (this.modo() === 'NORMAL' || !this.producto()) return 'Recontabilizar';
    const cuenta = cuentaDeProducto(this.producto());
    return cuenta.ok ? 'Recontabilizar en la cuenta ' + cuenta.numero : 'Recontabilizar';
  }

  confirmar(): void {
    if (!this.puedeConfirmar) return;
    const normal = this.modo() === 'NORMAL';
    this.ref.close({
      esIntermediario: !normal,
      idProductoIntermediario: normal ? null : this.idProducto(),
      esSeguro: this.modo() === 'SEGUROS',
    });
  }
}
