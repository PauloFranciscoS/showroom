import nodemailer from 'nodemailer';

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type SmtpConfig = {
  enabled?: boolean;
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  password?: string;
  from?: string;
  fromName?: string;
  replyTo?: string;
};

function resolveSmtp(override?: SmtpConfig | null): SmtpConfig | null {
  if (override?.enabled && override.host) {
    return {
      enabled: true,
      host: override.host,
      port: override.port ?? 587,
      secure: Boolean(override.secure),
      user: override.user,
      password: override.password,
      from: override.from,
      fromName: override.fromName,
      replyTo: override.replyTo,
    };
  }
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  return {
    enabled: true,
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM,
  };
}

export async function sendEmail(
  input: SendEmailInput,
  smtpOverride?: SmtpConfig | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const smtp = resolveSmtp(smtpOverride);
  if (!smtp?.host) {
    // modo log (dev)
    // eslint-disable-next-line no-console
    console.log('[notify:email:log]', input.to, input.subject, input.text.slice(0, 120));
    return { ok: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: Number(smtp.port || 587),
      secure: Boolean(smtp.secure),
      auth: smtp.user ? { user: smtp.user, pass: smtp.password || '' } : undefined,
    });
    const fromAddr = smtp.from || smtp.user || 'noreply@arenasport.local';
    const from = smtp.fromName ? `"${smtp.fromName}" <${fromAddr}>` : fromAddr;
    await transporter.sendMail({
      from,
      to: input.to,
      replyTo: smtp.replyTo || undefined,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'SMTP error' };
  }
}
