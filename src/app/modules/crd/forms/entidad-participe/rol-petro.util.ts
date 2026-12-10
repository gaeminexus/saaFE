import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Código de la filial Petrocomercial (`Filiales.PETROCOMERCIAL` en saaBE). El BE decide así si una filial usa el rol
 * como identificador (`GeneracionArchivoPetroServiceImpl.esFilialPetrocomercial`: la filial ausente también cuenta como
 * Petrocomercial en la generación del archivo; en la ficha solo se exige con la filial Petrocomercial ELEGIDA, para no
 * bloquear fichas existentes sin filial).
 */
export const CODIGO_FILIAL_PETROCOMERCIAL = 1;

/** ¿La filial elegida en el control `filial` del formulario es Petrocomercial? */
export function esFilialPetrocomercialElegida(filial: { codigo?: number | null } | null | undefined): boolean {
  return Number(filial?.codigo) === CODIGO_FILIAL_PETROCOMERCIAL;
}

/**
 * Validador del control `rolPetroComercial`: obligatorio y entero > 0 solo si la filial elegida es Petrocomercial. Lee
 * el control hermano `filial`, así que hay que revalidar el rol cuando cambia la filial (ver `enlazarRolPetro`).
 */
export function rolPetroRequerido(control: AbstractControl): ValidationErrors | null {
  const filial = control.parent?.get('filial')?.value as { codigo?: number | null } | null | undefined;
  if (!esFilialPetrocomercialElegida(filial)) return null;
  const valor = Number(control.value);
  return Number.isInteger(valor) && valor > 0 ? null : { rolPetroRequerido: true };
}

/** Revalida el rol cada vez que cambia la filial. Llamar una vez, con el formulario ya armado. */
export function enlazarRolPetro(form: { get(path: string): AbstractControl | null }): void {
  form.get('filial')?.valueChanges.subscribe(() => form.get('rolPetroComercial')?.updateValueAndValidity());
}

/** Valor para el BE: el rol si es un número > 0; si no, null (nunca 0, para no chocar con la unicidad). */
export function rolPetroParaBackend(valor: unknown): number | null {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * «Cobrar préstamos por Petro» (`Entidad.cobrarPrestamosPetro`, 0/1): la marca solo tiene sentido cuando la entidad NO
 * está activa para aportes — estados 2, 3, 4, 6 y 7 (cesante, jubilados, desafiliado). En los demás estados la casilla
 * se oculta y el campo NO se manda: el BE conserva el que tenga.
 */
export const ESTADOS_COBRO_PETRO_SIN_ACTIVO = [2, 3, 4, 6, 7];

export function aplicaCobrarPrestamosPetro(idEstado: unknown): boolean {
  return ESTADOS_COBRO_PETRO_SIN_ACTIVO.includes(Number(idEstado));
}

/** 0/1 si la casilla aplica al estado; `undefined` (no se serializa) si no. */
export function cobrarPrestamosParaBackend(idEstado: unknown, marcado: unknown): number | undefined {
  return aplicaCobrarPrestamosPetro(idEstado) ? (marcado ? 1 : 0) : undefined;
}
