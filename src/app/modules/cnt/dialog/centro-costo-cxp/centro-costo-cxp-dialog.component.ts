import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { PlanCuentaSelectorDialogComponent } from '../../../../shared/components/plan-cuenta-selector-dialog/plan-cuenta-selector-dialog.component';
import { DatosBusqueda } from '../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { mensajeDeError } from '../../../../shared/utils/mensaje-error.util';
import { DetalleSriCxpService } from '../../../cxp/service/detalle-sri-cxp.service';
import { SustentoTributarioService } from '../../../cxp/service/sustento-tributario.service';
import { CentroCuentaIva, CentroSustentoPermitido } from '../../model/centro-costo-cxp';
import { CentroCosto } from '../../model/centro-costo';
import { CentroCostoCxpService } from '../../service/centro-costo-cxp.service';
import { PlanCuentaService } from '../../service/plan-cuenta.service';

interface FilaIva extends CentroCuentaIva {
  textoCuenta: string;
}

/**
 * Configuración CXP de un centro de costo: (1) códigos de sustento tributario (ATS Tabla 5) permitidos y
 * (2) cuenta del IVA por tarifa (tabla 17 del SRI → cuenta del plan). Los dos son opcionales: un centro sin códigos
 * funciona como hoy, y sin cuenta por tarifa el IVA va a la cuenta de la tabla 17. Solo lo usan los GET/POST/DELETE de `/cnct`.
 */
