import { CommonModule } from '@angular/common';
import { Component, OnInit, AfterViewInit, AfterViewChecked, ViewChild } from '@angular/core';
import { FormControl } from '@angular/forms';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';

import { CentroCostoUtilsService } from '../../../../../shared/services/centro-costo-utils.service';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { CentroCosto } from '../../../model/centro-costo';
import { CentroCostoService } from '../../../service/centro-costo.service';
import { CentroCostoCxpDialogComponent } from '../../../dialog/centro-costo-cxp/centro-costo-cxp-dialog.component';
import { CentroGridFormComponent } from './centro-grid-form.component';

@Component({
  selector: 'app-centro-grid',
  standalone: true,
  imports: [
    CommonModule,
    MaterialFormModule,
  ],
  templateUrl: './centro-grid.component.html',
  styleUrls: ['./centro-grid.component.scss'],
})
export class CentroGridComponent implements OnInit, AfterViewInit, AfterViewChecked {
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  @ViewChild(MatSort) sort!: MatSort;

  // Data source
  dataSource = new MatTableDataSource<CentroCosto>();
  originalData: CentroCosto[] = [];

  // Table configuration
  displayedColumns: string[] = [
    'numero',
    'nombre',
    'tipo',
    'fechaIngreso',
    'fechaInactivo',
    'actions',
  ];

  // Filters
  searchControl = new FormControl('');
  selectedTipo = new FormControl('');
  selectedEstado = new FormControl('');

  // UI State
  loading = false;
  error: string | null = null;

  // Opciones de filtro
  tipoOptions = [
    { value: '', label: 'Todos los tipos' },
    { value: 1, label: 'Movimiento' },
    { value: 2, label: 'Acumulación' },
  ];

  estadoOptions = [
    { value: '', label: 'Todos los estados' },
    { value: 1, label: 'Activo' },
    { value: 0, label: 'Inactivo' },
  ];

  constructor(
    private centroCostoService: CentroCostoService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar,
    private centroUtils: CentroCostoUtilsService,
    private permisosService: PermisosService
  ) {}

  ngOnInit(): void {
    this.loadData();
    this.setupFilters();
  }

  ngAfterViewInit(): void {
    // La tabla (con su paginador y su matSort) vive dentro de `*ngIf="!loading && !error"`, y
    // `loading` se pone en `true` de forma síncrona en `loadData()`, llamado desde `ngOnInit` —
    // que corre antes que `ngAfterViewInit`. Acá el contenedor ya está oculto: el paginador y el
    // sort todavía no existen en el DOM y `ViewChild` resuelve `undefined` (con el código viejo,
    // `this.sort.sort(...)` de más abajo tiraba sobre `undefined`). `ngAfterViewInit` corre una
    // sola vez, así que esta asignación por sí sola nunca se repite cuando el contenedor aparece
    // más tarde. La reconexión real está en `ngAfterViewChecked`.
    this.conectarPaginadorYOrden();
  }

  ngAfterViewChecked(): void {
    this.conectarPaginadorYOrden();
  }

  /**
   * Idempotente: solo reasigna cuando la referencia cambió, para no forzar trabajo en cada check.
   * El ordenamiento personalizado y el orden por defecto se configuran una sola vez, justo cuando
   * el sort se conecta de verdad — no en cada check.
   */
  private conectarPaginadorYOrden(): void {
    if (this.paginator && this.dataSource.paginator !== this.paginator) {
      this.dataSource.paginator = this.paginator;
    }
    if (this.sort && this.dataSource.sort !== this.sort) {
      this.dataSource.sort = this.sort;

      // Configurar ordenamiento personalizado para códigos jerárquicos
      this.dataSource.sortingDataAccessor = (data: CentroCosto, sortHeaderId: string) => {
        switch (sortHeaderId) {
          case 'numero':
            // Construir código jerárquico y convertirlo a formato ordenable (1, 1.1, 1.1.1, etc.)
            const codigoJerarquico = this.buildCodigoStrForCentro(data);
            return this.centroUtils.getCodigoForSorting(codigoJerarquico);
          case 'nombre':
            return data.nombre.toLowerCase();
          case 'tipo':
            return data.tipo;
          case 'fechaIngreso':
            return data.fechaIngreso ? new Date(data.fechaIngreso).getTime() : 0;
          case 'fechaInactivo':
            return data.fechaInactivo ? new Date(data.fechaInactivo).getTime() : 0;
          default:
            return '';
        }
      };

      // Establecer ordenamiento por defecto por número jerárquico
      this.sort.sort({
        id: 'numero',
        start: 'asc',
        disableClear: false,
      });
    }
  }

  loadData(): void {
    this.loading = true;
    this.error = null;

    // Obtener empresa del usuario logueado
    const empresaCodigo = parseInt(localStorage.getItem('idSucursal') || '280', 10);

    this.centroCostoService.getAll().subscribe({
      next: (centros: CentroCosto[] | null) => {
        const lista = centros || [];
        const filtrados = lista.filter((c) => c.empresa?.codigo === empresaCodigo);
        console.log(
          `[CentroGridComponent] Centros cargados (empresa ${empresaCodigo}):`,
          filtrados.length
        );

        this.originalData = filtrados;
        this.applyFilters();
        this.loading = false;
      },
      error: (error) => {
        console.error('[CentroGridComponent] Error loading centros:', error);
        this.error = 'Error al cargar los centros de costo desde el backend';
        this.originalData = [];
        this.loading = false;
      },
    });
  }

