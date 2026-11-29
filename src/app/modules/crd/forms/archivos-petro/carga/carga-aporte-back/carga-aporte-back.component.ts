import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';

import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import { mensajeDeError } from '../../../../../../shared/utils/mensaje-error.util';
import { Filial } from '../../../../model/filial';
import { CargaArchivo } from '../../../../model/carga-archivo';
import { DetalleCargaArchivo } from '../../../../model/detalle-carga-archivo';
import { ParticipeXCargaArchivo } from '../../../../model/participe-x-carga-archivo';
import { FilialService } from '../../../../service/filial.service';
import { CargaArchivoService } from '../../../../service/carga-archivo.service';
import { DetalleCargaArchivoService } from '../../../../service/detalle-carga-archivo.service';
import { PermisosService } from '../../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../../shared/model/permisos';
import { ParticipeXCargaArchivoService } from '../../../../service/participe-x-carga-archivo.service';
import { ServiciosAsoprepService } from '../../../../../asoprep/service/servicios-asoprep.service';
import { Usuario } from '../../../../../../shared/model/usuario';
import { DatosBusqueda } from '../../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoDatosBusqueda as TipoDatos } from '../../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { ConfirmDialogComponent } from '../../../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import { DetalleRubroService } from '../../../../../../shared/services/detalle-rubro.service';
import { NovedadCargaService } from '../../../../service/novedad-carga.service';
import { NovedadCarga, NovedadAgrupada } from '../../../../model/novedad-carga';
import { AppStateService } from '../../../../../../shared/services/app-state.service';
import { UsuarioService } from '../../../../../../shared/services/usuario.service';
import { ExportService } from '../../../../../../shared/services/export.service';
import { NovedadParticipeCargaService } from '../../../../service/novedad-participe-carga.service';
import { NovedadParticipeCarga } from '../../../../model/novedad-participe-carga';
import { catchError, forkJoin, map, of } from 'rxjs';
import { usuarioSesion } from '../../../../../../shared/services/usuario-sesion';
import { ejecutarConExcepcionDeAlerta } from '../../../../util/alerta-cuadre-carga';
import { AlertaCuadreBannerComponent } from '../../alerta-cuadre-banner/alerta-cuadre-banner.component';

const RUBRO_NOVEDAES_CARGA = 169;

// No hay constante compartida de filiales en el FE: ARCH es la filial con código 2.
const CODIGO_FILIAL_ARCH = 2;
const EXTENSIONES_ARCH = ['.xlsx', '.xls', '.csv', '.txt'];
const ENCABEZADO_PLANTILLA_ARCH = 'IDENTIFICACION;NOMBRES;MONTO_CALCULADO;MONTO_DESCONTADO';

interface Mes {
  valor: number;
  nombre: string;
}

interface AporteAgrupado {
  codigoAporte: string;
  descripcionAporte: string;
  registros: ParticipeXCargaArchivo[];
  totales: {
    saldoActual: number;
    interesAnual: number;
    valorSeguro: number;
    totalDescontar: number;
    capitalDescontado: number;
    interesDescontado: number;
    seguroDescontado: number;
    totalDescontado: number;
    capitalNoDescontado: number;
    interesNoDescontado: number;
    desgravamenNoDescontado: number;
  };
}

@Component({
  selector: 'app-carga-aporte-back',
  standalone: true,
  imports: [
    FormsModule,
    MaterialFormModule,
    AlertaCuadreBannerComponent
  ],
  templateUrl: './carga-aporte-back.component.html',
  styleUrl: './carga-aporte-back.component.scss'
})
export class CargaAporteBackComponent implements OnInit {
  // Signals para estado reactivo
  filialSeleccionada = signal<number | null>(null);
  anioSeleccionado = signal<number | null>(null);
  mesSeleccionado = signal<number | null>(null);
  anioDeshabilitado = signal<boolean>(true);
  mesDeshabilitado = signal<boolean>(true);
  isLoadingFiliales = signal<boolean>(false);
  isUploadingFile = signal<boolean>(false);
  isLoadingData = signal<boolean>(false);
  cargaExitosa = signal<boolean>(false);
  archivoProcesado = signal<boolean>(false);
  isDragging = signal<boolean>(false);

  // Datos
  anios: number[] = [];
  meses: Mes[] = [
    { valor: 1, nombre: 'Enero' },
    { valor: 2, nombre: 'Febrero' },
    { valor: 3, nombre: 'Marzo' },
    { valor: 4, nombre: 'Abril' },
    { valor: 5, nombre: 'Mayo' },
    { valor: 6, nombre: 'Junio' },
    { valor: 7, nombre: 'Julio' },
    { valor: 8, nombre: 'Agosto' },
    { valor: 9, nombre: 'Septiembre' },
    { valor: 10, nombre: 'Octubre' },
    { valor: 11, nombre: 'Noviembre' },
    { valor: 12, nombre: 'Diciembre' }
  ];
  mesesDeshabilitados: number[] = [];
  filiales: Filial[] = [];

