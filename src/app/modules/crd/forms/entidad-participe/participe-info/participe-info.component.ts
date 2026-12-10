import { Component, OnInit, Input, inject, signal, computed, OnChanges, SimpleChanges, ElementRef, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Location } from '@angular/common';
import { catchError } from 'rxjs/operators';
import { of } from 'rxjs';

import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { Entidad } from '../../../model/entidad';
import { Filial } from '../../../model/filial';
import { TipoIdentificacion } from '../../../model/tipo-identificacion';
import { TipoHidrocarburifica } from '../../../model/tipo-hidrocarburifica';
import { TipoVivienda } from '../../../model/tipo-vivienda';
import { EntidadService } from '../../../service/entidad.service';
import { FilialService } from '../../../service/filial.service';
import { TipoIdentificacionService } from '../../../service/tipo-identificacion.service';
import { EstadoCivil } from '../../../model/estado-civil';
import { EstadoCivilService } from '../../../service/estado-civil.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { entidadCargadaParaGuardar } from '../entidad-ficha.util';
import { aplicaCobrarPrestamosPetro, cobrarPrestamosParaBackend, enlazarRolPetro, esFilialPetrocomercialElegida, rolPetroParaBackend, rolPetroRequerido } from '../rol-petro.util';
import { mensajeErrorGuardadoFicha } from '../../../../../shared/utils/mensaje-error-ficha.util';
import { esPersonaJuridica, identificacionValidator, mensajeErrorIdentificacion } from '../../../../../shared/validators/identificacion.validator';

/**
 * Componente reutilizable para gestión de entidades.
 *
 * Modos de uso:
 *
 * 1. Modo formulario completo (crear/editar):
 *    <app-participe-info></app-participe-info>
 *
 * 2. Modo filtrado por código (visualizar entidad específica):
 *    <app-participe-info
 *      [codigoEntidad]="123"
 *      [modoFiltrado]="true">
 *    </app-participe-info>
 *
 * 3. Modo solo lectura (visualización):
 *    <app-participe-info
 *      [codigoEntidad]="123"
 *      [modoFiltrado]="true"
 *      [soloLectura]="true">
 *    </app-participe-info>
 *
 * 4. Modo embebido (sin botones):
 *    <app-participe-info
 *      [codigoEntidad]="123"
 *      [modoFiltrado]="true"
 *      [ocultarBotones]="true">
 *    </app-participe-info>
 *
 * Métodos públicos:
 * - filtrarPorCodigo(codigo: number): Carga una entidad específica
 * - limpiarFiltro(): Limpia el filtro y resetea el formulario
 * - obtenerEntidadActual(): Retorna la entidad actualmente cargada
 */
@Component({
  selector: 'app-participe-info',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MaterialFormModule
  ],
  templateUrl: './participe-info.component.html',
  styleUrl: './participe-info.component.scss'
})
export class ParticipeInfoComponent implements OnInit, OnChanges {
  @ViewChild('fechaNacimientoInput', { read: ElementRef }) fechaNacimientoInputRef!: ElementRef<HTMLInputElement>;
  private _rawFechaNacimiento = '';

  // Inputs para filtrado y configuración
  @Input() codigoEntidad?: number; // Código específico de entidad a filtrar
  @Input() modoFiltrado: boolean = false; // Si true, carga entidad específica
  @Input() soloLectura: boolean = false; // Si true, formulario en modo solo lectura
  @Input() ocultarBotones: boolean = false; // Si true, oculta botones de acción

