import { Component, ElementRef, OnInit, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatPaginator, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatSnackBar } from '@angular/material/snack-bar';

import { ContratoService } from '../../../service/contrato.service';
import { FirmaContratoService } from '../../../service/firma-contrato.service';
import { ParticipeService } from '../../../service/participe.service';
import { imprimirContratoPdf } from '../imprimir-contrato';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { FilialService } from '../../../service/filial.service';
import { ExportService } from '../../../../../shared/services/export.service';
import { FuncionesDatosService, TipoFormatoFechaBackend } from '../../../../../shared/services/funciones-datos.service';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { Contrato } from '../../../model/contrato';
import { Filial } from '../../../model/filial';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoDatosBusqueda as TipoDatos } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';

@Component({
  selector: 'app-contrato-consulta',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, MatTableModule, MatPaginatorModule, MatSortModule,
    MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, MatCardModule,
    MatTooltipModule, MatProgressSpinnerModule, MatDatepickerModule,
    MatSelectModule
  ],
  templateUrl: './contrato-consulta.component.html',
  styleUrls: ['./contrato-consulta.component.scss']
})
export class ContratoConsultaComponent implements OnInit {
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  @ViewChild(MatSort) sort!: MatSort;
  @ViewChild('fechaInicioInput', { read: ElementRef }) fechaInicioInputRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaFinInput', { read: ElementRef }) fechaFinInputRef!: ElementRef<HTMLInputElement>;
  private _rawFechaInicio = '';
  private _rawFechaFin = '';

  loading = signal<boolean>(false);
  error = signal<string>('');
  busquedaRealizada = signal<boolean>(false);
  filialesOptions = signal<Filial[]>([]);
  allContratos: Contrato[] = [];
  dataSource = new MatTableDataSource<Contrato>([]);
  /** Contrato cuyo PDF se está generando (deshabilita su botón). */
  imprimiendo = signal<number | null>(null);
  displayedColumns = ['codigo', 'codigoEntidad', 'identificacion', 'nombre', 'fechaInicio', 'filial', 'porcentajeIndividual', 'porcentajeJubilacion', 'estado', 'acciones'];

  filtrosPrincipalesExpandidos = true;

  filtrosForm = new FormGroup({
    codigo: new FormControl<number | null>(null),
    codigoEntidad: new FormControl<number | null>(null),
    /** Participe.codigoAlterno (PRTCCDAL), la etiqueta «Código Petro». */
    codigoPetro: new FormControl<number | null>(null),
    /** Entidad.numeroIdentificacion (LIKE). */
    identificacion: new FormControl<string | null>(null),
    /** Entidad.razonSocial o nombreComercial (LIKE). */
    nombre: new FormControl<string | null>(null),
    filial: new FormControl<number | null>(null),
    fechaInicio: new FormControl<Date | null>(null),
    fechaFin: new FormControl<Date | null>(null)
  });

  constructor(
    private contratoService: ContratoService,
    private filialService: FilialService,
    private exportService: ExportService,
    private funcionesDatos: FuncionesDatosService,
    private router: Router,
    private snackBar: MatSnackBar,
    private permisosService: PermisosService,
    private participeService: ParticipeService,
    private firmaContratoService: FirmaContratoService,
  ) {}

  ngOnInit(): void {
    this.dataSource = new MatTableDataSource<Contrato>([]);
    // Los campos de la entidad están anidados: matSort necesita decir cómo leerlos.
    this.dataSource.sortingDataAccessor = (c: Contrato, columna: string): string | number => {
      switch (columna) {
        case 'codigoEntidad': return c.entidad?.codigo ?? 0;
        case 'identificacion': return c.entidad?.numeroIdentificacion ?? '';
        case 'nombre': return (c.entidad?.razonSocial || c.entidad?.nombreComercial || '').toLowerCase();
        case 'filial': return (c.filial?.nombre ?? '').toLowerCase();
        case 'porcentajeIndividual': return c.porcentajeAporteIndividual ?? 0;
        case 'porcentajeJubilacion': return c.porcentajeAporteJubilacion ?? 0;
        case 'fechaInicio': return c.fechaInicio ? new Date(c.fechaInicio).getTime() : 0;
        default: return ((c as any)[columna] ?? '') as string | number;
      }
    };
    this.cargarFiliales();
  }

  cargarFiliales(): void {
    this.filialService.getAll().subscribe({
      next: (data) => this.filialesOptions.set(data || []),
      error: (err) => console.error('Error al cargar filiales:', err)
    });
  }

