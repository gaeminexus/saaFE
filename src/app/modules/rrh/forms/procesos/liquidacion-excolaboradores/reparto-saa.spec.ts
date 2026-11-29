import { inicioVentana, repartoPorDias } from './reparto-saa';

describe('reparto-saa (propuesta de reparto anterior / SAA por días)', () => {
  // El corte es un dato de prueba (en el sistema lo da el backend en `fechaArranqueSaa`).
  const CORTE = '2025-06-01';

  it('décimo tercero: ventana 1-dic al 30-nov; días, total y diferencia en SAA', () => {
    // Salida 2025-08-31: ventana desde 2024-12-01 → 274 días; antes del corte (hasta 2025-05-31) = 182 días.
    expect(inicioVentana(3, '2025-08-31', null)).toBe('2024-12-01');
    const r = repartoPorDias(100, 3, '2025-08-31', null, CORTE)!;
    expect(r.diasTotal).toBe(274);
    expect(r.diasAntes).toBe(182);
    expect(r.anterior).toBe(66.42); // 100 × 182 ÷ 274 = 66,4233…
    expect(r.saa).toBe(33.58);
    expect(r.anterior + r.saa).toBeCloseTo(100, 2);
  });

  it('la diferencia de redondeo va a la parte SAA', () => {
    const r = repartoPorDias(0.05, 3, '2025-08-31', null, CORTE)!; // 0,05 × 182 ÷ 274 = 0,0332… → 0,03
    expect(r.anterior).toBe(0.03);
    expect(r.saa).toBe(0.02);
  });

  it('décimo cuarto: ventana 1-ago al 31-jul', () => {
    expect(inicioVentana(4, '2025-08-31', null)).toBe('2025-08-01');
    expect(inicioVentana(4, '2025-07-31', null)).toBe('2024-08-01');
  });

  it('vacaciones y fondos de reserva: desde el último aniversario; sin fechaIngreso no hay propuesta', () => {
    expect(inicioVentana(2, '2025-08-31', '2020-03-15')).toBe('2025-03-15');
    expect(inicioVentana(5, '2025-02-10', '2020-03-15')).toBe('2024-03-15');
    expect(inicioVentana(2, '2025-08-31', null)).toBeNull();
    expect(repartoPorDias(100, 2, '2025-08-31', null, CORTE)).toBeNull();
  });

  it('el inicio es el mayor entre la ventana y la fechaIngreso', () => {
    const r = repartoPorDias(100, 3, '2025-08-31', '2025-03-01', CORTE)!;
    expect(r.diasTotal).toBe(184); // 2025-03-01 a 2025-08-31
    expect(r.diasAntes).toBe(92); // 2025-03-01 a 2025-05-31
    expect(r.anterior).toBe(50);
    expect(r.saa).toBe(50);
  });

  it('salida antes del corte: todo es anterior; ingreso desde el corte: todo es SAA', () => {
    expect(repartoPorDias(100, 3, '2025-05-15', null, CORTE)!.saa).toBe(0);
    const t = repartoPorDias(100, 3, '2025-08-31', '2025-06-10', CORTE)!;
    expect(t.diasAntes).toBe(0);
    expect(t.anterior).toBe(0);
    expect(t.saa).toBe(100);
  });

  it('sin total o sin corte no propone', () => {
    expect(repartoPorDias(null, 3, '2025-08-31', null, CORTE)).toBeNull();
    expect(repartoPorDias(100, 3, '2025-08-31', null, null)).toBeNull();
  });
});
