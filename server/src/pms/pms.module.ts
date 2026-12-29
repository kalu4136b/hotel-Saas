import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PmsService } from './pms.service';
import { PmsController } from './pms.controller';
import { PosModule } from '../pos/pos.module';
import {
  RoomType,
  Room,
  Guest,
  Reservation,
  ReservationRoom,
  GuestFolio,
  FolioItem,
  FolioPayment,
  AuditLog,
  Property,
} from '../entities';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoomType,
      Room,
      Guest,
      Reservation,
      GuestFolio,
      FolioItem,
      FolioPayment,
      AuditLog,
      Property,
    ]),
    PosModule,
  ],
  controllers: [PmsController],
  providers: [PmsService],
  exports: [PmsService],
})
export class PmsModule {}
