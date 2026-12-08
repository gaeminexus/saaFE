import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';

import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { NOMBRE_OPERACION_DESEMBOLSO, PrestamoObservado } from '../../../model/desembolso/desembolso';
import { DesembolsoService, textoErrorDesembolso } from '../../../service/desembolso.service';
import { PrestamoService } from '../../../service/prestamo.service';
import { AprobacionDetalleComponent } from '../aprobacion-detalle.component';
import { FiltrosDesembolsoComponent } from '../filtros-desembolso.component';
import { ESTILOS_DESEMBOLSO, TEXTO_SIN_BUSCAR, aIsoFecha, norm } from '../desembolso-util';

/** Aprobados que no se pueden desembolsar (novación no novable, neto no positivo, falta pagaré). Solo lectura, sin acciones de desembolso. */
@Component({
  selector: 'app-observados',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressSpinnerModule, MatTooltipModule, AprobacionDetalleComponent, FiltrosDesembolsoComponent],
  template: `
    <div class="pg">
      <header class="titulo">
        <h2><mat-icon>report_problem</mat-icon> Aprobados observados</h2>
        <span class="espacio"></span>
      </header>
      <mat-card>
        <mat-card-content>
          <app-filtros-desembolso [ocupado]="cargando()" [(tipo)]="tipo" [(filial)]="filial" [(texto)]="texto" [(desde)]="desde" [(hasta)]="hasta"
            (buscar)="buscar()" (limpiar)="limpiar()"></app-filtros-desembolso>
          <p class="nota">Solo lectura: no se pueden desembolsar hasta corregir la causa; cuando se corrija vuelven a «Por desembolsar».@if (buscado()) { <b> {{ filtradas().length }} de {{ filas().length }} préstamo(s)</b> }</p>
        </mat-card-content>
      </mat-card>
      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }
      @if (!buscado() && !cargando() && !error()) {
        <mat-card><mat-card-content class="vacio"><mat-icon>search</mat-icon><p>{{ textoSinBuscar }}</p></mat-card-content></mat-card>
      }
      @if (buscado() && !cargando() && !filtradas().length && !error()) {
        <mat-card><mat-card-content class="vacio"><mat-icon>task_alt</mat-icon><p>No hay aprobados observados con estos filtros.</p></mat-card-content></mat-card>
      }
      @if (filtradas().length) {
        <mat-card><mat-card-content>
          <table class="tabla">
            <thead><tr><th></th><th>Operación</th><th>Socio</th><th>Tipo</th><th>Filial</th><th>Motivos</th><th class="num">Días</th><th class="num">Neto</th><th></th></tr></thead>
            <tbody>
              @for (p of filtradas(); track p.idPrestamo) {
                <tr class="fila">
                  <td><button mat-icon-button type="button" (click)="alternar(p.idPrestamo)" aria-label="Ver cómo se aprobó"><mat-icon>{{ abierta() === p.idPrestamo ? 'expand_less' : 'expand_more' }}</mat-icon></button></td>
                  <td>{{ p.numeroOperacion }}<small class="nota"> · {{ operaciones[p.operacion] }}</small></td>
                  <td>{{ p.socio }}<small class="nota"> {{ p.cedula }}</small></td>
                  <td>{{ p.tipoPrestamo }}</td>
                  <td>{{ p.filial || '—' }}</td>
                  <td>@for (m of p.motivos; track $index) { <span class="motivo"><mat-icon>warning</mat-icon>{{ m }}</span> }</td>
                  <td class="num">{{ p.diasEsperando ?? '—' }}</td>
                  <td class="num"><b>{{ p.neto | number: '1.2-2' }}</b></td>
                  <td><button mat-stroked-button type="button" (click)="irAlPrestamo(p)" matTooltip="Abrir el préstamo"><mat-icon>open_in_new</mat-icon> Ver préstamo</button></td>
                </tr>
                @if (abierta() === p.idPrestamo) { <tr><td></td><td colspan="8"><app-aprobacion-detalle [fila]="p"></app-aprobacion-detalle></td></tr> }
              }
            </tbody>
          </table>
        </mat-card-content></mat-card>
      }
    </div>
  `,
  styles: [ESTILOS_DESEMBOLSO + `.buscar { min-width: 260px; flex: 1 1 260px; max-width: 420px; }
    .motivo { display: flex; gap: 4px; align-items: flex-start; color: #92400e; background: #fef3c7; border-radius: 8px; padding: 2px 8px; margin: 2px 0; font-size: 0.85rem; }
    .motivo mat-icon { font-size: 16px; width: 16px; height: 16px; flex: none; }`],
})
export class ObservadosComponent {
  private servicio = inject(DesembolsoService);
  private prestamos = inject(PrestamoService);
  private funciones = inject(FuncionesDatosService);
  private router = inject(Router);

  readonly operaciones = NOMBRE_OPERACION_DESEMBOLSO;
  cargando = signal(false);
  error = signal('');
  filas = signal<PrestamoObservado[]>([]);
  readonly textoSinBuscar = TEXTO_SIN_BUSCAR;
  buscado = signal(false);
  tipo = signal<number | null>(null);
  filial = signal<number | null>(null);
  texto = signal('');
  desde = signal('');
  hasta = signal('');
  abierta = signal<number | null>(null);
  /** Tipo, filial, texto y fecha de aprobación se aplican aquí: el BE no filtra estas listas. */
  filtradas = computed(() => {
    const t = this.tipo(), fi = this.filial(), q = norm(this.texto()), d = this.desde(), h = this.hasta();
    return this.filas().filter((p) => {
      const fa = aIsoFecha(p.fechaAprobacion);
      return (!t || p.idTipoPrestamo === t) && (!fi || p.idFilial === fi) && (!d || (fa && fa >= d)) && (!h || (fa && fa <= h)) &&
        (!q || norm([p.socio, p.cedula, p.numeroOperacion].join(' | ')).includes(q));
    });
  });

  buscar(): void { this.buscado.set(true); this.cargar(); }

  limpiar(): void { this.buscado.set(false); this.filas.set([]); this.abierta.set(null); this.error.set(''); }


  cargar(): void {
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) { this.error.set('No hay una empresa en la sesión.'); return; }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.observados(idEmpresa).subscribe({
      next: (r) => { this.filas.set(r ?? []); this.cargando.set(false); },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  f(v: unknown): string { return this.funciones.formatoFecha(v, 2) || '—'; }
  alternar(id: number): void { this.abierta.set(this.abierta() === id ? null : id); }

  irAlPrestamo(p: PrestamoObservado): void {
    this.prestamos.getById(String(p.idPrestamo)).subscribe({
      next: (prestamo) => { if (prestamo) this.router.navigate(['/menucreditos/prestamo-edit'], { state: { prestamo } }); },
      error: (e) => this.error.set(textoErrorDesembolso(e, 'No se pudo abrir el préstamo.')),
    });
  }
}