  // Archivo y datos cargados
  nombreArchivo: string = '';
  archivoSeleccionado: File | null = null;
  archivoValido: boolean = false;
  mensajeErrorArchivo: string = '';
  codigoCargaArchivo: number | null = null;
  cargaArchivoActual: CargaArchivo | null = null;

  // Datos procesados desde el backend
  aporteAgrupados: AporteAgrupado[] = [];
  totalRegistros: number = 0;
  totalesGenerales: {
    saldoActual: number;
    interesAnual: number;
    valorSeguro: number;
    totalDescontar: number;
    capitalDescontado: number;
    interesDescontado: number;
    seguroDescontado: number;
    totalDescontado: number;
    capitalNoDescontado: number;
    interesNoDescontado: number;
    desgravamenNoDescontado: number;
  } = {
    saldoActual: 0,
    interesAnual: 0,
    valorSeguro: 0,
    totalDescontar: 0,
    capitalDescontado: 0,
    interesDescontado: 0,
    seguroDescontado: 0,
    totalDescontado: 0,
    capitalNoDescontado: 0,
    interesNoDescontado: 0,
    desgravamenNoDescontado: 0
  };

  displayedColumns: string[] = [
    'codigo', 'nombre', 'plazoInicial', 'saldoActual', 'mesesPlazo',
    'interesAnual', 'valorSeguro', 'totalDescontar', 'capitalDescontado',
    'interesDescontado', 'seguroDescontado', 'totalDescontado',
    'capitalNoDescontado', 'interesNoDescontado', 'desgravamenNoDescontado'
  ];

  // Signals para módulo de novedades
  catalogoNovedades = signal<NovedadCarga[]>([]);
  novedadesAgrupadas = signal<NovedadAgrupada[]>([]);
  novedadesDescuentos = signal<NovedadParticipeCarga[]>([]);
  isLoadingNovedadesDescuentos = signal<boolean>(false);
  tabNovedadSeleccionado = signal<number>(0); // 0=Partícipes, 1=Descuentos
  expandedNovedad = signal<number | null>(null);

  constructor(
    private filialService: FilialService,
    private cargaArchivoService: CargaArchivoService,
    private detalleCargaArchivoService: DetalleCargaArchivoService,
    private participeXCargaArchivoService: ParticipeXCargaArchivoService,
    private serviciosAsoprep: ServiciosAsoprepService,
    private snackBar: MatSnackBar,
    private dialog: MatDialog,
    private detalleRubroService: DetalleRubroService,
    private novedadCargaService: NovedadCargaService,
    private novedadParticipeCargaService: NovedadParticipeCargaService,
    private exportService: ExportService,
    private appStateService: AppStateService,
    private usuarioService: UsuarioService,
    private router: Router,
    private permisosService: PermisosService,
  ) {
    // Generar años del 2025 al 2035
    for (let anio = 2025; anio <= 2035; anio++) {
      this.anios.push(anio);
    }
  }

  ngOnInit(): void {
    this.cargarFiliales();
    this.cargarCatalogoNovedades();
  }

  cargarFiliales(): void {
    this.isLoadingFiliales.set(true);

    this.filialService.getAll().subscribe({
      next: (filiales: any) => {
        this.isLoadingFiliales.set(false);
        if (filiales && Array.isArray(filiales)) {
          this.filiales = filiales as Filial[];
        } else {
          this.filiales = [];
        }
      },
      error: (error) => {
        this.isLoadingFiliales.set(false);
        console.error('Error al cargar filiales:', error);
        this.snackBar.open('Error al cargar filiales', 'Cerrar', { duration: 3000 });
        this.filiales = [];
      }
    });
  }

  limpiarFiltros(): void {
    this.anioSeleccionado.set(null);
    this.mesSeleccionado.set(null);
    this.filialSeleccionada.set(null);
    this.anioDeshabilitado.set(true);
    this.mesDeshabilitado.set(true);
    this.mesesDeshabilitados = [];
    this.limpiarDatos();
  }

  private limpiarDatos(): void {
    this.aporteAgrupados = [];
    this.nombreArchivo = '';
    this.archivoSeleccionado = null;
    this.archivoValido = false;
    this.mensajeErrorArchivo = '';
    this.codigoCargaArchivo = null;
    this.cargaArchivoActual = null;
    this.cargaExitosa.set(false);
    this.archivoProcesado.set(false);
    this.totalRegistros = 0;
    this.totalesGenerales = {
      saldoActual: 0,
      interesAnual: 0,
      valorSeguro: 0,
      totalDescontar: 0,
      capitalDescontado: 0,
      interesDescontado: 0,
      seguroDescontado: 0,
      totalDescontado: 0,
      capitalNoDescontado: 0,
      interesNoDescontado: 0,
      desgravamenNoDescontado: 0
    };
    this.novedadesAgrupadas.set([]);
    this.novedadesDescuentos.set([]);
    this.tabNovedadSeleccionado.set(0);
    this.expandedNovedad.set(null);
    this.isLoadingNovedadesDescuentos.set(false);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
  }

