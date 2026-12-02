import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';

import { PagareFirmado } from '../../../model/pagare-firmado';
import { PrestamoService } from '../../../service/prestamo.service';

/** Línea de solo lectura «Pagaré firmado: Sí/No» con enlace al préstamo (solicitud aprobada). */
@Component({
  selector: 'app-pagare-firmado-linea',
  standalone: true,
  imports: [MatIconModule],
  template: `
    @if (idPrestamo()) {
      <p class="linea">
        <mat-icon>draw</mat-icon>
        Pagaré firmado: <b>{{ texto() }}</b>
        <a href="javascript:void(0)" (click)="abrir()">Ver el préstamo</a>
      </p>
    }
  `,
  styles: [`.linea { display: flex; align-items: center; gap: 8px; margin: 6px 0; } a { cursor: pointer; margin-left: 6px; }`],
})
export class PagareFirmadoLineaComponent {
  private prestamoService = inject(PrestamoService);
  private router = inject(Router);

  idPrestamo = input<number | null>(null);
  estado = signal<PagareFirmado | null | 'error'>(null);

  constructor() {
    effect(() => {
      const id = this.idPrestamo();
      untracked(() => {
        this.estado.set(null);
        if (!id) return;
        this.prestamoService.pagareFirmado(id).subscribe({ next: (r) => this.estado.set(r), error: () => this.estado.set('error') });
      });
    });
  }

  texto(): string {
    const e = this.estado();
    if (e === 'error' || e == null) return '—';
    return e.registrado ? 'Sí' : 'No';
  }

  abrir(): void {
    const id = this.idPrestamo();
    if (!id) return;
    this.prestamoService.getById(String(id)).subscribe({
      next: (prestamo) => {
        if (prestamo) this.router.navigate(['/menucreditos/prestamo-edit'], { state: { prestamo } });
      },
      error: () => undefined,
    });
  }
}
