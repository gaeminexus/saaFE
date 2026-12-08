import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';

import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { NOMBRE_OPERACION_DESEMBOLSO, ResumenDesembolsos } from '../../../model/desembolso/desembolso';
import { DesembolsoService, textoErrorDesembolso } from '../../../service/desembolso.service';
import { ESTILOS_DESEMBOLSO } from '../desembolso-util';

/** Control de cuánto se desembolsa: por tipo de préstamo, operación, mes y desembolso; más lo por desembolsar y lo pendiente en Tesorería. */
@Component({
  selector: 'app-resumen-desembolsos',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule],
  template: `
    <div class="pg">
      <header class="titulo">
        <h2><mat-icon>query_stats</mat-icon> Resumen de desembolsos</h2>
        <span class="espacio"></span>
        <button mat-button type="button" (click)="cargar()" [disabled]="cargando()"><mat-icon>refresh</mat-icon> Actualizar</button>
      </header>
      <mat-card><mat-card-content class="filtros">
        <mat-form-field appearance="outline"><mat-label>Autorizado desde</mat-label><input matInput type="date" [ngModel]="desde()" (ngModelChange)="desde.set($event); cargar()" name="rDes" /></mat-form-field>
        <mat-form-field appearance="outline"><mat-label>Autorizado hasta</mat-label><input matInput type="date" [ngModel]="hasta()" (ngModelChange)="hasta.set($event); cargar()" name="rHas" /></mat-form-field>
        <span class="nota">Lo desembolsado cuenta desembolsos autorizados y préstamos vigentes. «Por desembolsar» y «Pendiente en Tesorería» son el estado de hoy.</span>
      </mat-card-content></mat-card>
      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }
      @if (r(); as r) {
        <div class="datos">
          <div class="k"><small>Total desembolsado</small><b>{{ r.total | number: '1.2-2' }}</b><span class="nota">{{ r.numeroPrestamos }} préstamo(s)</span></div>
          <div class="k"><small>Por desembolsar</small><b>{{ r.porDesembolsar.monto | number: '1.2-2' }}</b><span class="nota">{{ r.porDesembolsar.numeroPrestamos }} préstamo(s)</span></div>
          <div class="k"><small>Pendiente en Tesorería</small><b>{{ r.pendienteDePagarEnTesoreria.monto | number: '1.2-2' }}</b><span class="nota">{{ r.pendienteDePagarEnTesoreria.numeroPrestamos }} préstamo(s)</span></div>
        </div>
        <div class="rejilla">
          <mat-card><mat-card-content><h4>Por tipo de préstamo</h4>
            <table class="tabla"><thead><tr><th>Tipo</th><th class="num">Préstamos</th><th class="num">Monto</th></tr></thead><tbody>
              @for (x of r.porTipoPrestamo; track x.tipoPrestamo) { <tr><td>{{ x.tipoPrestamo }}</td><td class="num">{{ x.numeroPrestamos }}</td><td class="num">{{ x.monto | number: '1.2-2' }}</td></tr> }
              @empty { <tr><td colspan="3" class="nota">Sin datos.</td></tr> }
            </tbody></table></mat-card-content></mat-card>
          <mat-card><mat-card-content><h4>Por operación</h4>
            <table class="tabla"><thead><tr><th>Operación</th><th class="num">Préstamos</th><th class="num">Monto</th></tr></thead><tbody>
              @for (x of r.porOperacion; track x.operacion) { <tr><td>{{ operaciones[x.operacion] || x.operacion }}</td><td class="num">{{ x.numeroPrestamos }}</td><td class="num">{{ x.monto | number: '1.2-2' }}</td></tr> }
              @empty { <tr><td colspan="3" class="nota">Sin datos.</td></tr> }
            </tbody></table></mat-card-content></mat-card>
          <mat-card><mat-card-content><h4>Por mes</h4>
            <table class="tabla"><thead><tr><th>Mes</th><th class="num">Préstamos</th><th class="num">Monto</th></tr></thead><tbody>
              @for (x of r.porMes; track x.mes) { <tr><td>{{ x.mes }}</td><td class="num">{{ x.numeroPrestamos }}</td><td class="num">{{ x.monto | number: '1.2-2' }}</td></tr> }
              @empty { <tr><td colspan="3" class="nota">Sin datos.</td></tr> }
            </tbody></table></mat-card-content></mat-card>
          <mat-card><mat-card-content><h4>Por desembolso</h4>
            <table class="tabla"><thead><tr><th>Desembolso</th><th>Autorizado</th><th class="num">Préstamos</th><th class="num">Monto</th></tr></thead><tbody>
              @for (x of r.porDesembolso; track x.idDesembolso) {
                <tr class="fila"><td><a href="javascript:void(0)" (click)="abrir(x.idDesembolso)">{{ x.numero }}</a></td><td>{{ f(x.fechaAutorizacion) }}</td><td class="num">{{ x.numeroPrestamos }}</td><td class="num">{{ x.monto | number: '1.2-2' }}</td></tr>
              } @empty { <tr><td colspan="4" class="nota">Sin datos.</td></tr> }
            </tbody></table></mat-card-content></mat-card>
        </div>
      }
    </div>
  `,
  styles: [ESTILOS_DESEMBOLSO + `
    .k b { display: block; font-size: 1.4rem; } .k .nota { font-size: 0.8rem; }
    .rejilla { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 14px; }
    .rejilla h4 { margin-top: 0; }
  `],
})
export class ResumenDesembolsosComponent implements OnInit {
  private servicio = inject(DesembolsoService);
  private funciones = inject(FuncionesDatosService);
  private router = inject(Router);

  readonly operaciones = NOMBRE_OPERACION_DESEMBOLSO;
  cargando = signal(false);
  error = signal('');
  r = signal<ResumenDesembolsos | null>(null);
  desde = signal('');
  hasta = signal('');

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) { this.error.set('No hay una empresa en la sesión.'); return; }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.resumen(idEmpresa, this.desde() || null, this.hasta() || null).subscribe({
      next: (x) => { this.r.set(x); this.cargando.set(false); },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  f(v: unknown): string { return this.funciones.formatoFecha(v, 2) || '—'; }
  abrir(id: number): void { this.router.navigate(['/menucreditos/desembolsos'], { queryParams: { id } }); }
}
