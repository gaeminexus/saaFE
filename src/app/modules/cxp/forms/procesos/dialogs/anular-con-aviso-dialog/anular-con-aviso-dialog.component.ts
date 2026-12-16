import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import { AnuladoConComprobanteVivo, DocumentoCxp } from '../../../../model/documento-cxp';

export interface AnularConAvisoDialogData {
  titulo: string;
  /** Lo que la acción NO hace. Va destacado, antes del motivo. */
  aviso: string;
  /** Texto secundario bajo el aviso. */
  nota?: string;
  /** Casilla que hay que marcar para habilitar el botón. */
  casilla: string;
  textoConfirmar: string;
  /** Con texto, se ofrece ir a anular el comprobante registrado en lugar de confirmar. */
  textoIrAAnular?: string;
}

export type AnularConAvisoDialogResult =
  | { accion: 'CONFIRMAR'; motivo: string }
  | { accion: 'IR_A_ANULAR' };

interface TipoComprobanteRegistrado {
  /** «factura». Los cuatro son femeninos, de ahí el «la» de los textos. */
  nombre: string;
  /** «la factura» */
  elDocumento: string;
  /** «la factura de compra» */
  elDocumentoCompleto: string;
  porPagar: boolean;
}

const comprobante = (nombre: string, porPagar: boolean): TipoComprobanteRegistrado =>
  ({ nombre, elDocumento: `la ${nombre}`, elDocumentoCompleto: `la ${nombre} de compra`, porPagar });

/** Tablas destino con un comprobante que se anula (desde Consulta o junto con el documento de la bandeja). */
const COMPROBANTES: Record<string, TipoComprobanteRegistrado> = {
  FACTURA_COMPRA: comprobante('factura', true),
  LIQUIDACION_COMPRA: comprobante('liquidación', true),
  LIQUIDACION_COMPRA_COMPRA: comprobante('liquidación', true),
  NOTA_CREDITO_COMPRA: comprobante('nota de crédito', false),
  NOTA_DEBITO_COMPRA: comprobante('nota de débito', false),
};

/** Distintivo de un documento anulado cuyo comprobante sigue vivo: «FACTURA VIVA». */
export function etiquetaComprobanteVivo(tipoTablaDestino: string): string {
  return `${COMPROBANTES[tipoTablaDestino]?.nombre ?? 'comprobante'} viva`.replace('comprobante viva', 'comprobante vivo').toUpperCase();
}

const TABLAS_RETENCION = ['RETENCION_COMPRA', 'RETENCION_COMPRA_V2'];

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Aviso de «Anular contabilidad», según dónde quedó registrado el documento. */
export function avisoAnularContabilidad(doc: DocumentoCxp): AnularConAvisoDialogData {
  const base = {
    titulo: `Anular contabilidad de ${doc.serieComprobante}`,
    textoConfirmar: 'Anular contabilidad',
  };
  const tipo = doc.tipoTablaDestino;

  if (tipo === 'FACTURA_COMPRA') {
    return {
      ...base,
      aviso: 'Esto anula solo el asiento contable. La factura NO se anula: sigue vigente y por pagar, '
        + 'y queda pendiente de recontabilizar. Si el proveedor anuló la factura o ya no se debe, '
        + 'cancele y use Anular en la factura de compra.',
      casilla: 'Entiendo que la factura sigue vigente',
      textoIrAAnular: doc.idDocumentoBD ? 'Ir a anular la factura' : undefined,
    };
  }

  const sinRecontabilizar = 'Recontabilizar solo funciona con facturas de compra: desde esta pantalla '
    + 'no podrá generarle un asiento nuevo con ese botón.';

  if (TABLAS_RETENCION.includes(tipo)) {
    return {
      ...base,
      aviso: 'Esto anula solo el asiento contable. La retención NO se anula: sigue registrada. '
        + 'Si el emisor la anuló ante el SRI, después de esto use Anular sobre el documento en la pestaña de pendientes.',
      nota: sinRecontabilizar,
      casilla: 'Entiendo que la retención sigue registrada',
    };
  }

  const t = COMPROBANTES[tipo];
  if (!t) {
    return {
      ...base,
      aviso: 'Esto anula solo el asiento contable. El documento NO se anula: sigue vigente.',
      casilla: 'Entiendo que el documento sigue vigente',
    };
  }
  return {
    ...base,
    aviso: `Esto anula solo el asiento contable. ${mayuscula(t.elDocumento)} NO se anula: sigue vigente${t.porPagar ? ' y por pagar' : ''}. `
      + `Si el proveedor la anuló${t.porPagar ? ' o ya no se debe' : ''}, cancele y use Anular en ${t.elDocumentoCompleto}.`,
    nota: sinRecontabilizar,
    casilla: `Entiendo que ${t.elDocumento} sigue vigente`,
    textoIrAAnular: doc.idDocumentoBD ? `Ir a anular ${t.elDocumento}` : undefined,
  };
}

