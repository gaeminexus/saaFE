import { CommonModule } from '@angular/common';
import { Component, OnInit, ViewChild, signal, computed, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { mensajeDeError } from '../../../../shared/utils/mensaje-error.util';
import { UsuarioService } from '../../../../shared/services/usuario.service';
import { AppStateService } from '../../../../shared/services/app-state.service';
import { CierrePeriodoService } from '../../../cnt/service/cierre-periodo.service';
import { DatosBusqueda } from '../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoDatosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { TipoComandosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { EjecucionReporteService } from '../../service/ejecucion-reporte.service';
import { DetalleEjecucionReporteService } from '../../service/detalle-ejecucion-reporte.service';
import { CreditoG40Service } from '../../service/credito-g40.service';
import { ParticipeActivoG41Service } from '../../service/participe-activo-g41.service';
import { SaldoCuentaG42Service } from '../../service/saldo-cuenta-g42.service';
import { ParticipeCesanteG43Service } from '../../service/participe-cesante-g43.service';
import { ParticipeJubiladoG44Service } from '../../service/participe-jubilado-g44.service';
import { NuevoParticipeG45Service } from '../../service/nuevo-participe-g45.service';
import { NuevoPrestamoG46Service } from '../../service/nuevo-prestamo-g46.service';
import { NovacionG47Service } from '../../service/novacion-g47.service';
import { SaldoOperacionG48Service } from '../../service/saldo-operacion-g48.service';
import { CancelacionG49Service } from '../../service/cancelacion-g49.service';
import { GaranteG50Service } from '../../service/garante-g50.service';
import { GarantiaRealG51Service } from '../../service/garantia-real-g51.service';
import { DetalleEjecucionReporte } from '../../model/detalle-ejecucion-reporte';
import { EjecucionReporte } from '../../model/ejecucion-reporte';
import { ObservacionValidacionG } from '../../model/observacion-validacion-g';
import { ResultadoFaltantesG } from '../../model/resultado-faltantes-g';
import { MatDialog } from '@angular/material/dialog';
import { ConfirmDialogComponent } from '../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import { guardarArchivo } from '../../../../shared/services/descarga-reporte';
import { ArchivoReporte } from './archivo-reporte';
import { ProblemaFormatoG, chequearFormatoG, formatearValorTxt } from './formato-txt-g';
import { EstadoG, ReportesDelMesComponent } from './reportes-del-mes/reportes-del-mes.component';

@Component({
  selector: 'app-reportes-super-bancos',
  standalone: true,
  imports: [CommonModule, MaterialFormModule, ReportesDelMesComponent, RouterLink],
  templateUrl: './reportes-super-bancos.component.html',
  styleUrls: ['./reportes-super-bancos.component.scss'],
})
export class ReportesSuperBancosComponent implements OnInit {

  meses = [
    { valor: 1,  nombre: 'Enero' },
    { valor: 2,  nombre: 'Febrero' },
    { valor: 3,  nombre: 'Marzo' },
    { valor: 4,  nombre: 'Abril' },
    { valor: 5,  nombre: 'Mayo' },
    { valor: 6,  nombre: 'Junio' },
    { valor: 7,  nombre: 'Julio' },
    { valor: 8,  nombre: 'Agosto' },
    { valor: 9,  nombre: 'Septiembre' },
    { valor: 10, nombre: 'Octubre' },
    { valor: 11, nombre: 'Noviembre' },
    { valor: 12, nombre: 'Diciembre' },
  ];

  anios: number[] = [];
  mesSeleccionado  = signal<number>(6);
  anioSeleccionado = signal<number>(2025);

  /**
   * Período contable del mes elegido abierto (GET /prdo/estado). Los .txt de la Superintendencia solo se descargan con
   * el mes cerrado. `null` = consultando; si la consulta falla se deja en `true` (bloquear es lo seguro).
   */
  mesAbierto = signal<boolean | null>(null);
  readonly motivoMesAbierto = 'Se descarga cuando el período contable del mes esté cerrado.';
  private cierrePeriodoService = inject(CierrePeriodoService);
  private appState = inject(AppStateService);
  private turnoMes = 0;

  cargandoPeriodo = signal<boolean>(true);
  /** Período único habilitado: {mes, anio} */
  periodoPermitido = signal<{ mes: number; anio: number }>({ mes: 6, anio: 2025 });

  ejecutando      = signal<boolean>(false);
  cargandoDetalle = signal<boolean>(false);
  ejecucion       = signal<EjecucionReporte | null>(null);
  detalles        = signal<DetalleEjecucionReporte[]>([]);
  mensajeInfo     = signal<string>('');
  errorMsg        = signal<string>('');

  // Tabla inline del G seleccionado
  detalleSeleccionado = signal<DetalleEjecucionReporte | null>(null);
  cargandoRegistros   = signal<boolean>(false);
  errorRegistros      = signal<string>('');
  registrosG          = signal<any[]>([]);
  columnasG           = signal<string[]>([]);

  readonly estadoEjrcLabel: Partial<Record<number, string>> = {
    1: 'En proceso',
    2: 'Con novedades',
    3: 'Completo',
    4: 'Con errores de validación',
  };

  readonly estadoEjrdLabel: Partial<Record<number, string>> = {
    1: 'OK',
    2: 'Con novedades',
    3: 'Pendiente',
  };

  readonly estadoEjrdClass: Partial<Record<number, string>> = {
    1: 'estado-ok',
    2: 'estado-novedad',
    3: 'estado-pendiente',
  };

  readonly estadoEjrdIcon: Partial<Record<number, string>> = {
    1: 'check_circle',
    2: 'warning',
    3: 'schedule',
  };

  puedeReintentar    = computed(() => this.ejecucion()?.estado === 2);

  /**
   * L-3: observaciones de la validación previa (`/ejrc/validar`) de la ejecución cargada.
   * `validacion` distingue «sin observaciones» (ok + lista vacía) de «no se pudo validar» (fallo) y de
   * «aún no llega» (pendiente/cargando): solo el primero permite la descarga definitiva.
   */
  observaciones = signal<ObservacionValidacionG[]>([]);
  validacion    = signal<'pendiente' | 'cargando' | 'ok' | 'fallo'>('pendiente');
  /** Ejecución a la que pertenecen `observaciones` (descarta respuestas de una consulta anterior). */
  private validacionDe: number | null = null;

  /** ERROR primero, luego ADVERTENCIA; dentro de cada nivel, por estructura. */
  observacionesOrdenadas = computed(() => {
    const peso = (o: ObservacionValidacionG) => (o.nivel === 'ERROR' ? 0 : 1);
    return [...this.observaciones()].sort(
      (a, b) => peso(a) - peso(b) || a.estructura.localeCompare(b.estructura),
    );
  });

  /**
   * L-6: datos faltantes de la ficha de los partícipes (`/ejrc/faltantes`) de la ejecución cargada.
   * Mismo criterio que la validación: `fallo` es «no disponible», nunca «sin faltantes».
   */
  faltantes      = signal<ResultadoFaltantesG | null>(null);
  faltantesEstado = signal<'pendiente' | 'cargando' | 'ok' | 'fallo'>('pendiente');
  private faltantesDe: number | null = null;

  /** «Faltan N datos de M partícipes» cuando la lista trae algo; vacío si no. */
  textoFaltantes = computed(() => {
    const f = this.faltantes();
    if (this.faltantesEstado() !== 'ok' || !f || !(f.totalCampos > 0)) return '';
    return `Faltan ${f.totalCampos} datos de ${f.totalParticipes} partícipes`;
  });

  /**
   * N-11 (e): problemas de formato hallados al armar los .txt, por estructura. Se llena en `construirTxtG`
   * (al descargar), no al consultar. Solo AVISA: no cambia el nombre ni el contenido del archivo.
   */
  problemasFormato = signal<Record<string, ProblemaFormatoG[]>>({});
  /** Tope de filas que se muestran por estructura (el total se informa aparte). */
  readonly topeProblemasPorEstructura = 50;
  problemasFormatoVista = computed(() =>
    Object.entries(this.problemasFormato())
      .filter(([, lista]) => lista.length > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([estructura, lista]) => ({
        estructura,
        total: lista.length,
        mostrados: lista.slice(0, this.topeProblemasPorEstructura),
      })),
  );

  private erroresValidacion = computed(() => this.observaciones().filter((o) => o.nivel === 'ERROR'));
  descargandoTodos    = signal<boolean>(false);

  /** C36: sección "Todos los reportes del mes" (B17, estados, comparativo, flujo, G). */
  @ViewChild(ReportesDelMesComponent) reportesDelMes?: ReportesDelMesComponent;

  /** Mes ("m-aaaa") al que pertenecen los `detalles()` cargados. */
  private periodoDetalles = signal<string>('');

  /** Estado de las G40–G51 del mes elegido para la sección C36. */
  estadoG = computed<EstadoG>(() => {
    if (this.cargandoDetalle() || this.ejecutando()) {
      return { estado: 'revisando', motivo: '' };
    }
    const dets = this.detalles();
    if (dets.length === 0 || this.periodoDetalles() !== this.clavePeriodo()) {
      return this.mensajeInfo().startsWith('No se encontraron ejecuciones')
        ? { estado: 'no-disponible', motivo: 'El mes no tiene ejecución de las G40–G51: genérelas (exige el mes de cartera cerrado).' }
        : { estado: 'sin-revisar', motivo: 'Pulse «Consultar» (o genere las G) para el mes elegido.' };
    }
    const registros = dets.reduce((s, d) => s + (d.cantidadRegistros ?? 0), 0);
    const conNovedad = dets.filter((d) => d.estado !== 1).map((d) => d.tipoReporte);
    const ej = this.ejecucion();
    const faltan = this.textoFaltantes() ? ` ${this.textoFaltantes()}.` : '';
    const id = ej?.codigo ?? dets.find((d) => d.ejecucionReporte?.codigo)?.ejecucionReporte?.codigo ?? '—';
    if (conNovedad.length) {
      return {
        estado: 'preliminar',
        motivo: `Ejecución ${id}: ${conNovedad.join(', ')} con novedades o pendientes; revise antes de presentar. ${registros} registros.${faltan}`,
      };
    }
    // L-3 (contrato §3): definitiva SOLO con la ejecución en 3 y la validación cargada sin ningún ERROR.
    if (ej?.estado !== 3) {
      const nombre = ej ? (this.estadoEjrcLabel[ej.estado] ?? `estado ${ej.estado}`) : 'estado desconocido';
      return {
        estado: 'preliminar',
        motivo: `Ejecución ${id}: ${nombre}; la descarga sale PRELIMINAR. ${registros} registros.${faltan}`,
      };
    }
    const validacion = this.validacion();
    if (validacion !== 'ok') {
      return {
        estado: 'preliminar',
        motivo: `Ejecución ${id}: validación no disponible${validacion === 'cargando' ? ' (aún cargando)' : ''}; la descarga sale PRELIMINAR. ${registros} registros.${faltan}`,
      };
    }
    const errores = this.erroresValidacion();
    if (errores.length) {
      const casos = errores.reduce((s, o) => s + (o.cantidad ?? 0), 0);
      return {
        estado: 'preliminar',
        motivo: `Ejecución ${id}: ${errores.length} regla(s) de validación con ERROR (${casos} casos); la descarga sale PRELIMINAR. ${registros} registros.${faltan}`,
      };
    }
    return { estado: 'disponible', motivo: `Ejecución ${id} completa, sin errores de validación, ${registros} registros. Los .txt los arma esta pantalla.` };
  });

  /** Los .txt de las G40–G51 del mes, para la sección C36. */
  readonly proveedorArchivosG = (): Observable<ArchivoReporte[]> => this.archivosGDelMes();

  /** True cuando el período seleccionado coincide exactamente con el siguiente período a generar */
  esPeriodoPermitido = computed(() => {
    const p = this.periodoPermitido();
    return this.mesSeleccionado() === p.mes && this.anioSeleccionado() === p.anio;
  });

  /** Campos numéricos por tipo de reporte — null/0 deben salir como "0.00" en el TXT */
  private readonly numericColsMap: Record<string, Set<string>> = {
    G40: new Set(['porcentajeAportePatronalCesantia','porcentajeAportePersonalCesantia','porcentajeAportePatronalJubilacion','porcentajeAportePersonalJubilacion','valorAportePersonalCesantia','valorAportePersonalJubilacion']),
    G41: new Set<string>(), // D-038: baseCalculoAportacion es Caracter(1) segun el manual de catastros (tabla 196), no numerico
    G42: new Set(['aportePatronal','aportePersonal','aporteVoluntario','saldoAportePatronal','saldoAportePersonal','saldoAporteVoluntario','rendimiento']),
    G43: new Set(['numeroImposicionesPersonales','numeroImposicionesPatronales','saldoCuentaIndividual','valoresCompensados','valoresPagados']),
    G44: new Set(['imposicionesAcumuladas','valorPension','valorNetoRecibir','saldoCuenta','valoresCompensados']),
    G45: new Set(['patrimonio','cargasFamiliares']),
    G46: new Set(['valorOperacion','tasaInteresNominal']),
    G47: new Set([]),
    G48: new Set(['diasMorosidad','tasaInteres','valorPorVencer','valorVencido','costosOperativos','interesOrdinario','interesMora','valorDemandaJudicial','carteraCastigada','provisionRequeridaOriginal','provisionConstituida','valorTotalCuentaIndividual','valorSujetoProvision','cuotaCredito','dividendo']),
    G49: new Set([]),
    G50: new Set([]),
    G51: new Set(['valorAvaluo','porcentajeCubre']),
  };

  /** Columnas por defecto para cada tipo de reporte (excluyendo codigo y detalleEjecucion) */
  readonly columnasMap: Record<string, string[]> = {
    G40: ['tipoIdentificacionFcpc','identificacionFcpc','numeroResolucion','fechaResolucion','provincia','canton','direccion','telefonos','correoElectronico','tipoSistema','tipoPrestacion','tipoAporte','tipoAdministracion','fechaTraspaso','tipoFcpc','numeroResolucionCambioEstatuto','fechaResolucionCambioEstatuto','cambioNombre','porcentajeAportePatronalCesantia','porcentajeAportePersonalCesantia','porcentajeAportePatronalJubilacion','porcentajeAportePersonalJubilacion','valorAportePersonalCesantia','valorAportePersonalJubilacion'],
    G41: ['tipoIdentificacion','identificacion','genero','estadoCivil','fechaNacimiento','fechaIngreso','estadoParticipe','tipoSistema','baseCalculoAportacion','tipoRelacionLaboral','estadoRegistro','fechaActualizacionEstado'],
    G42: ['tipoIdentificacion','identificacion','tipoPrestacion','aportePatronal','aportePersonal','aporteVoluntario','saldoAportePatronal','saldoAportePersonal','saldoAporteVoluntario','rendimiento'],
    G43: ['tipoIdentificacion','identificacion','fechaTerminoRelacionLaboral','numeroImposicionesPersonales','numeroImposicionesPatronales','fechaLiquidacion','saldoCuentaIndividual','valoresCompensados','valoresPagados'],
    G44: ['tipoIdentificacion','identificacion','tipoJubilacion','fechaJubilacion','imposicionesAcumuladas','valorPension','valorNetoRecibir','saldoCuenta','valoresCompensados','jubilacionIess'],
    G45: ['tipoIdentificacion','identificacion','tipoParticipe','actividadEconomica','patrimonio','provincia','canton','parroquia','genero','estadoCivil','fechaNacimiento','profesion','cargasFamiliares','origenIngresos'],
    G46: ['tipoIdentificacion','identificacion','numeroOperacion','tipoCredito','estadoOperacion','situacionOperacion','destinoProvincia','destinoCanton','destinoParroquia','fechaConcesion','fechaVencimiento','valorOperacion','tasaInteresNominal','periodicidadPago','frecuenciaRevision','garantias'],
    G47: ['tipoIdentificacion','identificacion','numeroOperacion','numeroOperacionAnterior','fechaNovacion'],
    G48: ['tipoIdentificacion','identificacion','numeroOperacion','tipoCredito','diasMorosidad','calificacionPropia','tasaInteres','valorPorVencer','valorVencido','costosOperativos','interesOrdinario','interesMora','valorDemandaJudicial','carteraCastigada','provisionRequeridaOriginal','provisionConstituida','valorTotalCuentaIndividual','valorSujetoProvision','tipoSistemaAmortizacion','cuotaCredito','dividendo','fechaExigibilidad'],
    G49: ['tipoIdentificacion','identificacion','numeroOperacion','fechaCancelacion','formaCancelacion'],
    G50: ['tipoIdentificacion','identificacion','numeroOperacion','tipoIdentificacionGarante','identificacionGarante','tipoGarante','fechaEliminacion','causaEliminacion'],
    G51: ['tipoIdentificacion','identificacion','numeroOperacion','numeroGarantia','tipoGarantia','descripcionGarantia','valorAvaluo','fechaAvaluo','numeroRegistroGarantia','fechaContabilizacion','porcentajeCubre','estadoRegistro'],
  };

  private readonly servicioMap: Record<string, (c: DatosBusqueda[]) => Observable<any[] | null>>;

  constructor(
    private ejecucionService: EjecucionReporteService,
    private detalleService:   DetalleEjecucionReporteService,
    private usuarioService:   UsuarioService,
    private g40Svc: CreditoG40Service,
    private g41Svc: ParticipeActivoG41Service,
    private g42Svc: SaldoCuentaG42Service,
    private g43Svc: ParticipeCesanteG43Service,
    private g44Svc: ParticipeJubiladoG44Service,
    private g45Svc: NuevoParticipeG45Service,
    private g46Svc: NuevoPrestamoG46Service,
    private g47Svc: NovacionG47Service,
    private g48Svc: SaldoOperacionG48Service,
    private g49Svc: CancelacionG49Service,
    private g50Svc: GaranteG50Service,
    private g51Svc: GarantiaRealG51Service,
    private dialog: MatDialog,
  ) {
    const anioActual = new Date().getFullYear();
    for (let a = anioActual - 10; a <= anioActual + 1; a++) {
      this.anios.push(a);
    }

    effect(() => {
      const mes = this.mesSeleccionado();
      const anio = this.anioSeleccionado();
      this.consultarMesAbierto(mes, anio);
    });

    this.servicioMap = {
      G40: (c) => this.g40Svc.selectByCriteria(c),
      G41: (c) => this.g41Svc.selectByCriteria(c),
      G42: (c) => this.g42Svc.selectByCriteria(c),
      G43: (c) => this.g43Svc.selectByCriteria(c),
      G44: (c) => this.g44Svc.selectByCriteria(c),
      G45: (c) => this.g45Svc.selectByCriteria(c),
      G46: (c) => this.g46Svc.selectByCriteria(c),
      G47: (c) => this.g47Svc.selectByCriteria(c),
      G48: (c) => this.g48Svc.selectByCriteria(c),
      G49: (c) => this.g49Svc.selectByCriteria(c),
      G50: (c) => this.g50Svc.selectByCriteria(c),
      G51: (c) => this.g51Svc.selectByCriteria(c),
    };
  }

  /** Consulta si el período contable del mes elegido sigue abierto; descarta respuestas de un mes anterior. */
  private consultarMesAbierto(mes: number, anio: number): void {
    const turno = ++this.turnoMes;
    this.mesAbierto.set(null);
    const empresa = this.appState.getEmpresa()?.codigo ?? parseInt(localStorage.getItem('idSucursal') || '0', 10);
    this.cierrePeriodoService.estado(empresa, anio, mes).subscribe({
      next: (r) => {
        if (turno === this.turnoMes) this.mesAbierto.set(r?.estado !== 'CERRADO');
      },
      error: () => {
        if (turno === this.turnoMes) this.mesAbierto.set(true);
      },
    });
  }

  ngOnInit(): void {
    this.ejecucionService.getAll().subscribe({
      next: (lista) => {
        const periodo = this.calcularPeriodoPermitido(lista ?? []);
        this.periodoPermitido.set(periodo);
        this.mesSeleccionado.set(periodo.mes);
        this.anioSeleccionado.set(periodo.anio);
        this.cargandoPeriodo.set(false);
      },
      error: () => {
        // Si falla la carga, usar junio 2025 por defecto
        this.cargandoPeriodo.set(false);
      },
    });
  }

  /**
   * Calcula el período permitido para generar:
   * - Sin historial → junio 2025
   * - Con historial → mes siguiente al último (en orden cronológico)
   */
  private calcularPeriodoPermitido(ejecuciones: EjecucionReporte[]): { mes: number; anio: number } {
    if (!ejecuciones.length) {
      return { mes: 6, anio: 2025 };
    }
    // Ordenar cronológicamente y tomar el último
    const ultima = ejecuciones.reduce((prev, curr) => {
      const prevVal = prev.anio * 100 + prev.mes;
      const currVal = curr.anio * 100 + curr.mes;
      return currVal > prevVal ? curr : prev;
    });
    // Avanzar un mes
    const mesNext  = ultima.mes === 12 ? 1 : ultima.mes + 1;
    const anioNext = ultima.mes === 12 ? ultima.anio + 1 : ultima.anio;
    return { mes: mesNext, anio: anioNext };
  }

  /** Etiqueta del período permitido para mostrar al usuario */
  periodoPermitidoLabel = computed(() => {
    const p = this.periodoPermitido();
    const nombreMes = this.meses.find(m => m.valor === p.mes)?.nombre ?? '';
    return `${nombreMes} ${p.anio}`;
  });

  buscarEjecucion(): void {
    this.yaGenerado.set('');
    this.mensajeInfo.set('');
    this.errorMsg.set('');
    this.ejecucion.set(null);
    this.limpiarValidacion();
    this.detalles.set([]);
    this.detalleSeleccionado.set(null);
    this.registrosG.set([]);
    this.columnasG.set([]);

    // C36: con "Consultar" también se revisan los demás reportes del mes (B17, estados, flujo).
    this.reportesDelMes?.revisar();

    this.cargandoDetalle.set(true);
    this.ejecucionService.getByMesAnio(this.mesSeleccionado(), this.anioSeleccionado()).subscribe({
      next: (lista) => {
        this.cargandoDetalle.set(false);
        const arr = lista ?? [];
        if (arr.length === 0) {
          this.mensajeInfo.set(`No se encontraron ejecuciones para ${this.mesNombre()} ${this.anioSeleccionado()}.`);
          return;
        }
        // Tomar la más reciente por código
        const ej = arr.reduce((a: EjecucionReporte, b: EjecucionReporte) =>
          (a.codigo ?? 0) > (b.codigo ?? 0) ? a : b
        );
        this.ejecucion.set(ej);
        if (ej.codigo) { this.cargarDetalle(ej.codigo); }
      },
      error: () => {
        this.cargandoDetalle.set(false);
        this.errorMsg.set('Error al consultar ejecuciones del período seleccionado.');
      },
    });
  }

  /**
   * I-6 (pase a producción): regenerar las G40–G51 de un mes que ya tiene ejecución. Flujo C17:
   * G no cuadra → reabrir cartera → corregir → cerrar cartera → regenerar. El backend
   * (`POST /ejrc/ejecutar` con `regenerar=true`) crea una ejecución nueva y sigue exigiendo el mes
   * cerrado: si no lo está, responde 400 `REPORTE_MES_NO_CERRADO` y se muestra ese texto.
   */
  regenerarArchivos(): void {
    const periodo = `${this.mesNombre()} ${this.anioSeleccionado()}`;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      width: '520px',
      data: {
        title: 'Regenerar estructuras G40–G51',
        message:
          `Se creará una ejecución NUEVA de las G40–G51 de ${periodo} con los datos actuales del SAA. ` +
          'La ejecución anterior queda en el historial; las descargas y consultas usarán la nueva. ' +
          'El mes de cartera debe estar cerrado.',
        confirmText: 'Regenerar',
        type: 'warning',
        details: [
          { label: 'Período', value: periodo },
          { label: 'Ejecución vigente', value: this.ejecucion()?.codigo != null ? String(this.ejecucion()!.codigo) : '—' },
        ],
      },
    });
    ref.afterClosed().subscribe((ok) => {
      if (ok) {
        this.generarArchivos(true);
      }
    });
  }

  /** Hay una ejecución del mes seleccionado (consultada o recién generada): se puede regenerar. */
  puedeRegenerar = computed(() => {
    const ej = this.ejecucion();
    const delMesSeleccionado = ej != null && ej.mes === this.mesSeleccionado() && ej.anio === this.anioSeleccionado();
    return delMesSeleccionado || this.yaGenerado() === this.clavePeriodo();
  });

  /** Mes ("m-aaaa") para el que el backend respondió "ya fueron generados". */
  yaGenerado = signal<string>('');

  private clavePeriodo(): string {
    return `${this.mesSeleccionado()}-${this.anioSeleccionado()}`;
  }

  generarArchivos(regenerar = false): void {
    this.yaGenerado.set('');
    this.mensajeInfo.set('');
    this.errorMsg.set('');
    this.ejecucion.set(null);
    this.limpiarValidacion();
    this.detalles.set([]);
    this.detalleSeleccionado.set(null);
    this.registrosG.set([]);
    this.columnasG.set([]);

    const usuario = this.usuarioService.getUsuarioLog()?.nombre || 'sistema';

    this.ejecutando.set(true);
    this.ejecucionService.ejecutar({
      mes:  this.mesSeleccionado(),
      anio: this.anioSeleccionado(),
      usuario,
      ...(regenerar ? { regenerar: true } : {}),
    }).subscribe({
      next: (resp) => {
        this.ejecutando.set(false);
        if (!resp) return;
        if ('mensaje' in resp) {
          // "Los reportes G40-G51 ya fueron generados…": se ofrece Regenerar.
          this.mensajeInfo.set(resp.mensaje);
          this.yaGenerado.set(/ya fueron generados/i.test(resp.mensaje) ? this.clavePeriodo() : '');
          const match = resp.mensaje.match(/id:\s*(\d+)/i);
          if (match) { this.cargarDetalle(Number(match[1])); }
          return;
        } else {
          this.ejecucion.set(resp as EjecucionReporte);
          if (regenerar) {
            this.mensajeInfo.set(
              `Estructuras G40–G51 de ${this.mesNombre()} ${this.anioSeleccionado()} regeneradas ` +
              `(ejecución ${(resp as EjecucionReporte).codigo ?? '—'}).`,
            );
          }
          if ((resp as EjecucionReporte).codigo) {
            this.cargarDetalle((resp as EjecucionReporte).codigo!);
          }
        }
        if (regenerar) {
          return; // regenerar no mueve el "próximo período a generar"
        }
        // Avanzar solo el período permitido al mes siguiente para que el label
        // "Próximo mes a generar" se actualice, pero los combos y mensajes
        // permanecen en el mes recién generado.
        const mesGen  = this.mesSeleccionado();
        const anioGen = this.anioSeleccionado();
        const mesNext  = mesGen === 12 ? 1 : mesGen + 1;
        const anioNext = mesGen === 12 ? anioGen + 1 : anioGen;
        this.periodoPermitido.set({ mes: mesNext, anio: anioNext });
      },
      error: (err) => {
        this.ejecutando.set(false);
        this.errorMsg.set(mensajeDeError(err, 'Error inesperado al generar los reportes.'));
        console.error('[ReportesSuperBancos] Error ejecutar:', err);
      },
    });
  }

  /** Todos los tipos de reporte que deben aparecer siempre al descargar. */
  private static readonly TIPOS_REPORTE_COMPLETOS = [
    'G40','G41','G42','G43','G44','G45','G46','G47','G48','G49','G50','G51',
  ] as const;

  private limpiarValidacion(): void {
    this.validacionDe = null;
    this.observaciones.set([]);
    this.validacion.set('pendiente');
    this.faltantesDe = null;
    this.faltantes.set(null);
    this.faltantesEstado.set('pendiente');
    this.problemasFormato.set({});
  }

  /** L-6: pide los datos faltantes de la ejecución. Un fallo queda en `fallo`, nunca como «sin faltantes». */
  private cargarFaltantes(idEjecucion: number): void {
    this.faltantesDe = idEjecucion;
    this.faltantes.set(null);
    this.faltantesEstado.set('cargando');
    this.ejecucionService.faltantes(idEjecucion).subscribe({
      next: (r) => {
        if (this.faltantesDe !== idEjecucion) return;
        if (r && Array.isArray(r.faltantes)) {
          this.faltantes.set(r);
          this.faltantesEstado.set('ok');
        } else {
          this.faltantesEstado.set('fallo');
        }
      },
      error: () => {
        if (this.faltantesDe !== idEjecucion) return;
        this.faltantesEstado.set('fallo');
      },
    });
  }

  /**
   * L-3: pide la validación previa de la ejecución. Un fallo (HTTP, 200 ilegible o cuerpo que no es una
   * lista) NO se lee como «sin observaciones»: queda en `fallo` y la descarga sale preliminar.
   */
  private cargarValidacion(idEjecucion: number): void {
    this.validacionDe = idEjecucion;
    this.observaciones.set([]);
    this.validacion.set('cargando');
    this.ejecucionService.validar(idEjecucion).subscribe({
      next: (lista) => {
        if (this.validacionDe !== idEjecucion) return;
        if (Array.isArray(lista)) {
          this.observaciones.set(lista);
          this.validacion.set('ok');
        } else {
          this.validacion.set('fallo');
        }
      },
      error: () => {
        if (this.validacionDe !== idEjecucion) return;
        this.validacion.set('fallo');
      },
    });
  }

  private cargarDetalle(idEjecucion: number): void {
    this.periodoDetalles.set(this.clavePeriodo());
    this.cargarValidacion(idEjecucion);
    this.cargarFaltantes(idEjecucion);
    if (!this.ejecucion()) {
      // Camino «ya fueron generados»: el backend solo devolvió el id; hace falta su estado para decidir.
      this.ejecucionService.getById(idEjecucion).subscribe({
        next: (ej) => {
          if (ej && !this.ejecucion()) this.ejecucion.set(ej);
        },
        error: () => {},
      });
    }
    this.cargandoDetalle.set(true);
    this.detalleService.getByEjecucion(idEjecucion).subscribe({
      next: (data) => {
        this.cargandoDetalle.set(false);
        const raw: DetalleEjecucionReporte[] = data ?? [];

        // Deduplicar por tipoReporte: preferir correcciones (detalleOriginal != null)
        // sobre originales; entre iguales, el de mayor codigo gana.
        const mapaReciente = new Map<string, DetalleEjecucionReporte>();
        for (const d of raw) {
          const existing = mapaReciente.get(d.tipoReporte);
          if (!existing) {
            mapaReciente.set(d.tipoReporte, d);
          } else {
            const dEsCorreccion       = d.detalleOriginal != null;
            const existingEsCorreccion = existing.detalleOriginal != null;

            if (dEsCorreccion && !existingEsCorreccion) {
              // d es corrección y existing es original → d gana
              mapaReciente.set(d.tipoReporte, d);
            } else if (!dEsCorreccion && existingEsCorreccion) {
              // existing es corrección y d es original → existing se queda
            } else {
              // Ambos del mismo tipo → gana el de mayor codigo
              if ((d.codigo ?? 0) > (existing.codigo ?? 0)) {
                mapaReciente.set(d.tipoReporte, d);
              }
            }
          }
        }
        const lista: DetalleEjecucionReporte[] = [...mapaReciente.values()];

        // Completar con entradas vacías los tipos que el backend no retornó
        for (const tipo of ReportesSuperBancosComponent.TIPOS_REPORTE_COMPLETOS) {
          if (!mapaReciente.has(tipo)) {
            lista.push({
              codigo: null,
              ejecucionReporte: { codigo: idEjecucion } as any,
              tipoReporte: tipo,
              estado: 3,
              fechaGeneracion: null,
              cantidadRegistros: 0,
              novedades: '',
              detalleOriginal: null,
            });
          }
        }

        // Ordenar G40 → G51
        lista.sort((a, b) => a.tipoReporte.localeCompare(b.tipoReporte));
        this.detalles.set(lista);
      },
      error: () => this.cargandoDetalle.set(false),
    });
  }

  seleccionarDetalle(detalle: DetalleEjecucionReporte): void {
    // Click en el mismo G = colapsar
    if (this.detalleSeleccionado()?.tipoReporte === detalle.tipoReporte) {
      this.detalleSeleccionado.set(null);
      this.registrosG.set([]);
      this.columnasG.set([]);
      this.errorRegistros.set('');
      return;
    }

    this.detalleSeleccionado.set(detalle);
    this.registrosG.set([]);
    // Cargar columnas desde el mapa estático siempre, sin importar si hay filas
    this.columnasG.set(this.columnasMap[detalle.tipoReporte] ?? []);
    this.errorRegistros.set('');

    if ((detalle.cantidadRegistros ?? 0) === 0) {
      return;
    }

    const criterio = new DatosBusqueda();
    criterio.asignaValorConCampoPadre(
      TipoDatosBusqueda.LONG,
      'detalleEjecucion',
      'codigo',
      String(detalle.codigo),
      TipoComandosBusqueda.IGUAL,
    );

    const fn = this.servicioMap[detalle.tipoReporte];
    if (!fn) {
      this.errorRegistros.set('No hay servicio configurado para este tipo de reporte.');
      return;
    }

    this.cargandoRegistros.set(true);
    fn([criterio]).subscribe({
      next: (rows) => {
        this.cargandoRegistros.set(false);
        const data = rows ?? [];
        this.registrosG.set(data);
        // Las columnas ya están seteadas desde el mapa estático; no sobreescribir
      },
      error: () => {
        this.cargandoRegistros.set(false);
        if ((detalle.cantidadRegistros ?? 0) > 0) {
          this.errorRegistros.set('Error al cargar los registros.');
        }
      },
    });
  }

  formatVal(v: any, col?: string): string {
    if (v === null || v === undefined) return '';
    if (Array.isArray(v) && v.length >= 3 && typeof v[0] === 'number') {
      const [y, m, d] = v;
      return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    }
    if (typeof v === 'object') return '';
    if (typeof v === 'number') {
      if (col === 'diasMorosidad' || col === 'cargasFamiliares') return Number.isInteger(v) ? String(v) : v.toFixed(2);
      return v.toFixed(2);
    }
    if (typeof v === 'string' && /^\d{4}-\d{1,2}-\d{1,2}/.test(v)) {
      const parts = v.substring(0, 10).split('-');
      const y = parts[0];
      const m = String(parts[1]).padStart(2, '0');
      const d = String(parts[2]).padStart(2, '0');
      return `${d}/${m}/${y}`;
    }
    return String(v);
  }

  /** Variante para el TXT: la lógica vive en `formato-txt-g.ts` (pura, probable con node). */
  private formatValTxt(v: any, isNumeric: boolean, col?: string): string {
    return formatearValorTxt(v, isNumeric, col);
  }

  /**
   * El .txt de una G: cabecera `Gnn TAB 3968 TAB dd/mm/aaaa TAB líneas` y una línea por registro, CRLF.
   * Misma regla que antes de C36; solo se sacó a un método para que la sección "Todos los reportes del mes"
   * use exactamente el mismo archivo.
   */
  private construirTxtG(tipoReporte: string, rows: any[], cols: string[]): ArchivoReporte {
    const mes  = this.mesSeleccionado();
    const anio = this.anioSeleccionado();
    const lastDay     = new Date(anio, mes, 0).getDate();
    const fechaCierre = `${String(lastDay).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`;
    const numericCols = this.numericColsMap[tipoReporte] ?? new Set<string>();
    const totalConCabecera = rows.length + 1;

    const lines: string[] = [];
    lines.push([tipoReporte, '3968', fechaCierre, String(totalConCabecera)].join('\t'));
    for (const row of rows) {
      lines.push(cols.map(c => this.formatValTxt(row[c], numericCols.has(c), c)).join('	'));
    }

    const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const periodicidad = tipoReporte === 'G40' ? 'S' : 'M';
    const fechaNombre  = `${String(lastDay).padStart(2, '0')}${String(mes).padStart(2, '0')}${anio}`;
    // N-11 (e): el chequeo de formato corre sobre lo que se acaba de armar y AVISA: los problemas quedan
    // visibles por estructura, pero NO cambian el nombre del archivo (eso lo decide solo estadoG, regla de L-3;
    // en el BE la regla ASCII, si va en ERROR, ya deja la ejecución en 4 y estadoG la vuelve preliminar).
    const problemas = chequearFormatoG(tipoReporte, rows, cols, numericCols);
    this.problemasFormato.update((actual) => {
      const siguiente = { ...actual };
      if (problemas.length) siguiente[tipoReporte] = problemas;
      else delete siguiente[tipoReporte];
      return siguiente;
    });
    // L-3 (contrato §3): todo lo que no sea definitivo lleva `_PRELIMINAR` antes de `.txt`; el contenido no cambia.
    const sufijo = this.estadoG().estado === 'disponible' ? '' : '_PRELIMINAR';
    return { nombre: `${tipoReporte}${periodicidad}3968${fechaNombre}${sufijo}.txt`, blob };
  }

  /** Los 12 .txt de las G40–G51 de la ejecución cargada (consulta los registros de cada G). */
  archivosGDelMes(): Observable<ArchivoReporte[]> {
    if (this.mesAbierto() !== false) {
      return new Observable<ArchivoReporte[]>((s) => s.error(new Error(this.motivoMesAbierto)));
    }
    const dets = this.detalles();
    if (dets.length === 0 || this.periodoDetalles() !== this.clavePeriodo()) {
      return new Observable<ArchivoReporte[]>((s) =>
        s.error(new Error('Consulte o genere primero las G del mes elegido.')),
      );
    }
    const requests = dets.map(detalle => {
      if ((detalle.cantidadRegistros ?? 0) === 0) {
        return of({ detalle, rows: [] as any[] });
      }
      const criterio = new DatosBusqueda();
      criterio.asignaValorConCampoPadre(
        TipoDatosBusqueda.LONG,
        'detalleEjecucion',
        'codigo',
        String(detalle.codigo),
        TipoComandosBusqueda.IGUAL,
      );
      const fn = this.servicioMap[detalle.tipoReporte];
      if (!fn) return of({ detalle, rows: [] as any[] });
      return fn([criterio]).pipe(map(rows => ({ detalle, rows: rows ?? [] })));
    });
    return forkJoin(requests).pipe(
      map(results => results.map(({ detalle, rows }) =>
        this.construirTxtG(detalle.tipoReporte, rows, this.columnasMap[detalle.tipoReporte] ?? []),
      )),
    );
  }

  descargarTodosTxt(): void {
    const dets = this.detalles();
    if (dets.length === 0 || this.mesAbierto() !== false) return;

    this.descargandoTodos.set(true);
    this.archivosGDelMes().subscribe({
      next: (archivos) => {
        this.descargandoTodos.set(false);
        archivos.forEach((a, index) => setTimeout(() => guardarArchivo(a.blob, a.nombre), index * 300));
      },
      error: (err) => {
        this.descargandoTodos.set(false);
        this.errorMsg.set(mensajeDeError(err, 'Error al descargar los archivos TXT.'));
      },
    });
  }

  descargarTxt(): void {
    const detalle = this.detalleSeleccionado();
    if (!detalle || this.mesAbierto() !== false) return;
    const archivo = this.construirTxtG(detalle.tipoReporte, this.registrosG(), this.columnasG());
    guardarArchivo(archivo.blob, archivo.nombre);
  }

  mesNombre(): string {
    return this.meses.find(m => m.valor === this.mesSeleccionado())?.nombre ?? '';
  }

  isNumericCol(col: string): boolean {
    const tipo = this.detalleSeleccionado()?.tipoReporte;
    if (!tipo) return false;
    return this.numericColsMap[tipo]?.has(col) ?? false;
  }
}
