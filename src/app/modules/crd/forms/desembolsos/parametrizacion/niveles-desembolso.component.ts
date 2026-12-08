import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';

import { Usuario } from '../../../../../shared/model/usuario';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { UsuarioService } from '../../../../../shared/services/usuario.service';
import { NivelDesembolso, UsuarioNivelDesembolso } from '../../../model/desembolso/desembolso';
import { DesembolsoService, textoErrorDesembolso } from '../../../service/desembolso.service';
import { ESTILOS_DESEMBOLSO, norm } from '../desembolso-util';

/** Niveles de autorización del desembolso (orden y nombre) y los usuarios habilitados en cada uno. Quitar es inactivar. */
@Component({
  selector: 'app-niveles-desembolso',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, MatSelectModule],
  template: `
    <div class="pg">
      <header class="titulo">
        <h2><mat-icon>admin_panel_settings</mat-icon> Aprobación de desembolsos</h2>
        <span class="espacio"></span>
        <button mat-button type="button" (click)="cargar()" [disabled]="cargando()"><mat-icon>refresh</mat-icon> Actualizar</button>
      </header>
      <p class="nota">Los niveles van en orden: el desembolso se autoriza nivel por nivel y, al último, se crean las órdenes de Tesorería. Mientras ningún usuario esté habilitado en el primer nivel, nadie puede autorizar.</p>
      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }

      <div class="dos">
        <mat-card><mat-card-content>
          <h4>Niveles</h4>
          <table class="tabla">
            <thead><tr><th>Orden</th><th>Nombre</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              @for (n of niveles(); track n.codigo) {
                <tr class="fila" [class.tachada]="n.estado !== 1" [style.background]="elegido()?.codigo === n.codigo ? '#dbeafe' : ''">
                  <td>{{ n.orden }}</td><td>{{ n.nombre }}</td><td class="sin-tachar">{{ n.estado === 1 ? 'Activo' : 'Inactivo' }}</td>
                  <td class="sin-tachar">
                    <button mat-button type="button" (click)="elegir(n)">Usuarios</button>
                    <button mat-icon-button type="button" aria-label="Editar nivel" (click)="editar(n)"><mat-icon>edit</mat-icon></button>
                    @if (n.estado === 1) { <button mat-icon-button type="button" color="warn" aria-label="Desactivar nivel" (click)="inactivar(n)"><mat-icon>block</mat-icon></button> }
                  </td>
                </tr>
              } @empty { <tr><td colspan="4" class="nota">No hay niveles.</td></tr> }
            </tbody>
          </table>
          <h4>{{ form.codigo ? 'Editar nivel' : 'Nuevo nivel' }}</h4>
          <div class="filtros">
            <mat-form-field appearance="outline"><mat-label>Orden</mat-label><input matInput type="number" min="1" [(ngModel)]="form.orden" name="nOrd" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Nombre</mat-label><input matInput maxlength="60" [(ngModel)]="form.nombre" name="nNom" /></mat-form-field>
            @if (form.codigo) {
              <mat-form-field appearance="outline"><mat-label>Estado</mat-label>
                <mat-select [(ngModel)]="form.estado" name="nEst"><mat-option [value]="1">Activo</mat-option><mat-option [value]="0">Inactivo</mat-option></mat-select></mat-form-field>
            }
            <button mat-flat-button color="primary" type="button" [disabled]="!formValido() || procesando()" (click)="guardar()"><mat-icon>save</mat-icon> Guardar</button>
            @if (form.codigo) { <button mat-button type="button" (click)="limpiar()">Cancelar</button> }
          </div>
        </mat-card-content></mat-card>

        <mat-card><mat-card-content>
          <h4>Usuarios habilitados{{ elegido() ? ' · ' + elegido()!.nombre : '' }}</h4>
          @if (!elegido()) { <p class="nota">Elija un nivel con «Usuarios».</p> }
          @else {
            <table class="tabla">
              <thead><tr><th>Usuario</th><th></th></tr></thead>
              <tbody>
                @for (u of usuariosNivel(); track u.codigo) {
                  <tr class="fila"><td>{{ nombreUsuario(u.idUsuario) }}<small class="nota"> código {{ u.idUsuario }}</small></td>
                    <td><button mat-icon-button type="button" color="warn" aria-label="Quitar usuario" [disabled]="procesando()" (click)="quitarUsuario(u)"><mat-icon>person_remove</mat-icon></button></td></tr>
                } @empty { <tr><td colspan="2" class="nota">Ningún usuario habilitado: nadie puede autorizar este nivel.</td></tr> }
              </tbody>
            </table>
            <div class="filtros">
              <mat-form-field appearance="outline" class="buscar"><mat-label>Buscar usuario (nombre o código)</mat-label>
                <input matInput [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event ?? '')" name="uBus" autocomplete="off" /></mat-form-field>
            </div>
            @if (busqueda().trim()) {
              <div class="sugeridos">
                @for (u of sugeridos(); track u.codigo) {
                  <button mat-stroked-button type="button" [disabled]="procesando()" (click)="agregarUsuario(u)"><mat-icon>person_add</mat-icon> {{ u.nombre }} · {{ u.codigo }}</button>
                } @empty { <span class="nota">Sin coincidencias.</span> }
              </div>
            }
          }
        </mat-card-content></mat-card>
      </div>
    </div>
  `,
  styles: [ESTILOS_DESEMBOLSO + `
    .dos { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 14px; align-items: start; }
    .buscar { min-width: 260px; flex: 1; }
    .sugeridos { display: flex; gap: 8px; flex-wrap: wrap; }
  `],
})
export class NivelesDesembolsoComponent implements OnInit {
  private servicio = inject(DesembolsoService);
  private usuarioService = inject(UsuarioService);
  private snack = inject(MatSnackBar);

