import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import {
  RoomType,
  Room,
  RoomStatus,
  CleanlinessStatus,
  Guest,
  Reservation,
  ReservationRoom,
  ReservationStatus,
  StayType,
  CommissionStatus,
  GuestFolio,
  FolioStatus,
  FolioItem,
  FolioChargeType,
  FolioPayment,
  AuditLog,
  Property,
  User,
} from '../entities';
import { EventsGateway } from '../events/events.gateway';
import { TenantConnectionManager } from '../database/tenant-connection-manager.service';

@Injectable()
export class PmsService {
  constructor(
    private readonly tenantConn: TenantConnectionManager,
    private readonly eventsGateway: EventsGateway,
  ) {}

  private getPropertyDateStr(timezone?: string, date: Date = new Date()): string {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone || 'Asia/Colombo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date);
    } catch {
      return date.toISOString().split('T')[0];
    }
  }

  private formatFolioNumber(reservationNumber?: string, folioId?: string): string {
    if (reservationNumber) {
      const cleaned = reservationNumber.replace(/^BK-/i, '').trim();
      return `FOL-${cleaned}`;
    }
    return `FOL-${(folioId || '').slice(0, 8).toUpperCase()}`;
  }

  private formatCurrencyPrefix(currency?: string): string {
    const code = (currency || 'LKR').toUpperCase();
    if (code === 'LKR') return 'Rs.';
    if (code === 'USD') return '$';
    return code;
  }

  private normalizeTimeStr(value?: string | null): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(trimmed)) {
      throw new BadRequestException('Invalid time format. Expected HH:mm (24-hour)');
    }
    return trimmed;
  }

  private formatTime12h(time?: string | null): string {
    if (!time) return '';
    const match = /^(\d{2}):(\d{2})$/.exec(time.trim());
    if (!match) return time;
    const h = Number(match[1]);
    const m = match[2];
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${m} ${period}`;
  }

  private resolveStayScheduleAndPricing(params: {
    checkInDate: string;
    checkOutDate: string;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    customTotalAmount?: number | string | null;
    basePricePerNight: number;
    hourlyRate?: number | null;
  }): {
    stayType: StayType;
    checkInTime: string | null;
    checkOutTime: string | null;
    durationHours: number | null;
    nightsCount: number;
    nightlyRate: number;
    totalAmount: number;
  } {
    const start = new Date(`${params.checkInDate}T00:00:00Z`);
    const end = new Date(`${params.checkOutDate}T00:00:00Z`);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Invalid check-in or check-out date format');
    }
    if (end.getTime() < start.getTime()) {
      throw new BadRequestException('Check-out date must be strictly after check-in date');
    }

    const checkInTime = this.normalizeTimeStr(params.checkInTime);
    const checkOutTime = this.normalizeTimeStr(params.checkOutTime);

    const hasCustomTotal =
      params.customTotalAmount !== undefined &&
      params.customTotalAmount !== null &&
      String(params.customTotalAmount).trim() !== '';
    let parsedCustomTotal: number | null = null;
    if (hasCustomTotal) {
      const num = Number(params.customTotalAmount);
      if (isNaN(num) || num < 0) {
        throw new BadRequestException('Custom lodging rate must be a non-negative number');
      }
      parsedCustomTotal = Number(num.toFixed(2));
    }

    const baseNightly = Number(params.basePricePerNight || 0);
    const baseHourly =
      params.hourlyRate !== undefined &&
      params.hourlyRate !== null &&
      Number(params.hourlyRate) > 0
        ? Number(params.hourlyRate)
        : null;

    // Same-day Short Stay (time-based)
    if (end.getTime() === start.getTime()) {
      if (!checkInTime || !checkOutTime) {
        throw new BadRequestException(
          'Check-in time and check-out time are required for same-day short stays',
        );
      }
      const startDt = new Date(`${params.checkInDate}T${checkInTime}:00Z`);
      const endDt = new Date(`${params.checkOutDate}T${checkOutTime}:00Z`);
      if (endDt.getTime() <= startDt.getTime()) {
        throw new BadRequestException(
          'Check-out time must be strictly after check-in time for same-day stays',
        );
      }
      const durationHours = Number(
        ((endDt.getTime() - startDt.getTime()) / (1000 * 60 * 60)).toFixed(2),
      );

      let totalAmount: number;
      let rateUnit: number;
      if (parsedCustomTotal !== null) {
        totalAmount = parsedCustomTotal;
        rateUnit =
          durationHours > 0
            ? Number((totalAmount / durationHours).toFixed(2))
            : totalAmount;
      } else if (baseHourly !== null) {
        rateUnit = baseHourly;
        totalAmount = Number((durationHours * baseHourly).toFixed(2));
      } else {
        rateUnit = baseNightly;
        totalAmount = Number(baseNightly.toFixed(2));
      }

      return {
        stayType: StayType.SHORT_STAY,
        checkInTime,
        checkOutTime,
        durationHours,
        nightsCount: 0,
        nightlyRate: rateUnit,
        totalAmount,
      };
    }

    // Overnight / Multi-day Stay
    const nightsCount = Math.max(
      1,
      Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
    );
    let durationHours: number | null = null;
    if (checkInTime && checkOutTime) {
      const startDt = new Date(`${params.checkInDate}T${checkInTime}:00Z`);
      const endDt = new Date(`${params.checkOutDate}T${checkOutTime}:00Z`);
      if (!isNaN(startDt.getTime()) && !isNaN(endDt.getTime()) && endDt.getTime() > startDt.getTime()) {
        durationHours = Number(
          ((endDt.getTime() - startDt.getTime()) / (1000 * 60 * 60)).toFixed(2),
        );
      }
    }

    let totalAmount: number;
    let nightlyRate: number;
    if (parsedCustomTotal !== null) {
      totalAmount = parsedCustomTotal;
      nightlyRate = Number((totalAmount / nightsCount).toFixed(2));
    } else {
      nightlyRate = baseNightly;
      totalAmount = Number((nightsCount * baseNightly).toFixed(2));
    }

    return {
      stayType: StayType.OVERNIGHT,
      checkInTime,
      checkOutTime,
      durationHours,
      nightsCount,
      nightlyRate,
      totalAmount,
    };
  }

  private computeLodgingBreakdown(
    lodgingAmount: number,
    prop?: Pick<Property, 'defaultTaxRate' | 'serviceChargeRate' | 'currency'> | null,
  ) {
    const taxRate = Number(prop?.defaultTaxRate ?? 10);
    const serviceChargeRate = Number(prop?.serviceChargeRate ?? 0);
    const taxAmount = Number(((lodgingAmount * taxRate) / 100).toFixed(2));
    const serviceChargeAmount = Number(((lodgingAmount * serviceChargeRate) / 100).toFixed(2));
    const totalCharges = Number((lodgingAmount + taxAmount + serviceChargeAmount).toFixed(2));
    const currencyPrefix = this.formatCurrencyPrefix(prop?.currency);
    return { taxRate, serviceChargeRate, taxAmount, serviceChargeAmount, totalCharges, currencyPrefix };
  }

  private validatePositiveAmount(rawAmount: unknown, label = 'Amount'): number {
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException(`${label} must be a positive number`);
    }
    return Number(amount.toFixed(2));
  }

  private syncFolioTotals(folio: GuestFolio) {
    folio.balanceDue = Number(
      (Number(folio.totalCharges) - Number(folio.totalPayments)).toFixed(2),
    );
    folio.status =
      folio.balanceDue <= 0.05 && folio.balanceDue >= -0.05
        ? FolioStatus.SETTLED
        : FolioStatus.OPEN;
  }

  private async getLockedFolioAndCheckEditable(
    manager: EntityManager,
    tenantId: string,
    propertyId: string,
    reservationId: string,
    allowCheckedOut = false,
  ): Promise<{ folio: GuestFolio; reservation: Reservation | null }> {
    const folioRepo = manager.getRepository(GuestFolio);
    const folio = await folioRepo.findOne({
      where: { reservationId, tenantId, propertyId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!folio) throw new NotFoundException('Guest folio not found');

    const reservation = await manager.getRepository(Reservation).findOne({
      where: { id: reservationId, tenantId, propertyId },
    });
    if (
      !allowCheckedOut &&
      reservation &&
      (reservation.status === ReservationStatus.CHECKED_OUT ||
        reservation.status === ReservationStatus.CANCELLED ||
        reservation.status === ReservationStatus.NO_SHOW)
    ) {
      throw new BadRequestException(
        `Cannot modify folio for a reservation in ${reservation.status} status`,
      );
    }
    return { folio, reservation };
  }

  private async openFolioForReservation(
    manager: EntityManager,
    tenantId: string,
    propertyId: string,
    reservation: Reservation,
    room: Room,
    prop?: Property | null,
    reservationRooms?: Array<{
      room?: Room | null;
      roomType?: RoomType | null;
      nightlyRate: number;
      totalAmount: number;
    }>,
  ): Promise<GuestFolio> {
    const folioRepo = manager.getRepository(GuestFolio);
    let folio = await folioRepo.findOne({
      where: { reservationId: reservation.id, tenantId, propertyId },
    });
    if (folio) return folio;

    const lodgingAmount = Number(reservation.totalAmount);
    const {
      taxRate,
      serviceChargeRate,
      taxAmount,
      serviceChargeAmount,
      totalCharges,
      currencyPrefix,
    } = this.computeLodgingBreakdown(lodgingAmount, prop);
    const totalPayments = Number(reservation.depositPaid || 0);
    const balanceDue = Number((totalCharges - totalPayments).toFixed(2));

    folio = folioRepo.create({
      tenantId,
      propertyId,
      reservationId: reservation.id,
      guestId: reservation.guestId,
      roomId: room.id,
      totalCharges,
      totalPayments,
      balanceDue,
      status:
        balanceDue <= 0.05 && balanceDue >= -0.05 ? FolioStatus.SETTLED : FolioStatus.OPEN,
    });
    folio = await folioRepo.save(folio);

    const itemRepo = manager.getRepository(FolioItem);
    const isShortStay = reservation.stayType === StayType.SHORT_STAY;
    const stayTimeLabel =
      reservation.checkInTime && reservation.checkOutTime
        ? ` · ${this.formatTime12h(reservation.checkInTime)}–${this.formatTime12h(
            reservation.checkOutTime,
          )}`
        : '';

    const activeSlots =
      Array.isArray(reservationRooms) && reservationRooms.length > 1
        ? reservationRooms
        : null;

    if (activeSlots) {
      for (let i = 0; i < activeSlots.length; i++) {
        const slot = activeSlots[i];
        const roomLabel = slot.room?.roomNumber
          ? `Room #${slot.room.roomNumber}`
          : `Room ${i + 1}`;
        const tierLabel = slot.roomType?.name ? ` (${slot.roomType.name})` : '';
        const slotDesc = isShortStay
          ? `${roomLabel}${tierLabel} — Short Stay (${Number(
              reservation.durationHours || 0,
            )} hrs${stayTimeLabel})`
          : `${roomLabel}${tierLabel} — ${reservation.nightsCount} ${
              reservation.nightsCount === 1 ? 'Night' : 'Nights'
            } @ ${currencyPrefix} ${Number(slot.nightlyRate).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}/night${stayTimeLabel}`;
        await itemRepo.save({
          folioId: folio.id,
          chargeType: FolioChargeType.ROOM_CHARGE,
          description: slotDesc.slice(0, 255),
          amount: Number(slot.totalAmount),
          referenceId: reservation.reservationNumber,
        });
      }
    } else {
      const lodgingDescription = isShortStay
        ? `Short Stay Lodging (${Number(reservation.durationHours || 0)} hrs${stayTimeLabel})`
        : `Lodging (${reservation.nightsCount} ${
            reservation.nightsCount === 1 ? 'Night' : 'Nights'
          } @ ${currencyPrefix} ${Number(reservation.nightlyRate).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}/night${stayTimeLabel})`;

      await itemRepo.save({
        folioId: folio.id,
        chargeType: FolioChargeType.ROOM_CHARGE,
        description: lodgingDescription,
        amount: lodgingAmount,
        referenceId: reservation.reservationNumber,
      });
    }

    if (taxAmount > 0) {
      await itemRepo.save({
        folioId: folio.id,
        chargeType: FolioChargeType.TAX,
        description: `Lodging Tax (${taxRate.toFixed(taxRate % 1 === 0 ? 0 : 2)}%)`,
        amount: taxAmount,
        referenceId: reservation.reservationNumber,
      });
    }

    if (serviceChargeAmount > 0) {
      await itemRepo.save({
        folioId: folio.id,
        chargeType: FolioChargeType.OTHER,
        description: `Service Charge (${serviceChargeRate.toFixed(
          serviceChargeRate % 1 === 0 ? 0 : 2,
        )}%)`,
        amount: serviceChargeAmount,
        referenceId: `SVC-${reservation.reservationNumber}`,
      });
    }

    if (totalPayments > 0) {
      await manager.getRepository(FolioPayment).save({
        folioId: folio.id,
        paymentMethod: reservation.depositPaymentMethod || 'DEPOSIT',
        amount: totalPayments,
        receiptNumber: `DEP-${reservation.reservationNumber}`,
      });
    }

    return folio;
  }

  // ==========================================
  // 1. ROOM TYPES
  // ==========================================
  async getRoomTypes(rawTenantId: string, rawPropertyId: string) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    return ds.getRepository(RoomType).find({
      where: { tenantId, propertyId, isActive: true },
      order: { basePricePerNight: 'ASC' },
    });
  }

  async createRoomType(
    rawTenantId: string,
    rawPropertyId: string,
    dto: {
      name: string;
      code?: string;
      basePricePerNight: number;
      hourlyRate?: number | null;
      maxOccupancy?: number;
      bedType?: string;
      amenities?: string;
      description?: string;
    },
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const repo = ds.getRepository(RoomType);
    const parsedHourly =
      dto.hourlyRate !== undefined &&
      dto.hourlyRate !== null &&
      String(dto.hourlyRate).trim() !== '' &&
      Number(dto.hourlyRate) > 0
        ? Number(Number(dto.hourlyRate).toFixed(2))
        : null;
    const roomType = repo.create({
      tenantId,
      propertyId,
      name: dto.name.trim(),
      code: dto.code?.toUpperCase().trim() || dto.name.slice(0, 4).toUpperCase(),
      basePricePerNight: Number(dto.basePricePerNight) || 100,
      hourlyRate: parsedHourly,
      maxOccupancy: Number(dto.maxOccupancy) || 2,
      bedType: dto.bedType || 'King Bed',
      amenities: dto.amenities || 'WiFi, AC, TV, Mini-bar',
      description: dto.description || '',
    });
    return repo.save(roomType);
  }

  async updateRoomType(
    rawTenantId: string,
    rawPropertyId: string,
    roomTypeId: string,
    dto: {
      name?: string;
      code?: string;
      basePricePerNight?: number;
      hourlyRate?: number | null;
      maxOccupancy?: number;
      bedType?: string;
      amenities?: string;
      description?: string;
    },
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const repo = ds.getRepository(RoomType);
    const roomType = await repo.findOne({
      where: { id: roomTypeId, tenantId, propertyId },
    });
    if (!roomType) throw new NotFoundException('Room type not found');

    if (dto.name !== undefined && dto.name.trim()) roomType.name = dto.name.trim();
    if (dto.code !== undefined) roomType.code = dto.code.toUpperCase().trim();
    if (dto.basePricePerNight !== undefined) {
      roomType.basePricePerNight = Number(dto.basePricePerNight) || 0;
    }
    if (dto.hourlyRate !== undefined) {
      roomType.hourlyRate =
        dto.hourlyRate !== null &&
        String(dto.hourlyRate).trim() !== '' &&
        Number(dto.hourlyRate) > 0
          ? Number(Number(dto.hourlyRate).toFixed(2))
          : null;
    }
    if (dto.maxOccupancy !== undefined) {
      roomType.maxOccupancy = Math.max(1, Number(dto.maxOccupancy) || 1);
    }
    if (dto.bedType !== undefined) roomType.bedType = dto.bedType;
    if (dto.amenities !== undefined) roomType.amenities = dto.amenities;
    if (dto.description !== undefined) roomType.description = dto.description;

    return repo.save(roomType);
  }

  // ==========================================
  // 2. ROOMS
  // ==========================================
  async getRooms(rawTenantId: string, rawPropertyId: string) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    return ds.getRepository(Room).find({
      where: { tenantId, propertyId },
      relations: { roomType: true },
      order: { floor: 'ASC', roomNumber: 'ASC' },
    });
  }

  async createRoom(
    rawTenantId: string,
    rawPropertyId: string,
    dto: {
      roomTypeId: string;
      roomNumber: string;
      floor?: number;
      notes?: string;
    },
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const roomType = await ds.getRepository(RoomType).findOne({
      where: { id: dto.roomTypeId, tenantId, propertyId },
    });
    if (!roomType) {
      throw new NotFoundException('Selected room type not found on this property');
    }

    const roomRepo = ds.getRepository(Room);
    const existing = await roomRepo.findOne({
      where: { tenantId, propertyId, roomNumber: dto.roomNumber.trim() },
    });
    if (existing) {
      throw new ConflictException(`Room ${dto.roomNumber} already exists on this property`);
    }

    const room = roomRepo.create({
      tenantId,
      propertyId,
      roomTypeId: dto.roomTypeId,
      roomNumber: dto.roomNumber.trim(),
      floor: Number(dto.floor) || 1,
      status: RoomStatus.AVAILABLE,
      cleanlinessStatus: CleanlinessStatus.CLEAN,
      notes: dto.notes || undefined,
    });
    return roomRepo.save(room);
  }

  async updateCleanliness(
    rawTenantId: string,
    rawPropertyId: string,
    roomId: string,
    status: CleanlinessStatus,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const roomRepo = ds.getRepository(Room);
    const room = await roomRepo.findOne({ where: { id: roomId, tenantId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    room.cleanlinessStatus = status;
    const saved = await roomRepo.save(room);
    try {
      this.eventsGateway.notifyRoomStatusUpdate(propertyId, saved);
    } catch (err) {
      console.error('Failed to emit room cleanliness update:', err);
    }
    return saved;
  }

  async bulkUpdateCleanliness(
    rawTenantId: string,
    rawPropertyId: string,
    roomIds: string[],
    status: CleanlinessStatus,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    if (!roomIds || roomIds.length === 0) return [];

    const roomRepo = ds.getRepository(Room);
    const rooms = await roomRepo.find({
      where: {
        id: In(roomIds),
        tenantId,
        propertyId,
      },
      relations: { roomType: true },
    });

    for (const room of rooms) {
      room.cleanlinessStatus = status;
      await roomRepo.save(room);
      try {
        this.eventsGateway.notifyRoomStatusUpdate(propertyId, room);
      } catch {
        // Continue
      }
    }
    return rooms;
  }

  async updateRoomNotes(
    rawTenantId: string,
    rawPropertyId: string,
    roomId: string,
    notes: string,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const roomRepo = ds.getRepository(Room);
    const room = await roomRepo.findOne({
      where: { id: roomId, tenantId, propertyId },
      relations: { roomType: true },
    });
    if (!room) throw new NotFoundException('Room not found');

    room.notes = notes;
    const saved = await roomRepo.save(room);
    try {
      this.eventsGateway.notifyRoomStatusUpdate(propertyId, saved);
    } catch (err) {
      console.error('Failed to emit room notes update:', err);
    }
    return saved;
  }

  async updateOccupancyStatus(
    rawTenantId: string,
    rawPropertyId: string,
    roomId: string,
    status: RoomStatus,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const roomRepo = ds.getRepository(Room);
    const room = await roomRepo.findOne({ where: { id: roomId, tenantId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    room.status = status;
    const saved = await roomRepo.save(room);
    try {
      this.eventsGateway.notifyRoomStatusUpdate(propertyId, saved);
    } catch (err) {
      console.error('Failed to emit room occupancy update:', err);
    }
    return saved;
  }

  // ==========================================
  // 3. GUESTS
  // ==========================================
  async getGuests(rawTenantId: string, rawPropertyId: string) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    return ds.getRepository(Guest).find({
      where: { tenantId, propertyId },
      order: { fullName: 'ASC' },
      take: 100,
    });
  }

  async createGuest(
    rawTenantId: string,
    rawPropertyId: string,
    dto: {
      fullName: string;
      email?: string;
      phone?: string;
      homeAddress?: string;
      passportOrId?: string;
      nationality?: string;
      vipLevel?: string;
      notes?: string;
    },
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const repo = ds.getRepository(Guest);
    const guest = repo.create({
      tenantId,
      propertyId,
      fullName: dto.fullName.trim(),
      email: dto.email?.trim() || undefined,
      phone: dto.phone?.trim() || undefined,
      homeAddress: dto.homeAddress?.trim() || undefined,
      passportOrId: dto.passportOrId?.trim() || undefined,
      nationality: dto.nationality?.trim() || undefined,
      vipLevel: dto.vipLevel || 'STANDARD',
      notes: dto.notes || undefined,
    });
    return repo.save(guest);
  }

  // ==========================================
  // 4. RESERVATIONS
  // ==========================================
  async getReservations(
    rawTenantId: string,
    rawPropertyId: string,
    status?: string,
    search?: string,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const qb = ds
      .getRepository(Reservation)
      .createQueryBuilder('res')
      .leftJoinAndSelect('res.guest', 'guest')
      .leftJoinAndSelect('res.roomType', 'roomType')
      .leftJoinAndSelect('res.room', 'room')
      .leftJoinAndSelect('res.reservationRooms', 'resRooms')
      .leftJoinAndSelect('resRooms.room', 'resRoomPhysical')
      .leftJoinAndSelect('resRooms.roomType', 'resRoomType')
      .where('res.tenantId = :tenantId', { tenantId })
      .andWhere('res.propertyId = :propertyId', { propertyId });

    if (status) {
      qb.andWhere('res.status = :status', { status });
    }

    if (search) {
      qb.andWhere(
        '(res.reservationNumber LIKE :q OR guest.fullName LIKE :q OR guest.email LIKE :q OR room.roomNumber LIKE :q OR resRoomPhysical.roomNumber LIKE :q)',
        { q: `%${search}%` },
      );
    }

    qb.orderBy('res.createdAt', 'DESC');
    return qb.getMany();
  }

  private resolveSimplifiedGuestPayload(
    modules: string[] | undefined,
    dto: {
      passportOrId?: string;
      nationality?: string;
      adultsCount?: number;
      childrenCount?: number;
      totalGuests?: number;
      additionalGuestIds?: { idNumber: string; guestName?: string }[];
    },
  ): {
    isSimplified: boolean;
    adultsCount: number;
    childrenCount: number;
    passportOrId?: string;
    nationality?: string;
    additionalGuestIds: { idNumber: string; guestName?: string }[] | null;
  } {
    const isSimplified =
      Array.isArray(modules) && modules.includes('pms_simplified_guest_ids');

    if (!isSimplified) {
      return {
        isSimplified: false,
        adultsCount: Math.max(1, Number(dto.adultsCount) || 1),
        childrenCount: Math.max(0, Number(dto.childrenCount) || 0),
        passportOrId: dto.passportOrId?.trim() || undefined,
        nationality: dto.nationality?.trim() || undefined,
        additionalGuestIds: null,
      };
    }

    const primaryId = dto.passportOrId?.trim() || '';
    if (!primaryId) {
      throw new BadRequestException(
        'Primary guest NIC or Passport number is required',
      );
    }

    const rawTotal = dto.totalGuests ?? dto.adultsCount ?? 1;
    const totalGuests = Math.max(1, Math.floor(Number(rawTotal) || 1));

    const cleanedExtras: { idNumber: string; guestName?: string }[] = Array.isArray(
      dto.additionalGuestIds,
    )
      ? dto.additionalGuestIds
          .map((item) => ({
            idNumber: String(item?.idNumber || '').trim(),
            guestName: item?.guestName ? String(item.guestName).trim() : undefined,
          }))
          .filter((item) => item.idNumber.length > 0)
      : [];

    if (1 + cleanedExtras.length > totalGuests) {
      throw new BadRequestException(
        `You can record at most ${totalGuests} NIC/Passport ${totalGuests === 1 ? 'entry' : 'entries'} for ${totalGuests} ${totalGuests === 1 ? 'guest' : 'guests'}`,
      );
    }

    return {
      isSimplified: true,
      adultsCount: totalGuests,
      childrenCount: 0,
      passportOrId: primaryId,
      nationality: undefined,
      additionalGuestIds: cleanedExtras.length > 0 ? cleanedExtras : null,
    };
  }

  private resolveCommissionPayload(
    modules: string[] | undefined,
    dto: {
      hasCommission?: boolean;
      commissionAmount?: number | string | null;
      commissionPaidNow?: boolean;
      commissionNotes?: string;
    },
  ): {
    hasCommission: boolean;
    commissionAmount: number;
    commissionStatus: CommissionStatus;
    commissionPaidAt: Date | null;
    commissionNotes: string | null;
  } {
    const isEnabled =
      Array.isArray(modules) && modules.includes('pms_referral_commissions');

    if (!isEnabled || !dto.hasCommission) {
      return {
        hasCommission: false,
        commissionAmount: 0,
        commissionStatus: CommissionStatus.NONE,
        commissionPaidAt: null,
        commissionNotes: null,
      };
    }

    const rawAmount =
      dto.commissionAmount !== undefined &&
      dto.commissionAmount !== null &&
      String(dto.commissionAmount).trim() !== ''
        ? Number(dto.commissionAmount)
        : 500;

    if (isNaN(rawAmount) || rawAmount < 0) {
      throw new BadRequestException('Commission amount must be a non-negative number');
    }

    const paidNow = Boolean(dto.commissionPaidNow);
    return {
      hasCommission: true,
      commissionAmount: Number(rawAmount.toFixed(2)),
      commissionStatus: paidNow ? CommissionStatus.PAID : CommissionStatus.PENDING,
      commissionPaidAt: paidNow ? new Date() : null,
      commissionNotes: dto.commissionNotes?.trim() || null,
    };
  }

  async createReservation(
    rawTenantId: string,
    rawPropertyId: string,
    dto: {
      guestName: string;
      guestEmail?: string;
      guestPhone?: string;
      guestHomeAddress?: string;
      homeAddress?: string;
      passportOrId?: string;
      nationality?: string;
      roomTypeId?: string;
      roomId?: string;
      rooms?: Array<{
        roomTypeId: string;
        roomId?: string;
        customTotalAmount?: number | string | null;
        adultsCount?: number;
        childrenCount?: number;
        notes?: string;
      }>;
      checkInDate: string;
      checkOutDate: string;
      checkInTime?: string;
      checkOutTime?: string;
      customTotalAmount?: number | string | null;
      adultsCount?: number;
      childrenCount?: number;
      totalGuests?: number;
      additionalGuestIds?: { idNumber: string; guestName?: string }[];
      depositPaid?: number;
      depositPaymentMethod?: string;
      source?: string;
      specialRequests?: string;
      hasCommission?: boolean;
      commissionAmount?: number | string | null;
      commissionPaidNow?: boolean;
      commissionNotes?: string;
    },
    userId: string,
  ) {
    const { ds, tenantId, propertyId, context } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const guestConfig = this.resolveSimplifiedGuestPayload(context.modules, dto);
    const commissionConfig = this.resolveCommissionPayload(context.modules, dto);
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. Resolve or create Guest
      const resolvedAddress = (dto.guestHomeAddress ?? dto.homeAddress)?.trim() || undefined;
      let guest = await queryRunner.manager.getRepository(Guest).findOne({
        where: {
          tenantId,
          propertyId,
          fullName: dto.guestName.trim(),
        },
      });

      if (!guest) {
        guest = queryRunner.manager.getRepository(Guest).create({
          tenantId,
          propertyId,
          fullName: dto.guestName.trim(),
          email: dto.guestEmail?.trim() || undefined,
          phone: dto.guestPhone?.trim() || undefined,
          homeAddress: resolvedAddress,
          passportOrId: guestConfig.passportOrId,
          nationality: guestConfig.nationality,
        });
        guest = await queryRunner.manager.getRepository(Guest).save(guest);
      } else {
        let guestDirty = false;
        if (guestConfig.passportOrId && !guest.passportOrId) {
          guest.passportOrId = guestConfig.passportOrId;
          guestDirty = true;
        }
        if (resolvedAddress) {
          guest.homeAddress = resolvedAddress;
          guestDirty = true;
        }
        if (guestDirty) {
          guest = await queryRunner.manager.getRepository(Guest).save(guest);
        }
      }

      // 2. Build Room Slots (supports single or multi-room family/group booking)
      const requestedSlots =
        Array.isArray(dto.rooms) && dto.rooms.length > 0
          ? dto.rooms
          : [
              {
                roomTypeId: dto.roomTypeId || '',
                roomId: dto.roomId,
                customTotalAmount: dto.customTotalAmount,
                adultsCount: guestConfig.adultsCount,
                childrenCount: guestConfig.childrenCount,
              },
            ];

      if (requestedSlots.length === 0) {
        throw new BadRequestException('At least one room must be selected');
      }

      const assignedRoomIds = new Set<string>();
      const preparedSlots: Array<{
        roomType: RoomType;
        roomId: string | null;
        schedule: ReturnType<PmsService['resolveStayScheduleAndPricing']>;
        adultsCount: number;
        childrenCount: number;
        notes: string | null;
      }> = [];

      for (const slot of requestedSlots) {
        if (!slot.roomTypeId) {
          throw new BadRequestException('Room type is required for every room in the booking');
        }
        const roomType = await queryRunner.manager.getRepository(RoomType).findOne({
          where: { id: slot.roomTypeId, tenantId, propertyId },
        });
        if (!roomType) throw new NotFoundException('Selected room type not found');

        let assignedRoomId: string | null = null;
        if (slot.roomId) {
          if (assignedRoomIds.has(slot.roomId)) {
            throw new BadRequestException(
              'The same physical room cannot be selected more than once in a booking',
            );
          }
          const assignedRoom = await queryRunner.manager.getRepository(Room).findOne({
            where: { id: slot.roomId, tenantId, propertyId },
          });
          if (!assignedRoom) {
            throw new NotFoundException('Selected room not found on this property');
          }
          assignedRoomIds.add(assignedRoom.id);
          assignedRoomId = assignedRoom.id;
        }

        const slotCustomAmount =
          slot.customTotalAmount !== undefined
            ? slot.customTotalAmount
            : requestedSlots.length === 1
            ? dto.customTotalAmount
            : undefined;

        const schedule = this.resolveStayScheduleAndPricing({
          checkInDate: dto.checkInDate,
          checkOutDate: dto.checkOutDate,
          checkInTime: dto.checkInTime,
          checkOutTime: dto.checkOutTime,
          customTotalAmount: slotCustomAmount,
          basePricePerNight: Number(roomType.basePricePerNight),
          hourlyRate: roomType.hourlyRate,
        });

        preparedSlots.push({
          roomType,
          roomId: assignedRoomId,
          schedule,
          adultsCount: Math.max(1, Number(slot.adultsCount) || 1),
          childrenCount: Math.max(0, Number(slot.childrenCount) || 0),
          notes: slot.notes?.trim() || null,
        });
      }

      const primarySlot = preparedSlots[0];
      const combinedTotalAmount = Number(
        preparedSlots
          .reduce((sum, s) => sum + Number(s.schedule.totalAmount), 0)
          .toFixed(2),
      );
      const combinedNightlyRate = Number(
        preparedSlots
          .reduce((sum, s) => sum + Number(s.schedule.nightlyRate), 0)
          .toFixed(2),
      );

      // 4. Generate Reservation Number
      const count = await queryRunner.manager
        .getRepository(Reservation)
        .count({ where: { tenantId, propertyId } });
      const reservationNumber = `BK-${(9040 + count + 1).toString()}`;

      // 5. Create Reservation
      const reservation = queryRunner.manager.getRepository(Reservation).create({
        tenantId,
        propertyId,
        reservationNumber,
        guestId: guest.id,
        roomTypeId: primarySlot.roomType.id,
        roomId: primarySlot.roomId || undefined,
        checkInDate: dto.checkInDate,
        checkOutDate: dto.checkOutDate,
        stayType: primarySlot.schedule.stayType,
        checkInTime: primarySlot.schedule.checkInTime,
        checkOutTime: primarySlot.schedule.checkOutTime,
        durationHours: primarySlot.schedule.durationHours,
        nightsCount: primarySlot.schedule.nightsCount,
        adultsCount: guestConfig.adultsCount,
        childrenCount: guestConfig.childrenCount,
        nightlyRate: combinedNightlyRate,
        totalAmount: combinedTotalAmount,
        depositPaid: Number(dto.depositPaid) || 0,
        depositPaymentMethod:
          Number(dto.depositPaid) > 0
            ? (dto.depositPaymentMethod?.trim().toUpperCase() || 'CASH')
            : null,
        status: ReservationStatus.CONFIRMED,
        source: dto.source || 'DIRECT',
        specialRequests: dto.specialRequests || undefined,
        additionalGuestIds: guestConfig.additionalGuestIds,
        hasCommission: commissionConfig.hasCommission,
        commissionAmount: commissionConfig.commissionAmount,
        commissionStatus: commissionConfig.commissionStatus,
        commissionPaidAt: commissionConfig.commissionPaidAt,
        commissionNotes: commissionConfig.commissionNotes,
      });

      const savedReservation = await queryRunner.manager
        .getRepository(Reservation)
        .save(reservation);

      // 6. Save ReservationRoom rows for every room in the booking
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const savedResRooms: ReservationRoom[] = [];
      for (const slot of preparedSlots) {
        const rr = resRoomRepo.create({
          tenantId,
          propertyId,
          reservationId: savedReservation.id,
          roomTypeId: slot.roomType.id,
          roomId: slot.roomId,
          status: ReservationStatus.CONFIRMED,
          nightlyRate: slot.schedule.nightlyRate,
          totalAmount: slot.schedule.totalAmount,
          adultsCount: slot.adultsCount,
          childrenCount: slot.childrenCount,
          notes: slot.notes,
        });
        savedResRooms.push(await resRoomRepo.save(rr));
      }
      savedReservation.reservationRooms = savedResRooms;

      // Mark any pre-assigned physical rooms as RESERVED
      for (const assignedId of assignedRoomIds) {
        await queryRunner.manager
          .getRepository(Room)
          .update({ id: assignedId, tenantId, propertyId }, { status: RoomStatus.RESERVED });
      }

      // Log Audit
      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'RESERVATION_CREATED',
        entity: 'Reservation',
        entityId: savedReservation.id,
        details: JSON.stringify({
          reservationNumber,
          guest: guest.fullName,
          roomsCount: preparedSlots.length,
          stayType: primarySlot.schedule.stayType,
          checkInTime: primarySlot.schedule.checkInTime,
          checkOutTime: primarySlot.schedule.checkOutTime,
          totalAmount: combinedTotalAmount,
        }),
      });

      await queryRunner.commitTransaction();
      return savedReservation;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ==========================================
  // 5. CHECK-IN & WALK-IN
  // ==========================================
  async checkIn(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    roomId: string | undefined,
    userId: string,
    guestUpdates?: {
      passportOrId?: string;
      nationality?: string;
      phone?: string;
      email?: string;
      homeAddress?: string;
      specialRequests?: string;
      additionalGuestIds?: { idNumber: string; guestName?: string }[];
      reservationRoomId?: string;
      roomAssignments?: Array<{ reservationRoomId: string; roomId: string }>;
    },
  ) {
    const { ds, tenantId, propertyId, context } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const isSimplifiedGuestMode =
      Array.isArray(context.modules) &&
      context.modules.includes('pms_simplified_guest_ids');
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const resRepo = queryRunner.manager.getRepository(Reservation);
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const roomRepo = queryRunner.manager.getRepository(Room);

      const reservation = await resRepo.findOne({
        where: { id: reservationId, tenantId, propertyId },
        relations: {
          guest: true,
          roomType: true,
          reservationRooms: { room: true, roomType: true },
        },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');

      if (reservation.status === ReservationStatus.CHECKED_OUT) {
        throw new BadRequestException('Reservation has already been checked out');
      }
      if (reservation.status === ReservationStatus.CANCELLED) {
        throw new BadRequestException('Cannot check in a cancelled reservation');
      }
      if (reservation.status === ReservationStatus.NO_SHOW) {
        throw new BadRequestException('Cannot check in a NO_SHOW reservation');
      }

      const existingSlots = reservation.reservationRooms || [];
      const hasMultiRoomPending = existingSlots.some(
        (rr) => rr.status === ReservationStatus.CONFIRMED,
      );

      if (reservation.status === ReservationStatus.CHECKED_IN && !hasMultiRoomPending) {
        throw new BadRequestException('Guest is already checked in');
      }

      // Build assignments to check in
      let assignmentsToProcess: Array<{
        slot: ReservationRoom | null;
        targetRoomId: string;
      }> = [];

      if (
        Array.isArray(guestUpdates?.roomAssignments) &&
        guestUpdates.roomAssignments.length > 0
      ) {
        for (const a of guestUpdates.roomAssignments) {
          const slot = existingSlots.find((s) => s.id === a.reservationRoomId);
          if (!slot) {
            throw new NotFoundException('Selected reservation room slot not found');
          }
          if (slot.status !== ReservationStatus.CONFIRMED) continue;
          const resolvedRoomId = a.roomId || slot.roomId || '';
          if (!resolvedRoomId) {
            throw new BadRequestException(
              `A physical room must be assigned for ${slot.roomType?.name || 'each room'}`,
            );
          }
          assignmentsToProcess.push({ slot, targetRoomId: resolvedRoomId });
        }
        if (assignmentsToProcess.length === 0) {
          throw new BadRequestException('All selected rooms are already checked in');
        }
      } else if (guestUpdates?.reservationRoomId) {
        const slot = existingSlots.find((s) => s.id === guestUpdates.reservationRoomId);
        if (!slot) throw new NotFoundException('Reservation room slot not found');
        if (slot.status !== ReservationStatus.CONFIRMED) {
          throw new BadRequestException('This room is already checked in or closed');
        }
        const resolvedRoomId = roomId || slot.roomId || '';
        if (!resolvedRoomId) {
          throw new BadRequestException('A room must be assigned for check-in');
        }
        assignmentsToProcess.push({ slot, targetRoomId: resolvedRoomId });
      } else if (existingSlots.length > 0) {
        // Legacy single-call or default first pending room
        const pendingSlot =
          existingSlots.find((s) => s.status === ReservationStatus.CONFIRMED) ||
          existingSlots[0];
        const resolvedRoomId = roomId || pendingSlot.roomId || reservation.roomId || '';
        if (!resolvedRoomId) {
          throw new BadRequestException('A room must be assigned for check-in');
        }
        assignmentsToProcess.push({ slot: pendingSlot, targetRoomId: resolvedRoomId });
      } else {
        // Legacy reservation without reservation_rooms rows
        const targetRoomId = roomId || reservation.roomId || '';
        if (!targetRoomId) {
          throw new BadRequestException('A room must be assigned for check-in');
        }
        assignmentsToProcess.push({ slot: null, targetRoomId });
      }

      // Check for duplicate physical rooms in the batch
      const seenRoomIds = new Set<string>();
      const occupiedRooms: Room[] = [];

      for (const item of assignmentsToProcess) {
        if (seenRoomIds.has(item.targetRoomId)) {
          throw new BadRequestException(
            'Cannot assign the same physical room to multiple rooms in this check-in',
          );
        }
        seenRoomIds.add(item.targetRoomId);

        const room = await roomRepo.findOne({
          where: { id: item.targetRoomId, tenantId, propertyId },
        });
        if (!room) throw new NotFoundException('Assigned room not found');

        const alreadyOwned =
          (item.slot && item.slot.roomId === room.id) ||
          (!item.slot && reservation.roomId === room.id);

        if (room.status === RoomStatus.OCCUPIED && !alreadyOwned) {
          throw new BadRequestException(
            `Room ${room.roomNumber} is currently occupied by another guest`,
          );
        }
        if (room.status === RoomStatus.MAINTENANCE) {
          throw new BadRequestException(
            `Room ${room.roomNumber} is under maintenance and cannot be checked in`,
          );
        }
        if (room.status === RoomStatus.OUT_OF_SERVICE) {
          throw new BadRequestException(`Room ${room.roomNumber} is out of service`);
        }
        if (
          room.cleanlinessStatus === CleanlinessStatus.DIRTY ||
          room.cleanlinessStatus === CleanlinessStatus.IN_CLEANING
        ) {
          throw new BadRequestException(
            `Room ${room.roomNumber} is currently ${room.cleanlinessStatus}. Please inspect and mark CLEAN before checking in.`,
          );
        }

        // Release previously pre-assigned RESERVED room if reassigned
        const prevRoomId = item.slot ? item.slot.roomId : reservation.roomId;
        if (prevRoomId && prevRoomId !== room.id) {
          await roomRepo.update(
            { id: prevRoomId, tenantId, propertyId, status: RoomStatus.RESERVED },
            { status: RoomStatus.AVAILABLE },
          );
        }

        room.status = RoomStatus.OCCUPIED;
        const savedRoom = await roomRepo.save(room);
        occupiedRooms.push(savedRoom);

        if (item.slot) {
          item.slot.roomId = savedRoom.id;
          item.slot.room = savedRoom;
          item.slot.status = ReservationStatus.CHECKED_IN;
          item.slot.checkedInAt = new Date();
          await resRoomRepo.save(item.slot);
        }
      }

      // Update optional registration verification fields on Guest & Reservation
      if (isSimplifiedGuestMode) {
        const effectivePrimaryId =
          guestUpdates?.passportOrId?.trim() || reservation.guest?.passportOrId?.trim() || '';
        if (!effectivePrimaryId) {
          throw new BadRequestException(
            'Primary guest NIC or Passport number is required for check-in',
          );
        }
        if (guestUpdates?.additionalGuestIds !== undefined) {
          const totalGuests = Math.max(
            1,
            (Number(reservation.adultsCount) || 1) + (Number(reservation.childrenCount) || 0),
          );
          const cleanedExtras = Array.isArray(guestUpdates.additionalGuestIds)
            ? guestUpdates.additionalGuestIds
                .map((item) => ({
                  idNumber: String(item?.idNumber || '').trim(),
                  guestName: item?.guestName ? String(item.guestName).trim() : undefined,
                }))
                .filter((item) => item.idNumber.length > 0)
            : [];
          if (1 + cleanedExtras.length > totalGuests) {
            throw new BadRequestException(
              `You can record at most ${totalGuests} NIC/Passport ${totalGuests === 1 ? 'entry' : 'entries'} for ${totalGuests} ${totalGuests === 1 ? 'guest' : 'guests'}`,
            );
          }
          reservation.additionalGuestIds = cleanedExtras.length > 0 ? cleanedExtras : null;
        }
      }

      if (guestUpdates && reservation.guest) {
        const guest = reservation.guest;
        let guestDirty = false;
        if (guestUpdates.passportOrId !== undefined) {
          guest.passportOrId = guestUpdates.passportOrId.trim() || guest.passportOrId;
          guestDirty = true;
        }
        if (guestUpdates.nationality !== undefined) {
          guest.nationality = guestUpdates.nationality.trim() || guest.nationality;
          guestDirty = true;
        }
        if (guestUpdates.phone !== undefined) {
          guest.phone = guestUpdates.phone.trim() || guest.phone;
          guestDirty = true;
        }
        if (guestUpdates.email !== undefined) {
          guest.email = guestUpdates.email.trim() || guest.email;
          guestDirty = true;
        }
        if (guestUpdates.homeAddress !== undefined) {
          guest.homeAddress = guestUpdates.homeAddress.trim() || guest.homeAddress;
          guestDirty = true;
        }
        if (guestDirty) {
          await queryRunner.manager.getRepository(Guest).save(guest);
        }
        if (guestUpdates.specialRequests !== undefined) {
          reservation.specialRequests = guestUpdates.specialRequests.trim();
        }
      }

      // Update Reservation
      const primaryRoom = occupiedRooms[0];
      reservation.status = ReservationStatus.CHECKED_IN;
      if (!reservation.roomId || existingSlots.length <= 1) {
        reservation.roomId = primaryRoom.id;
      }
      await resRepo.save(reservation);

      const prop = await queryRunner.manager.getRepository(Property).findOne({
        where: { id: propertyId, tenantId },
      });

      const folio = await this.openFolioForReservation(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservation,
        primaryRoom,
        prop,
        existingSlots.length > 1 ? existingSlots : undefined,
      );

      // Log Audit
      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'GUEST_CHECKED_IN',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber: reservation.reservationNumber,
          rooms: occupiedRooms.map((r) => r.roomNumber),
          room: primaryRoom.roomNumber,
          guest: reservation.guest?.fullName,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        for (const r of occupiedRooms) {
          this.eventsGateway.notifyRoomStatusUpdate(propertyId, r);
        }
        if (folio) {
          this.eventsGateway.notifyFolioUpdate(propertyId, folio);
        }
      } catch (err) {
        console.error('Failed to dispatch websocket events on check-in:', err);
      }

      return { reservation, folio };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async walkInCheckIn(
    rawTenantId: string,
    rawPropertyId: string,
    dto: {
      guestName: string;
      guestEmail?: string;
      guestPhone?: string;
      guestHomeAddress?: string;
      homeAddress?: string;
      passportOrId?: string;
      nationality?: string;
      roomId?: string;
      rooms?: Array<{
        roomId: string;
        customTotalAmount?: number | string | null;
        adultsCount?: number;
        childrenCount?: number;
        notes?: string;
      }>;
      checkInDate?: string;
      checkOutDate: string;
      checkInTime?: string;
      checkOutTime?: string;
      customTotalAmount?: number | string | null;
      adultsCount?: number;
      childrenCount?: number;
      totalGuests?: number;
      additionalGuestIds?: { idNumber: string; guestName?: string }[];
      depositPaid?: number;
      depositPaymentMethod?: string;
      specialRequests?: string;
      hasCommission?: boolean;
      commissionAmount?: number | string | null;
      commissionPaidNow?: boolean;
      commissionNotes?: string;
    },
    userId: string,
  ) {
    if (!dto.guestName?.trim()) {
      throw new BadRequestException('Guest full name is required');
    }
    const requestedRooms =
      Array.isArray(dto.rooms) && dto.rooms.length > 0
        ? dto.rooms
        : dto.roomId
        ? [{ roomId: dto.roomId, customTotalAmount: dto.customTotalAmount }]
        : [];

    if (requestedRooms.length === 0) {
      throw new BadRequestException('At least one physical room must be selected for walk-in check-in');
    }

    const { ds, tenantId, propertyId, context } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const guestConfig = this.resolveSimplifiedGuestPayload(context.modules, dto);
    const commissionConfig = this.resolveCommissionPayload(context.modules, dto);
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const prop = await queryRunner.manager.getRepository(Property).findOne({
        where: { id: propertyId, tenantId },
      });
      const checkInDate = dto.checkInDate || this.getPropertyDateStr(prop?.timezone);

      const roomRepo = queryRunner.manager.getRepository(Room);
      const seenIds = new Set<string>();
      const preparedRooms: Array<{
        room: Room;
        schedule: ReturnType<PmsService['resolveStayScheduleAndPricing']>;
        adultsCount: number;
        childrenCount: number;
        notes: string | null;
      }> = [];

      for (const reqRoom of requestedRooms) {
        if (!reqRoom.roomId) {
          throw new BadRequestException('Every selected room slot must have a physical room');
        }
        if (seenIds.has(reqRoom.roomId)) {
          throw new BadRequestException(
            'The same physical room cannot be selected more than once',
          );
        }
        seenIds.add(reqRoom.roomId);

        const room = await roomRepo.findOne({
          where: { id: reqRoom.roomId, tenantId, propertyId },
          relations: { roomType: true },
        });
        if (!room) throw new NotFoundException('Selected room not found on this property');
        if (room.status !== RoomStatus.AVAILABLE) {
          throw new BadRequestException(`Room ${room.roomNumber} is currently ${room.status}`);
        }
        if (
          room.cleanlinessStatus === CleanlinessStatus.DIRTY ||
          room.cleanlinessStatus === CleanlinessStatus.IN_CLEANING
        ) {
          throw new BadRequestException(
            `Room ${room.roomNumber} is ${room.cleanlinessStatus}. Please mark CLEAN before check-in.`,
          );
        }

        const slotCustom =
          reqRoom.customTotalAmount !== undefined
            ? reqRoom.customTotalAmount
            : requestedRooms.length === 1
            ? dto.customTotalAmount
            : undefined;

        const schedule = this.resolveStayScheduleAndPricing({
          checkInDate,
          checkOutDate: dto.checkOutDate,
          checkInTime: dto.checkInTime,
          checkOutTime: dto.checkOutTime,
          customTotalAmount: slotCustom,
          basePricePerNight: Number(room.roomType?.basePricePerNight || 0),
          hourlyRate: room.roomType?.hourlyRate ?? null,
        });

        preparedRooms.push({
          room,
          schedule,
          adultsCount: Math.max(1, Number(reqRoom.adultsCount) || 1),
          childrenCount: Math.max(0, Number(reqRoom.childrenCount) || 0),
          notes: reqRoom.notes?.trim() || null,
        });
      }

      const resolvedAddress = (dto.guestHomeAddress ?? dto.homeAddress)?.trim() || undefined;
      const guestRepo = queryRunner.manager.getRepository(Guest);
      let guest = await guestRepo.findOne({
        where: { tenantId, propertyId, fullName: dto.guestName.trim() },
      });
      if (!guest) {
        guest = guestRepo.create({
          tenantId,
          propertyId,
          fullName: dto.guestName.trim(),
          email: dto.guestEmail?.trim() || undefined,
          phone: dto.guestPhone?.trim() || undefined,
          homeAddress: resolvedAddress,
          passportOrId: guestConfig.passportOrId,
          nationality: guestConfig.nationality,
        });
      } else {
        if (dto.guestEmail?.trim()) guest.email = dto.guestEmail.trim();
        if (dto.guestPhone?.trim()) guest.phone = dto.guestPhone.trim();
        if (resolvedAddress) guest.homeAddress = resolvedAddress;
        if (guestConfig.passportOrId) guest.passportOrId = guestConfig.passportOrId;
        if (!guestConfig.isSimplified && guestConfig.nationality) {
          guest.nationality = guestConfig.nationality;
        }
      }
      guest = await guestRepo.save(guest);

      const primaryEntry = preparedRooms[0];
      const combinedTotalAmount = Number(
        preparedRooms
          .reduce((sum, p) => sum + Number(p.schedule.totalAmount), 0)
          .toFixed(2),
      );
      const combinedNightlyRate = Number(
        preparedRooms
          .reduce((sum, p) => sum + Number(p.schedule.nightlyRate), 0)
          .toFixed(2),
      );
      const depositPaid = Math.max(0, Number(dto.depositPaid || 0));

      const resRepo = queryRunner.manager.getRepository(Reservation);
      const count = await resRepo.count({ where: { tenantId, propertyId } });
      const reservationNumber = `BK-${(9040 + count + 1).toString()}`;

      const reservation = await resRepo.save(
        resRepo.create({
          tenantId,
          propertyId,
          reservationNumber,
          guestId: guest.id,
          roomTypeId: primaryEntry.room.roomTypeId,
          roomId: primaryEntry.room.id,
          checkInDate,
          checkOutDate: dto.checkOutDate,
          stayType: primaryEntry.schedule.stayType,
          checkInTime: primaryEntry.schedule.checkInTime,
          checkOutTime: primaryEntry.schedule.checkOutTime,
          durationHours: primaryEntry.schedule.durationHours,
          nightsCount: primaryEntry.schedule.nightsCount,
          adultsCount: guestConfig.adultsCount,
          childrenCount: guestConfig.childrenCount,
          nightlyRate: combinedNightlyRate,
          totalAmount: combinedTotalAmount,
          depositPaid,
          depositPaymentMethod:
            depositPaid > 0
              ? (dto.depositPaymentMethod?.trim().toUpperCase() || 'CASH')
              : null,
          status: ReservationStatus.CHECKED_IN,
          source: 'WALK_IN',
          specialRequests: dto.specialRequests?.trim() || undefined,
          additionalGuestIds: guestConfig.additionalGuestIds,
          hasCommission: commissionConfig.hasCommission,
          commissionAmount: commissionConfig.commissionAmount,
          commissionStatus: commissionConfig.commissionStatus,
          commissionPaidAt: commissionConfig.commissionPaidAt,
          commissionNotes: commissionConfig.commissionNotes,
        }),
      );

      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const now = new Date();
      const savedResRooms: ReservationRoom[] = [];
      for (const entry of preparedRooms) {
        entry.room.status = RoomStatus.OCCUPIED;
        await roomRepo.save(entry.room);
        const rr = await resRoomRepo.save(
          resRoomRepo.create({
            tenantId,
            propertyId,
            reservationId: reservation.id,
            roomTypeId: entry.room.roomTypeId,
            roomId: entry.room.id,
            status: ReservationStatus.CHECKED_IN,
            nightlyRate: entry.schedule.nightlyRate,
            totalAmount: entry.schedule.totalAmount,
            adultsCount: entry.adultsCount,
            childrenCount: entry.childrenCount,
            checkedInAt: now,
            notes: entry.notes,
          }),
        );
        rr.room = entry.room;
        rr.roomType = entry.room.roomType;
        savedResRooms.push(rr);
      }
      reservation.reservationRooms = savedResRooms;

      const folio = await this.openFolioForReservation(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservation,
        primaryEntry.room,
        prop,
        savedResRooms.length > 1 ? savedResRooms : undefined,
      );

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'WALK_IN_CHECKED_IN',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber,
          rooms: preparedRooms.map((p) => p.room.roomNumber),
          room: primaryEntry.room.roomNumber,
          guest: guest.fullName,
          depositPaid,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        for (const entry of preparedRooms) {
          this.eventsGateway.notifyRoomStatusUpdate(propertyId, entry.room);
        }
        this.eventsGateway.notifyFolioUpdate(propertyId, folio);
      } catch (err) {
        console.error('Failed to dispatch websocket events on walk-in check-in:', err);
      }

      return { reservation, folio };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ==========================================
  // 5B. IN-STAY LIFECYCLE (ROOM MOVE, STAY DATES, CANCEL/NO-SHOW)
  // ==========================================
  async moveRoom(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: {
      targetRoomId: string;
      reservationRoomId?: string;
      reason?: string;
      adjustRate?: boolean;
    },
    userId: string,
  ) {
    if (!dto.targetRoomId) {
      throw new BadRequestException('Target room is required');
    }

    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const resRepo = queryRunner.manager.getRepository(Reservation);
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const reservation = await resRepo.findOne({
        where: { id: reservationId, tenantId, propertyId },
        relations: {
          guest: true,
          room: true,
          roomType: true,
          reservationRooms: { room: true, roomType: true },
        },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');
      if (reservation.status !== ReservationStatus.CHECKED_IN) {
        throw new BadRequestException('Room moves are only allowed for checked-in guests');
      }

      const slots = reservation.reservationRooms || [];
      let targetSlot: ReservationRoom | null = null;
      if (dto.reservationRoomId) {
        targetSlot = slots.find((s) => s.id === dto.reservationRoomId) || null;
        if (!targetSlot) {
          throw new NotFoundException('Selected reservation room not found');
        }
        if (targetSlot.status !== ReservationStatus.CHECKED_IN) {
          throw new BadRequestException('Only checked-in rooms can be moved');
        }
      } else if (slots.length > 0) {
        targetSlot =
          slots.find((s) => s.roomId === reservation.roomId && s.status === ReservationStatus.CHECKED_IN) ||
          slots.find((s) => s.status === ReservationStatus.CHECKED_IN) ||
          null;
      }

      const currentRoomId = targetSlot ? targetSlot.roomId : reservation.roomId;
      if (currentRoomId === dto.targetRoomId) {
        throw new BadRequestException('Guest is already assigned to this room');
      }

      const roomRepo = queryRunner.manager.getRepository(Room);
      const targetRoom = await roomRepo.findOne({
        where: { id: dto.targetRoomId, tenantId, propertyId },
        relations: { roomType: true },
      });
      if (!targetRoom) throw new NotFoundException('Target room not found');
      if (targetRoom.status !== RoomStatus.AVAILABLE) {
        throw new BadRequestException(`Room ${targetRoom.roomNumber} is ${targetRoom.status}`);
      }
      if (
        targetRoom.cleanlinessStatus === CleanlinessStatus.DIRTY ||
        targetRoom.cleanlinessStatus === CleanlinessStatus.IN_CLEANING
      ) {
        throw new BadRequestException(
          `Room ${targetRoom.roomNumber} is ${targetRoom.cleanlinessStatus} and not ready for move-in`,
        );
      }

      const previousRoom = targetSlot ? targetSlot.room : reservation.room;
      if (previousRoom) {
        previousRoom.status = RoomStatus.AVAILABLE;
        previousRoom.cleanlinessStatus = CleanlinessStatus.DIRTY;
        await roomRepo.save(previousRoom);
      }

      targetRoom.status = RoomStatus.OCCUPIED;
      await roomRepo.save(targetRoom);

      const prop = await queryRunner.manager.getRepository(Property).findOne({
        where: { id: propertyId, tenantId },
      });
      const folio = await queryRunner.manager.getRepository(GuestFolio).findOne({
        where: { reservationId: reservation.id, tenantId, propertyId },
        lock: { mode: 'pessimistic_write' },
      });

      const oldRate = Number(targetSlot ? targetSlot.nightlyRate : reservation.nightlyRate);
      const oldRoomTypeId = targetSlot ? targetSlot.roomTypeId : reservation.roomTypeId;
      const newRate = Number(targetRoom.roomType?.basePricePerNight ?? oldRate);
      let rateAdjustmentAmount = 0;

      if (dto.adjustRate && targetRoom.roomTypeId !== oldRoomTypeId && newRate !== oldRate) {
        const diffPerNight = Number((newRate - oldRate).toFixed(2));
        const propDate = this.getPropertyDateStr(prop?.timezone);
        const startMs = new Date(Math.max(new Date(reservation.checkInDate).getTime(), new Date(propDate).getTime())).getTime();
        const endMs = new Date(reservation.checkOutDate).getTime();
        const remainingNights = Math.max(1, Math.ceil((endMs - startMs) / (1000 * 60 * 60 * 24)));
        const lodgingDelta = Number((diffPerNight * remainingNights).toFixed(2));
        const breakdown = this.computeLodgingBreakdown(lodgingDelta, prop);
        rateAdjustmentAmount = breakdown.totalCharges;

        if (folio && rateAdjustmentAmount !== 0) {
          await queryRunner.manager.getRepository(FolioItem).save({
            folioId: folio.id,
            chargeType: lodgingDelta > 0 ? FolioChargeType.ROOM_CHARGE : FolioChargeType.OTHER,
            description: `Room Move ${
              lodgingDelta > 0 ? 'Upgrade' : 'Rate Adjustment'
            } (#${previousRoom?.roomNumber || '—'} → #${targetRoom.roomNumber}, ${remainingNights} nt incl. tax/svc)`,
            amount: rateAdjustmentAmount,
            referenceId: `MOVE-${reservation.reservationNumber}`,
          });
          folio.totalCharges = Number((Number(folio.totalCharges) + rateAdjustmentAmount).toFixed(2));
          reservation.totalAmount = Number((Number(reservation.totalAmount) + lodgingDelta).toFixed(2));
          if (targetSlot) {
            targetSlot.totalAmount = Number((Number(targetSlot.totalAmount) + lodgingDelta).toFixed(2));
            targetSlot.nightlyRate = newRate;
          } else {
            reservation.nightlyRate = newRate;
          }
        }
      }

      if (targetSlot) {
        targetSlot.roomId = targetRoom.id;
        targetSlot.roomTypeId = targetRoom.roomTypeId;
        await resRoomRepo.save(targetSlot);
      }

      const wasPrimary = !targetSlot || reservation.roomId === previousRoom?.id;
      if (wasPrimary) {
        reservation.roomId = targetRoom.id;
        reservation.roomTypeId = targetRoom.roomTypeId;
      }
      await resRepo.save(reservation);

      if (folio) {
        if (wasPrimary) folio.roomId = targetRoom.id;
        this.syncFolioTotals(folio);
        await queryRunner.manager.getRepository(GuestFolio).save(folio);
      }

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'GUEST_ROOM_MOVED',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber: reservation.reservationNumber,
          fromRoom: previousRoom?.roomNumber || null,
          toRoom: targetRoom.roomNumber,
          reason: dto.reason?.trim() || 'Guest request / operational move',
          rateAdjustmentAmount,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        if (previousRoom) this.eventsGateway.notifyRoomStatusUpdate(propertyId, previousRoom);
        this.eventsGateway.notifyRoomStatusUpdate(propertyId, targetRoom);
        if (folio) this.eventsGateway.notifyFolioUpdate(propertyId, folio);
      } catch (err) {
        console.error('Failed to dispatch websocket events on room move:', err);
      }

      return { reservation, folio };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async adjustStayDates(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: {
      checkOutDate: string;
      checkOutTime?: string;
      customTotalAmount?: number | string | null;
      reason?: string;
    },
    userId: string,
  ) {
    if (!dto.checkOutDate) {
      throw new BadRequestException('New check-out date is required');
    }

    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const resRepo = queryRunner.manager.getRepository(Reservation);
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const reservation = await resRepo.findOne({
        where: { id: reservationId, tenantId, propertyId },
        relations: { roomType: true, reservationRooms: { roomType: true } },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');
      if (
        reservation.status !== ReservationStatus.CONFIRMED &&
        reservation.status !== ReservationStatus.CHECKED_IN
      ) {
        throw new BadRequestException(
          `Cannot adjust dates for reservation in ${reservation.status} status`,
        );
      }

      const effectiveCheckOutTime =
        dto.checkOutTime !== undefined
          ? dto.checkOutTime
          : reservation.checkOutTime ?? undefined;

      const activeSlots = (reservation.reservationRooms || []).filter(
        (rr) =>
          rr.status !== ReservationStatus.CANCELLED &&
          rr.status !== ReservationStatus.NO_SHOW,
      );

      let schedule: ReturnType<PmsService['resolveStayScheduleAndPricing']>;
      if (activeSlots.length > 1 && (dto.customTotalAmount === undefined || dto.customTotalAmount === null || String(dto.customTotalAmount).trim() === '')) {
        let sumTotal = 0;
        let sumRate = 0;
        let lastSchedule!: ReturnType<PmsService['resolveStayScheduleAndPricing']>;
        for (const slot of activeSlots) {
          const slotSched = this.resolveStayScheduleAndPricing({
            checkInDate: reservation.checkInDate,
            checkOutDate: dto.checkOutDate,
            checkInTime: reservation.checkInTime ?? undefined,
            checkOutTime: effectiveCheckOutTime,
            basePricePerNight: Number(
              reservation.stayType === StayType.OVERNIGHT
                ? slot.nightlyRate
                : slot.roomType?.basePricePerNight ?? slot.nightlyRate,
            ),
            hourlyRate:
              reservation.stayType === StayType.SHORT_STAY
                ? Number(slot.nightlyRate || slot.roomType?.hourlyRate || 0) || null
                : slot.roomType?.hourlyRate ?? null,
          });
          slot.nightlyRate = slotSched.nightlyRate;
          slot.totalAmount = slotSched.totalAmount;
          await resRoomRepo.save(slot);
          sumTotal += slotSched.totalAmount;
          sumRate += slotSched.nightlyRate;
          lastSchedule = slotSched;
        }
        schedule = {
          ...lastSchedule,
          nightlyRate: Number(sumRate.toFixed(2)),
          totalAmount: Number(sumTotal.toFixed(2)),
        };
      } else {
        schedule = this.resolveStayScheduleAndPricing({
          checkInDate: reservation.checkInDate,
          checkOutDate: dto.checkOutDate,
          checkInTime: reservation.checkInTime ?? undefined,
          checkOutTime: effectiveCheckOutTime,
          customTotalAmount: dto.customTotalAmount,
          basePricePerNight: Number(
            reservation.stayType === StayType.OVERNIGHT
              ? reservation.nightlyRate
              : reservation.roomType?.basePricePerNight ?? reservation.nightlyRate,
          ),
          hourlyRate:
            reservation.stayType === StayType.SHORT_STAY
              ? Number(reservation.nightlyRate || reservation.roomType?.hourlyRate || 0) || null
              : reservation.roomType?.hourlyRate ?? null,
        });
      }

      const oldNights = Number(reservation.nightsCount);
      const oldTotal = Number(reservation.totalAmount);
      const oldCheckOut = reservation.checkOutDate;
      const oldCheckOutTime = reservation.checkOutTime;
      const lodgingDelta = Number((schedule.totalAmount - oldTotal).toFixed(2));
      const deltaNights = schedule.nightsCount - oldNights;

      if (
        lodgingDelta === 0 &&
        dto.checkOutDate === oldCheckOut &&
        schedule.checkOutTime === oldCheckOutTime
      ) {
        await queryRunner.rollbackTransaction();
        return { reservation, folio: null };
      }

      reservation.checkOutDate = dto.checkOutDate;
      reservation.checkOutTime = schedule.checkOutTime;
      reservation.stayType = schedule.stayType;
      reservation.durationHours = schedule.durationHours;
      reservation.nightsCount = schedule.nightsCount;
      reservation.nightlyRate = schedule.nightlyRate;
      reservation.totalAmount = schedule.totalAmount;
      await resRepo.save(reservation);

      let savedFolio: GuestFolio | null = null;
      if (reservation.status === ReservationStatus.CHECKED_IN && lodgingDelta !== 0) {
        const folioRepo = queryRunner.manager.getRepository(GuestFolio);
        const folio = await folioRepo.findOne({
          where: { reservationId: reservation.id, tenantId, propertyId },
          lock: { mode: 'pessimistic_write' },
        });
        if (folio) {
          const prop = await queryRunner.manager.getRepository(Property).findOne({
            where: { id: propertyId, tenantId },
          });
          const {
            taxRate,
            serviceChargeRate,
            taxAmount,
            serviceChargeAmount,
            totalCharges,
            currencyPrefix,
          } = this.computeLodgingBreakdown(lodgingDelta, prop);

          const itemRepo = queryRunner.manager.getRepository(FolioItem);
          const actionLabel = lodgingDelta > 0 ? 'Stay Extension' : 'Early Departure Credit';
          const descriptionDetail =
            schedule.stayType === StayType.SHORT_STAY
              ? `${actionLabel} (Short Stay → ${this.formatTime12h(schedule.checkOutTime)}, ${schedule.durationHours} hrs)`
              : `${actionLabel} (${Math.abs(deltaNights)} ${
                  Math.abs(deltaNights) === 1 ? 'Night' : 'Nights'
                } @ ${currencyPrefix} ${schedule.nightlyRate.toFixed(2)}/night)`;
          await itemRepo.save({
            folioId: folio.id,
            chargeType: lodgingDelta > 0 ? FolioChargeType.ROOM_CHARGE : FolioChargeType.OTHER,
            description: descriptionDetail,
            amount: lodgingDelta,
            referenceId: `EXT-${reservation.reservationNumber}`,
          });

          if (taxAmount !== 0) {
            await itemRepo.save({
              folioId: folio.id,
              chargeType: FolioChargeType.TAX,
              description: `${actionLabel} Tax (${taxRate}%)`,
              amount: taxAmount,
              referenceId: `EXT-${reservation.reservationNumber}`,
            });
          }

          if (serviceChargeAmount !== 0) {
            await itemRepo.save({
              folioId: folio.id,
              chargeType: FolioChargeType.OTHER,
              description: `${actionLabel} Service Charge (${serviceChargeRate}%)`,
              amount: serviceChargeAmount,
              referenceId: `SVC-EXT-${reservation.reservationNumber}`,
            });
          }

          folio.totalCharges = Number((Number(folio.totalCharges) + totalCharges).toFixed(2));
          this.syncFolioTotals(folio);
          savedFolio = await folioRepo.save(folio);
        }
      }

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'RESERVATION_DATES_UPDATED',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber: reservation.reservationNumber,
          oldCheckOut,
          newCheckOut: dto.checkOutDate,
          oldCheckOutTime,
          newCheckOutTime: schedule.checkOutTime,
          stayType: schedule.stayType,
          oldNights,
          newNights: schedule.nightsCount,
          reason: dto.reason?.trim() || 'Guest stay adjustment',
        }),
      });

      await queryRunner.commitTransaction();

      if (savedFolio) {
        try {
          this.eventsGateway.notifyFolioUpdate(propertyId, savedFolio);
        } catch (err) {
          console.error('Failed to dispatch websocket event for date adjustment:', err);
        }
      }

      return { reservation, folio: savedFolio };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async cancelOrNoShowReservation(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    targetStatus: ReservationStatus.CANCELLED | ReservationStatus.NO_SHOW,
    reason: string | undefined,
    userId: string,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const resRepo = queryRunner.manager.getRepository(Reservation);
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const reservation = await resRepo.findOne({
        where: { id: reservationId, tenantId, propertyId },
        relations: { reservationRooms: true },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');
      if (reservation.status !== ReservationStatus.CONFIRMED) {
        throw new BadRequestException(
          `Only CONFIRMED arrivals can be marked ${targetStatus} (current: ${reservation.status})`,
        );
      }

      reservation.status = targetStatus;
      await resRepo.save(reservation);

      const roomIdsToRelease = new Set<string>();
      if (reservation.roomId) roomIdsToRelease.add(reservation.roomId);
      for (const rr of reservation.reservationRooms || []) {
        rr.status = targetStatus;
        await resRoomRepo.save(rr);
        if (rr.roomId) roomIdsToRelease.add(rr.roomId);
      }

      const releasedRooms: Room[] = [];
      const roomRepo = queryRunner.manager.getRepository(Room);
      for (const rid of roomIdsToRelease) {
        const room = await roomRepo.findOne({
          where: { id: rid, tenantId, propertyId },
        });
        if (room && room.status === RoomStatus.RESERVED) {
          room.status = RoomStatus.AVAILABLE;
          releasedRooms.push(await roomRepo.save(room));
        }
      }

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: targetStatus === ReservationStatus.NO_SHOW ? 'RESERVATION_NO_SHOW' : 'RESERVATION_CANCELLED',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber: reservation.reservationNumber,
          reason: reason?.trim() || targetStatus,
        }),
      });

      await queryRunner.commitTransaction();

      if (releasedRooms.length > 0) {
        try {
          for (const r of releasedRooms) {
            this.eventsGateway.notifyRoomStatusUpdate(propertyId, r);
          }
        } catch (err) {
          console.error('Failed to emit room release event:', err);
        }
      }

      return { success: true, reservation };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ==========================================
  // 6. CHECK-OUT
  // ==========================================
  async checkOut(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    userId: string,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const resRepo = queryRunner.manager.getRepository(Reservation);
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const reservation = await resRepo.findOne({
        where: { id: reservationId, tenantId, propertyId },
        relations: { room: true, reservationRooms: { room: true } },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');

      if (reservation.status !== ReservationStatus.CHECKED_IN) {
        throw new BadRequestException('Reservation is not in checked-in status');
      }

      // Check Folio Balance
      const folioRepo = queryRunner.manager.getRepository(GuestFolio);
      const folio = await folioRepo.findOne({
        where: { reservationId: reservation.id, tenantId, propertyId },
      });

      const prop = await queryRunner.manager.getRepository(Property).findOne({
        where: { id: propertyId, tenantId },
      });
      const currencyPrefix = this.formatCurrencyPrefix(prop?.currency);

      if (folio && Number(folio.balanceDue) > 0.05) {
        throw new BadRequestException(
          `Cannot check out with outstanding folio balance of ${currencyPrefix} ${Number(
            folio.balanceDue,
          ).toFixed(2)}. Please settle folio first.`,
        );
      }
      if (folio && Number(folio.balanceDue) < -0.05) {
        throw new BadRequestException(
          `Guest has an unrefunded credit balance of ${currencyPrefix} ${Math.abs(
            Number(folio.balanceDue),
          ).toFixed(2)}. Please issue a refund before check-out.`,
        );
      }

      // Settle Folio
      if (folio) {
        folio.status = FolioStatus.SETTLED;
        await folioRepo.save(folio);
      }

      // Release ALL Rooms in this booking & mark DIRTY for Housekeeping
      const roomsToDirty = new Set<string>();
      const now = new Date();
      if (reservation.reservationRooms && reservation.reservationRooms.length > 0) {
        for (const rr of reservation.reservationRooms) {
          if (rr.status === ReservationStatus.CHECKED_IN) {
            rr.status = ReservationStatus.CHECKED_OUT;
            rr.checkedOutAt = now;
            await resRoomRepo.save(rr);
            if (rr.roomId) roomsToDirty.add(rr.roomId);
          } else if (rr.status === ReservationStatus.CONFIRMED) {
            rr.status = ReservationStatus.CANCELLED;
            await resRoomRepo.save(rr);
            if (rr.roomId) {
              await queryRunner.manager.getRepository(Room).update(
                { id: rr.roomId, tenantId, propertyId, status: RoomStatus.RESERVED },
                { status: RoomStatus.AVAILABLE },
              );
            }
          }
        }
      } else if (reservation.roomId) {
        roomsToDirty.add(reservation.roomId);
      }

      for (const rid of roomsToDirty) {
        await queryRunner.manager.getRepository(Room).update(
          { id: rid, tenantId, propertyId },
          {
            status: RoomStatus.AVAILABLE,
            cleanlinessStatus: CleanlinessStatus.DIRTY,
          },
        );
      }

      // Update Reservation Status
      reservation.status = ReservationStatus.CHECKED_OUT;
      await resRepo.save(reservation);

      // Audit Log
      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'GUEST_CHECKED_OUT',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber: reservation.reservationNumber,
          roomsReleased: Array.from(roomsToDirty).length,
          room: reservation.room?.roomNumber,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        for (const rid of roomsToDirty) {
          this.eventsGateway.notifyRoomStatusUpdate(propertyId, {
            id: rid,
            status: RoomStatus.AVAILABLE,
            cleanlinessStatus: CleanlinessStatus.DIRTY,
          });
        }
        if (folio) {
          this.eventsGateway.notifyFolioUpdate(propertyId, folio);
        }
      } catch (err) {
        console.error('Failed to dispatch websocket events on check-out:', err);
      }

      return { success: true, reservation };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async checkOutRoom(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    reservationRoomId: string,
    userId: string,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const resRepo = queryRunner.manager.getRepository(Reservation);
      const resRoomRepo = queryRunner.manager.getRepository(ReservationRoom);
      const roomRepo = queryRunner.manager.getRepository(Room);
      const folioRepo = queryRunner.manager.getRepository(GuestFolio);

      const reservation = await resRepo.findOne({
        where: { id: reservationId, tenantId, propertyId },
        relations: { room: true, reservationRooms: { room: true } },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');

      const slots = reservation.reservationRooms || [];
      const targetSlot = slots.find((s) => s.id === reservationRoomId);
      if (!targetSlot) throw new NotFoundException('Room slot not found on this reservation');
      if (targetSlot.status !== ReservationStatus.CHECKED_IN) {
        throw new BadRequestException('Selected room is not currently checked in');
      }

      const otherActiveSlots = slots.filter(
        (s) =>
          s.id !== targetSlot.id &&
          (s.status === ReservationStatus.CHECKED_IN ||
            s.status === ReservationStatus.CONFIRMED),
      );
      const isLastRoom = otherActiveSlots.length === 0;

      const folio = await folioRepo.findOne({
        where: { reservationId: reservation.id, tenantId, propertyId },
      });

      if (isLastRoom && folio) {
        const prop = await queryRunner.manager.getRepository(Property).findOne({
          where: { id: propertyId, tenantId },
        });
        const currencyPrefix = this.formatCurrencyPrefix(prop?.currency);
        if (Number(folio.balanceDue) > 0.05) {
          throw new BadRequestException(
            `Cannot check out the final room with outstanding folio balance of ${currencyPrefix} ${Number(
              folio.balanceDue,
            ).toFixed(2)}. Please settle folio first.`,
          );
        }
        if (Number(folio.balanceDue) < -0.05) {
          throw new BadRequestException(
            `Guest has an unrefunded credit balance of ${currencyPrefix} ${Math.abs(
              Number(folio.balanceDue),
            ).toFixed(2)}. Please issue a refund before checking out the final room.`,
          );
        }
        folio.status = FolioStatus.SETTLED;
        await folioRepo.save(folio);
      }

      const releasedRoomId = targetSlot.roomId;
      const releasedRoomNum = targetSlot.room?.roomNumber || '';

      targetSlot.status = ReservationStatus.CHECKED_OUT;
      targetSlot.checkedOutAt = new Date();
      await resRoomRepo.save(targetSlot);

      if (releasedRoomId) {
        await roomRepo.update(
          { id: releasedRoomId, tenantId, propertyId },
          {
            status: RoomStatus.AVAILABLE,
            cleanlinessStatus: CleanlinessStatus.DIRTY,
          },
        );
      }

      if (isLastRoom) {
        reservation.status = ReservationStatus.CHECKED_OUT;
        await resRepo.save(reservation);
      } else if (releasedRoomId && reservation.roomId === releasedRoomId) {
        const nextActive = otherActiveSlots.find(
          (s) => s.status === ReservationStatus.CHECKED_IN && s.roomId,
        );
        if (nextActive?.roomId) {
          reservation.roomId = nextActive.roomId;
          await resRepo.save(reservation);
          if (folio) {
            folio.roomId = nextActive.roomId;
            await folioRepo.save(folio);
          }
        }
      }

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: isLastRoom ? 'GUEST_CHECKED_OUT' : 'GUEST_ROOM_CHECKED_OUT',
        entity: 'Reservation',
        entityId: reservation.id,
        details: JSON.stringify({
          reservationNumber: reservation.reservationNumber,
          room: releasedRoomNum,
          remainingActiveRooms: otherActiveSlots.length,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        if (releasedRoomId) {
          this.eventsGateway.notifyRoomStatusUpdate(propertyId, {
            id: releasedRoomId,
            status: RoomStatus.AVAILABLE,
            cleanlinessStatus: CleanlinessStatus.DIRTY,
          });
        }
        if (folio) {
          this.eventsGateway.notifyFolioUpdate(propertyId, folio);
        }
      } catch (err) {
        console.error('Failed to dispatch websocket events on individual room check-out:', err);
      }

      return { success: true, reservation, isLastRoom };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ==========================================
  // 7. GUEST FOLIOS & FRONT DESK OVERVIEW / DAILY SHEET
  // ==========================================
  async getFrontDeskOverview(rawTenantId: string, rawPropertyId: string) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );

    const [prop, rooms, reservations, folios] = await Promise.all([
      ds.getRepository(Property).findOne({ where: { id: propertyId, tenantId } }),
      ds.getRepository(Room).find({
        where: { tenantId, propertyId },
        relations: { roomType: true },
        order: { floor: 'ASC', roomNumber: 'ASC' },
      }),
      ds.getRepository(Reservation).find({
        where: { tenantId, propertyId },
        relations: {
          guest: true,
          roomType: true,
          room: true,
          reservationRooms: { room: true, roomType: true },
        },
        order: { createdAt: 'DESC' },
      }),
      ds.getRepository(GuestFolio).find({
        where: { tenantId, propertyId },
      }),
    ]);

    const todayStr = this.getPropertyDateStr(prop?.timezone);
    const windowStart = new Date(Date.now() - 48 * 3600 * 1000);
    const windowEnd = new Date(Date.now() + 48 * 3600 * 1000);

    const [recentItems, recentPayments] = await Promise.all([
      ds
        .getRepository(FolioItem)
        .createQueryBuilder('fi')
        .innerJoin('fi.folio', 'f')
        .where('f.tenantId = :tenantId', { tenantId })
        .andWhere('f.propertyId = :propertyId', { propertyId })
        .andWhere('fi.postedAt BETWEEN :start AND :end', { start: windowStart, end: windowEnd })
        .getMany(),
      ds
        .getRepository(FolioPayment)
        .createQueryBuilder('fp')
        .innerJoin('fp.folio', 'f')
        .where('f.tenantId = :tenantId', { tenantId })
        .andWhere('f.propertyId = :propertyId', { propertyId })
        .andWhere('fp.paidAt BETWEEN :start AND :end', { start: windowStart, end: windowEnd })
        .getMany(),
    ]);

    const todayChargesTotal = Number(
      recentItems
        .filter((i) => this.getPropertyDateStr(prop?.timezone, i.postedAt) === todayStr)
        .reduce((sum, i) => sum + Number(i.amount), 0)
        .toFixed(2),
    );
    const todayPaymentsTotal = Number(
      recentPayments
        .filter((p) => this.getPropertyDateStr(prop?.timezone, p.paidAt) === todayStr)
        .reduce((sum, p) => sum + Number(p.amount), 0)
        .toFixed(2),
    );

    const folioByResId = new Map<string, GuestFolio>();
    for (const f of folios) {
      folioByResId.set(f.reservationId, f);
    }

    const enrichedReservations = reservations.map((r) => {
      const folio = folioByResId.get(r.id);
      return Object.assign({}, r, {
        folio: folio
          ? {
              id: folio.id,
              folioNumber: this.formatFolioNumber(r.reservationNumber, folio.id),
              status: folio.status,
              totalCharges: Number(folio.totalCharges),
              totalPayments: Number(folio.totalPayments),
              balanceDue: Number(folio.balanceDue),
            }
          : null,
      });
    });

    const totalRooms = rooms.length;
    const occupiedRooms = rooms.filter((r) => r.status === RoomStatus.OCCUPIED).length;
    const availableReadyRooms = rooms.filter(
      (r) =>
        r.status === RoomStatus.AVAILABLE &&
        (r.cleanlinessStatus === CleanlinessStatus.CLEAN ||
          r.cleanlinessStatus === CleanlinessStatus.INSPECTED),
    ).length;
    const dirtyRooms = rooms.filter(
      (r) =>
        r.cleanlinessStatus === CleanlinessStatus.DIRTY ||
        r.cleanlinessStatus === CleanlinessStatus.IN_CLEANING,
    ).length;

    const arrivalsToday = reservations.filter(
      (r) => r.status === ReservationStatus.CONFIRMED && r.checkInDate === todayStr,
    ).length;
    const overdueArrivals = reservations.filter(
      (r) => r.status === ReservationStatus.CONFIRMED && r.checkInDate < todayStr,
    ).length;
    const departuresToday = reservations.filter(
      (r) => r.status === ReservationStatus.CHECKED_IN && r.checkOutDate === todayStr,
    ).length;
    const overdueDepartures = reservations.filter(
      (r) => r.status === ReservationStatus.CHECKED_IN && r.checkOutDate < todayStr,
    ).length;
    const inHouseList = reservations.filter((r) => r.status === ReservationStatus.CHECKED_IN);
    const inHouseGuestsCount = inHouseList.reduce(
      (sum, r) => sum + Number(r.adultsCount || 0) + Number(r.childrenCount || 0),
      0,
    );

    const openFolios = folios.filter((f) => f.status === FolioStatus.OPEN);
    const openGuestLedgerBalance = Number(
      openFolios.reduce((sum, f) => sum + Number(f.balanceDue || 0), 0).toFixed(2),
    );

    return {
      todayDate: todayStr,
      property: prop
        ? {
            id: prop.id,
            name: prop.name,
            code: prop.code,
            address: prop.address,
            phone: prop.phone,
            email: prop.email,
            currency: prop.currency || 'LKR',
            timezone: prop.timezone || 'Asia/Colombo',
            defaultTaxRate: Number(prop.defaultTaxRate ?? 10),
            serviceChargeRate: Number(prop.serviceChargeRate ?? 0),
          }
        : null,
      kpis: {
        totalRooms,
        occupiedRooms,
        occupancyRate: totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
        availableReadyRooms,
        dirtyRooms,
        arrivalsToday,
        overdueArrivals,
        departuresToday,
        overdueDepartures,
        inHouseReservations: inHouseList.length,
        inHouseGuestsCount,
        openFoliosCount: openFolios.length,
        openGuestLedgerBalance,
        todayChargesTotal,
        todayPaymentsTotal,
      },
      reservations: enrichedReservations,
      rooms,
    };
  }

  async getDailyInformationSheet(
    rawTenantId: string,
    rawPropertyId: string,
    dateParam?: string,
  ) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );

    const prop = await ds.getRepository(Property).findOne({
      where: { id: propertyId, tenantId },
    });
    const tz = prop?.timezone || 'Asia/Colombo';
    const todayStr = this.getPropertyDateStr(tz);
    const reportDate =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam.trim()) ? dateParam.trim() : todayStr;

    const targetMid = new Date(`${reportDate}T12:00:00Z`);
    const windowStart = new Date(targetMid.getTime() - 48 * 3600 * 1000);
    const windowEnd = new Date(targetMid.getTime() + 48 * 3600 * 1000);

    const [rooms, reservations, folios, windowItems, windowPayments] = await Promise.all([
      ds.getRepository(Room).find({
        where: { tenantId, propertyId },
        relations: { roomType: true },
        order: { floor: 'ASC', roomNumber: 'ASC' },
      }),
      ds.getRepository(Reservation).find({
        where: { tenantId, propertyId },
        relations: { guest: true, roomType: true, room: true },
        order: { checkInDate: 'ASC', reservationNumber: 'ASC' },
      }),
      ds.getRepository(GuestFolio).find({
        where: { tenantId, propertyId },
      }),
      ds
        .getRepository(FolioItem)
        .createQueryBuilder('fi')
        .innerJoinAndSelect('fi.folio', 'f')
        .leftJoinAndSelect('f.reservation', 'res')
        .leftJoinAndSelect('f.guest', 'guest')
        .leftJoinAndSelect('f.room', 'room')
        .where('f.tenantId = :tenantId', { tenantId })
        .andWhere('f.propertyId = :propertyId', { propertyId })
        .andWhere('fi.postedAt BETWEEN :start AND :end', { start: windowStart, end: windowEnd })
        .orderBy('fi.postedAt', 'ASC')
        .getMany(),
      ds
        .getRepository(FolioPayment)
        .createQueryBuilder('fp')
        .innerJoinAndSelect('fp.folio', 'f')
        .leftJoinAndSelect('f.reservation', 'res')
        .leftJoinAndSelect('f.guest', 'guest')
        .leftJoinAndSelect('f.room', 'room')
        .where('f.tenantId = :tenantId', { tenantId })
        .andWhere('f.propertyId = :propertyId', { propertyId })
        .andWhere('fp.paidAt BETWEEN :start AND :end', { start: windowStart, end: windowEnd })
        .orderBy('fp.paidAt', 'ASC')
        .getMany(),
    ]);

    const folioByResId = new Map<string, GuestFolio>();
    for (const f of folios) {
      folioByResId.set(f.reservationId, f);
    }

    const itemsOnDate = windowItems.filter(
      (i) => this.getPropertyDateStr(tz, i.postedAt) === reportDate,
    );
    const paymentsOnDate = windowPayments.filter(
      (p) => this.getPropertyDateStr(tz, p.paidAt) === reportDate,
    );

    const arrivals = reservations
      .filter((r) => r.checkInDate === reportDate)
      .map((r) => {
        const f = folioByResId.get(r.id);
        return {
          reservationId: r.id,
          reservationNumber: r.reservationNumber,
          guestName: r.guest?.fullName || 'Guest',
          phone: r.guest?.phone || '',
          nationality: r.guest?.nationality || '',
          passportOrId: r.guest?.passportOrId || '',
          vipLevel: r.guest?.vipLevel || 'STANDARD',
          roomType: r.roomType?.name || '',
          roomNumber: r.room?.roomNumber || 'Unassigned',
          nightsCount: r.nightsCount,
          adultsCount: r.adultsCount,
          childrenCount: r.childrenCount,
          nightlyRate: Number(r.nightlyRate),
          totalAmount: Number(r.totalAmount),
          depositPaid: Number(r.depositPaid || 0),
          balanceDue: f ? Number(f.balanceDue) : Number(r.totalAmount) - Number(r.depositPaid || 0),
          source: r.source,
          status: r.status,
          specialRequests: r.specialRequests || '',
        };
      });

    const departures = reservations
      .filter(
        (r) =>
          (r.checkOutDate === reportDate &&
            (r.status === ReservationStatus.CHECKED_IN ||
              r.status === ReservationStatus.CHECKED_OUT)) ||
          (reportDate === todayStr &&
            r.status === ReservationStatus.CHECKED_IN &&
            r.checkOutDate < reportDate),
      )
      .map((r) => {
        const f = folioByResId.get(r.id);
        return {
          reservationId: r.id,
          reservationNumber: r.reservationNumber,
          folioNumber: f ? this.formatFolioNumber(r.reservationNumber, f.id) : '—',
          guestName: r.guest?.fullName || 'Guest',
          phone: r.guest?.phone || '',
          roomNumber: r.room?.roomNumber || '—',
          roomType: r.roomType?.name || '',
          checkInDate: r.checkInDate,
          checkOutDate: r.checkOutDate,
          nightsCount: r.nightsCount,
          totalCharges: f ? Number(f.totalCharges) : Number(r.totalAmount),
          totalPayments: f ? Number(f.totalPayments) : Number(r.depositPaid || 0),
          balanceDue: f ? Number(f.balanceDue) : 0,
          folioStatus: f?.status || 'OPEN',
          status: r.status,
          isOverdue: r.status === ReservationStatus.CHECKED_IN && r.checkOutDate < reportDate,
        };
      });

    const inHouse = reservations
      .filter((r) => {
        if (reportDate === todayStr) {
          return r.status === ReservationStatus.CHECKED_IN;
        }
        return (
          r.checkInDate <= reportDate &&
          r.checkOutDate > reportDate &&
          (r.status === ReservationStatus.CHECKED_IN ||
            r.status === ReservationStatus.CHECKED_OUT)
        );
      })
      .map((r) => {
        const f = folioByResId.get(r.id);
        return {
          reservationId: r.id,
          reservationNumber: r.reservationNumber,
          folioNumber: f ? this.formatFolioNumber(r.reservationNumber, f.id) : '—',
          roomNumber: r.room?.roomNumber || '—',
          roomType: r.roomType?.name || '',
          guestName: r.guest?.fullName || 'Guest',
          phone: r.guest?.phone || '',
          vipLevel: r.guest?.vipLevel || 'STANDARD',
          adultsCount: r.adultsCount,
          childrenCount: r.childrenCount,
          checkInDate: r.checkInDate,
          checkOutDate: r.checkOutDate,
          nightlyRate: Number(r.nightlyRate),
          totalCharges: f ? Number(f.totalCharges) : Number(r.totalAmount),
          totalPayments: f ? Number(f.totalPayments) : Number(r.depositPaid || 0),
          balanceDue: f ? Number(f.balanceDue) : 0,
          source: r.source,
          specialRequests: r.specialRequests || '',
        };
      });

    let lodgingAndTaxPostedToday = 0;
    let posChargesPostedToday = 0;
    let inRoomExtrasPostedToday = 0;
    let discountsAndVoidsToday = 0;

    for (const item of itemsOnDate) {
      const amt = Number(item.amount);
      if (amt < 0 || item.referenceId?.startsWith('VOID:') || item.referenceId?.startsWith('DISC-')) {
        discountsAndVoidsToday += amt;
      } else if (
        item.chargeType === FolioChargeType.ROOM_CHARGE ||
        item.chargeType === FolioChargeType.TAX ||
        item.referenceId?.startsWith('SVC-')
      ) {
        lodgingAndTaxPostedToday += amt;
      } else if (item.chargeType === FolioChargeType.RESTAURANT_POS) {
        posChargesPostedToday += amt;
      } else {
        inRoomExtrasPostedToday += amt;
      }
    }

    const totalChargesPostedToday = Number(
      itemsOnDate.reduce((sum, i) => sum + Number(i.amount), 0).toFixed(2),
    );

    const paymentBreakdownMap = new Map<string, { paymentMethod: string; count: number; total: number }>();
    let totalPaymentsToday = 0;
    let totalRefundsToday = 0;

    for (const p of paymentsOnDate) {
      const amt = Number(p.amount);
      if (amt >= 0) totalPaymentsToday += amt;
      else totalRefundsToday += Math.abs(amt);

      const entry = paymentBreakdownMap.get(p.paymentMethod) || {
        paymentMethod: p.paymentMethod,
        count: 0,
        total: 0,
      };
      entry.count += 1;
      entry.total = Number((entry.total + amt).toFixed(2));
      paymentBreakdownMap.set(p.paymentMethod, entry);
    }

    const transactionsToday = [
      ...itemsOnDate.map((i) => ({
        id: i.id,
        timestamp: i.postedAt,
        entryType:
          i.referenceId?.startsWith('VOID:')
            ? 'VOID'
            : i.referenceId?.startsWith('DISC-')
            ? 'DISCOUNT'
            : 'CHARGE',
        categoryOrMethod: i.chargeType,
        roomNumber: i.folio?.room?.roomNumber || '—',
        reservationNumber: i.folio?.reservation?.reservationNumber || '—',
        folioNumber: this.formatFolioNumber(
          i.folio?.reservation?.reservationNumber,
          i.folioId,
        ),
        guestName: i.folio?.guest?.fullName || 'Guest',
        description: i.description,
        reference: i.referenceId || '—',
        amount: Number(i.amount),
      })),
      ...paymentsOnDate.map((p) => ({
        id: p.id,
        timestamp: p.paidAt,
        entryType: Number(p.amount) < 0 ? 'REFUND' : 'PAYMENT',
        categoryOrMethod: p.paymentMethod,
        roomNumber: p.folio?.room?.roomNumber || '—',
        reservationNumber: p.folio?.reservation?.reservationNumber || '—',
        folioNumber: this.formatFolioNumber(
          p.folio?.reservation?.reservationNumber,
          p.folioId,
        ),
        guestName: p.folio?.guest?.fullName || 'Guest',
        description:
          Number(p.amount) < 0 ? `Guest Refund (${p.paymentMethod})` : `Folio Payment (${p.paymentMethod})`,
        reference: p.receiptNumber || '—',
        amount: Number(p.amount),
      })),
    ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    const roomExceptions = rooms
      .filter(
        (r) =>
          r.cleanlinessStatus === CleanlinessStatus.DIRTY ||
          r.cleanlinessStatus === CleanlinessStatus.IN_CLEANING ||
          r.status === RoomStatus.MAINTENANCE ||
          r.status === RoomStatus.OUT_OF_SERVICE,
      )
      .map((r) => ({
        id: r.id,
        roomNumber: r.roomNumber,
        floor: r.floor,
        roomType: r.roomType?.name || '',
        occupancyStatus: r.status,
        cleanlinessStatus: r.cleanlinessStatus,
        notes: r.notes || '',
      }));

    const totalRooms = rooms.length;
    const inHouseRoomsCount = inHouse.length;
    const occupiedRooms =
      reportDate === todayStr
        ? rooms.filter((r) => r.status === RoomStatus.OCCUPIED).length
        : inHouseRoomsCount;
    const inHouseRoomRevenue = inHouse.reduce((sum, s) => sum + Number(s.nightlyRate), 0);
    const adr = inHouseRoomsCount > 0 ? Number((inHouseRoomRevenue / inHouseRoomsCount).toFixed(2)) : 0;
    const revPar = totalRooms > 0 ? Number((inHouseRoomRevenue / totalRooms).toFixed(2)) : 0;

    const openGuestLedgerBalance = Number(
      folios
        .filter((f) => f.status === FolioStatus.OPEN)
        .reduce((sum, f) => sum + Number(f.balanceDue || 0), 0)
        .toFixed(2),
    );

    return {
      reportDate,
      generatedAt: new Date().toISOString(),
      property: prop
        ? {
            id: prop.id,
            name: prop.name,
            code: prop.code,
            address: prop.address,
            phone: prop.phone,
            email: prop.email,
            currency: prop.currency || 'LKR',
            timezone: tz,
            defaultTaxRate: Number(prop.defaultTaxRate ?? 10),
            serviceChargeRate: Number(prop.serviceChargeRate ?? 0),
          }
        : null,
      summary: {
        totalRooms,
        occupiedRooms,
        availableReadyRooms: rooms.filter(
          (r) =>
            r.status === RoomStatus.AVAILABLE &&
            (r.cleanlinessStatus === CleanlinessStatus.CLEAN ||
              r.cleanlinessStatus === CleanlinessStatus.INSPECTED),
        ).length,
        reservedRooms: rooms.filter((r) => r.status === RoomStatus.RESERVED).length,
        dirtyRooms: rooms.filter((r) => r.cleanlinessStatus === CleanlinessStatus.DIRTY).length,
        inCleaningRooms: rooms.filter((r) => r.cleanlinessStatus === CleanlinessStatus.IN_CLEANING)
          .length,
        maintenanceRooms: rooms.filter(
          (r) => r.status === RoomStatus.MAINTENANCE || r.status === RoomStatus.OUT_OF_SERVICE,
        ).length,
        occupancyRate: totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
        expectedArrivalsCount: arrivals.filter(
          (a) => a.status === ReservationStatus.CONFIRMED || a.status === ReservationStatus.CHECKED_IN,
        ).length,
        pendingArrivalsCount: arrivals.filter((a) => a.status === ReservationStatus.CONFIRMED)
          .length,
        checkedInTodayCount: arrivals.filter((a) => a.status === ReservationStatus.CHECKED_IN)
          .length,
        overdueArrivalsCount: reservations.filter(
          (r) => r.status === ReservationStatus.CONFIRMED && r.checkInDate < reportDate,
        ).length,
        expectedDeparturesCount: departures.length,
        pendingDeparturesCount: departures.filter(
          (d) => d.status === ReservationStatus.CHECKED_IN,
        ).length,
        checkedOutTodayCount: departures.filter(
          (d) => d.status === ReservationStatus.CHECKED_OUT,
        ).length,
        inHouseRoomsCount,
        inHouseAdults: inHouse.reduce((sum, s) => sum + Number(s.adultsCount || 0), 0),
        inHouseChildren: inHouse.reduce((sum, s) => sum + Number(s.childrenCount || 0), 0),
        noShowCount: arrivals.filter((a) => a.status === ReservationStatus.NO_SHOW).length,
        cancelledCount: arrivals.filter((a) => a.status === ReservationStatus.CANCELLED).length,
        adr,
        revPar,
        lodgingAndTaxPostedToday: Number(lodgingAndTaxPostedToday.toFixed(2)),
        posChargesPostedToday: Number(posChargesPostedToday.toFixed(2)),
        inRoomExtrasPostedToday: Number(inRoomExtrasPostedToday.toFixed(2)),
        discountsAndVoidsToday: Number(discountsAndVoidsToday.toFixed(2)),
        totalChargesPostedToday,
        totalPaymentsToday: Number(totalPaymentsToday.toFixed(2)),
        totalRefundsToday: Number(totalRefundsToday.toFixed(2)),
        netCollectionsToday: Number((totalPaymentsToday - totalRefundsToday).toFixed(2)),
        openGuestLedgerBalance,
      },
      paymentBreakdown: Array.from(paymentBreakdownMap.values()),
      sections: {
        arrivals,
        departures,
        inHouse,
        transactionsToday,
        roomExceptions,
      },
    };
  }

  async getFolio(rawTenantId: string, rawPropertyId: string, reservationId: string) {
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const folio = await ds.getRepository(GuestFolio).findOne({
      where: { reservationId, tenantId, propertyId },
      relations: {
        guest: true,
        room: true,
        reservation: {
          roomType: true,
          reservationRooms: { room: true, roomType: true },
        },
        items: true,
        payments: true,
      },
    });
    if (!folio) throw new NotFoundException('Folio not found for this reservation');

    const prop = await ds.getRepository(Property).findOne({
      where: { id: propertyId, tenantId },
    });

    const items = [...(folio.items || [])].sort(
      (a, b) => new Date(a.postedAt).getTime() - new Date(b.postedAt).getTime(),
    );
    const payments = [...(folio.payments || [])].sort(
      (a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime(),
    );

    const voidedItemIds = items
      .filter((i) => typeof i.referenceId === 'string' && i.referenceId.startsWith('VOID:'))
      .map((i) => i.referenceId.slice(5));

    const logs = await ds.getRepository(AuditLog).find({
      where: {
        tenantId,
        propertyId,
        entityId: In([folio.id, reservationId]),
      },
      order: { createdAt: 'DESC' },
      take: 30,
    });

    const userIds = Array.from(new Set(logs.map((l) => l.userId).filter(Boolean)));
    const userMap = new Map<string, string>();
    if (userIds.length > 0) {
      const users = await ds.getRepository(User).find({
        where: { id: In(userIds) },
      });
      for (const u of users) {
        userMap.set(u.id, u.fullName || u.username);
      }
    }

    return Object.assign({}, folio, {
      items,
      payments,
      folioNumber: this.formatFolioNumber(folio.reservation?.reservationNumber, folio.id),
      voidedItemIds,
      property: prop
        ? {
            id: prop.id,
            name: prop.name,
            code: prop.code,
            address: prop.address,
            phone: prop.phone,
            email: prop.email,
            currency: prop.currency || 'LKR',
            timezone: prop.timezone || 'Asia/Colombo',
            defaultTaxRate: Number(prop.defaultTaxRate ?? 10),
            serviceChargeRate: Number(prop.serviceChargeRate ?? 0),
          }
        : null,
      auditTrail: logs.map((l) => ({
        id: l.id,
        action: l.action,
        details: l.details,
        actorName: l.userId ? userMap.get(l.userId) || 'Staff' : 'System',
        createdAt: l.createdAt,
      })),
    });
  }

  async postFolioCharge(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: {
      chargeType: FolioChargeType;
      description: string;
      amount: number;
      referenceId?: string;
      quantity?: number;
    },
    userId?: string,
  ) {
    if (!dto.description || !dto.description.trim()) {
      throw new BadRequestException('Charge description is required');
    }
    const baseAmount = this.validatePositiveAmount(dto.amount, 'Charge amount');
    const quantity = dto.quantity && Number(dto.quantity) > 1 ? Math.floor(Number(dto.quantity)) : 1;
    const totalAmount = Number((baseAmount * quantity).toFixed(2));
    const description =
      quantity > 1 ? `${dto.description.trim()} (x${quantity})` : dto.description.trim();

    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { folio } = await this.getLockedFolioAndCheckEditable(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservationId,
      );

      await queryRunner.manager.getRepository(FolioItem).save({
        folioId: folio.id,
        chargeType: dto.chargeType || FolioChargeType.OTHER,
        description,
        amount: totalAmount,
        referenceId: dto.referenceId || undefined,
      });

      folio.totalCharges = Number((Number(folio.totalCharges) + totalAmount).toFixed(2));
      this.syncFolioTotals(folio);
      const saved = await queryRunner.manager.getRepository(GuestFolio).save(folio);

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId: userId || undefined,
        action: 'FOLIO_CHARGE_POSTED',
        entity: 'GuestFolio',
        entityId: folio.id,
        details: JSON.stringify({
          chargeType: dto.chargeType || FolioChargeType.OTHER,
          description,
          amount: totalAmount,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        this.eventsGateway.notifyFolioUpdate(propertyId, saved);
      } catch (err) {
        console.error('Failed to dispatch websocket event for folio charge:', err);
      }
      return saved;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async postFolioPayment(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: {
      paymentMethod: string;
      amount: number;
      receiptNumber?: string;
      referenceNumber?: string;
      notes?: string;
    },
    userId?: string,
  ) {
    const amount = this.validatePositiveAmount(dto.amount, 'Payment amount');
    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { folio } = await this.getLockedFolioAndCheckEditable(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservationId,
      );

      const count = await queryRunner.manager
        .getRepository(FolioPayment)
        .createQueryBuilder('fp')
        .innerJoin('fp.folio', 'f')
        .where('f.tenantId = :tenantId', { tenantId })
        .getCount();

      const baseReceipt = dto.receiptNumber || `FOL-RCP-${(1000 + count + 1).toString()}`;
      const receiptWithRef = dto.referenceNumber?.trim()
        ? `${baseReceipt} (${dto.referenceNumber.trim()})`.slice(0, 60)
        : baseReceipt.slice(0, 60);

      await queryRunner.manager.getRepository(FolioPayment).save({
        folioId: folio.id,
        paymentMethod: dto.paymentMethod || 'CARD',
        amount,
        receiptNumber: receiptWithRef,
      });

      folio.totalPayments = Number((Number(folio.totalPayments) + amount).toFixed(2));
      this.syncFolioTotals(folio);
      const saved = await queryRunner.manager.getRepository(GuestFolio).save(folio);

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId: userId || undefined,
        action: 'FOLIO_PAYMENT_RECORDED',
        entity: 'GuestFolio',
        entityId: folio.id,
        details: JSON.stringify({
          paymentMethod: dto.paymentMethod || 'CARD',
          amount,
          receiptNumber: receiptWithRef,
          notes: dto.notes?.trim() || undefined,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        this.eventsGateway.notifyFolioUpdate(propertyId, saved);
      } catch (err) {
        console.error('Failed to dispatch websocket event for folio payment:', err);
      }
      return saved;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async voidFolioItem(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    itemId: string,
    reason: string,
    userId: string,
  ) {
    if (!reason || !reason.trim()) {
      throw new BadRequestException('A reason is required to void a folio charge');
    }

    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { folio } = await this.getLockedFolioAndCheckEditable(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservationId,
      );

      const itemRepo = queryRunner.manager.getRepository(FolioItem);
      const item = await itemRepo.findOne({ where: { id: itemId, folioId: folio.id } });
      if (!item) throw new NotFoundException('Folio item not found');
      if (item.referenceId?.startsWith('VOID:')) {
        throw new BadRequestException('Cannot void a void-reversal entry');
      }

      const existingVoid = await itemRepo.findOne({
        where: { folioId: folio.id, referenceId: `VOID:${item.id}` },
      });
      if (existingVoid) {
        throw new BadRequestException('This folio item has already been voided');
      }

      const reversalAmount = Number((-Number(item.amount)).toFixed(2));
      await itemRepo.save({
        folioId: folio.id,
        chargeType: item.chargeType,
        description: `[VOID] ${item.description} — ${reason.trim()}`.slice(0, 255),
        amount: reversalAmount,
        referenceId: `VOID:${item.id}`,
      });

      folio.totalCharges = Number((Number(folio.totalCharges) + reversalAmount).toFixed(2));
      this.syncFolioTotals(folio);
      const saved = await queryRunner.manager.getRepository(GuestFolio).save(folio);

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'FOLIO_ITEM_VOIDED',
        entity: 'GuestFolio',
        entityId: folio.id,
        details: JSON.stringify({
          itemId: item.id,
          originalDescription: item.description,
          originalAmount: Number(item.amount),
          reason: reason.trim(),
        }),
      });

      await queryRunner.commitTransaction();

      try {
        this.eventsGateway.notifyFolioUpdate(propertyId, saved);
      } catch (err) {
        console.error('Failed to dispatch websocket event for void:', err);
      }
      return saved;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async applyFolioDiscount(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: { amount: number; reason: string },
    userId: string,
  ) {
    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException('A reason is required for discounts or allowances');
    }
    const discountAmount = this.validatePositiveAmount(dto.amount, 'Discount amount');

    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { folio } = await this.getLockedFolioAndCheckEditable(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservationId,
      );

      const negativeAmount = Number((-discountAmount).toFixed(2));
      await queryRunner.manager.getRepository(FolioItem).save({
        folioId: folio.id,
        chargeType: FolioChargeType.OTHER,
        description: `[DISCOUNT / ALLOWANCE] ${dto.reason.trim()}`.slice(0, 255),
        amount: negativeAmount,
        referenceId: `DISC-${Date.now().toString().slice(-6)}`,
      });

      folio.totalCharges = Number((Number(folio.totalCharges) + negativeAmount).toFixed(2));
      this.syncFolioTotals(folio);
      const saved = await queryRunner.manager.getRepository(GuestFolio).save(folio);

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'FOLIO_DISCOUNT_APPLIED',
        entity: 'GuestFolio',
        entityId: folio.id,
        details: JSON.stringify({
          amount: discountAmount,
          reason: dto.reason.trim(),
        }),
      });

      await queryRunner.commitTransaction();

      try {
        this.eventsGateway.notifyFolioUpdate(propertyId, saved);
      } catch (err) {
        console.error('Failed to dispatch websocket event for discount:', err);
      }
      return saved;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async postFolioRefund(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: { paymentMethod: string; amount: number; reason: string; referenceNumber?: string },
    userId: string,
  ) {
    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException('A reason is required for guest refunds');
    }
    const refundAmount = this.validatePositiveAmount(dto.amount, 'Refund amount');

    const { ds, tenantId, propertyId } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { folio } = await this.getLockedFolioAndCheckEditable(
        queryRunner.manager,
        tenantId,
        propertyId,
        reservationId,
      );

      if (refundAmount > Number(folio.totalPayments) + 0.01) {
        throw new BadRequestException('Refund amount cannot exceed total payments received');
      }

      const method = (dto.paymentMethod || 'CASH').toUpperCase();
      const receiptBase = `REF-${Date.now().toString().slice(-6)}`;
      const receiptNumber = dto.referenceNumber?.trim()
        ? `${receiptBase} (${dto.referenceNumber.trim()})`.slice(0, 60)
        : receiptBase;

      await queryRunner.manager.getRepository(FolioPayment).save({
        folioId: folio.id,
        paymentMethod: method.startsWith('REFUND_') ? method : `REFUND_${method}`,
        amount: Number((-refundAmount).toFixed(2)),
        receiptNumber,
      });

      folio.totalPayments = Number((Number(folio.totalPayments) - refundAmount).toFixed(2));
      this.syncFolioTotals(folio);
      const saved = await queryRunner.manager.getRepository(GuestFolio).save(folio);

      await queryRunner.manager.getRepository(AuditLog).save({
        tenantId,
        propertyId,
        userId,
        action: 'FOLIO_REFUND_ISSUED',
        entity: 'GuestFolio',
        entityId: folio.id,
        details: JSON.stringify({
          paymentMethod: method,
          amount: refundAmount,
          reason: dto.reason.trim(),
          receiptNumber,
        }),
      });

      await queryRunner.commitTransaction();

      try {
        this.eventsGateway.notifyFolioUpdate(propertyId, saved);
      } catch (err) {
        console.error('Failed to dispatch websocket event for refund:', err);
      }
      return saved;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ==========================================
  // 8. BOOKING COMMISSIONS (OPT-IN MODULE)
  // ==========================================
  async getCommissions(
    rawTenantId: string,
    rawPropertyId: string,
    filters?: {
      startDate?: string;
      endDate?: string;
      status?: string;
      search?: string;
    },
  ) {
    const { ds, tenantId, propertyId, context } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    if (
      !Array.isArray(context.modules) ||
      !context.modules.includes('pms_referral_commissions')
    ) {
      throw new BadRequestException('Booking Commissions module is not enabled for this tenant');
    }

    const qb = ds
      .getRepository(Reservation)
      .createQueryBuilder('res')
      .leftJoinAndSelect('res.guest', 'guest')
      .leftJoinAndSelect('res.room', 'room')
      .leftJoinAndSelect('res.roomType', 'roomType')
      .leftJoinAndSelect('res.reservationRooms', 'resRooms')
      .leftJoinAndSelect('resRooms.room', 'resRoomPhysical')
      .where('res.tenantId = :tenantId', { tenantId })
      .andWhere('res.propertyId = :propertyId', { propertyId })
      .andWhere('res.hasCommission = :hasCommission', { hasCommission: true });

    if (filters?.startDate) {
      qb.andWhere('res.checkInDate >= :startDate', { startDate: filters.startDate });
    }
    if (filters?.endDate) {
      qb.andWhere('res.checkInDate <= :endDate', { endDate: filters.endDate });
    }
    if (filters?.status && filters.status !== 'ALL') {
      qb.andWhere('res.commissionStatus = :status', { status: filters.status });
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      qb.andWhere(
        '(res.reservationNumber LIKE :q OR guest.fullName LIKE :q OR room.roomNumber LIKE :q OR res.commissionNotes LIKE :q)',
        { q },
      );
    }

    qb.orderBy('res.createdAt', 'DESC');
    const items = await qb.getMany();

    const totalBookings = items.length;
    let totalAmount = 0;
    let pendingAmount = 0;
    let paidAmount = 0;
    let pendingCount = 0;
    let paidCount = 0;

    for (const r of items) {
      const amt = Number(r.commissionAmount || 0);
      totalAmount += amt;
      if (r.commissionStatus === CommissionStatus.PAID) {
        paidAmount += amt;
        paidCount += 1;
      } else if (r.commissionStatus === CommissionStatus.PENDING) {
        pendingAmount += amt;
        pendingCount += 1;
      }
    }

    const prop = await ds.getRepository(Property).findOne({
      where: { id: propertyId, tenantId },
    });

    return {
      property: prop
        ? {
            id: prop.id,
            name: prop.name,
            currency: prop.currency || 'LKR',
          }
        : null,
      summary: {
        totalBookings,
        totalAmount: Number(totalAmount.toFixed(2)),
        pendingAmount: Number(pendingAmount.toFixed(2)),
        paidAmount: Number(paidAmount.toFixed(2)),
        pendingCount,
        paidCount,
      },
      items: items.map((r) => {
        const roomNumbers =
          r.reservationRooms && r.reservationRooms.length > 0
            ? r.reservationRooms
                .map((rr) => rr.room?.roomNumber)
                .filter((n): n is string => Boolean(n))
            : r.room?.roomNumber
            ? [r.room.roomNumber]
            : [];
        return {
          id: r.id,
          reservationNumber: r.reservationNumber,
          guestName: r.guest?.fullName || 'Guest',
          roomNumbers,
          roomTypeName: r.roomType?.name || 'Standard',
          checkInDate: r.checkInDate,
          checkOutDate: r.checkOutDate,
          stayStatus: r.status,
          totalLodging: Number(r.totalAmount || 0),
          hasCommission: r.hasCommission,
          commissionAmount: Number(r.commissionAmount || 0),
          commissionStatus: r.commissionStatus,
          commissionPaidAt: r.commissionPaidAt,
          commissionNotes: r.commissionNotes,
          createdAt: r.createdAt,
        };
      }),
    };
  }

  async updateReservationCommission(
    rawTenantId: string,
    rawPropertyId: string,
    reservationId: string,
    dto: {
      hasCommission?: boolean;
      commissionAmount?: number | string | null;
      commissionStatus?: 'NONE' | 'PENDING' | 'PAID';
      commissionNotes?: string | null;
    },
    userId: string,
  ) {
    const { ds, tenantId, propertyId, context } = await this.tenantConn.resolveTenantScope(
      rawTenantId,
      rawPropertyId,
    );
    if (
      !Array.isArray(context.modules) ||
      !context.modules.includes('pms_referral_commissions')
    ) {
      throw new BadRequestException('Booking Commissions module is not enabled for this tenant');
    }

    const resRepo = ds.getRepository(Reservation);
    const reservation = await resRepo.findOne({
      where: { id: reservationId, tenantId, propertyId },
    });
    if (!reservation) throw new NotFoundException('Reservation not found');

    if (dto.hasCommission === false || dto.commissionStatus === 'NONE') {
      reservation.hasCommission = false;
      reservation.commissionAmount = 0;
      reservation.commissionStatus = CommissionStatus.NONE;
      reservation.commissionPaidAt = null;
      reservation.commissionNotes = null;
    } else {
      reservation.hasCommission = true;
      if (
        dto.commissionAmount !== undefined &&
        dto.commissionAmount !== null &&
        String(dto.commissionAmount).trim() !== ''
      ) {
        const parsed = Number(dto.commissionAmount);
        if (isNaN(parsed) || parsed < 0) {
          throw new BadRequestException('Commission amount must be a non-negative number');
        }
        reservation.commissionAmount = Number(parsed.toFixed(2));
      } else if (!Number(reservation.commissionAmount)) {
        reservation.commissionAmount = 500;
      }

      if (dto.commissionStatus === 'PAID') {
        reservation.commissionStatus = CommissionStatus.PAID;
        reservation.commissionPaidAt = reservation.commissionPaidAt || new Date();
      } else if (dto.commissionStatus === 'PENDING') {
        reservation.commissionStatus = CommissionStatus.PENDING;
        reservation.commissionPaidAt = null;
      } else if (reservation.commissionStatus === CommissionStatus.NONE) {
        reservation.commissionStatus = CommissionStatus.PENDING;
      }

      if (dto.commissionNotes !== undefined) {
        reservation.commissionNotes = dto.commissionNotes?.trim() || null;
      }
    }

    const saved = await resRepo.save(reservation);

    await ds.getRepository(AuditLog).save({
      tenantId,
      propertyId,
      userId,
      action: 'BOOKING_COMMISSION_UPDATED',
      entity: 'Reservation',
      entityId: saved.id,
      details: JSON.stringify({
        reservationNumber: saved.reservationNumber,
        hasCommission: saved.hasCommission,
        commissionAmount: Number(saved.commissionAmount),
        commissionStatus: saved.commissionStatus,
      }),
    });

    return saved;
  }
}
