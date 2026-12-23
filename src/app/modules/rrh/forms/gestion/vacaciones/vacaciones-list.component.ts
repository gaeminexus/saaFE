import { CommonModule } from '@angular/common';
import { Component, computed, ElementRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { AbstractControl, UntypedFormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { PageEvent } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable } from 'rxjs';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { Empleado } from '../../../model/empleado';
import { SaldoVacaciones } from '../../../model/saldo-vacaciones';
import { SolicitudVacaciones } from '../../../model/solicitud-vacaciones';
import { EmpleadoService } from '../../../service/empleado.service';
import { SaldoVacacionesService } from '../../../service/saldo-vacaciones.service';
import { SolicitudVacacionesService } from '../../../service/solicitud-vacaciones.service';
import { criteriosPorEmpresa } from '../../parametrizacion/utiles-parametrizacion';
import { VacacionesAprobacionDialogComponent } from './vacaciones-aprobacion-dialog.component';
import { VacacionesFormComponent } from './vacaciones-form.component';
import { opcionesAviso } from '../../comunes/avisos';
import { InlineAutocompleteComponent } from '../../comunes/inline-autocomplete/inline-autocomplete.component';

@Component({
  selector: 'app-vacaciones-list',
  standalone: true,
  imports: [CommonModule, MaterialFormModule, InlineAutocompleteComponent],
  templateUrl: './vacaciones-list.component.html',
  styleUrls: ['./vacaciones-list.component.scss'],
})
export class VacacionesListComponent implements OnInit {
  titulo = signal<string>('Gestion · Vacaciones');
  columns = signal<string[]>([
    'codigo',
    'identificacion',
    'empleado',
    'fechaInicio',
    'fechaFin',
    'diasSolicitados',
    'estado',
    'fechaAprobacion',
    'aprobador',
    'fechaRegistro',
    'usuarioRegistro',
    'acciones',
  ]);

  loading = signal<boolean>(false);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private funcionesDatosS = inject(FuncionesDatosService);
  private appState = inject(AppStateService);
  private permisosService = inject(PermisosService);

  @ViewChild('desdeInput', { read: ElementRef }) desdeInputRef!: ElementRef<HTMLInputElement>;
  @ViewChild('hastaInput', { read: ElementRef }) hastaInputRef!: ElementRef<HTMLInputElement>;

  private _rawDesde = '';
  private _rawHasta = '';

  /** Colaborador elegido en el filtro (`empleado.codigo IGUAL`); `null` = todos. */
  filtroColaborador = signal<Empleado | null>(null);
  /** Empleados de la empresa para los dos selectores de colaborador (filtro y tarjeta de saldo). */
  empleados = signal<Empleado[]>([]);
  /** `TODOS` no agrega criterio. */
  filtroEstado = signal<string>('TODOS');
  /** Mes opcional (`yyyy-MM`): llena «Desde» y «Hasta» con su primer y último día. */
  filtroMes = signal<string>('');
  /** Periodo: trae las solicitudes cuyo rango (fechaDesde–fechaHasta) toca [Desde, Hasta]. */
  filtroDesdeControl = new UntypedFormControl(null);
  filtroHastaControl = new UntypedFormControl(null);
  filtroAnio = signal<string>('');
  filtroAprobador = signal<string>('');
  orderBy = signal<string>('fechaInicio');
  orderDir = signal<'ASC' | 'DESC'>('DESC');

  estadoOptions = [
    { value: 'TODOS', label: 'Todos' },
    { value: 'SOLICITADA', label: 'Solicitada' },
    { value: 'APROBADA', label: 'Aprobada' },
    { value: 'RECHAZADA', label: 'Rechazada' },
    { value: 'ANULADA', label: 'Anulada' },
  ];

  /**
   * Arrow functions, no métodos: `InlineAutocomplete` las invoca sin `this` (mismo motivo que en `vacaciones-form`).
   */
  readonly empleadoLabel = (value: Empleado | null): string => {
    if (!value) return '';
    const ident = this.formatIdentificacion(value.identificacion);
    const nombre = `${value.apellidos ?? ''} ${value.nombres ?? ''}`.replace(/\s+/g, ' ').trim();
    return `${ident} - ${nombre}`.trim();
  };
  readonly buscarPorEmpleado = (e: Empleado): string[] => [
    e.identificacion != null ? String(e.identificacion) : '',
    e.apellidos ?? '',
    e.nombres ?? '',
  ];

  allData = signal<SolicitudVacaciones[]>([]);
  pageSize = signal<number>(10);
  pageIndex = signal<number>(0);
  pagedData = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    const end = start + this.pageSize();
    return this.allData().slice(start, end);
  });
  totalItems = computed(() => this.allData().length);

  saldoEmpleado = signal<Empleado | null>(null);
  /** Total no caducado de GET /sldv/disponible/{id} — lo que realmente se puede solicitar. */
  saldoDisponibleTotal = signal<number>(0);
  /** Desglose por año (todas las filas de selectByCriteria), ascendente: se consume el más antiguo primero. */
  saldoData = signal<SaldoVacaciones[]>([]);
  saldoLoading = signal<boolean>(false);
  saldoError = signal<string>('');

  constructor(
    private solicitudService: SolicitudVacacionesService,
    private empleadoService: EmpleadoService,
    private saldoService: SaldoVacacionesService,
  ) {}

  ngOnInit(): void {
    this.cargarEmpleados();
    this.buscar();
  }

  /**
   * Todos los empleados de la empresa en una sola llamada, para que el selector filtre en el cliente por cédula, apellido o nombre
   * (`buscarPorEmpleado`), igual que `vacaciones-form`. A diferencia de ese formulario NO se limitan a los activos: un colaborador
   * que ya salió puede tener solicitudes que hay que poder encontrar.
   */
  private cargarEmpleados(): void {
    this.empleadoService.selectByCriteria(criteriosPorEmpresa('apellidos')).subscribe({
      next: (rows: Empleado[] | null) => this.empleados.set(this.extractRows(rows)),
      error: (err) => this.showError(this.extractError(err) || 'Error al cargar los colaboradores'),
    });
  }

  buscar(): void {
    const desde = this.toISODateOrEmpty(this.filtroDesdeControl.value);
    const hasta = this.toISODateOrEmpty(this.filtroHastaControl.value);
    if (desde && hasta && hasta < desde) {
      this.showError('La fecha «Hasta» no puede ser anterior a «Desde».');
      return;
    }

    this.loading.set(true);
    const criterios = this.buildCriteria();
    this.solicitudService.selectByCriteria(criterios).subscribe({
      next: (rows: SolicitudVacaciones[] | null) => {
        const items = this.extractRows(rows);
        this.allData.set(this.applyLocalSort(items));
        this.pageIndex.set(0);
        this.loading.set(false);
      },
      error: (err) => {
        this.showError(this.extractError(err) || 'Error al cargar solicitudes');
        this.loading.set(false);
      },
    });
  }

  limpiarFiltros(): void {
    this.filtroColaborador.set(null);
    this.filtroEstado.set('TODOS');
    this.filtroMes.set('');
    this.filtroDesdeControl.setValue(null, { emitEvent: false });
    this.filtroHastaControl.setValue(null, { emitEvent: false });
    setTimeout(() => {
      if (this.desdeInputRef?.nativeElement) this.desdeInputRef.nativeElement.value = '';
      if (this.hastaInputRef?.nativeElement) this.hastaInputRef.nativeElement.value = '';
    });
    this.filtroAnio.set('');
    this.filtroAprobador.set('');
    this.orderBy.set('fechaInicio');
    this.orderDir.set('DESC');
    this.buscar();
  }

  private crearHandlersFecha(
    getControl: () => AbstractControl | null,
    getRawHolder: () => string,
    setRawHolder: (v: string) => void,
    getInputRef: () => ElementRef<HTMLInputElement> | undefined,
  ) {
    const forzarTexto = (date: Date | null) => {
      const formatted = date ? this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
      setTimeout(() => {
        const ref = getInputRef();
        if (ref?.nativeElement) ref.nativeElement.value = formatted;
      });
    };
    return {
      capturar: (event: Event) => setRawHolder((event.target as HTMLInputElement).value),
      sync: (event: FocusEvent) => {
        const rawValue = (getRawHolder() || (event.target as HTMLInputElement)?.value || '').trim();
        setRawHolder('');
        if (!rawValue) return;
        const parts = rawValue.split('/');
        if (parts.length !== 3) return;
        const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
        if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
          const date = new Date(anio, mes, dia);
          if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
            getControl()?.setValue(date, { emitEvent: false });
            forzarTexto(date);
          }
        }
      },
      onPickerChange: (date: Date | null | undefined) => {
        const d = date || null;
        getControl()?.setValue(d, { emitEvent: false });
        forzarTexto(d);
      },
    };
  }

  private hDesde = this.crearHandlersFecha(
    () => this.filtroDesdeControl,
    () => this._rawDesde,
    (v) => (this._rawDesde = v),
    () => this.desdeInputRef,
  );
  capturarDesdeRaw(event: Event): void { this.hDesde.capturar(event); }
  syncDesdeFromRaw(event: FocusEvent): void { this.hDesde.sync(event); this.revisarMes(); }
  onDesdePickerChange(date: Date | null | undefined): void { this.hDesde.onPickerChange(date); this.revisarMes(); }

  private hHasta = this.crearHandlersFecha(
    () => this.filtroHastaControl,
    () => this._rawHasta,
    (v) => (this._rawHasta = v),
    () => this.hastaInputRef,
  );
  capturarHastaRaw(event: Event): void { this.hHasta.capturar(event); }
  syncHastaFromRaw(event: FocusEvent): void { this.hHasta.sync(event); this.revisarMes(); }
  onHastaPickerChange(date: Date | null | undefined): void { this.hHasta.onPickerChange(date); this.revisarMes(); }

  /** Primer y último día del mes `yyyy-MM`; `null` si el texto no es un mes válido. */
  private rangoDelMes(valor: string): [Date, Date] | null {
    const m = /^(\d{4})-(\d{2})$/.exec(valor ?? '');
    if (!m) return null;
    const anio = Number(m[1]);
    const mes = Number(m[2]);
    if (anio < 1900 || mes < 1 || mes > 12) return null;
    return [new Date(anio, mes - 1, 1), new Date(anio, mes, 0)];
  }

  /** Al elegir un mes se llenan «Desde» y «Hasta»; al vaciarlo se retiran las fechas que él había puesto. */
  onMesChange(valor: string | null): void {
    const anterior = this.rangoDelMes(this.filtroMes());
    const nuevo = valor ?? '';
    this.filtroMes.set(nuevo);
    const rango = this.rangoDelMes(nuevo);
    if (rango) {
      this.hDesde.onPickerChange(rango[0]);
      this.hHasta.onPickerChange(rango[1]);
    } else if (anterior) {
      const igual = (c: UntypedFormControl, d: Date) => this.toISODateOrEmpty(c.value) === this.toISODateOrEmpty(d);
      if (igual(this.filtroDesdeControl, anterior[0])) this.hDesde.onPickerChange(null);
      if (igual(this.filtroHastaControl, anterior[1])) this.hHasta.onPickerChange(null);
    }
  }

  /** Si el usuario cambia a mano «Desde» o «Hasta» y ya no coinciden con el mes elegido, el mes se suelta. */
  private revisarMes(): void {
    const rango = this.rangoDelMes(this.filtroMes());
    if (!rango) return;
    const coincide =
      this.toISODateOrEmpty(this.filtroDesdeControl.value) === this.toISODateOrEmpty(rango[0]) &&
      this.toISODateOrEmpty(this.filtroHastaControl.value) === this.toISODateOrEmpty(rango[1]);
    if (!coincide) this.filtroMes.set('');
  }

  onNuevo(): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.RRH_FORMULARIO_DE_VACACIONES,
      () => {
        const dialogRef = this.dialog.open(VacacionesFormComponent, {
          width: '900px',
          disableClose: true,
          data: { mode: 'new', item: null },
        });

        dialogRef.afterClosed().subscribe((saved) => {
          if (saved) this.buscar();
        });
      },
      (mensaje) => this.showError(mensaje.toUpperCase()),
    );
  }

  onVer(row: SolicitudVacaciones): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.RRH_FORMULARIO_DE_VACACIONES,
      () => this.dialog.open(VacacionesFormComponent, {
        width: '900px',
        disableClose: true,
        data: { mode: 'view', item: row },
      }),
      (mensaje) => this.showError(mensaje.toUpperCase()),
    );
  }

  onEditar(row: SolicitudVacaciones): void {
    if (!this.isPendiente(row?.estado)) {
      this.showError('Solo se puede editar solicitudes pendientes');
      return;
    }

    this.permisosService.ejecutarSiPermitido(
      Permisos.RRH_FORMULARIO_DE_VACACIONES,
      () => {
        const dialogRef = this.dialog.open(VacacionesFormComponent, {
          width: '900px',
          disableClose: true,
          data: { mode: 'edit', item: row },
        });

        dialogRef.afterClosed().subscribe((saved) => {
          if (saved) this.buscar();
        });
      },
      (mensaje) => this.showError(mensaje.toUpperCase()),
    );
  }

  onAprobar(row: SolicitudVacaciones): void {
    if (!this.isPendiente(row?.estado)) {
      this.showError('Solo se puede aprobar solicitudes pendientes');
      return;
    }

    this.openAprobacionDialog('approve', row);
  }

  onRechazar(row: SolicitudVacaciones): void {
    if (!this.isPendiente(row?.estado)) {
      this.showError('Solo se puede rechazar solicitudes pendientes');
      return;
    }

    this.openAprobacionDialog('reject', row);
  }

  onCancelar(row: SolicitudVacaciones): void {
    if (!this.canCancelar(row?.estado)) {
      this.showError('Solo se puede cancelar solicitudes pendientes o aprobadas');
      return;
    }

    this.openAprobacionDialog('cancel', row);
  }

  onPageChange(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
  }

  estadoLabel(value?: string | null): string {
    const normalized = (value ?? '').toString().toUpperCase();
    if (normalized === 'SOLICITADA') return 'Solicitada';
    if (normalized === 'APROBADA') return 'Aprobada';
    if (normalized === 'RECHAZADA') return 'Rechazada';
    if (normalized === 'ANULADA') return 'Anulada';
    return normalized;
  }

  fechaAprobacionLabel(row: SolicitudVacaciones): string {
    const value = (row as any)?.fechaAprobacion as string | Date | null | undefined;
    if (!value) return '-';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }

  empleadoNombre(row: SolicitudVacaciones): string {
    const apellidos = row?.empleado?.apellidos ?? '';
    const nombres = row?.empleado?.nombres ?? '';
    return `${apellidos} ${nombres}`.replace(/\s+/g, ' ').trim();
  }

  saldoEmpleadoLabel(value: Empleado | null): string {
    if (!value) return '-';
    const apellidos = value?.apellidos ?? '';
    const nombres = value?.nombres ?? '';
    return `${apellidos} ${nombres}`.replace(/\s+/g, ' ').trim();
  }

  formatIdentificacion(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const candidate = obj['codigo'] ?? obj['nombre'] ?? obj['valor'] ?? obj['descripcion'];
      if (candidate !== undefined && candidate !== null) return String(candidate);
    }
    return String(value);
  }

  /** Se eligió (o se quitó) el colaborador de la tarjeta de saldo: con uno elegido se carga su saldo, sin él se limpia la tarjeta. */
  onSaldoEmpleadoChange(empleado: Empleado | null): void {
    this.saldoEmpleado.set(empleado);
    this.saldoError.set('');
    if (empleado?.codigo) {
      this.loadSaldo(empleado.codigo);
      return;
    }
    this.saldoData.set([]);
    this.saldoDisponibleTotal.set(0);
  }

  /** Total disponible (todos los años no caducados, FIFO) + desglose por año ascendente. */
  private loadSaldo(empleadoCodigo: number): void {
    this.saldoLoading.set(true);

    this.saldoService.disponible(empleadoCodigo).subscribe({
      next: (disponible) => this.saldoDisponibleTotal.set(this.toNumeroSeguro(disponible)),
      error: () => this.saldoDisponibleTotal.set(0),
    });

    const criterios: DatosBusqueda[] = [];

    const dbEmpleado = new DatosBusqueda();
    dbEmpleado.asignaValorConCampoPadre(
      TipoDatosBusqueda.LONG,
      'empleado',
      'codigo',
      String(empleadoCodigo),
      TipoComandosBusqueda.IGUAL,
    );
    criterios.push(dbEmpleado);

    const order = new DatosBusqueda();
    order.orderBy('anio');
    order.setTipoOrden(DatosBusqueda.ORDER_ASC);
    criterios.push(order);

    this.saldoService.selectByCriteria(criterios).subscribe({
      next: (rows: SaldoVacaciones[] | null) => {
        const items = this.extractRows(rows)
          .slice()
          .sort((a, b) => Number(a.anio) - Number(b.anio));
        this.saldoData.set(items);
        this.saldoLoading.set(false);
      },
      error: (err) => {
        this.saldoError.set(this.extractError(err) || 'Error al cargar saldo');
        this.saldoData.set([]);
        this.saldoLoading.set(false);
      },
    });
  }

  /** GET /sldv/disponible/{id} puede volver como número crudo o envuelto en un objeto. */
  private toNumeroSeguro(value: unknown): number {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const candidato = obj['disponible'] ?? obj['total'] ?? obj['dias'] ?? obj['value'];
      if (candidato !== undefined) return Number(candidato) || 0;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  private openAprobacionDialog(
    action: 'approve' | 'reject' | 'cancel',
    row: SolicitudVacaciones,
  ): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.RRH_APROBACION_DE_VACACIONES,
      () => {
        const dialogRef = this.dialog.open(VacacionesAprobacionDialogComponent, {
          width: '520px',
          disableClose: true,
          data: { action, item: row },
        });

        dialogRef.afterClosed().subscribe((result) => {
          if (!result) return;
          this.actualizarEstado(row, result.action, result.observacion ?? null);
        });
      },
      (mensaje) => this.showError(mensaje.toUpperCase()),
    );
  }

  /**
   * Aprobar/rechazar/anular una solicitud pasa por los endpoints de proceso de `slct`
   * (`SolicitudVacacionesService` de saaBE) — nunca por el `PUT` plano de `update()`. Ese `PUT`
   * sólo reescribe el registro tal cual llega: no valida saldo, no lo consume, y no genera la
   * novedad de "Vacaciones pagadas" que el rol convierte en renglón. Con `update()` una solicitud
   * podía quedar APROBADA sin haber pasado nunca por esas validaciones (defecto en producción
   * 2026-09-08: seis solicitudes de agosto, ninguna con saldo consumido ni novedad generada).
   *
   * `anularAprobacion` acepta tanto SOLICITADA como APROBADA (confirmado con el backend,
   * 2026-09-08) — una SOLICITADA no tiene saldo ni novedad que revertir, pero el endpoint la
   * pasa a ANULADA igual, con el mismo contrato `{idUsuario, motivo}`. No queda ningún caso que
   * necesite el `update()` plano para cambiar de estado.
   */
  private actualizarEstado(
    row: SolicitudVacaciones,
    action: 'approve' | 'reject' | 'cancel',
    observacion: string | null,
  ): void {
    const idUsuario = this.appState.getIdUsuarioObligatorio();
    const motivo = observacion ?? undefined;

    this.loading.set(true);

    const llamada: Observable<SolicitudVacaciones | null> =
      action === 'approve'
        ? this.solicitudService.aprobar(row.codigo, { idUsuario, observacion: motivo })
        : action === 'reject'
          ? this.solicitudService.rechazar(row.codigo, { idUsuario, motivo })
          : this.solicitudService.anularAprobacion(row.codigo, { idUsuario, motivo });

    llamada.subscribe({
      next: () => {
        this.showSuccess('Solicitud actualizada');
        this.buscar();
      },
      error: (err) => {
        // El mensaje del backend trae la instrucción real (p.ej. "El periodo de nomina 8/2026 no
        // esta abierto..."): se muestra tal cual, nunca un genérico — showError ya usa
        // duracionError() para que no desaparezca antes de leerse.
        this.showError(this.extractError(err) || 'No se pudo actualizar');
        this.loading.set(false);
      },
    });
  }

  private buildCriteria(): DatosBusqueda[] {
    const criterios: DatosBusqueda[] = [];

    // Colaborador elegido en el selector: `empleado.codigo IGUAL`. Vacío = todos los colaboradores.
    const colaborador = this.filtroColaborador();
    if (colaborador?.codigo) {
      const db = new DatosBusqueda();
      db.asignaValorConCampoPadre(
        TipoDatosBusqueda.LONG,
        'empleado',
        'codigo',
        String(colaborador.codigo),
        TipoComandosBusqueda.IGUAL,
      );
      criterios.push(db);
    }

    // «Todos» no agrega criterio.
    const estado = this.filtroEstado();
    if (estado && estado !== 'TODOS') {
      const db = new DatosBusqueda();
      db.asignaUnCampoSinTrunc(
        TipoDatosBusqueda.STRING,
        'estado',
        estado,
        TipoComandosBusqueda.IGUAL,
      );
      criterios.push(db);
    }

    const aprobador = this.normalizeText(this.filtroAprobador());
    if (aprobador) {
      const db = new DatosBusqueda();
      db.asignaUnCampoSinTrunc(
        TipoDatosBusqueda.STRING,
        'usuarioAprobacion',
        aprobador,
        TipoComandosBusqueda.LIKE,
      );
      criterios.push(db);
    }

    // Periodo: las solicitudes cuyo rango TOCA [desde, hasta] (una del 28-nov al 3-dic sale en diciembre).
    // Con los dos: fechaDesde <= hasta Y fechaHasta >= desde; con uno solo, la mitad que corresponda.
    const desde = this.toISODateOrEmpty(this.filtroDesdeControl.value);
    const hasta = this.toISODateOrEmpty(this.filtroHastaControl.value);
    if (desde) {
      const db = new DatosBusqueda();
      db.asignaUnCampoSinTrunc(TipoDatosBusqueda.DATE, 'fechaHasta', desde, TipoComandosBusqueda.MAYOR_IGUAL);
      criterios.push(db);
    }
    if (hasta) {
      const db = new DatosBusqueda();
      db.asignaUnCampoSinTrunc(TipoDatosBusqueda.DATE, 'fechaDesde', hasta, TipoComandosBusqueda.MENOR_IGUAL);
      criterios.push(db);
    }

    const anio = Number(this.filtroAnio());
    if (Number.isFinite(anio) && anio > 1900) {
      const from = `${anio}-01-01`;
      const to = `${anio}-12-31`;
      const db = new DatosBusqueda();
      db.asignaUnCampoConBetween(
        'fechaDesde',
        TipoDatosBusqueda.DATE,
        from,
        TipoComandosBusqueda.BETWEEN,
        to,
      );
      criterios.push(db);
    }

    const order = new DatosBusqueda();
    order.orderBy(this.getOrderField(this.orderBy()));
    order.setTipoOrden(
      this.orderDir() === 'ASC' ? DatosBusqueda.ORDER_ASC : DatosBusqueda.ORDER_DESC,
    );
    criterios.push(order);

    return criterios;
  }

  private toISODateOrEmpty(date: Date | null): string {
    if (!date) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private applyLocalSort(rows: SolicitudVacaciones[]): SolicitudVacaciones[] {
    const orderBy = this.orderBy();
    const dir = this.orderDir() === 'ASC' ? 1 : -1;
    const sorted = [...rows];
    sorted.sort((a, b) => {
      const left = this.getSortValue(a, orderBy);
      const right = this.getSortValue(b, orderBy);
      if (left < right) return -1 * dir;
      if (left > right) return 1 * dir;
      return 0;
    });
    return sorted;
  }

  private getSortValue(row: SolicitudVacaciones, field: string): string | number {
    switch (field) {
      case 'codigo':
        return row?.codigo ?? 0;
      case 'identificacion':
        return this.normalizeText(this.formatIdentificacion(row?.empleado?.identificacion));
      case 'empleado':
        return this.normalizeText(this.empleadoNombre(row));
      case 'fechaInicio':
        return this.toDateValue(row?.fechaDesde);
      case 'fechaFin':
        return this.toDateValue(row?.fechaHasta);
      case 'diasSolicitados':
        return row?.diasSolicitados ?? 0;
      case 'estado':
        return this.normalizeText(String(row?.estado ?? ''));
      case 'fechaAprobacion':
        return this.toDateValue((row as any)?.fechaAprobacion);
      case 'aprobador':
        return this.normalizeText(String(row?.usuarioAprobacion ?? ''));
      case 'fechaRegistro':
        return this.toDateValue(row?.fechaRegistro);
      case 'usuarioRegistro':
        return this.normalizeText(String(row?.usuarioRegistro ?? ''));
      default:
        return row?.codigo ?? 0;
    }
  }

  private toDateValue(value: string | Date | null | undefined): number {
    if (!value) return 0;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return 0;
    return date.getTime();
  }

  private getOrderField(value: string): string {
    switch (value) {
      case 'fechaInicio':
        return 'fechaDesde';
      case 'fechaFin':
        return 'fechaHasta';
      case 'aprobador':
        return 'usuarioAprobacion';
      default:
        return value;
    }
  }

  /** Editar, aprobar y rechazar solo aplican a una solicitud SOLICITADA (las mismas reglas de `onEditar`/`onAprobar`/`onRechazar`). */
  isPendiente(value?: string | null): boolean {
    return (value ?? '').toString().toUpperCase() === 'SOLICITADA';
  }

  /** Cancelar/anular aplica a una SOLICITADA o a una APROBADA. */
  canCancelar(value?: string | null): boolean {
    const normalized = (value ?? '').toString().toUpperCase();
    return normalized === 'SOLICITADA' || normalized === 'APROBADA';
  }

  esAprobada(value?: string | null): boolean {
    return (value ?? '').toString().toUpperCase() === 'APROBADA';
  }

  private normalizeText(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  }

  private extractRows<T>(rows: T[] | null): T[] {
    if (Array.isArray(rows)) return rows;
    if (!rows) return [];
    const wrapped = rows as unknown as { data?: T[]; rows?: T[]; contenido?: T[] };
    if (Array.isArray(wrapped.data)) return wrapped.data;
    if (Array.isArray(wrapped.rows)) return wrapped.rows;
    if (Array.isArray(wrapped.contenido)) return wrapped.contenido;
    return [];
  }

  private extractError(error: unknown): string {
    return mensajeDeError(error, '');
  }

  private showSuccess(message: string): void {
    this.snackBar.open(message, 'Cerrar', {
      ...opcionesAviso(false, message),
    });
  }

  private showError(message: string): void {
    this.snackBar.open(message, 'Cerrar', {
      ...opcionesAviso(true, message),
    });
  }
}
