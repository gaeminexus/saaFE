import { animate, state, style, transition, trigger } from '@angular/animations';
import { AfterViewInit, ChangeDetectorRef, Component, EventEmitter, forwardRef, Input, OnInit, OnChanges, SimpleChanges, Output, ViewChild, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator, MatPaginatorIntl } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import { AccionesGrid } from '../../../constantes';
import { GetLocatorService } from '../../../service-locator/get-locator.service';
import { ServiceLocatorService } from '../../../service-locator/service-locator.service';
import { AddTableDialogComponent } from '../../dialogs/add-table/add-table-dialog.component';
import { EditTableDialogComponent } from '../../dialogs/edit-table/edit-table-dialog.component';
import { RemoveTableDialogComponent } from '../../dialogs/remove-table/remove-table-dialog.component';
import { FieldConfig } from '../../dynamic-form/model/field.interface';
import { FieldFormat } from '../../model/field-format-interface';
import { FooterOperations } from '../../model/fields-constants';
import { TableConfig } from '../../model/table-interface';
import { MaterialFormModule } from '../../../../modules/material-form.module';
import { mensajeDeError } from '../../../../utils/mensaje-error.util';
import { Injectable } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FuncionesTableService } from '../../service/funciones-table.service';

// Clase para internacionalización del paginador en español
@Injectable()
export class MatPaginatorIntlEs extends MatPaginatorIntl {
  override itemsPerPageLabel = 'Items por página:';
  override nextPageLabel = 'Siguiente';
  override previousPageLabel = 'Anterior';
  override firstPageLabel = 'Primera página';
  override lastPageLabel = 'Última página';

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    if (length === 0 || pageSize === 0) {
      return `0 de ${length}`;
    }
    length = Math.max(length, 0);
    const startIndex = page * pageSize;
    const endIndex = startIndex < length ?
      Math.min(startIndex + pageSize, length) :
      startIndex + pageSize;
    return `${startIndex + 1} - ${endIndex} de ${length}`;
  };
}

@Component({
  selector: 'app-table-basic-hijos',
  standalone: true,
  imports: [
    CommonModule,
    MaterialFormModule,
    FormsModule,
    forwardRef(() => TableBasicHijosComponent) // Referencia recursiva al mismo componente
  ],
  providers: [
    { provide: MatPaginatorIntl, useClass: MatPaginatorIntlEs }
  ],
  templateUrl: './table-basic-hijos.component.html',
  styleUrl: './table-basic-hijos.component.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  animations: [
    trigger('detailExpand', [
      state('collapsed', style({height: '0px', minHeight: '0'})),
      state('expanded', style({height: '*'})),
      transition('expanded <=> collapsed', animate('225ms cubic-bezier(0.4, 0.0, 0.2, 1)')),
    ]),
  ],
})
export class TableBasicHijosComponent implements OnInit, OnChanges, AfterViewInit {

  @Input()
  configTable!: TableConfig;
  @Input()
  tableHijosConfig!: TableConfig[];

  @Output() emiteRegistro = new EventEmitter<any>();
  @Output() emiteButtonExtra = new EventEmitter<any>();
  @Output() emiteError = new EventEmitter<{
    mensaje: string;
    codigoHttp?: number;
  }>();
  @Output() emiteResultadoOperacion = new EventEmitter<{
    operacion: number;
    resultado: any;
    datosEnviados: any;
    exitoso: boolean;
    codigoHttp?: number;
  }>();

  textoFiltro!: string;
  fields!: FieldFormat[];
  registros!: any[];
  regConfig!: FieldConfig[];
  entidad!: number;
  hijos!: any[];
  selectedRowIndex = 0;
  existe = true;
  tootTipExtra = '';
  tamPag = 10;
  salto = 25;

  @ViewChild(MatPaginator, { static: false })
  paginator!: MatPaginator;
  @ViewChild(MatSort, { static: false })
  sort!: MatSort;

  expandedElement: any | null;

  dataSource = new MatTableDataSource();
  displayedColumnsActions: string[] = [];

  // Inyección usando inject() para evitar dependencias circulares
  public serviceLocatorService = inject(ServiceLocatorService);
  public getLocatorService = inject(GetLocatorService);
  public dialog = inject(MatDialog);
  private changeDetectorRefs = inject(ChangeDetectorRef);
  private snackBar = inject(MatSnackBar);
  private sanitizer = inject(DomSanitizer);
  public funciones = inject(FuncionesTableService);

  constructor() { }

