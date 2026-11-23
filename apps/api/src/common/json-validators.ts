import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * Objeto de configuração "plano": só valores primitivos (ou objetos de primitivos)
 * até `maxDepth` níveis e no máximo `maxBytes` em JSON. Impede gravar estruturas
 * arbitrárias/enormes nas colunas JSON do estabelecimento.
 */
export function IsPlainConfig(maxBytes = 16_384, maxDepth = 2, options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isPlainConfig',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} inválido (só valores simples, até ${maxBytes} bytes)`, ...options },
      validator: {
        validate(value: unknown) {
          if (value === null || value === undefined) return true;
          if (!isPlainShape(value, maxDepth)) return false;
          return Buffer.byteLength(JSON.stringify(value)) <= maxBytes;
        },
      },
    });
}

function isPlainShape(value: unknown, depth: number): boolean {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
    return typeof value !== 'string' || value.length <= 4096;
  }
  if (depth <= 0 || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value as Record<string, unknown>).every(
    ([k, v]) => k.length <= 64 && !['__proto__', 'constructor', 'prototype'].includes(k) && isPlainShape(v, depth - 1),
  );
}

/** Horário comercial: chaves "0".."6" (domingo..sábado) com { open, close } em HH:MM. */
export function IsBusinessHours(options?: ValidationOptions) {
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isBusinessHours',
      target: object.constructor,
      propertyName,
      options: { message: 'Horário comercial inválido (dias 0–6 com open/close HH:MM)', ...options },
      validator: {
        validate(value: unknown) {
          if (value === null || value === undefined) return true;
          if (typeof value !== 'object' || Array.isArray(value)) return false;
          return Object.entries(value as Record<string, unknown>).every(([day, slot]) => {
            if (!/^[0-6]$/.test(day) || !slot || typeof slot !== 'object') return false;
            const { open, close, ...rest } = slot as Record<string, unknown>;
            return (
              Object.keys(rest).length === 0 &&
              typeof open === 'string' &&
              typeof close === 'string' &&
              hhmm.test(open) &&
              hhmm.test(close)
            );
          });
        },
      },
    });
}

/** Fuso IANA válido (ex.: America/Sao_Paulo). */
export function IsTimeZone(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isTimeZone',
      target: object.constructor,
      propertyName,
      options: { message: 'Fuso horário inválido', ...options },
      validator: {
        validate(value: unknown) {
          if (value === null || value === undefined) return true;
          if (typeof value !== 'string') return false;
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: value });
            return true;
          } catch {
            return false;
          }
        },
      },
    });
}
