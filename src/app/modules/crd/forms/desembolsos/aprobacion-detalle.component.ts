import { CommonModule } from '@angular/common';
import { Component, inject, input } from '@angular/core';

import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { NOMBRE_OPERACION_DESEMBOLSO, PrestamoPorDesembolsar, RESOLUCION_COMITE } from '../../model/desembolso/desembolso';

/** Cómo se aprobó un préstamo y sus valores: solicitud, niveles con acta, comité, excepción y pagaré. */
@Component({
  selector: 'app-aprobacion-detalle',
  standalone: true,
  imports: [CommonModule],
  template: `
    @let p = fila();
    <div class="ad">
      <div class="bloque">
        <h5>Valores</h5>
        <div class="vals">
          <div><small>Monto</small><b>{{ p.monto | number: '1.2-2' }}</b></div>
          <div><small>{{ p.operacion === 'NOVACION' ? 'Valor a liquidar (sustitución)' : 'Valores a liquidar' }}</small><b>{{ p.valorLiquidar | number: '1.2-2' }}</b></div>
          <div><small>Otros descuentos</small><b>{{ p.otrosDescuentos | number: '1.2-2' }}</b></div>
          <div class="neto"><small>Neto a desembolsar</small><b>{{ p.neto | number: '1.2-2' }}</b></div>
          <div><small>Plazo / cuota / tasa</small><b>{{ p.plazo ?? '—' }} m · {{ p.valorCuota != null ? (p.valorCuota | number: '1.2-2') : '—' }} · {{ p.tasa != null ? p.tasa + '%' : '—' }}</b></div>
          <div><small>Esperando</small><b>{{ p.diasEsperando ?? '—' }} día(s)</b></div>
        </div>
      </div>
      <div class="bloque">
        <h5>Cómo se aprobó</h5>
        @if (p.solicitud) {
          <p>Solicitud <b>{{ p.solicitud.idSolicitud }}</b>
            @if (p.solicitud.usuarioIngreso) { ingresada por <b>{{ p.solicitud.usuarioIngreso }}</b> }
            @if (p.solicitud.fechaIngreso) { el {{ f(p.solicitud.fechaIngreso) }} }</p>
        } @else { <p class="nota">No nació de una solicitud (ingreso clásico).</p> }
        <ol class="niveles">
          @for (a of p.aprobaciones ?? []; track a.orden) {
            <li>
              <b>Nivel {{ a.orden }} · {{ a.nivel }}</b>@if (a.esComite) { <span class="chip nivel">Comité</span> }
              <small>{{ a.usuario }} · {{ f(a.fecha) }}@if (a.numeroActa) { · Acta {{ a.numeroActa }}@if (a.fechaActa) { del {{ f(a.fechaActa) }} } }</small>
            </li>
          } @empty { <li class="nota">Sin niveles registrados.</li> }
        </ol>
        @if (p.comite?.paso) {
          <p>Pasó por comité:
            @if (p.comite!.numeroSesion) {
              sesión <b>{{ p.comite!.numeroSesion }}</b>@if (p.comite!.fechaSesion) { del {{ f(p.comite!.fechaSesion) }} },
              resolución <b>{{ p.comite!.resolucion ? resoluciones[p.comite!.resolucion!] : '—' }}</b>@if (p.comite!.razon) { ({{ p.comite!.razon }}) }
            } @else { sin sesión registrada. }
          </p>
        }
        @if (p.excepcionCapacidad) {
          <p>Excepción de capacidad: <b>{{ p.excepcionCapacidad.usuario }}</b>@if (p.excepcionCapacidad.fecha) { · {{ f(p.excepcionCapacidad.fecha) }} }
            @if (p.excepcionCapacidad.motivo) { — {{ p.excepcionCapacidad.motivo }} }</p>
        }
        <p>Pagaré:
          @if (p.pagare?.firmado) { firmado el {{ f(p.pagare!.fechaFirma) }}@if (p.pagare!.usuarioRegistro) { · registrado por {{ p.pagare!.usuarioRegistro }} } }
          @else { <b class="falta">sin firmar</b> }</p>
        <p class="nota">{{ operaciones[p.operacion] }} · {{ p.producto || p.tipoPrestamo }} · aprobado por {{ p.usuarioAprobacion || '—' }} el {{ f(p.fechaAprobacion) }}</p>
      </div>
    </div>
  `,
  styles: [`
    .ad { display: grid; grid-template-columns: minmax(280px, 1fr) minmax(320px, 1.4fr); gap: 18px; padding: 8px 4px; }
    @media (max-width: 900px) { .ad { grid-template-columns: 1fr; } }
    h5 { margin: 0 0 6px; font-size: 0.8rem; text-transform: uppercase; color: #475569; }
    .vals { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
    .vals > div { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 4px 8px; }
    .vals small { display: block; color: #64748b; font-size: 0.68rem; text-transform: uppercase; }
    .vals .neto { border-color: #1d4ed8; background: #eff6ff; }
    p { margin: 4px 0; }
    .nota { color: #64748b; font-size: 0.85rem; }
    .niveles { list-style: none; padding: 0; margin: 4px 0; display: grid; gap: 4px; }
    .niveles li { border: 1px solid #e2e8f0; border-radius: 8px; padding: 4px 10px; background: #f0fdf4; display: grid; }
    .niveles li small { color: #64748b; }
    .chip { display: inline-flex; padding: 0 8px; margin-left: 6px; border-radius: 999px; font-size: 0.7rem; font-weight: 600; background: #ede9fe; color: #6d28d9; }
    .falta { color: #b45309; }
  `],
})
export class AprobacionDetalleComponent {
  readonly fila = input.required<PrestamoPorDesembolsar>();
  private funciones = inject(FuncionesDatosService);
  readonly operaciones = NOMBRE_OPERACION_DESEMBOLSO;
  readonly resoluciones = RESOLUCION_COMITE;

  f(v: unknown): string {
    return this.funciones.formatoFecha(v, 2) || '—';
  }
}
