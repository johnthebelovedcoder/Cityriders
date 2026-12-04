import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class VehiclesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(search?: string) {
    return this.prisma.vehicle.findMany({
      where: search
        ? {
            OR: [
              { plateNumber: { contains: search, mode: 'insensitive' } },
              { make: { contains: search, mode: 'insensitive' } },
              { model: { contains: search, mode: 'insensitive' } },
            ],
          }
        : undefined,
      include: {
        assignedRider: {
          include: { user: { select: { firstName: true, lastName: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const v = await this.prisma.vehicle.findUnique({
      where: { id },
      include: {
        assignedRider: { include: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
    if (!v) throw new NotFoundException(`Vehicle ${id} not found`);
    return v;
  }

  create(dto: {
    plateNumber: string;
    make: string;
    model: string;
    year: number;
    type: string;
    assignedRiderId?: string;
    insuranceExpiry?: string;
    inspectionExpiry?: string;
    odometerKm?: number;
    notes?: string;
  }) {
    const { assignedRiderId, insuranceExpiry, inspectionExpiry, year, odometerKm, ...rest } = dto;
    return this.prisma.vehicle.create({
      data: {
        ...rest,
        year: Number(year),
        odometerKm: odometerKm ? Number(odometerKm) : 0,
        ...(assignedRiderId ? { assignedRider: { connect: { id: assignedRiderId } } } : {}),
        insuranceExpiry: insuranceExpiry ? new Date(insuranceExpiry) : undefined,
        inspectionExpiry: inspectionExpiry ? new Date(inspectionExpiry) : undefined,
      },
    });
  }

  async update(
    id: string,
    dto: Partial<{
      plateNumber: string;
      make: string;
      model: string;
      year: number;
      type: string;
      status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';
      assignedRiderId: string | null;
      insuranceExpiry: string | null;
      inspectionExpiry: string | null;
      odometerKm: number;
      notes: string;
    }>,
  ) {
    await this.findOne(id);
    const {
      insuranceExpiry,
      inspectionExpiry,
      year,
      odometerKm,
      assignedRiderId,
      ...rest
    } = dto;
    return this.prisma.vehicle.update({
      where: { id },
      data: {
        ...rest,
        ...(assignedRiderId !== undefined && {
          assignedRider:
            assignedRiderId === null
              ? { disconnect: true }
              : { connect: { id: assignedRiderId } },
        }),
        ...(year !== undefined && { year: Number(year) }),
        ...(odometerKm !== undefined && { odometerKm: Number(odometerKm) }),
        ...(insuranceExpiry !== undefined && {
          insuranceExpiry: insuranceExpiry ? new Date(insuranceExpiry) : null,
        }),
        ...(inspectionExpiry !== undefined && {
          inspectionExpiry: inspectionExpiry ? new Date(inspectionExpiry) : null,
        }),
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.vehicle.delete({ where: { id } });
  }
}
