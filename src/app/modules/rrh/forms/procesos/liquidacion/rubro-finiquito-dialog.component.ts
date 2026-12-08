import { CommonModule } from '@angular/common';
import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ConceptoNomina } from '../../../model/concepto-nomina';

export interface RubroFiniquitoDialogData {
  titulo: string;
  /** Con conceptos es «Agregar rubro»; sin ellos es «Ajustar» (solo valor y motivo). */
  conceptos?: ConceptoNomina[];
  valorActual?: number;
}

export interface RubroFiniquitoResultado {
  idConcepto?: number;
  descripcion?: string;
  valor: number;
  motivo: string;
}

/** Agregar un rubro manual al finiquito, o ajustar el valor de uno (API-FINIQUITO-CUADRE-ACTA-SUT.md §S4/S6). */
@Component({
  selector: 'app-rubro-finiquito-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>
    <mat-dialog-content>
      @if (data.conceptos) {
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Concepto</mat-label>
          <input matInput [ngModel]="textoConcepto()" (ngModelChange)="escribirConcepto($event)"
                 [matAutocomplete]="auto" placeholder="Busque por nombre o código" />
          <mat-autocomplete #auto="matAutocomplete" [displayWith]="mostrarConcepto"
                            (optionSelected)="elegirConcepto($event.option.value)">
            @for (c of conceptosFiltrados(); track c.codigo) {
              <mat-option [value]="c">{{ mostrarConcepto(c) }}</mat-option>
            }
          </mat-autocomplete>
        </mat-form-field>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Descripción</mat-label>
          <input matInput maxlength="200" [(ngModel)]="descripcion" />
        </mat-form-field>
      }
      <mat-form-field appearance="outline" class="campo">
        <mat-label>Valor</mat-label>
        <input matInput type="number" step="0.01" min="0" [(ngModel)]="valor" />
      </mat-form-field>
      <mat-form-field appearance="outline" class="campo">
        <mat-label>Motivo</mat-label>
        <textarea matInput rows="3" maxlength="300" [(ngModel)]="motivo"></textarea>
        <mat-hint align="end">{{ motivo.length }}/300</mat-hint>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancelar()">Cancelar</button>
      <button mat-raised-button color="primary" type="button" [disabled]="!puedeGuardar" (click)="guardar()">Guardar</button>
    </mat-dialog-actions>
  `,
  styles: [`.campo { width: 100%; }`],
})
export class RubroFiniquitoDialogComponent {
  readonly textoConcepto = signal<any>('');
  concepto: ConceptoNomina | null = null;
  descripcion = '';
  valor: number | null;
  motivo = '';

  constructor(
    private dialogRef: MatDialogRef<RubroFiniquitoDialogComponent, RubroFiniquitoResultado | null>,
    @Inject(MAT_DIALOG_DATA) public data: RubroFiniquitoDialogData,
  ) {
    this.valor = data.valorActual ?? null;
  }

  mostrarConcepto = (c: any): string =>
    c && typeof c === 'object' ? `${c.codigoAlterno ?? c.codigo} — ${c.nombre}` : (c ?? '');

  conceptosFiltrados(): ConceptoNomina[] {
    const t = this.textoConcepto();
    const texto = typeof t === 'string' ? t.trim().toLowerCase() : '';
    const lista = this.data.conceptos ?? [];
    if (!texto) return lista;
    return lista.filter((c) => this.mostrarConcepto(c).toLowerCase().includes(texto));
  }

  /** Escribir deshace la elección: solo vale un concepto elegido de la lista. */
  escribirConcepto(valor: any): void {
    this.textoConcepto.set(valor);
    this.concepto = valor && typeof valor === 'object' ? valor : null;
  }

  elegirConcepto(c: ConceptoNomina): void {
    this.concepto = c;
    if (!this.descripcion.trim()) this.descripcion = c.nombre;
  }

  get puedeGuardar(): boolean {
    const valor = Number(this.valor);
    if (this.valor === null || !Number.isFinite(valor) || valor < 0 || !this.motivo.trim()) return false;
    if (!this.data.conceptos) return true;
    return !!this.concepto && !!this.descripcion.trim() && valor > 0;
  }

  guardar(): void {
    if (!this.puedeGuardar) return;
    const base = { valor: +Number(this.valor).toFixed(2), motivo: this.motivo.trim() };
    this.dialogRef.close(
      this.data.conceptos
        ? { ...base, idConcepto: this.concepto!.codigo, descripcion: this.descripcion.trim() }
        : base,
    );
  }

  cancelar(): void {
    this.dialogRef.close(null);
  }
}
