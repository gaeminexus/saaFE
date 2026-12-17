import { Component, OnInit, inject, signal, computed, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, AbstractControl, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { ExterHistoricoDialogComponent } from '../../../dialog/exter-historico-dialog/exter-historico-dialog.component';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';

import { Entidad } from '../../../model/entidad';
import { CodigoEstadoParticipe } from '../../../model/estado-participe';
import { MODALIDADES_LABORALES, Participe } from '../../../model/participe';
import { Exter } from '../../../model/exter';
import { Filial } from '../../../model/filial';
import { TipoIdentificacion } from '../../../model/tipo-identificacion';
import { TipoHidrocarburifica } from '../../../model/tipo-hidrocarburifica';
import { TipoVivienda } from '../../../model/tipo-vivienda';
import { TipoParticipe } from '../../../model/tipo-participe';
import { EstadoCivil } from '../../../model/estado-civil';
import { TipoAporte } from '../../../model/tipo-aporte';
import { Direccion } from '../../../model/direccion';
import { Conyuge } from '../../../model/conyuge';
import { ReferenciaFamiliar } from '../../../model/referencia-familiar';
import { ReferenciaPersonal } from '../../../model/referencia-personal';
import { AdjuntoCertificadoCnbp, CuentaBancariaParticipe } from '../../../model/cuenta-bancaria-participe';
import { AdjuntoCertificadoCbbp, CuentaBancariaBeneficiario } from '../../../model/cuenta-bancaria-beneficiario';
import { BancoExterno } from '../../../../tsr/model/banco-externo.model';

import { EntidadService } from '../../../service/entidad.service';
import { ParticipeService } from '../../../service/participe.service';
import { ExterService } from '../../../service/exter.service';
import { FilialService } from '../../../service/filial.service';
import { TipoIdentificacionService } from '../../../service/tipo-identificacion.service';
import { TipoParticipeService } from '../../../service/tipo-participe.service';
import { EstadoCivilService } from '../../../service/estado-civil.service';
import { TipoAporteService } from '../../../service/tipo-aporte.service';
import { DireccionService } from '../../../service/direccion.service';
import { CiudadService } from '../../../service/ciudad.service';
import { Ciudad } from '../../../model/ciudad';
import { ConyugeService } from '../../../service/conyuge.service';
import { ReferenciaFamiliarService } from '../../../service/referencia-familiar.service';
import { ReferenciaPersonalService } from '../../../service/referencia-personal.service';
import { CuentaBancariaParticipeService } from '../../../service/cuenta-bancaria-participe.service';
import { CuentaBancariaBeneficiarioService } from '../../../service/cuenta-bancaria-beneficiario.service';
import { BancoExternoService } from '../../../../tsr/service/banco-externo.service';
import { DetalleRubroService } from '../../../../../shared/services/detalle-rubro.service';
import { DetalleRubro } from '../../../../../shared/model/detalle-rubro';
import { guardarArchivo } from '../../../../../shared/services/descarga-reporte';
import { FileService } from '../../../../../shared/services/file.service';
import { FuncionesDatosService, TipoFormatoFechaBackend } from '../../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { mensajeErrorGuardadoFicha } from '../../../../../shared/utils/mensaje-error-ficha.util';
import { esPersonaJuridica, identificacionValidator, mensajeErrorIdentificacion } from '../../../../../shared/validators/identificacion.validator';
import { aplicaCobrarPrestamosPetro, cobrarPrestamosParaBackend, enlazarRolPetro, esFilialPetrocomercialElegida, rolPetroParaBackend, rolPetroRequerido } from '../rol-petro.util';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoDatosBusqueda as TipoDatos } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';

@Component({
  selector: 'app-entidad-participe-info',
  standalone: true,
  imports: [
    CommonModule,
    MaterialFormModule
  ],
  templateUrl: './entidad-participe-info.component.html',
  styleUrl: './entidad-participe-info.component.scss'
})
export class EntidadParticipeInfoComponent implements OnInit {

