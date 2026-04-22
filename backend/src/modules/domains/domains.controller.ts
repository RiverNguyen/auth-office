import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { DomainsService } from './domains.service';
import { CreateDomainDto, UpdateDomainDto } from './dto/domain.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';

@Controller('domains')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DomainsController {
  constructor(private readonly domainsService: DomainsService) {}

  @Post()
  @Roles('ROLE_ADMIN')
  create(@CurrentUser() user: any, @Body() createDomainDto: CreateDomainDto) {
    return this.domainsService.create(user.branchId, createDomainDto);
  }

  @Get()
  findAll(
    @CurrentUser() user: any,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
  ) {
    return this.domainsService.findAll(user.branchId, { page, limit, search });
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.domainsService.findOne(id);
  }

  @Put(':id')
  @Roles('ROLE_ADMIN')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateDomainDto: UpdateDomainDto,
  ) {
    return this.domainsService.update(id, updateDomainDto);
  }

  @Delete(':id')
  @Roles('ROLE_ADMIN')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.domainsService.remove(id);
  }
}
