import { CommonModule } from '@angular/common';
import { Component, DestroyRef, Inject, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subscription, catchError, interval, map, of, switchMap, timer } from 'rxjs';

import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { ServiciosAsoprepService } from '../../../../asoprep/service/servicios-asoprep.service';
import { AvanceAplicacionPetro, PasoAvanceAplicacion } from '../../../model/avance-aplicacion-petro';

export interface AvanceProcesoDialogData {
  idCarga: number;
  /** true = el diálogo se abre para seguir un proceso que ya corre (reconexión): no hace falta esperar a ver «en curso». */
  reconexion?: boolean;
}

/** Lo que entrega al cerrarse: cómo terminó el proceso y el resumen que dio el servidor. */
export interface AvanceProcesoResultado {
  estado: 'TERMINADO' | 'ERROR';
  mensaje: string;
}

const CADA_MS = 3000;
const MUESTRAS = 8;

/**
 * Avance en vivo de «Procesar archivo» (dura entre 30 y 60 minutos). Sondea
 * `GET /rest/asgn/avanceAplicacionPetro/{idCarga}` cada 3 s. No depende de que el POST de aplicar responda:
 * el resultado final lo da el avance. Un fallo del GET no lo cierra: muestra «sin conexión» y sigue intentando.
 */
@Component({
  selector: 'app-avance-proceso-dialog',
  standalone: true,
  imports: [CommonModule, MaterialFormModule],
  template: `
    <h2 mat-dialog-title>Procesando archivo — carga {{ data.idCarga }}</h2>
    <mat-dialog-content class="avance">
      <div class="tiempo">
        <mat-icon>timer</mat-icon> Tiempo transcurrido: <strong>{{ tiempo() }}</strong>
        @if (sinConexion()) { <span class="sin-conexion"><mat-icon>cloud_off</mat-icon> sin conexión, reintentando…</span> }
      </div>

      @if (!avance() || avance()!.estado === 'SIN_PROCESO') {
        <p class="nota"><mat-spinner diameter="18"></mat-spinner> Iniciando el proceso…</p>
      } @else {
        <div class="general">
          <div class="fila-barra">
            <span>Partícipes procesados</span>
            <span>{{ procesados() }} / {{ total() }} ({{ porcentaje() }}%)</span>
          </div>
          <mat-progress-bar mode="determinate" [value]="porcentaje()"></mat-progress-bar>
        </div>

        <ul class="pasos">
          @for (p of pasos(); track p.codigo) {
            <li [class]="'paso ' + p.estado.toLowerCase()">
              <span class="icono">
                @switch (p.estado) {
                  @case ('EN_CURSO') { <mat-spinner diameter="20"></mat-spinner> }
                  @case ('HECHO') { <mat-icon class="ok">check_circle</mat-icon> }
                  @case ('ERROR') { <mat-icon class="mal">error</mat-icon> }
                  @default { <mat-icon class="gris">radio_button_unchecked</mat-icon> }
                }
              </span>
              <span class="cuerpo">
                <span class="linea">
                  <span class="nombre">{{ p.nombre }}</span>
                  @if (p.total) { <span class="cant">{{ p.procesados ?? 0 }} / {{ p.total }}</span> }
                  @if (p.estado === 'HECHO' && p.segundos != null) { <span class="dur">{{ duracion(p.segundos) }}</span> }
                </span>
                @if (p.total && p.estado !== 'PENDIENTE') {
                  <mat-progress-bar mode="determinate" [value]="pct(p)"></mat-progress-bar>
                }
              </span>
            </li>
          }
        </ul>

        <div class="contadores">
          <span>Pagos creados: <strong>{{ avance()!.pagosCreados ?? 0 }}</strong></span>
          <span>Aportes creados: <strong>{{ avance()!.aportesCreados ?? 0 }}</strong></span>
          <span>Novedades: <strong>{{ avance()!.novedades ?? 0 }}</strong></span>
        </div>
        @if (avance()!.ultimoParticipe) { <p class="ultimo">Último partícipe procesado: {{ avance()!.ultimoParticipe }}</p> }
        @if (faltan(); as f) { <p class="ultimo">Faltan ~{{ f }} min</p> }
      }

      @if (final() === 'TERMINADO') {
        <p class="final ok"><mat-icon>check_circle</mat-icon> {{ avance()?.mensaje || 'Proceso terminado.' }}</p>
      }
      @if (final() === 'ERROR') {
        <p class="final mal" role="alert"><mat-icon>error</mat-icon> {{ avance()?.mensaje || 'El proceso terminó con error.' }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (final()) {
        <button mat-flat-button color="primary" (click)="cerrar()">Cerrar</button>
      } @else {
        <span class="nota">El proceso sigue en el servidor aunque se cierre esta ventana del navegador.</span>
      }
    </mat-dialog-actions>
  `,
  styles: [
    `
      .avance { min-width: min(640px, 80vw); }
      .tiempo { display: flex; align-items: center; gap: 6px; margin-bottom: 12px; }
      .sin-conexion { margin-left: auto; color: #b45309; display: inline-flex; align-items: center; gap: 4px; }
      .nota { color: #64748b; display: flex; align-items: center; gap: 8px; font-size: 13px; }
      .fila-barra { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; }
      .pasos { list-style: none; margin: 14px 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
      .paso { display: flex; gap: 10px; align-items: flex-start; }
      .paso .icono { width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 24px; }
      .paso .cuerpo { flex: 1 1 auto; display: flex; flex-direction: column; gap: 4px; }
      .paso .linea { display: flex; gap: 12px; align-items: baseline; }
      .paso .nombre { flex: 1 1 auto; }
      .paso.pendiente .nombre { color: #94a3b8; }
      .paso .cant, .paso .dur { font-size: 12px; color: #64748b; white-space: nowrap; }
      .ok { color: #15803d; }
      .mal { color: #b91c1c; }
      .gris { color: #94a3b8; }
      .contadores { display: flex; gap: 20px; flex-wrap: wrap; font-size: 13px; }
      .ultimo { font-size: 13px; color: #475569; margin: 8px 0 0; }
      .final { display: flex; gap: 8px; align-items: flex-start; margin-top: 14px; font-weight: 500; }
    `,
  ],
})
export class AvanceProcesoDialogComponent implements OnInit {
  private servicio = inject(ServiciosAsoprepService);
  private destroyRef = inject(DestroyRef);

