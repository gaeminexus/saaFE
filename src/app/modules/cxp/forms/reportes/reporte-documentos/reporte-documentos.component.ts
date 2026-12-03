import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';

import { TitularSelectorDialogComponent } from '../../../../../shared/components/titular-selector-dialog/titular-selector-dialog.component';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { idUsuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { Titular } from '../../../../tsr/model/titular';
import {
  EstadoReporteDocumentos,
  FormatoReporteDocumentos,
  ModuloReporteDocumentos,
  ReporteDocumentosService,
} from '../../../service/reporte-documentos.service';

/** Mismos roles de titular que usa la pantalla de cartera. */
const ROL_CLIENTE = 1;
const ROL_PROVEEDOR = 2;

/**
 * «Reporte de documentos» por proveedor (CXP) o por cliente (CXC). Un solo componente: el módulo llega por el `data` de la ruta
 * (`modulo`). Solo pide filtros y descarga el PDF o el Excel que arma el backend.
 */
@Component({
  selector: 'app-reporte-documentos',
  standalone: true,
  imports: [FormsModule, MaterialFormModule],
  templateUrl: './reporte-documentos.component.html',
  styleUrl: './reporte-documentos.component.scss',
})
export class ReporteDocumentosComponent implements OnInit {
  private servicio = inject(ReporteDocumentosService);
  private appState = inject(AppStateService);
  private dialog = inject(MatDialog);

  readonly modulo = signal<ModuloReporteDocumentos>(inject(ActivatedRoute).snapshot.data['modulo'] === 'cxc' ? 'cxc' : 'cxp');
  etiquetaTitular = computed(() => (this.modulo() === 'cxp' ? 'Proveedor' : 'Cliente'));

  desde = signal('');
  hasta = signal('');
  corte = signal('');
  estado = signal<EstadoReporteDocumentos>('TODOS');
  titular = signal<Titular | null>(null);
  descargando = signal<FormatoReporteDocumentos | null>(null);
  error = signal('');

  /** Mensaje de validación de las fechas; vacío si se puede descargar. */
  problema = computed(() => {
    const d = this.desde();
    const h = this.hasta();
    if (!d || !h) return 'Indique las fechas desde y hasta.';
    if (h < d) return 'La fecha hasta no puede ser anterior a la fecha desde.';
    // yyyy-MM-dd se compara como texto: el tope es la misma fecha del año siguiente.
    if (h > Number(d.slice(0, 4)) + 1 + d.slice(4)) return 'El rango máximo es de un año.';
    return '';
  });

  ngOnInit(): void {
    const hoy = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    const texto = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
    // Por defecto, el año en curso hasta hoy.
    this.desde.set(`${hoy.getFullYear()}-01-01`);
    this.hasta.set(texto);
  }

  buscarTitular(): void {
    const cxp = this.modulo() === 'cxp';
    this.dialog
      .open(TitularSelectorDialogComponent, {
        width: '1100px',
        maxWidth: '98vw',
        data: {
          rolCodigo: cxp ? ROL_PROVEEDOR : ROL_CLIENTE,
          rolNombre: cxp ? 'PROVEEDOR' : 'CLIENTE',
          titulo: `Buscar ${this.etiquetaTitular()}`,
        },
      })
      .afterClosed()
      .subscribe((t: Titular | null) => {
        if (t) this.titular.set(t);
      });
  }

  quitarTitular(evento: Event): void {
    evento.stopPropagation();
    this.titular.set(null);
  }

  textoTitular(): string {
    const t = this.titular();
    return t ? t.razonSocial || t.nombre || t.identificacion || `Titular ${t.codigo}` : '';
  }

  descargar(formato: FormatoReporteDocumentos): void {
    if (this.problema() || this.descargando()) return;
    const idEmpresa = empresaSesionCodigo() ?? this.appState.getEmpresa()?.codigo ?? null;
    if (!idEmpresa) {
      this.error.set('No se pudo determinar la empresa de la sesión.');
      return;
    }
    const desde = this.desde();
    const hasta = this.hasta();
    const nombre = `Documentos_${this.modulo().toUpperCase()}_${desde}_${hasta}.${formato === 'PDF' ? 'pdf' : 'xlsx'}`;
    this.error.set('');
    this.descargando.set(formato);
    this.servicio
      .descargar(this.modulo(), {
        idEmpresa,
        desde,
        hasta,
        idTitular: this.titular()?.codigo ?? null,
        estado: this.estado(),
        corte: this.corte() || null,
        formato,
        idUsuario: idUsuarioSesion(),
      })
      .subscribe({
        next: (archivo) => {
          this.descargando.set(null);
          const url = URL.createObjectURL(archivo);
          const enlace = document.createElement('a');
          enlace.href = url;
          enlace.download = nombre;
          enlace.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        error: (mensaje: string) => {
          this.descargando.set(null);
          this.error.set(mensaje);
        },
      });
  }
}
