import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { catchError, forkJoin, of } from 'rxjs';

import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { ComprobanteViewerComponent } from '../../../dialog/cobros/comprobante-viewer.component';
import { TipoAdjunto } from '../../../model/tipo-adjunto';
import { TipoRequisitoPrestamo } from '../../../model/tipo-requisito-prestamo';
import {
  AdjuntoSolicitud,
  ReglaOtorgamiento,
  ReglasOtorgamientoSolicitud,
  RequisitoSolicitud,
  SolicitudPrestamo,
} from '../../../model/solicitud/solicitud-prestamo';
import { SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { TipoAdjuntoService } from '../../../service/tipo-adjunto.service';
import { TipoRequisitoPrestamoService } from '../../../service/tipo-requisito-prestamo.service';
import { SolicitudAdjuntosZipComponent } from '../solicitud-adjuntos-zip/solicitud-adjuntos-zip.component';

/**
 * Requisitos (RQPR), adjuntos (ADJN) e informe legal de una solicitud. Los requisitos y adjuntos cuelgan de la solicitud
 * (`idSolicitud`, sin préstamo). Un adjunto se sube en dos llamadas (archivo y fila) con nombre único; el tope de 10 MB se valida
 * aquí porque el servidor no lo aplica. Las marcas del informe legal («vigente» y «cubre el monto») las confirma Asesoría Legal.
 */
@Component({
  selector: 'app-solicitud-documentos',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    ComprobanteViewerComponent,
    SolicitudAdjuntosZipComponent,
  ],
  template: `
    <div class="sd">
      @if (cargando()) { <mat-spinner diameter="24"></mat-spinner> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (reglas(); as rg) {
        <h4>Reglas de otorgamiento</h4>
        @if (rg.informativo && rg.avisoInformativo) { <p class="aviso ambar">{{ rg.avisoInformativo }}</p> }
        @if (rg.excedeTopeExcepcion) {
          @if (rg.informativo) {
            <p class="aviso ambar">La cuota pasa del tope de excepción (cálculo informativo).</p>
          } @else {
            <p class="aviso rojo" role="alert">La cuota pasa del tope de excepción: ni el Comité puede aprobarla.</p>
          }
        }
        @for (a of rg.avisos ?? []; track $index) { <p class="aviso ambar">{{ a }}</p> }
        <table class="reglas">
          <thead><tr><th>Regla</th><th class="n">Valor exigido</th><th class="n">Valor del partícipe</th><th>Estado</th><th>Motivo</th></tr></thead>
          <tbody>
            @for (r of reglasVisibles(); track r.codigo) {
              <tr>
                <td>{{ r.nombre }}</td>
                <td class="n">{{ r.valorExigido != null ? (r.valorExigido | number: '1.0-2') : '—' }}</td>
                <td class="n">{{ r.valorParticipe != null ? (r.valorParticipe | number: '1.0-2') : '—' }}</td>
                <td><span class="chip" [class.ok]="r.estado === 'CUMPLE'" [class.mal]="r.estado === 'NO_CUMPLE'">{{ etiquetaRegla(r) }}</span></td>
                <td>{{ r.motivo || '' }}</td>
              </tr>
            }
          </tbody>
        </table>
        @if (pendientes().length) {
          <button mat-button type="button" (click)="verTodas.set(!verTodas())">
            {{ verTodas() ? 'Ocultar' : 'Ver todas' }} · {{ pendientes().length }} pendientes de definición de crédito
          </button>
        }
        @if (rg.documentos?.length) {
          <h4>Documentos obligatorios</h4>
          @for (d of rg.documentos; track d.idTipoAdjunto) {
            <div class="doc">
              @if (d.presente) { <mat-icon class="si">check_circle</mat-icon> }
              @else if (d.cubiertoPorRequisito) { <mat-icon class="si">check_circle</mat-icon> }
              @else { <mat-icon class="no">cancel</mat-icon> }
              <span>{{ d.nombre }}</span>
              @if (!d.presente && d.cubiertoPorRequisito) { <small>cubierto por el requisito validado</small> }
            </div>
          }
        }
      }

      <h4>Requisitos</h4>
      @if (!requisitosManuales().length) { <p class="ayuda">No hay requisitos configurados.</p> }
      @for (t of requisitosManuales(); track t.codigo) {
        <div class="req">
          <mat-checkbox [checked]="cumplido(t.codigo)" [disabled]="!editable() || guardando()" (change)="marcarRequisito(t, $event.checked)">{{ t.nombre }}</mat-checkbox>
        </div>
      }

      <h4>Informe legal de la garantía</h4>
      <p class="ayuda">Lo confirma Asesoría Legal. Solo se exige en reestructuraciones con garantía prendaria o hipotecaria.</p>
      <div class="informe">
        <mat-checkbox [ngModel]="vigente()" (ngModelChange)="vigente.set($event)" [disabled]="!permiteInforme()" name="ilVigente">Vigente</mat-checkbox>
        <mat-checkbox [ngModel]="cubre()" (ngModelChange)="cubre.set($event)" [disabled]="!permiteInforme()" name="ilCubre">Cubre el monto</mat-checkbox>
        <button mat-stroked-button type="button" [disabled]="!permiteInforme() || guardando()" (click)="guardarInforme()">Guardar marcas</button>
        @if (solicitud().informeLegalUsuario) {
          <small>Última marca: {{ solicitud().informeLegalUsuario }}</small>
        }
      </div>

      <h4>Adjuntos</h4>
      <app-solicitud-adjuntos-zip [idSolicitud]="solicitud().codigo" [cantidad]="cargando() ? null : adjuntos().length"></app-solicitud-adjuntos-zip>
      @if (editable()) {
        <div class="subida">
          <mat-form-field appearance="outline">
            <mat-label>Tipo de documento *</mat-label>
            <input matInput [matAutocomplete]="autoTipo" [ngModel]="textoTipo()" (ngModelChange)="escribirTipo($event)" name="tipoAdj" placeholder="Escriba para buscar" autocomplete="off" />
            <mat-autocomplete #autoTipo="matAutocomplete">
              @for (t of tiposFiltrados(); track t.codigo) { <mat-option [value]="t.nombre">{{ t.nombre }}</mat-option> }
              @if (!tiposFiltrados().length) { <mat-option disabled>Sin coincidencias</mat-option> }
            </mat-autocomplete>
            @if (textoTipo() && !tipoAdjunto()) { <mat-hint>Elija un tipo de la lista</mat-hint> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Observación</mat-label>
            <input matInput maxlength="500" [ngModel]="observacion()" (ngModelChange)="observacion.set($event)" name="obsAdj" />
          </mat-form-field>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.gif,.doc,.docx,.xls,.xlsx,.txt" (change)="elegirArchivo($event)" />
          <button mat-flat-button color="primary" type="button" [disabled]="!tipoAdjunto() || !archivo() || guardando()" (click)="subir()">
            <mat-icon>upload_file</mat-icon> Subir
          </button>
        </div>
        @if (archivo(); as a) { <small>{{ a.name }} · {{ (a.size / 1024) | number: '1.0-0' }} KB</small> }
      }
      @for (a of adjuntos(); track a.codigo) {
        <div class="adjunto">
          <div>
            <b>{{ nombreTipoAdjunto(a) }}</b> · {{ a.nombreArchivo }}
            @if (a.observacion) { <small> — {{ a.observacion }}</small> }
          </div>
          <div class="acc">
            <button mat-button type="button" (click)="visor.set(visor() === a.urlArchivo ? null : a.urlArchivo)">
              <mat-icon>visibility</mat-icon> {{ visor() === a.urlArchivo ? 'Ocultar' : 'Ver' }}
            </button>
            @if (editable()) {
              <button mat-button color="warn" type="button" [disabled]="guardando()" (click)="quitar(a)"><mat-icon>delete</mat-icon> Quitar</button>
            }
          </div>
        </div>
        @if (visor() === a.urlArchivo) { <app-comprobante-viewer [ruta]="a.urlArchivo"></app-comprobante-viewer> }
      }
      @if (!adjuntos().length) { <p class="ayuda">Sin adjuntos.</p> }
    </div>
  `,
  styles: [
    `
      h4 { margin: 1rem 0 0.4rem; }
      .ayuda { color: #64748b; margin: 0 0 0.4rem; font-size: 0.88rem; }
      .error { color: #b71c1c; }
      .aviso { margin: 0.2rem 0; padding: 0.4rem 0.6rem; border-radius: 4px; font-size: 0.9rem; }
      .aviso.ambar { background: #fff4e0; color: #8a5a00; }
      .aviso.rojo { background: #fdecea; color: #b71c1c; font-weight: 600; }
      table.reglas { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
      table.reglas th, table.reglas td { text-align: left; padding: 0.3rem 0.5rem; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
      table.reglas .n { text-align: right; }
      .chip { display: inline-block; padding: 0.05rem 0.5rem; border-radius: 10px; background: #e2e8f0; color: #475569; font-size: 0.78rem; white-space: nowrap; }
      .chip.ok { background: #e3f4e5; color: #1b5e20; }
      .chip.mal { background: #fdecea; color: #b71c1c; }
      .doc { display: flex; align-items: center; gap: 0.4rem; padding: 0.15rem 0; }
      .doc .si { color: #2e7d32; }
      .doc .no { color: #c62828; }
      .informe { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
      .subida { display: flex; flex-wrap: wrap; align-items: center; gap: 0.8rem; }
      .adjunto { display: flex; justify-content: space-between; align-items: center; gap: 1rem; border-bottom: 1px solid #e2e8f0; padding: 0.4rem 0; }
    `,
  ],
})
export class SolicitudDocumentosComponent {
  private servicio = inject(SolicitudPrestamoService);
  private tiposRequisitoSvc = inject(TipoRequisitoPrestamoService);
  private tiposAdjuntoSvc = inject(TipoAdjuntoService);

