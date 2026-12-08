import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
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
import { ESTILOS_DESEMBOLSO, TEXTO_SIN_BUSCAR } from '../desembolso-util';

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
      </header>
      <mat-card><mat-card-content class="filtros">
        <mat-form-field appearance="outline"><mat-label>Autorizado desde</mat-label><input matInput type="date" [ngModel]="desde()" (ngModelChange)="desde.set($event ?? '')" name="rDes" /></mat-form-field>
        <mat-form-field appearance="outline"><mat-label>Autorizado hasta</mat-label><input matInput type="date" [ngModel]="hasta()" (ngModelChange)="hasta.set($event ?? '')" name="rHas" /></mat-form-field>
        <button mat-flat-button color="primary" type="button" (click)="buscar()" [disabled]="cargando() || !fechasListas()"><mat-icon>search</mat-icon> Buscar</button>
        <button mat-button type="button" (click)="limpiar()" [disabled]="cargando()"><mat-icon>filter_alt_off</mat-icon> Limpiar</button>
        <span class="nota">Lo desembolsado cuenta desembolsos autorizados y préstamos vigentes. «Por desembolsar» y «Pendiente en Tesorería» son el estado de hoy.</span>
      </mat-card-content></mat-card>
      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }
      @if (!r() && !cargando() && !error()) {
        <mat-card><mat-card-content class="vacio"><mat-icon>search</mat-icon><p>{{ textoSinBuscar }} (las fechas «desde» y «hasta» son obligatorias).</p></mat-card-content></mat-card>
      }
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
export class ResumenDesembolsosComponent {
  private servicio = inject(DesembolsoService);
  private funciones = inject(FuncionesDatosService);
  private router = inject(Router);

  readonly operaciones = NOMBRE_OPERACION_DESEMBOLSO;
  cargando = signal(false);
  error = signal('');
  r = signal<ResumenDesembolsos | null>(null);
  desde = signal('');
  hasta = signal('');

  readonly textoSinBuscar = TEXTO_SIN_BUSCAR;
  /** Lo que se mandó en la última búsqueda: se repite si hace falta recargar. */
  private ultima: { desde: string; hasta: string } | null = null;

  fechasListas(): boolean { return !!this.desde() && !!this.hasta() && this.desde() <= this.hasta(); }

  buscar(): void {
    if (!this.fechasListas()) return;
    this.ultima = { desde: this.desde(), hasta: this.hasta() };
    this.cargar();
  }

  limpiar(): void { this.desde.set(''); this.hasta.set(''); this.ultima = null; this.r.set(null); this.error.set(''); }

  private cargar(): void {
    if (!this.ultima) return;
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) { this.error.set('No hay una empresa en la sesión.'); return; }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.resumen(idEmpresa, this.ultima.desde, this.ultima.hasta).subscribe({
      next: (x) => { this.r.set(x); this.cargando.set(false); },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  f(v: unknown): string { return this.funciones.formatoFecha(v, 2) || '—'; }
  abrir(id: number): void { this.router.navigate(['/menucreditos/desembolsos'], { queryParams: { id } }); }
}
