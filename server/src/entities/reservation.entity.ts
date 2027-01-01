import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { Tenant } from './tenant.entity';
import { Property } from './property.entity';
import { Guest } from './guest.entity';
import { RoomType } from './room-type.entity';
import { Room } from './room.entity';
import { ReservationRoom } from './reservation-room.entity';

export enum ReservationStatus {
  CONFIRMED = 'CONFIRMED',
  CHECKED_IN = 'CHECKED_IN',
  CHECKED_OUT = 'CHECKED_OUT',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
}

export enum StayType {
  OVERNIGHT = 'OVERNIGHT',
  SHORT_STAY = 'SHORT_STAY',
}

export enum CommissionStatus {
  NONE = 'NONE',
  PENDING = 'PENDING',
  PAID = 'PAID',
}

@Entity('reservations')
@Index(['tenantId', 'propertyId'])
@Index(['propertyId', 'reservationNumber'], { unique: true })
export class Reservation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id' })
  tenantId: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenant;

  @Column({ name: 'property_id' })
  propertyId: string;

  @ManyToOne(() => Property, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'property_id' })
  property: Property;

  @Column({ name: 'reservation_number', length: 50 })
  reservationNumber: string;

  @Column({ name: 'guest_id' })
  guestId: string;

  @ManyToOne(() => Guest, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'guest_id' })
  guest: Guest;

  @Column({ name: 'room_type_id' })
  roomTypeId: string;

  @ManyToOne(() => RoomType, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'room_type_id' })
  roomType: RoomType;

  @Column({ name: 'room_id', nullable: true })
  roomId: string;

  @ManyToOne(() => Room, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'room_id' })
  room: Room;

  @Column({ name: 'check_in_date', type: 'date' })
  checkInDate: string;

  @Column({ name: 'check_out_date', type: 'date' })
  checkOutDate: string;

  @Column({
    name: 'stay_type',
    type: 'enum',
    enum: StayType,
    default: StayType.OVERNIGHT,
  })
  stayType: StayType;

  @Column({ name: 'check_in_time', type: 'varchar', length: 10, nullable: true })
  checkInTime: string | null;

  @Column({ name: 'check_out_time', type: 'varchar', length: 10, nullable: true })
  checkOutTime: string | null;

  @Column({
    name: 'duration_hours',
    type: 'decimal',
    precision: 6,
    scale: 2,
    nullable: true,
  })
  durationHours: number | null;

  @Column({ name: 'nights_count', type: 'int', default: 1 })
  nightsCount: number;

  @Column({ name: 'adults_count', type: 'int', default: 1 })
  adultsCount: number;

  @Column({ name: 'children_count', type: 'int', default: 0 })
  childrenCount: number;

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

  @Column({
    name: 'deposit_paid',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0.0,
  })
  depositPaid: number;

  @Column({
    name: 'deposit_payment_method',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  depositPaymentMethod: string | null;

  @Column({
    type: 'enum',
    enum: ReservationStatus,
    default: ReservationStatus.CONFIRMED,
  })
  status: ReservationStatus;

  @Column({ name: 'booking_source', length: 50, default: 'DIRECT' })
  source: string;

  @Column({ name: 'special_requests', type: 'text', nullable: true })
  specialRequests: string;

  @Column({ name: 'additional_guest_ids', type: 'json', nullable: true })
  additionalGuestIds?: { idNumber: string; guestName?: string }[] | null;

  @Column({ name: 'has_commission', type: 'boolean', default: false })
  hasCommission: boolean;

  @Column({
    name: 'commission_amount',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0.0,
  })
  commissionAmount: number;

  @Column({
    name: 'commission_status',
    type: 'enum',
    enum: ['NONE', 'PENDING', 'PAID'],
    default: 'NONE',
  })
  commissionStatus: CommissionStatus;

  @Column({ name: 'commission_paid_at', type: 'timestamp', nullable: true })
  commissionPaidAt: Date | null;

  @Column({ name: 'commission_notes', type: 'text', nullable: true })
  commissionNotes: string | null;

  @OneToMany(() => ReservationRoom, (rr) => rr.reservation)
  reservationRooms: ReservationRoom[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
