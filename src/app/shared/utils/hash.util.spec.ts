import { sha1HexMayus, sha256Hex, sha256HexDeArchivo } from './hash.util';

describe('hash.util (SHA-1 y SHA-256 en TS puro)', () => {
  const texto = (s: string) => new TextEncoder().encode(s);
  const LARGO_112 = 'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu';

  it('SHA-1', () => {
    expect(sha1HexMayus(texto(''))).toBe('DA39A3EE5E6B4B0D3255BFEF95601890AFD80709');
    expect(sha1HexMayus(texto('abc'))).toBe('A9993E364706816ABA3E25717850C26C9CD0D89D');
    expect(LARGO_112.length).toBe(112);
    expect(sha1HexMayus(texto(LARGO_112))).toBe('A49B2446A02C645BF419F995B67091253A04A259');
  });

  it('SHA-256', () => {
    expect(sha256Hex(texto(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(texto('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex(texto(LARGO_112))).toBe('cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1');
  });

  it('un millón de «a» (largo no múltiplo de 64)', () => {
    const datos = new Uint8Array(1_000_000).fill(0x61);
    expect(sha1HexMayus(datos)).toBe('34AA973CD4C4DAA4F61EEB2BDBAD27316534016F');
    expect(sha256Hex(datos)).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });

  it('bordes del relleno: 55, 56 y 64 bytes coinciden con crypto.subtle', async () => {
    for (const n of [55, 56, 63, 64, 65]) {
      const d = new Uint8Array(n).fill(0x41);
      const ref = new Uint8Array(await crypto.subtle.digest('SHA-256', d));
      expect(sha256Hex(d)).toBe(Array.from(ref, (b) => b.toString(16).padStart(2, '0')).join(''));
    }
  });

  it('sha256HexDeArchivo no usa crypto.subtle (simulado ausente)', async () => {
    spyOnProperty(crypto, 'subtle', 'get').and.returnValue(undefined as unknown as SubtleCrypto);
    expect(await sha256HexDeArchivo(new Blob(['abc']))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
