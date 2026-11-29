import { DecimalPipe } from '@angular/common';
import { Component, Inject, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';

import { DatosBusqueda } from '../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { mensajeDeError } from '../../../../shared/utils/mensaje-error.util';
import {
  DestinoDescuentoIndebido,
  FormaDescuentoIndebido,
  NOMBRE_DESTINO_DESCUENTO,
  NOMBRE_FORMA_DESCUENTO,
} from '../../model/descuento-indebido';
import { EstadoPrestamoOperativo } from '../../model/pagos/catalogos-pago';
import { Prestamo } from '../../model/prestamo';
import { DescuentoIndebidoService } from '../../service/descuento-indebido.service';
import { EntidadService } from '../../service/entidad.service';
import { PrestamoService } from '../../service/prestamo.service';
import { TipoAporteService } from '../../service/tipo-aporte.service';
import { CodigoEstadoParticipe } from '../../model/estado-participe';
import { criterioEntidadPorCodigoPetro } from '../../util/rol-participe';

export interface MarcarDescuentoIndebidoDialogData {
  idFila: number;
  codigoPetro: string | number | null;
  totalDescontado: number;
  /** Máximo marcable. Si el BE no lo manda, se usa lo descontado. */
  sinAplicar: number | null;
}

export interface MarcarDescuentoIndebidoResultado {
  destino: DestinoDescuentoIndebido;
  forma: FormaDescuentoIndebido;
  /** Solo APORTE: 9 o 11. */
  tipoAporte?: number;
  /** Solo SIGUIENTE_CUOTA; ausente = automático. */
  idPrestamo?: number;
  /** `undefined` = todo lo sin aplicar. */
  valor?: number;
  motivo: string;
}

/**
 * D18 — marcar una fila: causa (DESCUENTO_INDEBIDO / PAGO_DE_MAS), forma (DEVOLUCION / SIGUIENTE_CUOTA / APORTE), valor opcional
 * (0 < valor ≤ sin aplicar) y motivo obligatorio. APORTE pide el tipo (solo los que tiene el partícipe); SIGUIENTE_CUOTA, el
 * préstamo (opcional). Con la propiedad tresDestinos apagada en el servidor solo DEVOLUCION es válida: el BE responde 409 con el
 * motivo y se muestra tal cual. Devuelve la selección, o `undefined` si cancela.
 */
@Component({
  selector: 'app-marcar-descuento-indebido-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
  ],
  template: `
    <div class="marcar-dialog">
      <div class="cabecera">
        <mat-icon class="icono">flag</mat-icon>
        <h2 mat-dialog-title>Marcar fila {{ data.codigoPetro ?? data.idFila }}</h2>
      </div>
      <mat-dialog-content>
        <p class="ayuda">
          Sin aplicar en la fila: <strong>{{ maximo | number: '1.2-2' }}</strong> (descontado {{ data.totalDescontado | number: '1.2-2' }}).
          Se genera un asiento y la marca no se puede repetir.
        </p>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Causa *</mat-label>
          <mat-select [ngModel]="destino()" (ngModelChange)="destino.set($event)" name="destinoDescuento">
            @for (d of destinos; track d.valor) {
              <mat-option [value]="d.valor">{{ d.texto }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" class="campo">
          <mat-label>Forma de destino *</mat-label>
          <mat-select [ngModel]="forma()" (ngModelChange)="cambiarForma($event)" name="formaDescuento">
            @for (f of formas; track f.valor) {
              <mat-option [value]="f.valor">{{ f.texto }}</mat-option>
            }
          </mat-select>
          @if (forma() === 'DEVOLUCION') {
            <mat-hint>Se genera una orden de pago en Tesorería</mat-hint>
          }
        </mat-form-field>

        @if (forma() === 'APORTE') {
          <mat-form-field appearance="outline" class="campo">
            <mat-label>Tipo de aporte *</mat-label>
            <mat-select [ngModel]="tipoAporte()" (ngModelChange)="tipoAporte.set($event)" name="tipoAporteDescuento" [disabled]="cargando() || !tiposOfrecidos().length">
              @for (t of tiposOfrecidos(); track t.idTipoAporte) {
                <mat-option [value]="t.idTipoAporte">{{ nombreTipo(t) }}</mat-option>
              }
            </mat-select>
            @if (!cargando() && !tiposOfrecidos().length) {
              <mat-hint>El partícipe no tiene aportes de cesantía ni de jubilación</mat-hint>
            }
          </mat-form-field>
        }

        @if (forma() === 'SIGUIENTE_CUOTA') {
          <mat-form-field appearance="outline" class="campo">
            <mat-label>Préstamo (opcional)</mat-label>
            <mat-select [ngModel]="idPrestamo()" (ngModelChange)="idPrestamo.set($event)" name="prestamoDescuento" [disabled]="cargando()">
              <mat-option [value]="null">Automático: cuota pendiente más antigua</mat-option>
              @for (p of prestamos(); track p.codigo) {
                <mat-option [value]="p.codigo">{{ etiquetaPrestamo(p) }}</mat-option>
              }
            </mat-select>
            <mat-hint>Solo préstamos vigentes o en mora</mat-hint>
          </mat-form-field>
        }

        @if (cargando()) {
          <div class="cargando"><mat-spinner diameter="22"></mat-spinner><span>Consultando partícipe…</span></div>
        }
        @if (errorContexto()) {
          <p class="error" role="alert">{{ errorContexto() }}</p>
        }

        <mat-form-field appearance="outline" class="campo">
          <mat-label>Valor (opcional)</mat-label>
          <input matInput type="number" step="0.01" min="0.01" [ngModel]="valorTexto()" (ngModelChange)="valorTexto.set($event)" name="valorDescuento" />
          <mat-hint>Vacío = todo lo sin aplicar. Si lo indica: mayor que 0 y hasta {{ maximo | number: '1.2-2' }}</mat-hint>
          @if (valorInvalido()) {
            <mat-error>El valor debe ser mayor que 0 y no pasar de lo sin aplicar</mat-error>
          }
        </mat-form-field>
        @if (valorInvalido()) {
          <p class="error" role="alert">El valor debe ser mayor que 0 y no pasar de {{ maximo | number: '1.2-2' }}.</p>
        }
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo *</mat-label>
          <textarea matInput rows="3" maxlength="500" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoDescuento"></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">Marcar</button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .marcar-dialog { width: min(520px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d32f2f; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; }
      .campo { width: 100%; }
      .cargando { display: flex; align-items: center; gap: 0.5rem; color: #475569; margin-bottom: 0.5rem; }
      .error { color: #b71c1c; margin: 0 0 0.5rem; font-size: 0.85rem; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class MarcarDescuentoIndebidoDialogComponent implements OnInit {
  readonly destinos = (Object.keys(NOMBRE_DESTINO_DESCUENTO) as DestinoDescuentoIndebido[]).map((valor) => ({
    valor,
    texto: NOMBRE_DESTINO_DESCUENTO[valor],
  }));
  readonly formas = (Object.keys(NOMBRE_FORMA_DESCUENTO) as FormaDescuentoIndebido[]).map((valor) => ({
    valor,
    texto: NOMBRE_FORMA_DESCUENTO[valor],
  }));

  destino = signal<DestinoDescuentoIndebido | null>(null);
  forma = signal<FormaDescuentoIndebido>('DEVOLUCION');
  tipoAporte = signal<number | null>(null);
  idPrestamo = signal<number | null>(null);
  valorTexto = signal<number | string | null>(null);
  motivo = signal('');

  tiposAporte = signal<{ idTipoAporte: number; nombre: string }[]>([]);
  /** Tipos que solo aplican a un partícipe fallecido (excedente del desgravamen). */
  tiposExtra = signal<{ idTipoAporte: number; nombre: string }[]>([]);
  tiposOfrecidos = computed(() => [...this.tiposAporte(), ...this.tiposExtra()]);
  prestamos = signal<Prestamo[]>([]);
  cargando = signal(false);
  errorContexto = signal('');
  private entidadCodigo: number | null = null;
  private contextoCargado = false;
  private fallecido = false;
  static readonly TIPO_EXCEDENTE_DESGRAVAMEN = 'EXCEDENTE DE DESGRAVAMEN POR ENTREGAR';

  /** Máximo marcable: lo sin aplicar; si el BE no lo manda, lo descontado. */
  get maximo(): number {
    return this.data.sinAplicar ?? this.data.totalDescontado;
  }

  /** `null` si se dejó vacío (= todo lo sin aplicar). */
  private valor = computed(() => {
    const v = this.valorTexto();
    if (v === null || v === '' || v === undefined) return null;
    return Math.round(Number(v) * 100) / 100;
  });

  valorInvalido = computed(() => {
    const v = this.valor();
    if (v === null) return false;
    return isNaN(v) || v <= 0 || v > this.maximo + 0.001;
  });

  puedeConfirmar = computed(() => {
    if (!this.destino() || !this.motivo().trim() || this.valorInvalido() || this.cargando()) return false;
    if (this.forma() === 'APORTE') return this.tipoAporte() !== null;
    return true;
  });

  constructor(
    private dialogRef: MatDialogRef<MarcarDescuentoIndebidoDialogComponent, MarcarDescuentoIndebidoResultado>,
    @Inject(MAT_DIALOG_DATA) public data: MarcarDescuentoIndebidoDialogData,
    private servicio: DescuentoIndebidoService,
    private entidadService: EntidadService,
    private prestamoService: PrestamoService,
    private tipoAporteService: TipoAporteService,
  ) {}

  ngOnInit(): void {}

  cambiarForma(forma: FormaDescuentoIndebido): void {
    this.forma.set(forma);
    this.tipoAporte.set(null);
    this.idPrestamo.set(null);
    if (forma !== 'DEVOLUCION') this.cargarContexto();
  }

  nombreTipo(t: { idTipoAporte: number; nombre: string }): string {
    return t.idTipoAporte === 11 ? 'Cesantía' : t.idTipoAporte === 9 ? 'Jubilación' : t.nombre;
  }

  etiquetaPrestamo(p: Prestamo): string {
    const producto = p.producto?.nombre ? ` · ${p.producto.nombre}` : '';
    return `Préstamo ${p.codigo}${producto}`;
  }

  /** Entidad del partícipe (por el rol Petro de la fila), una sola vez; luego sus préstamos y sus tipos de aporte. */
  private cargarContexto(): void {
    if (this.contextoCargado) return;
    const rol = Number(this.data.codigoPetro);
    if (!rol) {
      this.errorContexto.set('La fila no trae el rol de Petro: no se puede consultar al partícipe.');
      return;
    }
    this.contextoCargado = true;
    this.cargando.set(true);
    this.entidadService.selectByCriteria([criterioEntidadPorCodigoPetro(rol)]).subscribe({
      next: (entidades) => {
        const lista = Array.isArray(entidades) ? entidades : entidades ? [entidades] : [];
        const entidad = lista[0];
        if (!entidad?.codigo) {
          this.contextoCargado = false;
          this.cargando.set(false);
          this.errorContexto.set('No se encontró la entidad del partícipe.');
          return;
        }
        this.entidadCodigo = entidad.codigo;
        this.fallecido = entidad.idEstado === CodigoEstadoParticipe.CESANTE_FALLECIDO;
        this.cargarTiposYPrestamos(entidad.codigo);
      },
      error: (error) => {
        this.contextoCargado = false;
        this.cargando.set(false);
        this.errorContexto.set(mensajeDeError(error, 'No se pudo consultar la entidad del partícipe'));
      },
    });
  }

  private cargarTiposYPrestamos(entidad: number): void {
    let pendientes = 2 + (this.fallecido ? 1 : 0);
    const fin = () => {
      if (--pendientes === 0) this.cargando.set(false);
    };

    this.servicio.tiposAporteDelParticipe(entidad).subscribe((tipos) => {
      // null = el endpoint falló (o aún no está desplegado): no se ofrece nada y el BE decide al marcar.
      this.tiposAporte.set((tipos ?? []).filter((t) => t.idTipoAporte === 9 || t.idTipoAporte === 11));
      if (tipos === null) this.errorContexto.set('No se pudieron consultar los tipos de aporte del partícipe.');
      fin();
    });

    if (this.fallecido) {
      // Partícipe fallecido: además de cesantía/jubilación, el tipo del excedente del desgravamen (se busca por nombre).
      this.tipoAporteService.getAll().subscribe({
        next: (tipos) => {
          const t = (tipos ?? []).find(
            (x) => x.nombre?.trim().toUpperCase() === MarcarDescuentoIndebidoDialogComponent.TIPO_EXCEDENTE_DESGRAVAMEN,
          );
          if (t) this.tiposExtra.set([{ idTipoAporte: t.codigo, nombre: t.nombre }]);
          fin();
        },
        error: () => fin(),
      });
    }

    const dbEntidad = new DatosBusqueda();
    dbEntidad.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'entidad', 'codigo', String(entidad), TipoComandosBusqueda.IGUAL);
    const dbOrden = new DatosBusqueda();
    dbOrden.orderBy('fechaInicio');
    dbOrden.setTipoOrden(DatosBusqueda.ORDER_ASC);
    this.prestamoService.selectByCriteria([dbEntidad, dbOrden]).subscribe({
      next: (prestamos) => {
        const lista = Array.isArray(prestamos) ? prestamos : prestamos ? [prestamos] : [];
        this.prestamos.set(
          lista.filter((p) => p?.idEstado === EstadoPrestamoOperativo.VIGENTE || p?.idEstado === EstadoPrestamoOperativo.EN_MORA),
        );
        fin();
      },
      error: (error) => {
        this.errorContexto.set(mensajeDeError(error, 'No se pudieron consultar los préstamos del partícipe'));
        fin();
      },
    });
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    const destino = this.destino();
    if (!destino || !this.puedeConfirmar()) return;
    const valor = this.valor();
    const forma = this.forma();
    this.dialogRef.close({
      destino,
      forma,
      ...(forma === 'APORTE' && this.tipoAporte() !== null ? { tipoAporte: this.tipoAporte()! } : {}),
      ...(forma === 'SIGUIENTE_CUOTA' && this.idPrestamo() !== null ? { idPrestamo: this.idPrestamo()! } : {}),
      ...(valor !== null ? { valor } : {}),
      motivo: this.motivo().trim(),
    });
  }
}