  avance = signal<AvanceAplicacionPetro | null>(null);
  sinConexion = signal(false);
  final = signal<'TERMINADO' | 'ERROR' | null>(null);
  /** Segundos transcurridos (se corrige con `segundos` del servidor en cada sondeo). */
  private base = 0;
  private baseEn = Date.now();
  private ahora = signal(Date.now());
  private vistoEnCurso = false;
  /** El POST de aplicar ya respondió: un estado final del avance ya es de ESTE proceso y no de uno anterior. */
  private aceptaFinal = false;
  private muestras: { t: number; p: number }[] = [];
  private sondeo?: Subscription;

  pasos = computed<PasoAvanceAplicacion[]>(() => this.avance()?.pasos ?? []);
  total = computed(() => Number(this.avance()?.totalParticipes ?? 0));
  procesados = computed(() => Number(this.avance()?.participesProcesados ?? 0));
  porcentaje = computed(() => {
    const t = this.total();
    if (this.final() === 'TERMINADO') return 100;
    return t > 0 ? Math.min(100, Math.floor((this.procesados() / t) * 100)) : 0;
  });
  tiempo = computed(() => {
    const seg = Math.max(0, Math.floor(this.base + (this.ahora() - this.baseEn) / 1000));
    return this.duracion(seg);
  });
  /** Minutos que faltan con el ritmo de los últimos sondeos; null si no hay datos para estimarlo. */
  private faltanMin = signal<number | null>(null);
  faltan = computed(() => (this.final() ? null : this.faltanMin()));

  constructor(
    private ref: MatDialogRef<AvanceProcesoDialogComponent, AvanceProcesoResultado>,
    @Inject(MAT_DIALOG_DATA) public data: AvanceProcesoDialogData,
  ) {
    this.ref.disableClose = true;
    this.vistoEnCurso = !!data.reconexion;
  }

