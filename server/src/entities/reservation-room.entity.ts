import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Tenant } from './tenant.entity';
import { Property } from './property.entity';
import { Reservation } from './reservation.entity';
import type { ReservationStatus } from './reservation.entity';
import { RoomType } from './room-type.entity';
import { Room } from './room.entity';

@Entity('reservation_rooms')
@Index(['tenantId', 'propertyId'])
@Index(['reservationId'])
export class ReservationRoom {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'varchar', length: 36 })
  tenantId: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;

  @Column({ name: 'property_id', type: 'varchar', length: 36 })
  propertyId: string;

  @ManyToOne(() => Property, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'property_id' })
  property: Property;

  @Column({ name: 'reservation_id', type: 'varchar', length: 36 })
  reservationId: string;

  @ManyToOne(() => Reservation, (res) => res.reservationRooms, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'reservation_id' })
  reservation: Reservation;

  @Column({ name: 'room_type_id', type: 'varchar', length: 36 })
  roomTypeId: string;

  @ManyToOne(() => RoomType, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'room_type_id' })
  roomType: RoomType;

  @Column({ name: 'room_id', type: 'varchar', length: 36, nullable: true })
  roomId: string | null;

  @ManyToOne(() => Room, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'room_id' })
  room: Room | null;

  @Column({
    type: 'enum',
    enum: ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'],
    default: 'CONFIRMED',
  })
  status: ReservationStatus;

  @Column({
    name: 'nightly_rate',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0.0,
  })
  nightlyRate: number;

  @Column({
    name: 'total_amount',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0.0,
  })
  totalAmount: number;

  @Column({ name: 'adults_count', type: 'int', default: 1 })
  adultsCount: number;

  @Column({ name: 'children_count', type: 'int', default: 0 })
  childrenCount: number;

  @Column({ name: 'checked_in_at', type: 'timestamp', nullable: true })
  checkedInAt: Date | null;

  @Column({ name: 'checked_out_at', type: 'timestamp', nullable: true })
  checkedOutAt: Date | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
