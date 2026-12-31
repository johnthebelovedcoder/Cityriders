import { Controller, Get, Post, Patch, Param, Query, Body, UseGuards, Request, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PortalService } from './portal.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '@cityrider/types';

@ApiTags('Portal')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
@Controller('portal')
export class PortalController {
  constructor(private readonly portalService: PortalService) {}

  @Get('dashboard')
  getDashboard(@Request() req: any) {
    return this.portalService.getDashboard(req.user.id);
  }

  @Post('delivery-requests')
  createDeliveryRequest(@Body() dto: any, @Request() req: any) {
    return this.portalService.createDeliveryRequest(req.user.id, dto);
  }

  @Get('stock')
  getStock(@Request() req: any) {
    return this.portalService.getStock(req.user.id);
  }

  @Get('stock/movements')
  getStockMovements(@Request() req: any, @Query('limit') limit?: string) {
    return this.portalService.getStockMovements(req.user.id, limit ? Number(limit) : undefined);
  }

  @Get('invoices')
  getInvoices(@Request() req: any) {
    return this.portalService.getInvoices(req.user.id);
  }

  @Get('invoices/:id')
  getInvoice(@Param('id') id: string, @Request() req: any) {
    return this.portalService.getInvoice(req.user.id, id);
  }

  @Get('invoices/:id/pdf')
  async getInvoicePdf(@Param('id') id: string, @Request() req: any, @Res() res: Response) {
    const { invoiceNumber, buffer } = await this.portalService.getInvoicePdf(req.user.id, id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${invoiceNumber}.pdf"`, 'Content-Length': buffer.length });
    res.end(buffer);
  }

  @Get('statement')
  getStatement(@Request() req: any) {
    return this.portalService.getStatement(req.user.id);
  }

  @Patch('packages/:id/reschedule')
  reschedulePackage(@Param('id') id: string, @Body() dto: { requestedDate?: string }, @Request() req: any) {
    return this.portalService.reschedulePackage(req.user.id, id, dto.requestedDate);
  }

  @Post('packages')
  submitPackage(@Body() dto: any, @Request() req: any) {
    return this.portalService.createDeliveryRequest(req.user.id, dto);
  }

  @Get('packages')
  getPackages(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.portalService.getPackages(req.user.id, {
      status,
      from,
      to,
      page: page ? +page : 1,
      limit: limit ? +limit : 20,
    });
  }
}
