/** Só dígitos. */
export function phoneDigits(value: string): string {
  return (value || '').replace(/\D/g, '');
}

/**
 * Formata telefone BR para visualização: (DD) 99999-9999 ou (DD) 9999-9999.
 * Aceita entrada parcial enquanto digita.
 */
export function formatBrPhone(value: string): string {
  let d = phoneDigits(value);
  if (d.startsWith('55') && d.length >= 12) {
    d = d.slice(2);
  }
  d = d.slice(0, 11);
  if (!d) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Normaliza para armazenamento/API (55 + DDD + número). */
export function toApiPhone(value: string): string {
  let d = phoneDigits(value);
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

export function isValidBrPhone(value: string): boolean {
  const d = phoneDigits(value);
  const national =
    d.startsWith('55') && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
  return national.length === 10 || national.length === 11;
}
