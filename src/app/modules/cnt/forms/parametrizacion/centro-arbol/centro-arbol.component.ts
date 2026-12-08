import { NestedTreeControl } from '@angular/cdk/tree';
import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTreeNestedDataSource } from '@angular/material/tree';

import { CentroCostoUtilsService } from '../../../../../shared/services/centro-costo-utils.service';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { CentroCosto } from '../../../model/centro-costo';
import { CentroCostoService } from '../../../service/centro-costo.service';
import { CentroCostoCxpDialogComponent } from '../../../dialog/centro-costo-cxp/centro-costo-cxp-dialog.component';
import { CentroArbolFormComponent } from './centro-arbol-form.component';

interface CentroCostoNode extends CentroCosto {
  children?: CentroCostoNode[];
  level?: number;
  expandable?: boolean;
  isExpanded?: boolean;
  codigoStr?: string; // código jerárquico virtual
}

@Component({
  selector: 'app-centro-arbol',
  standalone: true,
  imports: [
    CommonModule,
    MaterialFormModule,
  ],
  templateUrl: './centro-arbol.component.html',
  styleUrls: ['./centro-arbol.component.scss'],
})
export class CentroArbolComponent implements OnInit {
  // Datos base
  centros: CentroCosto[] = [];
  treeData: CentroCostoNode[] = [];
  loading = false;
  error: string | null = null;

  // Control árbol anidado
  treeControl = new NestedTreeControl<CentroCostoNode>((node: CentroCostoNode) => node.children);
  dataSource = new MatTreeNestedDataSource<CentroCostoNode>();

  // Nodo seleccionado y preview del próximo código
  selectedNode: CentroCostoNode | null = null;
  previewCodigoDestino = '';

