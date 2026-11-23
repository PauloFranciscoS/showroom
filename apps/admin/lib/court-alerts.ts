export type CourtAlert = {
  id: string;
  title: string;
  detail: string;
  tone: 'warn' | 'danger';
};

type CourtRow = {
  id: string;
  name: string;
  tvDevice?: { connectionStatus: string; lastSeenAt?: string | null } | null;
};

function formatLastSeen(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildCourtAlerts(courts: CourtRow[]): CourtAlert[] {
  const items: CourtAlert[] = [];
  for (const c of courts) {
    if (!c.tvDevice) {
      items.push({
        id: `${c.id}-notv`,
        title: c.name,
        detail: 'Ainda sem TV ligada',
        tone: 'warn',
      });
    } else if (c.tvDevice.connectionStatus !== 'online') {
      items.push({
        id: `${c.id}-off`,
        title: c.name,
        detail: `TV offline desde ${formatLastSeen(c.tvDevice.lastSeenAt)}`,
        tone: 'danger',
      });
    }
  }
  return items;
}

export function firstNameFrom(full?: string | null) {
  if (!full?.trim()) return null;
  return full.trim().split(/\s+/)[0] || null;
}
