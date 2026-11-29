/**
 * Chequeo de formato de los .txt de las G40–G51 ANTES de descargarlos (N-11 punto e / I17).
 * Funciones puras, sin Angular, para poder probarlas con node.
 *
 * El manual de estructuras de la Superintendencia no está en el repositorio: aquí no se validan tipos según el
 * manual, solo lo que rompe un TXT delimitado por tabuladores. NO se transliteran tildes: cambiar un nombre es
 * una decisión del usuario, no del exportador.
 */

/** Un problema de formato de una línea del TXT. `fila` es el número de LÍNEA del archivo (la 1 es la cabecera). */
export interface ProblemaFormatoG {
  estructura: string;
  fila: number;
  columna: string;
  problema: string;
}

/** Variante para el TXT: campos numéricos con null/0 emiten "0.00". (Movida tal cual desde el componente.) */
export function formatearValorTxt(v: any, isNumeric: boolean, col?: string): string {
  if (Array.isArray(v) && v.length >= 3 && typeof v[0] === 'number') {
    const [y, m, d] = v;
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  }
  if (isNumeric) {
    // Campos que representan contadores/enteros (sin decimales)
    if (col === 'diasMorosidad' ||
        col === 'cargasFamiliares' ||
        col === 'numeroImposicionesPersonales' ||
        col === 'numeroImposicionesPatronales' ||
        col === 'imposicionesAcumuladas') {
      const n = Number(v);
      return (v === null || v === undefined || v === '') ? '0' : (Number.isInteger(n) ? String(n) : n.toFixed(2));
    }
    if (v === null || v === undefined || v === '' || Number(v) === 0) return '0.00';
    return Number(v).toFixed(2);
  }
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return '';
  if (typeof v === 'number') return v.toFixed(2);
  // Fechas que llegan como string ISO: "YYYY-MM-DD" o "YYYY-M-D"
  if (typeof v === 'string' && /^\d{4}-\d{1,2}-\d{1,2}/.test(v)) {
    const parts = v.substring(0, 10).split('-');
    const y = parts[0];
    const m = String(parts[1]).padStart(2, '0');
    const d = String(parts[2]).padStart(2, '0');
    return `${d}/${m}/${y}`;
  }
  return String(v);
}

const NUMERO_TXT = /^-?\d+(\.\d+)?$/;
const FUERA_DE_ASCII = /[^\x20-\x7E]/;

function describirCaracter(c: string): string {
  if (c === '\t') return 'tabulador dentro del campo';
  const cod = c.codePointAt(0)!;
  const u = 'U+' + cod.toString(16).toUpperCase().padStart(4, '0');
  return cod < 0x20 ? `carácter de control ${u}` : `carácter fuera de ASCII «${c}» (${u})`;
}

/**
 * Revisa lo que saldría en el TXT de una G, registro por registro:
 *  1. la línea tiene exactamente `cols.length` campos (separados por tabulador);
 *  2. cada columna numérica es un número después de `formatearValorTxt`;
 *  3. ningún campo trae un carácter fuera de [\x20-\x7E] (el tabulador cuenta, y además descuadra el punto 1).
 * `fila` = línea del archivo (cabecera = 1, primer registro = 2). Devuelve [] si todo está bien.
 */
export function chequearFormatoG(
  tipoReporte: string,
  rows: any[],
  cols: string[],
  numericCols: Set<string>,
): ProblemaFormatoG[] {
  const problemas: ProblemaFormatoG[] = [];
  rows.forEach((row, i) => {
    const fila = i + 2;
    if (row === null || row === undefined || typeof row !== 'object') {
      // Un registro que ni siquiera es un objeto: no aporta ningún campo.
      problemas.push({
        estructura: tipoReporte,
        fila,
        columna: '(toda la fila)',
        problema: `la fila tiene 0 campos y se esperaban ${cols.length}`,
      });
      return;
    }
    const campos = cols.map((c) => formatearValorTxt(row?.[c], numericCols.has(c), c));

    const separados = campos.join('\t').split('\t').length;
    if (separados !== cols.length) {
      problemas.push({
        estructura: tipoReporte,
        fila,
        columna: '(toda la fila)',
        problema: `la fila tiene ${separados} campos y se esperaban ${cols.length}`,
      });
    }

    cols.forEach((c, k) => {
      const valor = campos[k];
      if (numericCols.has(c) && !NUMERO_TXT.test(valor)) {
        problemas.push({ estructura: tipoReporte, fila, columna: c, problema: `no es un número: «${valor}»` });
      }
      const raro = FUERA_DE_ASCII.exec(valor);
      if (raro) {
        problemas.push({ estructura: tipoReporte, fila, columna: c, problema: describirCaracter(raro[0]) });
      }
    });
  });
  return problemas;
}
