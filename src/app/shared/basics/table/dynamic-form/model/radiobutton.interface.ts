export interface RadioButtonOption {
  value: string | number;
  label: string;
}

import { FieldConfig } from './field.interface';

export interface RadioButtonFieldConfig extends FieldConfig {
  type: 'radiobutton';
  name: string;
  options: RadioButtonOption[];
  value?: string | number;
  /** true = las opciones van en una sola línea (por defecto, una debajo de otra). */
  enLinea?: boolean;
  /** Texto de ayuda corto bajo las opciones (opcional). */
  ayuda?: string;
}
