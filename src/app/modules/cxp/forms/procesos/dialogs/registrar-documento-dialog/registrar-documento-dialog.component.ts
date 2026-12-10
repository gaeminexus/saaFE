import { CommonModule } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import { SelectorCentroCostoComponent } from '../../../../../../shared/components/selector-centro-costo/selector-centro-costo.component';
import { SelectorSustentoCentroComponent } from '../../../../../../shared/components/selector-sustento-centro/selector-sustento-centro.component';
import { DocumentoCxp } from '../../../../model/documento-cxp';
import { SelectorProductoIntermediarioComponent } from '../selector-producto-intermediario/selector-producto-intermediario.component';

export interface RegistrarDocumentoDialogData {
  documento: DocumentoCxp;
}

export interface RegistrarDocumentoDialogResult {
  esIntermediario: boolean;
  idProductoIntermediario: number | null;
  /** Factura de seguros (póliza): va siempre con intermediario y queda bloqueada para pago hasta que Crédito la libere. */
  esSeguro: boolean;
  observacionAdicional: string | null;
  /** N-8 (b2): va como `idCentroCosto` en POST /registrarBD/{id} si se eligió (obligatorio solo si el backend lo declara). */
  idCentroCosto: number | null;
  /** Sustento tributario (ATS Tabla 5) escogido para el centro; null = automático. */
  codigoSustento: string | null;
  /** Retención recibida sin factura (POST /registrarBD: `sinFactura`). */
  sinFactura: boolean;
}

/**
 * Confirmación de «Registrar en BD», con la opción de marcar el documento como
 * factura de intermediario (docs/logica-negocio/cxp/DISENO-FACTURA-INTERMEDIARIO.md
 * en saaBE): el fondo no es el gasto real, es intermediario entre un
 * arrendatario y el gasto — el asiento manda el total a la cuenta del grupo
 * del producto elegido, sin detalle ni IVA.
 */
@Component({
  selector: 'app-registrar-documento-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule, MatDialogModule, SelectorCentroCostoComponent, SelectorSustentoCentroComponent, SelectorProductoIntermediarioComponent],
  templateUrl: './registrar-documento-dialog.component.html',
  styleUrl: './registrar-documento-dialog.component.scss',
})
export class RegistrarDocumentoDialogComponent {
  esIntermediario = false;
  idProducto: number | null = null;
  esSeguro = false;
  /** Solo retención recibida: contabilizar sin factura (no se abona a ninguna factura). */
  sinFactura = false;
  /** Valor de intermediario antes de marcar seguros, para devolverlo al desmarcar. */
  private intermediarioPrevio = false;
  /** N-8 (b2): centro de costo del documento; requerido solo si el backend lo declara obligatorio. */
  idCentroCosto: number | null = null;
  centroObligatorio = false;
  /** Sustento del documento (solo si la propiedad del BE está encendida); `sustentoExigido` = el centro tiene códigos. */
  codigoSustento: string | null = null;
  sustentoExigido = false;

  // Observación adicional (docs/cxp/API-OBSERVACION-ADICIONAL-REGISTRO-CXP.md): bajo demanda,
  // igual que "Factura de intermediario". Al desmarcar la casilla el texto no se borra, por si
  // el usuario la vuelve a marcar — pero confirmar() no lo manda mientras esté desmarcada.
  incluirObservacion = false;
  observacionAdicional = '';

  constructor(
    private ref: MatDialogRef<RegistrarDocumentoDialogComponent, RegistrarDocumentoDialogResult | null>,
    @Inject(MAT_DIALOG_DATA) public data: RegistrarDocumentoDialogData,
  ) {
    // La marca ya puesta (API-DOCUMENTOS-SEGUROS-CXP §5.2) no se puede quitar al registrar.
    if (this.seguroFijo) this.onToggleSeguro(true);
  }

  get seguroFijo(): boolean {
    return this.esFactura && Number(this.data.documento.esSeguro) === 1;
  }

  /** Solo la factura (`tipoComprobante` viene del SRI) puede marcarse como de seguros. */
  get esFactura(): boolean {
    return /^\s*factura/i.test(this.data.documento.tipoComprobante ?? '');
  }

  /** El comprobante del SRI es una retención (las de esta bandeja son recibidas). */
  get esRetencion(): boolean {
    return /retenci/i.test(this.data.documento.tipoComprobante ?? '');
  }

  onToggleSeguro(marcado: boolean): void {
    this.esSeguro = marcado;
    if (marcado) {
      this.intermediarioPrevio = this.esIntermediario;
      this.esIntermediario = true;
    } else {
      this.onToggleIntermediario(this.intermediarioPrevio);
    }
  }

  get puedeConfirmar(): boolean {
    if (this.centroObligatorio && this.idCentroCosto == null) return false;
    if (this.sustentoExigido && !this.codigoSustento) return false;
    if (this.esIntermediario && this.idProducto == null) return false;
    if (this.incluirObservacion && !this.observacionAdicional.trim()) return false;
    return true;
  }

  onToggleIntermediario(marcado: boolean): void {
    this.esIntermediario = marcado;
    if (!marcado) this.idProducto = null;
  }

  onToggleObservacion(marcado: boolean): void {
    this.incluirObservacion = marcado;
  }

  cancelar(): void { this.ref.close(null); }

  confirmar(): void {
    if (!this.puedeConfirmar) return;
    this.ref.close({
      esIntermediario: this.esIntermediario,
      esSeguro: this.esSeguro,
      idProductoIntermediario: this.esIntermediario ? this.idProducto : null,
      observacionAdicional: this.incluirObservacion ? this.observacionAdicional.trim() : null,
      idCentroCosto: this.idCentroCosto,
      codigoSustento: this.codigoSustento,
      sinFactura: this.esRetencion && this.sinFactura,
    });
  }
}