@Component({
  selector: 'app-centro-costo-cxp-dialog',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatIconModule, MatProgressSpinnerModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>Sustento e IVA (CXP) · {{ centro.numero }} {{ centro.nombre }}</h2>
    <mat-dialog-content class="cc">
      @if (cargando()) { <mat-spinner diameter="24"></mat-spinner> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <h4>Códigos de sustento permitidos</h4>
      <p class="ayuda">Si el centro tiene códigos, al registrar un documento CXP solo se puede escoger uno de ellos. Sin códigos, el sustento sigue siendo automático.</p>
      @for (s of sustentos(); track s.codigo) {
        <div class="fila">
          <span><b>{{ s.codigoSustento }}</b> · {{ nombreSustento(s.codigoSustento) }}</span>
          <button mat-icon-button type="button" [disabled]="guardando()" (click)="quitarSustento(s)" title="Quitar"><mat-icon>delete_outline</mat-icon></button>
        </div>
      }
      @if (!sustentos().length && !cargando()) { <p class="ayuda">Sin códigos configurados.</p> }
      <div class="agregar">
        <mat-form-field appearance="outline">
          <mat-label>Código de sustento</mat-label>
          <mat-select [ngModel]="nuevoSustento()" (ngModelChange)="nuevoSustento.set($event)" name="nuevoSustento">
            @for (c of catalogoDisponible(); track c[0]) { <mat-option [value]="c[0]">{{ c[0] }} · {{ c[1] }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <button mat-stroked-button type="button" [disabled]="!nuevoSustento() || guardando()" (click)="agregarSustento()">
          <mat-icon>add</mat-icon> Agregar
        </button>
      </div>

      <h4>Cuenta del IVA por tarifa</h4>
      <p class="ayuda">Opcional. Si el centro y la tarifa tienen cuenta, el IVA va a esa cuenta; si no, a la de la tabla 17 del SRI como hasta ahora.</p>
      @for (i of ivas(); track i.codigo) {
        <div class="fila">
          <span><b>{{ nombreTarifa(i.codigoIva) }}</b> → {{ i.textoCuenta }}</span>
          <button mat-icon-button type="button" [disabled]="guardando()" (click)="quitarIva(i)" title="Quitar"><mat-icon>delete_outline</mat-icon></button>
        </div>
      }
      @if (!ivas().length && !cargando()) { <p class="ayuda">Sin cuentas por tarifa.</p> }
      <div class="agregar">
        <mat-form-field appearance="outline">
          <mat-label>Tarifa de IVA</mat-label>
          <mat-select [ngModel]="nuevaTarifa()" (ngModelChange)="nuevaTarifa.set($event)" name="nuevaTarifa">
            @for (t of tarifas(); track t.codigo) { <mat-option [value]="t.codigo">{{ t.codigo }} · {{ t.detalle }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <button mat-stroked-button type="button" (click)="elegirCuenta()"><mat-icon>account_tree</mat-icon> {{ cuentaElegida() ? cuentaElegida()!.cuentaContable + ' · ' + cuentaElegida()!.nombre : 'Escoger cuenta' }}</button>
        <button mat-stroked-button type="button" [disabled]="!nuevaTarifa() || !cuentaElegida() || guardando()" (click)="agregarIva()">
          <mat-icon>add</mat-icon> Agregar
        </button>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>
  `,
  styles: [
    `
      .cc { min-width: min(640px, 80vw); }
      h4 { margin: 1rem 0 0.2rem; }
      .ayuda { color: #64748b; font-size: 0.85rem; margin: 0 0 0.4rem; }
      .error { color: #b71c1c; }
      .fila { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding: 0.1rem 0; }
      .agregar { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; margin-top: 0.4rem; }
    `,
  ],
})
export class CentroCostoCxpDialogComponent {
  private servicio = inject(CentroCostoCxpService);
  private sustentoSvc = inject(SustentoTributarioService);
  private detalleSri = inject(DetalleSriCxpService);
  private planSvc = inject(PlanCuentaService);
  private dialog = inject(MatDialog);
  centro: CentroCosto = inject(MAT_DIALOG_DATA).centro;

  cargando = signal(true);
  guardando = signal(false);
  error = signal('');
  sustentos = signal<CentroSustentoPermitido[]>([]);
  ivas = signal<FilaIva[]>([]);
  catalogo = signal<[string, string][]>([]);
  tarifas = signal<{ codigo: string; detalle: string }[]>([]);
  nuevoSustento = signal<string | null>(null);
  nuevaTarifa = signal<string | null>(null);
  cuentaElegida = signal<{ codigo: number; cuentaContable: string; nombre: string } | null>(null);

  constructor() {
    this.cargar();
  }

  catalogoDisponible = () => this.catalogo().filter(([c]) => !this.sustentos().some((s) => s.codigoSustento === c));
  nombreSustento = (c: string) => this.catalogo().find(([k]) => k === c)?.[1] ?? '';
  nombreTarifa = (c: string) => {
    const t = this.tarifas().find((x) => x.codigo === c);
    return t ? `${t.codigo} · ${t.detalle}` : c;
  };

  private cargar(): void {
    const id = this.centro.codigo;
    const crit = new DatosBusqueda();
    crit.asignaValorConCampoPadre(TipoDatosBusqueda.STRING, 'lsri', 'tabla', '17', TipoComandosBusqueda.IGUAL);
    // Cada rama falla por separado: el catálogo o las tarifas que no carguen no impiden ver lo ya configurado.
    forkJoin({
      s: this.servicio.sustentos(id).pipe(catchError((e) => this.fallo(e, []))),
      i: this.servicio.iva(id).pipe(catchError((e) => this.fallo(e, []))),
      cat: this.sustentoSvc.catalogo().pipe(catchError(() => of({} as Record<string, string>))),
      tar: this.detalleSri.selectByCriteria([crit]).pipe(catchError(() => of([]))),
    }).subscribe(({ s, i, cat, tar }) => {
      this.sustentos.set(s ?? []);
      this.catalogo.set(Object.entries(cat ?? {}).sort((a, b) => a[0].localeCompare(b[0])));
      this.tarifas.set(((tar as any[]) ?? []).filter((t) => t.estado == null || t.estado === 1).map((t) => ({ codigo: String(t.codigo), detalle: String(t.detalle ?? '') })));
      this.ivas.set((i ?? []).map((x) => ({ ...x, textoCuenta: `cuenta #${x.idPlanCuenta}` })));
      this.cargando.set(false);
      this.ivas().forEach((fila) =>
        this.planSvc.getById(String(fila.idPlanCuenta)).pipe(catchError(() => of(null))).subscribe((pc) => {
          if (pc) this.ivas.set(this.ivas().map((x) => (x.codigo === fila.codigo ? { ...x, textoCuenta: `${pc.cuentaContable} · ${pc.nombre}` } : x)));
        }),
      );
    });
  }

  private fallo<T>(e: unknown, vacio: T) {
    this.error.set(mensajeDeError(e, 'No se pudo consultar la configuración del centro.'));
    return of(vacio);
  }

  private recargarSoloListas(): void {
    this.cargar();
  }

  private ejecutar(obs: import('rxjs').Observable<unknown>, despues: () => void): void {
    this.guardando.set(true);
    this.error.set('');
    obs.subscribe({
      next: () => {
        this.guardando.set(false);
        despues();
        this.recargarSoloListas();
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(mensajeDeError(e, 'No se pudo guardar.'));
      },
    });
  }

  agregarSustento(): void {
    const c = this.nuevoSustento();
    if (!c) return;
    this.ejecutar(this.servicio.agregarSustento({ idCentroCosto: this.centro.codigo, codigoSustento: c, estado: 1 }), () => this.nuevoSustento.set(null));
  }

  quitarSustento(s: CentroSustentoPermitido): void {
    if (s.codigo == null) return;
    this.ejecutar(this.servicio.quitarSustento(s.codigo), () => undefined);
  }

  elegirCuenta(): void {
    this.dialog
      .open(PlanCuentaSelectorDialogComponent, { width: '900px', maxHeight: '85vh', data: { titulo: 'Cuenta del IVA', mostrarSoloMovimiento: true } })
      .afterClosed()
      .subscribe((pc: any) => {
        if (pc) this.cuentaElegida.set({ codigo: pc.codigo, cuentaContable: pc.cuentaContable, nombre: pc.nombre });
      });
  }

  agregarIva(): void {
    const t = this.nuevaTarifa();
    const c = this.cuentaElegida();
    if (!t || !c) return;
    this.ejecutar(this.servicio.agregarIva({ idCentroCosto: this.centro.codigo, codigoIva: t, idPlanCuenta: c.codigo, estado: 1 }), () => {
      this.nuevaTarifa.set(null);
      this.cuentaElegida.set(null);
    });
  }

  quitarIva(i: FilaIva): void {
    if (i.codigo == null) return;
    this.ejecutar(this.servicio.quitarIva(i.codigo), () => undefined);
  }
}
