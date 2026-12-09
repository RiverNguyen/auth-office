import { Module } from '@nestjs/common';
import { TiptapConvertController } from './tiptap-convert.controller';
import { TiptapConvertService } from './tiptap-convert.service';
import { FsModule } from '../fs/fs.module';

@Module({
  imports: [FsModule],
  controllers: [TiptapConvertController],
  providers: [TiptapConvertService],
})
export class TiptapConvertModule {}
