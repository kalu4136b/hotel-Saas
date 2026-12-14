'use client';

// PMS & Front Desk Operations Command Center
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import DashboardLayout from '@/components/DashboardLayout';
import { pmsApi, authStorage } from '@/lib/api';
import { getUserPermissions } from '@/lib/permissions';
import { useTenantModule } from '@/lib/useTenantModule';
import { getSocket } from '@/lib/socket';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import WalkInCheckInModal from './front-desk/components/WalkInCheckInModal';
import GuestFolioModal from './front-desk/components/GuestFolioModal';
import {
  FrontDeskOverview,
  FrontDeskRoom,
  GuestFolioDetail,
  getErrorMessage,
} from './front-desk/components/frontDeskUtils';
import PmsOperationalHeader from './components/PmsOperationalHeader';
import PmsKpiStrip from './components/PmsKpiStrip';
import PmsNeedsAttention from './components/PmsNeedsAttention';
import PmsGuestOperationsBoard, {
  GuestBoardTab,
} from './components/PmsGuestOperationsBoard';
import PmsRoomStatusBoard from './components/PmsRoomStatusBoard';
import PmsSidebarPanels from './components/PmsSidebarPanels';
import {
  OperationalAlert,
  buildOperationalAlerts,
  computeDayMovements,
  computeRoomReadiness,
} from './components/pmsHubTypes';

