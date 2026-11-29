import { crc32, crearZipBytes, sha1Hex } from './zip-store';

describe('zip-store (escritor .zip sin compresión)', () => {
  const texto = (s: string) => new TextEncoder().encode(s);

  it('el CRC-32 de «123456789» es CBF43926', () => {
    expect(crc32(texto('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('el archivo empieza con PK\\x03\\x04 y trae directorio central y fin de directorio', () => {
    const a = texto('Q01\t3968\t30/04/2026\t1');
    const b = texto('hola');
    const zip = crearZipBytes([
      { ruta: '13-REPORTES/Q01M396830042026.txt', datos: a },
      { ruta: '01-B17/ñandú.txt', datos: b },
    ]);
    const v = new DataView(zip.buffer);
    expect([zip[0], zip[1], zip[2], zip[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);

    // Fin de directorio: últimos 22 bytes, con 2 entradas.
    const fin = zip.length - 22;
    expect(v.getUint32(fin, true)).toBe(0x06054b50);
    expect(v.getUint16(fin + 8, true)).toBe(2);
    expect(v.getUint16(fin + 10, true)).toBe(2);
    const tamCentral = v.getUint32(fin + 12, true);
    const inicioCentral = v.getUint32(fin + 16, true);
    expect(inicioCentral + tamCentral).toBe(fin);

    // Primera entrada del directorio central: firma, CRC, tamaños, método store, UTF-8, ruta con «/».
    expect(v.getUint32(inicioCentral, true)).toBe(0x02014b50);
    expect(v.getUint16(inicioCentral + 10, true)).toBe(0);
    expect(v.getUint16(inicioCentral + 8, true) & 0x0800).toBe(0x0800);
    expect(v.getUint32(inicioCentral + 16, true)).toBe(crc32(a));
    expect(v.getUint32(inicioCentral + 20, true)).toBe(a.length);
    expect(v.getUint32(inicioCentral + 24, true)).toBe(a.length);
    expect(v.getUint32(inicioCentral + 42, true)).toBe(0);
    const largo = v.getUint16(inicioCentral + 28, true);
    expect(new TextDecoder().decode(zip.slice(inicioCentral + 46, inicioCentral + 46 + largo))).toBe(
      '13-REPORTES/Q01M396830042026.txt',
    );
  });

  it('el SHA-1 de «abc» es A9993E364706816ABA3E25717850C26C9CD0D89D', async () => {
    expect(await sha1Hex(texto('abc'))).toBe('A9993E364706816ABA3E25717850C26C9CD0D89D');
  });
});
