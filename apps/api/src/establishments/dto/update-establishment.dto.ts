import { IsBusinessHours, IsPlainConfig, IsTimeZone } from '../../common/json-validators';
import { IsBoolean, IsEmail, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class EmailConfigDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  host?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @IsOptional()
  @IsBoolean()
  secure?: boolean;

  @IsOptional()
  @IsString()
  user?: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  fromName?: string;

  @IsOptional()
  @IsString()
  replyTo?: string;
}

export class UpdateEstablishmentDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  /** Playlist de propaganda padrão do estabelecimento (`null` limpa). */
  @IsOptional()
  @IsString()
  defaultPlaylistId?: string | null;

  /** Rodapé da TV da quadra sem horário (linhas ou `|` / dois espaços). */
  @IsOptional()
  @IsString()
  broadcastTickerMessage?: string | null;

  @IsOptional()
  @IsString()
  @IsTimeZone()
  timezone?: string;

  @IsOptional()
  @IsObject()
  @IsBusinessHours()
  businessHours?: Record<string, { open: string; close: string }>;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsBoolean()
  autoStartSessions?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(30)
  sessionGraceMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  preGameLeadMin?: number;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => EmailConfigDto)
  emailConfig?: EmailConfigDto;

  /** Configuração de armazenamento de mídia (local / network / s3 / gdrive / cloudflare). */
  @IsOptional()
  @IsObject()
  @IsPlainConfig()
  mediaConfig?: {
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

  @IsOptional()
  @IsObject()
  @IsPlainConfig()
  whatsappConfig?: {
    provider?: 'openwa' | 'meta' | 'log';
    baseUrl?: string;
    apiKey?: string;
    sessionId?: string;
    sessionName?: string;
    reminderEnabled?: boolean;
    feedbackEnabled?: boolean;
    reminderText?: string;
    feedbackText?: string;
  };
}
