/**
 * SHA-1 y SHA-256 en TypeScript puro, sin dependencias.
 *
 * `crypto.subtle` solo existe en contexto seguro (https o localhost); si la app se abre por http es `undefined`
 * y el hash saldría vacío. Estas funciones no dependen del navegador, así que dan el mismo resultado siempre.
 */

/** Bytes → hexadecimal en minúsculas. */
export function bytesAHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

/** Recorre los bloques de 64 bytes del mensaje con el relleno estándar (0x80, ceros y longitud en bits de 64 bits, big-endian). */
function procesarBloques(datos: Uint8Array, bloque: (b: Uint8Array) => void): void {
  const largo = datos.length;
  const completos = largo - (largo % 64);
  for (let i = 0; i < completos; i += 64) bloque(datos.subarray(i, i + 64));

  const resto = largo - completos;
  const cola = new Uint8Array(resto + 9 > 64 ? 128 : 64);
  cola.set(datos.subarray(completos), 0);
  cola[resto] = 0x80;
  const dv = new DataView(cola.buffer);
  dv.setUint32(cola.length - 8, Math.floor(largo / 0x20000000), false); // bits altos: largo * 8 / 2^32
  dv.setUint32(cola.length - 4, (largo << 3) >>> 0, false); // bits bajos
  for (let i = 0; i < cola.length; i += 64) bloque(cola.subarray(i, i + 64));
}

function salida(h: number[]): Uint8Array {
  const out = new Uint8Array(h.length * 4);
  const dv = new DataView(out.buffer);
  h.forEach((v, i) => dv.setUint32(i * 4, v >>> 0, false));
  return out;
}

const rotl = (x: number, n: number): number => (x << n) | (x >>> (32 - n));
const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

/** SHA-1 de los bytes (20 bytes). */
export function sha1(datos: Uint8Array): Uint8Array {
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Array<number>(80);
  procesarBloques(datos, (b) => {
    const dv = new DataView(b.buffer, b.byteOffset, 64);
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(t * 4, false);
    for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
    let [a, bb, c, d, e] = h;
    for (let t = 0; t < 80; t++) {
      let f: number;
      let k: number;
      if (t < 20) { f = (bb & c) | (~bb & d); k = 0x5a827999; }
      else if (t < 40) { f = bb ^ c ^ d; k = 0x6ed9eba1; }
      else if (t < 60) { f = (bb & c) | (bb & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = bb ^ c ^ d; k = 0xca62c1d6; }
      const tmp = (rotl(a, 5) + f + e + k + w[t]) | 0;
      e = d; d = c; c = rotl(bb, 30); bb = a; a = tmp;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + bb) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0;
  });
  return salida(h);
}

const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** SHA-256 de los bytes (32 bytes). */
export function sha256(datos: Uint8Array): Uint8Array {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array<number>(64);
  procesarBloques(datos, (b) => {
    const dv = new DataView(b.buffer, b.byteOffset, 64);
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[t] + w[t]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + bb) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
  });
  return salida(h);
}

/** SHA-1 en hexadecimal MAYÚSCULAS. */
export function sha1HexMayus(datos: Uint8Array): string {
  return bytesAHex(sha1(datos)).toUpperCase();
}

/** SHA-256 en hexadecimal minúsculas. */
export function sha256Hex(datos: Uint8Array): string {
  return bytesAHex(sha256(datos));
}

/** SHA-256 (hex minúsculas) del contenido de un archivo cargado por la persona. */
export async function sha256HexDeArchivo(archivo: Blob): Promise<string> {
  return sha256Hex(new Uint8Array(await archivo.arrayBuffer()));
}
