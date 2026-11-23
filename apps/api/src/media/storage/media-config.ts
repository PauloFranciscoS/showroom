/** Configuração de armazenamento do estabelecimento (`Establishment.mediaConfig`, segredos cifrados). */
export type MediaConfig = {
  provider: 'local' | 's3' | 'network' | 'gdrive' | 'cloudflare';
  localPath?: string;
  networkPath?: string;
  /** guest = sem credenciais no path montado; credentials = documentar user no host (path já montado) */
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
    refreshToken?: string;
    accessToken?: string;
    connected?: boolean;
    /** OAuth app do estabelecimento (prioridade sobre GDRIVE_* do servidor) */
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
