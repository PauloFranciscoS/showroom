import { OpenWaClient } from '../../whatsapp/openwa.client';
import type { WhatsappConfig } from '../../whatsapp/whatsapp.service';

export type SendWhatsAppInput = {
  to: string;
  body: string;
  templateKey?: string;
  templateParams?: string[];
  /** Config do estabelecimento (OpenWA); se omitido usa Meta env / log */
  whatsappConfig?: WhatsappConfig | null;
};

/**
 * Prioridade: OpenWA (whatsappConfig) → Meta Cloud API (env) → log.
 */
export async function sendWhatsApp(
  input: SendWhatsAppInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const to = input.to.replace(/\D/g, '');
  const cfg = input.whatsappConfig;

  if (cfg?.provider === 'openwa' && cfg.sessionId) {
    try {
      const client = OpenWaClient.fromConfig(cfg);
      await client.sendText(cfg.sessionId, to, input.body);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'OpenWA error' };
    }
  }

  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneId || cfg?.provider === 'log') {
    // eslint-disable-next-line no-console
    console.log('[notify:whatsapp:log]', to, input.body.slice(0, 160));
    return { ok: true };
  }

  const templateName = process.env.WHATSAPP_TEMPLATE_REMINDER || 'booking_reminder';
  const language = process.env.WHATSAPP_TEMPLATE_LANG || 'pt_BR';

  try {
    const useTemplate = process.env.WHATSAPP_USE_TEMPLATE !== 'false';
    const payload = useTemplate
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: templateName,
            language: { code: language },
            components: [
              {
                type: 'body',
                parameters: (input.templateParams || [input.body]).map((text) => ({
                  type: 'text',
                  text,
                })),
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body: input.body },
        };

    const res = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.text();
      return { ok: false, error: err.slice(0, 500) };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'WhatsApp error' };
  }
}