  cargarDatos(): void {
    this.loading.set(true);
    this.error.set('');

    this.entidadesPorCodigoPetro().subscribe({
      next: (entidades) => this.consultarContratos(entidades),
      error: () => {
        this.error.set('Error al buscar por Código Petro');
        this.loading.set(false);
        this.busquedaRealizada.set(true);
      },
    });
  }

  /**
   * Contrato no llega a Participe: el Código Petro (Participe.codigoAlterno) se resuelve primero a las entidades de
   * esos partícipes y luego se filtran los contratos por entidad. `null` = no se filtró por Código Petro;
   * lista vacía = ningún partícipe con ese código (o ninguno que coincida con el código de entidad ya digitado).
   */
  private entidadesPorCodigoPetro(): Observable<number[] | null> {
    const { codigoPetro, codigoEntidad } = this.filtrosForm.value;
    if (!codigoPetro) return of(null);
    const db = new DatosBusqueda();
    db.asignaUnCampoSinTrunc(TipoDatos.LONG, 'codigoAlterno', String(codigoPetro), TipoComandosBusqueda.IGUAL);
    return this.participeService.selectByCriteria([db]).pipe(
      // El BE responde «no devolvió ningún registro» como error cuando no hay filas: es lista vacía.
      catchError(() => of([])),
      map((participes) => {
        const codigos = (participes ?? []).map((p) => p.entidad?.codigo).filter((c): c is number => c != null);
        const unicos = Array.from(new Set(codigos));
        return codigoEntidad ? unicos.filter((c) => c === Number(codigoEntidad)) : unicos;
      })
    );
  }

  private consultarContratos(entidadesPetro: number[] | null): void {
    // Una consulta por entidad (un código Petro casi siempre es de una sola); sin Código Petro, una sola consulta.
    const consultas: Observable<Contrato[]>[] =
      entidadesPetro === null
        ? [this.consultaContratos(this.buildCriterios())]
        : entidadesPetro.slice(0, 20).map((codigo) => this.consultaContratos(this.buildCriterios(codigo)));
    const todo$ = consultas.length ? forkJoin(consultas).pipe(map((listas) => listas.flat())) : of([] as Contrato[]);

    todo$.subscribe({
      next: (data) => {
        this.allContratos = (data || []).map(contrato => ({
          ...contrato,
          fechaInicio: this.convertirFecha(contrato.fechaInicio) as Date,
          fechaTerminacion: this.convertirFecha(contrato.fechaTerminacion) as Date,
          fechaAprobacion: this.convertirFecha(contrato.fechaAprobacion) as Date,
          fechaReporte: this.convertirFecha(contrato.fechaReporte) as Date,
          fechaRegistro: this.convertirFecha(contrato.fechaRegistro) as Date
        }));
        this.dataSource.data = this.allContratos;
        this.dataSource.paginator = this.paginator;
        this.dataSource.sort = this.sort;
        this.loading.set(false);
        this.busquedaRealizada.set(true);
      },
      error: (err) => {
        console.error('Error al cargar contratos:', err);
        this.error.set('Error al cargar datos');
        this.loading.set(false);
        this.busquedaRealizada.set(true);
      }
    });
  }

  private consultaContratos(criterios: DatosBusqueda[]): Observable<Contrato[]> {
    return this.contratoService.selectByCriteria(criterios).pipe(map((lista) => lista ?? []));
  }

  /** Imprime el contrato (mismo flujo que la tarjeta de firma: pestaña en el clic, descarga si se bloquea). */
  imprimirContrato(contrato: Contrato): void {
    imprimirContratoPdf(this.firmaContratoService, this.snackBar, contrato.codigo, (ocupado) =>
      this.imprimiendo.set(ocupado ? contrato.codigo : null)
    );
  }

  private convertirFecha(fecha: any): Date | null {
    if (!fecha) return null;
    if (Array.isArray(fecha)) {
      const [year, month, day, hour = 0, minute = 0, second = 0, nanoseconds = 0] = fecha;
      const ms = Math.floor(nanoseconds / 1000000);
      return new Date(year, month - 1, day, hour, minute, second, ms);
    }
    if (fecha instanceof Date) return fecha;
    if (typeof fecha === 'string' || typeof fecha === 'number') {
      return new Date(fecha);
    }
    return null;
  }

