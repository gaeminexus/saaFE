import { Injectable } from '@angular/core';

// Declaraciones para jsPDF
declare let window: any;

@Injectable({
  providedIn: 'root',
})
export class ExportService {
  constructor() {}

  /**
   * Exporta datos a formato CSV
   */
  exportToCSV(
    data: any[],
    filename: string,
    headers: string[],
    dataKeys?: string[],
    options?: { delimiter?: string; includeBom?: boolean; filasPrevias?: string[][] },
  ): void {
    const delimiter = options?.delimiter ?? this.detectCsvDelimiter();
    const includeBom = options?.includeBom ?? true;

    let csvContent = dataKeys
      ? this.convertToCSVWithKeys(data, headers, dataKeys, delimiter)
      : this.convertToCSV(data, headers, delimiter);

    // Opcional y aditivo: filas (p. ej. el encabezado de la entidad) antes de la fila de títulos.
    // Sin `filasPrevias` la salida es idéntica a la de siempre.
    if (options?.filasPrevias?.length) {
      const previas = options.filasPrevias.map((fila) =>
        this.joinCsvRow(fila.map((c) => this.escapeForCSV(this.formatCSVValue(c), delimiter)), delimiter),
      );
      csvContent = previas.join('\n') + '\n' + csvContent;
    }

    const prefix = includeBom ? '\ufeff' : '';
    const blob = new Blob([prefix + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');

    if (link.download !== undefined) {
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `${filename}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  /**
   * Exporta datos a formato PDF
   */
  exportToPDF(
    data: any[],
    filename: string,
    title: string,
    headers: string[],
    dataKeys: string[],
    lineasCabecera?: string[],
  ): void {
    // Intentar cargar jsPDF dinámicamente si no está disponible
    this.ensureJsPDFLoaded()
      .then((jsPDF: any) => {
        try {
          const doc = new jsPDF();

          // Título del documento: se parte en líneas si no cabe en el ancho de la página.
          // Con un título de una línea y sin lineasCabecera, las coordenadas son las de siempre
          // (título y=15, «Generado el» y=25, tabla startY=35).
          doc.setFontSize(16);
          const anchoPagina = doc.internal.pageSize.getWidth();
          const lineasTitulo: string[] = doc.splitTextToSize(String(title ?? ''), anchoPagina - 28);
          doc.text(lineasTitulo, 14, 15);
          const altoLineaTitulo = doc.getLineHeight() / doc.internal.scaleFactor; // mm
          let desplazamiento = Math.max(0, lineasTitulo.length - 1) * altoLineaTitulo;

          // Fecha de generación
          const d = new Date();
          const currentDate = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
          doc.setFontSize(10);
          doc.text(`Generado el: ${currentDate}`, 14, 25 + desplazamiento);

          // Renglones de cabecera (fuente 10), debajo de «Generado el»
          if (lineasCabecera?.length) {
            const lineas: string[] = lineasCabecera.flatMap((l) => doc.splitTextToSize(l, anchoPagina - 28));
            let yCabecera = 25 + desplazamiento;
            for (const linea of lineas) {
              yCabecera += 5;
              doc.text(linea, 14, yCabecera);
            }
            desplazamiento = yCabecera - 25;
          }
          const inicioTabla = 35 + desplazamiento;

          // Configurar la tabla
          const tableData = data.map((item) =>
            dataKeys.map((key) => {
              const value = this.getNestedValue(item, key);
              return value !== null && value !== undefined ? value.toString() : '';
            }),
          );

          // Usar autoTable si está disponible
          if (doc.autoTable) {
            doc.autoTable({
              head: [headers],
              body: tableData,
              startY: inicioTabla,
              theme: 'grid',
              styles: {
                fontSize: 8,
                cellPadding: 2,
              },
              headStyles: {
                fillColor: [102, 126, 234],
                textColor: 255,
                fontSize: 9,
                fontStyle: 'bold',
              },
              alternateRowStyles: {
                fillColor: [248, 250, 252],
              },
            });
          } else {
            // Fallback básico sin autoTable
            let yPosition = inicioTabla;

            // Headers
            doc.setFontSize(8);
            doc.setFont(undefined, 'bold');
            headers.forEach((header, index) => {
              doc.text(header, 14 + index * 30, yPosition);
            });

            // Data
            yPosition += 10;
            doc.setFont(undefined, 'normal');
            tableData.forEach((row, rowIndex) => {
              row.forEach((cell, cellIndex) => {
                doc.text(cell, 14 + cellIndex * 30, yPosition + rowIndex * 8);
              });
            });
          }

          // Guardar el PDF
          doc.save(`${filename}.pdf`);
        } catch (error) {
          console.error('Error al generar PDF:', error);
          alert('Error al generar el archivo PDF. Por favor, intenta nuevamente.');
        }
      })
      .catch(() => {
        console.warn('jsPDF no está disponible. Usando método alternativo...');
        this.exportToPDFAlternative(data, filename, title, headers, dataKeys);
      });
  }

  /**
   * Convierte array de objetos a formato CSV usando data keys
   */
  private convertToCSVWithKeys(
    data: any[],
    headers: string[],
    dataKeys: string[],
    delimiter: string,
  ): string {
    const csvArray = [];

    // Agregar headers
    csvArray.push(this.joinCsvRow(headers, delimiter));

    // Agregar filas de datos
    data.forEach((item) => {
      const row = dataKeys.map((key) => {
        const value = this.getNestedValue(item, key);
        // Formatear valor
        const formattedValue = this.formatCSVValue(value);
        return this.escapeForCSV(formattedValue, delimiter);
      });
      csvArray.push(this.joinCsvRow(row, delimiter));
    });

    return csvArray.join('\n');
  }

  /**
   * Convierte array de objetos a formato CSV (método original para compatibilidad)
   */
  private convertToCSV(data: any[], headers: string[], delimiter: string): string {
    const csvArray = [];

    // Agregar headers
    csvArray.push(this.joinCsvRow(headers, delimiter));

    // Agregar filas de datos
    data.forEach((item) => {
      const row = headers.map((header) => {
        // 1) Intentar mapping específico existente
        let value = this.getValueForHeader(item, header);

        // 2) Si no hay valor, intentar mapping dinámico por nombre de header → key
        if (value === '' || value === undefined || value === null) {
          value = this.getValueForDynamicHeader(item, header);
        }

        // 3) Escapar/normalizar
        return this.escapeForCSV(this.formatCSVValue(value), delimiter);
      });
      csvArray.push(this.joinCsvRow(row, delimiter));
    });

    return csvArray.join('\n');
  }

  /**
   * Formatea un valor para CSV
   */
  private formatCSVValue(value: any): string {
    if (value === null || value === undefined) {
      return '';
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        return '0.00';
      }
      return value.toFixed(2);
    }
    if (typeof value === 'boolean') {
      return value ? 'Sí' : 'No';
    }
    return String(value);
  }

  /**
   * Obtiene valor según el header (para CSV)
   */
  private getValueForHeader(item: any, header: string): any {
    switch (header) {
      case 'Nombre':
        return item.nombre;
      case 'Tipo de Naturaleza':
        return this.getTipoLabel(item.tipo);
      case 'Número de Cuenta':
        return item.numero;
      case 'Centro de Costos':
        return this.getManejaCentroCostoLabel(item.manejaCentroCosto);
      case 'Estado':
        return this.getEstadoLabel(item.estado);
      default:
        return '';
    }
  }

  /**
   * Intento genérico de obtener el valor mapeando el header a una key del objeto
   * - Normaliza acentos, espacios y mayúsculas
   * - Contempla alias comunes en contabilidad (Fecha, Número, Glosa, Debe, Haber)
   */
  private getValueForDynamicHeader(item: any, header: string): any {
    if (!item || typeof item !== 'object') return '';

    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .replace(/\s+|\.|\-|\//g, '');

    const headerNorm = norm(header);

    // Alias frecuentes → key probable
    const alias: Record<string, string[]> = {
      fecha: ['fecha', 'fechacomprobante', 'fch', 'fcontable'],
      numero: ['numero', 'num', 'nro', 'comprobante', 'asiento'],
      glosa: ['glosa', 'descripcion', 'detalle', 'concepto'],
      debe: ['debe', 'debitos', 'debit'],
      haber: ['haber', 'creditos', 'credit'],
      estado: ['estado', 'estatus', 'activo'],
      usuario: ['usuario', 'user', 'creadoPor', 'creadopor'],
      id: ['id', 'codigo', 'code'],
    };

    // 1) Buscar key exacta por normalización del header
    const keys = Object.keys(item ?? {});
    const keyByNorm = keys.find((k) => norm(k) === headerNorm);
    if (keyByNorm) return this.getNestedValue(item, keyByNorm);

    // 2) Buscar por alias
    for (const [canonical, variants] of Object.entries(alias)) {
      if (variants.includes(headerNorm)) {
        const found = keys.find((k) => norm(k) === canonical || variants.includes(norm(k)));
        if (found) return this.getNestedValue(item, found);
      }
    }

    return '';
  }

  /**
   * Escapa el valor para CSV considerando el delimitador y saltos de línea
   */
  private escapeForCSV(value: string, delimiter: string): string {
    if (value === undefined || value === null) return '';
    const needsQuotes =
      value.includes(delimiter) ||
      value.includes('"') ||
      value.includes('\n') ||
      value.includes('\r');
    if (needsQuotes) {
      return '"' + value.replace(/"/g, '""') + '"';
    }
    return value;
  }

  /**
   * Une una fila con el delimitador adecuado
   */
  private joinCsvRow(columns: string[], delimiter: string): string {
    return columns.join(delimiter);
  }

  /**
   * Detecta delimitador ideal para CSV según configuración regional
   * - En regiones con coma decimal (p.ej. es-ES) usar ';'
   * - En el resto usar ','
   */
  private detectCsvDelimiter(): string {
    try {
      const lang = (navigator?.language || '').toLowerCase();
      const sample = (1.1).toLocaleString(navigator?.language || 'es-ES');
      const usesCommaDecimal = sample.includes(',');
      if (
        usesCommaDecimal ||
        lang.startsWith('es') ||
        lang.startsWith('pt') ||
        lang.startsWith('fr') ||
        lang.startsWith('de') ||
        lang.startsWith('it')
      ) {
        return ';';
      }
    } catch {
      // Ignorar y usar valor por defecto
    }
    return ',';
  }

  /**
   * Obtiene valor anidado de un objeto
   */
  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  /**
   * Helpers para obtener labels formateados
   */
  private getTipoLabel(valor: any): string {
    const n = Number(valor);
    if (n === 1) return 'Deudora';
    if (n === 2) return 'Acreedora';
    return String(valor ?? '');
  }

  private getManejaCentroCostoLabel(valor: any): string {
    if (valor === 1 || valor === true || String(valor).toUpperCase() === '1') return 'Sí';
    return 'No';
  }

  private getEstadoLabel(valor: any): string {
    return Number(valor) === 1 ? 'Activo' : 'Inactivo';
  }

  /**
   * Asegura que jsPDF esté cargado, usando la función global si está disponible
   */
  private ensureJsPDFLoaded(): Promise<any> {
    return new Promise((resolve, reject) => {
      // Verificar si ya está disponible
      const existingJsPDF = this.getJsPDFInstance();
      if (existingJsPDF) {
        resolve(existingJsPDF);
        return;
      }

      // Intentar usar la función de carga global
      if (typeof window !== 'undefined' && (window as any).loadJsPDF) {
        (window as any)
          .loadJsPDF()
          .then((jsPDF: any) => resolve(jsPDF))
          .catch((error: any) => reject(error));
      } else {
        // Fallback: cargar directamente
        this.loadJsPDFDirectly()
          .then((jsPDF: any) => resolve(jsPDF))
          .catch((error: any) => reject(error));
      }
    });
  }

  /**
   * Obtiene la instancia de jsPDF de diferentes formas posibles
   */
  private getJsPDFInstance(): any {
    // Verificar múltiples formas de acceso a jsPDF
    if (typeof window !== 'undefined') {
      // Forma 1: window.jsPDF (más común)
      if (window.jsPDF) {
        return window.jsPDF;
      }

      // Forma 2: window.jspdf
      if (window.jspdf && window.jspdf.jsPDF) {
        return window.jspdf.jsPDF;
      }

      // Forma 3: Buscar en el objeto window
      const globalJsPDF = (window as any)['jsPDF'];
      if (globalJsPDF) {
        return globalJsPDF;
      }
    }

    return null;
  }

  /**
   * Carga jsPDF directamente si no está disponible la función global
   */
  private loadJsPDFDirectly(): Promise<any> {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

      script.onload = () => {
        const jsPDF = this.getJsPDFInstance();
        if (jsPDF) {
          resolve(jsPDF);
        } else {
          reject('jsPDF no se pudo inicializar después de la carga');
        }
      };

      script.onerror = () => {
        reject('Error al cargar jsPDF');
      };

      document.head.appendChild(script);
    });
  }

  /**
   * Método alternativo para exportar PDF usando window.print()
   */
  private exportToPDFAlternative(
    data: any[],
    filename: string,
    title: string,
    headers: string[],
    dataKeys: string[],
  ): void {
    const printWindow = window.open('', '_blank');

    if (printWindow) {
      const htmlContent = this.generatePrintableHTML(data, title, headers, dataKeys);

      printWindow.document.write(htmlContent);
      printWindow.document.close();

      // Esperar a que el contenido se cargue antes de imprimir
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 250);
    } else {
      alert(
        'No se pudo abrir la ventana de impresión. Por favor, permite ventanas emergentes para esta función.',
      );
    }
  }

  /**
   * Genera HTML imprimible para el reporte
   */
  private generatePrintableHTML(
    data: any[],
    title: string,
    headers: string[],
    dataKeys: string[],
  ): string {
    const _d = new Date();
    const currentDate = `${String(_d.getDate()).padStart(2, '0')}/${String(_d.getMonth() + 1).padStart(2, '0')}/${_d.getFullYear()}`;

    let html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          .header { text-align: center; margin-bottom: 20px; }
          .title { font-size: 18px; font-weight: bold; margin-bottom: 5px; }
          .date { font-size: 12px; color: #666; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 12px; }
          th { background-color: #667eea; color: white; font-weight: bold; }
          tr:nth-child(even) { background-color: #f9f9f9; }
          @media print {
            body { margin: 10px; }
            .header { margin-bottom: 15px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="title">${title}</div>
          <div class="date">Generado el: ${currentDate}</div>
        </div>
        <table>
          <thead>
            <tr>
              ${headers.map((header) => `<th>${header}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
    `;

    // Agregar filas de datos
    data.forEach((item) => {
      html += '<tr>';
      dataKeys.forEach((key) => {
        const value = this.getNestedValue(item, key);
        html += `<td>${value !== null && value !== undefined ? value.toString() : ''}</td>`;
      });
      html += '</tr>';
    });

    html += `
          </tbody>
        </table>
      </body>
      </html>
    `;

    return html;
  }
}