  setupFilters(): void {
    const combineFilters = () => {
      this.applyFilters();
    };

    this.searchControl.valueChanges.subscribe(combineFilters);
    this.selectedTipo.valueChanges.subscribe(combineFilters);
    this.selectedEstado.valueChanges.subscribe(combineFilters);
  }

  applyFilters(): void {
    let filtered = [...this.originalData];

    // Filtro de búsqueda por texto
    const searchTerm = this.searchControl.value?.toLowerCase() || '';
    if (searchTerm) {
      filtered = filtered.filter(
        (centro) =>
          centro.nombre.toLowerCase().includes(searchTerm) ||
          centro.numero.toString().toLowerCase().includes(searchTerm)
      );
    }

    // Filtro por tipo
    const tipoValue = this.selectedTipo.value;
    if (tipoValue !== '' && tipoValue !== null) {
      filtered = filtered.filter((centro) => centro.tipo === Number(tipoValue));
    }

    // Filtro por estado
    const estadoValue = this.selectedEstado.value;
    if (estadoValue !== '' && estadoValue !== null) {
      filtered = filtered.filter((centro) => centro.estado === Number(estadoValue));
    }

    // Ordenar jerárquicamente los datos filtrados (1, 1.1, 1.1.1, 2, 2.1, etc.)
    filtered.sort((a, b) => {
      const codigoA = this.buildCodigoStrForCentro(a);
      const codigoB = this.buildCodigoStrForCentro(b);
      const sortableA = this.centroUtils.getCodigoForSorting(codigoA);
      const sortableB = this.centroUtils.getCodigoForSorting(codigoB);
      return sortableA.localeCompare(sortableB);
    });

    this.dataSource.data = filtered;
  }

  // CRUD Operations
  onAdd(): void {
    this.snackBar.open(
      'Para crear nuevos centros de costo, utiliza la vista de árbol donde puedes gestionar la jerarquía completa.',
      'Entendido',
      {
        duration: 5000,
        panelClass: ['info-snackbar'],
      }
    );
  }

  onEdit(centroCosto: CentroCosto): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CNT_FORMULARIO_CENTRO_GRID,
      () => {
        const dialogRef = this.dialog.open(CentroGridFormComponent, {
          width: '600px',
          data: { item: centroCosto },
        });

        dialogRef.afterClosed().subscribe((result) => {
          if (result) {
            this.loadData();
            this.snackBar.open('Centro de costo actualizado exitosamente', 'Cerrar', {
              duration: 3000,
              panelClass: ['success-snackbar'],
            });
          }
        });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  /** Sustentos permitidos y cuenta del IVA por tarifa (CXP). */
  onConfigCxp(centroCosto: CentroCosto): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CNT_FORMULARIO_CENTRO_GRID,
      () => this.dialog.open(CentroCostoCxpDialogComponent, { width: '720px', maxHeight: '90vh', data: { centro: centroCosto } }),
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  onDelete(centroCosto: CentroCosto): void {
    // Validar que el centro tenga un código válido del backend
    if (!centroCosto.codigo || centroCosto.codigo === 0) {
      this.snackBar.open('No se puede eliminar un centro sin código válido', 'Cerrar', {
        duration: 3000,
        panelClass: ['error-snackbar'],
      });
      return;
    }

    if (confirm(`¿Está seguro de eliminar el centro de costo "${centroCosto.nombre}"?`)) {
      this.centroCostoService.delete(centroCosto.codigo).subscribe({
        next: (success) => {
          if (success) {
            this.loadData();
            this.snackBar.open('Centro de costo eliminado', 'Cerrar', {
              duration: 3000,
              panelClass: ['success-snackbar'],
            });
          }
        },
        error: (error) => {
          console.error('Error deleting centro:', error);
          this.snackBar.open('Error al eliminar el centro de costo', 'Cerrar', {
            duration: 5000,
            panelClass: ['error-snackbar'],
          });
        },
      });
    }
  }

  // Utility methods delegados a utils
  getTipoLabel(tipo: number): string {
    return this.centroUtils.getTipoLabel(tipo);
  }

  getTipoClass(tipo: number): string {
    return this.centroUtils.getTipoClass(tipo);
  }

  getEstadoLabel(estado: number): string {
    return this.centroUtils.getEstadoLabel(estado);
  }

  formatDate(date?: Date): string {
    return this.centroUtils.formatFecha(date);
  }

  /**
   * Construye el código jerárquico de un centro de costo (ej: "1", "1.1", "1.1.2")
   * @param centro - Centro de costo
   * @returns Código jerárquico como string
   */
  private buildCodigoStrForCentro(centro: CentroCosto): string {
    // Reconstruir código jerárquico desde el centro
    if (!centro.idPadre) {
      return String(centro.numero);
    }
    const parent = this.originalData.find((c) => c.codigo === centro.idPadre);
    if (!parent) {
      return String(centro.numero);
    }
    const parentCodigo = this.buildCodigoStrForCentro(parent);
    return `${parentCodigo}.${centro.numero}`;
  }

  // Actions
  clearFilters(): void {
    this.searchControl.setValue('');
    this.selectedTipo.setValue('');
    this.selectedEstado.setValue('');
  }

  exportData(): void {
    // Implementar exportación
    this.snackBar.open('Funcionalidad de exportación en desarrollo', 'Cerrar', {
      duration: 3000,
    });
  }

  refreshData(): void {
    this.loadData();
  }
}