  // Servicios
  private fb = inject(FormBuilder);
  private entidadService = inject(EntidadService);
  private filialService = inject(FilialService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private tipoIdentificacionService = inject(TipoIdentificacionService);
  private estadoCivilService = inject(EstadoCivilService);
  private snackBar = inject(MatSnackBar);
  private funcionesDatosService = inject(FuncionesDatosService);

  // Señales para estado reactivo
  loading = signal<boolean>(false);
  saving = signal<boolean>(false);
  errorMsg = signal<string>('');
  modoEdicion = signal<boolean>(false);
  entidadActual = signal<Entidad | null>(null);
  formValid = signal<boolean>(false); // Nueva señal para validez del formulario

  // Formularios reactivos
  entidadForm!: FormGroup;

  // Opciones para selects
  estadosOptions = [
    { value: 1, label: 'Activo' },
    { value: 0, label: 'Inactivo' }
  ];

  sectorPublicoOptions = [
    { value: 1, label: 'Sí' },
    { value: 0, label: 'No' }
  ];

  // Opciones para selects de entidades relacionadas
  filialesOptions: Filial[] = [];

  tiposIdentificacionOptions: TipoIdentificacion[] = [];
  estadosCivilOptions: EstadoCivil[] = [];
  loadingFiliales = signal<boolean>(false);

  loadingTiposId = signal<boolean>(false);

  // Computed signals
  hasError = computed(() => this.errorMsg() !== '');
  isFormValid = computed(() => this.formValid()); // Ahora usa la señal reactiva
  formTitle = computed(() => this.modoEdicion() ? 'Editar Partícipe' : 'Nuevo Partícipe');

  ngOnInit(): void {
    this.inicializarFormulario();
    this.cargarDatosSelect();

    // Verificar si hay código de entidad en los query params
    this.route.queryParams.subscribe(params => {
      const codigoEntidadParam = params['codigoEntidad'];
      if (codigoEntidadParam) {
        const codigo = Number(codigoEntidadParam);
        this.modoFiltrado = true;
        this.codigoEntidad = codigo;
        this.cargarEntidadPorCodigo(codigo);
      } else if (this.modoFiltrado && this.codigoEntidad) {
        // Si hay código de entidad por Input, cargar la entidad específica
        this.cargarEntidadPorCodigo(this.codigoEntidad);
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Detectar cambios en codigoEntidad
    if (changes['codigoEntidad'] && !changes['codigoEntidad'].firstChange) {
      const nuevoCodigo = changes['codigoEntidad'].currentValue;
      if (nuevoCodigo && this.modoFiltrado) {
        this.cargarEntidadPorCodigo(nuevoCodigo);
      } else {
        this.limpiarFormulario();
      }
    }

    // Detectar cambios en soloLectura
    if (changes['soloLectura'] && this.entidadForm) {
      if (this.soloLectura) {
        this.entidadForm.disable();
      } else {
        this.entidadForm.enable();
      }
    }
  }

  cargarDatosSelect(): void {
    // Cargar filiales
    this.loadingFiliales.set(true);
    this.filialService.getAll().subscribe({
      next: (filiales) => {
        this.loadingFiliales.set(false);
        if (filiales && filiales.length > 0) {
          this.filialesOptions = filiales;
          console.log(`✅ ${filiales.length} filiales cargadas`);
        }
      },
      error: (error) => {
        this.loadingFiliales.set(false);
        console.error('❌ Error cargando filiales:', error);
      }
    });



    // Cargar tipos identificación
    this.loadingTiposId.set(true);
    this.tipoIdentificacionService.getAll().subscribe({
      next: (tipos) => {
        this.loadingTiposId.set(false);
        if (tipos && tipos.length > 0) {
          this.tiposIdentificacionOptions = tipos;
          console.log(`✅ ${tipos.length} tipos identificación cargados`);
        }
      },
      error: (error) => {
        this.loadingTiposId.set(false);
        console.error('❌ Error cargando tipos identificación:', error);
      }
    });

    // Cargar estados civiles (L-4: obligatorio salvo persona jurídica)
    this.estadoCivilService.getAll().subscribe({
      next: (estados) => {
        if (estados && estados.length > 0) {
          this.estadosCivilOptions = estados;
        }
      },
      error: () => {}
    });
  }

  inicializarFormulario(): void {
    this.entidadForm = this.fb.group({
      // Básicos
      codigo: [{ value: null, disabled: true }],
      filial: [null as Filial | null],

      // Tipos (objetos relacionados)
      tipoHidrocarburifica: [null as TipoHidrocarburifica | null],
      tipoIdentificacion: [null as TipoIdentificacion | null],
      tipoVivienda: [null as TipoVivienda | null],

      // Identificación
      numeroIdentificacion: ['', [Validators.required, Validators.maxLength(20), identificacionValidator()]],
      rolPetroComercial: [null as number | null, [Validators.min(0), rolPetroRequerido]],
      razonSocial: ['', [Validators.required, Validators.maxLength(200)]],
      nombreComercial: ['', [Validators.maxLength(200)]],
      fechaNacimiento: [null, [Validators.required]],
      sexo: [null as 'M' | 'F' | null, [Validators.required]],
      estadoCivil: [null as EstadoCivil | null, [Validators.required]],

      // Contacto
      correoPersonal: ['', [Validators.email, Validators.maxLength(100)]],
      correoInstitucional: ['', [Validators.email, Validators.maxLength(100)]],
      telefono: ['', [Validators.maxLength(20)]],
      movil: ['', [Validators.maxLength(20)]],
      codigoDactilar: ['', [Validators.pattern(/^[A-Za-z0-9]{6}$/)]],
      cobrarPrestamosPetro: [false],

      // Opciones booleanas
      tieneCorreoPersonal: [0],
      tieneCorreoTrabajo: [0],
      tieneTelefono: [0],

      // Información adicional
      numeroCargasFamiliares: [0, [Validators.min(0)]],
      sectorPublico: [0],
      idCiudad: [''],
      porcentajeSimilitud: [0, [Validators.min(0), Validators.max(100)]],
      busqueda: [''],

      // Estado y migración
      idEstado: [1, [Validators.required]],
      migrado: [0],

      // Metadata (solo lectura)
      urlFotoLogo: [''],
      usuarioIngreso: [{ value: '', disabled: true }],
      fechaIngreso: [{ value: null, disabled: true }],
      usuarioModificacion: [{ value: '', disabled: true }],
      fechaModificacion: [{ value: null, disabled: true }],
      ipIngreso: [{ value: '', disabled: true }],
      ipModificacion: [{ value: '', disabled: true }]
    });

    // El Código Petro (rol) depende de la filial elegida.
    enlazarRolPetro(this.entidadForm);

    // L-4: la fecha de nacimiento no se exige cuando la identificación es un RUC de persona jurídica.
    this.entidadForm.get('numeroIdentificacion')!.valueChanges.subscribe(valor => {
      for (const nombre of ['fechaNacimiento', 'sexo', 'estadoCivil']) {
        const control = this.entidadForm.get(nombre)!;
        if (esPersonaJuridica(valor)) {
          control.clearValidators();
        } else {
          control.setValidators([Validators.required]);
        }
        control.updateValueAndValidity({ emitEvent: false });
      }
      this.formValid.set(this.entidadForm.valid);
    });

    // Suscribirse a cambios del formulario para actualizar la señal
    this.entidadForm.statusChanges.subscribe(() => {
      this.formValid.set(this.entidadForm.valid);
    });

    // Inicializar el estado del formulario
    this.formValid.set(this.entidadForm.valid);
  }

  debugFormErrors(): void {
  console.log('🔍 Estado del formulario:', this.entidadForm.valid);
  console.log('📋 Errores por campo:');

  Object.keys(this.entidadForm.controls).forEach(key => {
    const control = this.entidadForm.get(key);
    if (control?.invalid) {
      console.log(`❌ ${key}:`, control.errors);
    }
  });
}

  /**
   * Regresa a la pantalla anterior con el código de entidad como query param.
   * Regla del árbitro: en cada par A⇄B se verifica la ida, no la vuelta — no se cablea.
   */
  regresar(): void {
    // Obtener el returnUrl y codigoEntidad de los query params
    this.route.queryParams.subscribe((params: any) => {
      const returnUrl = params['returnUrl'];
      const codigoEntidad = params['codigoEntidad'];

      if (returnUrl && codigoEntidad) {
        // Navegar de regreso con el código de entidad
        this.router.navigate([returnUrl], {
          queryParams: { codigoEntidad: codigoEntidad }
        });
      } else {
        // Si no hay returnUrl, usar location.back()
        this.location.back();
      }
    }).unsubscribe();
  }

  limpiarFormulario(): void {
    this.entidadForm.reset();
    this.entidadForm.patchValue({
      codigo: '',
      filial: null,

      tipoIdentificacion: null,
      numeroCargasFamiliares: 0,
      sectorPublico: 0,
      tieneCorreoPersonal: 0,
      tieneCorreoTrabajo: 0,
      tieneTelefono: 0,
      idEstado: 1,
      migrado: 0,
      porcentajeSimilitud: 0
    });
    this.modoEdicion.set(false);
    this.entidadActual.set(null);
    this.errorMsg.set('');
  }

  cargarEntidad(id: number): void {
    this.loading.set(true);
    this.errorMsg.set('');

    this.entidadService.getById(id.toString()).subscribe({
      next: (entidad) => {
        this.loading.set(false);
        if (entidad) {
          this.entidadActual.set(entidad);
          this.modoEdicion.set(true);
          this.llenarFormulario(entidad);
        } else {
          this.mostrarError('Entidad no encontrada');
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.mostrarError(`Error al cargar entidad: ${error.message}`);
      }
    });
  }

  llenarFormulario(entidad: Entidad): void {
    this.entidadForm.patchValue({
      codigo: entidad.codigo,
      filial: entidad.filial || null,
      tipoHidrocarburifica: entidad.tipoHidrocarburifica || null,
      tipoIdentificacion: entidad.tipoIdentificacion || null,
      tipoVivienda: entidad.tipoVivienda || null,
      numeroIdentificacion: entidad.numeroIdentificacion,
      rolPetroComercial: entidad.rolPetroComercial || null,
      razonSocial: entidad.razonSocial,
      nombreComercial: entidad.nombreComercial,
      fechaNacimiento: entidad.fechaNacimiento ? new Date(entidad.fechaNacimiento) : null,
      sexo: entidad.sexo ?? null,
      estadoCivil: entidad.estadoCivil || null,
      correoPersonal: entidad.correoPersonal,
      correoInstitucional: entidad.correoInstitucional,
      telefono: entidad.telefono,
      movil: entidad.movil,
      codigoDactilar: entidad.codigoDactilar || '',
      cobrarPrestamosPetro: Number(entidad.cobrarPrestamosPetro) === 1,
      tieneCorreoPersonal: entidad.tieneCorreoPersonal || 0,
      tieneCorreoTrabajo: entidad.tieneCorreoTrabajo || 0,
      tieneTelefono: entidad.tieneTelefono || 0,
      numeroCargasFamiliares: entidad.cargasFamiliares || 0,
      sectorPublico: entidad.sectorPublico || 0,
      idCiudad: entidad.idCiudad,
      porcentajeSimilitud: entidad.porcentajeSimilitud || 0,
      busqueda: entidad.busqueda,
      idEstado: entidad.idEstado,
      migrado: entidad.migrado || 0,
      urlFotoLogo: entidad.urlFotoLogo,
      usuarioIngreso: entidad.usuarioIngreso,
      fechaIngreso: entidad.fechaIngreso,
      usuarioModificacion: entidad.usuarioModificacion,
      ipIngreso: entidad.ipIngreso,
      ipModificacion: entidad.ipModificacion
    });
  }

  guardar(): void {
    if (this.entidadForm.valid) {
      this.saving.set(true);
      this.errorMsg.set('');

      console.log('💾 Guardando entidad...');

      const formValue = this.entidadForm.getRawValue();
      const entidadData = this.prepararDatos(formValue);

      console.log(entidadData);

      const operacion = this.modoEdicion() ?
        this.entidadService.update(entidadData) :
        this.entidadService.add(entidadData);

        operacion.subscribe({
        next: (resultado) => {
          this.saving.set(false);
          if (resultado) {
            const mensaje = this.modoEdicion() ? 'Entidad actualizada exitosamente' : 'Entidad creada exitosamente';
            this.mostrarExito(mensaje);

            if (!this.modoEdicion()) {
              this.limpiarFormulario();
            } else {
              this.entidadActual.set(resultado);
              this.llenarFormulario(resultado);
            }
          } else {
            this.mostrarError('Error en la operación');
          }
        },
        error: (error) => {
          this.saving.set(false);
          this.mostrarError(mensajeErrorGuardadoFicha(error, 'Error al guardar'));
        }
      });
    } else {
      this.marcarCamposInvalidos();
      this.mostrarError('Por favor, corrija los errores en el formulario');
    }
  }

  cargarEntidadPorCodigo(codigo: number): void {
    if (!codigo) return;

    this.loading.set(true);
    this.errorMsg.set('');

    // Usar getById enviando el código como string
    this.entidadService.getById(codigo.toString()).subscribe({
      next: (entidad) => {
        this.loading.set(false);
        if (entidad) {
          this.entidadActual.set(entidad);
          this.modoEdicion.set(true);
          this.llenarFormulario(entidad);

          console.log(`✅ Entidad cargada - Código: ${entidad.codigo}, Razón Social: ${entidad.razonSocial}`);

          // Si está en modo solo lectura, deshabilitar formulario
          if (this.soloLectura) {
            this.entidadForm.disable();
          }
        } else {
          this.errorMsg.set(`No se encontró entidad con código: ${codigo}`);
          this.limpiarFormulario();
          console.warn(`⚠️ No se encontró entidad con código: ${codigo}`);
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.errorMsg.set('Error al cargar la entidad');
        console.error('❌ Error cargando entidad por código:', error);

        this.snackBar.open('Error al cargar la entidad', 'Cerrar', {
          duration: 3000,
          panelClass: ['error-snackbar']
        });
      }
    });
  }

  // Método público para uso desde componentes padre
  public filtrarPorCodigo(codigo: number): void {
    this.codigoEntidad = codigo;
    this.modoFiltrado = true;
    this.cargarEntidadPorCodigo(codigo);
  }

  // Método público para limpiar filtros
  public limpiarFiltro(): void {
    this.codigoEntidad = undefined;
    this.modoFiltrado = false;
    this.limpiarFormulario();
  }

  // Método público para obtener la entidad actual
  public obtenerEntidadActual(): Entidad | null {
    return this.entidadActual();
  }

  prepararDatos(formValue: any): Partial<Entidad> {
    const datos: Partial<Entidad> = {
      // L-4: la ficha cargada va debajo; el formulario pisa solo lo que edita (el resto viaja intacto).
      ...entidadCargadaParaGuardar(this.entidadActual()),
      ...formValue,
      // Los objetos ya vienen completos del formulario, no necesitamos reconstruirlos
      filial: formValue.filial || undefined,
      // Solo el código: `TipoHidrocarburifica` expone su `Entidad` anidada como `codigoEntidad` (getter del BE), con
      // fechas no-ISO; reenviarla rompe Jackson en POST/PUT /entd con «Not able to deserialize data provided.».
      // El BE resuelve el @ManyToOne solo con el `codigo` (ver prepararDatosEntidad de entidad-participe-info).
      tipoHidrocarburifica: formValue.tipoHidrocarburifica?.codigo != null ? ({ codigo: formValue.tipoHidrocarburifica.codigo } as any) : undefined,
      // Los controles se llaman en minúscula; las claves «TipoIdentificacion»/«TipoVivienda» (T mayúscula) no existen en el BE.
      tipoIdentificacion: formValue.tipoIdentificacion || undefined,
      tipoVivienda: formValue.tipoVivienda || undefined,
      // Convertir fechas al formato yyyy-MM-dd HH:mm:ss usando el servicio centralizado
      fechaNacimiento: this.funcionesDatosService.formatearFechaParaBackend(formValue.fechaNacimiento) as any,
      sexo: formValue.sexo || null,
      codigoDactilar: String(formValue.codigoDactilar ?? '').trim().toUpperCase() || null,
      rolPetroComercial: rolPetroParaBackend(formValue.rolPetroComercial),
      // Solo con el estado 2/3/4/6/7; en los demás NO se manda (el BE conserva el que tenga).
      cobrarPrestamosPetro: cobrarPrestamosParaBackend(formValue.idEstado, formValue.cobrarPrestamosPetro) as any,
      // Convertir checkboxes a números
      tieneCorreoPersonal: formValue.tieneCorreoPersonal ? 1 : 0,
      tieneCorreoTrabajo: formValue.tieneCorreoTrabajo ? 1 : 0,
      tieneTelefono: formValue.tieneTelefono ? 1 : 0,
      sectorPublico: formValue.sectorPublico ? 1 : 0,
      migrado: formValue.migrado ? 1 : 0,
      // La propiedad de Entidad se llama `cargasFamiliares`; el control del formulario se llama distinto.
      cargasFamiliares: Number(formValue.numeroCargasFamiliares || 0)
    };

    // El BE no ignora campos desconocidos (Jackson: UnrecognizedPropertyException → 400 «Not able to deserialize data provided.»).
    delete (datos as any).numeroCargasFamiliares;

    // No enviar campos de metadata disabled al backend (los maneja automáticamente)
    delete (datos as any).usuarioIngreso;
    delete (datos as any).fechaIngreso;
    delete (datos as any).usuarioModificacion;
    delete (datos as any).fechaModificacion;
    delete (datos as any).ipIngreso;
    delete (datos as any).ipModificacion;

    return datos;
  }

  marcarCamposInvalidos(): void {
    Object.keys(this.entidadForm.controls).forEach(key => {
      const control = this.entidadForm.get(key);
      if (control && control.invalid) {
        control.markAsTouched();
      }
    });
  }

  obtenerErrorCampo(nombreCampo: string): string {
    const control = this.entidadForm.get(nombreCampo);
    if (control && control.errors && control.touched) {
      if (control.errors['required']) return 'Este campo es requerido';
      const errIdent = mensajeErrorIdentificacion(control.errors);
      if (errIdent) return errIdent;
      if (control.errors['email']) return 'Formato de email inválido';
      if (control.errors['maxlength']) return `Máximo ${control.errors['maxlength'].requiredLength} caracteres`;
      if (control.errors['min']) return `Valor mínimo: ${control.errors['min'].min}`;
      if (control.errors['max']) return `Valor máximo: ${control.errors['max'].max}`;
    }
    return '';
  }

  mostrarExito(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', {
      duration: 3000,
      panelClass: ['success-snackbar']
    });
  }

  mostrarError(mensaje: string): void {
    this.errorMsg.set(mensaje);
    this.snackBar.open(mensaje, 'Cerrar', {
      duration: 5000,
      panelClass: ['error-snackbar']
    });
  }

  // Métodos de utilidad
  esCampoRequerido(nombreCampo: string): boolean {
    const control = this.entidadForm.get(nombreCampo);
    return control?.hasError('required') || false;
  }

  /** El Código Petro (rol) es obligatorio solo con la filial Petrocomercial. */
  /** La casilla «Cobrar préstamos por Petro» solo aparece con el estado de la entidad en 2, 3, 4, 6 o 7. */
  get mostrarCobrarPrestamosPetro(): boolean {
    return aplicaCobrarPrestamosPetro(this.entidadForm.get('idEstado')?.value);
  }

  get rolPetroObligatorio(): boolean {
    return esFilialPetrocomercialElegida(this.entidadForm.get('filial')?.value);
  }

  esCampoInvalido(nombreCampo: string): boolean {
    const control = this.entidadForm.get(nombreCampo);
    return (control?.invalid && control?.touched) || false;
  }

  // Función de comparación para mat-select con objetos
  compararPorCodigo(obj1: any, obj2: any): boolean {
    return obj1 && obj2 && obj1.codigo === obj2.codigo;
  }

  capturarFechaNacimientoRaw(event: Event): void {
    this._rawFechaNacimiento = (event.target as HTMLInputElement).value;
  }

  syncFechaNacimientoFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFechaNacimiento || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechaNacimiento = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosService.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.entidadForm.get('fechaNacimiento')?.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaNacimientoInputRef?.nativeElement) this.fechaNacimientoInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFechaNacimientoPickerChange(date: Date | null | undefined): void {
    this.entidadForm.get('fechaNacimiento')?.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatosService.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.fechaNacimientoInputRef?.nativeElement) this.fechaNacimientoInputRef.nativeElement.value = formatted;
    });
  }
}