  shouldShowExpandedDetail = (): boolean => {
    return this.configTable?.tiene_hijos || false;
  };

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['configTable'] && this.configTable) {

      this.fields = this.configTable.fields || [];
      this.registros = this.configTable.registros || [];
      this.regConfig = this.configTable.regConfig || [];
      this.entidad = this.configTable.entidad || 0;

      if (this.dataSource) {
        this.dataSource.data = this.registros || [];

        // Reconfigurar el sort después de actualizar los datos
        this.configurarSort();

        // Forzar actualización del paginador
        this.actualizarPaginador();
      }

      // Regenerar la configuración cuando cambien los datos
      this.generaArregloBotonesInicial();
      this.configurarPropiedadesTabla();

      // Reinicializar sort después de cambios en la configuración
      setTimeout(() => {
        this.configurarSort();
        this.actualizarPaginador();
      }, 0);
    }
  }

  configurarPropiedadesTabla(): void {
    if (!this.configTable) {
      return;
    }

    const validaPaginador = 'paginator' in this.configTable;
    if (!validaPaginador) {
      this.configTable.paginator = true;
    }

    const validaFilter = 'filter' in this.configTable;
    if (!validaFilter) {
      this.configTable.filter = true;
    }

    const validaNumPaginator = 'paginator_start' in this.configTable;
    if (!validaNumPaginator) {
      this.tamPag = 10;
    } else {
      this.tamPag = this.configTable.paginator_start || 10;
    }

    const validaPaginatorSalto = 'paginator_salto' in this.configTable;
    if (!validaPaginatorSalto) {
      this.salto = 25;
    } else {
      this.salto = this.configTable.paginator_salto || 25;
    }

    const toolTip = 'tipButtonExtra' in this.configTable;
    if (toolTip) {
      this.tootTipExtra = this.configTable.tipButtonExtra || 'Edita registro';
    } else {
      this.tootTipExtra = 'Edita registro';
    }

    this.fields.forEach(value => {
      const existeSort = 'fSort' in value;
      if (!existeSort) {
        value.fSort = true;
      }
    });

    if (this.tableHijosConfig) {
      this.hijos = this.tableHijosConfig.filter(s => s.entidad_padre === this.entidad);
    }
  }

  ngOnInit(): void {
    // Validación inicial para evitar errores cuando configTable es undefined
    if (!this.configTable) {
      this.fields = [];
      this.registros = [];
      this.regConfig = [];
      this.entidad = 0;
      this.dataSource.data = [];
      return;
    }

    this.fields = this.configTable.fields || [];
    this.registros = this.configTable.registros || [];
    this.regConfig = this.configTable.regConfig || [];
    this.entidad = this.configTable.entidad || 0;

    this.dataSource.data = this.registros;
    this.generaArregloBotonesInicial();
    this.configurarPropiedadesTabla();

  }

  generaArregloBotonesInicial(): void {
    if (!this.configTable) {
      return;
    }

    this.displayedColumnsActions = []; // Limpiar el array antes de llenarlo

    // PRIMERO: Columna de acciones unificada al inicio
    const tieneAcciones = this.configTable.edit || this.configTable.remove ||
                         this.configTable.buttonExtra || this.configTable.tiene_hijos;

    if (tieneAcciones) {
      this.displayedColumnsActions.push('acciones_unificadas');
    }

    // SEGUNDO: Las columnas de datos
    this.fields.forEach(r => {
      if (r.column) {
        this.displayedColumnsActions.push(r.column);
      }
    });
  }

  ngAfterViewInit(): void {

    // Configurar paginator
    if (this.configTable?.paginator && this.paginator) {
      this.dataSource.paginator = this.paginator;
    } else {
      this.dataSource.paginator = null;
    }

    // Configurar sort
    if (this.sort) {
      this.dataSource.sort = this.sort;

      // Configurar sortingDataAccessor para campos anidados si es necesario
      this.dataSource.sortingDataAccessor = (item: any, property: string) => {
        if (property && item) {
          // Manejo de propiedades anidadas (ej: "campo.subcampo")
          if (property.includes('.')) {
            return property.split('.').reduce((o: any, p: string) => o && o[p], item);
          }
          // Convertir a string para comparación consistente
          const value = item[property];
          return value !== null && value !== undefined ? value.toString() : '';
        }
        return '';
      };

      // Verificar que el sort tenga las columnas correctas
      setTimeout(() => {
      }, 100);
    } else {
    }

    // Forzar detección de cambios
    this.changeDetectorRefs.detectChanges();
  }

  /**
   * Copia superficial del `regConfig` para cada apertura de diálogo.
   *
   * Los dos diálogos **escriben dentro de los `FieldConfig`** —`asignaValoresaForm` asigna
   * `val.value` y `val.selected`—, así que con la instancia compartida la edición de una fila
   * dejaba sus valores pegados en la configuración: el siguiente «Agregar Registro» abría
   * precargado con los datos del registro que se acababa de editar. Y como la mutación es sobre
   * el objeto, sobrevivía a cualquier reasignación del array.
   *
   * Es la misma forma que el defecto de la fecha de hoy y el de «Aprobada» en `No`: **el
   * formulario se ve completo y correcto, y lleva un valor que nadie puso**. Peor aquí, porque el
   * valor es de un registro real y por tanto perfectamente plausible.
   *
   * Superficial y no profunda a propósito: `collections` se comparte —son las listas de los
   * combos, que pueden ser miles de filas y no se mutan por fila— y lo que se separa es
   * exactamente lo que los diálogos escriben.
   */
  private configParaDialogo(): FieldConfig[] {
    return this.regConfig.map((campo) => ({ ...campo }));
  }

  add(): void {
    const dialogRef = this.dialog.open(AddTableDialogComponent, {
      // `autoFocus: dialog` en vez del primer campo enfocable, y es una guarda funcional, no
      // visual. Si el foco cae en el primer autocomplete, su panel se abre solo y se dibuja
      // **encima** de los campos de abajo: el siguiente clic —dirigido al segundo campo— aterriza
      // en la primera opcion de la lista y `seleccion()` la escribe en el control, cambiando una
      // referencia que el usuario no toco y sin avisar de nada. Verificado el 2026-08-21 en
      // Novedades del periodo: al abrir la edicion de Cossio, `document.elementFromPoint` sobre el
      // campo Concepto devolvia la opcion «BARCENAS BERMEO», y teclear ahi cambiaba el empleado de
      // 50 a 44.
      disableClose: true,
      autoFocus: 'dialog',
      data: {
        regConfig: this.configParaDialogo(),
        entidad: this.entidad,
        accion: AccionesGrid.ADD,
        onSave: async (datos: any) => {
          if (this.configTable.es_hijo && this.configTable.campo_padre) {
            datos[this.configTable.campo_padre] = this.configTable.reg_padre;
          }
          await this.ejecuta(AccionesGrid.ADD, datos);
        }
      }
    });
  }

  edit(registro: any): void {
    const dialogRef = this.dialog.open(EditTableDialogComponent, {
      // `autoFocus: dialog` en vez del primer campo enfocable, y es una guarda funcional, no
      // visual. Si el foco cae en el primer autocomplete, su panel se abre solo y se dibuja
      // **encima** de los campos de abajo: el siguiente clic —dirigido al segundo campo— aterriza
      // en la primera opcion de la lista y `seleccion()` la escribe en el control, cambiando una
      // referencia que el usuario no toco y sin avisar de nada. Verificado el 2026-08-21 en
      // Novedades del periodo: al abrir la edicion de Cossio, `document.elementFromPoint` sobre el
      // campo Concepto devolvia la opcion «BARCENAS BERMEO», y teclear ahi cambiaba el empleado de
      // 50 a 44.
      disableClose: true,
      autoFocus: 'dialog',
      data: {
        regConfig: this.configParaDialogo(),
        entidad: this.entidad,
        accion: AccionesGrid.EDIT,
        registro,
        onSave: async (datos: any) => {
          await this.ejecuta(AccionesGrid.EDIT, datos);
        }
      }
    });
  }

  delete(registro: any): void{
    const dialogRef = this.dialog.open(RemoveTableDialogComponent, {
          disableClose: true,
          data: {
            registro,
          }
        });

    dialogRef.afterClosed().subscribe(result => {
      if (result === 1){
        this.ejecuta(AccionesGrid.REMOVE, registro.codigo);
      }
    });
  }

  async ejecuta(opcion: number, result: any): Promise<void> {
    // Aplicar transformación onBeforeSave si existe.
    // En REMOVE no: ahí `result` es el codigo del registro, no el cuerpo. Pasarlo por
    // onBeforeSave lo envuelve en un objeto y la URL sale como /rest/tabla/[object Object],
    // que responde 404 sin borrar nada. Verificado contra el desplegado el 2026-08-20.
    const datosAEnviar =
      this.configTable?.onBeforeSave && opcion !== AccionesGrid.REMOVE
        ? this.configTable.onBeforeSave(result)
        : result;

    try {
      // Ejecutar la operación principal y capturar el resultado
      const resultadoOperacion = await this.serviceLocatorService.ejecutaServicio(this.entidad, datosAEnviar, opcion);
      // Emitir el resultado al componente padre con información de éxito
      this.emiteResultadoOperacion.emit({
        operacion: opcion,
        resultado: resultadoOperacion,
        datosEnviados: datosAEnviar,
        exitoso: true,
        codigoHttp: 200
      });

      // Recargar datos después de la operación
      if (this.configTable.es_hijo) {
        try {
          const re = await this.getLocatorService.obtienePorPadre(
            this.entidad,
            this.configTable.reg_padre.codigo
          );
          this.asignaYRefresca(re);
        } catch (error) {
          this.mostrarMensajeError('Error al cargar los datos relacionados', error);
        }
      } else {
        try {
          const re = await this.serviceLocatorService.recargarValores(this.entidad);
          this.asignaYRefresca(re);
        } catch (error) {
          this.mostrarMensajeError('Error al recargar los datos', error);
        }
      }
    } catch (error: any) {
      this.mostrarMensajeError('Error al procesar la operación', error);

      // Emitir el resultado al componente padre con información de error
      this.emiteResultadoOperacion.emit({
        operacion: opcion,
        resultado: mensajeDeError(error, 'Error desconocido'),
        datosEnviados: datosAEnviar,
        exitoso: false,
        codigoHttp: error?.status || 500
      });
    }
  }

  asignaYRefresca(regist: any): void {
    // Formatear datos si existe la función onDataUpdate en la configuración
    const datosFormateados = this.configTable?.onDataUpdate
      ? this.configTable.onDataUpdate(regist)
      : regist;

    this.dataSource.data = datosFormateados;
    this.registros = datosFormateados;

    // Reconfigurar el sort después de actualizar los datos
    this.configurarSort();

    // Forzar actualización del paginador
    this.actualizarPaginador();

    this.changeDetectorRefs.detectChanges();
  }

  private actualizarPaginador(): void {
    if (this.paginator && this.dataSource) {
      // Desconectar y reconectar el paginador para forzar actualización
      const currentPage = this.paginator.pageIndex;
      this.dataSource.paginator = null;

      setTimeout(() => {
        if (this.paginator) {
          this.dataSource.paginator = this.paginator;
          // Restaurar la página si es válida
          if (currentPage < this.paginator.getNumberOfPages()) {
            this.paginator.pageIndex = currentPage;
          } else {
            this.paginator.firstPage();
          }
        }
      }, 0);
    }
  }

  private configurarSort(): void {
    if (this.sort && this.dataSource) {
      // Desconectar el sort temporalmente
      this.dataSource.sort = null;

      // Reconectar después de un tick
      setTimeout(() => {
        if (this.sort) {
          this.dataSource.sort = this.sort;
        }
      }, 0);
    }
  }

  // tslint:disable-next-line: typedef
  applyFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.dataSource.filter = filterValue.trim().toLowerCase();

    if (this.dataSource.paginator) {
      this.dataSource.paginator.firstPage();
    }
  }

  clearFilter(): void {
    this.textoFiltro = '';
    this.dataSource.filter = '';
    if (this.dataSource.paginator) {
      this.dataSource.paginator.firstPage();
    }
  }

  recuperaDetalle(row: any): void {
    this.hijos.forEach(val => {
      this.getLocatorService.obtienePorPadre(
        val.entidad,
        row.codigo).then(resul => {
          val.registros = resul;
          val.reg_padre = row;
          });
      });
  }

  numPuntos(cadena: string): number {
    return cadena.split('.').length;
  }

  recP(cadena: string, posicion: number): string {
    return cadena.split('.')[posicion];
  }

  numRepeticion(cadena: string, caracter: string): number {
    return cadena.split(caracter).length;
  }

  recuperaCampo(cadena: string, posicion: number, caracter: string): string {
    return cadena.split(caracter)[posicion];
  }

  // Emisores
  emitirRegistro(registro: any): void{
    this.selectedRowIndex = registro.codigo;
    this.emiteRegistro.emit(registro);
  }

  emitirButtonExtra(registro: any): void {
    this.selectedRowIndex = registro.codigo;
    this.emiteButtonExtra.emit(registro);
  }

  darFormatoFooterCell(reg: FieldFormat, index: number): string {
    let resultado = '';
    let suma = 0;
    if (reg.footer_label) {
      resultado = reg.footer_label;
    }
    if (reg.footer_operartion === FooterOperations.SUMA) {
      if (this.registros && reg.column) {
        suma = this.registros.map(t => t[reg.column!]).reduce((acc, value) => acc + value, 0);
        if (suma || suma === 0) {
          this.fields[index].footer_Sum = suma;
          resultado = this.formatoCash(suma);
        }
      }
    }
    return resultado;
  }

  // Métodos auxiliares para evitar dependencia circular con FuncionesTableService
  formatoCash(value: number): string {
    if (value === null || value === undefined) return '';
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(value);
  }

  darFormatoHeader(reg: FieldFormat, fSize: string): string {
    // Implementación simplificada para el formato de header
    return fSize || 'header-default';
  }

  darFormatoColumn(reg: FieldFormat, fSize: string): string {
    // Implementación simplificada para el formato de columna
    return fSize || 'column-default';
  }

  darFormatoBotones(rowSize: string): string {
    // Implementación simplificada para el formato de botones
    return rowSize || 'button-default';
  }

  darFormatoFila(selectedRowIndex: number, codigo: number, rowSize: string, index: number): string {
    // Implementación simplificada para el formato de fila
    const baseClass = rowSize || 'row-default';
    return selectedRowIndex === codigo ? `${baseClass} selected` : baseClass;
  }

  procesaCampo(row: any, reg: FieldFormat): SafeHtml | string {
    const resultado = this.funciones.procesaCampo(row, reg);

    // Si contiene HTML (para campos CHECK con estilo), marcar como seguro
    if (resultado && typeof resultado === 'string' && resultado.includes('<')) {
      return this.sanitizer.bypassSecurityTrustHtml(resultado);
    }

    return resultado;
  }

  /**
   * Método auxiliar para mostrar mensajes de error del backend
   * Extrae el mensaje del error HTTP y lo muestra al usuario en un snackbar (galleta)
   */
  private mostrarMensajeError(mensajeGenerico: string, error: any): void {
    let mensajeError = mensajeGenerico;

    // Intentar extraer mensaje del backend en múltiples formatos
    if (error) {
      try {
        // Si el error tiene una estructura de HttpErrorResponse
        if (error.error) {
          // Caso 1: error.error es un string directo
          if (typeof error.error === 'string') {
            mensajeError = error.error;
          }
          // Caso 2: error.error es un objeto con propiedades
          // OJO: `mensaje` se comprueba primero porque MensajeErrorJsonFilter
          // envuelve TODOS los errores REST del backend como {"mensaje": "..."}
          // — `message`/`error` son formas de otras fuentes, no del backend propio.
          else if (typeof error.error === 'object') {
            if (error.error.mensaje) {
              mensajeError = error.error.mensaje;
            } else if (error.error.message) {
              mensajeError = error.error.message;
            } else if (error.error.error) {
              mensajeError = error.error.error;
            } else if (error.error.msg) {
              mensajeError = error.error.msg;
            } else if (error.error.description) {
              mensajeError = error.error.description;
            }
          }
        }
        // Caso 3: error.message (error estándar de JavaScript)
        else if (error.message && error.message !== 'Http failure response for (unknown url): 0 Unknown Error') {
          mensajeError = error.message;
        }
        // Caso 4: error.statusText (texto de estado HTTP)
        else if (error.statusText && error.statusText !== 'Unknown Error') {
          mensajeError = `${mensajeGenerico}: ${error.statusText}`;
        }
        // Caso 5: error.status (código de estado HTTP)
        else if (error.status) {
          mensajeError = `${mensajeGenerico} (Código: ${error.status})`;
        }

        // Caso 6: Verificar si el error es un string directo
        if (typeof error === 'string' && error !== mensajeGenerico) {
          mensajeError = error;
        }
      } catch (e) {
        // Error al procesar mensaje de error
      }
    }

    // Los servicios lanzan el CUERPO del error (`{ mensaje }`), no la HttpErrorResponse: ahí ningún caso de arriba
    // acierta y quedaba el texto genérico, escondiendo el mensaje real del backend.
    if (mensajeError === mensajeGenerico && error) {
      mensajeError = mensajeDeError(error, mensajeGenerico);
    }

    // Extraer código HTTP del error
    const codigoHttp = error?.status || 500;

    // Mostrar snackbar al usuario
    this.snackBar.open(mensajeError, 'Cerrar', {
      duration: 6000,
      panelClass: ['error-snackbar'],
      horizontalPosition: 'center',
      verticalPosition: 'bottom'
    });

    // Emitir el error al componente padre con código HTTP
    this.emiteError.emit({
      mensaje: mensajeError,
      codigoHttp: codigoHttp
    });
  }

}