  /** @param entidadForzada código de entidad que sale de resolver el Código Petro (reemplaza al «Código Entidad» digitado). */
  private buildCriterios(entidadForzada?: number): DatosBusqueda[] {
    const criterios: DatosBusqueda[] = [];
    const { codigo, codigoEntidad: codigoEntidadForm, identificacion, nombre, filial, fechaInicio, fechaFin } = this.filtrosForm.value;
    const codigoEntidad = entidadForzada ?? codigoEntidadForm;

    if (codigo) {
      const db = new DatosBusqueda();
      db.asignaUnCampoSinTrunc(
        TipoDatos.LONG,
        'codigo',
        codigo.toString(),
        TipoComandosBusqueda.IGUAL
      );
      criterios.push(db);
    }

    if (codigoEntidad) {
      const db = new DatosBusqueda();
      db.asignaUnCampoSinTrunc(
        TipoDatos.LONG,
        'entidad.codigo',
        codigoEntidad.toString(),
        TipoComandosBusqueda.IGUAL
      );
      criterios.push(db);
    }

    // Cédula/RUC: Contrato.entidad.numeroIdentificacion (JPQL b.entidad.numeroIdentificacion LIKE).
    const ident = (identificacion ?? '').trim();
    if (ident) {
      const db = new DatosBusqueda();
      db.asignaValorConCampoPadre(TipoDatos.STRING, 'entidad', 'numeroIdentificacion', ident, TipoComandosBusqueda.LIKE);
      criterios.push(db);
    }

    // Nombre: (entidad.razonSocial LIKE x OR entidad.nombreComercial LIKE x), entre paréntesis para no mezclarse con los AND.
    const nom = (nombre ?? '').trim();
    if (nom) {
      const abre = new DatosBusqueda();
      abre.usaParentesis(TipoComandosBusqueda.ABRE_PARENTESIS);
      criterios.push(abre);

      const porRazon = new DatosBusqueda();
      porRazon.asignaValorConCampoPadre(TipoDatos.STRING, 'entidad', 'razonSocial', nom, TipoComandosBusqueda.LIKE);
      criterios.push(porRazon);

      const porComercial = new DatosBusqueda();
      porComercial.asignaValorConCampoPadre(TipoDatos.STRING, 'entidad', 'nombreComercial', nom, TipoComandosBusqueda.LIKE);
      porComercial.setTipoOperadorLogico(TipoComandosBusqueda.OR);
      criterios.push(porComercial);

      const cierra = new DatosBusqueda();
      cierra.usaParentesis(TipoComandosBusqueda.CIERRA_PARENTESIS);
      criterios.push(cierra);
    }

    if (filial) {
      const db = new DatosBusqueda();
      db.asignaValorConCampoPadre(
        TipoDatos.LONG,
        'filial',
        'codigo',
        filial.toString(),
        TipoComandosBusqueda.IGUAL
      );
      criterios.push(db);
    }

    // Manejo de rango de fechas
    if (fechaInicio && fechaFin) {
      const fechaInicioFormateada = this.funcionesDatos.formatearFechaParaBackend(
        fechaInicio,
        TipoFormatoFechaBackend.SOLO_FECHA
      );
      const fechaFinFormateada = this.funcionesDatos.formatearFechaParaBackend(
        fechaFin,
        TipoFormatoFechaBackend.SOLO_FECHA
      );

      if (fechaInicioFormateada && fechaFinFormateada) {
        const db = new DatosBusqueda();
        db.asignaUnCampoConBetween(
          'fechaInicio',
          TipoDatos.DATE,
          fechaInicioFormateada,
          TipoComandosBusqueda.BETWEEN,
          fechaFinFormateada
        );
        criterios.push(db);
      }
    } else if (fechaInicio) {
      const fechaInicioFormateada = this.funcionesDatos.formatearFechaParaBackend(
        fechaInicio,
        TipoFormatoFechaBackend.SOLO_FECHA
      );

      if (fechaInicioFormateada) {
        const db = new DatosBusqueda();
        db.asignaUnCampoSinTrunc(
          TipoDatos.DATE,
          'fechaInicio',
          fechaInicioFormateada,
          TipoComandosBusqueda.MAYOR_IGUAL
        );
        criterios.push(db);
      }
    } else if (fechaFin) {
      const fechaFinFormateada = this.funcionesDatos.formatearFechaParaBackend(
        fechaFin,
        TipoFormatoFechaBackend.SOLO_FECHA
      );

      if (fechaFinFormateada) {
        const db = new DatosBusqueda();
        db.asignaUnCampoSinTrunc(
          TipoDatos.DATE,
          'fechaInicio',
          fechaFinFormateada,
          TipoComandosBusqueda.MENOR_IGUAL
        );
        criterios.push(db);
      }
    }

    return criterios;
  }

