import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Validación de identificación por la FORMA del número (contrato L-4 §2.1,
 * docs/crd/L4-OBLIGATORIOS-PARTICIPE.md). Funciones puras, sin servicio.
 *
 * - 10 dígitos: cédula (provincia 01–24 o 30, tercer dígito < 6, módulo 10).
 * - 13 dígitos: RUC. Tercer dígito < 6 natural, 6 público, 9 sociedad.
 * - Solo dígitos con otro largo: inválida.
 * - Con letras (pasaporte): se acepta si no está vacía.
 *
 * Errores: `cedulaInvalida`, `rucInvalido`, `identificacionInvalida`.
 * Un valor vacío NO da error aquí: la obligatoriedad es de Validators.required.
 */

export type FormaIdentificacion = 'VACIA' | 'CEDULA' | 'RUC' | 'PASAPORTE' | 'INVALIDA';

const SOLO_DIGITOS = /^\d+$/;

function validarCedula(c: string): boolean {
  if (!/^\d{10}$/.test(c)) return false;
  const provincia = parseInt(c.substring(0, 2), 10);
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) return false;
  if (parseInt(c[2], 10) >= 6) return false;
  const coef = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let p = parseInt(c[i], 10) * coef[i];
    if (p >= 10) p -= 9;
    suma += p;
  }
  return (10 - (suma % 10)) % 10 === parseInt(c[9], 10);
}

function digitoModulo11(digitos: string, coef: number[]): number {
  let suma = 0;
  for (let i = 0; i < coef.length; i++) suma += parseInt(digitos[i], 10) * coef[i];
  const d = 11 - (suma % 11);
  return d === 11 ? 0 : d;
}

function validarRuc(r: string): boolean {
  if (!/^\d{13}$/.test(r)) return false;
  const tercero = parseInt(r[2], 10);
  if (tercero < 6) {
    return validarCedula(r.substring(0, 10)) && parseInt(r.substring(10), 10) > 0;
  }
  if (tercero === 6) {
    return digitoModulo11(r, [3, 2, 7, 6, 5, 4, 3, 2]) === parseInt(r[8], 10);
  }
  if (tercero === 9) {
    return digitoModulo11(r, [4, 3, 2, 7, 6, 5, 4, 3, 2]) === parseInt(r[9], 10);
  }
  return false;
}

/** Forma del número (después de trim). */
export function formaIdentificacion(valor: unknown): FormaIdentificacion {
  const v = (valor ?? '').toString().trim();
  if (!v) return 'VACIA';
  if (!SOLO_DIGITOS.test(v)) return 'PASAPORTE';
  if (v.length === 10) return 'CEDULA';
  if (v.length === 13) return 'RUC';
  return 'INVALIDA';
}

/** Persona jurídica = RUC de 13 dígitos válido en forma con tercer dígito 6 o 9 (contrato §2.2). */
export function esPersonaJuridica(valor: unknown): boolean {
  const v = (valor ?? '').toString().trim();
  return /^\d{13}$/.test(v) && (v[2] === '6' || v[2] === '9');
}

/** Devuelve el código de error de la identificación, o null si es válida o está vacía. */
export function errorIdentificacion(valor: unknown): 'cedulaInvalida' | 'rucInvalido' | 'identificacionInvalida' | null {
  const v = (valor ?? '').toString().trim();
  switch (formaIdentificacion(v)) {
    case 'CEDULA':
      return validarCedula(v) ? null : 'cedulaInvalida';
    case 'RUC':
      return validarRuc(v) ? null : 'rucInvalido';
    case 'INVALIDA':
      return 'identificacionInvalida';
    default:
      return null;
  }
}

/** Validador de Angular para identificación (cédula / RUC / pasaporte). */
export function identificacionValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const e = errorIdentificacion(control.value);
    return e ? { [e]: true } : null;
  };
}

/** Texto para mostrar en el mat-error según el error del control. */
export function mensajeErrorIdentificacion(errors: ValidationErrors | null | undefined): string {
  if (!errors) return '';
  if (errors['cedulaInvalida']) return 'Cédula inválida';
  if (errors['rucInvalido']) return 'RUC inválido';
  if (errors['identificacionInvalida']) return 'Identificación inválida: debe tener 10 (cédula), 13 (RUC) dígitos o ser un pasaporte alfanumérico';
  return '';
}
