import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, finalize } from 'rxjs';

import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { AplicaDocumento, DocumentoImpreso } from '../../../model/documento-impreso';
import { TipoAdjunto } from '../../../model/tipo-adjunto';
import { DocumentoImpresoService } from '../../../service/documento-impreso.service';
import { TipoAdjuntoService } from '../../../service/tipo-adjunto.service';
import { NOMBRES_APLICA, pesoAplica } from '../../../util/documentos-impresos';

const MODULO_POR_DEFECTO = 'crd';

/**
 * «Documentos por monto» (`CRD.DOIM`, REST `/doim`): qué reportes salen en el lote de impresión de la solicitud y del préstamo,
 * en qué orden, desde qué monto y si exigen su firmado cargado antes de aprobar (con el tipo de adjunto del firmado). Para sacar un
 * documento del lote basta con inactivarlo. Los 400 `PARAMETRO_INVALIDO` del backend se muestran con su mensaje, tal cual.
 */
@Component({
  selector: 'app-documentos-impresos',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  templateUrl: './documentos-impresos.component.html',
  styleUrl: './documentos-impresos.component.scss',
})
export class DocumentosImpresosComponent implements OnInit {
  private servicio = inject(DocumentoImpresoService);
  private tipoAdjuntoService = inject(TipoAdjuntoService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);

  readonly columnas = ['etiqueta', 'reporte', 'aplica', 'orden', 'monto', 'firmado', 'usuario', 'estado', 'acciones'];
  readonly opcionesAplica: { valor: AplicaDocumento; nombre: string }[] = (Object.keys(NOMBRES_APLICA) as AplicaDocumento[]).map((valor) => ({
    valor,
    nombre: NOMBRES_APLICA[valor],
  }));

  vista = signal<'lista' | 'edicion'>('lista');
  cargando = signal(false);
  ocupado = signal(false);
  error = signal<string | null>(null);

  filas = signal<DocumentoImpreso[]>([]);
  tiposAdjunto = signal<TipoAdjunto[]>([]);

  /** Por dónde sale (solicitud, préstamo, ambas) y por orden dentro del lote. */
  filasOrdenadas = computed(() =>
    [...this.filas()].sort(
      (a, b) => pesoAplica(a.aplica) - pesoAplica(b.aplica) || (a.orden ?? 0) - (b.orden ?? 0) || (a.codigo ?? 0) - (b.codigo ?? 0),
    ),
  );

  // ---- edición ----
  codigo: number | null = null;
  modulo = MODULO_POR_DEFECTO;
  nombreReporte = '';
  etiqueta = '';
  aplica: AplicaDocumento = 'P';
  orden: number | null = null;
  montoDesde: number | null = null;
  exigeFirmado = false;
  tipoElegido: TipoAdjunto | null = null;
  tipoTexto = signal('');
  llevaUsuario = true;
  activo = true;

  tiposFiltrados = computed(() => this.filtrarTipos(this.tipoTexto()));

  ngOnInit(): void {
    this.tipoAdjuntoService.getAll().subscribe({
      next: (t) => this.tiposAdjunto.set((t ?? []).filter((x) => x.estado == null || x.estado === 1)),
      error: () => this.tiposAdjunto.set([]),
    });
    this.cargarLista();
  }

  // ================= lista =================

  cargarLista(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.servicio
      .getAll()
      .pipe(finalize(() => this.cargando.set(false)))
      .subscribe({
        next: (filas) => this.filas.set(filas ?? []),
        error: (err) => this.error.set(mensajeDeError(err, 'No se pudieron cargar los documentos')),
      });
  }

  nombreAplica(aplica: string | null | undefined): string {
    return NOMBRES_APLICA[aplica as AplicaDocumento] ?? String(aplica ?? '—');
  }

