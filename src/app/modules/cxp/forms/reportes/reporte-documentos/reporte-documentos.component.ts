import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { ActivatedRoute } from '@angular/router';

import { TitularSelectorDialogComponent } from '../../../../../shared/components/titular-selector-dialog/titular-selector-dialog.component';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { idUsuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { Titular } from '../../../../tsr/model/titular';
import { ConsultaAgrupada, DocumentoConsulta, MOV_EN_TRAMITE, TotalesConsulta, agruparConsulta } from '../../../model/consulta-documentos';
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
 * (`modulo`). Consulta en pantalla o descarga el PDF o el Excel que arma el backend, con los mismos filtros.
 */
@Component({
  selector: 'app-reporte-documentos',
  standalone: true,
  imports: [FormsModule, MaterialFormModule, MatPaginatorModule],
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

  consultando = signal(false);
  resultado = signal<(ConsultaAgrupada & { totales: TotalesConsulta; cantidadDocumentos: number; corte: string; firma: string }) | null>(null);
  readonly enTramite = MOV_EN_TRAMITE;
  pagina = signal(0);
  porPagina = signal(100);
  abiertos = signal<ReadonlySet<string>>(new Set());

  /** La paginación es por documento; el encabezado del tercero se repite al comenzar cada página. */
  visibles = computed(() => {
    const desde = this.pagina() * this.porPagina();
    const lista = this.resultado()?.documentos.slice(desde, desde + this.porPagina()) ?? [];
    return lista.map((d, i) => ({
      d,
      nuevoTercero: i === 0 || lista[i - 1].tercero !== d.tercero,
      inicioAnexo: d.anexo && (i === 0 || lista[i - 1].tercero !== d.tercero || !lista[i - 1].anexo),
    }));
  });

  todosAbiertos = computed(() => {
    const abiertos = this.abiertos();
    const conMovimientos = this.visibles().filter((v) => v.d.movimientos.length);
    return conMovimientos.length > 0 && conMovimientos.every((v) => abiertos.has(v.d.clave));
  });

  private firmaFiltros = computed(() => JSON.stringify([this.desde(), this.hasta(), this.titular()?.codigo ?? null, this.estado(), this.corte()]));
  desactualizado = computed(() => !!this.resultado() && this.resultado()!.firma !== this.firmaFiltros());

  /** Mensaje de validación de las fechas; vacío si se puede descargar. */
  problema = computed(() => {
    const d = this.desde();
    const h = this.hasta();
    if (!d || !h) return 'Indique las fechas desde y hasta.';
    if (h < d) return 'La fecha hasta no puede ser anterior a la fecha desde.';
    // Mismo tope que el backend: menos de 366 días entre las dos fechas. Con un titular elegido no hay tope.
    if (!this.titular() && (Date.parse(h) - Date.parse(d)) / 86_400_000 >= 366) return 'El rango máximo es de un año.';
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

  consultar(): void {
    if (this.problema() || this.consultando()) return;
    const filtro = this.filtro();
    if (!filtro) return;
    const firma = this.firmaFiltros();
    this.error.set('');
    this.resultado.set(null);
    this.consultando.set(true);
    this.servicio.consultar(this.modulo(), filtro).subscribe({
      next: (r) => {
        this.consultando.set(false);
        this.pagina.set(0);
        this.abiertos.set(new Set());
        this.resultado.set({
          ...agruparConsulta(r.filas ?? []),
          totales: r.totales,
          cantidadDocumentos: r.documentos,
          // yyyy-MM-dd → dd/MM/yyyy sin pasar por Date (no se corre de día por zona horaria).
          corte: (r.corte ?? '').split('-').reverse().join('/'),
          firma,
        });
      },
      error: (mensaje: string) => {
        this.consultando.set(false);
        this.error.set(mensaje);
      },
    });
  }

  cambiarPagina(e: PageEvent): void {
    this.pagina.set(e.pageIndex);
    this.porPagina.set(e.pageSize);
  }

  alternar(d: DocumentoConsulta): void {
    if (!d.movimientos.length) return;
    const abiertos = new Set(this.abiertos());
    if (!abiertos.delete(d.clave)) abiertos.add(d.clave);
    this.abiertos.set(abiertos);
  }

  /** Abre o cierra los movimientos de la página visible. */
  alternarTodos(): void {
    const cerrar = this.todosAbiertos();
    const abiertos = new Set(this.abiertos());
    for (const { d } of this.visibles()) {
      if (cerrar) abiertos.delete(d.clave);
      else if (d.movimientos.length) abiertos.add(d.clave);
    }
    this.abiertos.set(abiertos);
  }

  private filtro() {
    const idEmpresa = empresaSesionCodigo() ?? this.appState.getEmpresa()?.codigo ?? null;
    if (!idEmpresa) {
      this.error.set('No se pudo determinar la empresa de la sesión.');
      return null;
    }
    return {
      idEmpresa,
      desde: this.desde(),
      hasta: this.hasta(),
      idTitular: this.titular()?.codigo ?? null,
      estado: this.estado(),
      corte: this.corte() || null,
      idUsuario: idUsuarioSesion(),
    };
  }

  descargar(formato: FormatoReporteDocumentos): void {
    if (this.problema() || this.descargando()) return;
    const filtro = this.filtro();
    if (!filtro) return;
    const { desde, hasta } = filtro;
    const nombre = `Documentos_${this.modulo().toUpperCase()}_${desde}_${hasta}.${formato === 'PDF' ? 'pdf' : 'xlsx'}`;
    this.error.set('');
    this.descargando.set(formato);
    this.servicio
      .descargar(this.modulo(), { ...filtro, formato })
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
