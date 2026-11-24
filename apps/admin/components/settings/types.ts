export type Hours = Record<string, { open: string; close: string }>;

export type MediaConfig = {
  provider: 'local' | 's3' | 'network' | 'gdrive' | 'cloudflare';
  localPath?: string;
  networkPath?: string;
  networkAuthMode?: 'guest' | 'credentials';
  networkUsername?: string;
  networkPassword?: string;
  networkDomain?: string;
  s3?: {
    bucket: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    prefix?: string;
    publicBaseUrl?: string;
  };
  gdrive?: {
    folderId?: string;
    note?: string;
    connected?: boolean;
    clientId?: string;
    clientSecret?: string;
  };
  cloudflare?: {
    publicBaseUrl?: string;
    folderPath?: string;
    accountId?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    bucket?: string;
  };
};

export type EmailConfig = {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
  fromName: string;
  replyTo: string;
};

export type WhatsappConfig = {
  provider: 'openwa' | 'meta' | 'log';
  baseUrl: string;
  apiKey: string;
  sessionId: string;
  sessionName: string;
  reminderEnabled: boolean;
  feedbackEnabled: boolean;
  reminderText: string;
  feedbackText: string;
};

export type Est = {
  id: string;
  name: string;
  logoUrl?: string | null;
  timezone: string;
  businessHours: Hours;
  contactEmail?: string | null;
  apiKeyPreview?: string | null;
  apiKeyConfigured?: boolean;
  autoStartSessions?: boolean;
  sessionGraceMin?: number;
  preGameLeadMin?: number;
  emailConfig?: EmailConfig | null;
  mediaConfig?: MediaConfig | null;
  whatsappConfig?: WhatsappConfig | null;
};

export const emptyEmail: EmailConfig = {
  enabled: false,
  host: '',
  port: 587,
  secure: false,
  user: '',
  password: '',
  from: '',
  fromName: '',
  replyTo: '',
};

export const emptyWa: WhatsappConfig = {
  provider: 'log',
  baseUrl: '',
  apiKey: '',
  sessionId: '',
  sessionName: 'arenasport',
  reminderEnabled: true,
  feedbackEnabled: true,
  reminderText: '',
  feedbackText: '',
};

export type AuditLog = {
  id: string;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  createdAt: string;
};

export const DAYS = [
  { key: '1', label: 'Segunda' },
  { key: '2', label: 'Terça' },
  { key: '3', label: 'Quarta' },
  { key: '4', label: 'Quinta' },
  { key: '5', label: 'Sexta' },
  { key: '6', label: 'Sábado' },
  { key: '0', label: 'Domingo' },
];

export const TABS = [
  ['ambiente', 'Ambiente'],
  ['midia', 'Mídia'],
  ['licenca', 'Licença'],
  ['email', 'E-mail'],
  ['integracoes', 'Integrações'],
  ['whatsapp', 'WhatsApp'],
  ['auditoria', 'Auditoria'],
] as const;

export type Tab = (typeof TABS)[number][0];

/**
 * Props comuns às abas. As abas ficam montadas mesmo quando inativas
 * (retornam `null`) para preservar o estado de edição ao trocar de aba,
 * como acontecia quando todo o estado vivia na página.
 */
export type SettingsTabProps = {
  /** Aba visível. */
  active: boolean;
  /** Mensagem de erro inline do shell (sem toast). */
  setError: (message: string) => void;
  /** Erro inline + toast. */
  reportError: (err: unknown, fallback?: string) => void;
};

export type SettingsEstTabProps = SettingsTabProps & {
  /** Estabelecimento carregado uma vez pelo shell (valores iniciais). */
  est: Est;
};
