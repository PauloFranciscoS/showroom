import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { generateToken } from '../common/crypto.util';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async createForBooking(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { establishment: true, feedbackRequest: true },
    });
    if (!booking) return null;
    if (booking.feedbackRequest) return booking.feedbackRequest;

    const token = generateToken(16);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const req = await this.prisma.feedbackRequest.create({
      data: {
        establishmentId: booking.establishmentId,
        bookingId: booking.id,
        token,
        expiresAt,
      },
    });

    await this.notifications.scheduleFeedbackRequest({
      establishmentId: booking.establishmentId,
      bookingId: booking.id,
      token,
      customerPhone: booking.customerPhone,
      customerEmail: booking.customerEmail,
      customerName: booking.customerName,
      establishmentName: booking.establishment.name,
    });

    return req;
  }

  async getPublic(token: string) {
    const req = await this.prisma.feedbackRequest.findUnique({
      where: { token },
      include: {
        booking: { include: { court: true } },
        establishment: { select: { name: true } },
      },
    });
    if (!req) throw new NotFoundException('Link inválido');
    if (req.expiresAt < new Date()) throw new BadRequestException('Link expirado');
    return {
      token: req.token,
      establishmentName: req.establishment.name,
      courtName: req.booking.court.name,
      customerName: req.booking.customerName,
      submitted: Boolean(req.submittedAt),
      environmentScore: req.environmentScore,
      systemScore: req.systemScore,
      comment: req.comment,
    };
  }

  async submit(
    token: string,
    body: { environmentScore: number; systemScore: number; comment?: string },
  ) {
    const req = await this.prisma.feedbackRequest.findUnique({ where: { token } });
    if (!req) throw new NotFoundException('Link inválido');
    if (req.expiresAt < new Date()) throw new BadRequestException('Link expirado');
    if (req.submittedAt) throw new BadRequestException('Avaliação já enviada');
    if (
      !Number.isInteger(body.environmentScore) ||
      body.environmentScore < 1 ||
      body.environmentScore > 5 ||
      !Number.isInteger(body.systemScore) ||
      body.systemScore < 1 ||
      body.systemScore > 5
    ) {
      throw new BadRequestException('Notas devem ser inteiros de 1 a 5');
    }

    return this.prisma.feedbackRequest.update({
      where: { id: req.id },
      data: {
        environmentScore: body.environmentScore,
        systemScore: body.systemScore,
        comment: body.comment?.trim().slice(0, 1000) || null,
        submittedAt: new Date(),
      },
      select: {
        environmentScore: true,
        systemScore: true,
        comment: true,
        submittedAt: true,
      },
    });
  }

  async list(establishmentId: string) {
    const items = await this.prisma.feedbackRequest.findMany({
      where: { establishmentId, submittedAt: { not: null } },
      orderBy: { submittedAt: 'desc' },
      take: 100,
      include: {
        booking: {
          select: {
            customerName: true,
            startsAt: true,
            court: { select: { name: true } },
          },
        },
      },
    });
    const avgEnv =
      items.length === 0
        ? null
        : items.reduce((s, i) => s + (i.environmentScore || 0), 0) / items.length;
    const avgSys =
      items.length === 0
        ? null
        : items.reduce((s, i) => s + (i.systemScore || 0), 0) / items.length;
    return {
      averages: {
        environment: avgEnv ? Math.round(avgEnv * 10) / 10 : null,
        system: avgSys ? Math.round(avgSys * 10) / 10 : null,
        count: items.length,
      },
      items,
    };
  }
}
