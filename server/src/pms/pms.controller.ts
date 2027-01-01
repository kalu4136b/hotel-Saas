import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermissions } from '../auth/permissions.guard';
import { PmsService } from './pms.service';
import { PosService } from '../pos/pos.service';
import { CleanlinessStatus, RoomStatus, FolioChargeType, ReservationStatus } from '../entities';

@Controller('api/pms')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('pms_hub', 'pms_rooms', 'pms_housekeeping', 'pms_reservations', 'pms_front_desk', 'pos')
export class PmsController {
  constructor(
    private readonly pmsService: PmsService,
    private readonly posService: PosService,
  ) {}

  private getPropId(req: any): string | undefined {
    return req.user?.propertyId || req.user?.property?.id;
  }

  private getUserId(req: any): string {
    return req.user?.id || req.user?.userId;
  }

  // 1. Room Types
  @Get('room-types')
  getRoomTypes(@Request() req: any) {
    return this.pmsService.getRoomTypes(req.user.tenantId, this.getPropId(req)!);
  }

  @Post('room-types')
  createRoomType(
    @Request() req: any,
    @Body()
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
    return this.pmsService.createRoomType(req.user.tenantId, this.getPropId(req)!, dto);
  }

  @Patch('room-types/:id')
  updateRoomType(
    @Request() req: any,
    @Param('id') roomTypeId: string,
    @Body()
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
    return this.pmsService.updateRoomType(
      req.user.tenantId,
      this.getPropId(req)!,
      roomTypeId,
      dto,
    );
  }

  // 2. Rooms & Cleanliness
  @Get('rooms')
  getRooms(@Request() req: any) {
    return this.pmsService.getRooms(req.user.tenantId, this.getPropId(req)!);
  }

  @Post('rooms')
  createRoom(
    @Request() req: any,
    @Body()
    dto: {
      roomTypeId: string;
      roomNumber: string;
      floor?: number;
      notes?: string;
    },
  ) {
    return this.pmsService.createRoom(req.user.tenantId, this.getPropId(req)!, dto);
  }

  @Patch('rooms/:id/cleanliness')
  updateCleanliness(
    @Request() req: any,
    @Param('id') roomId: string,
    @Body('status') status: CleanlinessStatus,
  ) {
    return this.pmsService.updateCleanliness(
      req.user.tenantId,
      this.getPropId(req)!,
      roomId,
      status,
    );
  }

  @Post('rooms/bulk-cleanliness')
  bulkUpdateCleanliness(
    @Request() req: any,
    @Body('roomIds') roomIds: string[],
    @Body('status') status: CleanlinessStatus,
  ) {
    return this.pmsService.bulkUpdateCleanliness(
      req.user.tenantId,
      this.getPropId(req)!,
      roomIds,
      status,
    );
  }

  @Patch('rooms/:id/notes')
  updateRoomNotes(
    @Request() req: any,
    @Param('id') roomId: string,
    @Body('notes') notes: string,
  ) {
    return this.pmsService.updateRoomNotes(
      req.user.tenantId,
      this.getPropId(req)!,
      roomId,
      notes,
    );
  }

  @Patch('rooms/:id/occupancy')
  updateOccupancy(
    @Request() req: any,
    @Param('id') roomId: string,
    @Body('status') status: RoomStatus,
  ) {
    return this.pmsService.updateOccupancyStatus(
      req.user.tenantId,
      this.getPropId(req)!,
      roomId,
      status,
    );
  }

  // 3. Guests
  @Get('guests')
  getGuests(@Request() req: any) {
    return this.pmsService.getGuests(req.user.tenantId, this.getPropId(req)!);
  }

  @Post('guests')
  createGuest(
    @Request() req: any,
    @Body()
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
    return this.pmsService.createGuest(req.user.tenantId, this.getPropId(req)!, dto);
  }

  // 4. Reservations
  @Get('reservations')
  getReservations(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.pmsService.getReservations(
      req.user.tenantId,
      this.getPropId(req)!,
      status,
      search,
    );
  }

  @Post('reservations')
  createReservation(
    @Request() req: any,
    @Body()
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
  ) {
    return this.pmsService.createReservation(
      req.user.tenantId,
      this.getPropId(req)!,
      dto,
      this.getUserId(req),
    );
  }

  // 5. Check-In, Walk-In, Check-Out & In-Stay Lifecycle
  @RequirePermissions('pms_front_desk', 'pms_hub')
  @Get('front-desk/overview')
  getFrontDeskOverview(@Request() req: any) {
    return this.pmsService.getFrontDeskOverview(
      req.user.tenantId,
      this.getPropId(req)!,
    );
  }

