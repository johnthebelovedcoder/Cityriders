import { Controller, Get, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '@cityrider/types';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  // Frontend-matching typed endpoints (from/to query params)
  @Get('delivery-summary') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) deliverySummary(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getDeliverySummary(from, to); }
  @Get('revenue') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) revenue(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getRevenue(from, to); }
  @Get('rider-performance') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) riderPerformance(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getRiderPerformance(from, to); }
  @Get('profit-loss') profitLoss(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getProfitLoss(from, to); }
  @Get('customer-activity') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.CEO_EXECUTIVE) customerActivity(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getCustomerActivity(from, to); }
  @Get('sla-breach') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) slaBreach(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getSlaBreach(from, to); }
  @Get('revenue-by-zone') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) revenueByZone(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getRevenueByZone(from, to); }
  @Get('year-on-year') @Roles(UserRole.ADMINISTRATOR, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) yearOnYear() { return this.reportsService.getYearOnYear(); }
  @Get('route-performance') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) routePerformance(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getRoutePerformance(from, to); }
  @Get('delivery-exceptions') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) deliveryExceptions(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getDeliveryExceptions(from, to); }
  @Get('invoice-aging') @Roles(UserRole.ADMINISTRATOR, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) invoiceAging() { return this.reportsService.getInvoiceAging(); }
  @Get('customer-service-activity')
  @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE, UserRole.CUSTOMER_SERVICE)
  customerServiceActivity(@Query('from') from: string | undefined, @Query('to') to: string | undefined, @Query('page') page: string | undefined, @Query('limit') limit: string | undefined, @Request() req: any) {
    return this.reportsService.getCustomerServiceActivity(from, to, req.user.id, req.user.role, Number(page) || 1, Number(limit) || 50);
  }
  @Get('maintenance-history') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) maintenanceHistory(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getMaintenanceHistory(from, to); }
  @Get('expense-summary') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) expenseSummary(@Query('from') from?: string, @Query('to') to?: string) { return this.reportsService.getExpenseSummary(from, to); }

  // Legacy endpoints (dateFrom/dateTo)
  @Get('packages') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) packageSummary(@Query('dateFrom') df?: string, @Query('dateTo') dt?: string) { return this.reportsService.getPackageSummary(df, dt); }
  @Get('riders') @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.DISPATCHER, UserRole.CEO_EXECUTIVE) riderActivity(@Query('dateFrom') df?: string, @Query('dateTo') dt?: string) { return this.reportsService.getRiderActivity(df, dt); }
  @Get('financial') @Roles(UserRole.ADMINISTRATOR, UserRole.ACCOUNTANT, UserRole.CEO_EXECUTIVE) financial(@Query('dateFrom') df?: string, @Query('dateTo') dt?: string) { return this.reportsService.getFinancialSummary(df, dt); }
}
