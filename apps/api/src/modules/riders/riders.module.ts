import { Module } from '@nestjs/common';
import { RidersController } from './riders.controller';
import { RidersService } from './riders.service';
import { AuditModule } from '../audit/audit.module';
import { UsersModule } from '../users/users.module';

@Module({ imports: [AuditModule, UsersModule], controllers: [RidersController], providers: [RidersService], exports: [RidersService] })
export class RidersModule {}
