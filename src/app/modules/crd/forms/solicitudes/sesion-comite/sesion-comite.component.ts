import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';

import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { idUsuarioSesion, usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import {
  AsistenteSesion,
  DetalleSesionComite,
  ESTADO_SESION_ABIERTA,
  ESTADO_SESION_CERRADA,
  ItemResolucion,
  RESOLUCION_APROBADO,
  RESOLUCION_CON_CONDICIONES,
  RESOLUCION_NEGADO,
  ResultadoResolucion,
  SesionComite,
  SolicitudDeSesion,
} from '../../../model/solicitud/sesion-comite';
import { SolicitudPrestamo } from '../../../model/solicitud/solicitud-prestamo';
import { ParticipeService } from '../../../service/participe.service';
import { SesionComiteService } from '../../../service/sesion-comite.service';
import { SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { opcionesParticipe } from '../participe-buscador/participe-buscador.component';
import { ingresadaPor } from '../ingresada-por';

interface Borrador {
  resolucion: number | null;
  razon: string;
  /** Solo con resolución 3; texto del campo numérico (vacío = sin tope). */
  montoMaximo: string;
  cuotaMaxima: string;
}

/** Acción abierta sobre una condición: confirmar la aprobación o registrar que el cliente no acepta. */
interface AccionCondicion {
  tipo: 'confirmar' | 'noAcepta';
  idSolicitud: number;
  observacion: string;
  fechaContable: string;
  modo: 'NEGAR' | 'DESISTIR';
  razon: string;
}

const NUEVA: SesionComite = {
  numero: '',
  fecha: '',
  tema: 'Resolución de solicitudes de crédito',
  tipo: 1,
  modalidad: '',
  horaInicio: '',
  horaFin: '',
  asuntosVarios: '',
  compromisos: '',
  asistentes: [],
};

const MAX_ASISTENTES = 30;
const MAX_COMPROMISOS = 4000;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sesión de comité y acta: se crea la sesión (número de referencia, fecha, tema, tipo, modalidad, horas, asuntos varios), se le
 * asignan solicitudes pendientes en el nivel comité, se resuelve cada una (Aprobado / Negado / Aprobado con condiciones; la razón es
 * obligatoria en las dos últimas), se cierra la sesión y se imprime el acta (PDF) antes y después de resolver. No hay votos ni miembros.
 * Contrato: docs/logica-negocio/crd/API-SESION-COMITE.md (/rest/sscm).
 */
@Component({
  selector: 'app-sesion-comite',
  standalone: true,
  imports: [DecimalPipe, FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, MatSelectModule],
  template: `
    <div class="sc">
      <aside class="lista">
        <div class="cab">
          <h2>Sesiones de comité</h2>
          <button mat-flat-button color="primary" type="button" (click)="nueva()"><mat-icon>add</mat-icon> Nueva</button>
        </div>
        <mat-form-field appearance="outline" class="filtro">
          <mat-label>Mostrar</mat-label>
          <mat-select [ngModel]="filtro()" (ngModelChange)="filtro.set($event); cargarLista()" name="scFiltro">
            <mat-option [value]="1">Abiertas</mat-option>
            <mat-option [value]="2">Cerradas</mat-option>
            <mat-option [value]="0">Todas</mat-option>
          </mat-select>
        </mat-form-field>
        @if (cargandoLista()) { <mat-spinner diameter="24"></mat-spinner> }
        @for (s of sesiones(); track s.codigo) {
          <button type="button" class="item" [class.sel]="s.codigo === idActual()" (click)="abrir(s.codigo!)">
            <b>{{ s.numero }}</b>
            <small>{{ fecha(s.fecha) }} · {{ s.estado === 2 ? 'Cerrada' : 'Abierta' }}</small>
            @if (s.tema) { <small>{{ s.tema }}</small> }
          </button>
        } @empty { @if (!cargandoLista()) { <p class="ayuda">No hay sesiones.</p> } }
      </aside>

      <section class="detalle">
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        @if (aviso()) { <p class="aviso">{{ aviso() }}</p> }

        <h3>{{ idActual() ? 'Sesión ' + form().numero : 'Nueva sesión' }}
          @if (cerrada()) { <span class="chip">Cerrada</span> }
        </h3>
        <div class="form" [class.bloqueado]="cerrada()">
          <mat-form-field appearance="outline"><mat-label>Número de referencia *</mat-label>
            <input matInput [ngModel]="form().numero" (ngModelChange)="campo('numero', $event)" [disabled]="cerrada()" name="scNumero" maxlength="60" placeholder="FCPC-CRE-ACT-COM-012-2026" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Fecha *</mat-label>
            <input matInput type="date" [ngModel]="form().fecha" (ngModelChange)="campo('fecha', $event)" [disabled]="cerrada()" name="scFecha" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Tipo</mat-label>
            <mat-select [ngModel]="form().tipo" (ngModelChange)="campo('tipo', $event)" [disabled]="cerrada()" name="scTipo">
              <mat-option [value]="1">Ordinaria</mat-option><mat-option [value]="2">Extraordinaria</mat-option>
            </mat-select></mat-form-field>
          <mat-form-field appearance="outline" class="ancho"><mat-label>Tema</mat-label>
            <input matInput [ngModel]="form().tema" (ngModelChange)="campo('tema', $event)" [disabled]="cerrada()" name="scTema" maxlength="300" /></mat-form-field>
          <mat-form-field appearance="outline" class="ancho"><mat-label>Modalidad / lugar</mat-label>
            <input matInput [ngModel]="form().modalidad" (ngModelChange)="campo('modalidad', $event)" [disabled]="cerrada()" name="scModalidad" maxlength="300" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Hora de inicio</mat-label>
            <input matInput type="time" [ngModel]="form().horaInicio" (ngModelChange)="campo('horaInicio', $event)" [disabled]="cerrada()" name="scHi" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Hora de fin</mat-label>
            <input matInput type="time" [ngModel]="form().horaFin" (ngModelChange)="campo('horaFin', $event)" [disabled]="cerrada()" name="scHf" /></mat-form-field>
          <mat-form-field appearance="outline" class="completo"><mat-label>Asuntos varios</mat-label>
            <textarea matInput rows="2" [ngModel]="form().asuntosVarios" (ngModelChange)="campo('asuntosVarios', $event)" [disabled]="cerrada()" name="scAsuntos"></textarea></mat-form-field>
          <mat-form-field appearance="outline" class="completo"><mat-label>Compromisos</mat-label>
            <textarea matInput rows="3" maxlength="4000" [ngModel]="form().compromisos" (ngModelChange)="campo('compromisos', $event)" [disabled]="cerrada()" name="scCompromisos"></textarea>
            <mat-hint align="end">{{ (form().compromisos ?? '').length }} / 4000</mat-hint></mat-form-field>
        </div>

        <h4>Asistentes <small class="ayuda">(se imprimen en el acta para firmar)</small></h4>
        <table class="tabla asistentes">
          <thead><tr><th>No</th><th>Nombre y apellido</th><th>Cargo</th><th>Correo</th><th></th></tr></thead>
          <tbody>
            @for (a of form().asistentes ?? []; track $index; let i = $index) {
              <tr>
                <td>{{ i + 1 }}</td>
                <td><input class="razon" maxlength="200" [ngModel]="a.nombre" (ngModelChange)="cambiarAsistente(i, 'nombre', $event)" [disabled]="cerrada()" [name]="'asNom' + i" /></td>
                <td><input class="razon" maxlength="200" [ngModel]="a.cargo" (ngModelChange)="cambiarAsistente(i, 'cargo', $event)" [disabled]="cerrada()" [name]="'asCar' + i" /></td>
                <td><input class="razon" type="email" maxlength="200" [ngModel]="a.correo" (ngModelChange)="cambiarAsistente(i, 'correo', $event)" [disabled]="cerrada()" [name]="'asCor' + i" /></td>
                <td class="mov">
                  <button mat-icon-button type="button" title="Subir" [disabled]="cerrada() || i === 0" (click)="moverAsistente(i, -1)"><mat-icon>arrow_upward</mat-icon></button>
                  <button mat-icon-button type="button" title="Bajar" [disabled]="cerrada() || i === (form().asistentes?.length ?? 0) - 1" (click)="moverAsistente(i, 1)"><mat-icon>arrow_downward</mat-icon></button>
                  <button mat-icon-button type="button" title="Quitar asistente" [disabled]="cerrada()" (click)="quitarAsistente(i)"><mat-icon>remove_circle_outline</mat-icon></button>
                </td>
              </tr>
            } @empty { <tr><td colspan="5" class="ayuda">Sin asistentes: el acta deja las filas de firma en blanco.</td></tr> }
          </tbody>
        </table>
        <button mat-stroked-button type="button" [disabled]="cerrada() || (form().asistentes?.length ?? 0) >= 30" (click)="agregarAsistente()"><mat-icon>person_add</mat-icon> Agregar asistente</button>
        <div class="acciones">
          <button mat-flat-button color="primary" type="button" [disabled]="cerrada() || guardando() || !puedeGuardar()" (click)="guardar()"><mat-icon>save</mat-icon> {{ idActual() ? 'Guardar cambios' : 'Crear sesión' }}</button>
          @if (idActual()) {
            <button mat-stroked-button type="button" [disabled]="descargando()" (click)="acta()"><mat-icon>picture_as_pdf</mat-icon> Acta (PDF)</button>
          }
        </div>

        @if (detalle(); as d) {
          <h3>Solicitudes de la sesión
            <small class="ayuda">{{ d.pendientes }} pendientes · {{ d.resueltas }} resueltas · monto total {{ d.montoTotal ?? 0 | number: '1.2-2' }}</small>
          </h3>
          <table class="tabla">
            <thead><tr><th>#</th><th>Solicitud</th><th>Ingresada por</th><th>Partícipe</th><th>Operación</th><th class="n">Monto</th><th class="n">Plazo</th><th class="n">Cuota</th><th>Resolución</th><th>Razón / condiciones</th><th></th></tr></thead>
            <tbody>
              @for (s of d.solicitudes ?? []; track s.idAsignacion) {
                <tr>
                  <td>{{ s.orden }}</td>
                  <td>{{ s.idSolicitud }}</td>
                  <td>{{ ingresadaPor(s) }}</td>
                  <td>{{ s.participe }}<br /><small>{{ s.identificacion }}</small></td>
                  <td>{{ s.operacion }}<br /><small>{{ s.producto }}</small></td>
                  <td class="n">{{ s.montoSolicitado ?? 0 | number: '1.2-2' }}</td>
                  <td class="n">{{ s.plazo }}</td>
                  <td class="n">{{ s.valorCuota ?? 0 | number: '1.2-2' }}</td>
                  @if (s.resolucion == null && !cerrada()) {
                    <td>
                      <mat-select class="sel-res" placeholder="Elegir" [ngModel]="borrador(s).resolucion" (ngModelChange)="cambiarResolucion(s, $event)" [name]="'res' + s.idSolicitud">
                        <mat-option [value]="1">Aprobado</mat-option>
                        <mat-option [value]="2">Negado</mat-option>
                        <mat-option [value]="3">Aprobado con condiciones</mat-option>
                      </mat-select>
                    </td>
                    <td>
                      <input class="razon" [ngModel]="borrador(s).razon" (ngModelChange)="cambiarRazon(s, $event)" [name]="'raz' + s.idSolicitud" maxlength="1000"
                        [placeholder]="exigeRazon(borrador(s).resolucion) ? 'Obligatoria' : 'Opcional'" />
                      @if (borrador(s).resolucion === 3) {
                        <div class="topes">
                          <input type="number" min="0" step="0.01" [ngModel]="borrador(s).montoMaximo" (ngModelChange)="cambiarTope(s, 'montoMaximo', $event)" [name]="'mmx' + s.idSolicitud" placeholder="Monto máximo (opcional)" />
                          <input type="number" min="0" step="0.01" [ngModel]="borrador(s).cuotaMaxima" (ngModelChange)="cambiarTope(s, 'cuotaMaxima', $event)" [name]="'cmx' + s.idSolicitud" placeholder="Cuota máxima (opcional)" />
                        </div>
                        <small class="ayuda">La solicitud vuelve a la asesora (devuelta) para ajustarse; no se aprueba hasta confirmarla.</small>
                      }
                    </td>
                    <td><button mat-icon-button type="button" title="Quitar de la sesión" [disabled]="guardando()" (click)="quitar(s)"><mat-icon>remove_circle_outline</mat-icon></button></td>
                  } @else {
                    <td>
                      <span class="chip" [class.ok]="s.resolucion === 1" [class.mal]="s.resolucion === 2" [class.cond]="s.resolucion === 3">{{ s.resolucionNombre }}</span>
                      @if (s.resolucion === 3) {
                        <br /><span class="chip" [class.ok]="s.confirmacion === 1" [class.mal]="s.confirmacion === 2" [class.cond]="estadoCondicion(s) === 'Abierta'">{{ estadoCondicion(s) }}</span>
                      }
                    </td>
                    <td>{{ s.razon }}
                      @if (s.montoMaximo || s.cuotaMaxima) {
                        <br /><small>@if (s.montoMaximo) { Monto máximo {{ s.montoMaximo | number: '1.2-2' }} } @if (s.cuotaMaxima) { · Cuota máxima {{ s.cuotaMaxima | number: '1.2-2' }} }</small>
                      }
                      <br /><small>{{ s.usuarioResolucion }} · {{ fecha(s.fechaResolucion) }}</small></td>
                    <td>
                      @if (condicionAbierta(s)) {
                        <button mat-stroked-button type="button" [disabled]="guardando()" (click)="abrirAccion('confirmar', s)">Confirmar aprobación</button>
                        <button mat-stroked-button color="warn" type="button" [disabled]="guardando()" (click)="abrirAccion('noAcepta', s)">Cliente no acepta</button>
                      }
                    </td>
                  }
                </tr>
              } @empty { <tr><td colspan="10" class="ayuda">La sesión no tiene solicitudes asignadas.</td></tr> }
            </tbody>
          </table>
          @if (accion(); as a) {
            <div class="picker">
              @if (a.tipo === 'confirmar') {
                <h4>Confirmar aprobación · solicitud {{ a.idSolicitud }}</h4>
                <p class="ayuda">El cliente aceptó la condición y la asesora ya ajustó y reenvió la solicitud. Se aprueba con el número y la fecha de acta de esta sesión.</p>
                <mat-form-field appearance="outline"><mat-label>Fecha contable</mat-label>
                  <input matInput type="date" [ngModel]="a.fechaContable" (ngModelChange)="cambiarAccion('fechaContable', $event)" name="accFc" /></mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Observación (opcional)</mat-label>
                  <input matInput maxlength="1000" [ngModel]="a.observacion" (ngModelChange)="cambiarAccion('observacion', $event)" name="accObs" /></mat-form-field>
                <div class="acciones">
                  <button mat-flat-button color="primary" type="button" [disabled]="guardando() || !a.fechaContable" (click)="confirmarAprobacion()"><mat-icon>check_circle</mat-icon> Confirmar aprobación</button>
                  <button mat-stroked-button type="button" (click)="accion.set(null)">Cancelar</button>
                </div>
              } @else {
                <h4>Cliente no acepta · solicitud {{ a.idSolicitud }}</h4>
                <p class="ayuda">Negar rechaza la solicitud con el acta de la sesión (vale si ya se reenvió al comité); si sigue devuelta, use «Desistir».</p>
                <mat-form-field appearance="outline"><mat-label>Qué hacer</mat-label>
                  <mat-select [ngModel]="a.modo" (ngModelChange)="cambiarAccion('modo', $event)" name="accModo">
                    <mat-option value="NEGAR">Negar</mat-option><mat-option value="DESISTIR">Desistir</mat-option>
                  </mat-select></mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Razón *</mat-label>
                  <input matInput maxlength="1000" [ngModel]="a.razon" (ngModelChange)="cambiarAccion('razon', $event)" name="accRazon" /></mat-form-field>
                <div class="acciones">
                  <button mat-flat-button color="warn" type="button" [disabled]="guardando() || !a.razon.trim()" (click)="registrarNoAceptada()"><mat-icon>person_off</mat-icon> Registrar</button>
                  <button mat-stroked-button type="button" (click)="accion.set(null)">Cancelar</button>
                </div>
              }
            </div>
          }
          @if (resultados().length) {
            <div class="resultados">
              <b>Resultado de resolver</b>
              @for (r of resultados(); track r.idSolicitud) {
                <p [class.ok]="r.ok" [class.mal]="!r.ok">
                  Solicitud {{ r.idSolicitud }}: {{ r.ok ? (r.resolucionNombre ?? 'resuelta') : 'no se resolvió' }}
                  @if (r.ok && r.aprobacionCompleta === false) { · pasó al siguiente nivel }
                  @if (r.ok && r.idPrestamo) { · préstamo {{ r.idPrestamo }} }
                  @if (r.ok && r.condicionAbierta) { · devuelta a la asesora con la condición abierta }
                  @if (r.mensaje) { — {{ r.mensaje }} }
                </p>
              }
            </div>
          }
          @if (!cerrada()) {
            <div class="acciones">
              <button mat-stroked-button type="button" [disabled]="guardando()" (click)="verPendientes()"><mat-icon>playlist_add</mat-icon> Asignar solicitudes</button>
              <button mat-flat-button color="primary" type="button" [disabled]="guardando() || !seleccionadas().length" (click)="resolver()"><mat-icon>gavel</mat-icon> Resolver elegidas ({{ seleccionadas().length }})</button>
              <button mat-stroked-button color="warn" type="button" [disabled]="guardando() || d.pendientes > 0" (click)="cerrar()" [title]="d.pendientes > 0 ? 'Quedan solicitudes sin resolver' : 'Cerrar la sesión'"><mat-icon>lock</mat-icon> Cerrar sesión</button>
            </div>
          }
          @if (pickerAbierto()) {
            <div class="picker">
              <h4>Solicitudes pendientes en el nivel comité</h4>
              <p class="ayuda">Solo se pueden asignar las que están pendientes en el nivel comité; el sistema rechaza las demás con su motivo.</p>
              <mat-form-field appearance="outline"><mat-label>Buscar por partícipe o número</mat-label>
                <input matInput [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" name="scBusca" /></mat-form-field>
              @if (cargandoPendientes()) { <mat-spinner diameter="24"></mat-spinner> }
              @for (p of pendientesFiltradas(); track p.codigo) {
                <div class="fila-p">
                  <span><b>{{ p.codigo }}</b> · {{ nombreParticipe(p.idEntidad) }} · {{ p.montoSolicitado | number: '1.2-2' }} a {{ p.plazo }} meses
                    @if (p.nombreNivelPendiente) { <span class="chip">{{ p.nombreNivelPendiente }}</span> }</span>
                  <button mat-stroked-button type="button" [disabled]="guardando()" (click)="asignar(p)">Asignar</button>
                </div>
              } @empty { @if (!cargandoPendientes()) { <p class="ayuda">No hay solicitudes pendientes en el nivel comité.</p> } }
            </div>
          }
        }
      </section>
    </div>
  `,
  styles: [
    `
      .sc { display: grid; grid-template-columns: 300px 1fr; gap: 1rem; padding: 1rem; align-items: start; }
      @media (max-width: 900px) { .sc { grid-template-columns: 1fr; } }
      .cab { display: flex; justify-content: space-between; align-items: center; }
      .cab h2 { margin: 0; font-size: 1.1rem; }
      .filtro { width: 100%; margin-top: 0.5rem; }
      .item { display: flex; flex-direction: column; text-align: left; width: 100%; border: 1px solid #e2e8f0; background: #fff; border-radius: 8px; padding: 0.5rem 0.7rem; margin-bottom: 0.4rem; cursor: pointer; }
      .item.sel { border-color: #1d4ed8; box-shadow: 0 0 0 2px #dbeafe; }
      small, .ayuda { color: #64748b; }
      .error { color: #b71c1c; }
      .aviso { color: #1b5e20; }
      .form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 0.8rem; }
      .form .ancho { grid-column: span 3; }
      .form .completo { grid-column: 1 / -1; }
      @media (max-width: 900px) { .form { grid-template-columns: 1fr; } .form .ancho { grid-column: auto; } }
      .acciones { display: flex; flex-wrap: wrap; gap: 0.6rem; margin: 0.6rem 0 1rem; }
      .tabla { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
      .tabla th, .tabla td { text-align: left; padding: 0.35rem 0.5rem; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
      .tabla .n { text-align: right; }
      .sel-res { min-width: 160px; }
      .razon { width: 100%; min-width: 180px; padding: 0.3rem; border: 1px solid #cbd5e1; border-radius: 6px; }
      .chip { display: inline-block; padding: 0.05rem 0.5rem; border-radius: 10px; background: #e2e8f0; color: #475569; font-size: 0.78rem; }
      .chip.ok { background: #e3f4e5; color: #1b5e20; }
      .chip.mal { background: #fdecea; color: #b71c1c; }
      .chip.cond { background: #fff4e0; color: #8a5a00; }
      .resultados p.ok { color: #1b5e20; margin: 0.1rem 0; }
      .resultados p.mal { color: #b71c1c; margin: 0.1rem 0; }
      .asistentes .mov { white-space: nowrap; }
      .topes { display: flex; gap: 0.4rem; margin-top: 0.3rem; }
      .topes input { width: 100%; min-width: 120px; padding: 0.3rem; border: 1px solid #cbd5e1; border-radius: 6px; }
      .picker { border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.7rem; margin-top: 0.8rem; }
      .fila-p { display: flex; justify-content: space-between; align-items: center; gap: 1rem; border-bottom: 1px solid #f1f5f9; padding: 0.2rem 0; }
    `,
  ],
})
export class SesionComiteComponent implements OnInit {
  readonly ingresadaPor = ingresadaPor;
  private servicio = inject(SesionComiteService);
  private solicitudes = inject(SolicitudPrestamoService);
  private participeSvc = inject(ParticipeService);
  private funcionesDatos = inject(FuncionesDatosService);

  filtro = signal<number>(ESTADO_SESION_ABIERTA);
  sesiones = signal<SesionComite[]>([]);
  cargandoLista = signal(false);
  idActual = signal<number | null>(null);
  form = signal<SesionComite>({ ...NUEVA });
  detalle = signal<DetalleSesionComite | null>(null);
  guardando = signal(false);
  descargando = signal(false);
  error = signal('');
  aviso = signal('');
  resultados = signal<ResultadoResolucion[]>([]);
  private borradores = signal<Map<number, Borrador>>(new Map());

  pickerAbierto = signal(false);
  cargandoPendientes = signal(false);
  pendientes = signal<SolicitudPrestamo[]>([]);
  busqueda = signal('');
  private nombres = signal<Map<number, string>>(new Map());

  cerrada = computed(() => this.detalle()?.sesion?.estado === ESTADO_SESION_CERRADA || this.form().estado === ESTADO_SESION_CERRADA);
  puedeGuardar = computed(() => !!this.form().numero?.trim() && !!this.form().fecha);

  /** Solicitudes pendientes con resolución elegida en el borrador. */
  seleccionadas = computed(() =>
    (this.detalle()?.solicitudes ?? []).filter((s) => s.resolucion == null && this.borradores().get(s.idSolicitud)?.resolucion != null),
  );

  pendientesFiltradas = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const yaEstan = new Set((this.detalle()?.solicitudes ?? []).map((s) => s.idSolicitud));
    // Con BE nuevo, solo las que esperan el nivel de comité (null = no lo es). Si ninguna fila trae la propiedad (BE viejo), no se filtra.
    const l = this.pendientes();
    const beNuevo = l.some((p) => 'nivelPendienteEsComite' in p);
    return l.filter(
      (p) => (!beNuevo || p.nivelPendienteEsComite === true) && !yaEstan.has(p.codigo!) && (!q || String(p.codigo).includes(q) || this.nombreParticipe(p.idEntidad).toLowerCase().includes(q)),
    );
  });

  ngOnInit(): void {
    opcionesParticipe(this.participeSvc).subscribe({
      next: (l) => this.nombres.set(new Map(l.map((o) => [o.idEntidad, o.nombre]))),
      error: () => undefined,
    });
    this.cargarLista();
  }

  fecha(f: unknown): string {
    return f ? this.funcionesDatos.formatoFecha(f, 2) || String(f) : '—';
  }

  nombreParticipe(idEntidad: number): string {
    return this.nombres().get(idEntidad) ?? `Partícipe ${idEntidad}`;
  }

  exigeRazon(r: number | null): boolean {
    return r === RESOLUCION_NEGADO || r === RESOLUCION_CON_CONDICIONES;
  }

  borrador(s: SolicitudDeSesion): Borrador {
    return this.borradores().get(s.idSolicitud) ?? { resolucion: null, razon: '', montoMaximo: '', cuotaMaxima: '' };
  }

  cambiarResolucion(s: SolicitudDeSesion, r: number | null): void {
    const m = new Map(this.borradores());
    m.set(s.idSolicitud, { ...this.borrador(s), resolucion: r });
    this.borradores.set(m);
  }

  cambiarTope(s: SolicitudDeSesion, campo: 'montoMaximo' | 'cuotaMaxima', valor: unknown): void {
    const m = new Map(this.borradores());
    m.set(s.idSolicitud, { ...this.borrador(s), [campo]: valor == null ? '' : String(valor) });
    this.borradores.set(m);
  }

  /** Estado de la condición de «aprobado con condiciones»: abierta, confirmada o no aceptada. */
  estadoCondicion(s: SolicitudDeSesion): string {
    if (s.resolucion !== RESOLUCION_CON_CONDICIONES) return '';
    if (s.confirmacion === 1) return 'Confirmada';
    if (s.confirmacion === 2) return 'No aceptada';
    return 'Abierta';
  }

  condicionAbierta(s: SolicitudDeSesion): boolean {
    return s.resolucion === RESOLUCION_CON_CONDICIONES && (s.confirmacion == null || s.condicionAbierta === true) && s.confirmacion !== 1 && s.confirmacion !== 2;
  }

  accion = signal<AccionCondicion | null>(null);

  abrirAccion(tipo: 'confirmar' | 'noAcepta', s: SolicitudDeSesion): void {
    const hoy = new Date();
    const fc = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.error.set('');
    this.aviso.set('');
    this.accion.set({ tipo, idSolicitud: s.idSolicitud, observacion: '', fechaContable: fc, modo: 'NEGAR', razon: '' });
  }

  cambiarAccion<K extends keyof AccionCondicion>(k: K, v: AccionCondicion[K]): void {
    const a = this.accion();
    if (a) this.accion.set({ ...a, [k]: v });
  }

  confirmarAprobacion(): void {
    const id = this.idActual();
    const a = this.accion();
    if (!id || !a || a.tipo !== 'confirmar') return;
    this.error.set('');
    this.guardando.set(true);
    this.servicio
      .confirmar(id, a.idSolicitud, { usuario: usuarioSesion(), observacion: a.observacion.trim() || null, idEmpresa: empresaSesionCodigo() ?? null, fechaContable: a.fechaContable })
      .subscribe({
        next: () => this.terminarAccion(id, 'Aprobación confirmada.'),
        error: (e) => {
          this.guardando.set(false);
          this.error.set(textoErrorSolicitud(e));
        },
      });
  }

  registrarNoAceptada(): void {
    const id = this.idActual();
    const a = this.accion();
    if (!id || !a || a.tipo !== 'noAcepta' || !a.razon.trim()) return;
    this.error.set('');
    this.guardando.set(true);
    this.servicio.noAceptada(id, a.idSolicitud, { usuario: usuarioSesion(), accion: a.modo, razon: a.razon.trim() }).subscribe({
      next: () => this.terminarAccion(id, a.modo === 'NEGAR' ? 'Solicitud negada: el cliente no aceptó la condición.' : 'Solicitud desistida: el cliente no aceptó la condición.'),
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  private terminarAccion(id: number, mensaje: string): void {
    this.guardando.set(false);
    this.accion.set(null);
    this.aviso.set(mensaje);
    this.abrirSinLimpiar(id);
  }

  cambiarRazon(s: SolicitudDeSesion, razon: string): void {
    const m = new Map(this.borradores());
    m.set(s.idSolicitud, { ...this.borrador(s), razon });
    this.borradores.set(m);
  }

  campo<K extends keyof SesionComite>(k: K, v: SesionComite[K]): void {
    this.form.set({ ...this.form(), [k]: v });
  }

  /** El BE manda la fecha como yyyy-MM-dd; si llegara con hora o como arreglo, se normaliza para el campo de fecha. */
  private aIso(f: unknown): string {
    if (!f) return '';
    if (typeof f === 'string') return f.slice(0, 10);
    if (Array.isArray(f)) return `${f[0]}-${String(f[1]).padStart(2, '0')}-${String(f[2]).padStart(2, '0')}`;
    return '';
  }

  cargarLista(): void {
    this.cargandoLista.set(true);
    this.servicio.listar(this.filtro() || null).subscribe({
      next: (l) => {
        this.sesiones.set(l ?? []);
        this.cargandoLista.set(false);
      },
      error: (e) => {
        this.cargandoLista.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  nueva(): void {
    this.idActual.set(null);
    this.detalle.set(null);
    this.form.set({ ...NUEVA });
    this.resultados.set([]);
    this.borradores.set(new Map());
    this.pickerAbierto.set(false);
    this.error.set('');
    this.aviso.set('');
  }

  abrir(id: number): void {
    this.error.set('');
    this.aviso.set('');
    this.resultados.set([]);
    this.servicio.detalle(id).subscribe({
      next: (d) => this.mostrar(d),
      error: (e) => this.error.set(textoErrorSolicitud(e)),
    });
  }

  private mostrar(d: DetalleSesionComite): void {
    this.idActual.set(d.sesion.codigo ?? null);
    this.detalle.set(d);
    this.form.set({
      ...d.sesion,
      fecha: this.aIso(d.sesion.fecha),
      tema: d.sesion.tema ?? '',
      modalidad: d.sesion.modalidad ?? '',
      horaInicio: d.sesion.horaInicio ?? '',
      horaFin: d.sesion.horaFin ?? '',
      asuntosVarios: d.sesion.asuntosVarios ?? '',
      compromisos: d.sesion.compromisos ?? '',
      asistentes: [...(d.asistentes ?? [])]
        .sort((x, y) => (x.orden ?? 0) - (y.orden ?? 0))
        .map((a) => ({ nombre: a.nombre ?? '', cargo: a.cargo ?? '', correo: a.correo ?? '' })),
    });
    this.base.set(JSON.stringify(this.cuerpo()));
  }

  private cuerpo(): SesionComite {
    const f = this.form();
    const t = (v: string | null) => (v && v.trim() ? v.trim() : null);
    // `compromisos` se manda siempre (si no viene, el BE lo vacía); `asistentes` siempre la lista actual, sin filas vacías ni codigo/orden.
    const asistentes: AsistenteSesion[] = (f.asistentes ?? [])
      .map((a) => ({ nombre: (a.nombre ?? '').trim(), cargo: (a.cargo ?? '').trim(), correo: (a.correo ?? '').trim() }))
      .filter((a) => a.nombre || a.cargo || a.correo);
    return {
      ...f,
      numero: f.numero.trim(),
      tema: t(f.tema),
      modalidad: t(f.modalidad),
      horaInicio: t(f.horaInicio),
      horaFin: t(f.horaFin),
      asuntosVarios: t(f.asuntosVarios),
      compromisos: (f.compromisos ?? '').trim(),
      asistentes,
    };
  }

  /** Foto del cuerpo al cargar/guardar: sirve para saber si hay cambios sin guardar. */
  private base = signal('');
  sinGuardar = computed(() => !!this.idActual() && JSON.stringify(this.cuerpo()) !== this.base());

  agregarAsistente(): void {
    const l = this.form().asistentes ?? [];
    if (l.length >= MAX_ASISTENTES) return;
    this.form.set({ ...this.form(), asistentes: [...l, { nombre: '', cargo: '', correo: '' }] });
  }

  cambiarAsistente(i: number, k: 'nombre' | 'cargo' | 'correo', v: string): void {
    const l = [...(this.form().asistentes ?? [])];
    if (!l[i]) return;
    l[i] = { ...l[i], [k]: v };
    this.form.set({ ...this.form(), asistentes: l });
  }

  quitarAsistente(i: number): void {
    const l = [...(this.form().asistentes ?? [])];
    l.splice(i, 1);
    this.form.set({ ...this.form(), asistentes: l });
  }

  moverAsistente(i: number, d: -1 | 1): void {
    const l = [...(this.form().asistentes ?? [])];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    this.form.set({ ...this.form(), asistentes: l });
  }

  /** Mismas reglas que el BE (SESION_COMITE): se avisa antes de guardar. */
  private validarAsistentes(): string {
    const f = this.form();
    if ((f.compromisos ?? '').length > MAX_COMPROMISOS) return `SESION_COMITE: los compromisos no pueden pasar de ${MAX_COMPROMISOS} caracteres.`;
    const l = f.asistentes ?? [];
    if (l.length > MAX_ASISTENTES) return `SESION_COMITE: no puede haber más de ${MAX_ASISTENTES} asistentes.`;
    for (let i = 0; i < l.length; i++) {
      const n = (l[i].nombre ?? '').trim();
      const c = (l[i].cargo ?? '').trim();
      const m = (l[i].correo ?? '').trim();
      if (!n && !c && !m) continue;
      if (!n) return `SESION_COMITE: el asistente ${i + 1} no tiene nombre.`;
      if (m && !CORREO.test(m)) return `SESION_COMITE: el asistente ${i + 1} tiene un correo inválido (use algo@dominio.tld).`;
    }
    return '';
  }

  guardar(): void {
    this.error.set('');
    this.aviso.set('');
    const invalido = this.validarAsistentes();
    if (invalido) {
      this.error.set(textoErrorSolicitud(invalido));
      return;
    }
    this.guardando.set(true);
    const id = this.idActual();
    const llamada = id ? this.servicio.actualizar(id, this.cuerpo()) : this.servicio.crear(this.cuerpo(), usuarioSesion());
    llamada.subscribe({
      next: (s) => {
        this.guardando.set(false);
        this.aviso.set(id ? 'Sesión guardada.' : 'Sesión creada.');
        this.cargarLista();
        if (s?.codigo) this.abrir(s.codigo);
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  verPendientes(): void {
    this.pickerAbierto.set(!this.pickerAbierto());
    if (!this.pickerAbierto()) return;
    this.cargandoPendientes.set(true);
    this.solicitudes.bandeja([2], { idUsuario: idUsuarioSesion() }).subscribe({
      next: (l) => {
        this.pendientes.set(l ?? []);
        this.cargandoPendientes.set(false);
      },
      error: (e) => {
        this.cargandoPendientes.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  asignar(p: SolicitudPrestamo): void {
    const id = this.idActual();
    if (!id || p.codigo == null) return;
    this.error.set('');
    this.guardando.set(true);
    this.servicio.asignar(id, p.codigo, usuarioSesion()).subscribe({
      next: (d) => {
        this.guardando.set(false);
        this.mostrar(d);
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  quitar(s: SolicitudDeSesion): void {
    const id = this.idActual();
    if (!id) return;
    this.error.set('');
    this.guardando.set(true);
    this.servicio.quitar(id, s.idSolicitud).subscribe({
      next: (d) => {
        this.guardando.set(false);
        this.mostrar(d);
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  resolver(): void {
    const id = this.idActual();
    const elegidas = this.seleccionadas();
    if (!id || !elegidas.length) return;
    const items = elegidas.map((s) => {
      const b = this.borrador(s);
      const item: ItemResolucion = { idSolicitud: s.idSolicitud, resolucion: b.resolucion!, razon: b.razon.trim() || null };
      if (b.resolucion === RESOLUCION_CON_CONDICIONES) {
        const mm = parseFloat(b.montoMaximo);
        const cm = parseFloat(b.cuotaMaxima);
        if (b.montoMaximo.trim()) item.montoMaximo = mm;
        if (b.cuotaMaxima.trim()) item.cuotaMaxima = cm;
      }
      return item;
    });
    const topeMalo = items.find((i) => (i.montoMaximo != null && !(i.montoMaximo > 0)) || (i.cuotaMaxima != null && !(i.cuotaMaxima > 0)));
    if (topeMalo) {
      this.error.set(`La solicitud ${topeMalo.idSolicitud}: el monto máximo y la cuota máxima, si se ponen, deben ser mayores que cero.`);
      return;
    }
    const sinRazon = items.find((i) => this.exigeRazon(i.resolucion) && !i.razon);
    if (sinRazon) {
      this.error.set(`La solicitud ${sinRazon.idSolicitud} necesita la razón o las condiciones.`);
      return;
    }
    this.error.set('');
    this.aviso.set('');
    this.guardando.set(true);
    // La fecha de la sesión es la del acta; solo cuenta cuando la aprobación completa y nace el préstamo.
    this.servicio
      .resolverLote(id, { usuario: usuarioSesion(), idEmpresa: empresaSesionCodigo() ?? null, fechaContable: this.form().fecha, items })
      .subscribe({
        next: (r) => {
          this.guardando.set(false);
          this.resultados.set(r ?? []);
          const m = new Map(this.borradores());
          for (const x of r ?? []) if (x.ok) m.delete(x.idSolicitud);
          this.borradores.set(m);
          this.abrirSinLimpiar(id);
        },
        error: (e) => {
          this.guardando.set(false);
          this.error.set(textoErrorSolicitud(e));
        },
      });
  }

  private abrirSinLimpiar(id: number): void {
    this.servicio.detalle(id).subscribe({
      next: (d) => this.mostrar(d),
      error: (e) => this.error.set(textoErrorSolicitud(e)),
    });
  }

  cerrar(): void {
    const id = this.idActual();
    if (!id || !confirm('¿Cerrar la sesión? Después no admite cambios.')) return;
    this.error.set('');
    this.guardando.set(true);
    this.servicio.cerrar(id, usuarioSesion()).subscribe({
      next: () => {
        this.guardando.set(false);
        this.aviso.set('Sesión cerrada.');
        this.cargarLista();
        this.abrirSinLimpiar(id);
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }

  acta(): void {
    const id = this.idActual();
    if (!id) return;
    this.error.set('');
    if (this.sinGuardar() && !this.cerrada()) {
      this.error.set('Guarde los cambios antes de generar el acta.');
      return;
    }
    this.descargando.set(true);
    this.servicio.acta(id).subscribe({
      next: (blob) => {
        this.descargando.set(false);
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
      error: (e) => {
        this.descargando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }
}
