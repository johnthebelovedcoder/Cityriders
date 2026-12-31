import { Module } from '@nestjs/common';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';
import { InvoicesModule } from '../invoices/invoices.module';
import { WarehouseModule } from '../warehouse/warehouse.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule, WarehouseModule, InvoicesModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}
