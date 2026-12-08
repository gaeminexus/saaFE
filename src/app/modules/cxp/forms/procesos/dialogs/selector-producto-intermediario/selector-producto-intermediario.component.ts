import { Component, OnInit, inject, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import { ProductoPago } from '../../../../model/producto_pago';
import { ProductoPagoService } from '../../../../service/producto-pago.service';
import { cuentaDeProducto, productoCoincide } from '../../../../util/cuenta-producto';

/**
 * Producto de una factura de intermediario: combo con búsqueda por nombre, código o cuenta. El total se contabiliza en la
 * cuenta del grupo del producto, por eso se muestra en la lista y en el valor elegido.
 */
@Component({
  selector: 'app-selector-producto-intermediario',
  standalone: true,
  imports: [FormsModule, MaterialFormModule],
  templateUrl: './selector-producto-intermediario.component.html',
  styleUrl: './selector-producto-intermediario.component.scss',
})
export class SelectorProductoIntermediarioComponent implements OnInit {
  private productoService = inject(ProductoPagoService);

  idProducto = model<number | null>(null);
  etiqueta = input('Producto *');
  /** El producto elegido con la lista ya cargada (null mientras no se sepa cuál es). */
  producto = output<ProductoPago | null>();

  productos: ProductoPago[] = [];
  filtrados: ProductoPago[] = [];
  busqueda = '';
  cargando = false;
  error = false;

  cuentaDe = cuentaDeProducto;

  get seleccionado(): ProductoPago | null {
    return this.productos.find((p) => p.id === this.idProducto()) ?? null;
  }

  ngOnInit(): void {
    this.cargando = true;
    this.productoService.getAll().subscribe({
      next: (data) => {
        this.productos = data || [];
        this.cargando = false;
        const actual = this.seleccionado;
        if (actual) this.busqueda = this.texto(actual);
        this.producto.emit(actual);
        this.filtrar(actual ? '' : this.busqueda);
      },
      error: () => {
        this.cargando = false;
        this.error = true;
      },
    });
  }

  filtrar(texto: string): void {
    const q = (texto || '').toLowerCase().trim();
    this.filtrados = (q ? this.productos.filter((p) => productoCoincide(p, q)) : this.productos).slice(0, 50);
  }

  escribir(texto: string): void {
    this.busqueda = texto;
    this.filtrar(texto);
  }

  seleccionar(p: ProductoPago): void {
    this.busqueda = this.texto(p);
    this.idProducto.set(p.id);
    this.producto.emit(p);
  }

  texto(p: ProductoPago): string {
    return p.nombre + ' (' + p.codigo + ')';
  }
}
