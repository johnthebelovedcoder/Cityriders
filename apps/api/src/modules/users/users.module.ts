import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { StaffInviteService } from './staff-invite.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [AuditModule, NotificationsModule],
  controllers: [UsersController],
  providers: [UsersService, StaffInviteService],
  exports: [UsersService, StaffInviteService],
})
export class UsersModule {}
