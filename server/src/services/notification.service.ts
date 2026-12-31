import { ENV } from '../config/env.js';
import { NotificationModel } from '../models/notification.model.js';
import { UserModel } from '../models/user.model.js';
import { WhatsAppLogModel } from '../models/whatsapp-log.model.js';

export interface WhatsAppMessagePayload {
  userId?: string;
  phone: string;
  templateName: string;
  message: string;
  templateParams?: string[];
}

export interface WhatsAppProvider {
  send(payload: WhatsAppMessagePayload): Promise<void>;
}

class MockWhatsAppProvider implements WhatsAppProvider {
  async send(payload: WhatsAppMessagePayload): Promise<void> {
    await WhatsAppLogModel.create({
      userId: payload.userId,
      phone: payload.phone,
      templateName: payload.templateName,
      message: payload.message,
      provider: 'mock',
      status: 'mocked',
      providerResponse: 'Logged to whatsapp_logs (mock mode)',
    });
  }
}

class MetaWhatsAppProvider implements WhatsAppProvider {
  async send(payload: WhatsAppMessagePayload): Promise<void> {
    const token = ENV.META_WHATSAPP_TOKEN;
    const phoneNumberId = ENV.META_WHATSAPP_PHONE_NUMBER_ID;

    if (!token || !phoneNumberId) {
      await WhatsAppLogModel.create({
        userId: payload.userId,
        phone: payload.phone,
        templateName: payload.templateName,
        message: payload.message,
        provider: 'meta',
        status: 'failed',
        errorMessage: 'Missing META_WHATSAPP_TOKEN or META_WHATSAPP_PHONE_NUMBER_ID',
      });
      return;
    }

    const normalizedPhone = payload.phone.replace(/\D/g, '');
    const toPhone = normalizedPhone.startsWith('91') ? normalizedPhone : `91${normalizedPhone}`;

    try {
      const response = await fetch(
        `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toPhone,
            type: 'template',
            template: {
              name: payload.templateName,
              language: { code: 'en' },
              components: payload.templateParams?.length
                ? [
                    {
                      type: 'body',
                      parameters: payload.templateParams.map((text) => ({
                        type: 'text',
                        text,
                      })),
                    },
                  ]
                : undefined,
            },
          }),
        },
      );

      const responseText = await response.text();
      await WhatsAppLogModel.create({
        userId: payload.userId,
        phone: payload.phone,
        templateName: payload.templateName,
        message: payload.message,
        provider: 'meta',
        status: response.ok ? 'sent' : 'failed',
        providerResponse: response.ok ? responseText : undefined,
        errorMessage: response.ok ? undefined : responseText,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Meta API error';
      await WhatsAppLogModel.create({
        userId: payload.userId,
        phone: payload.phone,
        templateName: payload.templateName,
        message: payload.message,
        provider: 'meta',
        status: 'failed',
        errorMessage: message,
      });
    }
  }
}

class Fast2SmsWhatsAppProvider implements WhatsAppProvider {
  async send(payload: WhatsAppMessagePayload): Promise<void> {
    const apiKey = ENV.FAST2SMS_API_KEY;
    if (!apiKey) {
      await WhatsAppLogModel.create({
        userId: payload.userId,
        phone: payload.phone,
        templateName: payload.templateName,
        message: payload.message,
        provider: 'fast2sms',
        status: 'failed',
        errorMessage: 'Missing FAST2SMS_API_KEY',
      });
      return;
    }

    const digits = payload.phone.replace(/\D/g, '');
    const numbers = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits.slice(-10);

    try {
      const response = await fetch('https://www.fast2sms.com/dev/whatsapp', {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(ENV.FAST2SMS_WHATSAPP_NUMBER_ID
            ? { phone_number_id: ENV.FAST2SMS_WHATSAPP_NUMBER_ID }
            : {}),
          message_id: payload.templateName,
          numbers,
          variables_values: payload.templateParams?.length
            ? payload.templateParams.join('|')
            : payload.message,
        }),
      });

      const responseText = await response.text();
      await WhatsAppLogModel.create({
        userId: payload.userId,
        phone: payload.phone,
        templateName: payload.templateName,
        message: payload.message,
        provider: 'fast2sms',
        status: response.ok ? 'sent' : 'failed',
        providerResponse: response.ok ? responseText : undefined,
        errorMessage: response.ok ? undefined : responseText,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Fast2SMS WhatsApp error';
      await WhatsAppLogModel.create({
        userId: payload.userId,
        phone: payload.phone,
        templateName: payload.templateName,
        message: payload.message,
        provider: 'fast2sms',
        status: 'failed',
        errorMessage: message,
      });
    }
  }
}

function getWhatsAppProvider(): WhatsAppProvider {
  if (ENV.WHATSAPP_PROVIDER === 'meta') {
    return new MetaWhatsAppProvider();
  }
  if (ENV.WHATSAPP_PROVIDER === 'fast2sms') {
    return new Fast2SmsWhatsAppProvider();
  }
  return new MockWhatsAppProvider();
}

export interface NotifyUserInput {
  userId: string;
  title: string;
  message: string;
  type: string;
  bookingId?: string;
  templateName?: string;
  templateParams?: string[];
  sendWhatsApp?: boolean;
}

export async function notifyUser(input: NotifyUserInput): Promise<void> {
  try {
    await NotificationModel.create({
      userId: input.userId,
      title: input.title,
      message: input.message,
      type: input.type,
      bookingId: input.bookingId,
    });

    if (input.sendWhatsApp !== false) {
      const user = await UserModel.findById(input.userId).select('phone').lean();
      if (user?.phone) {
        const provider = getWhatsAppProvider();
        await provider.send({
          userId: input.userId,
          phone: user.phone,
          templateName: input.templateName ?? input.type,
          message: input.message,
          templateParams: input.templateParams,
        });
      }
    }
  } catch (err) {
    console.error('Notification error:', err instanceof Error ? err.message : err);
  }
}

export async function notifyAdmins(input: Omit<NotifyUserInput, 'userId'>): Promise<void> {
  try {
    const admins = await UserModel.find({ role: 'admin', isBlocked: false })
      .select('_id')
      .lean();
    await Promise.all(
      admins.map((a) =>
        notifyUser({
          ...input,
          userId: String(a._id),
          sendWhatsApp: false,
        }),
      ),
    );
  } catch (err) {
    console.error('Admin notification error:', err instanceof Error ? err.message : err);
  }
}

export async function getUserNotifications(userId: string) {
  const [items, unreadCount] = await Promise.all([
    NotificationModel.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
    NotificationModel.countDocuments({ userId, isRead: false }),
  ]);
  return { items, unreadCount };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  return NotificationModel.findOneAndUpdate(
    { _id: notificationId, userId },
    { isRead: true },
    { new: true },
  );
}

export async function markAllNotificationsRead(userId: string) {
  await NotificationModel.updateMany({ userId, isRead: false }, { isRead: true });
}