  @RequirePermissions('pms_front_desk')
  @Get('front-desk/daily-sheet')
  getDailyInformationSheet(
    @Request() req: any,
    @Query('date') date?: string,
  ) {
    return this.pmsService.getDailyInformationSheet(
      req.user.tenantId,
      this.getPropId(req)!,
      date,
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('front-desk/walk-in')
  walkInCheckIn(
    @Request() req: any,
    @Body()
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
  ) {
    return this.pmsService.walkInCheckIn(
      req.user.tenantId,
      this.getPropId(req)!,
      dto,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('reservations/:id/check-in')
  checkIn(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Body()
    dto: {
      roomId?: string;
      reservationRoomId?: string;
      roomAssignments?: Array<{ reservationRoomId: string; roomId: string }>;
      passportOrId?: string;
      nationality?: string;
      phone?: string;
      email?: string;
      homeAddress?: string;
      specialRequests?: string;
      additionalGuestIds?: { idNumber: string; guestName?: string }[];
    },
  ) {
    return this.pmsService.checkIn(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto.roomId,
      this.getUserId(req),
      {
        passportOrId: dto.passportOrId,
        nationality: dto.nationality,
        phone: dto.phone,
        email: dto.email,
        homeAddress: dto.homeAddress,
        specialRequests: dto.specialRequests,
        additionalGuestIds: dto.additionalGuestIds,
        reservationRoomId: dto.reservationRoomId,
        roomAssignments: dto.roomAssignments,
      },
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('reservations/:id/check-out')
  checkOut(
    @Request() req: any,
    @Param('id') reservationId: string,
  ) {
    return this.pmsService.checkOut(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('reservations/:id/rooms/:reservationRoomId/check-out')
  checkOutRoom(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Param('reservationRoomId') reservationRoomId: string,
  ) {
    return this.pmsService.checkOutRoom(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      reservationRoomId,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('reservations/:id/move-room')
  moveRoom(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Body()
    dto: {
      targetRoomId: string;
      reservationRoomId?: string;
      reason?: string;
      adjustRate?: boolean;
    },
  ) {
    return this.pmsService.moveRoom(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk', 'pms_reservations')
  @Patch('reservations/:id/dates')
  adjustStayDates(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Body()
    dto: {
      checkOutDate: string;
      checkOutTime?: string;
      customTotalAmount?: number | string | null;
      reason?: string;
    },
  ) {
    return this.pmsService.adjustStayDates(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk', 'pms_reservations')
  @Post('reservations/:id/cancel')
  cancelReservation(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Body('reason') reason?: string,
  ) {
    return this.pmsService.cancelOrNoShowReservation(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      ReservationStatus.CANCELLED,
      reason,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk', 'pms_reservations')
  @Post('reservations/:id/no-show')
  markNoShow(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Body('reason') reason?: string,
  ) {
    return this.pmsService.cancelOrNoShowReservation(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      ReservationStatus.NO_SHOW,
      reason,
      this.getUserId(req),
    );
  }

  // 6. Folios & In-Room Charges
  @RequirePermissions('pms_front_desk')
  @Get('folios/:reservationId')
  getFolio(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
  ) {
    return this.pmsService.getFolio(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('folios/:reservationId/charges')
  postFolioCharge(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
    @Body()
    dto: {
      chargeType: FolioChargeType;
      description: string;
      amount: number;
      referenceId?: string;
      quantity?: number;
    },
  ) {
    return this.pmsService.postFolioCharge(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('folios/:reservationId/pos-charge')
  postFolioPosCharge(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
    @Body()
    dto: {
      items: Array<{ productId: string; quantity: number; notes?: string }>;
      roomId?: string;
      sendToKitchen?: boolean;
      notes?: string;
    },
  ) {
    return this.posService.createRoomServiceFolioCharge(
      reservationId,
      dto,
      this.getUserId(req),
      req.user.tenantId,
      this.getPropId(req)!,
    );
  }

  @RequirePermissions('pms_front_desk')
  @Post('folios/:reservationId/payments')
  postFolioPayment(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
    @Body()
    dto: {
      paymentMethod: string;
      amount: number;
      receiptNumber?: string;
      referenceNumber?: string;
      notes?: string;
    },
  ) {
    return this.pmsService.postFolioPayment(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_folio_adjustments')
  @Post('folios/:reservationId/items/:itemId/void')
  voidFolioItem(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
    @Param('itemId') itemId: string,
    @Body('reason') reason: string,
  ) {
    return this.pmsService.voidFolioItem(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      itemId,
      reason,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_folio_adjustments')
  @Post('folios/:reservationId/discounts')
  applyFolioDiscount(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
    @Body() dto: { amount: number; reason: string },
  ) {
    return this.pmsService.applyFolioDiscount(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }

  @RequirePermissions('pms_folio_adjustments')
  @Post('folios/:reservationId/refunds')
  postFolioRefund(
    @Request() req: any,
    @Param('reservationId') reservationId: string,
    @Body()
    dto: {
      paymentMethod: string;
      amount: number;
      reason: string;
      referenceNumber?: string;
    },
  ) {
    return this.pmsService.postFolioRefund(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }

  // 7. Booking Commissions (Opt-In Module)
  @RequirePermissions('pms_front_desk', 'pms_reservations', 'reports')
  @Get('commissions')
  getCommissions(
    @Request() req: any,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.pmsService.getCommissions(
      req.user.tenantId,
      this.getPropId(req)!,
      { startDate, endDate, status, search },
    );
  }

  @RequirePermissions('pms_front_desk', 'pms_reservations')
  @Patch('reservations/:id/commission')
  updateReservationCommission(
    @Request() req: any,
    @Param('id') reservationId: string,
    @Body()
    dto: {
      hasCommission?: boolean;
      commissionAmount?: number | string | null;
      commissionStatus?: 'NONE' | 'PENDING' | 'PAID';
      commissionNotes?: string | null;
    },
  ) {
    return this.pmsService.updateReservationCommission(
      req.user.tenantId,
      this.getPropId(req)!,
      reservationId,
      dto,
      this.getUserId(req),
    );
  }
}
