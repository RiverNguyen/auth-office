import { Module } from '@nestjs/common';
import { TiptapConvertController } from './tiptap-convert.controller';
import { TiptapConvertService } from './tiptap-convert.service';

@Module({
  controllers: [TiptapConvertController],
  providers: [TiptapConvertService],
})
export class TiptapConvertModule {}