  // ─── ViewChild para campos fecha (patrón datepicker estándar) ───
  @ViewChild('fechaNacimientoInput', { read: ElementRef }) fechaNacimientoRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaJubilacionInput', { read: ElementRef }) fechaJubilacionRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaIngresoFondoInput', { read: ElementRef }) fechaIngresoFondoRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaIngresoTrabajoInput', { read: ElementRef }) fechaIngresoTrabajoRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaSalidaInput', { read: ElementRef }) fechaSalidaRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaFallecimientoInput', { read: ElementRef }) fechaFallecimientoRef!: ElementRef<HTMLInputElement>;

  /** Almacena texto crudo mientras el usuario escribe en campos fecha */
  private _rawFechas: Record<string, string> = {};

  // Servicios
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private entidadService = inject(EntidadService);
  private participeService = inject(ParticipeService);
  private filialService = inject(FilialService);
  private tipoIdentificacionService = inject(TipoIdentificacionService);
  private tipoParticipeService = inject(TipoParticipeService);
  private estadoCivilService = inject(EstadoCivilService);
  private tipoAporteService = inject(TipoAporteService);
  private direccionService = inject(DireccionService);
  private ciudadService = inject(CiudadService);
  private conyugeService = inject(ConyugeService);
  private referenciaFamiliarService = inject(ReferenciaFamiliarService);
  private referenciaPersonalService = inject(ReferenciaPersonalService);
  private cuentaBancariaParticipeService = inject(CuentaBancariaParticipeService);
  private cuentaBancariaBeneficiarioService = inject(CuentaBancariaBeneficiarioService);
  private bancoExternoService = inject(BancoExternoService);
  private fileService = inject(FileService);
  private detalleRubroService = inject(DetalleRubroService);
  private funcionesDatosService = inject(FuncionesDatosService);
  private snackBar = inject(MatSnackBar);
  private permisosService = inject(PermisosService);
  private dialog = inject(MatDialog);
  private exterService = inject(ExterService);

  // Signals de estado
  loading = signal<boolean>(true);
  saving = signal<boolean>(false);
  hasError = signal<boolean>(false);
  errorMsg = signal<string>('');
  exterData = signal<Exter | null>(null);
  loadingExter = signal<boolean>(false);
  ultimaModif = signal<{ usuario: string; fecha: Date | null }>({ usuario: '', fecha: null });

  // Signals de datos
  codigoEntidad = signal<number | null>(null);
  codigoParticipe = signal<number | null>(null);
  entidadActual = signal<Entidad | null>(null);
  participeActual = signal<Participe | null>(null);
  direccionActual = signal<Direccion | null>(null);

  /** Catálogo CRD.CDDD para el combo «Ciudad» de la pestaña Dirección (ordenado por nombre). */
  private ciudadesOptions = signal<Ciudad[]>([]);
  /** Texto del buscador que vive dentro del combo de ciudades. */
  filtroCiudad = signal<string>('');
  /** Búsqueda por nombre de la ciudad y de la provincia (dos campos). */
  ciudadesFiltradas = computed(() => {
    const t = this.filtroCiudad().trim().toLowerCase();
    const todas = this.ciudadesOptions();
    if (!t) return todas;
    return todas.filter(c =>
      (c.nombre || '').toLowerCase().includes(t) || (c.provincia?.nombre || '').toLowerCase().includes(t));
  });

  /** «CIUDAD (PROVINCIA)» */
  mostrarCiudad = (c: Ciudad | null): string => {
    if (!c) return '';
    return c.provincia?.nombre ? `${c.nombre} (${c.provincia.nombre})` : c.nombre;
  };

  // Opciones para selects
  filialesOptions = signal<Filial[]>([]);
  tiposIdentificacionOptions = signal<TipoIdentificacion[]>([]);
  tiposParticipeOptions = signal<TipoParticipe[]>([]);
  estadosCivilOptions = signal<EstadoCivil[]>([]);
  readonly modalidadesLaborales = MODALIDADES_LABORALES;
  tiposAporteOptions = signal<TipoAporte[]>([]);
  bancoExternosOptions = signal<BancoExterno[]>([]);
  /** Texto del buscador que vive dentro del combo de bancos. */
  filtroBancoExterno = signal<string>('');
  /**
   * Bancos que coinciden con el buscador del combo. BEXT no tiene más identificador propio que
   * su código (los otros campos son `tarjeta`, `estado` y `fechaIngreso`), así que la búsqueda
   * va contra el nombre y contra el código.
   */
  bancoExternosFiltrados = computed<BancoExterno[]>(() => {
    const filtro = this.filtroBancoExterno().trim().toLowerCase();
    const bancos = this.bancoExternosOptions();
    if (!filtro) return bancos;
    return bancos.filter(
      (banco) =>
        (banco.nombre || '').toLowerCase().includes(filtro) ||
        String(banco.codigo ?? '').includes(filtro)
    );
  });
  tiposCuentaBancaria = signal<DetalleRubro[]>([]);

  loadingFiliales = signal<boolean>(false);
  loadingTiposId = signal<boolean>(false);
  loadingTiposParticipe = signal<boolean>(false);

  // Sub-entidades por entidad
  conyuges = signal<Conyuge[]>([]);
  referenciasFamiliares = signal<ReferenciaFamiliar[]>([]);
  referenciasPersonales = signal<ReferenciaPersonal[]>([]);
  cuentasBancariasParticipe = signal<CuentaBancariaParticipe[]>([]);
  /** Beneficiarios de sepelio del partícipe (sepelio fase 2a) — activos e inactivos, ver §3.1 del contrato. */
  beneficiariosParticipe = signal<CuentaBancariaBeneficiario[]>([]);

  // Formularios sub-entidades
  conyugeForm!: FormGroup;
  referenciaFamiliarForm!: FormGroup;
  referenciaPersonalForm!: FormGroup;
  cuentaBancariaParticipeForm!: FormGroup;
  beneficiarioForm!: FormGroup;
  direccionForm!: FormGroup;

  // Estado de formularios inline
  modoConyugeForm = signal<'nuevo' | 'editar' | null>(null);
  modoRefFamiliarForm = signal<'nuevo' | 'editar' | null>(null);
  modoRefPersonalForm = signal<'nuevo' | 'editar' | null>(null);
  modoCuentaBancariaForm = signal<'nuevo' | 'editar' | null>(null);
  modoBeneficiarioForm = signal<'nuevo' | 'editar' | null>(null);

  savingSubEntidad = signal<boolean>(false);

  /**
   * Certificado bancario (PDF) adjuntado al registrar una cuenta nueva. Obligatorio: no se puede
   * registrar una cuenta bancaria sin él. Solo se usa en modo 'nuevo' — editar una cuenta ya
   * registrada no vuelve a pedir el certificado, usa el `update()` de siempre.
   */
  certificadoCuentaBancaria = signal<File | null>(null);
  /** Código de la cuenta cuyo certificado se está descargando, o `null` si ninguna. */
  descargandoCertificado = signal<number | null>(null);
  /**
   * Metadatos del certificado de cada cuenta, por código de cuenta (`GET /cnbp/{id}/certificado`).
   * `null` significa "esta cuenta no tiene certificado" (404, respuesta esperada) o "todavía no se
   * consultó" — en ambos casos la pantalla no muestra el enlace "Ver certificado".
   */
  certificadosPorCuenta = signal<Record<number, AdjuntoCertificadoCnbp | null>>({});

  /** Certificado bancario (PDF) del beneficiario que se está registrando. Obligatorio, solo en alta. */
  certificadoBeneficiario = signal<File | null>(null);
  /** Código del beneficiario cuyo certificado se está descargando, o `null` si ninguno. */
  descargandoCertificadoBeneficiario = signal<number | null>(null);
  /**
   * Metadatos del certificado de cada beneficiario, por código (`GET /cbbp/{id}/certificado`).
   * `null` significa "sin certificado" (404, respuesta esperada) o "todavía no se consultó" — en
   * ambos casos la pantalla no muestra el enlace "Ver certificado".
   */
  certificadosPorBeneficiario = signal<Record<number, AdjuntoCertificadoCbbp | null>>({});

  /**
   * Acumulado de porcentaje de los beneficiarios ACTIVOS (§4 del contrato). **Informativo, no
   * bloquea nada**: la guarda dura de que sume 100 vive en el pago (fase 2b, todavía bloqueada).
   * Solo los activos entran en la suma — un beneficiario inactivo no entra en el reparto.
   */
  porcentajeAsignadoBeneficiarios = computed<number>(() =>
    this.beneficiariosParticipe()
      .filter(b => b.estado === 1)
      .reduce((suma, b) => suma + (Number(b.porcentaje) || 0), 0)
  );

  /**
   * Aviso del partícipe fallecido sin beneficiarios cargados (§6.5 del contrato). Informativo,
   * NO bloquea nada — decisión del usuario del 2026-09-21: la plata del sepelio ya está en el
   * banco y negarse a registrar beneficiarios no la hace desaparecer. Dispara con cero ACTIVOS,
   * no con lista vacía: con todos los beneficiarios inactivos no se puede repartir nada, es
   * funcionalmente lo mismo que no tener ninguno cargado — y sin este criterio, un operador que
   * desactivó a todos vería una tabla con filas grises y ningún aviso, creyendo que está cargado.
   */
  avisoFallecidoSinBeneficiarios = computed<boolean>(() =>
    !!this.participeActual()?.fechaFallecimiento &&
    this.beneficiariosParticipe().filter(b => b.estado === 1).length === 0
  );

  // Formularios
  entidadForm!: FormGroup;
  participeForm!: FormGroup;

  // Computeds
  /** La entidad ya existe (llegó `codigoEntidad`): la pantalla es de EDICIÓN aunque todavía no haya fila de partícipe. */
  modoEdicion = computed(() => !!this.codigoEntidad());
  /** Hay una fila de partícipe (CRD.PRTC) cargada o guardada. Una entidad nueva desde «Nuevo Partícipe» no la tiene. */
  hayParticipe = computed(() => !!this.participeActual()?.codigo);
  /** Entidad existente sin partícipe: la pestaña «Datos del Partícipe» queda para crearlo al guardar. */
  sinParticipe = computed(() => this.modoEdicion() && !this.hayParticipe() && !this.loading());
  /**
   * «Fecha Jubilación» (ENTDFCJB, campo de la ENTIDAD): solo para un jubilado antiguo que no pasó por el proceso nuevo
   * y quedó sin fecha. Jubilado = los tres estados JUBILADO_* del catálogo; si ya tiene fecha, se corrige desde entidad-edit.
   */
  pedirFechaJubilacion = computed(() => {
    const e = this.entidadActual();
    if (!this.modoEdicion() || !e || e.fechaJubilacion) return false;
    return (
      e.idEstado === CodigoEstadoParticipe.JUBILADO_COMPLEMENTARIO ||
      e.idEstado === CodigoEstadoParticipe.JUBILADO_APORTANTE ||
      e.idEstado === CodigoEstadoParticipe.JUBILADO_PASIVO
    );
  });
  titulo = computed(() => this.modoEdicion() ? 'Editar Información de Partícipe' : 'Nueva Información de Partícipe');

  /** Método regular (evaluado en cada CD cycle) para no tener estados transitorios */
  isFormValid(): boolean {
    if (!this.entidadForm || !this.participeForm) return false;
    return this.datosFaltantes().length === 0;
  }

  /** L-4 (contrato §2.2): estos campos son obligatorios salvo persona jurídica (RUC con 3.er dígito 6 o 9). */
  private aplicarReglaPersonaJuridica(identificacion: unknown): void {
    const juridica = esPersonaJuridica(identificacion);
    const campos: Array<[FormGroup, string]> = [
      [this.entidadForm, 'fechaNacimiento'],
      [this.entidadForm, 'sexo'],
      [this.entidadForm, 'estadoCivil'],
      [this.participeForm, 'tipoParticipante'],
      [this.participeForm, 'fechaIngresoFondo'],
    ];
    for (const [form, nombre] of campos) {
      const control = form?.get(nombre);
      if (!control) continue;
      if (juridica) {
        control.clearValidators();
      } else {
        control.setValidators([Validators.required]);
      }
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  /** Hay datos de dirección y la ciudad no se eligió del combo. */
  ciudadFaltante(): boolean {
    const d = this.direccionForm?.getRawValue();
    if (!d) return false;
    const tieneDatos = !!(d.descripcion || d.callePrincipal || d.calleSecundaria || d.barrio || d.ciudad);
    const c = d.ciudad as Ciudad | null;
    return tieneDatos && !(c?.codigo != null);
  }

  /** Etiqueta visible (mat-label) de cada control, para el aviso de «qué falta». */
  private readonly etiquetasEntidad: Record<string, string> = {
    filial: 'Filial',
    codigoDactilar: 'Código dactilar',
    tipoIdentificacion: 'Tipo Identificación',
    numeroIdentificacion: 'Número de Identificación',
    razonSocial: 'Razón Social',
    nombreComercial: 'Nombre Comercial',
    rolPetroComercial: 'Código Petro / Rol técnico',
    fechaNacimiento: 'Fecha de Nacimiento',
    correoPersonal: 'Correo Personal',
    correoInstitucional: 'Correo Institucional',
    telefono: 'Teléfono',
    movil: 'Móvil',
    cargasFamiliares: 'Cargas Familiares',
    sectorPublico: 'Sector Público',
    idCiudad: 'ID Ciudad',
    estadoCivil: 'Estado Civil',
    sexo: 'Sexo',
    nacionalidad: 'Nacionalidad',
    idEstado: 'Estado',
    porcentajeSimilitud: 'Porcentaje de similitud',
  };
  private readonly etiquetasParticipe: Record<string, string> = {
    tipoParticipante: 'Tipo Partícipe',
    tipoAporte: 'Tipo Aporte',
    remuneracionUnificada: 'Remuneración Unificada',
    fechaIngresoFondo: 'Fecha Ingreso al Fondo',
    fechaIngresoTrabajo: 'Fecha Ingreso Trabajo',
    cargoActual: 'Cargo Actual',
    lugarTrabajo: 'Lugar de Trabajo',
    unidadAdministrativa: 'Unidad Administrativa',
    nivelEstudios: 'Nivel de Estudios',
    ingresoAdicionalMensual: 'Ingreso Adicional Mensual',
    totalEgresos: 'Total de Egresos',
    tituloProfesional: 'Título Profesional',
    modalidadLaboral: 'Modalidad Laboral',
    ingresoAdicionalActividad: 'Actividad Ingreso Adicional',
    fechaSalida: 'Fecha de Salida',
    motivoSalida: 'Motivo de Salida',
    fechaFallecimiento: 'Fecha de Fallecimiento',
    causaFallecimiento: 'Causa de Fallecimiento',
  };

  /**
   * Qué impide habilitar «Guardar/Actualizar», uno por problema: «Pestaña: Campo — motivo».
   * Única fuente de `isFormValid()`: botón y mensaje no pueden desalinearse. Método regular
   * (se evalúa en cada ciclo), igual que `isFormValid()`.
   */
  datosFaltantes(): string[] {
    const faltantes: string[] = [];
    const recorrer = (form: FormGroup | undefined, pestana: string, etiquetas: Record<string, string>) => {
      if (!form) return;
      const antes = faltantes.length;
      for (const [nombre, control] of Object.entries(form.controls)) {
        if (!control.invalid) continue;
        const etiqueta = etiquetas[nombre];
        const errores = control.errors || {};
        const motivos: string[] = [];
        if (errores['required']) motivos.push('obligatorio');
        if (errores['maxlength']) {
          motivos.push(`máximo ${errores['maxlength'].requiredLength} caracteres (tiene ${errores['maxlength'].actualLength})`);
        }
        if (errores['minlength']) {
          motivos.push(`mínimo ${errores['minlength'].requiredLength} caracteres (tiene ${errores['minlength'].actualLength})`);
        }
        if (errores['min']) motivos.push(`mínimo ${errores['min'].min}`);
        if (errores['max']) motivos.push(`máximo ${errores['max'].max}`);
        if (errores['email'] || errores['pattern']) motivos.push('formato inválido');
        const errIdent = mensajeErrorIdentificacion(errores);
        if (errIdent) motivos.push(errIdent.toLowerCase());
        if (!etiqueta) {
          faltantes.push(`${pestana}: campo «${nombre}» inválido`);
        } else {
          faltantes.push(`${pestana}: ${etiqueta} — ${motivos.length ? motivos.join(', ') : 'inválido'}`);
        }
      }
      // Red de seguridad: un formulario inválido nunca deja la lista vacía.
      if (form.invalid && faltantes.length === antes) {
        faltantes.push(`${pestana}: formulario inválido`);
      }
    };
    recorrer(this.entidadForm, 'Entidad', this.etiquetasEntidad);
    recorrer(this.participeForm, 'Partícipe', this.etiquetasParticipe);
    if (this.ciudadFaltante()) {
      faltantes.push('Dirección: Ciudad — elija una ciudad de la lista');
    }
    return faltantes;
  }

  // Opciones estáticas
  estadosOptions = [
    { value: 0, label: 'Inactivo' },
    { value: 1, label: 'Activo' }
  ];

  sectorPublicoOptions = [
    { value: 0, label: 'No' },
    { value: 1, label: 'Sí' }
  ];

  ngOnInit(): void {
    this.inicializarFormularios();
    this.cargarDatosIniciales();
  }

  private inicializarFormularios(): void {
    // Formulario de Entidad
    this.entidadForm = this.fb.group({
      codigo: [{ value: null, disabled: true }],
      filial: [null as Filial | null, Validators.required],
      tipoIdentificacion: [null as TipoIdentificacion | null, Validators.required],
      numeroIdentificacion: ['', [Validators.required, Validators.maxLength(20), identificacionValidator()]],
      razonSocial: ['', [Validators.required, Validators.maxLength(200)]],
      nombreComercial: ['', Validators.maxLength(200)],
      rolPetroComercial: [null as number | null, [Validators.min(0), rolPetroRequerido]],
      correoPersonal: ['', [Validators.email, Validators.maxLength(100)]],
      correoInstitucional: ['', [Validators.email, Validators.maxLength(100)]],
      telefono: ['', Validators.maxLength(200)],
      movil: ['', Validators.maxLength(200)],
      codigoDactilar: ['', [Validators.pattern(/^[A-Za-z0-9]{6}$/)]],
      cobrarPrestamosPetro: [false],
      // ENTDNCNL: nacionalidad (texto libre, hasta 100). Opcional.
      nacionalidad: ['', [Validators.maxLength(100)]],
      // ENTDPEPX: «¿Es PEP?». Solo la casilla (sin cargo): marcada = 1, desmarcada = 0 al guardar.
      pep: [false],
      tieneCorreoPersonal: [0],
      tieneCorreoTrabajo: [0],
      tieneTelefono: [0],
      idCiudad: [''],
      tipoHidrocarburifica: [null as TipoHidrocarburifica | null],
      tipoVivienda: [null as TipoVivienda | null],
      estadoCivil: [null as EstadoCivil | null, Validators.required],
      sexo: [null as string | null, Validators.required],
      cargasFamiliares: [0, Validators.min(0)],
      sectorPublico: [0],
      porcentajeSimilitud: [0, [Validators.min(0), Validators.max(100)]],
      busqueda: [''],
      fechaNacimiento: [null as Date | null, Validators.required],
      fechaJubilacion: [null as Date | null],
      urlFotoLogo: [''],
      idEstado: [CodigoEstadoParticipe.NUEVO as number, Validators.required],
      migrado: [0],
      usuarioIngreso: [{ value: '', disabled: true }],
      fechaIngreso: [{ value: null, disabled: true }],
      usuarioModificacion: [{ value: '', disabled: true }],
      ipIngreso: [{ value: '', disabled: true }],
      ipModificacion: [{ value: '', disabled: true }]
    });

    // Formulario de Partícipe
    this.participeForm = this.fb.group({
      codigo: [{ value: null, disabled: true }],
      entidad: [null as Entidad | null],
      tipoParticipante: [null as TipoParticipe | null, Validators.required],
      tipoAporte: [null as TipoAporte | null],
      remuneracionUnificada: [0, Validators.min(0)],
      fechaIngresoTrabajo: [null as Date | null],
      lugarTrabajo: ['', Validators.maxLength(200)],
      unidadAdministrativa: ['', Validators.maxLength(200)],
      cargoActual: ['', Validators.maxLength(200)],
      nivelEstudios: ['', Validators.maxLength(100)],
      modalidadLaboral: [null as number | null],
      tituloProfesional: ['', Validators.maxLength(300)],
      ingresoAdicionalMensual: [0, Validators.min(0)],
      // PRTCTTEG: total de egresos mensuales. Opcional (vacío = 0); resta de la base de la capacidad de pago.
      totalEgresos: [null as number | null, Validators.min(0)],
      ingresoAdicionalActividad: ['', Validators.maxLength(200)],
      tipoCalificacion: [null],
      fechaIngresoFondo: [null as Date | null, Validators.required],
      estadoActual: [1],
      fechaFallecimiento: [null as Date | null],
      causaFallecimiento: ['', Validators.maxLength(200)],
      motivoSalida: ['', Validators.maxLength(200)],
      fechaSalida: [null as Date | null],
      estadoCesante: [0],
      fechaIngreso: [{ value: null, disabled: true }],
      idEstado: [1]
    });

    // El Código Petro (rol) depende de la filial elegida.
    enlazarRolPetro(this.entidadForm);

    // L-4: los datos obligatorios de la ficha no se exigen cuando la identificación es un RUC de persona jurídica.
    this.entidadForm.get('numeroIdentificacion')!.valueChanges.subscribe(valor => this.aplicarReglaPersonaJuridica(valor));

    // Formulario de Dirección
    this.direccionForm = this.fb.group({
      codigo: [null],
      descripcion: ['', Validators.maxLength(300)],
      referencia: ['', Validators.maxLength(200)],
      barrio: ['', Validators.maxLength(300)],
      ciudad: [null as Ciudad | null],
      callePrincipal: ['', Validators.maxLength(200)],
      calleSecundaria: ['', Validators.maxLength(200)],
      numero: ['', Validators.maxLength(50)],
      telefono: ['', Validators.maxLength(20)],
      celular: ['', Validators.maxLength(20)],
      estado: [1]
    });

    // Formulario de Cónyuge
    this.conyugeForm = this.fb.group({
      codigo: [null],
      nombres: ['', [Validators.required, Validators.maxLength(200)]],
      cedula: ['', Validators.maxLength(20)],
      correo: ['', [Validators.email, Validators.maxLength(100)]],
      estado: [1]
    });

    // Formulario de Referencia Familiar
    this.referenciaFamiliarForm = this.fb.group({
      codigo: [null],
      nombres: ['', [Validators.required, Validators.maxLength(200)]],
      cedula: ['', Validators.maxLength(20)],
      contacto: ['', Validators.maxLength(20)],
      parentesco: ['', Validators.maxLength(100)],
      estado: [1]
    });

    // Formulario de Referencia Personal
    this.referenciaPersonalForm = this.fb.group({
      codigo: [null],
      nombres: ['', [Validators.required, Validators.maxLength(200)]],
      cedula: ['', Validators.maxLength(20)],
      contacto: ['', Validators.maxLength(20)],
      parentesco: ['', Validators.maxLength(100)],
      estado: [1]
    });

    // Formulario de Cuenta Bancaria del Partícipe
    this.cuentaBancariaParticipeForm = this.fb.group({
      codigo: [null],
      bancoExterno: [null as BancoExterno | null, Validators.required],
      tipoCuenta: [null, Validators.required],
      numeroCuenta: ['', [Validators.required, Validators.maxLength(30)]],
      estado: [1]
    });

    // Formulario de Beneficiario (sepelio fase 2a) — todos los campos son editables, incluida
    // numeroIdentificacion (decisión del usuario). Lo único que no cambia nunca es a qué
    // partícipe pertenece (entidad), que ni siquiera está en este form.
    this.beneficiarioForm = this.fb.group({
      codigo: [null],
      nombre: ['', [Validators.required, Validators.maxLength(200)]],
      numeroIdentificacion: ['', [Validators.required, Validators.maxLength(20)]],
      bancoExterno: [null as BancoExterno | null, Validators.required],
      tipoCuenta: [null, Validators.required],
      numeroCuenta: ['', [Validators.required, Validators.maxLength(100)]],
      porcentaje: [null, [Validators.required, Validators.min(0.01), Validators.max(100)]],
      estado: [1]
    });
  }

  private cargarDatosIniciales(): void {
    this.loading.set(true);

    // Obtener códigos de la ruta
    const codigoEntidadParam = this.route.snapshot.queryParamMap.get('codigoEntidad');
    const codigoParticipeParam = this.route.snapshot.queryParamMap.get('codigoParticipe');

    if (codigoEntidadParam) this.codigoEntidad.set(+codigoEntidadParam);
    if (codigoParticipeParam) this.codigoParticipe.set(+codigoParticipeParam);

    // Cargar opciones de selects
    this.cargarOpcionesSelects();

    // Sin entidad: alta desde cero.
    if (!this.codigoEntidad()) {
      this.loading.set(false);
      return;
    }

    // Con entidad pero sin codigoParticipe: buscar el partícipe por la entidad. Si no tiene (el BE responde «no devolvió
    // ningún registro», que llega como error), se trata como lista vacía y se carga igual la entidad con sus hijos.
    if (!codigoParticipeParam) {
      const criterio = new DatosBusqueda();
      criterio.asignaValorConCampoPadre(TipoDatos.LONG, 'entidad', 'codigo', codigoEntidadParam!, TipoComandosBusqueda.IGUAL);
      this.participeService.selectByCriteria([criterio]).pipe(catchError(() => of([] as Participe[]))).subscribe((participes) => {
        const p = participes?.[0];
        if (p?.codigo) {
          this.codigoParticipe.set(p.codigo);
        }
        this.cargarDatosEdicion();
      });
      return;
    }

    this.cargarDatosEdicion();
  }

  private cargarOpcionesSelects(): void {
    this.loadingFiliales.set(true);
    this.loadingTiposId.set(true);
    this.loadingTiposParticipe.set(true);

    forkJoin({
      filiales: this.filialService.getAll(),
      tiposIdentificacion: this.tipoIdentificacionService.getAll(),
      tiposParticipe: this.tipoParticipeService.getAll(),
      estadosCivil: this.estadoCivilService.getAll(),
      tiposAporte: this.tipoAporteService.getAll(),
      bancoExternos: this.bancoExternoService.getAll(),
      ciudades: this.ciudadService.getAll()
    }).subscribe({
      next: (data) => {
        this.ciudadesOptions.set((data.ciudades || [])
          .filter(c => (c.estado ?? 1) === 1)
          .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es')));
        this.filialesOptions.set(data.filiales || []);
        this.tiposIdentificacionOptions.set(data.tiposIdentificacion || []);
        this.tiposParticipeOptions.set(data.tiposParticipe || []);
        this.estadosCivilOptions.set(data.estadosCivil || []);
        this.tiposAporteOptions.set(data.tiposAporte || []);
        this.bancoExternosOptions.set(data.bancoExternos || []);

        // Cargar tipos de cuenta bancaria desde rubro 23
        const fromCache = this.detalleRubroService.getDetallesByParent(23);
        if (fromCache && fromCache.length > 0) {
          this.tiposCuentaBancaria.set(fromCache);
        } else {
          this.detalleRubroService.getAll().subscribe(all => {
            this.tiposCuentaBancaria.set((all || []).filter(d => d.rubro?.codigoAlterno === 23));
          });
        }

        this.loadingFiliales.set(false);
        this.loadingTiposId.set(false);
        this.loadingTiposParticipe.set(false);
      },
      error: (err) => {
        this.hasError.set(true);
        this.errorMsg.set('Error al cargar las opciones. Por favor, recargue la página.');

        this.loadingFiliales.set(false);
        this.loadingTiposId.set(false);
        this.loadingTiposParticipe.set(false);
      }
    });
  }

  private cargarDatosEdicion(): void {
    const codigoEnt = this.codigoEntidad();
    const codigoPart = this.codigoParticipe();

    if (!codigoEnt) {
      this.loading.set(false);
      return;
    }

    // Cada fuente lleva su catchError: el BE responde «no devolvió ningún registro» como error cuando un hijo está
    // vacío, y un solo hijo sin filas no puede tumbar la carga de toda la ficha. El partícipe es opcional.
    const o = <T>(fuente: Observable<T>, vacio: T): Observable<T> => fuente.pipe(catchError(() => of(vacio)));

    forkJoin({
      entidad: o<Entidad | null>(this.entidadService.getById(codigoEnt.toString()), null),
      participe: codigoPart ? o<Participe | null>(this.participeService.getById(codigoPart.toString()), null) : of(null),
      direcciones: o<Direccion[] | null>(this.direccionService.getByParent(codigoEnt), []),
      conyuges: o<Conyuge[] | null>(this.conyugeService.getByParent(codigoEnt), []),
      referenciasFamiliares: o<ReferenciaFamiliar[] | null>(this.referenciaFamiliarService.getByParent(codigoEnt), []),
      referenciasPersonales: o<ReferenciaPersonal[] | null>(this.referenciaPersonalService.getByParent(codigoEnt), []),
      cuentasBancarias: o<CuentaBancariaParticipe[] | null>(this.cuentaBancariaParticipeService.getByParent(codigoEnt), []),
      beneficiarios: o<CuentaBancariaBeneficiario[]>(this.cuentaBancariaBeneficiarioService.porEntidad(codigoEnt), [])
    }).subscribe({
      next: (data) => {
        if (!data.entidad) {
          this.hasError.set(true);
          this.errorMsg.set('No se encontró la entidad. Verifique el código e intente nuevamente.');
          this.loading.set(false);
          return;
        }
        if (data.entidad) {
          this.entidadActual.set(data.entidad);
          this.cargarDatosEnFormularioEntidad(data.entidad);
          this.buscarExterPorCedula(data.entidad.numeroIdentificacion);
        }
        if (data.participe) {
          this.participeActual.set(data.participe);
          this.cargarDatosEnFormularioParticipe(data.participe);
        }
        // Domicilio vigente (regla única con el BE; ver domicilioVigente)
        const dirs = data.direcciones || [];
        const dirPrincipal = this.domicilioVigente(dirs);
        if (dirPrincipal) {
          this.direccionActual.set(dirPrincipal);
          this.cargarDatosEnFormularioDireccion(dirPrincipal);
        }
        this.conyuges.set(data.conyuges || []);
        this.referenciasFamiliares.set(data.referenciasFamiliares || []);
        this.referenciasPersonales.set(data.referenciasPersonales || []);
        this.cuentasBancariasParticipe.set(data.cuentasBancarias || []);
        this.cargarCertificadosCuentasBancarias(data.cuentasBancarias || []);
        this.beneficiariosParticipe.set(data.beneficiarios || []);
        this.cargarCertificadosBeneficiarios(data.beneficiarios || []);

        this.loading.set(false);
      },
      error: (err) => {
        this.hasError.set(true);
        this.errorMsg.set('Error al cargar los datos. Por favor, intente nuevamente.');
        this.loading.set(false);
      }
    });
  }

  private cargarDatosEnFormularioEntidad(entidad: Entidad): void {
    this.entidadForm.patchValue({
      codigo: entidad.codigo,
      filial: entidad.filial,
      tipoIdentificacion: entidad.tipoIdentificacion,
      numeroIdentificacion: entidad.numeroIdentificacion || '',
      razonSocial: entidad.razonSocial || '',
      nombreComercial: entidad.nombreComercial || '',
      rolPetroComercial: entidad.rolPetroComercial || null,
      correoPersonal: entidad.correoPersonal || '',
      correoInstitucional: entidad.correoInstitucional || '',
      telefono: entidad.telefono || '',
      movil: entidad.movil || '',
      codigoDactilar: entidad.codigoDactilar || '',
      cobrarPrestamosPetro: Number(entidad.cobrarPrestamosPetro) === 1,
      nacionalidad: entidad.nacionalidad || '',
      pep: Number(entidad.pep) === 1,
      tieneCorreoPersonal: entidad.tieneCorreoPersonal || 0,
      tieneCorreoTrabajo: entidad.tieneCorreoTrabajo || 0,
      tieneTelefono: entidad.tieneTelefono || 0,
      idCiudad: entidad.idCiudad || '',
      tipoHidrocarburifica: entidad.tipoHidrocarburifica,
      tipoVivienda: entidad.tipoVivienda,
      estadoCivil: entidad.estadoCivil || null,
      sexo: entidad.sexo ?? null,
      cargasFamiliares: entidad.cargasFamiliares || 0,
      sectorPublico: entidad.sectorPublico || 0,
      porcentajeSimilitud: entidad.porcentajeSimilitud || 0,
      busqueda: entidad.busqueda || '',
      fechaNacimiento: this.funcionesDatosService.convertirFechaDesdeBackend(entidad.fechaNacimiento),
      urlFotoLogo: entidad.urlFotoLogo || '',
      idEstado: entidad.idEstado || 1,
      migrado: entidad.migrado || 0,
      usuarioIngreso: entidad.usuarioIngreso || '',
      fechaIngreso: this.funcionesDatosService.convertirFechaDesdeBackend(entidad.fechaIngreso),
      usuarioModificacion: entidad.usuarioModificacion || '',
      ipIngreso: entidad.ipIngreso || '',
      ipModificacion: entidad.ipModificacion || ''
    });

    // Última actualización (pedido 9): la sella el backend sobre ENTD y la trae `GET /entd/getId`
    // como `ultimaActualizacion`/`usuarioUltimaActualizacion` — no los campos legados
    // `fechaModificacion`/`usuarioModificacion`, que nunca se llegaron a escribir.
    this.ultimaModif.set({
      usuario: entidad.usuarioUltimaActualizacion || '',
      fecha: this.funcionesDatosService.convertirFechaDesdeBackend(entidad.ultimaActualizacion)
    });
  }

  private cargarDatosEnFormularioParticipe(participe: Participe): void {
    this.participeForm.patchValue({
      codigo: participe.codigo,
      entidad: participe.entidad,
      tipoParticipante: participe.tipoParticipante,
      tipoAporte: participe.tipoAporte || null,
      remuneracionUnificada: participe.remuneracionUnificada || 0,
      fechaIngresoTrabajo: this.funcionesDatosService.convertirFechaDesdeBackend(participe.fechaIngresoTrabajo),
      lugarTrabajo: participe.lugarTrabajo || '',
      unidadAdministrativa: participe.unidadAdministrativa || '',
      cargoActual: participe.cargoActual || '',
      nivelEstudios: participe.nivelEstudios || '',
      modalidadLaboral: participe.modalidadLaboral ?? null,
      tituloProfesional: participe.tituloProfesional || '',
      ingresoAdicionalMensual: participe.ingresoAdicionalMensual || 0,
      totalEgresos: participe.totalEgresos ?? null,
      ingresoAdicionalActividad: participe.ingresoAdicionalActividad || '',
      tipoCalificacion: participe.tipoCalificacion || null,
      fechaIngresoFondo: this.funcionesDatosService.convertirFechaDesdeBackend(participe.fechaIngresoFondo),
      estadoActual: participe.estadoActual || 1,
      fechaFallecimiento: this.funcionesDatosService.convertirFechaDesdeBackend(participe.fechaFallecimiento),
      causaFallecimiento: participe.causaFallecimiento || '',
      motivoSalida: participe.motivoSalida || '',
      fechaSalida: this.funcionesDatosService.convertirFechaDesdeBackend(participe.fechaSalida),
      estadoCesante: participe.estadoCesante || 0,
      fechaIngreso: this.funcionesDatosService.convertirFechaDesdeBackend(participe.fechaIngreso),
      idEstado: participe.idEstado || 1
    });
  }

  /** Devuelve la ciudad del catálogo (con provincia) que corresponde a la de la dirección; si aún no cargó, la misma. */
  private ciudadDeLista(c?: Ciudad | null): Ciudad | null {
    if (!c) return null;
    return this.ciudadesOptions().find(x => x.codigo === c.codigo) || c;
  }

  /**
   * Domicilio vigente (misma regla del BE, DISENO-DIRECCION-DOMICILIO-UNICA-Y-CIUDAD §2): activa y no de
   * trabajo; la de porDefecto=1 de menor código; si ninguna está por defecto, la de menor código.
   */
  private domicilioVigente(dirs: Direccion[]): Direccion | null {
    const porCodigo = (a: Direccion, b: Direccion) => (a.codigo ?? 0) - (b.codigo ?? 0);
    const domicilios = (dirs || []).filter(d => d.trabajo !== 1 && (d.estado ?? 1) === 1).sort(porCodigo);
    return domicilios.find(d => d.porDefecto === 1) || domicilios[0] || null;
  }

  private cargarDatosEnFormularioDireccion(direccion: Direccion): void {
    this.direccionForm.patchValue({
      codigo: direccion.codigo,
      descripcion: direccion.descripcion || '',
      referencia: direccion.referencia || '',
      barrio: direccion.barrio || '',
      ciudad: this.ciudadDeLista(direccion.ciudad),
      callePrincipal: (direccion as any).callePrincipal || '',
      calleSecundaria: (direccion as any).calleSecundaria || '',
      numero: (direccion as any).numero || '',
      telefono: direccion.telefono || '',
      celular: direccion.celular || '',
      estado: direccion.estado ?? 1
    });
  }

  guardar(): void {
    if (!this.isFormValid()) {
      return;
    }

    this.saving.set(true);

    const entidadData = this.prepararDatosEntidad();
    const usuario = usuarioSesion();

    const entidadObservable = this.modoEdicion()
      ? this.entidadService.update(entidadData, usuario)
      : this.entidadService.add(entidadData, usuario);

    entidadObservable.subscribe({
      next: (entidadGuardada: Entidad | null) => {
        if (entidadGuardada) {
          // La entidad ya existe: de aquí en adelante la pantalla es de edición (un segundo clic no la duplica).
          this.entidadActual.set(entidadGuardada);
          if (!this.codigoEntidad() && entidadGuardada.codigo) this.codigoEntidad.set(entidadGuardada.codigo);
          const participeData = this.prepararDatosParticipe(entidadGuardada);
          // Add o update según exista la fila de partícipe (no según haya entidad): una entidad sin PRTC crea el partícipe.
          const participeObservable = this.participeActual()?.codigo
            ? this.participeService.update(participeData, usuario)
            : this.participeService.add(participeData, usuario);

          participeObservable.subscribe({
            next: (participeGuardado) => {
              if (participeGuardado?.codigo) {
                this.participeActual.set(participeGuardado);
                this.codigoParticipe.set(participeGuardado.codigo);
                this.participeForm.patchValue({ codigo: participeGuardado.codigo });
              }
              // Guardar dirección si el formulario tiene datos
              this.guardarDireccion(entidadGuardada);
            },
            error: (err) => {
              this.hasError.set(true);
              this.errorMsg.set(mensajeErrorGuardadoFicha(err, 'Error al guardar los datos del partícipe'));
              this.saving.set(false);
            }
          });
        }
      },
      error: (err) => {
        this.hasError.set(true);
        this.errorMsg.set(mensajeErrorGuardadoFicha(err, 'Error al guardar los datos de la entidad'));
        this.saving.set(false);
      }
    });
  }

  private guardarDireccion(entidad: Entidad): void {
    const dirFormValue = this.direccionForm.getRawValue();
    const tieneDatos = dirFormValue.descripcion || dirFormValue.callePrincipal || dirFormValue.calleSecundaria || dirFormValue.barrio;

    if (!tieneDatos) {
      this.saving.set(false);
      this.mostrarExito();
      this.refrescarUltimaActualizacion();
      return;
    }

    // Solo el código: ver el comentario de `prepararDatosParticipe()` — mandar la Entidad
    // completa como FK anidada rompe la deserialización de Jackson (confirmado con un PUT real).
    const ciudad = dirFormValue.ciudad as Ciudad | null;
    if (ciudad?.codigo == null) {
      // No debería llegar aquí (el botón está deshabilitado sin ciudad), pero nunca se manda ciudad.codigo sobre null.
      this.saving.set(false);
      return;
    }
    const dirData = { ...dirFormValue, barrio: dirFormValue.barrio?.trim() || null, entidad: { codigo: entidad.codigo }, ciudad: { codigo: ciudad.codigo }, porDefecto: 1, trabajo: 0 };
    const usuario = usuarioSesion();
    const dirObs = dirFormValue.codigo
      ? this.direccionService.update(dirData, usuario)
      : this.direccionService.add(dirData, usuario);

    dirObs.subscribe({
      next: (dir) => {
        if (dir) this.direccionActual.set(dir);
        this.saving.set(false);
        this.mostrarExito();
        this.refrescarUltimaActualizacion();
      },
      error: () => {
        this.saving.set(false);
        this.mostrarExito(); // igual mostramos éxito aunque la dirección falle
        this.refrescarUltimaActualizacion();
      }
    });
  }

  private getNombreUsuario(): string {
    return usuarioSesion();
  }

  /**
   * Refresca "última actualización" leyendo `GET /entd/getId` (pedido 9).
   *
   * Antes esto hacía un `PUT /entd` aparte con `{...entidadActual(), usuarioModificacion}` para
   * sellar la auditoría a mano. Ya no hace falta: cada guardado de esta pantalla manda `?usuario=`
   * en su propio POST/PUT (Entidad, Partícipe, Dirección, Cónyuge, Referencias, Cuenta bancaria) y
   * el backend sella `ultimaActualizacion`/`usuarioUltimaActualizacion` sobre ENTD en la misma
   * transacción de ESE guardado — un PUT extra encima solo duplicaba trabajo y, peor, reenviaba
   * una foto vieja de `entidadActual()` que podía pisar campos que otra pestaña ya había cambiado.
   * Sigue haciendo falta después de un DELETE (cónyuge/referencias), que no lleva `?usuario=`.
   */
  private refrescarUltimaActualizacion(): void {
    const entidad = this.entidadActual();
    if (!entidad) return;
    this.entidadService.getById(String(entidad.codigo)).subscribe((fresca) => {
      if (!fresca) return;
      this.entidadActual.set(fresca);
      this.ultimaModif.set({
        usuario: fresca.usuarioUltimaActualizacion || '',
        fecha: this.funcionesDatosService.convertirFechaDesdeBackend(fresca.ultimaActualizacion)
      });
    });
  }

  private mostrarExito(): void {
    this.snackBar.open('Registro actualizado con éxito', 'Cerrar', {
      duration: 4000,
      horizontalPosition: 'center',
      verticalPosition: 'top',
      panelClass: ['snack-success']
    });
  }

  // ─── CÓNYUGE ───────────────────────────────────────────────
  nuevoConyuge(): void {
    this.conyugeForm.reset({ estado: 1 });
    this.modoConyugeForm.set('nuevo');
  }

  editarConyuge(c: Conyuge): void {
    this.conyugeForm.patchValue({ ...c });
    this.modoConyugeForm.set('editar');
  }

  guardarConyuge(): void {
    if (this.conyugeForm.invalid) return;
    const entidad = this.entidadActual();
    if (!entidad) return;
    this.savingSubEntidad.set(true);
    // Solo el código de la entidad — ver el comentario de `prepararDatosParticipe()`.
    const data = { ...this.conyugeForm.getRawValue(), entidad: { codigo: entidad.codigo } };
    const usuario = usuarioSesion();
    const obs = data.codigo
      ? this.conyugeService.update(data, usuario)
      : this.conyugeService.add(data, usuario);
    obs.subscribe({
      next: () => {
        this.conyugeService.getByParent(entidad.codigo).subscribe(list => {
          this.conyuges.set(list || []);
        });
        this.refrescarUltimaActualizacion();
        this.modoConyugeForm.set(null);
        this.savingSubEntidad.set(false);
      },
      error: () => this.savingSubEntidad.set(false)
    });
  }

  eliminarConyuge(id: number): void {
    if (!confirm('¿Eliminar este cónyuge?')) return;
    this.conyugeService.delete(id).subscribe(() => {
      this.conyuges.update(list => list.filter(c => c.codigo !== id));
      this.refrescarUltimaActualizacion();
    });
  }

  cancelarConyuge(): void { this.modoConyugeForm.set(null); }

  // ─── REFERENCIAS FAMILIARES ─────────────────────────────────
  nuevaReferenciaFamiliar(): void {
    this.referenciaFamiliarForm.reset({ estado: 1 });
    this.modoRefFamiliarForm.set('nuevo');
  }

  editarReferenciaFamiliar(r: ReferenciaFamiliar): void {
    this.referenciaFamiliarForm.patchValue({ ...r });
    this.modoRefFamiliarForm.set('editar');
  }

  guardarReferenciaFamiliar(): void {
    if (this.referenciaFamiliarForm.invalid) return;
    const entidad = this.entidadActual();
    if (!entidad) return;
    this.savingSubEntidad.set(true);
    // Solo el código de la entidad — ver el comentario de `prepararDatosParticipe()`.
    const data = { ...this.referenciaFamiliarForm.getRawValue(), entidad: { codigo: entidad.codigo } };
    const usuario = usuarioSesion();
    const obs = data.codigo
      ? this.referenciaFamiliarService.update(data, usuario)
      : this.referenciaFamiliarService.add(data, usuario);
    obs.subscribe({
      next: () => {
        this.referenciaFamiliarService.getByParent(entidad.codigo).subscribe(list => {
          this.referenciasFamiliares.set(list || []);
        });
        this.refrescarUltimaActualizacion();
        this.modoRefFamiliarForm.set(null);
        this.savingSubEntidad.set(false);
      },
      error: () => this.savingSubEntidad.set(false)
    });
  }

  eliminarReferenciaFamiliar(id: number): void {
    if (!confirm('¿Eliminar esta referencia familiar?')) return;
    this.referenciaFamiliarService.delete(id).subscribe(() => {
      this.referenciasFamiliares.update(list => list.filter(r => r.codigo !== id));
      this.refrescarUltimaActualizacion();
    });
  }

  cancelarReferenciaFamiliar(): void { this.modoRefFamiliarForm.set(null); }

  // ─── REFERENCIAS PERSONALES ─────────────────────────────────
  nuevaReferenciaPersonal(): void {
    this.referenciaPersonalForm.reset({ estado: 1 });
    this.modoRefPersonalForm.set('nuevo');
  }

  editarReferenciaPersonal(r: ReferenciaPersonal): void {
    this.referenciaPersonalForm.patchValue({ ...r });
    this.modoRefPersonalForm.set('editar');
  }

  guardarReferenciaPersonal(): void {
    if (this.referenciaPersonalForm.invalid) return;
    const entidad = this.entidadActual();
    if (!entidad) return;
    this.savingSubEntidad.set(true);
    // Solo el código de la entidad — ver el comentario de `prepararDatosParticipe()`.
    const data = { ...this.referenciaPersonalForm.getRawValue(), entidad: { codigo: entidad.codigo } };
    const usuario = usuarioSesion();
    const obs = data.codigo
      ? this.referenciaPersonalService.update(data, usuario)
      : this.referenciaPersonalService.add(data, usuario);
    obs.subscribe({
      next: () => {
        this.referenciaPersonalService.getByParent(entidad.codigo).subscribe(list => {
          this.referenciasPersonales.set(list || []);
        });
        this.refrescarUltimaActualizacion();
        this.modoRefPersonalForm.set(null);
        this.savingSubEntidad.set(false);
      },
      error: () => this.savingSubEntidad.set(false)
    });
  }

  eliminarReferenciaPersonal(id: number): void {
    if (!confirm('¿Eliminar esta referencia personal?')) return;
    this.referenciaPersonalService.delete(id).subscribe(() => {
      this.referenciasPersonales.update(list => list.filter(r => r.codigo !== id));
      this.refrescarUltimaActualizacion();
    });
  }

  cancelarReferenciaPersonal(): void { this.modoRefPersonalForm.set(null); }

  // ─── CUENTAS BANCARIAS PARTÍCIPE ────────────────────────────
  nuevaCuentaBancaria(): void {
    this.cuentaBancariaParticipeForm.reset({ estado: 1 });
    this.certificadoCuentaBancaria.set(null);
    this.modoCuentaBancariaForm.set('nuevo');
  }

  editarCuentaBancaria(cb: CuentaBancariaParticipe): void {
    this.cuentaBancariaParticipeForm.patchValue({ ...cb });
    // Editar no vuelve a pedir el certificado: ya quedó archivado al registrar la cuenta.
    this.certificadoCuentaBancaria.set(null);
    this.modoCuentaBancariaForm.set('editar');
  }

  /**
   * No se puede registrar una cuenta bancaria sin certificado. Solo aplica al alta: editar sigue
   * usando `update()`, que no toca el certificado ya archivado.
   */
  get faltaCertificadoCuentaBancaria(): boolean {
    return this.modoCuentaBancariaForm() === 'nuevo' && !this.certificadoCuentaBancaria();
  }

  /** Se valida al elegir el archivo, no al guardar: así el mensaje aparece de inmediato. */
  onCertificadoCuentaBancariaSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (file) {
      const problema = this.problemaDelCertificadoCuentaBancaria(file);
      if (problema) {
        input.value = '';
        this.snackBar.open(problema, 'Cerrar', { duration: 5000 });
        return;
      }
    }

    this.certificadoCuentaBancaria.set(file);
  }

  quitarCertificadoCuentaBancaria(): void {
    this.certificadoCuentaBancaria.set(null);
  }

  /** Solo PDF, máximo 10 MB (el mismo tope que ya valida `FileService` del lado del cliente). */
  private problemaDelCertificadoCuentaBancaria(file: File): string | null {
    if (!/\.pdf$/i.test(file.name)) {
      return 'El certificado bancario debe ser un archivo PDF (.pdf).';
    }
    if (!this.fileService.validateFileSize(file.size)) {
      return `El certificado bancario supera el tamaño máximo de ${this.fileService.formatFileSize(this.fileService.getMaxFileSize())}.`;
    }
    return null;
  }

  guardarCuentaBancaria(): void {
    if (this.cuentaBancariaParticipeForm.invalid) return;
    const entidad = this.entidadActual();
    if (!entidad) return;

    const esNuevo = this.modoCuentaBancariaForm() === 'nuevo';
    const certificado = this.certificadoCuentaBancaria();
    // El botón ya queda deshabilitado sin certificado; esto es el guardarraíl del lado del código.
    if (esNuevo && !certificado) return;

    this.savingSubEntidad.set(true);
    // Solo el código de la entidad — ver el comentario de `prepararDatosParticipe()`. No afecta a
    // `addConCertificado()`: arma su propio FormData y ya extraía solo `.entidad.codigo`.
    const data = { ...this.cuentaBancariaParticipeForm.getRawValue(), entidad: { codigo: entidad.codigo } };

    // Alta: multipart con certificado, POST /cnbp/conCertificado (POST /cnbp de siempre quedó
    // bloqueado para creación del lado del backend). Edición: sigue igual, PUT /cnbp de siempre
    // — no lleva certificado.
    const obs = data.codigo
      ? this.cuentaBancariaParticipeService.update(data, usuarioSesion())
      : this.cuentaBancariaParticipeService.addConCertificado(data, certificado!, this.getNombreUsuario());

    obs.subscribe({
      next: () => {
        this.cuentaBancariaParticipeService.getByParent(entidad.codigo).subscribe(list => {
          this.cuentasBancariasParticipe.set(list || []);
          this.cargarCertificadosCuentasBancarias(list || []);
        });
        this.refrescarUltimaActualizacion();
        this.modoCuentaBancariaForm.set(null);
        this.certificadoCuentaBancaria.set(null);
        this.savingSubEntidad.set(false);
      },
      error: () => this.savingSubEntidad.set(false)
    });
  }

  eliminarCuentaBancaria(id: number): void {
    if (!confirm('¿Eliminar esta cuenta bancaria?')) return;
    this.cuentaBancariaParticipeService.delete(id).subscribe(() => {
      this.cuentasBancariasParticipe.update(list => list.filter(c => c.codigo !== id));
      this.certificadosPorCuenta.update(mapa => {
        const { [id]: _omitido, ...resto } = mapa;
        return resto;
      });
      this.refrescarUltimaActualizacion();
    });
  }

  cancelarCuentaBancaria(): void {
    this.modoCuentaBancariaForm.set(null);
    this.certificadoCuentaBancaria.set(null);
  }

  /**
   * Consulta los metadatos del certificado de cada cuenta en paralelo (`GET
   * /cnbp/{id}/certificado`), para decidir por fila si se muestra "Ver certificado". El propio
   * servicio ya traduce el 404 esperado ("sin certificado") a `null` — acá no hay nada que
   * ramificar por error.
   */
  private cargarCertificadosCuentasBancarias(cuentas: CuentaBancariaParticipe[]): void {
    if (!cuentas.length) {
      this.certificadosPorCuenta.set({});
      return;
    }
    forkJoin(
      cuentas.map(cb =>
        this.cuentaBancariaParticipeService.obtenerCertificado(cb.codigo)
      )
    ).subscribe(resultados => {
      const mapa: Record<number, AdjuntoCertificadoCnbp | null> = {};
      cuentas.forEach((cb, i) => { mapa[cb.codigo] = resultados[i]; });
      this.certificadosPorCuenta.set(mapa);
    });
  }

  /** Ver/descargar el certificado bancario de una cuenta ya registrada. */
  descargarCertificadoCuentaBancaria(cb: CuentaBancariaParticipe): void {
    const certificado = this.certificadosPorCuenta()[cb.codigo];
    if (!certificado || this.descargandoCertificado() != null) return;
    this.descargandoCertificado.set(cb.codigo);
    this.cuentaBancariaParticipeService.descargarCertificado(cb.codigo).subscribe({
      next: (blob) => {
        this.descargandoCertificado.set(null);
        guardarArchivo(blob, certificado.nombreArchivo || `certificado-cuenta-${cb.codigo}.pdf`);
      },
      error: () => {
        this.descargandoCertificado.set(null);
        this.snackBar.open('No se pudo descargar el certificado bancario.', 'Cerrar', { duration: 5000 });
      },
    });
  }

  // ─── BENEFICIARIOS (sepelio fase 2a) ────────────────────────
  nuevoBeneficiario(): void {
    this.beneficiarioForm.reset({ estado: 1 });
    this.certificadoBeneficiario.set(null);
    this.modoBeneficiarioForm.set('nuevo');
  }

  editarBeneficiario(b: CuentaBancariaBeneficiario): void {
    this.beneficiarioForm.patchValue({ ...b });
    // Todos los campos son editables por PUT, incluida numeroIdentificacion (decisión del
    // usuario) — entidad ni siquiera está en el form, así que no hay riesgo de reasignarla.
    this.certificadoBeneficiario.set(null);
    this.modoBeneficiarioForm.set('editar');
  }

  /** No se puede registrar un beneficiario sin certificado. Editar no vuelve a pedirlo. */
  get faltaCertificadoBeneficiario(): boolean {
    return this.modoBeneficiarioForm() === 'nuevo' && !this.certificadoBeneficiario();
  }

  /** Se valida al elegir el archivo, no al guardar: así el mensaje aparece de inmediato. */
  onCertificadoBeneficiarioSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (file) {
      const problema = this.problemaDelCertificadoBeneficiario(file);
      if (problema) {
        input.value = '';
        this.snackBar.open(problema, 'Cerrar', { duration: 5000 });
        return;
      }
    }

    this.certificadoBeneficiario.set(file);
  }

  quitarCertificadoBeneficiario(): void {
    this.certificadoBeneficiario.set(null);
  }

  /** Solo PDF, máximo 10 MB (§5 del contrato — mismo tope que valida `FileService`). */
  private problemaDelCertificadoBeneficiario(file: File): string | null {
    if (!/\.pdf$/i.test(file.name)) {
      return 'El certificado bancario debe ser un archivo PDF (.pdf).';
    }
    if (!this.fileService.validateFileSize(file.size)) {
      return `El certificado bancario supera el tamaño máximo de ${this.fileService.formatFileSize(this.fileService.getMaxFileSize())}.`;
    }
    return null;
  }

  guardarBeneficiario(): void {
    if (this.beneficiarioForm.invalid) return;
    const entidad = this.entidadActual();
    if (!entidad) return;

    const esNuevo = this.modoBeneficiarioForm() === 'nuevo';
    const certificado = this.certificadoBeneficiario();
    // El botón ya queda deshabilitado sin certificado; esto es el guardarraíl del lado del código.
    if (esNuevo && !certificado) return;

    this.savingSubEntidad.set(true);
    const data = { ...this.beneficiarioForm.getRawValue(), entidad: { codigo: entidad.codigo } };

    // Alta: multipart con certificado, POST /cbbp/conCertificado (único camino de alta, §3.2).
    // Edición: PUT /cbbp de siempre — no lleva certificado.
    const obs = esNuevo
      ? this.cuentaBancariaBeneficiarioService.addConCertificado(data, certificado!, this.getNombreUsuario())
      : this.cuentaBancariaBeneficiarioService.update(data);

    obs.subscribe({
      next: () => {
        this.cuentaBancariaBeneficiarioService.porEntidad(entidad.codigo).subscribe(list => {
          this.beneficiariosParticipe.set(list || []);
          this.cargarCertificadosBeneficiarios(list || []);
        });
        this.refrescarUltimaActualizacion();
        this.modoBeneficiarioForm.set(null);
        this.certificadoBeneficiario.set(null);
        this.savingSubEntidad.set(false);
      },
      error: (err) => {
        this.savingSubEntidad.set(false);
        // 409 = ya existe otro beneficiario con esa identificación para este partícipe (§3.3, y
        // ahora también aplica al PUT porque numeroIdentificacion pasó a ser editable).
        this.snackBar.open(err?.mensaje || 'No se pudo guardar el beneficiario.', 'Cerrar', { duration: 6000 });
      }
    });
  }

  /**
   * Inactiva al beneficiario (`estado = 2` vía `PUT`), sin borrar el registro. Queda junto a
   * «Eliminar» — las dos acciones conviven: desactivar preserva el historial, eliminar lo borra
   * de verdad (decisión del usuario, ver `eliminarBeneficiario()`).
   */
  desactivarBeneficiario(b: CuentaBancariaBeneficiario): void {
    if (!confirm(`¿Desactivar al beneficiario ${b.nombre}?`)) return;
    const data = { ...b, estado: 2 };
    this.cuentaBancariaBeneficiarioService.update(data).subscribe({
      next: () => {
        this.beneficiariosParticipe.update(list =>
          list.map(x => x.codigo === b.codigo ? { ...x, estado: 2 } : x)
        );
        this.refrescarUltimaActualizacion();
      },
      error: (err) => {
        this.snackBar.open(err?.mensaje || 'No se pudo desactivar el beneficiario.', 'Cerrar', { duration: 5000 });
      }
    });
  }

  /**
   * Elimina de verdad al beneficiario (`DELETE /cbbp/{id}`), certificado adjunto incluido —
   * decisión del usuario, distinta de «Desactivar» (que preserva el registro). El backend puede
   * responder 409 (p. ej. un beneficiario que ya cobró): se muestra el mensaje del cuerpo tal cual.
   */
  eliminarBeneficiario(b: CuentaBancariaBeneficiario): void {
    if (!confirm(`¿Eliminar al beneficiario ${b.nombre}? Esto borra también su certificado bancario adjunto. Esta acción no se puede deshacer.`)) return;
    this.cuentaBancariaBeneficiarioService.delete(b.codigo).subscribe({
      next: () => {
        this.beneficiariosParticipe.update(list => list.filter(x => x.codigo !== b.codigo));
        this.certificadosPorBeneficiario.update(mapa => {
          const { [b.codigo]: _omitido, ...resto } = mapa;
          return resto;
        });
        this.refrescarUltimaActualizacion();
      },
      error: (err) => {
        this.snackBar.open(err?.mensaje || 'No se pudo eliminar el beneficiario.', 'Cerrar', { duration: 5000 });
      }
    });
  }

  /**
   * Consulta los metadatos del certificado de cada beneficiario en paralelo (`GET
   * /cbbp/{id}/certificado`), para decidir por fila si se muestra "Ver certificado". El propio
   * servicio ya traduce el 404 esperado ("sin certificado") a `null` — acá no hay nada que
   * ramificar por error.
   */
  private cargarCertificadosBeneficiarios(beneficiarios: CuentaBancariaBeneficiario[]): void {
    if (!beneficiarios.length) {
      this.certificadosPorBeneficiario.set({});
      return;
    }
    forkJoin(
      beneficiarios.map(b => this.cuentaBancariaBeneficiarioService.obtenerCertificado(b.codigo))
    ).subscribe(resultados => {
      const mapa: Record<number, AdjuntoCertificadoCbbp | null> = {};
      beneficiarios.forEach((b, i) => { mapa[b.codigo] = resultados[i]; });
      this.certificadosPorBeneficiario.set(mapa);
    });
  }

  /** Ver/descargar el certificado bancario de un beneficiario ya registrado. */
  descargarCertificadoBeneficiario(b: CuentaBancariaBeneficiario): void {
    const certificado = this.certificadosPorBeneficiario()[b.codigo];
    if (!certificado || this.descargandoCertificadoBeneficiario() != null) return;
    this.descargandoCertificadoBeneficiario.set(b.codigo);
    this.cuentaBancariaBeneficiarioService.descargarCertificado(b.codigo).subscribe({
      next: (blob) => {
        this.descargandoCertificadoBeneficiario.set(null);
        guardarArchivo(blob, certificado.nombreArchivo || `certificado-beneficiario-${b.codigo}.pdf`);
      },
      error: () => {
        this.descargandoCertificadoBeneficiario.set(null);
        this.snackBar.open('No se pudo descargar el certificado bancario.', 'Cerrar', { duration: 5000 });
      },
    });
  }

  cancelarBeneficiario(): void {
    this.modoBeneficiarioForm.set(null);
    this.certificadoBeneficiario.set(null);
  }

  // ─── PATRÓN DATEPICKER ESTÁNDAR ─────────────────────────────
  /** Captura el texto tal como lo escribe el usuario antes de que Material lo procese */
  capturarFechaRaw(event: Event, key: string): void {
    this._rawFechas[key] = (event.target as HTMLInputElement).value;
  }

  /** Al salir del campo: parsea el texto crudo dd/MM/yyyy, actualiza el control y fuerza el formato en el DOM */
  syncFechaFromRaw(event: FocusEvent, key: string, grupo: 'entidad' | 'participe', campo: string, inputRef: ElementRef): void {
    const rawValue = (this._rawFechas[key] || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechas[key] = '';
    if (!rawValue) return;
    const fg = grupo === 'entidad' ? this.entidadForm : this.participeForm;
    this._aplicarFechaAlControl(rawValue, fg.get(campo), inputRef);
  }

  /** Cuando el usuario selecciona una fecha desde el picker*/
  onFechaPickerChange(date: Date | null, grupo: 'entidad' | 'participe', campo: string, inputRef: ElementRef): void {
    if (!date) return;
    const fg = grupo === 'entidad' ? this.entidadForm : this.participeForm;
    const ctrl = fg.get(campo);
    ctrl?.setValue(date, { emitEvent: false });
    const formatted = this.funcionesDatosService.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
    setTimeout(() => {
      if (inputRef?.nativeElement) inputRef.nativeElement.value = formatted;
    });
  }

  /** Helper privado: parsea dd/MM/yyyy y aplica al AbstractControl + DOM */
  private _aplicarFechaAlControl(rawValue: string, ctrl: AbstractControl | null, inputRef: ElementRef): void {
    if (!ctrl) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]);
    const mes = Number(parts[1]) - 1;
    const anio = Number(parts[2]);
    const valido = !isNaN(dia) && dia >= 1 && dia <= 31
      && !isNaN(mes) && mes >= 0 && mes <= 11
      && !isNaN(anio) && anio >= 1000 && anio <= 9999;
    if (!valido) return;
    const date = new Date(anio, mes, dia);
    if (date.getFullYear() !== anio || date.getMonth() !== mes || date.getDate() !== dia) return;
    const formatted = this.funcionesDatosService.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
    ctrl.setValue(date, { emitEvent: false });
    ctrl.setErrors(null);
    ctrl.markAsUntouched();
    setTimeout(() => {
      if (inputRef?.nativeElement) inputRef.nativeElement.value = formatted;
    });
  }

  // ─── EXTER HISTÓRICO ────────────────────────────────────────
  private buscarExterPorCedula(cedula: string | null | undefined): void {
    if (!cedula) return;
    this.loadingExter.set(true);

    // Intento 1: selectByCriteria por cédula (PK de EXTER)
    const criterio = new DatosBusqueda();
    criterio.asignaUnCampoSinTrunc(TipoDatos.STRING, 'cedula', cedula, TipoComandosBusqueda.IGUAL);
    this.exterService.selectByCriteria([criterio]).subscribe({
      next: (lista) => {
        const resultado = Array.isArray(lista) && lista.length > 0 ? lista[0] : null;
        if (resultado) {
          this.exterData.set(resultado);
          this.loadingExter.set(false);
        } else {
          // Intento 2: getById directo con la cédula como id
          this.exterService.getById(cedula).subscribe({
            next: (exter) => {
              this.exterData.set(exter ?? null);
              this.loadingExter.set(false);
            },
            error: () => {
              this.exterData.set(null);
              this.loadingExter.set(false);
            }
          });
        }
      },
      error: () => {
        // Fallback: getById directo
        this.exterService.getById(cedula).subscribe({
          next: (exter) => {
            this.exterData.set(exter ?? null);
            this.loadingExter.set(false);
          },
          error: () => {
            this.exterData.set(null);
            this.loadingExter.set(false);
          }
        });
      }
    });
  }

  verDatosHistoricos(): void {
    const exter = this.exterData();
    if (!exter) return;
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_HISTORICO_DE_EXTERNOS,
      () => {
        this.dialog.open(ExterHistoricoDialogComponent, {
          data: { exter },
          width: '820px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          disableClose: false
        });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  getNombreTipoCuenta(codigoAlterno: number): string {
    return this.tiposCuentaBancaria().find(t => t.codigoAlterno === codigoAlterno)?.descripcion ?? String(codigoAlterno);
  }

  private prepararDatosEntidad(): any {
    const formValue = this.entidadForm.getRawValue();

    // Convertir checkboxes boolean → Long (0/1) que espera el backend
    formValue.tieneCorreoPersonal = formValue.tieneCorreoPersonal ? 1 : 0;
    formValue.tieneCorreoTrabajo  = formValue.tieneCorreoTrabajo  ? 1 : 0;
    formValue.tieneTelefono       = formValue.tieneTelefono       ? 1 : 0;
    formValue.sexo = formValue.sexo || null;
    // Código dactilar: 6 alfanuméricos en mayúsculas, o null si está vacío.
    formValue.codigoDactilar = String(formValue.codigoDactilar ?? '').trim().toUpperCase() || null;
    // Nacionalidad (ENTDNCNL, hasta 100): texto recortado o null si está vacía.
    formValue.nacionalidad = String(formValue.nacionalidad ?? '').trim() || null;
    // «¿Es PEP?» (ENTDPEPX): casilla marcada = 1, desmarcada = 0 (el null del BE solo significa «nunca se marcó»).
    formValue.pep = formValue.pep ? 1 : 0;
    // Código Petro: el rol si es > 0; si no, null (nunca 0).
    formValue.rolPetroComercial = rolPetroParaBackend(formValue.rolPetroComercial);
    // «Cobrar préstamos por Petro»: 0/1 solo con el estado 2/3/4/6/7; en los demás no se manda (el BE conserva el que tenga).
    const cobrarPetro = cobrarPrestamosParaBackend(formValue.idEstado, formValue.cobrarPrestamosPetro);
    if (cobrarPetro === undefined) delete formValue.cobrarPrestamosPetro;
    else formValue.cobrarPrestamosPetro = cobrarPetro;

    /**
     * `TipoHidrocarburifica` es el único catálogo del formulario con una relación anidada:
     * `TipoHidrocarburifica.java` mapea `@ManyToOne private Entidad entidad` pero expone el
     * getter/setter como `getCodigoEntidad()`/`setCodigoEntidad()` (verificado en
     * saaBE — Jackson serializa por el nombre del getter, no del campo), así que el combo trae
     * el objeto completo bajo la clave `codigoEntidad`: una `Entidad` entera anidada (p. ej. la
     * "PETROECUADOR" de la hidrocarburífera), con sus propias fechas en formato no-ISO
     * (`"2000-12-27 0:00:00"`, sin `T`). Reenviar eso tal cual rompía la deserialización de
     * Jackson en el PUT/POST de `/entd` con 400 "Not able to deserialize data provided." para
     * cualquier partícipe migrado con `tipoHidrocarburifica` poblado — el botón "Actualizar"
     * quedaba muerto para esos casos. El backend solo necesita el `codigo` para resolver la
     * referencia (`@ManyToOne` + JPA `merge`), así que se manda recortado.
     */
    if (formValue.tipoHidrocarburifica?.codigo != null) {
      formValue.tipoHidrocarburifica = { codigo: formValue.tipoHidrocarburifica.codigo };
    }

    // Formatear fechas
    const datosFormateados = this.funcionesDatosService.formatearFechasParaBackend(formValue, [
      { campo: 'fechaNacimiento', tipo: TipoFormatoFechaBackend.SOLO_FECHA },
      { campo: 'fechaIngreso', tipo: TipoFormatoFechaBackend.FECHA_HORA }
    ]);

    // fechaJubilacion es de la entidad (ENTDFCJB). Solo viaja si el usuario la digitó aquí; si ya la tenía cargada se
    // reenvía tal cual para que este guardado no la borre; si no hay ninguna, no se manda la clave.
    delete datosFormateados.fechaJubilacion;
    const jubilacion =
      this.funcionesDatosService.formatearFechaParaBackend(formValue.fechaJubilacion, TipoFormatoFechaBackend.SOLO_FECHA) ||
      this.funcionesDatosService.formatearFechaParaBackend(
        this.funcionesDatosService.convertirFechaDesdeBackend(this.entidadActual()?.fechaJubilacion),
        TipoFormatoFechaBackend.SOLO_FECHA
      );
    if (jubilacion) datosFormateados.fechaJubilacion = jubilacion;

    return datosFormateados;
  }

  private prepararDatosParticipe(entidad: Entidad): any {
    const formValue = this.participeForm.getRawValue();

    /**
     * Solo el código: `Participe.entidad` es un `@ManyToOne` que JPA resuelve por FK, y mandar
     * la `Entidad` completa (la que acaba de devolver el PUT de `/entd`, con su propio grafo
     * anidado) rompe la deserialización de Jackson en `/prtc` con el mismo 400 "Not able to
     * deserialize data provided." que tenía `tipoHidrocarburifica.codigoEntidad` — confirmado
     * probando el PUT real: con la `Entidad` completa falla, con `{ codigo }` responde 200.
     */
    formValue.entidad = { codigo: entidad.codigo };
    formValue.modalidadLaboral = formValue.modalidadLaboral || null;
    formValue.tituloProfesional = formValue.tituloProfesional?.trim() || null;
    // Total de egresos (PRTCTTEG): opcional; vacío = null (el BE lo trata como 0). Nunca negativo.
    const egresos = formValue.totalEgresos;
    formValue.totalEgresos = egresos === null || egresos === undefined || String(egresos).trim() === '' ? null : Math.max(0, Number(egresos));

    // Formatear fechas
    const datosFormateados = this.funcionesDatosService.formatearFechasParaBackend(formValue, [
      { campo: 'fechaIngresoTrabajo', tipo: TipoFormatoFechaBackend.FECHA_HORA_ISO },
      { campo: 'fechaIngresoFondo', tipo: TipoFormatoFechaBackend.FECHA_HORA_ISO },
      { campo: 'fechaFallecimiento', tipo: TipoFormatoFechaBackend.FECHA_HORA_ISO },
      { campo: 'fechaSalida', tipo: TipoFormatoFechaBackend.FECHA_HORA_ISO },
      { campo: 'fechaIngreso', tipo: TipoFormatoFechaBackend.FECHA_HORA_ISO }
    ]);

    return datosFormateados;
  }

  // Comparador para selects con objetos
  compararPorCodigo(obj1: any, obj2: any): boolean {
    return obj1 && obj2 && obj1.codigo === obj2.codigo;
  }

  // Validación de campos
  /** El Código Petro (rol) es obligatorio solo con la filial Petrocomercial. */
  /** La casilla «Cobrar préstamos por Petro» solo aparece con el estado de la entidad en 2, 3, 4, 6 o 7. */
  get mostrarCobrarPrestamosPetro(): boolean {
    return aplicaCobrarPrestamosPetro(this.entidadForm.get('idEstado')?.value);
  }

  get rolPetroObligatorio(): boolean {
    return esFilialPetrocomercialElegida(this.entidadForm.get('filial')?.value);
  }

  esCampoInvalido(nombreCampo: string, formulario: 'entidad' | 'participe' = 'entidad'): boolean {
    const form = formulario === 'entidad' ? this.entidadForm : this.participeForm;
    const campo = form.get(nombreCampo);
    return !!(campo && campo.invalid && (campo.dirty || campo.touched));
  }

  obtenerErrorCampo(nombreCampo: string, formulario: 'entidad' | 'participe' = 'entidad'): string {
    const form = formulario === 'entidad' ? this.entidadForm : this.participeForm;
    const campo = form.get(nombreCampo);

    if (campo?.hasError('required')) return 'Este campo es requerido';
    if (campo?.hasError('email')) return 'Email inválido';
    if (campo?.hasError('maxlength')) return `Máximo ${campo.errors?.['maxlength'].requiredLength} caracteres`;
    if (campo?.hasError('min')) return `Valor mínimo: ${campo.errors?.['min'].min}`;
    if (campo?.hasError('max')) return `Valor máximo: ${campo.errors?.['max'].max}`;
    const errIdent = mensajeErrorIdentificacion(campo?.errors);
    if (errIdent) return errIdent;

    return 'Campo inválido';
  }

  limpiarFormulario(): void {
    this.entidadForm.reset({
      idEstado: CodigoEstadoParticipe.NUEVO,
      migrado: 0,
      sectorPublico: 0,
      cargasFamiliares: 0,
      porcentajeSimilitud: 0,
      tieneCorreoPersonal: 0,
      tieneCorreoTrabajo: 0,
      tieneTelefono: 0,
      estadoCivil: null
    });

    this.participeForm.reset({
      idEstado: 1,
      estadoActual: 1,
      estadoCesante: 0,
      remuneracionUnificada: 0,
      ingresoAdicionalMensual: 0,
      totalEgresos: null,
      tipoCalificacion: null,
      tipoAporte: null
    });

    this.direccionForm.reset({ estado: 1 });
  }

  // Vuelta a quien abrió esta pantalla (returnUrl dinámico, o ParticipeDash por defecto). Regla del
  // árbitro: en cada par A⇄B se verifica la ida, no la vuelta — no se cablea ninguna de las dos ramas.
  regresar(): void {
    // Intentar obtener el returnUrl de los query params
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');

    if (returnUrl) {
      // Si hay returnUrl, navegar allí con los códigos
      this.router.navigate([returnUrl], {
        queryParams: {
          codigoEntidad: this.codigoEntidad(),
          codigoParticipe: this.codigoParticipe()
        }
      });
    } else {
      // Por defecto, ir al dashboard de partícipes
      this.router.navigate(['/menucreditos/participe-dash']);
    }
  }
}

