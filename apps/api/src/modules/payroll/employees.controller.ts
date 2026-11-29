import { Controller, Get, Post, Patch, Delete, Param, Body, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@cityrider/types';
import { PayrollService } from './payroll.service';

@ApiTags('Employees')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.CEO_EXECUTIVE)
@Controller('employees')
export class EmployeesController {
  constructor(private readonly payroll: PayrollService) {}

  @Get()
  @ApiOperation({ summary: 'List all active employees' })
  findAll() { return this.payroll.listEmployees(); }

  @Post()
  @ApiOperation({ summary: 'Create a new employee' })
  create(@Body() dto: any) { return this.payroll.createEmployee(dto); }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an employee' })
  update(@Param('id') id: string, @Body() dto: any) { return this.payroll.updateEmployee(id, dto); }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Deactivate an employee' })
  remove(@Param('id') id: string) { return this.payroll.deleteEmployee(id); }
}
