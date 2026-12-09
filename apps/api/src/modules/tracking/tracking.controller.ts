import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TrackingService } from './tracking.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '@cityrider/types';
import { RescheduleRequestDto, TrackingDisputeDto } from './dto/tracking-requests.dto';

@ApiTags('Tracking')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('track')
export class TrackingController {
  constructor(private readonly trackingService: TrackingService) {}

  @Get('active')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE)
  @ApiOperation({ summary: 'Get all active deliveries for live tracking map' })
  getActive() {
    return this.trackingService.getActive();
  }

  @Get(':trackingNumber')
  @ApiOperation({ summary: 'Public package tracking — no auth required' })
  track(@Param('trackingNumber') trackingNumber: string) {
    return this.trackingService.track(trackingNumber);
  }

  @Post(':trackingNumber/reschedule')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public reschedule request — no auth required' })
  reschedule(@Param('trackingNumber') trackingNumber: string, @Body() body: RescheduleRequestDto) {
    return this.trackingService.requestReschedule(trackingNumber, body);
  }

  @Post(':trackingNumber/dispute')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public dispute submission — no auth required' })
  dispute(@Param('trackingNumber') trackingNumber: string, @Body() body: TrackingDisputeDto) {
    return this.trackingService.submitDispute(trackingNumber, body);
  }
}
