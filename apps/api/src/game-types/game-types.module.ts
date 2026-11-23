import { Module } from '@nestjs/common';
import { GameTypesController } from './game-types.controller';
import { GameTypesService } from './game-types.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [GameTypesController],
  providers: [GameTypesService],
  exports: [GameTypesService],
})
export class GameTypesModule {}
