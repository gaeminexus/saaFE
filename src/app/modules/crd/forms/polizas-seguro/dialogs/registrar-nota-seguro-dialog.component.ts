import { CommonModule } from '@angular/common';
import { Component, Inject, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { formatearMoneda } from '../../../../../shared/utils/moneda.util';
import {
  CandidatoListadoSeguro,
  ClaseDocumentoSeguro,
  ResultadoMarcarExcelSeguro,
} from '../../../model/poliza-seguro/poliza-seguro.model';
import { PolizaSeguroService } from '../../../service/poliza-seguro.service';

/** Lo mínimo que el diálogo muestra de un préstamo: sirve igual a un candidato, una exclusión o un cancelado (S20). */
export type CandidatoNotaSeguro = Pick<
  CandidatoListadoSeguro,
  'idPrestamo' | 'numeroPrestamo' | 'nombreParticipe' | 'cedula' | 'base'
> & {
  /** S22: si trae número, el préstamo ya salió en esa NC y no se puede elegir de nuevo. */
  notaCredito?: string | null;
};

export interface RegistrarNotaSeguroDialogData {
  clase: ClaseDocumentoSeguro.NOTA_DEBITO | ClaseDocumentoSeguro.NOTA_CREDITO;
  /** Las filas del reporte de novedades de origen: inclusiones si es ND; exclusiones y cancelados si es NC. */
  candidatos: CandidatoNotaSeguro[];
  /** S23: factura contra la que se registra y rango de las novedades, para «Marcar desde Excel». */
  idFactura: number;
  desde?: string | null;
  hasta?: string | null;
  /** S25: el check «Incluir plazo vencido» de las novedades, para «Marcar desde Excel». */
  incluirPlazoVencido?: boolean;
}

export interface RegistrarNotaSeguroDialogResultado {
  /** S23: clase elegida (en la inclusión: ND o factura). */
  clase: ClaseDocumentoSeguro;
  prestamos: number[];
  aseguradora: string;
  ruc: string;
  numeroPoliza: string;
  numeroDocumento: string;
  claveAcceso: string;
  fechaEmision: Date;
  valorTotal: number;
}

/**
 * Registra una ND (inclusión) o NC (exclusión) contra la factura madre (§7 del contrato). El
 * usuario elige, de las filas que ya trajo el reporte de novedades, cuáles van en esta nota —
 * `idFactura`, `clase` y `usuario` los agrega el llamador antes de mandar al servicio.
 */
@Component({
  selector: 'app-registrar-nota-seguro-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MaterialFormModule],
  templateUrl: './registrar-nota-seguro-dialog.component.html',
  styleUrl: './registrar-nota-seguro-dialog.component.scss',
})
export class RegistrarNotaSeguroDialogComponent {
  formatMoneda = formatearMoneda;

  seleccionados = signal<Set<number>>(new Set());

  aseguradora = '';
  ruc = '';
  numeroPoliza = '';
  numeroDocumento = '';
  claveAcceso = '';
  fechaEmision: Date = new Date();
  valorTotal: number | null = null;

  esDebito = computed(() => this.data.clase === ClaseDocumentoSeguro.NOTA_DEBITO);

  /** S23: en la inclusión se elige entre nota de débito y factura; en la NC es siempre NC. */
  claseElegida = signal<ClaseDocumentoSeguro>(ClaseDocumentoSeguro.NOTA_DEBITO);
  readonly Clase = ClaseDocumentoSeguro;

  titulo = computed(() => {
    if (!this.esDebito()) return 'Registrar nota de crédito (exclusión)';
    return this.claseElegida() === ClaseDocumentoSeguro.FACTURA
      ? 'Registrar factura (inclusión)'
      : 'Registrar nota de débito (inclusión)';
  });

  private servicio = inject(PolizaSeguroService);
  marcandoExcel = signal(false);
  resumenExcel = signal<string | null>(null);
  errorExcel = signal<string | null>(null);

  habilitados = computed(() => this.data.candidatos.filter((c) => !this.yaEnNota(c)));
  cantidadSeleccionados = computed(() => this.seleccionados().size);
  todosMarcados = computed(
    () => this.habilitados().length > 0 && this.habilitados().every((c) => this.seleccionados().has(c.idPrestamo))
  );
  algunoMarcado = computed(() => this.cantidadSeleccionados() > 0 && !this.todosMarcados());

  /** Marca o desmarca todos los habilitados; los «Ya en NC» no se tocan. */
  alternarTodos(marcar: boolean): void {
    this.seleccionados.set(new Set(marcar ? this.habilitados().map((c) => c.idPrestamo) : []));
  }

  /** S23: marca los préstamos que identifica el Excel, sin desmarcar los que ya estaban. */
  onArchivoExcel(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo) return;

    this.marcandoExcel.set(true);
    this.resumenExcel.set(null);
    this.errorExcel.set(null);
    this.servicio
      .marcarDesdeExcel(this.data.idFactura, this.esDebito() ? 'INCLUSION' : 'EXCLUSION', archivo, this.data.desde, this.data.hasta, this.data.incluirPlazoVencido)
      .subscribe({
        next: (r) => {
          this.marcandoExcel.set(false);
          const permitidos = new Set(this.habilitados().map((c) => c.idPrestamo));
          const nuevo = new Set(this.seleccionados());
          let marcados = 0;
          for (const id of r.idsPrestamo ?? []) {
            if (!permitidos.has(id)) continue;
            nuevo.add(id);
            marcados++;
          }
          this.seleccionados.set(nuevo);
          this.resumenExcel.set(this.textoResumenExcel(marcados, r));
        },
        error: (e: Error) => {
          this.marcandoExcel.set(false);
          this.errorExcel.set(e.message);
        },
      });
  }

  private textoResumenExcel(marcados: number, r: ResultadoMarcarExcelSeguro): string {
    const noEnc = r.noEncontrados ?? [];
    const amb = r.ambiguos ?? [];
    const filasNoEnc = noEnc.length ? ` (filas ${noEnc.map((x) => x.fila).join(', ')})` : '';
    const detAmb = amb.length ? ` (${amb.map((x) => `fila ${x.fila}: ${x.valor}`).join('; ')})` : '';
    return `${marcados} marcados; ${noEnc.length} no encontrados${filasNoEnc}; ${amb.length} ambiguos${detAmb}`;
  }

  constructor(
    private dialogRef: MatDialogRef<RegistrarNotaSeguroDialogComponent, RegistrarNotaSeguroDialogResultado | undefined>,
    @Inject(MAT_DIALOG_DATA) public data: RegistrarNotaSeguroDialogData
  ) {
    this.claseElegida.set(data.clase);
  }

  estaSeleccionado(idPrestamo: number): boolean {
    return this.seleccionados().has(idPrestamo);
  }

  /** S22: un préstamo que ya salió en una NC no se ofrece otra vez. */
  yaEnNota(c: CandidatoNotaSeguro): boolean {
    return c.notaCredito != null && c.notaCredito !== '';
  }

  alternarSeleccion(idPrestamo: number): void {
    const set = new Set(this.seleccionados());
    if (set.has(idPrestamo)) set.delete(idPrestamo);
    else set.add(idPrestamo);
    this.seleccionados.set(set);
  }

  puedeConfirmar(): boolean {
    return (
      this.seleccionados().size > 0 &&
      !!this.aseguradora.trim() &&
      !!this.ruc.trim() &&
      !!this.numeroPoliza.trim() &&
      !!this.numeroDocumento.trim() &&
      !!this.claveAcceso.trim() &&
      !!this.fechaEmision &&
      (this.valorTotal ?? 0) > 0
    );
  }

  confirmar(): void {
    if (!this.puedeConfirmar()) return;
    this.dialogRef.close({
      clase: this.claseElegida(),
      prestamos: Array.from(this.seleccionados()),
      aseguradora: this.aseguradora.trim(),
      ruc: this.ruc.trim(),
      numeroPoliza: this.numeroPoliza.trim(),
      numeroDocumento: this.numeroDocumento.trim(),
      claveAcceso: this.claveAcceso.trim(),
      fechaEmision: this.fechaEmision,
      valorTotal: this.valorTotal as number,
    });
  }

  cancelar(): void {
    this.dialogRef.close(undefined);
  }
}
