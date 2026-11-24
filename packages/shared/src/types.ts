export type UserRole = 'owner' | 'admin' | 'operator';

export type CourtStatus = 'idle' | 'active' | 'paused';

export type ConnectionStatus = 'online' | 'offline';

export type SessionStatus = 'scheduled' | 'active' | 'paused' | 'ended';

export type MatchStatus = 'pending' | 'active' | 'finished';

export type ControlSide = 'A' | 'B';

export type ScoreAction = 'plus' | 'minus' | 'reset_intent' | 'reset_confirm' | 'reset_cancel';

export interface GameTypeRules {
  /** Identificador lógico: tennis | bitennis | volleyball | simple */
  kind: 'tennis' | 'bitennis' | 'volleyball' | 'simple';
  /** Sequência de pontos no game (ex. tênis: [0,15,30,40]) */
  pointSequence?: number[];
  /** Usa vantagem após empatar no último ponto da sequência */
  useAdvantage?: boolean;
  /** Pontos para vencer um set (vôlei/simple) */
  pointsToWin?: number;
  /** Diferença mínima para vencer (ex. 2 no vôlei) */
  winBy?: number;
  /** Máximo de sets */
  maxSets?: number;
  /** Sets necessários para vencer a partida */
  setsToWin?: number;
  /** Cap de pontos no set decisivo (opcional) */
  decidingSetPointsToWin?: number;
}

export interface SideScore {
  points: number;
  /** Índice na sequência de pontos (tênis) ou pontos brutos */
  pointLabel: string;
  games: number;
  sets: number;
  advantage: boolean;
}

export interface MatchScoreState {
  sideA: SideScore;
  sideB: SideScore;
  /** Quem tem vantagem: A | B | null */
  advantageSide: ControlSide | null;
  /** Partida em deuce/empate crítico */
  deuce: boolean;
  finished: boolean;
  winner: ControlSide | null;
  setHistory: Array<{ a: number; b: number }>;
}

export interface DisplayLayoutConfig {
  showVideo: boolean;
  showTicker: boolean;
  showQrCodes: boolean;
  showSessionTimer: boolean;
  scoreRatio: number;
  videoRatio: number;
  tickerHeightPx: number;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  logoUrl?: string | null;
  framePaddingPx: number;
  fontFamily: string;
}

export interface TickerMessage {
  id: string;
  text: string;
  order: number;
  active: boolean;
}

/** broadcast = vídeo ecrã inteiro (sem jogo); match = placar, QR e layout da quadra */
export type CourtPresentationMode = 'broadcast' | 'match';

export interface CourtStateSnapshot {
  courtId: string;
  courtName: string;
  status: CourtStatus;
  connectionStatus: ConnectionStatus;
  /** Modo de apresentação da TV da quadra (propaganda vs operação). */
  presentationMode: CourtPresentationMode;
  /** Próxima reserva relevante para transição pré-jogo (opcional). */
  nextBooking?: {
    startsAt: string;
    endsAt: string;
    customerName: string;
  } | null;
  /** Quem reservou o horário em curso (exibir junto ao relógio, não no placar). */
  sessionBooking?: { customerName: string } | null;
  gameType: {
    id: string;
    name: string;
    rules: GameTypeRules;
  } | null;
  match: {
    id: string;
    status: MatchStatus;
    score: MatchScoreState;
    sideALabel: string;
    sideBLabel: string;
    sideAColor: string | null;
    sideBColor: string | null;
  } | null;
  session: {
    id: string;
    status: SessionStatus;
    startedAt: string | null;
    endsAt: string | null;
    pausedRemainingMs: number | null;
  } | null;
  layout: DisplayLayoutConfig;
  ticker: TickerMessage[];
  mediaUrl: string | null;
  /** Itens resolvidos quando a quadra usa uma playlist em vez de um vídeo único. */
  mediaPlaylist?: Array<{
    kind: 'media' | 'youtube' | 'url';
    url: string;
    embedUrl?: string;
    mimeType?: string;
    title?: string;
    durationSec: number;
  }> | null;
  controls: {
    A: { token: string; url: string; displayName: string | null; color: string | null; claimed: boolean };
    B: { token: string; url: string; displayName: string | null; color: string | null; claimed: boolean };
  };
  resetPending: {
    sideA: boolean;
    sideB: boolean;
    expiresAt: string | null;
  };
  serverTime: string;
}