  /** `montoDesde` vacío = el documento sale siempre. */
  textoMonto(monto: number | null | undefined): string {
    return monto == null ? 'Siempre' : `Desde ${monto.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  esSi(valor: number | boolean | null | undefined): boolean {
    return valor === 1 || valor === true;
  }

  esActivo(fila: DocumentoImpreso): boolean {
    return fila.estado === 1;
  }

  nombreTipoAdjunto(id: number | null | undefined): string {
    if (id == null) return '—';
    return this.tiposAdjunto().find((t) => t.codigo === id)?.nombre ?? `Tipo ${id}`;
  }

  // ================= edición =================

  nueva(): void {
    this.error.set(null);
    this.llenarFormulario(null);
    this.vista.set('edicion');
  }

  editar(fila: DocumentoImpreso): void {
    this.error.set(null);
    this.llenarFormulario(fila);
    this.vista.set('edicion');
  }

  volver(): void {
    this.vista.set('lista');
    this.cargarLista();
  }

  private llenarFormulario(f: DocumentoImpreso | null): void {
    this.codigo = f?.codigo ?? null;
    this.modulo = f?.modulo ?? MODULO_POR_DEFECTO;
    this.nombreReporte = f?.nombreReporte ?? '';
    this.etiqueta = f?.etiqueta ?? '';
    this.aplica = f?.aplica ?? 'P';
    this.orden = f?.orden ?? null;
    this.montoDesde = f?.montoDesde ?? null;
    this.exigeFirmado = this.esSi(f?.exigeFirmado);
    this.tipoElegido = f?.idTipoAdjunto != null ? (this.tiposAdjunto().find((t) => t.codigo === f.idTipoAdjunto) ?? null) : null;
    this.tipoTexto.set(this.tipoElegido ? this.etiquetaTipo(this.tipoElegido) : '');
    this.llevaUsuario = f ? this.esSi(f.llevaUsuario) : true;
    this.activo = f ? f.estado === 1 : true;
  }

  /** Lo mínimo para mandar al BE; el resto de las reglas (aplica, monto, firmado con tipo) las valida él y su mensaje se muestra. */
  get puedeGuardar(): boolean {
    return !this.ocupado() && this.nombreReporte.trim().length > 0 && this.etiqueta.trim().length > 0 && this.orden != null;
  }

  guardar(): void {
    if (!this.puedeGuardar) return;
    const cuerpo: DocumentoImpreso = {
      ...(this.codigo != null ? { codigo: this.codigo } : {}),
      modulo: this.modulo.trim() || MODULO_POR_DEFECTO,
      nombreReporte: this.nombreReporte.trim(),
      etiqueta: this.etiqueta.trim(),
      aplica: this.aplica,
      orden: this.orden as number,
      montoDesde: this.vacioANull(this.montoDesde),
      exigeFirmado: this.exigeFirmado ? 1 : 0,
      idTipoAdjunto: this.exigeFirmado ? (this.tipoElegido?.codigo ?? null) : null,
      llevaUsuario: this.llevaUsuario ? 1 : 0,
      estado: this.activo ? 1 : 0,
    };
    this.error.set(null);
    this.ocupado.set(true);
    (this.codigo != null ? this.servicio.update(cuerpo) : this.servicio.add(cuerpo))
      .pipe(finalize(() => this.ocupado.set(false)))
      .subscribe({
        next: () => {
          this.snackBar.open('Documento guardado correctamente', 'Cerrar', { duration: 3000 });
          this.volver();
        },
        error: (err) => this.avisar(err, 'No se pudo guardar el documento'),
      });
  }

  /** Activa o inactiva con el cuerpo completo de la fila: inactivo = el documento ya no sale en el lote. */
  alternarEstado(fila: DocumentoImpreso): void {
    const nuevo = this.esActivo(fila) ? 0 : 1;
    this.ejecutar(
      this.servicio.update({ ...fila, estado: nuevo }),
      nuevo === 1 ? 'Documento activado' : 'Documento inactivado',
      'No se pudo cambiar el estado del documento',
      () => this.cargarLista(),
    );
  }

  eliminar(fila: DocumentoImpreso): void {
    const id = fila.codigo;
    if (id == null) return;
    const data: ConfirmDialogData = {
      title: 'Eliminar documento',
      message: `Se va a borrar «${fila.etiqueta}» (${this.nombreAplica(fila.aplica)}). Para solo sacarlo del lote, inactívelo.`,
      confirmText: 'Eliminar',
      type: 'danger',
    };
    this.dialog
      .open(ConfirmDialogComponent, { data, width: '480px' })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.ejecutar(this.servicio.delete(id), 'Documento eliminado', 'No se pudo eliminar el documento', () => this.cargarLista());
      });
  }

  // ================= tipo de adjunto (combo con búsqueda por nombre y código alterno) =================

  etiquetaTipo(t: TipoAdjunto): string {
    return t.codigoAlterno ? `${t.nombre} (${t.codigoAlterno})` : t.nombre;
  }

  private filtrarTipos(texto: string): TipoAdjunto[] {
    const q = texto.trim().toLowerCase();
    const lista = this.tiposAdjunto();
    if (!q) return lista;
    return lista.filter((t) => (t.nombre ?? '').toLowerCase().includes(q) || (t.codigoAlterno ?? '').toLowerCase().includes(q));
  }

  alEscribirTipo(texto: string): void {
    this.tipoTexto.set(texto);
    this.tipoElegido = null;
  }

  alElegirTipo(t: TipoAdjunto | null): void {
    this.tipoElegido = t;
    this.tipoTexto.set(t ? this.etiquetaTipo(t) : '');
  }

  alCambiarExigeFirmado(): void {
    if (!this.exigeFirmado) this.alElegirTipo(null);
  }

  // ================= utilitarios =================

  private vacioANull(n: number | null): number | null {
    return n == null || (n as unknown) === '' ? null : n;
  }

  private ejecutar(llamada: Observable<unknown>, exito: string, falla: string, despues: () => void): void {
    this.ocupado.set(true);
    llamada.pipe(finalize(() => this.ocupado.set(false))).subscribe({
      next: () => {
        this.snackBar.open(exito, 'Cerrar', { duration: 3000 });
        despues();
      },
      error: (err) => this.avisar(err, falla),
    });
  }

  /** El mensaje del BE (p. ej. el 400 `PARAMETRO_INVALIDO`) se muestra tal cual, en la página y en el aviso. */
  private avisar(err: unknown, porDefecto: string): void {
    const mensaje = mensajeDeError(err, porDefecto);
    this.error.set(mensaje);
    this.snackBar.open(mensaje, 'Cerrar', { duration: 8000, panelClass: ['error-snackbar'] });
  }
}
