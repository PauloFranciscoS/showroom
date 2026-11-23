import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { FeedbackService } from './feedback.service';

class SubmitFeedbackDto {
  @IsInt()
  @Min(1)
  @Max(5)
  environmentScore!: number;

  @IsInt()
  @Min(1)
  @Max(5)
  systemScore!: number;

  @IsOptional()
  @IsString()
  comment?: string;
}

@Controller()
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get('feedback/:token')
  getPublic(@Param('token') token: string) {
    return this.feedback.getPublic(token);
  }

  @Post('feedback/:token')
  submit(@Param('token') token: string, @Body() dto: SubmitFeedbackDto) {
    return this.feedback.submit(token, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('feedbacks')
  list(@CurrentUser() user: { establishmentId: string }) {
    return this.feedback.list(user.establishmentId);
  }
}