  capturarFechaInicioRaw(event: Event): void {
    this._rawFechaInicio = (event.target as HTMLInputElement).value;
  }

  syncFechaInicioFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFechaInicio || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechaInicio = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatos.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.filtrosForm.get('fechaInicio')?.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaInicioInputRef?.nativeElement) this.fechaInicioInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFechaInicioPickerChange(date: Date | null | undefined): void {
    this.filtrosForm.get('fechaInicio')?.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatos.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.fechaInicioInputRef?.nativeElement) this.fechaInicioInputRef.nativeElement.value = formatted;
    });
  }

  capturarFechaFinRaw(event: Event): void {
    this._rawFechaFin = (event.target as HTMLInputElement).value;
  }

  syncFechaFinFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFechaFin || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechaFin = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatos.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.filtrosForm.get('fechaFin')?.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaFinInputRef?.nativeElement) this.fechaFinInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFechaFinPickerChange(date: Date | null | undefined): void {
    this.filtrosForm.get('fechaFin')?.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatos.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.fechaFinInputRef?.nativeElement) this.fechaFinInputRef.nativeElement.value = formatted;
    });
  }

  aplicarFiltros(): void { this.cargarDatos(); }
  limpiarFiltros(): void {
    this.filtrosForm.reset();
    this.allContratos = [];
    this.dataSource.data = [];
    this.busquedaRealizada.set(false);
  }

  toggleFiltrosPrincipales(): void {
    this.filtrosPrincipalesExpandidos = !this.filtrosPrincipalesExpandidos;
  }

  exportarCSV(): void {
    const rows = this.dataSource.data.map(c => ({
      Código: c.codigo, 'Cód. Entidad': c.entidad.codigo, 'Cédula/RUC': c.entidad.numeroIdentificacion || '', Nombre: c.entidad.razonSocial || c.entidad.nombreComercial || '', 'Fecha Inicio': c.fechaInicio,
      'Fecha Fin': c.fechaTerminacion || 'N/A', Filial: c.filial?.nombre || 'N/A',
      '% Individual': c.porcentajeAporteIndividual || 0, '% Jubilación': c.porcentajeAporteJubilacion || 0,
      Estado: c.estado || 'Activo'
    }));
    const headers = ['Código', 'Cód. Entidad', 'Cédula/RUC', 'Nombre', 'Fecha Inicio', 'Fecha Fin', 'Filial', '% Individual', '% Jubilación', 'Estado'];
    const dataKeys = ['Código', 'Cód. Entidad', 'Cédula/RUC', 'Nombre', 'Fecha Inicio', 'Fecha Fin', 'Filial', '% Individual', '% Jubilación', 'Estado'];
    this.exportService.exportToCSV(rows, 'contratos', headers, dataKeys);
  }

  exportarPDF(): void {
    const rows = this.dataSource.data.map(c => ({
      codigo: c.codigo.toString(),
      entidad: c.entidad.codigo.toString(),
      cedula: c.entidad.numeroIdentificacion || '',
      nombre: c.entidad.razonSocial || c.entidad.nombreComercial || '',
      inicio: c.fechaInicio || '',
      filial: c.filial?.nombre || 'N/A',
      individual: (c.porcentajeAporteIndividual || 0).toString(),
      jubilacion: (c.porcentajeAporteJubilacion || 0).toString(),
      estado: c.estado || 'Activo'
    }));

    const headers = ['Código', 'Entidad', 'Cédula/RUC', 'Nombre', 'Inicio', 'Filial', '% Ind', '% Jub', 'Estado'];
    const dataKeys = ['codigo', 'entidad', 'cedula', 'nombre', 'inicio', 'filial', 'individual', 'jubilacion', 'estado'];

    this.exportService.exportToPDF(rows, 'contratos', 'Consulta de Contratos', headers, dataKeys);
  }

  editar(codigo: number): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_INGRESO,
      () => this.router.navigate(['/menucreditos/contrato-edit', codigo]),
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  nuevo(): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_INGRESO,
      () => this.router.navigate(['/menucreditos/contrato-edit']),
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }
}
