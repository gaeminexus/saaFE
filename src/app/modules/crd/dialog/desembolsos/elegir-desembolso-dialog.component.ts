import { CommonModule } from '@angular/common';
import { Component, Inject, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { CabeceraDesembolso } from '../../model/desembolso/desembolso';
import { DesembolsoService, textoErrorDesembolso } from '../../service/desembolso.service';

export interface ElegirDesembolsoData {
  idEmpresa: number;
  resumen: string;
}

/** Elige uno de los desembolsos en preparación (estado 1) para agregarle préstamos. Cierra con el elegido o `null`. */
@Component({
  selector: 'app-elegir-desembolso-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  template: `
    <h2 mat-dialog-title>Agregar a desembolso en preparación</h2>
    <mat-dialog-content>
      <p>{{ data.resumen }}</p>
      @if (error()) { <p class="err">{{ error() }}</p> }
      @if (cargando()) { <mat-spinner diameter="28"></mat-spinner> }
      @else if (!lista().length && !error()) { <p>No hay desembolsos en preparación.</p> }
      <mat-radio-group [(ngModel)]="elegido" class="op">
        @for (c of lista(); track c.idDesembolso) {
          <mat-radio-button [value]="c">
            <b>{{ c.numero }}</b> · {{ c.numeroPrestamos }} préstamo(s) · {{ c.montoTotal | number: '1.2-2' }} · {{ f(c.fechaCreacion) }}
          </mat-radio-button>
        }
      </mat-radio-group>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="ref.close(null)">Cancelar</button>
      <button mat-flat-button color="primary" type="button" [disabled]="!elegido" (click)="ref.close(elegido)">Agregar</button>
    </mat-dialog-actions>
  `,
  styles: [`.op { display: flex; flex-direction: column; gap: 8px; } .err { color: #b71c1c; }`],
})
export class ElegirDesembolsoDialogComponent implements OnInit {
  private servicio = inject(DesembolsoService);
  private funciones = inject(FuncionesDatosService);
  cargando = signal(true);
  error = signal('');
  lista = signal<CabeceraDesembolso[]>([]);
  elegido: CabeceraDesembolso | null = null;

  constructor(
    public ref: MatDialogRef<ElegirDesembolsoDialogComponent, CabeceraDesembolso | null>,
    @Inject(MAT_DIALOG_DATA) public data: ElegirDesembolsoData,
  ) {}

  ngOnInit(): void {
    this.servicio.listar(this.data.idEmpresa, 1).subscribe({
      next: (r) => { this.lista.set(r ?? []); this.cargando.set(false); },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  f(v: unknown): string { return this.funciones.formatoFecha(v, 2) || '—'; }
}