/* ────────────────────────── Signage (sinalização) ────────────────────────── */

/** Unidade = local/filial do cliente onde ficam as TVs de divulgação. */
export interface Unit {
  id: string;
  name: string;
  address?: string | null;
  notes?: string | null;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Nº de dispositivos (TVs) vinculados — incluído em listagens. */
  deviceCount?: number;
}

/** Estado derivado de um dispositivo (TV) para o painel de status. */
export type DeviceSyncStatus = 'active' | 'offline' | 'desynced';

export interface DeviceStatus {
  id: string;
  name: string;
  unitId: string | null;
  unitName: string | null;
  status: DeviceSyncStatus;
  connectionStatus: ConnectionStatus;
  lastSeenAt: string | null;
  paired: boolean;
}

/** Resumo de status das TVs para o dashboard de signage. */
export interface DeviceStatusSummary {
  total: number;
  /** Online e em sincronia. */
  active: number;
  /** Sem heartbeat recente. */
  offline: number;
  /** Online mas ainda não aplicou a última alteração de conteúdo. */
  desynced: number;
  devices: DeviceStatus[];
}

/** Agendamento de conteúdo: playlist exibida numa unidade numa janela de horário/dias. */
export interface ContentSchedule {
  id: string;
  unitId: string;
  unitName?: string | null;
  playlistId: string;
  playlistName?: string | null;
  name: string;
  /** Minutos desde a meia-noite; nulo = dia todo. */
  startMinute: number | null;
  endMinute: number | null;
  /** 0=Dom .. 6=Sáb; vazio = todos os dias. */
  weekdays: number[];
  /** Data (YYYY-MM-DD) a partir da qual o agendamento entra no ar. Nulo = sem início. */
  startsOn: string | null;
  /** Data (YYYY-MM-DD) até à qual o agendamento fica no ar (inclusive). Nulo = sem fim. */
  endsOn: string | null;
  priority: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Estado da licença do cliente. */
export type LicenseStatus = 'active' | 'trial' | 'blocked' | 'expired' | 'invalid';

/** Licença/plano do cliente e uso atual (para travas e feedback na UI). */
export interface LicenseInfo {
  plan: string;
  /** Estado efetivo (considera bloqueio manual e validade). */
  status: LicenseStatus;
  /** Há uma chave de licença ativada. */
  keyConfigured: boolean;
  /** Validade da licença (ISO), se houver. */
  expiresAt: string | null;
  /** Para quem a licença foi emitida (ex.: nome/slug do cliente). */
  licensedTo: string | null;
  maxUnits: number;
  maxDevicesPerUnit: number;
  usage: {
    units: number;
    unitsRemaining: number;
    /** Nº de dispositivos por unidade (id → contagem). */
    devicesByUnit: Array<{ unitId: string; unitName: string; devices: number; remaining: number }>;
  };
}

/** Eventos WebSocket tipados */
export const WsEvents = {
  PAIRING_JOIN: 'pairing:join',
  PAIRED: 'paired',
  TV_AUTH: 'tv:auth',
  TV_REGISTER: 'tv:register',
  TV_HEARTBEAT: 'tv:heartbeat',
  TV_UNPAIRED: 'tv:unpaired',
  STATE_SYNC: 'state:sync',
  STATE_UPDATE: 'state:update',
  SCORE_CHANGED: 'score:changed',
  SESSION_CHANGED: 'session:changed',
  CONTROLS_ROTATED: 'controls:rotated',
  CONTROLS_REPLACED: 'controls:replaced',
  CONTROLS_CLAIM_REQUEST: 'controls:claim-request',
  LAYOUT_CHANGED: 'layout:changed',
  RESET_PENDING: 'reset:pending',
  ERROR: 'error',
} as const;

export type WsEventName = (typeof WsEvents)[keyof typeof WsEvents];

export const DEFAULT_LAYOUT: DisplayLayoutConfig = {
  showVideo: true,
  showTicker: true,
  showQrCodes: true,
  showSessionTimer: true,
  scoreRatio: 50,
  videoRatio: 50,
  tickerHeightPx: 56,
  backgroundColor: '#10261c',
  accentColor: '#c4890a',
  textColor: '#f3efe6',
  logoUrl: null,
  framePaddingPx: 16,
  fontFamily: '"Outfit", "Segoe UI", sans-serif',
};
