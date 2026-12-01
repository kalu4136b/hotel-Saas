import { Test, TestingModule } from '@nestjs/testing';
import { PmsService } from './pms.service';
import { TenantConnectionManager } from '../database/tenant-connection-manager.service';
import { EventsGateway } from '../events/events.gateway';
import {
  RoomType,
  Room,
  RoomStatus,
  CleanlinessStatus,
  Guest,
  Reservation,
  ReservationStatus,
  GuestFolio,
  FolioStatus,
  FolioItem,
  FolioChargeType,
  FolioPayment,
  Property,
} from '../entities';
import { BadRequestException, ConflictException } from '@nestjs/common';

describe('PmsService — Unit & Operational State Machine Tests', () => {
  let service: PmsService;
  let mockDataSource: any;
  let mockTenantConn: any;
  let mockEventsGateway: any;
  let mockQueryRunner: any;

  const tenantId = 'tenant-123';
  const propertyId = 'prop-456';
  const userId = 'user-789';

  beforeEach(async () => {
    mockQueryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        getRepository: jest.fn(),
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };

    mockDataSource = {
      getRepository: jest.fn(),
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
    };

    mockTenantConn = {
      resolveTenantScope: jest.fn().mockResolvedValue({
        ds: mockDataSource,
        tenantId,
        propertyId,
        isDedicated: false,
        context: { tenantId, propertyId, slug: 'test', storageMode: 'SHARED' },
      }),
    };

    mockEventsGateway = {
      notifyRoomStatusUpdate: jest.fn(),
      notifyFolioUpdate: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PmsService,
        { provide: TenantConnectionManager, useValue: mockTenantConn },
        { provide: EventsGateway, useValue: mockEventsGateway },
      ],
    }).compile();

    service = module.get<PmsService>(PmsService);
  });

  describe('1. Room Management & Housekeeping State Machine', () => {
    it('should prevent creating a room with duplicate roomNumber on the same property', async () => {
      const roomTypeRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'type-1', name: 'Deluxe' }),
      };
      const roomRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'existing-room-id', roomNumber: '101' }),
      };
      mockDataSource.getRepository.mockImplementation((entity: any) => {
        if (entity === RoomType) return roomTypeRepo;
        if (entity === Room) return roomRepo;
        return {};
      });

      await expect(
        service.createRoom(tenantId, propertyId, {
          roomTypeId: 'type-1',
          roomNumber: '101',
          floor: 1,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should transition room cleanliness status and emit WebSocket update', async () => {
      const mockRoom = {
        id: 'room-1',
        tenantId,
        propertyId,
        roomNumber: '101',
        cleanlinessStatus: CleanlinessStatus.DIRTY,
      };
      const mockRepo = {
        findOne: jest.fn().mockResolvedValue(mockRoom),
        save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
      };
      mockDataSource.getRepository.mockReturnValue(mockRepo);

      const updated = await service.updateCleanliness(
        tenantId,
        propertyId,
        'room-1',
        CleanlinessStatus.INSPECTED,
      );

      expect(updated.cleanlinessStatus).toBe(CleanlinessStatus.INSPECTED);
      expect(mockEventsGateway.notifyRoomStatusUpdate).toHaveBeenCalledWith(
        propertyId,
        expect.objectContaining({ cleanlinessStatus: CleanlinessStatus.INSPECTED }),
      );
    });
  });

  describe('2. Reservation Creation & Date Validation', () => {
    it('should reject reservations where checkOutDate is on or before checkInDate', async () => {
      const guestRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'guest-1', fullName: 'John Doe' }),
      };
      const roomTypeRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'type-1', basePricePerNight: 200 }),
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Guest) return guestRepo;
        if (entity === RoomType) return roomTypeRepo;
        return { count: jest.fn().mockResolvedValue(0) };
      });

      await expect(
        service.createReservation(
          tenantId,
          propertyId,
          {
            guestName: 'John Doe',
            roomTypeId: 'type-1',
            checkInDate: '2026-10-15',
            checkOutDate: '2026-10-10',
          },
          userId,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('should calculate nights and total amount accurately for valid dates', async () => {
      const guest = { id: 'guest-1', fullName: 'John Doe' };
      const roomType = { id: 'type-1', basePricePerNight: 250 };

      const guestRepo = { findOne: jest.fn().mockResolvedValue(guest) };
      const roomTypeRepo = { findOne: jest.fn().mockResolvedValue(roomType) };
      const resRepo = {
        count: jest.fn().mockResolvedValue(5),
        create: jest.fn().mockImplementation((dto) => dto),
        save: jest.fn().mockImplementation((r) => Promise.resolve({ ...r, id: 'res-new' })),
      };
      const auditRepo = { save: jest.fn().mockResolvedValue({}) };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Guest) return guestRepo;
        if (entity === RoomType) return roomTypeRepo;
        if (entity === Reservation) return resRepo;
        return auditRepo;
      });

      const res = await service.createReservation(
        tenantId,
        propertyId,
        {
          guestName: 'John Doe',
          roomTypeId: 'type-1',
          checkInDate: '2026-10-10',
          checkOutDate: '2026-10-14',
        },
        userId,
      );

      expect(res.nightsCount).toBe(4);
      expect(res.nightlyRate).toBe(250);
      expect(res.totalAmount).toBe(1000);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });
  });

  describe('3. Check-In, Walk-In & Tax/Service Charge Folio Generation', () => {
    it('should reject check-in if the room is marked DIRTY or IN_CLEANING', async () => {
      const reservation = {
        id: 'res-1',
        tenantId,
        propertyId,
        status: ReservationStatus.CONFIRMED,
        roomId: 'room-dirty',
        guest: { fullName: 'Alice' },
      };
      const room = {
        id: 'room-dirty',
        roomNumber: '104',
        status: RoomStatus.AVAILABLE,
        cleanlinessStatus: CleanlinessStatus.DIRTY,
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Reservation) return { findOne: jest.fn().mockResolvedValue(reservation) };
        if (entity === Room) return { findOne: jest.fn().mockResolvedValue(room) };
        return {};
      });

      await expect(
        service.checkIn(tenantId, propertyId, 'res-1', 'room-dirty', userId),
      ).rejects.toThrow(BadRequestException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('should reject check-in if the room is already OCCUPIED by another guest', async () => {
      const reservation = {
        id: 'res-1',
        tenantId,
        propertyId,
        status: ReservationStatus.CONFIRMED,
        roomId: null,
      };
      const room = {
        id: 'room-occ',
        roomNumber: '105',
        status: RoomStatus.OCCUPIED,
        cleanlinessStatus: CleanlinessStatus.CLEAN,
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Reservation) return { findOne: jest.fn().mockResolvedValue(reservation) };
        if (entity === Room) return { findOne: jest.fn().mockResolvedValue(room) };
        return {};
      });

      await expect(
        service.checkIn(tenantId, propertyId, 'res-1', 'room-occ', userId),
      ).rejects.toThrow(BadRequestException);
    });

    it('should check in a guest and open folio with property tax and service charge', async () => {
      const reservation = {
        id: 'res-1',
        tenantId,
        propertyId,
        reservationNumber: 'BK-9050',
        guestId: 'guest-1',
        status: ReservationStatus.CONFIRMED,
        roomId: 'room-clean',
        nightsCount: 3,
        nightlyRate: 200,
        totalAmount: 600,
        depositPaid: 100,
        guest: { fullName: 'Bob Martin' },
      };
      const room = {
        id: 'room-clean',
        roomNumber: '202',
        status: RoomStatus.AVAILABLE,
        cleanlinessStatus: CleanlinessStatus.CLEAN,
      };
      const property = {
        id: propertyId,
        currency: 'LKR',
        defaultTaxRate: 10,
        serviceChargeRate: 10,
      };

      const folioItemRepo = { save: jest.fn().mockResolvedValue({}) };
      const folioPaymentRepo = { save: jest.fn().mockResolvedValue({}) };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Reservation) {
          return {
            findOne: jest.fn().mockResolvedValue(reservation),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === Room) {
          return {
            findOne: jest.fn().mockResolvedValue(room),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockImplementation((f) => ({ ...f, id: 'folio-1' })),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === FolioItem) return folioItemRepo;
        if (entity === FolioPayment) return folioPaymentRepo;
        if (entity === Property) return { findOne: jest.fn().mockResolvedValue(property) };
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const result = await service.checkIn(tenantId, propertyId, 'res-1', 'room-clean', userId);

      expect(room.status).toBe(RoomStatus.OCCUPIED);
      expect(result.reservation.status).toBe(ReservationStatus.CHECKED_IN);
      // 600 + 60 (10% tax) + 60 (10% service charge) = 720
      expect(result.folio.totalCharges).toBe(720);
      expect(result.folio.totalPayments).toBe(100);
      expect(result.folio.balanceDue).toBe(620);
      expect(result.folio.status).toBe(FolioStatus.OPEN);
      expect(folioItemRepo.save).toHaveBeenCalledTimes(3);
      expect(mockEventsGateway.notifyRoomStatusUpdate).toHaveBeenCalled();
    });

    it('should execute walkInCheckIn atomically for an available clean room', async () => {
      const property = {
        id: propertyId,
        currency: 'LKR',
        timezone: 'Asia/Colombo',
        defaultTaxRate: 10,
        serviceChargeRate: 0,
      };
      const room = {
        id: 'room-101',
        roomNumber: '101',
        roomTypeId: 'type-1',
        status: RoomStatus.AVAILABLE,
        cleanlinessStatus: CleanlinessStatus.INSPECTED,
        roomType: { basePricePerNight: 10000 },
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Property) return { findOne: jest.fn().mockResolvedValue(property) };
        if (entity === Room) {
          return {
            findOne: jest.fn().mockResolvedValue(room),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === Guest) {
          return {
            findOne: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockImplementation((g) => ({ ...g, id: 'guest-walkin' })),
            save: jest.fn().mockImplementation((g) => Promise.resolve(g)),
          };
        }
        if (entity === Reservation) {
          return {
            count: jest.fn().mockResolvedValue(1),
            create: jest.fn().mockImplementation((r) => ({ ...r, id: 'res-walkin' })),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockImplementation((f) => ({ ...f, id: 'folio-walkin' })),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const result = await service.walkInCheckIn(
        tenantId,
        propertyId,
        {
          guestName: 'Walk In Guest',
          roomId: 'room-101',
          checkInDate: '2026-11-29',
          checkOutDate: '2026-12-01',
          depositPaid: 5000,
        },
        userId,
      );

      expect(result.reservation.source).toBe('WALK_IN');
      expect(result.reservation.status).toBe(ReservationStatus.CHECKED_IN);
      expect(result.folio.totalCharges).toBe(22000); // 2 nights * 10000 + 10% tax
      expect(result.folio.balanceDue).toBe(17000);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });
  });

  describe('4. Guest Folio Accounting, Voids, Discounts & Refunds', () => {
    it('should reopen a SETTLED folio to OPEN if a new charge creates an outstanding balance', async () => {
      const folio = {
        id: 'folio-1',
        tenantId,
        propertyId,
        reservationId: 'res-1',
        totalCharges: 500,
        totalPayments: 500,
        balanceDue: 0,
        status: FolioStatus.SETTLED,
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(folio),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === Reservation) {
          return { findOne: jest.fn().mockResolvedValue({ id: 'res-1', status: ReservationStatus.CHECKED_IN }) };
        }
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const updated = await service.postFolioCharge(tenantId, propertyId, 'res-1', {
        chargeType: FolioChargeType.RESTAURANT_POS,
        description: 'Room Service Dinner',
        amount: 85.5,
      });

      expect(updated.totalCharges).toBe(585.5);
      expect(updated.balanceDue).toBe(85.5);
      expect(updated.status).toBe(FolioStatus.OPEN);
      expect(mockEventsGateway.notifyFolioUpdate).toHaveBeenCalled();
    });

    it('should mark folio as SETTLED when full payment is received', async () => {
      const folio = {
        id: 'folio-1',
        tenantId,
        propertyId,
        reservationId: 'res-1',
        totalCharges: 250,
        totalPayments: 100,
        balanceDue: 150,
        status: FolioStatus.OPEN,
      };
      const qb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(12),
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(folio),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === Reservation) {
          return { findOne: jest.fn().mockResolvedValue({ id: 'res-1', status: ReservationStatus.CHECKED_IN }) };
        }
        if (entity === FolioPayment) {
          return {
            createQueryBuilder: jest.fn().mockReturnValue(qb),
            save: jest.fn().mockResolvedValue({}),
          };
        }
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const updated = await service.postFolioPayment(tenantId, propertyId, 'res-1', {
        paymentMethod: 'CARD',
        amount: 150,
      });

      expect(updated.totalPayments).toBe(250);
      expect(updated.balanceDue).toBe(0);
      expect(updated.status).toBe(FolioStatus.SETTLED);
    });

    it('should void a folio item by posting a reversal entry and reject duplicate voids', async () => {
      const folio = {
        id: 'folio-1',
        tenantId,
        propertyId,
        reservationId: 'res-1',
        totalCharges: 120,
        totalPayments: 0,
        balanceDue: 120,
        status: FolioStatus.OPEN,
      };
      const targetItem = {
        id: 'item-1',
        folioId: 'folio-1',
        chargeType: FolioChargeType.MINIBAR,
        description: 'Minibar Snacks',
        amount: 20,
        referenceId: null,
      };
      const itemRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(targetItem)
          .mockResolvedValueOnce(null) // not yet voided
          .mockResolvedValueOnce(targetItem)
          .mockResolvedValueOnce({ id: 'void-item-1', referenceId: 'VOID:item-1' }), // already voided
        save: jest.fn().mockResolvedValue({}),
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(folio),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === Reservation) {
          return { findOne: jest.fn().mockResolvedValue({ id: 'res-1', status: ReservationStatus.CHECKED_IN }) };
        }
        if (entity === FolioItem) return itemRepo;
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const updated = await service.voidFolioItem(
        tenantId,
        propertyId,
        'res-1',
        'item-1',
        'Guest disputed charge',
        userId,
      );

      expect(updated.totalCharges).toBe(100);
      expect(updated.balanceDue).toBe(100);
      expect(itemRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: -20,
          referenceId: 'VOID:item-1',
        }),
      );

      await expect(
        service.voidFolioItem(tenantId, propertyId, 'res-1', 'item-1', 'Retry', userId),
      ).rejects.toThrow(BadRequestException);
    });

    it('should apply a folio discount and issue a refund correctly', async () => {
      const folio = {
        id: 'folio-1',
        tenantId,
        propertyId,
        reservationId: 'res-1',
        totalCharges: 500,
        totalPayments: 500,
        balanceDue: 0,
        status: FolioStatus.SETTLED,
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(folio),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === Reservation) {
          return { findOne: jest.fn().mockResolvedValue({ id: 'res-1', status: ReservationStatus.CHECKED_IN }) };
        }
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const afterDiscount = await service.applyFolioDiscount(
        tenantId,
        propertyId,
        'res-1',
        { amount: 50, reason: 'VIP courtesy allowance' },
        userId,
      );
      expect(afterDiscount.totalCharges).toBe(450);
      expect(afterDiscount.balanceDue).toBe(-50);
      expect(afterDiscount.status).toBe(FolioStatus.OPEN);

      const afterRefund = await service.postFolioRefund(
        tenantId,
        propertyId,
        'res-1',
        { paymentMethod: 'CASH', amount: 50, reason: 'Return overpayment credit' },
        userId,
      );
      expect(afterRefund.totalPayments).toBe(450);
      expect(afterRefund.balanceDue).toBe(0);
      expect(afterRefund.status).toBe(FolioStatus.SETTLED);
    });
  });

  describe('5. In-Stay Operations & Check-Out Lifecycle', () => {
    it('should move a checked-in guest to a clean room and mark old room DIRTY', async () => {
      const oldRoom = {
        id: 'room-1',
        roomNumber: '101',
        status: RoomStatus.OCCUPIED,
        cleanlinessStatus: CleanlinessStatus.CLEAN,
      };
      const newRoom = {
        id: 'room-2',
        roomNumber: '205',
        roomTypeId: 'type-2',
        status: RoomStatus.AVAILABLE,
        cleanlinessStatus: CleanlinessStatus.INSPECTED,
        roomType: { basePricePerNight: 300 },
      };
      const reservation = {
        id: 'res-1',
        tenantId,
        propertyId,
        reservationNumber: 'BK-9051',
        status: ReservationStatus.CHECKED_IN,
        roomId: 'room-1',
        roomTypeId: 'type-1',
        nightlyRate: 200,
        totalAmount: 400,
        checkInDate: '2026-11-29',
        checkOutDate: '2026-12-01',
        room: oldRoom,
      };
      const folio = {
        id: 'folio-1',
        reservationId: 'res-1',
        roomId: 'room-1',
        totalCharges: 440,
        totalPayments: 0,
        balanceDue: 440,
        status: FolioStatus.OPEN,
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Reservation) {
          return {
            findOne: jest.fn().mockResolvedValue(reservation),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === Room) {
          return {
            findOne: jest.fn().mockResolvedValue(newRoom),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(folio),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === Property) {
          return { findOne: jest.fn().mockResolvedValue({ defaultTaxRate: 10, serviceChargeRate: 0, timezone: 'Asia/Colombo' }) };
        }
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const res = await service.moveRoom(
        tenantId,
        propertyId,
        'res-1',
        { targetRoomId: 'room-2', reason: 'Upgrade request', adjustRate: false },
        userId,
      );

      expect(oldRoom.status).toBe(RoomStatus.AVAILABLE);
      expect(oldRoom.cleanlinessStatus).toBe(CleanlinessStatus.DIRTY);
      expect(newRoom.status).toBe(RoomStatus.OCCUPIED);
      expect(res.reservation.roomId).toBe('room-2');
      expect(res.folio?.roomId).toBe('room-2');
    });

    it('should block check-out if folio has an unpaid balance or unrefunded credit', async () => {
      const reservation = {
        id: 'res-1',
        tenantId,
        propertyId,
        status: ReservationStatus.CHECKED_IN,
        roomId: 'room-1',
      };
      const unpaidFolio = { reservationId: 'res-1', balanceDue: 45.0, status: FolioStatus.OPEN };
      const creditFolio = { reservationId: 'res-1', balanceDue: -25.0, status: FolioStatus.OPEN };

      const folioRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(unpaidFolio)
          .mockResolvedValueOnce(creditFolio),
      };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Reservation) return { findOne: jest.fn().mockResolvedValue(reservation) };
        if (entity === GuestFolio) return folioRepo;
        if (entity === Property) return { findOne: jest.fn().mockResolvedValue({ currency: 'LKR' }) };
        return {};
      });

      await expect(service.checkOut(tenantId, propertyId, 'res-1', userId)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.checkOut(tenantId, propertyId, 'res-1', userId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should successfully check out guest, settle folio, and release room as AVAILABLE + DIRTY', async () => {
      const reservation = {
        id: 'res-1',
        tenantId,
        propertyId,
        reservationNumber: 'BK-9055',
        status: ReservationStatus.CHECKED_IN,
        roomId: 'room-1',
        room: { roomNumber: '201' },
      };
      const folio = {
        reservationId: 'res-1',
        balanceDue: 0.0,
        status: FolioStatus.OPEN,
      };
      const roomRepo = { update: jest.fn().mockResolvedValue({}) };

      mockQueryRunner.manager.getRepository.mockImplementation((entity: any) => {
        if (entity === Reservation) {
          return {
            findOne: jest.fn().mockResolvedValue(reservation),
            save: jest.fn().mockImplementation((r) => Promise.resolve(r)),
          };
        }
        if (entity === GuestFolio) {
          return {
            findOne: jest.fn().mockResolvedValue(folio),
            save: jest.fn().mockImplementation((f) => Promise.resolve(f)),
          };
        }
        if (entity === Room) return roomRepo;
        if (entity === Property) return { findOne: jest.fn().mockResolvedValue({ currency: 'LKR' }) };
        return { save: jest.fn().mockResolvedValue({}) };
      });

      const result = await service.checkOut(tenantId, propertyId, 'res-1', userId);

      expect(result.success).toBe(true);
      expect(result.reservation.status).toBe(ReservationStatus.CHECKED_OUT);
      expect(folio.status).toBe(FolioStatus.SETTLED);
      expect(roomRepo.update).toHaveBeenCalledWith(
        { id: 'room-1', tenantId, propertyId },
        {
          status: RoomStatus.AVAILABLE,
          cleanlinessStatus: CleanlinessStatus.DIRTY,
        },
      );
      expect(mockEventsGateway.notifyRoomStatusUpdate).toHaveBeenCalledWith(
        propertyId,
        expect.objectContaining({
          status: RoomStatus.AVAILABLE,
          cleanlinessStatus: CleanlinessStatus.DIRTY,
        }),
      );
    });
  });

  describe('6. Daily Information Sheet Aggregation', () => {
    it('should generate daily information sheet with arrivals, departures, in-house, and transactions', async () => {
      const today = '2026-11-29';
      const prop = {
        id: propertyId,
        name: 'Horizon Resort',
        currency: 'LKR',
        timezone: 'Asia/Colombo',
        defaultTaxRate: 10,
        serviceChargeRate: 0,
      };
      const rooms = [
        { id: 'r1', roomNumber: '101', floor: 1, status: RoomStatus.OCCUPIED, cleanlinessStatus: CleanlinessStatus.CLEAN, roomType: { name: 'Deluxe' } },
        { id: 'r2', roomNumber: '102', floor: 1, status: RoomStatus.AVAILABLE, cleanlinessStatus: CleanlinessStatus.DIRTY, notes: 'Needs towels', roomType: { name: 'Deluxe' } },
      ];
      const reservations = [
        {
          id: 'res-inhouse',
          reservationNumber: 'BK-9001',
          status: ReservationStatus.CHECKED_IN,
          checkInDate: '2026-11-28',
          checkOutDate: '2026-11-30',
          nightsCount: 2,
          adultsCount: 2,
          childrenCount: 1,
          nightlyRate: 20000,
          totalAmount: 40000,
          depositPaid: 10000,
          source: 'DIRECT',
          guest: { fullName: 'Jane Doe', phone: '0771234567' },
          room: rooms[0],
          roomType: { name: 'Deluxe' },
        },
        {
          id: 'res-arriving',
          reservationNumber: 'BK-9002',
          status: ReservationStatus.CONFIRMED,
          checkInDate: today,
          checkOutDate: '2026-12-01',
          nightsCount: 2,
          adultsCount: 1,
          childrenCount: 0,
          nightlyRate: 20000,
          totalAmount: 40000,
          depositPaid: 0,
          source: 'BOOKING_COM',
          guest: { fullName: 'John Smith' },
          room: null,
          roomType: { name: 'Deluxe' },
        },
      ];
      const folios = [
        {
          id: 'fol-1',
          reservationId: 'res-inhouse',
          totalCharges: 44000,
          totalPayments: 10000,
          balanceDue: 34000,
          status: FolioStatus.OPEN,
        },
      ];
      const itemQb = {
        innerJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'fi-1',
            folioId: 'fol-1',
            chargeType: FolioChargeType.RESTAURANT_POS,
            description: 'Dinner POS #102',
            amount: 4500,
            referenceId: 'POS-102',
            postedAt: new Date('2026-11-29T13:00:00Z'),
            folio: { guest: { fullName: 'Jane Doe' }, room: { roomNumber: '101' }, reservation: { reservationNumber: 'BK-9001' } },
          },
        ]),
      };
      const payQb = {
        innerJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'fp-1',
            folioId: 'fol-1',
            paymentMethod: 'CARD',
            amount: 10000,
            receiptNumber: 'FOL-RCP-1001',
            paidAt: new Date('2026-11-29T10:00:00Z'),
            folio: { guest: { fullName: 'Jane Doe' }, room: { roomNumber: '101' }, reservation: { reservationNumber: 'BK-9001' } },
          },
        ]),
      };

      mockDataSource.getRepository.mockImplementation((entity: any) => {
        if (entity === Property) return { findOne: jest.fn().mockResolvedValue(prop) };
        if (entity === Room) return { find: jest.fn().mockResolvedValue(rooms) };
        if (entity === Reservation) return { find: jest.fn().mockResolvedValue(reservations) };
        if (entity === GuestFolio) return { find: jest.fn().mockResolvedValue(folios) };
        if (entity === FolioItem) return { createQueryBuilder: jest.fn().mockReturnValue(itemQb) };
        if (entity === FolioPayment) return { createQueryBuilder: jest.fn().mockReturnValue(payQb) };
        return {};
      });

      const sheet = await service.getDailyInformationSheet(tenantId, propertyId, today);

      expect(sheet.reportDate).toBe(today);
      expect(sheet.summary.totalRooms).toBe(2);
      expect(sheet.summary.pendingArrivalsCount).toBe(1);
      expect(sheet.summary.inHouseRoomsCount).toBe(1);
      expect(sheet.summary.inHouseAdults).toBe(2);
      expect(sheet.summary.inHouseChildren).toBe(1);
      expect(sheet.summary.posChargesPostedToday).toBe(4500);
      expect(sheet.summary.totalPaymentsToday).toBe(10000);
      expect(sheet.summary.openGuestLedgerBalance).toBe(34000);
      expect(sheet.sections.arrivals).toHaveLength(1);
      expect(sheet.sections.inHouse).toHaveLength(1);
      expect(sheet.sections.transactionsToday).toHaveLength(2);
      expect(sheet.sections.roomExceptions).toHaveLength(1);
    });
  });
});
