import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, CurrentUser, JwtPayload } from '@food-delivery/shared';
import { PaymentsService } from '../services/payments.service';
import { IyzipicoWebhookDto } from '../dto/iyzipico-webhook.dto';

/**
 * Faz 2.3 (ADR-003): the customer's mandatory 3D Secure flow. The initialize route is the
 * paying customer's; the callback and webhook routes are public on purpose — the bank page posts
 * from the customer's browser and the PSP posts events, neither holds a platform JWT. Their
 * security is the provider's own validation (the completion call verifies the real 3DS session;
 * the webhook signature is verified with the secret), plus the payment's state machine.
 */
@ApiTags('payments')
@Controller('payments')
export class ThreeDsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':id/3ds/initialize')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Start the payment's 3D Secure flow; returns the bank's verification screen" })
  @ApiResponse({ status: 409, description: 'Payment is not PENDING, or is being finalized' })
  async initialize(@CurrentUser() user: JwtPayload, @Param('id') paymentId: string) {
    const result = await this.paymentsService.initializeThreeDs(user.sub, paymentId);
    return { payment: result.payment, threeDSHtmlContent: result.threeDSHtmlContent };
  }

  /**
   * The bank page returns here (the callback URL we composed, with OUR payment id as the query
   * parameter — the bank's form fields are not trusted). The charge completes through the
   * provider, which validates the real 3DS session.
   */
  @Post('iyzico/callback')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '3D Secure return from the bank page (public; completes the charge)' })
  async callback(@Query('paymentId') paymentId: string) {
    const payment = await this.paymentsService.completeThreeDs(paymentId);
    return { paymentId: payment.id, status: payment.status, orderId: payment.orderId };
  }

  /** The PSP's server-to-server notifications. Signature first; redeliveries are 200 no-ops. */
  @Post('iyzico/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'iyzipico webhook (public; X-IYZ-SIGNATURE-V3 verified)' })
  async webhook(@Headers('x-iyz-signature-v3') signature: string | undefined, @Body() payload: IyzipicoWebhookDto) {
    const result = await this.paymentsService.processWebhook(payload, signature ?? '');
    return { received: true, firstTime: result.firstTime, acted: result.acted };
  }
}