  constructor(
    private centroCostoService: CentroCostoService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar,
    private centroUtils: CentroCostoUtilsService,
    private permisosService: PermisosService
  ) {}

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.loading = true;
    this.error = null;
    const empresaCodigo = parseInt(localStorage.getItem('idSucursal') || '280', 10);
    console.log(
      `[CentroArbolComponent] Cargando centros (getAll + filtro empresa ${empresaCodigo})...`
    );
    this.centroCostoService.getAll().subscribe(
      (centros: CentroCosto[] | null) => {
        const lista = centros || [];
        const filtrados = lista.filter((c) => c.empresa?.codigo === empresaCodigo);
        console.log(
          `[CentroArbolComponent] Total: ${lista.length} | Empresa ${empresaCodigo}: ${filtrados.length}`
        );

        this.centros = filtrados;
        this.buildTree();
        this.updatePreviewCodigoDestino();
        this.loading = false;
      },
      (err: any) => {
        console.error('[CentroArbolComponent] Error cargando centros:', err);
        this.error = 'Error al cargar los centros de costo desde el backend';
        this.centros = [];
        this.loading = false;
      }
    );
  }

  private buildTree(): void {
    // Construir jerarquía a partir de centros planos (el servicio ya entrega jerarquía pero homogenizamos)
    const map = new Map<number, CentroCostoNode>();
    this.centros.forEach((c) => {
      map.set(c.codigo, {
        ...c,
        children: [],
        level: c.nivel,
        expandable: false,
        isExpanded: false,
        codigoStr: '',
      });
    });

    const roots: CentroCostoNode[] = [];
    this.centros.forEach((c) => {
      const node = map.get(c.codigo)!;
      if (c.idPadre && map.has(c.idPadre)) {
        const parent = map.get(c.idPadre)!;
        parent.children!.push(node);
        parent.expandable = true;
        node.codigoStr = parent.codigoStr
          ? `${parent.codigoStr}.${node.numero}`
          : `${parent.numero}.${node.numero}`;
      } else {
        node.codigoStr = String(node.numero);
        roots.push(node);
      }
    });

    // Orden jerárquico por código
    const sortNodes = (nodes: CentroCostoNode[]) => {
      nodes.sort((a, b) => this.centroUtils.sortCodigos(a.codigoStr || '', b.codigoStr || ''));
      nodes.forEach((n) => n.children && n.children.length > 0 && sortNodes(n.children));
    };
    sortNodes(roots);
    this.treeData = roots;
    this.dataSource.data = this.treeData;
    console.log('[CentroArbolComponent] Árbol construido:', {
      roots: roots.length,
      total: this.centros.length,
    });
  }

  // ---- Numeración y helpers delegados a utils ----
  private getMaxDepthAllowed(): number {
    const existingMax = Math.max(0, ...this.centros.map((c) => c.nivel || 0));
    return this.centroUtils.getMaxDepthAllowed(existingMax);
  }

  private generateNuevoCodigo(parent?: CentroCostoNode): string {
    const existingCodigos = this.centros
      .map((c) => this.buildCodigoStrForCentro(c))
      .filter((c) => c);

    return this.centroUtils.generateNuevoCodigo(parent?.codigoStr || null, existingCodigos);
  }

  /**
   * Genera el siguiente número único disponible para un centro de costo
   * Mantiene secuencia secuencial considerando hermanos con el mismo padre
   */
  private generateNextNumero(parent?: CentroCostoNode): number {
    const parentId = parent?.codigo || 0;

    // Obtener todos los números de hermanos (mismo idPadre)
    const siblings = this.centros.filter((c) => (c.idPadre || 0) === parentId);

    console.log('[CentroArbol] generateNextNumero:', {
      parentId,
      parentNombre: parent?.nombre || 'ROOT',
      totalCentros: this.centros.length,
      siblingsCount: siblings.length,
      siblingsNumeros: siblings.map((s) => ({ numero: s.numero, nombre: s.nombre })),
    });

    if (siblings.length === 0) {
      console.log('[CentroArbol] No hay hermanos, retornando número 1');
      return 1;
    }

    // Obtener números existentes ordenados
    const existingNumbers = siblings
      .map((c) => c.numero || 0)
      .filter((n) => n > 0)
      .sort((a, b) => a - b);

    console.log('[CentroArbol] Números existentes ordenados:', existingNumbers);

    // Buscar el primer hueco en la secuencia o agregar al final
    for (let i = 1; i <= existingNumbers.length + 1; i++) {
      if (!existingNumbers.includes(i)) {
        console.log(`[CentroArbol] Encontrado hueco en secuencia: ${i}`);
        return i;
      }
    }

    // Si no hay huecos, agregar después del máximo
    const nextNumero = Math.max(...existingNumbers) + 1;
    console.log('[CentroArbol] Número calculado al final de secuencia:', nextNumero);

    return nextNumero;
  }

  private buildCodigoStrForCentro(centro: CentroCosto): string {
    // Reconstruir código jerárquico desde el centro
    if (!centro.idPadre) {
      return String(centro.numero);
    }
    const parent = this.centros.find((c) => c.codigo === centro.idPadre);
    if (!parent) {
      return String(centro.numero);
    }
    const parentCodigo = this.buildCodigoStrForCentro(parent);
    return `${parentCodigo}.${centro.numero}`;
  }

  private updatePreviewCodigoDestino(): void {
    if (this.selectedNode) {
      this.previewCodigoDestino = this.generateNuevoCodigo(this.selectedNode);
    } else {
      this.previewCodigoDestino = this.generateNuevoCodigo();
    }
  }

  // Tree helper
  hasChild = (_: number, node: CentroCostoNode) => !!node.children && node.children.length > 0;

  // Etiquetas de tipo (como en plan-arbol)
  getTipoLabel(tipo?: number): string {
    switch (tipo) {
      case 1:
        return 'Acumulación';
      case 2:
        return 'Movimiento';
      default:
        return 'N/A';
    }
  }

  // Reglas de acciones por nivel
  canAddChild(node: CentroCostoNode): boolean {
    const lvl = node.level || node.nivel || 0;
    const maxDepth = this.getMaxDepthAllowed();
    // No permitir agregar hijos si ya se alcanzó la profundidad máxima
    return lvl < maxDepth;
  }

  canEdit(node: CentroCostoNode): boolean {
    // Solo permitir editar nodos del último nivel (hojas sin hijos)
    return !node.children || node.children.length === 0;
  }

  // Selección de nodo
  selectNode(node: CentroCostoNode): void {
    this.selectedNode = node;
    this.updatePreviewCodigoDestino();
  }

  // CRUD Operations
  onAdd(parent?: CentroCostoNode): void {
    if (!parent && this.selectedNode) {
      parent = this.selectedNode;
    }
    if (parent && parent.level && parent.level >= this.getMaxDepthAllowed()) {
      this.snackBar.open('Profundidad máxima alcanzada', 'Cerrar', {
        duration: 3000,
        panelClass: ['warning-snackbar'],
      });
      return;
    }

    const presetCodigo = this.generateNuevoCodigo(parent);
    const presetNumero = this.generateNextNumero(parent);
    const presetNivel = parent ? (parent.nivel || parent.level || 1) + 1 : 1;

    console.log('[CentroArbol] onAdd - Datos para diálogo:', {
      parent: parent
        ? { codigo: parent.codigo, numero: parent.numero, nombre: parent.nombre }
        : 'ROOT',
      presetNumero,
      presetNivel,
      presetCodigo,
    });

    this.permisosService.ejecutarSiPermitido(
      Permisos.CNT_FORMULARIO_CENTRO_ARBOL,
      () => {
        const dialogRef = this.dialog.open(CentroArbolFormComponent, {
          width: '720px',
          disableClose: true,
          data: {
            item: null,
            parent: parent ? this.findCentroCostoByNode(parent) : null,
            presetNumero: presetNumero,
            presetNivel,
            maxDepth: this.getMaxDepthAllowed(),
          },
        });
        dialogRef.afterClosed().subscribe((result) => {
          if (result) {
            this.loadData();
          }
        });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  /**
   * Agregar nuevo centro de nivel 1 (raíz)
   * Los centros de nivel 1 son de tipo Acumulación automáticamente
   */
  onAddNivel1(): void {
    const presetCodigo = this.generateNuevoCodigo(undefined);
    const presetNumero = this.generateNextNumero(undefined);
    const presetNivel = 1;

    console.log('[CentroArbol] onAddNivel1 - Datos para diálogo:', {
      presetNumero,
      presetNivel,
      presetCodigo,
    });

    this.permisosService.ejecutarSiPermitido(
      Permisos.CNT_FORMULARIO_CENTRO_ARBOL,
      () => {
        const dialogRef = this.dialog.open(CentroArbolFormComponent, {
          width: '720px',
          disableClose: true,
          data: {
            item: null,
            parent: null, // Sin padre para nivel 1
            presetNumero: presetNumero,
            presetNivel,
            maxDepth: this.getMaxDepthAllowed(),
          },
        });
        dialogRef.afterClosed().subscribe((result) => {
          if (result) {
            this.loadData();
          }
        });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  /**
   * Agregar centro hijo del nodo seleccionado
   * Los centros hijos (nivel > 1) son de tipo Movimiento automáticamente
   */
  onAddHijo(): void {
    if (!this.selectedNode) {
      this.snackBar.open('Seleccione un centro padre primero', 'Cerrar', {
        duration: 3000,
        panelClass: ['warning-snackbar'],
      });
      return;
    }

    this.onAdd(this.selectedNode);
  }

  onEdit(node: CentroCostoNode): void {
    const centroCosto = this.findCentroCostoByNode(node);
    if (!centroCosto) return;
    this.permisosService.ejecutarSiPermitido(
      Permisos.CNT_FORMULARIO_CENTRO_ARBOL,
      () => {
        const dialogRef = this.dialog.open(CentroArbolFormComponent, {
          width: '720px',
          disableClose: true,
          data: { item: centroCosto, parent: null },
        });
        dialogRef.afterClosed().subscribe((result) => {
          if (result) {
            this.loadData();
          }
        });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  /** Sustentos permitidos y cuenta del IVA por tarifa (CXP). */
  onConfigCxp(node: CentroCostoNode): void {
    const centroCosto = this.findCentroCostoByNode(node);
    if (!centroCosto) return;
    this.permisosService.ejecutarSiPermitido(
      Permisos.CNT_FORMULARIO_CENTRO_ARBOL,
      () => this.dialog.open(CentroCostoCxpDialogComponent, { width: '720px', maxHeight: '90vh', data: { centro: centroCosto } }),
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  onDelete(node: CentroCostoNode): void {
    // Validar que el nodo tenga un código válido del backend
    if (!node.codigo || node.codigo === 0) {
      this.snackBar.open('No se puede eliminar un centro sin código válido', 'Cerrar', {
        duration: 3000,
        panelClass: ['error-snackbar'],
      });
      return;
    }

    if (confirm('¿Está seguro de eliminar este centro de costo?')) {
      this.centroCostoService.delete(node.codigo).subscribe({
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

  private findCentroCostoByNode(node: CentroCostoNode): CentroCosto | null {
    return this.centros.find((c) => c.codigo === node.codigo) || null;
  }

  // Utility methods delegados a utils
  getTipoClass(tipo: number): string {
    return this.centroUtils.getTipoClass(tipo);
  }

  getEstadoLabel(estado: number): string {
    return this.centroUtils.getEstadoLabel(estado);
  }

  formatDate(date?: Date): string {
    return this.centroUtils.formatFecha(date);
  }

  // Actions
  refreshData(): void {
    this.loadData();
  }
  expandAll(): void {
    this.treeControl.expandAll();
  }
  collapseAll(): void {
    this.treeControl.collapseAll();
  }
}
