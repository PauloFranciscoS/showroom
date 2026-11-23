/** Converte texto do admin em itens de faixa (rodapé TV). */
export function parseBroadcastTickerMessage(raw: string | null | undefined) {
  if (!raw?.trim()) return [];
  const parts = raw
    .split(/\r?\n|\s{2,}|\|/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.map((text, order) => ({
    id: `broadcast-${order}`,
    text,
    order,
    active: true,
  }));
}