  cargando = signal(false);
  procesando = signal(false);
  error = signal('');
  niveles = signal<NivelDesembolso[]>([]);
  elegido = signal<NivelDesembolso | null>(null);
  usuariosNivel = signal<UsuarioNivelDesembolso[]>([]);
  usuarios = signal<Usuario[]>([]);
  busqueda = signal('');
  form: NivelDesembolso = this.vacio();

  /** Búsqueda por nombre y por código (combo de una tabla con más de tres campos). */
  sugeridos = computed(() => {
    const q = norm(this.busqueda().trim());
    const ya = new Set(this.usuariosNivel().filter((u) => u.estado === 1).map((u) => u.idUsuario));
    return this.usuarios().filter((u) => !ya.has(u.codigo) && (norm(u.nombre).includes(q) || String(u.codigo).includes(q))).slice(0, 12);
  });

  ngOnInit(): void {
    this.cargar();
    this.usuarioService.getAll().subscribe({ next: (u) => this.usuarios.set(u || []), error: () => this.usuarios.set([]) });
  }

  private vacio(): NivelDesembolso {
    return { idEmpresa: empresaSesionCodigo() ?? 0, orden: 1, nombre: '', estado: 1 };
  }

  formValido(): boolean { return !!this.form.nombre.trim() && Number(this.form.orden) >= 1; }
  nombreUsuario(id: number): string { return this.usuarios().find((u) => u.codigo === id)?.nombre ?? `Usuario ${id}`; }

  cargar(): void {
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) { this.error.set('No hay una empresa en la sesión.'); return; }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.niveles(idEmpresa).subscribe({
      next: (r) => {
        this.niveles.set(r ?? []);
        this.cargando.set(false);
        const e = this.elegido();
        if (e) this.elegir((r ?? []).find((n) => n.codigo === e.codigo) ?? null);
      },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  editar(n: NivelDesembolso): void { this.form = { ...n }; }
  limpiar(): void { this.form = this.vacio(); }

  guardar(): void {
    this.procesando.set(true);
    this.error.set('');
    this.servicio.guardarNivel({ ...this.form, nombre: this.form.nombre.trim(), orden: Number(this.form.orden) }, usuarioSesion()).subscribe({
      next: () => { this.procesando.set(false); this.limpiar(); this.snack.open('Nivel guardado.', 'Cerrar', { duration: 3000 }); this.cargar(); },
      error: (e) => { this.procesando.set(false); this.error.set(textoErrorDesembolso(e)); },
    });
  }

  inactivar(n: NivelDesembolso): void {
    if (!n.codigo) return;
    this.procesando.set(true);
    this.servicio.inactivarNivel(n.codigo, usuarioSesion()).subscribe({
      next: () => { this.procesando.set(false); this.snack.open('Nivel desactivado.', 'Cerrar', { duration: 3000 }); this.cargar(); },
      error: (e) => { this.procesando.set(false); this.error.set(textoErrorDesembolso(e)); },
    });
  }

  elegir(n: NivelDesembolso | null): void {
    this.elegido.set(n);
    this.usuariosNivel.set([]);
    this.busqueda.set('');
    if (!n?.codigo) return;
    this.servicio.usuariosDelNivel(n.codigo).subscribe({
      next: (r) => this.usuariosNivel.set((r ?? []).filter((u) => u.estado === 1)),
      error: (e) => this.error.set(textoErrorDesembolso(e)),
    });
  }

  agregarUsuario(u: Usuario): void {
    const n = this.elegido();
    if (!n?.codigo) return;
    this.procesando.set(true);
    this.servicio.habilitarUsuario({ idNivel: n.codigo, idUsuario: u.codigo, estado: 1 }, usuarioSesion()).subscribe({
      next: () => { this.procesando.set(false); this.busqueda.set(''); this.elegir(n); },
      error: (e) => { this.procesando.set(false); this.error.set(textoErrorDesembolso(e)); },
    });
  }

  quitarUsuario(u: UsuarioNivelDesembolso): void {
    const n = this.elegido();
    if (!u.codigo || !n) return;
    this.procesando.set(true);
    this.servicio.inactivarUsuario(u.codigo, usuarioSesion()).subscribe({
      next: () => { this.procesando.set(false); this.elegir(n); },
      error: (e) => { this.procesando.set(false); this.error.set(textoErrorDesembolso(e)); },
    });
  }
}