  solicitud = input.required<SolicitudPrestamo>();
  editable = input(false);
  /** true = consulta pura (p. ej. la bandeja de aprobación): tampoco se pueden guardar las marcas del informe legal. */
  soloLectura = input(false);
  /** La solicitud cambió (por las marcas del informe legal). */
  actualizada = output<SolicitudPrestamo>();
  /** Se subió o se quitó un adjunto: el padre vuelve a pedir qué documentos se imprimen y si el firmado ya está cargado. */
  adjuntosCambiaron = output<void>();

  tiposRequisito = signal<TipoRequisitoPrestamo[]>([]);
  tiposAdjunto = signal<TipoAdjunto[]>([]);
  /** Reglas de otorgamiento: null si la propiedad del BE está apagada o el GET falló (la pantalla queda como siempre). */
  reglas = signal<ReglasOtorgamientoSolicitud | null>(null);
  verTodas = signal(false);
  private esPendiente = (r: ReglaOtorgamiento) => r.estado === 'NO_EVALUADA' && /^pendiente de definici/i.test(r.motivo ?? '');
  /** Casillas de requisitos: se ocultan los tipos que el sistema ya evalúa (`codigosEvaluados`). Sin reglas (falla o no vino), todas. */
  requisitosManuales = computed(() => {
    const evaluados = new Set((this.reglas()?.codigosEvaluados ?? []).map((c) => String(c).trim().toUpperCase()));
    const todos = this.tiposRequisito();
    if (!evaluados.size) return todos;
    return todos.filter((t) => !t.codigoAlterno || !evaluados.has(String(t.codigoAlterno).trim().toUpperCase()));
  });
  pendientes = computed(() => (this.reglas()?.reglas ?? []).filter(this.esPendiente));
  reglasVisibles = computed(() => (this.reglas()?.reglas ?? []).filter((r) => this.verTodas() || !this.esPendiente(r)));

