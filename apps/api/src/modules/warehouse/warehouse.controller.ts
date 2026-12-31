import { Body, Controller, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@cityrider/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { WarehouseService } from './warehouse.service';
import { WarehouseDispatchService } from './warehouse-dispatch.service';
import { StockReportService } from './stock-report.service';

const WRITERS = [UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER] as const;

@ApiTags('Warehouse')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE)
@Controller('warehouse')
export class WarehouseController {
  constructor(
    private readonly warehouse: WarehouseService,
    private readonly dispatcher: WarehouseDispatchService,
    private readonly reports: StockReportService,
  ) {}

  @Get('overview') overview() { return this.warehouse.overview(); }
  @Get('customers/:id/stock') stock(@Param('id') id: string) { return this.warehouse.getStock(id); }
  @Get('customers/:id/movements')
  movements(@Param('id') id: string, @Query() q: { from?: string; to?: string; itemId?: string; limit?: string }) {
    return this.warehouse.movements(id, { ...q, limit: q.limit ? Number(q.limit) : undefined });
  }

  @Post('customers/:id/items') @Roles(...WRITERS)
  createItem(@Param('id') id: string, @Body() dto: any) { return this.warehouse.createItem(id, dto); }
  @Patch('items/:itemId') @Roles(...WRITERS)
  updateItem(@Param('itemId') itemId: string, @Body() dto: any) { return this.warehouse.updateItem(itemId, dto); }
  @Post('customers/:id/receive') @Roles(...WRITERS)
  receive(@Param('id') id: string, @Body() dto: any, @Request() req: any) { return this.warehouse.receive(id, dto, req.user.id); }
  @Post('customers/:id/dispatch') @Roles(...WRITERS)
  dispatch(@Param('id') id: string, @Body() dto: any, @Request() req: any) { return this.dispatcher.dispatch(id, dto, req.user.id); }
  @Post('items/:itemId/adjust') @Roles(...WRITERS)
  adjust(@Param('itemId') itemId: string, @Body() dto: any, @Request() req: any) { return this.warehouse.adjust(itemId, dto, req.user.id); }

  @Get('customers/:id/report') report(@Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string) { return this.reports.report(id, from, to); }
  @Get('customers/:id/report/preview') preview(@Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string) { return this.reports.preview(id, from, to); }
  @Post('customers/:id/report/send') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER)
  send(@Param('id') id: string, @Body() dto: { from?: string; to?: string }) { return this.reports.send(id, dto?.from, dto?.to); }
  @Patch('customers/:id/report-settings') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER)
  settings(@Param('id') id: string, @Body() dto: { enabled?: boolean; day?: number }) { return this.reports.updateSettings(id, dto); }
}