/**
 * Aviso de «Anular» sobre un documento de la bandeja, o null si detrás no puede haber un comprobante
 * que se anule con él (sin registrar, revertido, o una retención). Cuando no es null, la acción
 * exige además CXP_ANULAR_DOCUMENTO_DE_COMPRA.
 *
 * `idDocumentoBD` no se limpia al revertir, así que un documento revertido y vuelto a cargar entra
 * aquí aunque su fila ya no exista. Es a propósito: ante la duda se avisa y se pide el permiso.
 */
export function avisoAnularDocumentoBandeja(doc: DocumentoCxp): AnularConAvisoDialogData | null {
  const t = COMPROBANTES[doc.tipoTablaDestino];
  if (!t || !doc.idDocumentoBD || doc.estadoDocumento === 6) return null;

  return {
    titulo: `Anular ${doc.serieComprobante}`,
    aviso: `Esto anula el documento de la bandeja y también ${t.elDocumentoCompleto} registrada`
      + (t.porPagar ? `: ${t.elDocumento} deja de salir por pagar. ` : '. ')
      + 'Es definitivo.',
    nota: 'Use esta opción solo si el emisor anuló el comprobante ante el SRI.',
    casilla: `Entiendo que ${t.elDocumento} se anula y que no se puede deshacer`,
    textoConfirmar: `Anular documento y ${t.nombre}`,
  };
}

/** Aviso de «Completar anulación»: el documento ya está en ANULADO y su comprobante no. */
export function avisoCompletarAnulacion(item: AnuladoConComprobanteVivo): AnularConAvisoDialogData {
  const t = COMPROBANTES[item.tipoTablaDestino];
  const numero = item.numero ? ` N° ${item.numero}` : '';
  return {
    titulo: `Completar anulación de ${item.serieComprobante}`,
    aviso: t
      ? `El documento ya está anulado, pero ${t.elDocumentoCompleto}${numero} sigue viva${t.porPagar ? ' y por pagar' : ''}. Esto la anula. Es definitivo.`
      : `El documento ya está anulado, pero el comprobante${numero} sigue vivo. Esto lo anula. Es definitivo.`,
    casilla: t ? `Entiendo que ${t.elDocumento} se anula y que no se puede deshacer` : 'Entiendo que el comprobante se anula y que no se puede deshacer',
    textoConfirmar: 'Completar anulación',
  };
}

/** Confirmación con motivo para las anulaciones que se confunden con anular el comprobante. */
@Component({
  selector: 'app-anular-con-aviso-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MaterialFormModule],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>

    <mat-dialog-content>
      <div class="aviso" role="alert">
        <mat-icon>warning</mat-icon>
        <div>
          <p class="aviso-texto">{{ data.aviso }}</p>
          @if (data.textoIrAAnular) {
            <button mat-stroked-button color="warn" type="button" (click)="irAAnular()">
              <mat-icon>open_in_new</mat-icon> {{ data.textoIrAAnular }}
            </button>
          }
        </div>
      </div>

      @if (data.nota) {
        <p class="nota">{{ data.nota }}</p>
      }

      <mat-form-field appearance="outline" class="campo-motivo">
        <mat-label>Motivo</mat-label>
        <textarea
          matInput
          [(ngModel)]="motivo"
          rows="3"
          maxlength="300"
          placeholder="Explique el motivo de esta acción"
          required>
        </textarea>
        <mat-hint align="end">{{ motivo.length }}/300</mat-hint>
      </mat-form-field>

      <mat-checkbox [(ngModel)]="entendido" color="warn">{{ data.casilla }}</mat-checkbox>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancelar()">Cancelar</button>
      <button mat-raised-button color="warn" type="button" [disabled]="!puedeConfirmar" (click)="confirmar()">
        {{ data.textoConfirmar }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .aviso {
      display: flex;
      gap: 12px;
      padding: 12px 14px;
      margin-bottom: 14px;
      background: #fff3e0;
      border: 1px solid #ffb74d;
      border-left: 4px solid #e65100;
      border-radius: 6px;
      color: #4e2600;
    }
    .aviso > mat-icon { color: #e65100; flex-shrink: 0; }
    .aviso-texto { margin: 0; font-weight: 500; line-height: 1.45; }
    .aviso button { margin-top: 10px; }
    .nota { margin: 0 0 14px; font-size: 0.85rem; color: #555; }
    .campo-motivo { width: 100%; }
    mat-checkbox { display: block; margin-top: 4px; }
  `],
})
export class AnularConAvisoDialogComponent {
  private ref = inject<MatDialogRef<AnularConAvisoDialogComponent, AnularConAvisoDialogResult | null>>(MatDialogRef);
  data = inject<AnularConAvisoDialogData>(MAT_DIALOG_DATA);

  motivo = '';
  entendido = false;

  get puedeConfirmar(): boolean {
    return !!this.motivo.trim() && this.entendido;
  }

  confirmar(): void {
    if (!this.puedeConfirmar) return;
    this.ref.close({ accion: 'CONFIRMAR', motivo: this.motivo.trim() });
  }

  irAAnular(): void {
    this.ref.close({ accion: 'IR_A_ANULAR' });
  }

  cancelar(): void {
    this.ref.close(null);
  }
}