export default function PMSDashboardHub() {
  const router = useRouter();
  const [overview, setOverview] = useState<FrontDeskOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // Interactive UI state
  const [activeGuestTab, setActiveGuestTab] = useState<GuestBoardTab>('ARRIVALS');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);

  // Folio modal state (reusing existing GuestFolioModal)
  const [folioModalOpen, setFolioModalOpen] = useState(false);
  const [activeFolio, setActiveFolio] = useState<GuestFolioDetail | null>(null);
  const [loadingFolio, setLoadingFolio] = useState(false);
  const activeFolioResIdRef = useRef<string | null>(null);

  // Toast feedback
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Permission & module checks
  const [perms, setPerms] = useState({
    canFrontDesk: false,
    canReservations: false,
    canManageRooms: false,
    canHousekeeping: false,
    canAdjustFolio: false,
  });
  const aiEnabled = useTenantModule('ai_copilot');

  useEffect(() => {
    const user = authStorage.getTenantUser() || authStorage.getUser('tenant');
    if (!user) return;
    const list = getUserPermissions(user);
    const isAdmin = user.role === 'TENANT_ADMIN' || user.role === 'SUPER_ADMIN';
    setPerms({
      canFrontDesk: isAdmin || list.includes('pms_front_desk'),
      canReservations: isAdmin || list.includes('pms_reservations'),
      canManageRooms: isAdmin || list.includes('pms_rooms'),
      canHousekeeping:
        isAdmin || list.includes('pms_housekeeping') || list.includes('pms_rooms'),
      canAdjustFolio: isAdmin || list.includes('pms_folio_adjustments'),
    });
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data: FrontDeskOverview = await pmsApi.getFrontDeskOverview();
      setOverview(data);
      setLastSyncedAt(new Date());
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load PMS operations data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const openFolioModal = useCallback(
    async (reservationId: string) => {
      activeFolioResIdRef.current = reservationId;
      setLoadingFolio(true);
      setFolioModalOpen(true);
      try {
        const folio: GuestFolioDetail = await pmsApi.getFolio(reservationId);
        setActiveFolio(folio);
      } catch (err: unknown) {
        showToast('error', 'Failed to load guest folio: ' + getErrorMessage(err));
        setFolioModalOpen(false);
        activeFolioResIdRef.current = null;
      } finally {
        setLoadingFolio(false);
      }
    },
    [showToast],
  );

  const refreshActiveFolio = useCallback(async (reservationId: string) => {
    try {
      const folio: GuestFolioDetail = await pmsApi.getFolio(reservationId);
      setActiveFolio(folio);
    } catch {
      // ignore background refresh error
    }
  }, []);

  useEffect(() => {
    fetchOverview();

    const socket = getSocket();
    if (!socket) return;

    const onRoomUpdate = (updatedRoom: Partial<FrontDeskRoom> & { id: string }) => {
      setOverview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          rooms: prev.rooms.map((r) =>
            r.id === updatedRoom.id ? { ...r, ...updatedRoom } : r,
          ),
        };
      });
      setLastSyncedAt(new Date());
    };

    const onFolioUpdated = () => {
      fetchOverview();
      if (activeFolioResIdRef.current) {
        refreshActiveFolio(activeFolioResIdRef.current);
      }
    };

    socket.on('room:updated', onRoomUpdate);
    socket.on('events:folio:updated', onFolioUpdated);
    return () => {
      socket.off('room:updated', onRoomUpdate);
      socket.off('events:folio:updated', onFolioUpdated);
    };
  }, [fetchOverview, refreshActiveFolio]);

  const todayDate = useMemo(
    () => overview?.todayDate || new Date().toISOString().split('T')[0],
    [overview?.todayDate],
  );
  const rooms = useMemo(() => overview?.rooms || [], [overview?.rooms]);
  const reservations = useMemo(
    () => overview?.reservations || [],
    [overview?.reservations],
  );
  const roomsById = useMemo(
    () => new Map<string, FrontDeskRoom>(rooms.map((r) => [r.id, r])),
    [rooms],
  );

  const readiness = useMemo(() => computeRoomReadiness(rooms), [rooms]);
  const movements = useMemo(
    () => computeDayMovements(reservations, todayDate),
    [reservations, todayDate],
  );
  const alerts = useMemo(() => {
    if (!overview) return [];
    return buildOperationalAlerts(
      overview,
      movements,
      perms.canFrontDesk,
      perms.canManageRooms || perms.canHousekeeping,
    );
  }, [overview, movements, perms.canFrontDesk, perms.canManageRooms, perms.canHousekeeping]);

  const handleTriggerAlert = (alert: OperationalAlert) => {
    if (alert.actionType === 'OPEN_FOLIO' && alert.reservationId && perms.canFrontDesk) {
      openFolioModal(alert.reservationId);
      return;
    }
    if (alert.actionType === 'INSPECT_ROOM' && alert.roomId) {
      setSelectedRoomId(alert.roomId);
      return;
    }
    if (alert.href) {
      router.push(alert.href);
    }
  };

  const scrollToElement = (id: string) => {
    if (typeof document !== 'undefined') {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activeProperty = useMemo(() => {
    if (overview?.property) return overview.property;
    const stored = authStorage.getProperty();
    if (!stored) return null;
    return {
      id: stored.id,
      name: stored.name,
      currency: stored.currency || 'LKR',
      timezone: 'Asia/Colombo',
      defaultTaxRate: Number(stored.defaultTaxRate ?? 10),
      serviceChargeRate: 0,
    };
  }, [overview?.property]);

  return (
    <DashboardLayout>
      <div className="space-y-4 max-w-[1440px] mx-auto pb-12">
        {/* Feedback Toast */}
        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] underline ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Section A: Compact Operational Header */}
        <PmsOperationalHeader
          property={activeProperty}
          todayDate={todayDate}
          lastSyncedAt={lastSyncedAt}
          loading={loading}
          canFrontDesk={perms.canFrontDesk}
          canReservations={perms.canReservations}
          onRefresh={fetchOverview}
          onOpenWalkIn={() => setWalkInOpen(true)}
        />

        {/* Error State */}
        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-semibold">{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchOverview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100/50 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Initial Loading Skeleton */}
        {loading && !overview ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse"
                />
              ))}
            </div>
            <div className="h-56 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
          </div>
        ) : (
          <>
            {/* Section B: Primary Operational KPIs */}
            <PmsKpiStrip
              readiness={readiness}
              movements={movements}
              onSelectArrivals={() => {
                setActiveGuestTab('ARRIVALS');
                scrollToElement('pms-guest-ops-board');
              }}
              onSelectDepartures={() => {
                setActiveGuestTab('DEPARTURES');
                scrollToElement('pms-guest-ops-board');
              }}
              onSelectInHouse={() => {
                setActiveGuestTab('IN_HOUSE');
                scrollToElement('pms-guest-ops-board');
              }}
              onJumpToRoomBoard={() => scrollToElement('pms-room-status-board')}
            />

            {/* Main Operational Grid: Left (Primary Ops) + Right (Quick Actions, In-House, AI) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left 8 Columns: Needs Attention, Guest Ops Board, Room Status Board */}
              <div className="lg:col-span-8 space-y-4 min-w-0">
                {/* Section C: Needs Attention */}
                <PmsNeedsAttention
                  alerts={alerts}
                  onTriggerAlert={handleTriggerAlert}
                />

                {/* Section D: Today's Arrivals & Departures Board */}
                <div id="pms-guest-ops-board">
                  <PmsGuestOperationsBoard
                    activeTab={activeGuestTab}
                    onTabChange={setActiveGuestTab}
                    movements={movements}
                    roomsById={roomsById}
                    todayDate={todayDate}
                    currency={overview?.property?.currency}
                    canFrontDesk={perms.canFrontDesk}
                    onOpenFolio={openFolioModal}
                  />
                </div>

                {/* Section E: Room Status Board & Contextual Drawer */}
                <PmsRoomStatusBoard
                  rooms={rooms}
                  reservations={reservations}
                  currency={overview?.property?.currency}
                  canManageRooms={perms.canManageRooms}
                  canHousekeeping={perms.canHousekeeping}
                  canFrontDesk={perms.canFrontDesk}
                  selectedRoomId={selectedRoomId}
                  onSelectRoom={setSelectedRoomId}
                  onOpenFolio={openFolioModal}
                  onRoomMutated={fetchOverview}
                />
              </div>

              {/* Right 4 Columns: Quick Actions, In-House Activity, AI Summary, Ledger Snapshot */}
              <div className="lg:col-span-4 min-w-0">
                <PmsSidebarPanels
                  readiness={readiness}
                  movements={movements}
                  kpis={overview?.kpis || {}}
                  todayDate={todayDate}
                  currency={overview?.property?.currency}
                  canFrontDesk={perms.canFrontDesk}
                  canReservations={perms.canReservations}
                  canManageRooms={perms.canManageRooms}
                  canHousekeeping={perms.canHousekeeping}
                  aiEnabled={aiEnabled}
                  onOpenWalkIn={() => setWalkInOpen(true)}
                  onOpenFolio={openFolioModal}
                  onSelectArrivalsTab={() => {
                    setActiveGuestTab('ARRIVALS');
                    scrollToElement('pms-guest-ops-board');
                  }}
                />
              </div>
            </div>
          </>
        )}

        {/* Reused Walk-In Direct Check-In Modal */}
        {perms.canFrontDesk && (
          <WalkInCheckInModal
            open={walkInOpen}
            rooms={rooms}
            currency={overview?.property?.currency}
            todayDate={todayDate}
            onClose={() => setWalkInOpen(false)}
            onSuccess={async (reservationId) => {
              setWalkInOpen(false);
              await fetchOverview();
              showToast('success', 'Walk-in guest checked in and folio opened.');
              await openFolioModal(reservationId);
            }}
          />
        )}

        {/* Reused Guest Folio Modal */}
        {perms.canFrontDesk && (
          <GuestFolioModal
            open={folioModalOpen}
            folio={activeFolio}
            loading={loadingFolio}
            fallbackCurrency={overview?.property?.currency}
            canAdjustFolio={perms.canAdjustFolio}
            onClose={() => {
              setFolioModalOpen(false);
              setActiveFolio(null);
              activeFolioResIdRef.current = null;
            }}
            onRefreshFolio={refreshActiveFolio}
            onReloadOverview={fetchOverview}
            onOpenMoveRoom={(res) => {
              setFolioModalOpen(false);
              router.push(`/dashboard/pms/front-desk?resId=${res.id}`);
            }}
            onOpenAdjustDates={(res) => {
              setFolioModalOpen(false);
              router.push(`/dashboard/pms/front-desk?resId=${res.id}`);
            }}
            onFeedback={showToast}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