  etiquetaRegla(r: ReglaOtorgamiento): string {
    return r.estado === 'CUMPLE' ? 'CUMPLE' : r.estado === 'NO_CUMPLE' ? 'NO CUMPLE' : 'NO EVALUADA';
  }
  requisitos = signal<RequisitoSolicitud[]>([]);
  adjuntos = signal<AdjuntoSolicitud[]>([]);

  cargando = signal(false);
  guardando = signal(false);
  error = signal('');

  tipoAdjunto = signal<number | null>(null);
  /** Texto del buscador del tipo; `tipoAdjunto` solo se fija cuando el texto es exactamente el nombre de un tipo de la lista. */
  textoTipo = signal('');
  private sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  tiposFiltrados = computed(() => {
    const q = this.sinTildes(this.textoTipo());
    const l = this.tiposAdjunto();
    return q ? l.filter((x) => this.sinTildes(x.nombre ?? '').includes(q)) : l;
  });

  escribirTipo(v: string): void {
    const texto = v ?? '';
    this.textoTipo.set(texto);
    const q = this.sinTildes(texto);
    const exacto = q ? this.tiposAdjunto().find((x) => this.sinTildes(x.nombre ?? '') === q) : undefined;
    this.tipoAdjunto.set(exacto ? exacto.codigo : null);
  }
  observacion = signal('');
  archivo = signal<File | null>(null);
  visor = signal<string | null>(null);
  vigente = signal(false);
  cubre = signal(false);

  /** Las marcas del informe legal se pueden guardar en INGRESADA, EN_APROBACION y DEVUELTA. */
  permiteInforme = computed(() => !this.soloLectura() && [1, 2, 3].includes(this.solicitud().estado ?? 0));

  constructor() {
    effect(() => {
      const s = this.solicitud();
      this.vigente.set(s.informeLegalVigente === 1);
      this.cubre.set(s.informeLegalCubre === 1);
    });
    effect(() => {
      const id = this.solicitud().codigo;
      if (id) this.cargar(id);
    });
  }

