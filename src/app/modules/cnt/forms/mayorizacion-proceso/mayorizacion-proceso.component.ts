import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DetalleRubroService } from '../../../../shared/services/detalle-rubro.service';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { Periodo } from '../../model/periodo';
import { Observable } from 'rxjs';
import { MayorizacionService, ResultadoMayorizacion } from '../../service/mayorizacion.service';
import { PeriodoService } from '../../service/periodo.service';

const RUBRO_PROCESOS_MAYORIZACION = 49;

@Component({
  selector: 'app-mayorizacion-proceso',
  standalone: true,
  imports: [
    CommonModule,
    MaterialFormModule,
  ],
  templateUrl: './mayorizacion-proceso.component.html',
  styleUrl: './mayorizacion-proceso.component.scss',
})
export class MayorizacionProcesoComponent implements OnInit {
  formProceso: FormGroup;
  periodos: Periodo[] = [];
  cargando = false;
  procesando = false;
  /** L-12: aviso de redondeos (cabecera X-Aviso-Redondeos) de la última mayorización; no es un error. */
  avisoRedondeos = '';

  // Procesos cargados desde detalleRubro (rubro 49)
  tiposProceso: any[] = [];

  constructor(
    private fb: FormBuilder,
    private mayorizacionService: MayorizacionService,
    private periodoService: PeriodoService,
    private snackBar: MatSnackBar,
    private detalleRubroService: DetalleRubroService,
    private funcionesDatosS: FuncionesDatosService
  ) {
    this.formProceso = this.fb.group({
      // Empresa ya se filtra por login; no se selecciona en UI
      periodoDesde: ['', [Validators.required]],
      periodoHasta: ['', [Validators.required]],
      proceso: ['', [Validators.required]],
    });
  }

  ngOnInit(): void {
    this.cargarProcesosMayorizacion();
    this.cargarPeriodos();
  }

  cargarProcesosMayorizacion(): void {
    const detalles = this.detalleRubroService.getDetallesByParent(RUBRO_PROCESOS_MAYORIZACION);
    // Solo los activos: ASOPREP no usa MAYORIZACION CIERRE (2) ni DESMAYORIZACION CIERRE (4), que quedan con estado 0.
    this.tiposProceso = detalles
      .filter(detalle => detalle.estado === 1)
      .map(detalle => ({
        value: detalle.codigoAlterno, // 1=Mayorizar, 3=Desmayorizar (2 y 4 inactivos)
        label: detalle.descripcion
      }));

    // Default: proceso 1 (Mayorizar) si sigue activo; si no, el primero que quede.
    if (this.tiposProceso.length > 0) {
      const porDefecto = this.tiposProceso.find(t => Number(t.value) === 1) ?? this.tiposProceso[0];
      this.formProceso.patchValue({ proceso: porDefecto.value });
    }
  }

  cargarPeriodos(): void {
    this.cargando = true;
    this.periodoService.getAll().subscribe({
      next: (periodos) => {
        // Ordenar cronológicamente (Año ascendente, Mes ascendente)
        this.periodos = (periodos || []).sort((a, b) => {
          if (a.anio !== b.anio) return a.anio - b.anio;
          return a.mes - b.mes;
        });
        this.cargando = false;
      },
      error: (error) => {
        console.error('Error al cargar períodos:', error);
        this.mostrarMensaje('Error al cargar períodos', 'error');
        this.cargando = false;
      },
    });
  }


  ejecutarProceso(): void {
    if (this.formProceso.valid) {
      this.procesando = true;
      this.avisoRedondeos = '';
      const periodoDesde = this.formProceso.value.periodoDesde;
      const periodoHasta = this.formProceso.value.periodoHasta;
      const proceso = this.formProceso.value.proceso; // 1=Mayorizar, 2=Mayorizar Cierre, 3=Desmayorizar
      const empresaCodigo = this.getEmpresaCodigo().toString();

      // Validar que periodo hasta sea mayor o igual a periodo desde, por FECHA (primerDia), no
      // por código: los períodos de 2025 se crean con códigos MAYORES que los de 2026 (backfill
      // tardío), así que comparar PRDOCDGO ordena mal cualquier rango que cruce esos dos años.
      const fechaDesde = this.primerDiaDe(periodoDesde);
      const fechaHasta = this.primerDiaDe(periodoHasta);
      if (fechaDesde && fechaHasta && fechaHasta.getTime() < fechaDesde.getTime()) {
        this.mostrarMensaje('El período hasta debe ser mayor o igual al período desde', 'error');
        this.procesando = false;
        return;
      }

      // Seleccionar el servicio según el tipo de proceso
      const serviceCall: Observable<ResultadoMayorizacion | void | null> = proceso === 3
        ? this.mayorizacionService.desmayorizacion(empresaCodigo, periodoDesde, periodoHasta, proceso)
        : this.mayorizacionService.mayorizacion(empresaCodigo, periodoDesde, periodoHasta, proceso);

      serviceCall.subscribe({
        next: (resultado) => {
          const mensajeProceso = proceso === 3 ? 'desmayorización' : proceso === 2 ? 'mayorización de cierre' : 'mayorización';
          const aviso = (resultado as { aviso?: string | null } | null)?.aviso;
          if (aviso) {
            this.avisoRedondeos = aviso;
            this.mostrarMensaje(`Proceso de ${mensajeProceso} ejecutado. Aviso de redondeos: ${aviso}`, 'warn', 15000);
          } else {
            this.mostrarMensaje(`Proceso de ${mensajeProceso} ejecutado exitosamente`, 'success');
          }
          this.formProceso.patchValue({ proceso: 1 }); // Resetear a Mayorizar
          this.procesando = false;
        },
        error: (error) => {
          const mensajeProceso = proceso === 3 ? 'desmayorización' : proceso === 2 ? 'mayorización de cierre' : 'mayorización';
          this.mostrarMensaje(
            this.textoError(error) || `Error al ejecutar el proceso de ${mensajeProceso}. Verifique la conexión con el servidor.`,
            'error'
          );
          this.procesando = false;
        },
      });
    } else {
      this.mostrarMensaje('Por favor complete todos los campos requeridos', 'warn');
    }
  }

  /** `primerDia` del período (PRDOINCO), normalizado — nunca se parsea la fecha a mano. */
  private primerDiaDe(codigoPeriodo: number): Date | null {
    const periodo = this.periodos.find((p) => p.codigo === codigoPeriodo);
    if (!periodo) return null;
    const fecha = this.funcionesDatosS.convertirFechaDesdeBackend(periodo.primerDia);
    return fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : null;
  }

  /** El servicio emite texto; si llega un Error (p. ej. sesión perdida) se usa su mensaje. */
  private textoError(error: unknown): string {
    return typeof error === 'string' ? error : ((error as { message?: string } | null)?.message ?? '');
  }

  private mostrarMensaje(mensaje: string, tipo: 'success' | 'error' | 'warn' = 'success', duracion = 5000): void {
    this.snackBar.open(mensaje, 'Cerrar', {
      duration: duracion,
      panelClass: [`snackbar-${tipo}`],
      horizontalPosition: 'end',
      verticalPosition: 'top',
    });
  }

  // Función auxiliar para casting de FormControl
  $any(obj: any): any {
    return obj;
  }

  private getEmpresaCodigo(): number {
    return parseInt(localStorage.getItem('idSucursal') || '280', 10);
  }
}
