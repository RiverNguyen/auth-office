import { containsIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: CustomerQueryDto, currentUser: JwtUser) {
    const { page = 1, limit = 20, search, status } = query;
    const skip = (page - 1) * limit;

    const where: any = { deletedAt: null };
    if (currentUser.branchId) {
      where.branchId = currentUser.branchId;
    }

    if (search) {
      where.OR = [
        { fullName: containsIns(search) },
        { email: containsIns(search) },
      ];
    }

    if (status) {
      where.status = status;
    }

    const [total, customers] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      message: 'Lấy danh sách khách hàng thành công',
      data: customers,
      metadata: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id, deletedAt: null },
    });
    if (!customer) throw new NotFoundException('Khách hàng không tồn tại');
    return { message: 'Lấy thông tin khách hàng thành công', data: customer };
  }

  async create(dto: CreateCustomerDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId) {
      throw new BadRequestException(
        'Quản trị viên toàn cục vui lòng chọn chi nhánh',
      );
    }

    const existing = await this.prisma.customer.findFirst({
      where: { email: dto.email, branchId, deletedAt: null },
    });
    if (existing) {
      throw new BadRequestException('Email khách hàng đã tồn tại');
    }

    const customer = await this.prisma.customer.create({
      data: {
        branchId,
        fullName: dto.fullName,
        email: dto.email,
        phone: dto.phone,
        address: dto.address,
        status: dto.status ?? 'active',
      },
    });

    return { message: 'Tạo khách hàng thành công', data: customer };
  }

  async update(id: number, dto: UpdateCustomerDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { id, deletedAt: null },
    });
    if (!customer) throw new NotFoundException('Khách hàng không tồn tại');

    if (dto.email && dto.email !== customer.email) {
      const existing = await this.prisma.customer.findFirst({
        where: {
          email: dto.email,
          branchId: customer.branchId,
          deletedAt: null,
          id: { not: id },
        },
      });
      if (existing)
        throw new BadRequestException('Email khách hàng đã tồn tại');
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        email: dto.email,
        phone: dto.phone,
        address: dto.address,
        status: dto.status,
      },
    });

    return { message: 'Cập nhật khách hàng thành công', data: updated };
  }

  async remove(id: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id, deletedAt: null },
    });
    if (!customer) throw new NotFoundException('Khách hàng không tồn tại');

    await this.prisma.customer.delete({ where: { id } });

    return { message: 'Xóa khách hàng thành công', data: null };
  }
}