  onFilialChange(): void {
    this.anioSeleccionado.set(null);
    this.mesSeleccionado.set(null);
    this.mesesDeshabilitados = [];

    if (this.filialSeleccionada()) {
      this.anioDeshabilitado.set(false);
    } else {
      this.anioDeshabilitado.set(true);
      this.mesDeshabilitado.set(true);
    }

    this.limpiarDatos();
  }

  onAnioChange(): void {
    this.mesSeleccionado.set(null);
    this.mesesDeshabilitados = [];

    if (this.anioSeleccionado() && this.filialSeleccionada()) {
      this.buscarMesesCargados();
    } else {
      this.mesDeshabilitado.set(true);
    }

    this.limpiarDatos();
  }

  buscarMesesCargados(): void {
    const filial = this.filialSeleccionada();
    const anio = this.anioSeleccionado();

    if (!filial || !anio) {
      this.mesDeshabilitado.set(true);
      return;
    }

    const criterios: DatosBusqueda[] = [];

    const dbFilial = new DatosBusqueda();
    dbFilial.asignaValorConCampoPadre(
      TipoDatos.LONG,
      'filial',
      'codigo',
      filial.toString(),
      TipoComandosBusqueda.IGUAL
    );
    criterios.push(dbFilial);

    const dbAnio = new DatosBusqueda();
    dbAnio.asignaUnCampoSinTrunc(
      TipoDatos.LONG,
      'anioAfectacion',
      anio.toString(),
      TipoComandosBusqueda.IGUAL
    );
    criterios.push(dbAnio);

    this.cargaArchivoService.selectByCriteria(criterios).subscribe({
      next: (cargas: CargaArchivo[] | null) => {
        if (cargas && Array.isArray(cargas)) {
          this.mesesDeshabilitados = cargas
            .map(c => c.mesAfectacion)
            .filter((mes): mes is number => mes !== undefined && mes !== null);
        } else {
          this.mesesDeshabilitados = [];
        }
        this.mesDeshabilitado.set(false);
      },
      error: (error) => {
        console.error('Error al buscar meses cargados:', error);
        this.mesesDeshabilitados = [];
        this.mesDeshabilitado.set(false);
      }
    });
  }

  isMesDeshabilitado(mesValor: number): boolean {
    return this.mesesDeshabilitados.includes(mesValor);
  }

  getFilialNombre(codigo: number | null): string {
    if (!codigo) return 'N/A';
    const filial = this.filiales.find(f => f.codigo === codigo);
    return filial?.nombre || 'N/A';
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) {
      return;
    }

