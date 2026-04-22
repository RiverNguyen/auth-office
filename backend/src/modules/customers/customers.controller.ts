import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';

@ApiTags('customers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  async findAll(
    @Query() query: CustomerQueryDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.customersService.findAll(query, user);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.customersService.findOne(Number(id));
  }

  @Post()
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  async create(@Body() dto: CreateCustomerDto, @CurrentUser() user: JwtUser) {
    return this.customersService.create(dto, user);
  }

  @Put(':id')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  async update(@Param('id') id: string, @Body() dto: UpdateCustomerDto) {
    return this.customersService.update(Number(id), dto);
  }

  @Delete(':id')
  @Roles('ROLE_ADMIN')
  async remove(@Param('id') id: string) {
    return this.customersService.remove(Number(id));
  }
}