  private cargar(id: number): void {
    this.cargando.set(true);
    this.error.set('');
    // Los catálogos no dependen de las hijas: si una falla, las demás se muestran igual y se avisa el error.
    let fallo = '';
    const aviso = (e: unknown) => {
      fallo = fallo || textoErrorSolicitud(e);
      return of(null);
    };
    forkJoin({
      tr: this.tiposRequisitoSvc.getAll().pipe(catchError(aviso)),
      ta: this.tiposAdjuntoSvc.getAll().pipe(catchError(aviso)),
      rq: this.servicio.requisitos(id).pipe(catchError(aviso)),
      ad: this.servicio.adjuntos(id).pipe(catchError(aviso)),
      // Un fallo de las reglas no tumba la sección ni se muestra como error: la pantalla queda como hoy.
      rg: this.servicio.reglas(id).pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ tr, ta, rq, ad, rg }) => {
        this.reglas.set(rg && (rg.activa || rg.informativo) ? rg : null);
        this.tiposRequisito.set((tr ?? []).filter((t) => t.estado == null || t.estado === 1));
        this.tiposAdjunto.set((ta ?? []).filter((t) => t.estado == null || t.estado === 1));
        this.requisitos.set(rq ?? []);
        this.adjuntos.set(ad ?? []);
        if (fallo) this.error.set(fallo);
        this.cargando.set(false);
      },
      error: (e) => {
        this.error.set(textoErrorSolicitud(e));
        this.cargando.set(false);
      },
    });
  }

  private requisitoDe(idTipo: number): RequisitoSolicitud | undefined {
    return this.requisitos().find((r) => r.tipoRequisito?.codigo === idTipo);
  }

  cumplido(idTipo: number): boolean {
    return this.requisitoDe(idTipo)?.validado === 1;
  }

  marcarRequisito(tipo: TipoRequisitoPrestamo, marcado: boolean): void {
    const id = this.solicitud().codigo;
    if (!id) return;
    const existente = this.requisitoDe(tipo.codigo);
    this.guardando.set(true);
    this.error.set('');
    this.servicio
      .guardarRequisito(
        {
          ...(existente ?? {}),
          tipoRequisito: { codigo: tipo.codigo },
          validado: marcado ? 1 : 0,
          idSolicitud: id,
          estado: 1,
          observacion: existente?.observacion ?? null,
        },
        usuarioSesion(),
        this.servicio.ahoraLocalIso(),
      )
      .subscribe({
        next: (r) => {
          this.guardando.set(false);
          this.requisitos.update((l) => [...l.filter((x) => x.tipoRequisito?.codigo !== tipo.codigo), r]);
        },
        error: (e) => {
          this.guardando.set(false);
          this.error.set(textoErrorSolicitud(e));
          this.cargar(id);
        },
      });
  }

  guardarInforme(): void {
    const id = this.solicitud().codigo;
    if (!id) return;
    this.guardando.set(true);
    this.error.set('');
    this.servicio.informeLegal(id, { usuario: usuarioSesion(), vigente: this.vigente(), cubreMonto: this.cubre() }).subscribe({
      next: (s) => {
        this.guardando.set(false);
        this.actualizada.emit(s);
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  elegirArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (!f) return;
    const problema = this.servicio.problemaDelArchivo(f);
    this.error.set(problema ?? '');
    this.archivo.set(problema ? null : f);
  }

  subir(): void {
    const s = this.solicitud();
    const tipo = this.tipoAdjunto();
    const f = this.archivo();
    if (!s.codigo || !tipo || !f) return;
    this.guardando.set(true);
    this.error.set('');
    this.servicio.subirAdjunto(s.codigo, s.idEntidad, tipo, f, this.observacion().trim(), usuarioSesion()).subscribe({
      next: (a) => {
        this.guardando.set(false);
        this.adjuntos.update((l) => [...l, a]);
        this.archivo.set(null);
        this.observacion.set('');
        this.adjuntosCambiaron.emit();
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  quitar(a: AdjuntoSolicitud): void {
    if (!a.codigo) return;
    this.guardando.set(true);
    this.servicio.quitarAdjunto(a.codigo).subscribe({
      next: () => {
        this.guardando.set(false);
        this.adjuntos.update((l) => l.filter((x) => x.codigo !== a.codigo));
        if (this.visor() === a.urlArchivo) this.visor.set(null);
        this.adjuntosCambiaron.emit();
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  nombreTipoAdjunto(a: AdjuntoSolicitud): string {
    return this.tiposAdjunto().find((t) => t.codigo === a.tipoAdjunto?.codigo)?.nombre ?? a.tipoAdjunto?.nombre ?? 'Documento';
  }
}