  ngOnInit(): void {
    // Cronómetro local (1 s) que se corrige con `segundos` en cada sondeo.
    interval(1000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.final()) this.ahora.set(Date.now());
    });
    this.sondeo = timer(0, CADA_MS)
      .pipe(
        switchMap(() => this.consultar()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((a) => this.aplicar(a));
  }

  private consultar() {
    return this.servicio.avanceAplicacionPetro(this.data.idCarga).pipe(
      map((a) => a as AvanceAplicacionPetro | null),
      catchError(() => of('ERR' as const)),
    );
  }

  /**
   * La pantalla lo llama cuando el POST de aplicar ya respondió: hace un último GET.
   * `terminadoPorPost` = el POST salió bien: si el avance aún no lo muestra terminado, se da por terminado igual.
   */
  refrescarYa(terminadoPorPost = false): void {
    this.aceptaFinal = true;
    this.consultar().subscribe((a) => {
      this.aplicar(a);
      if (terminadoPorPost && !this.final()) {
        this.final.set('TERMINADO');
        this.detener();
      }
    });
  }

  /** Cierra sin resultado (lo usa la pantalla cuando el POST falló y el servidor no tiene proceso en curso). */
  cerrarSinResultado(): void {
    this.detener();
    this.ref.close();
  }

  private aplicar(a: AvanceAplicacionPetro | 'ERR' | null): void {
    if (this.final()) return;
    if (a === 'ERR' || !a) {
      this.sinConexion.set(a === 'ERR');
      return;
    }
    this.sinConexion.set(false);
    if (a.estado === 'EN_CURSO') this.vistoEnCurso = true;
    const terminal = a.estado === 'TERMINADO' || a.estado === 'ERROR';
    // Un estado final «viejo» (de un proceso anterior) no vale hasta haber visto este proceso en curso o hasta que el POST responda.
    if (terminal && !this.vistoEnCurso && !this.aceptaFinal) return;
    if (a.estado === 'SIN_PROCESO' && !this.aceptaFinal) {
      this.avance.set(a);
      return;
    }
    this.avance.set(a);
    if (a.segundos != null) {
      this.base = Number(a.segundos);
      this.baseEn = Date.now();
      this.ahora.set(this.baseEn);
    }
    this.estimar(a);
    if (terminal) {
      this.final.set(a.estado as 'TERMINADO' | 'ERROR');
      this.detener();
    }
  }

  private estimar(a: AvanceAplicacionPetro): void {
    const total = Number(a.totalParticipes ?? 0);
    const p = Number(a.participesProcesados ?? 0);
    if (a.estado !== 'EN_CURSO' || total <= 0) {
      this.faltanMin.set(null);
      return;
    }
    this.muestras = [...this.muestras, { t: Date.now(), p }].slice(-MUESTRAS);
    const primera = this.muestras[0];
    const ultima = this.muestras[this.muestras.length - 1];
    const dt = (ultima.t - primera.t) / 1000;
    const dp = ultima.p - primera.p;
    if (dt <= 0 || dp <= 0) {
      this.faltanMin.set(null);
      return;
    }
    const seg = (total - p) / (dp / dt);
    this.faltanMin.set(Number.isFinite(seg) ? Math.max(1, Math.ceil(seg / 60)) : null);
  }

  private detener(): void {
    this.sondeo?.unsubscribe();
  }

  cerrar(): void {
    const f = this.final();
    if (!f) return;
    this.ref.close({ estado: f, mensaje: this.avance()?.mensaje ?? '' });
  }

  pct(p: PasoAvanceAplicacion): number {
    const t = Number(p.total ?? 0);
    if (p.estado === 'HECHO') return 100;
    return t > 0 ? Math.min(100, Math.floor((Number(p.procesados ?? 0) / t) * 100)) : 0;
  }

  duracion(seg: number): string {
    const s = Math.max(0, Math.round(Number(seg) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const dos = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${dos(m)}:${dos(r)}` : `${dos(m)}:${dos(r)}`;
  }
}
