import { sha1HexMayus } from '../../../../shared/utils/hash.util';
/**
 * Escritor de .zip «store» (sin compresión), sin dependencias: CRC-32, rutas con «/» y nombres en UTF-8
 * (bit 11 de las banderas). Basta para empaquetar los archivos de la Superintendencia (el .zip no los comprime,
 * pero conserva sus bytes exactos).
 */
export interface EntradaZip {
  /** Ruta dentro del zip, con «/» (p. ej. `01-B17/B17M3968…txt`). */
  ruta: string;
  datos: Uint8Array;
}

let tablaCrc: Uint32Array | null = null;

/** CRC-32 (polinomio 0xEDB88320), el del formato zip. */
export function crc32(datos: Uint8Array): number {
  if (!tablaCrc) {
    tablaCrc = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tablaCrc[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < datos.length; i++) crc = tablaCrc[(crc ^ datos[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Fecha y hora en el formato MS-DOS que usa el zip. */
function fechaDos(f: Date): { fecha: number; hora: number } {
  const anio = Math.min(Math.max(f.getFullYear(), 1980), 2107);
  return {
    fecha: ((anio - 1980) << 9) | ((f.getMonth() + 1) << 5) | f.getDate(),
    hora: (f.getHours() << 11) | (f.getMinutes() << 5) | (f.getSeconds() >> 1),
  };
}

/** Arma el .zip (store) como bytes. */
export function crearZipBytes(entradas: EntradaZip[], fecha: Date = new Date()): Uint8Array {
  const nombres = entradas.map((e) => new TextEncoder().encode(e.ruta));
  const { fecha: d, hora: h } = fechaDos(fecha);
  const FLAGS = 0x0800; // nombres en UTF-8

  let tamLocales = 0;
  let tamCentral = 0;
  entradas.forEach((e, i) => {
    tamLocales += 30 + nombres[i].length + e.datos.length;
    tamCentral += 46 + nombres[i].length;
  });
  const salida = new Uint8Array(tamLocales + tamCentral + 22);
  const vista = new DataView(salida.buffer);
  let p = 0;
  const desplazamientos: number[] = [];
  const crcs: number[] = [];

  entradas.forEach((e, i) => {
    const crc = crc32(e.datos);
    crcs.push(crc);
    desplazamientos.push(p);
    vista.setUint32(p, 0x04034b50, true);
    vista.setUint16(p + 4, 20, true); // versión necesaria
    vista.setUint16(p + 6, FLAGS, true);
    vista.setUint16(p + 8, 0, true); // método 0 = store
    vista.setUint16(p + 10, h, true);
    vista.setUint16(p + 12, d, true);
    vista.setUint32(p + 14, crc, true);
    vista.setUint32(p + 18, e.datos.length, true);
    vista.setUint32(p + 22, e.datos.length, true);
    vista.setUint16(p + 26, nombres[i].length, true);
    vista.setUint16(p + 28, 0, true);
    salida.set(nombres[i], p + 30);
    salida.set(e.datos, p + 30 + nombres[i].length);
    p += 30 + nombres[i].length + e.datos.length;
  });

  const inicioCentral = p;
  entradas.forEach((e, i) => {
    vista.setUint32(p, 0x02014b50, true);
    vista.setUint16(p + 4, 20, true); // versión que lo hizo
    vista.setUint16(p + 6, 20, true); // versión necesaria
    vista.setUint16(p + 8, FLAGS, true);
    vista.setUint16(p + 10, 0, true);
    vista.setUint16(p + 12, h, true);
    vista.setUint16(p + 14, d, true);
    vista.setUint32(p + 16, crcs[i], true);
    vista.setUint32(p + 20, e.datos.length, true);
    vista.setUint32(p + 24, e.datos.length, true);
    vista.setUint16(p + 28, nombres[i].length, true);
    // 30 extra, 32 comentario, 34 disco, 36 atributos internos, 38 externos: en 0
    vista.setUint32(p + 42, desplazamientos[i], true);
    salida.set(nombres[i], p + 46);
    p += 46 + nombres[i].length;
  });

  vista.setUint32(p, 0x06054b50, true);
  vista.setUint16(p + 8, entradas.length, true);
  vista.setUint16(p + 10, entradas.length, true);
  vista.setUint32(p + 12, p - inicioCentral, true);
  vista.setUint32(p + 16, inicioCentral, true);
  return salida;
}

/** El .zip como Blob listo para descargar. */
export function crearZip(entradas: EntradaZip[], fecha: Date = new Date()): Blob {
  return new Blob([crearZipBytes(entradas, fecha) as BlobPart], { type: 'application/zip' });
}

/**
 * SHA-1 en hexadecimal mayúsculas, como lo imprimen los scripts del cuadre. TS puro: `crypto.subtle` no existe
 * cuando la app se abre por http y el hash saldría vacío.
 */
export async function sha1Hex(datos: Uint8Array): Promise<string> {
  return sha1HexMayus(datos);
}