    const file = input.files[0];
    this.setSelectedFile(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      const file = files[0];
      this.setSelectedFile(file);
    }
  }

  /** ARCH (filial 2) responde en Excel/CSV/TXT; Petrocomercial sigue solo con TXT. */
  get esFilialArch(): boolean {
    return this.filialSeleccionada() === CODIGO_FILIAL_ARCH;
  }

  get extensionesAceptadas(): string {
    return this.esFilialArch ? EXTENSIONES_ARCH.join(',') : '.txt';
  }

  /** Plantilla de ARCH generada en el navegador: solo la línea de encabezado, sin backend. */
  descargarPlantillaArch(): void {
    const blob = new Blob([ENCABEZADO_PLANTILLA_ARCH + '\r\n'], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'plantilla-respuesta-arch.csv';
    enlace.click();
    URL.revokeObjectURL(url);
  }

  private setSelectedFile(file: File): void {
    const fileName = file.name.toLowerCase();

    if (this.esFilialArch) {
      // ARCH: se valida solo por extensión; el MIME de Excel/CSV varía según el navegador.
      if (!EXTENSIONES_ARCH.some(ext => fileName.endsWith(ext))) {
        this.mensajeErrorArchivo = `Archivo rechazado: "${file.name}". Solo se permiten archivos ${EXTENSIONES_ARCH.join(', ')}`;
        this.archivoValido = false;
        this.nombreArchivo = file.name;
        this.archivoSeleccionado = file;
        this.snackBar.open(
          `❌ ERROR: Solo se permiten archivos ${EXTENSIONES_ARCH.join(', ')}`,
          'Cerrar',
          {
            duration: 5000,
            panelClass: ['error-snackbar']
          }
        );
        return;
      }
      this.mensajeErrorArchivo = '';
      this.archivoValido = true;
      this.nombreArchivo = file.name;
      this.archivoSeleccionado = file;
      this.snackBar.open(
        `Archivo seleccionado: ${file.name}`,
        'Cerrar',
        { duration: 3000 }
      );
      return;
    }

    // Validar extensión del archivo
    if (!fileName.endsWith('.txt')) {
      this.mensajeErrorArchivo = `Archivo rechazado: "${file.name}". Solo se permiten archivos con extensión .txt`;
      this.archivoValido = false;
      this.nombreArchivo = file.name;
      this.archivoSeleccionado = file;
      this.snackBar.open(
        '❌ ERROR: Solo se permiten archivos con extensión .txt',
        'Cerrar',
        {
          duration: 5000,
          panelClass: ['error-snackbar']
        }
      );
      return;
    }

    // Validar tipo MIME (debe ser text/plain)
    if (file.type && file.type !== 'text/plain' && file.type !== '') {
      this.mensajeErrorArchivo = `Archivo rechazado: "${file.name}". Tipo detectado: ${file.type || 'desconocido'}. Solo archivos de texto plano (.txt) son permitidos`;
      this.archivoValido = false;
      this.nombreArchivo = file.name;
      this.archivoSeleccionado = file;
      this.snackBar.open(
        '❌ ERROR: El archivo seleccionado no es un archivo de texto válido',
        'Cerrar',
        {
          duration: 5000,
          panelClass: ['error-snackbar']
        }
      );
      return;
    }

    // Archivo válido - limpiar mensaje de error
    this.mensajeErrorArchivo = '';
    this.archivoValido = true;
    this.nombreArchivo = file.name;
    this.archivoSeleccionado = file;
    this.snackBar.open(
      `Archivo seleccionado: ${file.name}`,
      'Cerrar',
      { duration: 3000 }
    );
  }

  validarArchivo(): void {
    if (!this.archivoSeleccionado) {
      this.snackBar.open('No hay archivo seleccionado', 'Cerrar', { duration: 3000 });
      return;
    }

    // Solicitar confirmación para validar y guardar en el servidor
    const mesSeleccionado = this.mesSeleccionado();
    const anioSeleccionado = this.anioSeleccionado();
    const filialSeleccionada = this.filialSeleccionada();

    const mesNombre = this.meses.find(m => m.valor === mesSeleccionado)?.nombre || '';
    const filialNombre = this.getFilialNombre(filialSeleccionada);

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      width: '500px',
      data: {
        title: 'Confirmar Validación de Archivo',
        icon: 'upload_file',
        type: 'warning',
        message: '¿Desea validar y cargar el archivo al servidor? Este proceso enviará el archivo al backend para su procesamiento.',
        details: [
          { label: 'Archivo', value: String(this.nombreArchivo) },
          { label: 'Filial', value: String(filialNombre) },
          { label: 'Período', value: `${mesNombre} ${anioSeleccionado}` }
        ],
        confirmText: 'Validar y Cargar',
        cancelText: 'Cancelar',
        confirmIcon: 'check_circle',
        confirmColor: 'primary'
      }
    });    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.guardarArchivoEnServidor();
      }
    });
  }

  private guardarArchivoEnServidor(): void {
    if (!this.archivoSeleccionado) {
      this.snackBar.open('No hay archivo seleccionado', 'Cerrar', { duration: 3000 });
      return;
    }

    if (!this.anioSeleccionado() || !this.mesSeleccionado() || !this.filialSeleccionada()) {
      this.snackBar.open('Debe seleccionar año, mes y filial', 'Cerrar', { duration: 3000 });
      return;
    }

    this.isUploadingFile.set(true);

    // Enviar archivo al backend usando el servicio existente
    const filialObj = this.filiales.find(f => f.codigo === this.filialSeleccionada());
    if (!filialObj) {
      this.isUploadingFile.set(false);
      this.snackBar.open('Error: Filial no encontrada', 'Cerrar', { duration: 3000 });
      return;
    }

    const usuarioActual = this.obtenerUsuarioActual();
    if (!usuarioActual) {
      this.isUploadingFile.set(false);
      this.snackBar.open('Error: No se pudo obtener el usuario actual', 'Cerrar', { duration: 3000 });
      return;
    }

    const cargaArchivo: Partial<CargaArchivo> = {
      nombre: this.nombreArchivo,
      usuarioCarga: usuarioActual,
      filial: filialObj,
      rutaArchivo: '',
      mesAfectacion: this.mesSeleccionado()!,
      anioAfectacion: this.anioSeleccionado()!,
      estado: 1
    };

    // Llamar al servicio validaDatosArchivoPetro que solo necesita archivo y CargaArchivo
    this.serviciosAsoprep.validaDatosArchivoPetro(
      this.archivoSeleccionado,
      cargaArchivo as CargaArchivo
    ).subscribe({
      next: (cargaArchivo: CargaArchivo | null) => {
        this.isUploadingFile.set(false);

        if (cargaArchivo && cargaArchivo.codigo) {
          this.codigoCargaArchivo = cargaArchivo.codigo;

          this.snackBar.open(
            `✅ Validación completada exitosamente! Redirigiendo...`,
            'Cerrar',
            { duration: 3000 }
          );

          // Navegar al componente de detalle con el ID de la carga
          this.permisosService.ejecutarSiPermitido(
            Permisos.CRD_DETALLE_DE_CARGA,
            () => this.router.navigate(['/menucreditos/archivos-petro/carga/detalle', cargaArchivo.codigo]),
            (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
          );
        } else {
          this.snackBar.open(
            `⚠️ Error al guardar: No se recibió el objeto CargaArchivo`,
            'Cerrar',
            { duration: 6000 }
          );
        }
      },
      error: (error: any) => {
        this.isUploadingFile.set(false);
        this.snackBar.open(
          `Error al guardar archivo: ${mensajeDeError(error)}`,
          'Cerrar',
          { duration: 6000 }
        );
        console.error('Error al guardar archivo:', error);
      }
    });
  }

  private cargarDatosDesdeBackend(codigoCarga: number): void {
    this.isLoadingData.set(true);

    // 1. Obtener CargaArchivo
    this.cargaArchivoService.getById(codigoCarga.toString()).subscribe({
      next: (cargaArchivo: CargaArchivo | null) => {
        if (!cargaArchivo) {
          this.isLoadingData.set(false);
          this.snackBar.open('No se encontró la carga de archivo', 'Cerrar', { duration: 3000 });
          return;
        }

        this.cargaArchivoActual = cargaArchivo;
        this.totalesGenerales = {
          saldoActual: cargaArchivo.totalSaldoActual || 0,
          interesAnual: cargaArchivo.totalInteresAnual || 0,
          valorSeguro: cargaArchivo.totalValorSeguro || 0,
          totalDescontar: cargaArchivo.totalDescontar || 0,
          capitalDescontado: cargaArchivo.totalCapitalDescontado || 0,
          interesDescontado: cargaArchivo.totalInteresDescontado || 0,
          seguroDescontado: cargaArchivo.totalSeguroDescontado || 0,
          totalDescontado: cargaArchivo.totalDescontado || 0,
          capitalNoDescontado: cargaArchivo.totalCapitalNoDescontado || 0,
          interesNoDescontado: cargaArchivo.totalInteresNoDescontado || 0,
          desgravamenNoDescontado: cargaArchivo.totalDesgravamenNoDescontado || 0
        };

        // 2. Obtener DetallesCargaArchivo
        this.cargarDetallesCargaArchivo(codigoCarga);
      },
      error: (error) => {
        this.isLoadingData.set(false);
        console.error('Error al cargar CargaArchivo:', error);
        this.snackBar.open('Error al cargar datos de archivo', 'Cerrar', { duration: 3000 });
      }
    });
  }

  private cargarDetallesCargaArchivo(codigoCarga: number): void {
    const criterios: DatosBusqueda[] = [];
    const dbCarga = new DatosBusqueda();
    dbCarga.asignaValorConCampoPadre(
      TipoDatos.LONG,
      'cargaArchivo',
      'codigo',
      codigoCarga.toString(),
      TipoComandosBusqueda.IGUAL
    );
    criterios.push(dbCarga);

    this.detalleCargaArchivoService.selectByCriteria(criterios).subscribe({
      next: (detalles: DetalleCargaArchivo[] | null) => {
        if (!detalles || detalles.length === 0) {
          this.isLoadingData.set(false);
          this.snackBar.open('No se encontraron detalles de carga', 'Cerrar', { duration: 3000 });
          return;
        }

        // 3. Cargar partícipes para cada detalle
        this.cargarParticipesPorDetalle(detalles);
      },
      error: (error) => {
        this.isLoadingData.set(false);
        console.error('Error al cargar DetallesCargaArchivo:', error);
        this.snackBar.open('Error al cargar detalles', 'Cerrar', { duration: 3000 });
      }
    });
  }

  private cargarParticipesPorDetalle(detalles: DetalleCargaArchivo[]): void {
    const aportePromises = detalles.map(detalle => {
      return new Promise<AporteAgrupado>((resolve, reject) => {
        const criterios: DatosBusqueda[] = [];
        const dbDetalle = new DatosBusqueda();
        dbDetalle.asignaValorConCampoPadre(
          TipoDatos.LONG,
          'detalleCargaArchivo',
          'codigo',
          detalle.codigo!.toString(),
          TipoComandosBusqueda.IGUAL
        );
        criterios.push(dbDetalle);

        this.participeXCargaArchivoService.selectByCriteria(criterios).subscribe({
          next: (participes: ParticipeXCargaArchivo[] | null) => {
            const aporte: AporteAgrupado = {
              codigoAporte: detalle.codigoPetroProducto || '',
              descripcionAporte: detalle.nombreProductoPetro || '',
              registros: participes || [],
              totales: {
                saldoActual: detalle.totalSaldoActual || 0,
                interesAnual: detalle.totalInteresAnual || 0,
                valorSeguro: detalle.totalValorSeguro || 0,
                totalDescontar: detalle.totalDescontar || 0,
                capitalDescontado: detalle.totalCapitalDescontado || 0,
                interesDescontado: detalle.totalInteresDescontado || 0,
                seguroDescontado: detalle.totalSeguroDescontado || 0,
                totalDescontado: detalle.totalDescontado || 0,
                capitalNoDescontado: detalle.totalCapitalNoDescontado || 0,
                interesNoDescontado: detalle.totalInteresNoDescontado || 0,
                desgravamenNoDescontado: detalle.totalDesgravamenNoDescontado || 0
              }
            };
            resolve(aporte);
          },
          error: reject
        });
      });
    });

    Promise.all(aportePromises).then(aportes => {
      this.aporteAgrupados = aportes;
      this.totalRegistros = aportes.reduce((sum, a) => sum + a.registros.length, 0);

      // Procesar novedades con todos los registros
      const todosLosRegistros = aportes.flatMap(a => a.registros);
      this.procesarNovedades(todosLosRegistros);
      this.cargarNovedadesDescuentos(todosLosRegistros);

      this.isLoadingData.set(false);
      this.snackBar.open(
        `✅ Datos cargados: ${this.totalRegistros} registros en ${aportes.length} productos`,
        'Cerrar',
        { duration: 5000 }
      );
    }).catch(error => {
      this.isLoadingData.set(false);
      console.error('Error al cargar partícipes:', error);
      this.snackBar.open('Error al cargar datos de partícipes', 'Cerrar', { duration: 3000 });
    });
  }

  procesarArchivo(): void {
    const codigoCarga = this.codigoCargaArchivo || this.cargaArchivoActual?.codigo;

    if (!codigoCarga) {
      this.snackBar.open('No se encontró el código de la carga para procesar', 'Cerrar', { duration: 4000 });
      return;
    }

    // Quien pulsa «Procesar»; sin usuario `usuarioSesion()` cierra la sesión y no se llega a enviar.
    const usuario = usuarioSesion();
    this.isLoadingData.set(true);

    ejecutarConExcepcionDeAlerta(
      this.dialog,
      this.cargaArchivoActual?.alertaCuadre,
      (motivo) => this.serviciosAsoprep.aplicarPagosArchivoPetro(codigoCarga, usuario, motivo),
      () => this.isLoadingData.set(false),
      'aplicar los pagos de la carga',
    ).subscribe({
      next: () => {
        this.isLoadingData.set(false);
        this.archivoProcesado.set(true);
        this.snackBar.open('✅ Archivo procesado exitosamente', 'Cerrar', { duration: 5000 });
      },
      error: (error: any) => {
        this.isLoadingData.set(false);
        this.archivoProcesado.set(false);
        this.snackBar.open(`Error al procesar archivo: ${mensajeDeError(error, 'Error inesperado')}`, 'Cerrar', { duration: 6000 });
      }
    });
  }

  private obtenerUsuarioActual(): Usuario | null {
    // 1. Intentar desde UsuarioService (accede a memoria + localStorage)
    const usuarioService = this.usuarioService.getUsuarioLog();
    if (usuarioService && usuarioService.codigo) {
      return usuarioService;
    }

    // 2. Intentar desde AppStateService (memoria)
    const usuarioState = this.appStateService.getUsuario();
    if (usuarioState && usuarioState.codigo) {
      return usuarioState;
    }

    // 3. Fallback manual directo a localStorage (todas las claves posibles)
    const posiblesClavesUsuario = ['usuario', 'usuarioLog'];
    for (const clave of posiblesClavesUsuario) {
      const usuarioStr = localStorage.getItem(clave);
      if (!usuarioStr) {
        continue;
      }

      try {
        const usuario = JSON.parse(usuarioStr) as Usuario;
        if (usuario && usuario.codigo) {
          return usuario;
        }
      } catch (error) {
        console.error(`Error al parsear usuario desde localStorage (${clave}):`, error);
      }
    }

    // 4. Ultimo recourse: construir desde datos fragmentarios
    const userName = localStorage.getItem('userName')?.trim();
    const idUsuario = localStorage.getItem('idUsuario');
    if (userName || idUsuario) {
      return {
        codigo: idUsuario ? Number(idUsuario) : 0,
        nombre: userName || ''
      } as Usuario;
    }

    return null;
  }

  // ==================== MÓDULO DE NOVEDADES ====================

  /**
   * Cargar catálogo de novedades desde DetalleRubro con código padre 169
   */
  private cargarCatalogoNovedades(): void {
    const detalles = this.detalleRubroService.getDetallesByParent(RUBRO_NOVEDAES_CARGA);

    if (!detalles || detalles.length === 0) {
      return;
    }

    const catalogo: NovedadCarga[] = detalles.map(detalle => ({
      codigo: detalle.codigoAlterno,
      descripcion: detalle.descripcion || `Novedad ${detalle.codigoAlterno}`,
      tipo: detalle.codigoAlterno <= 3 ? 'PARTICIPE' : 'DESCUENTO',
      severidad: this.mapearSeveridad(detalle.codigoAlterno),
      icono: this.mapearIcono(detalle.codigoAlterno),
      colorChip: this.mapearColor(detalle.codigoAlterno)
    }));

    this.catalogoNovedades.set(catalogo);
  }

  /**
   * Procesar novedades después de cargar datos desde backend
   */
  private procesarNovedades(todosLosRegistros: ParticipeXCargaArchivo[]): void {
    const catalogo = this.catalogoNovedades();

    if (catalogo.length === 0) {
      return;
    }

    const agrupadas = this.novedadCargaService.agruparPorNovedad(
      todosLosRegistros,
      catalogo
    );

    this.novedadesAgrupadas.set(agrupadas);
  }

  private cargarNovedadesDescuentos(registros: ParticipeXCargaArchivo[]): void {
    const registrosValidos = registros.filter(r => r.codigo !== undefined && r.codigo !== null);

    if (registrosValidos.length === 0) {
      this.novedadesDescuentos.set([]);
      return;
    }

    this.isLoadingNovedadesDescuentos.set(true);

    const registrosByCodigo = new Map<number, ParticipeXCargaArchivo>(
      registrosValidos.map(r => [r.codigo, r])
    );

    const requests = registrosValidos.map((registro) => {
      const criterios: DatosBusqueda[] = [];
      const dbParticipe = new DatosBusqueda();
      dbParticipe.asignaValorConCampoPadre(
        TipoDatos.LONG,
        'participeXCargaArchivo',
        'codigo',
        registro.codigo.toString(),
        TipoComandosBusqueda.IGUAL
      );
      criterios.push(dbParticipe);

      return this.novedadParticipeCargaService.selectByCriteria(criterios).pipe(
        map((novedades) => (novedades || []).map((novedad) => {
          const codigoParticipe = novedad.participeXCargaArchivo?.codigo;
          const participeCompleto = codigoParticipe ? registrosByCodigo.get(codigoParticipe) : undefined;

          return {
            ...novedad,
            participeXCargaArchivo: participeCompleto || novedad.participeXCargaArchivo
          } as NovedadParticipeCarga;
        })),
        catchError(() => of([] as NovedadParticipeCarga[]))
      );
    });

    forkJoin(requests).subscribe({
      next: (resultado) => {
        const novedades = resultado
          .flat()
          .filter(n => (n.tipoNovedad || 0) > 3)
          .sort((a, b) => (a.tipoNovedad || 0) - (b.tipoNovedad || 0));

        this.novedadesDescuentos.set(novedades);
        this.isLoadingNovedadesDescuentos.set(false);
      },
      error: (error) => {
        console.error('Error al cargar novedades de descuentos:', error);
        this.novedadesDescuentos.set([]);
        this.isLoadingNovedadesDescuentos.set(false);
      }
    });
  }

  /**
   * Toggle expansión de novedad
   */
  toggleExpansion(codigo: number): void {
    this.expandedNovedad.update(current =>
      current === codigo ? null : codigo
    );
  }

  /**
   * Cambiar tab de novedades
   */
  onTabNovedadChange(index: number): void {
    this.tabNovedadSeleccionado.set(index);
  }

  /**
   * Contar novedades por tipo
   */
  contarNovedades(tipo: 'PARTICIPE'): number {
    return this.novedadesAgrupadas()
      .filter(n => n.novedad.tipo === tipo)
      .reduce((sum, n) => sum + n.total, 0);
  }

  get novedadesParticipes(): NovedadAgrupada[] {
    return this.novedadesAgrupadas().filter(n => n.novedad.tipo === 'PARTICIPE');
  }

  get totalNovedadesDescuentos(): number {
    return this.novedadesDescuentos().length;
  }

  getDescripcionTipoNovedad(tipoNovedad: number | null | undefined): string {
    if (tipoNovedad === null || tipoNovedad === undefined) {
      return '-';
    }

    const novedadCatalogo = this.catalogoNovedades().find(n => n.codigo === tipoNovedad);
    if (novedadCatalogo) {
      return `${tipoNovedad} - ${novedadCatalogo.descripcion}`;
    }

    return `Novedad ${tipoNovedad}`;
  }

  exportarNovedadesDescuentosACSV(): void {
    const data = this.novedadesDescuentos();

    if (!data.length) {
      this.snackBar.open('No hay novedades de descuentos para exportar', 'Cerrar', { duration: 3000 });
      return;
    }

    const rows = data.map((item) => ({
      codigoPetro: item.participeXCargaArchivo?.codigoPetro || '-',
      participe: item.participeXCargaArchivo?.nombre || '-',
      tipoNovedad: this.getDescripcionTipoNovedad(item.tipoNovedad),
      descripcion: item.descripcion || '-',
      codigoProducto: item.codigoProducto || '-',
      codigoPrestamo: item.codigoPrestamo || '-',
      idAsoprepPrestamo: item.idAsoprepPrestamo || '-',
      codigoCuota: item.codigoCuota || '-',
      montoEsperado: Number(item.montoEsperado || 0),
      montoRecibido: Number(item.montoRecibido || 0),
      montoDiferencia: Number(item.montoDiferencia || 0)
    }));

    const headers = [
      'Código Petro',
      'Partícipe',
      'Tipo Novedad',
      'Descripción',
      'Código Producto',
      'Código Préstamo',
      'ID ASOPREP',
      'Código Cuota',
      'Monto Esperado',
      'Monto Recibido',
      'Monto Diferencia'
    ];

    const dataKeys = [
      'codigoPetro',
      'participe',
      'tipoNovedad',
      'descripcion',
      'codigoProducto',
      'codigoPrestamo',
      'idAsoprepPrestamo',
      'codigoCuota',
      'montoEsperado',
      'montoRecibido',
      'montoDiferencia'
    ];

    const fileName = `novedades_descuentos_carga_${this.codigoCargaArchivo || 'sin-id'}`;
    this.exportService.exportToCSV(rows, fileName, headers, dataKeys);
    this.snackBar.open(`Exportadas ${rows.length} novedades de descuentos a CSV`, 'Cerrar', { duration: 3000 });
  }

  /**
   * Corregir registro según tipo de novedad
   */
  corregirRegistro(registro: ParticipeXCargaArchivo): void {
    const novedad = registro.novedadesCarga;

    if (novedad === 1) {
      this.corregirParticipeNoEncontrado(registro);
    } else if (novedad === 2) {
      this.corregirDuplicado(registro);
    } else {
      this.snackBar.open(
        `⚠ Corrección para novedad ${novedad} no implementada aún`,
        'Cerrar',
        { duration: 3000 }
      );
    }
  }

  /**
   * Corregir partícipe no encontrado (Novedad 1)
   */
  private corregirParticipeNoEncontrado(registro: ParticipeXCargaArchivo): void {
    this.novedadCargaService.buscarParticipesSimilares(
      registro.nombre,
      registro.codigoPetro
    ).subscribe({
      next: (similares) => {
        // TODO: Abrir dialog de selección
        this.snackBar.open(
          `✓ Encontrados ${similares.length} partícipes similares`,
          'Cerrar',
          { duration: 3000 }
        );
      },
      error: (error) => {
        console.error('❌ Error al buscar similares:', error);
        this.snackBar.open(
          '❌ Error al buscar partícipes similares',
          'Cerrar',
          { duration: 3000 }
        );
      }
    });
  }

  /**
   * Corregir duplicado (Novedad 2)
   */
  private corregirDuplicado(registro: ParticipeXCargaArchivo): void {
    // TODO: Implementar lógica de duplicados
  }

  /**
   * Mapear código de novedad a severidad
   */
  private mapearSeveridad(codigo: number): 'success' | 'warning' | 'error' {
    if (codigo === 0) return 'success';
    if (codigo <= 2) return 'warning';
    return 'error';
  }

  /**
   * Mapear código de novedad a icono Material
   */
  private mapearIcono(codigo: number): string {
    const iconos: Record<number, string> = {
      0: 'check_circle',
      1: 'person_search',
      2: 'content_copy',
      3: 'error',
      4: 'payments',
      5: 'account_balance',
      6: 'receipt',
      7: 'warning',
      8: 'priority_high',
      18: 'history',
      19: 'content_copy',
      20: 'do_not_disturb_on',
      21: 'money_off',
      22: 'sync_problem',
      23: 'rule'
    };
    return iconos[codigo] || 'help';
  }

  /**
   * Mapear código de novedad a color de chip
   */
  private mapearColor(codigo: number): string {
    if (codigo === 0) return 'primary';
    if (codigo <= 2) return 'accent';
    return 'warn';
  }
}
