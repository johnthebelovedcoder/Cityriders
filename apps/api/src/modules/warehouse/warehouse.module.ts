import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PackagesModule } from '../packages/packages.module';
import { StockReportService } from './stock-report.service';
import { WarehouseController } from './warehouse.controller';
import { WarehouseDispatchService } from './warehouse-dispatch.service';
import { WarehouseService } from './warehouse.service';

@Module({
  imports: [NotificationsModule, PackagesModule],
  controllers: [WarehouseController],
  providers: [WarehouseService, WarehouseDispatchService, StockReportService],
  exports: [WarehouseService],
})
export class WarehouseModule {}
