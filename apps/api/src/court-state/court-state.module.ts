import { Global, Module } from '@nestjs/common';
import { PlaylistsModule } from '../playlists/playlists.module';
import { CourtStateService } from './court-state.service';

@Global()
@Module({
  imports: [PlaylistsModule],
  providers: [CourtStateService],
  exports: [CourtStateService],
})
export class CourtStateModule {}
