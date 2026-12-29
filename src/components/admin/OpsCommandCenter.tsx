import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axiosClient, { extractErrorMessage } from '../../api/axiosClient';
import {
  DeliveryAssignmentResponseDto,
  DeliveryAssignmentStatus,
  FseShopResponseDto,
  FseVisitResponseDto,
  HubResponseDto,
  OpsRole,
  OpsStaffResponseDto,
  OpsVehicleType,
  OrderResponseDto,
  RiderCashSummaryDto,
  ShopKycStatus,
} from '../../types/api';
import {
  AlertTriangle,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  Edit3,
  ExternalLink,
  KeyRound,
  Loader2,
  MapPin,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Truck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';

interface OpsCommandCenterProps {
  orders: OrderResponseDto[];
  preselectedOrderId?: number | null;
  onClearPreselectedOrder?: () => void;
  onOrdersChanged?: () => void;
  onToast?: (type: 'success' | 'error', text: string) => void;
}

type OpsSubTab = 'STAFF' | 'DISPATCH' | 'CASH' | 'SALES';

const ALL_OPS_ROLES: { value: OpsRole; label: string }[] = [
  { value: 'ROLE_DELIVERY', label: 'Delivery Partner' },
  { value: 'ROLE_SALES', label: 'Field Sales (FSE)' },
  { value: 'ROLE_WAREHOUSE', label: 'Warehouse (WMS)' },
  { value: 'ROLE_OPS_MANAGER', label: 'Ops Manager' },
];

const BLOCKING_ASSIGNMENT_STATUSES: DeliveryAssignmentStatus[] = [
  'ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const todayIsoDate = () => new Date().toISOString().slice(0, 10);

export const OpsCommandCenter: React.FC<OpsCommandCenterProps> = ({
  orders,
  preselectedOrderId,
  onClearPreselectedOrder,
  onOrdersChanged,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<OpsSubTab>(preselectedOrderId ? 'DISPATCH' : 'STAFF');
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Core Ops Data
  const [hubs, setHubs] = useState<HubResponseDto[]>([]);
  const [staffList, setStaffList] = useState<OpsStaffResponseDto[]>([]);
  const [assignments, setAssignments] = useState<DeliveryAssignmentResponseDto[]>([]);
  const [shops, setShops] = useState<FseShopResponseDto[]>([]);
  const [visits, setVisits] = useState<FseVisitResponseDto[]>([]);

  // Filters
  const [assignmentStatusFilter, setAssignmentStatusFilter] = useState<'ALL' | DeliveryAssignmentStatus>('ALL');
  const [kycFilter, setKycFilter] = useState<'ALL' | ShopKycStatus>('PENDING');
  const [visitDate, setVisitDate] = useState<string>(todayIsoDate());

  // Hub Create Form
  const [hubCode, setHubCode] = useState('');
  const [hubName, setHubName] = useState('');
  const [hubCity, setHubCity] = useState('');
  const [hubLat, setHubLat] = useState('');
  const [hubLng, setHubLng] = useState('');

  // Staff Create Form
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffHubId, setStaffHubId] = useState<string>('');
  const [staffRoles, setStaffRoles] = useState<OpsRole[]>(['ROLE_DELIVERY']);
  const [staffVehicleType, setStaffVehicleType] = useState<OpsVehicleType>('BIKE');
  const [staffVehicleNumber, setStaffVehicleNumber] = useState('');
  const [staffBeatZone, setStaffBeatZone] = useState('');
  const [staffCashLimit, setStaffCashLimit] = useState('25000');

  // Edit Roles Modal
  const [editingRolesStaff, setEditingRolesStaff] = useState<OpsStaffResponseDto | null>(null);
  const [modalSelectedRoles, setModalSelectedRoles] = useState<OpsRole[]>([]);

  // Delivery Assign Form
  const [assignOrderId, setAssignOrderId] = useState<string>(
    preselectedOrderId ? String(preselectedOrderId) : ''
  );
  const [assignRiderId, setAssignRiderId] = useState<string>('');
  const [assignSequence, setAssignSequence] = useState<string>('1');

  // Rider Cash Settlement State
  const [selectedCashRiderId, setSelectedCashRiderId] = useState<string>('');
  const [cashSummary, setCashSummary] = useState<RiderCashSummaryDto | null>(null);
  const [loadingCash, setLoadingCash] = useState<boolean>(false);
  const [handoverAmount, setHandoverAmount] = useState<string>('');
  const [handoverNote, setHandoverNote] = useState<string>('');

  // Shop KYC Remarks Map
  const [kycRemarksMap, setKycRemarksMap] = useState<Record<number, string>>({});

  // Keep toast callback stable to avoid re-fetch loops
  const toastRef = useRef(onToast);
  toastRef.current = onToast;
  const notify = useCallback((type: 'success' | 'error', text: string) => {
    toastRef.current?.(type, text);
  }, []);

  useEffect(() => {
    if (preselectedOrderId) {
      setSubTab('DISPATCH');
      setAssignOrderId(String(preselectedOrderId));
      onClearPreselectedOrder?.();
    }
  }, [preselectedOrderId, onClearPreselectedOrder]);

  const fetchAllOpsData = useCallback(async () => {
    setLoading(true);
    try {
      const [hubRes, staffRes, assignRes, shopRes, visitRes] = await Promise.all([
        axiosClient.get<HubResponseDto[]>('/admin/ops/hubs'),
        axiosClient.get<OpsStaffResponseDto[]>('/admin/ops/staff'),
        axiosClient.get<DeliveryAssignmentResponseDto[]>('/admin/ops/delivery/assignments'),
        axiosClient.get<FseShopResponseDto[]>('/admin/ops/sales/shops'),
        axiosClient.get<FseVisitResponseDto[]>('/admin/ops/sales/visits', {
          params: { date: visitDate },
        }),
      ]);

      const fetchedHubs = Array.isArray(hubRes.data) ? hubRes.data : [];
      const fetchedStaff = Array.isArray(staffRes.data) ? staffRes.data : [];

      setHubs(fetchedHubs);
      setStaffList(fetchedStaff);
      setAssignments(Array.isArray(assignRes.data) ? assignRes.data : []);
      setShops(Array.isArray(shopRes.data) ? shopRes.data : []);
      setVisits(Array.isArray(visitRes.data) ? visitRes.data : []);

      if (!staffHubId && fetchedHubs.length > 0) {
        setStaffHubId(String(fetchedHubs[0].id));
      }

      const activeRiders = fetchedStaff.filter(
        (s) =>
          s.status === 'ACTIVE' &&
          (s.roles.includes('ROLE_DELIVERY') || s.roles.includes('ROLE_OPS_MANAGER'))
      );
      if (!selectedCashRiderId && activeRiders.length > 0) {
        setSelectedCashRiderId(String(activeRiders[0].id));
      }
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [notify, selectedCashRiderId, staffHubId, visitDate]);

  useEffect(() => {
    fetchAllOpsData();
  }, [fetchAllOpsData]);

  // Fetch cash ledger whenever rider changes or CASH tab opens
  const fetchRiderCashSummary = useCallback(
    async (riderIdStr: string) => {
      if (!riderIdStr) {
        setCashSummary(null);
        return;
      }
      setLoadingCash(true);
      try {
        const res = await axiosClient.get<RiderCashSummaryDto>(
          `/admin/ops/delivery/riders/${riderIdStr}/cash-ledger`
        );
        setCashSummary(res.data);
      } catch (err) {
        notify('error', extractErrorMessage(err));
      } finally {
        setLoadingCash(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (subTab === 'CASH' && selectedCashRiderId) {
      fetchRiderCashSummary(selectedCashRiderId);
    }
  }, [subTab, selectedCashRiderId, fetchRiderCashSummary]);

  // Derived Lists
  const deliveryRiders = useMemo(
    () =>
      staffList.filter(
        (s) =>
          s.roles.includes('ROLE_DELIVERY') || s.roles.includes('ROLE_OPS_MANAGER')
      ),
    [staffList]
  );

  const activeDeliveryRiders = useMemo(
    () => deliveryRiders.filter((s) => s.status === 'ACTIVE'),
    [deliveryRiders]
  );

  const blockedOrderIds = useMemo(() => {
    const set = new Set<number>();
    for (const a of assignments) {
      if (BLOCKING_ASSIGNMENT_STATUSES.includes(a.status)) {
        set.add(a.orderId);
      }
    }
    return set;
  }, [assignments]);

  const assignableOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.status === 'CONFIRMED' || o.status === 'PROCESSING') &&
          !blockedOrderIds.has(o.id)
      ),
    [orders, blockedOrderIds]
  );

  const filteredAssignments = useMemo(() => {
    if (assignmentStatusFilter === 'ALL') return assignments;
    return assignments.filter((a) => a.status === assignmentStatusFilter);
  }, [assignments, assignmentStatusFilter]);

  const filteredShops = useMemo(() => {
    if (kycFilter === 'ALL') return shops;
    return shops.filter((s) => s.kycStatus === kycFilter);
  }, [shops, kycFilter]);

  const pendingKycCount = useMemo(
    () => shops.filter((s) => s.kycStatus === 'PENDING').length,
    [shops]
  );

  const activeTripsCount = useMemo(
    () =>
      assignments.filter((a) =>
        ['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(a.status)
      ).length,
    [assignments]
  );

  // ==================== HANDLERS: HUB & STAFF ====================

  const handleCreateHub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hubCode.trim() || !hubName.trim() || !hubCity.trim()) {
      notify('error', 'Hub code, name, and city are required.');
      return;
    }
    setBusyAction('CREATE_HUB');
    try {
      await axiosClient.post('/admin/ops/hubs', {
        hubCode: hubCode.trim().toUpperCase(),
        name: hubName.trim(),
        city: hubCity.trim(),
        latitude: hubLat.trim() ? Number(hubLat) : null,
        longitude: hubLng.trim() ? Number(hubLng) : null,
      });
      notify('success', `Hub '${hubCode.trim().toUpperCase()}' created!`);
      setHubCode('');
      setHubName('');
      setHubCity('');
      setHubLat('');
      setHubLng('');
      await fetchAllOpsData();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const toggleCreateRole = (role: OpsRole) => {
    setStaffRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = staffPhone.replace(/\D/g, '').slice(0, 10);
    if (!/^\d{10}$/.test(cleanPhone)) {
      notify('error', 'Phone number must be exactly 10 digits.');
      return;
    }
    if (staffPassword.length < 6) {
      notify('error', 'Password must be at least 6 characters.');
      return;
    }
    if (!staffHubId) {
      notify('error', 'Please create/select a Hub first.');
      return;
    }
    if (staffRoles.length === 0) {
      notify('error', 'Select at least one Ops role.');
      return;
    }

    setBusyAction('CREATE_STAFF');
    try {
      await axiosClient.post('/admin/ops/staff', {
        fullName: staffName.trim(),
        phone: cleanPhone,
        password: staffPassword,
        hubId: Number(staffHubId),
        roles: staffRoles,
        vehicleType: staffVehicleType,
        vehicleNumber: staffVehicleNumber.trim() || null,
        assignedBeatZone: staffBeatZone.trim() || null,
        maxCashLimit: staffCashLimit ? Number(staffCashLimit) : 25000,
      });
      notify('success', `Ops Staff '${staffName.trim()}' created! Ready to login on FlowMart Ops.`);
      setStaffName('');
      setStaffPhone('');
      setStaffPassword('');
      setStaffVehicleNumber('');
      setStaffBeatZone('');
      await fetchAllOpsData();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveStaffRoles = async () => {
    if (!editingRolesStaff) return;
    if (modalSelectedRoles.length === 0) {
      notify('error', 'Staff must have at least one role.');
      return;
    }
    setBusyAction(`ROLES_${editingRolesStaff.id}`);
    try {
      const res = await axiosClient.patch<OpsStaffResponseDto>(
        `/admin/ops/staff/${editingRolesStaff.id}/roles`,
        modalSelectedRoles
      );
      setStaffList((prev) => prev.map((s) => (s.id === res.data.id ? res.data : s)));
      notify('success', `Updated roles for ${res.data.fullName}.`);
      setEditingRolesStaff(null);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetDevice = async (staff: OpsStaffResponseDto) => {
    if (
      !window.confirm(
        `Reset bound device for ${staff.fullName} (${staff.phone})? Their old phone will be logged out immediately.`
      )
    ) {
      return;
    }
    setBusyAction(`RESET_${staff.id}`);
    try {
      const res = await axiosClient.patch<OpsStaffResponseDto>(
        `/admin/ops/staff/${staff.id}/reset-device`
      );
      setStaffList((prev) => prev.map((s) => (s.id === res.data.id ? res.data : s)));
      notify('success', `Device reset for ${staff.fullName}. They can now login on a new phone.`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleStaffStatus = async (staff: OpsStaffResponseDto) => {
    const nextStatus = staff.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    if (
      nextStatus === 'SUSPENDED' &&
      !window.confirm(`Suspend ${staff.fullName}? All active tokens will be revoked immediately.`)
    ) {
      return;
    }
    setBusyAction(`STATUS_${staff.id}`);
    try {
      const res = await axiosClient.patch<OpsStaffResponseDto>(
        `/admin/ops/staff/${staff.id}/status`,
        null,
        { params: { status: nextStatus } }
      );
      setStaffList((prev) => prev.map((s) => (s.id === res.data.id ? res.data : s)));
      notify(
        'success',
        `${staff.fullName} is now ${nextStatus}.`
      );
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  // ==================== HANDLERS: DELIVERY DISPATCH ====================

  const handleAssignDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignOrderId || !assignRiderId) {
      notify('error', 'Select both an Order and an Active Delivery Rider.');
      return;
    }
    setBusyAction('ASSIGN_DELIVERY');
    try {
      const res = await axiosClient.post<DeliveryAssignmentResponseDto>(
        '/admin/ops/delivery/assign',
        {
          orderId: Number(assignOrderId),
          riderOpsUserId: Number(assignRiderId),
          routeSequence: Math.max(1, Number(assignSequence) || 1),
        }
      );
      notify(
        'success',
        `Order #${res.data.orderId} assigned to ${res.data.riderName}! Pickup OTP: ${res.data.pickupOtp || 'Sent'}`
      );
      setAssignOrderId('');
      await fetchAllOpsData();
      onOrdersChanged?.();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  // ==================== HANDLERS: CASH SETTLEMENT ====================

  const handleSettleCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCashRiderId) return;
    const amt = Number(handoverAmount);
    if (!amt || amt <= 0) {
      notify('error', 'Enter a valid cash handover amount greater than ₹0.');
      return;
    }

    setBusyAction('SETTLE_CASH');
    try {
      const res = await axiosClient.post<RiderCashSummaryDto>(
        `/admin/ops/delivery/riders/${selectedCashRiderId}/settle-cash`,
        {
          amount: amt,
          referenceNote: handoverNote.trim() || undefined,
        }
      );
      setCashSummary(res.data);
      setHandoverAmount('');
      setHandoverNote('');
      notify('success', `₹${amt.toLocaleString('en-IN')} cash settlement confirmed!`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  // ==================== HANDLERS: FIELD SALES KYC ====================

  const handleReviewShopKyc = async (shop: FseShopResponseDto, targetStatus: ShopKycStatus) => {
    const remarks = (kycRemarksMap[shop.id] || '').trim();
    if (targetStatus === 'REJECTED' && !remarks) {
      notify('error', 'Please enter a short rejection reason before rejecting KYC.');
      return;
    }
    setBusyAction(`KYC_${shop.id}`);
    try {
      const res = await axiosClient.patch<FseShopResponseDto>(
        `/admin/ops/sales/shops/${shop.id}/kyc`,
        null,
        {
          params: {
            status: targetStatus,
            remarks: remarks || (targetStatus === 'APPROVED' ? 'Verified by Admin' : undefined),
          },
        }
      );
      setShops((prev) => prev.map((s) => (s.id === res.data.id ? res.data : s)));
      notify('success', `${shop.shopName} KYC marked ${targetStatus}.`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const renderRoleBadge = (role: OpsRole) => {
    const styleMap: Record<OpsRole, string> = {
      ROLE_DELIVERY: 'bg-blue-50 text-blue-700 border-blue-200',
      ROLE_SALES: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      ROLE_WAREHOUSE: 'bg-purple-50 text-purple-700 border-purple-200',
      ROLE_OPS_MANAGER: 'bg-amber-50 text-amber-800 border-amber-200',
    };
    return (
      <span
        key={role}
        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${styleMap[role] || 'bg-slate-100 text-slate-700'}`}
      >
        {role.replace('ROLE_', '')}
      </span>
    );
  };

  const renderDeliveryStatusBadge = (status: DeliveryAssignmentStatus) => {
    const map: Record<DeliveryAssignmentStatus, string> = {
      ASSIGNED: 'bg-amber-100 text-amber-800',
      PICKED_UP: 'bg-blue-100 text-blue-800',
      OUT_FOR_DELIVERY: 'bg-indigo-100 text-indigo-800',
      DELIVERED: 'bg-emerald-100 text-emerald-800',
      NDR_FAILED: 'bg-rose-100 text-rose-800',
      CANCELLED: 'bg-slate-200 text-slate-600',
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${map[status]}`}>
        {status.replace(/_/g, ' ')}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-600" /> FlowMart Ops Command Center
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage Hubs, multi-role Ops staff, Delivery dispatch & OTPs, evening COD cash settlement, and Field Sales KYC.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            fetchAllOpsData();
            if (subTab === 'CASH' && selectedCashRiderId) {
              fetchRiderCashSummary(selectedCashRiderId);
            }
          }}
          disabled={loading}
          className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Ops Data
        </button>
      </div>

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm">
        <button
          type="button"
          onClick={() => setSubTab('STAFF')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            subTab === 'STAFF'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> Hubs & Staff ({staffList.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('DISPATCH')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            subTab === 'DISPATCH'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Truck className="w-3.5 h-3.5" /> Delivery Dispatch & OTPs
          {activeTripsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-400 text-slate-950 font-extrabold">
              {activeTripsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('CASH')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            subTab === 'CASH'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" /> Rider Cash Settlement
        </button>

        <button
          type="button"
          onClick={() => setSubTab('SALES')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            subTab === 'SALES'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" /> Field Sales (KYC & Visits)
          {pendingKycCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500 text-white font-extrabold">
              {pendingKycCount} KYC
            </span>
          )}
        </button>
      </div>

      {/* ==================== TAB 1: HUBS & OPS STAFF ==================== */}
      {subTab === 'STAFF' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Create Ops Staff Form */}
            <form
              onSubmit={handleCreateStaff}
              className="lg:col-span-7 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-indigo-600" /> Add New Ops Staff
                </h3>
                <span className="text-[11px] text-slate-400">Login via FlowMart Ops Android App</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="e.g., Rahul Verma"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">10-Digit Phone (Login ID) *</label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 6) *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Hub *</label>
                  <select
                    required
                    value={staffHubId}
                    onChange={(e) => setStaffHubId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white font-semibold"
                  >
                    <option value="">-- Select Hub --</option>
                    {hubs.map((h) => (
                      <option key={h.id} value={String(h.id)}>
                        {h.name} ({h.hubCode}) — {h.city}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assign Roles (Multi-Role Supported) *
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_OPS_ROLES.map((r) => {
                    const checked = staffRoles.includes(r.value);
                    return (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => toggleCreateRole(r.value)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                          checked
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Type</label>
                  <select
                    value={staffVehicleType}
                    onChange={(e) => setStaffVehicleType(e.target.value as OpsVehicleType)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="BIKE">BIKE</option>
                    <option value="AUTO">AUTO</option>
                    <option value="VAN">VAN</option>
                    <option value="NONE">NONE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle No.</label>
                  <input
                    type="text"
                    value={staffVehicleNumber}
                    onChange={(e) => setStaffVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="UP72AB1234"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Beat Zone (FSE)</label>
                  <input
                    type="text"
                    value={staffBeatZone}
                    onChange={(e) => setStaffBeatZone(e.target.value)}
                    placeholder="Kunda-Market"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Max COD Limit (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={staffCashLimit}
                    onChange={(e) => setStaffCashLimit(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busyAction === 'CREATE_STAFF'}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyAction === 'CREATE_STAFF' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                Create Ops Staff Account
              </button>
            </form>

            {/* Hubs List & Quick Create Hub */}
            <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" /> Hubs / Warehouses ({hubs.length})
                </h3>
              </div>

              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {hubs.length === 0 ? (
                  <p className="text-xs text-slate-400">No hubs yet. Create your first hub below.</p>
                ) : (
                  hubs.map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {h.name}{' '}
                          <span className="font-mono text-[10px] text-indigo-600">({h.hubCode})</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Hub #{h.id} • {h.city}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        ACTIVE
                      </span>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleCreateHub} className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-xs font-bold text-slate-700">Create New Hub</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={hubCode}
                    onChange={(e) => setHubCode(e.target.value.toUpperCase())}
                    placeholder="HUB_LALGANJ_01"
                    className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                  />
                  <input
                    type="text"
                    required
                    value={hubCity}
                    onChange={(e) => setHubCity(e.target.value)}
                    placeholder="City (e.g., Kunda)"
                    className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={hubName}
                  onChange={(e) => setHubName(e.target.value)}
                  placeholder="Hub Name (e.g., Lalganj Dispatch Hub)"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    value={hubLat}
                    onChange={(e) => setHubLat(e.target.value)}
                    placeholder="Latitude (optional)"
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
                  />
                  <input
                    type="number"
                    step="any"
                    value={hubLng}
                    onChange={(e) => setHubLng(e.target.value)}
                    placeholder="Longitude (optional)"
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyAction === 'CREATE_HUB'}
                  className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {busyAction === 'CREATE_HUB' ? 'Creating Hub...' : '+ Add Hub'}
                </button>
              </form>
            </div>
          </div>

          {/* Ops Staff Directory Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Ops Staff Directory ({staffList.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                On Duty Now: {staffList.filter((s) => s.isOnDuty).length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <th className="py-2.5 px-4">Staff & Code</th>
                    <th className="py-2.5 px-4">Hub & Beat / Vehicle</th>
                    <th className="py-2.5 px-4">Roles</th>
                    <th className="py-2.5 px-4">Duty & Device</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffList.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{s.fullName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {s.employeeCode} • 📞 {s.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{s.hubName || '-'}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.assignedBeatZone ? `Beat: ${s.assignedBeatZone}` : ''}
                          {s.vehicleNumber ? ` • ${s.vehicleType} (${s.vehicleNumber})` : ''}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          COD Limit: ₹{Number(s.maxCashLimit || 0).toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {(s.roles || []).map((r) => renderRoleBadge(r))}
                        </div>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.isOnDuty
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {s.isOnDuty ? '● ON DUTY' : '○ OFF DUTY'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {s.deviceBound ? '🔒 Device Bound' : '🔓 Unbound'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            s.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRolesStaff(s);
                              setModalSelectedRoles([...(s.roles || [])]);
                            }}
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg font-semibold inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" /> Roles
                          </button>

                          <button
                            type="button"
                            disabled={busyAction === `RESET_${s.id}`}
                            onClick={() => handleResetDevice(s)}
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                            title="Reset single-device lock so staff can login on a new phone"
                          >
                            <Smartphone className="w-3 h-3" /> Reset Device
                          </button>

                          <button
                            type="button"
                            disabled={busyAction === `STATUS_${s.id}`}
                            onClick={() => handleToggleStaffStatus(s)}
                            className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 border disabled:opacity-50 ${
                              s.status === 'ACTIVE'
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {s.status === 'ACTIVE' ? (
                              <>
                                <Ban className="w-3 h-3" /> Block
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="w-3 h-3" /> Activate
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {staffList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No Ops staff created yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: DELIVERY DISPATCH & OTPs ==================== */}
      {subTab === 'DISPATCH' && (
        <div className="space-y-6">
          {/* Assign Order to Rider Card */}
          <form
            onSubmit={handleAssignDelivery}
            className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <PackageCheck className="w-4 h-4 text-indigo-600" /> Assign Order to Delivery Partner
                </h3>
                <p className="text-[11px] text-slate-500">
                  Only CONFIRMED or PROCESSING orders without an active rider assignment are eligible.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">
                {assignableOrders.length} Ready for Dispatch
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Confirmed Order *
                </label>
                <select
                  required
                  value={assignOrderId}
                  onChange={(e) => setAssignOrderId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">-- Pick Order to Dispatch --</option>
                  {assignableOrders.map((o) => {
                    const due = Math.max(
                      0,
                      Number(o.totalAmount || 0) -
                        Number(o.returnedAmount || 0) -
                        Number(o.paidAmount || 0)
                    );
                    return (
                      <option key={o.id} value={String(o.id)}>
                        Order #{o.id} ({o.status}) — {o.customerName} • Due: ₹
                        {due.toLocaleString('en-IN')} • Seller: {o.sellerBusinessName}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Active Delivery Rider *
                </label>
                <select
                  required
                  value={assignRiderId}
                  onChange={(e) => setAssignRiderId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">-- Pick Delivery Rider --</option>
                  {activeDeliveryRiders.map((r) => (
                    <option key={r.id} value={String(r.id)}>
                      {r.fullName} ({r.phone}) — {r.isOnDuty ? 'ON DUTY' : 'Off Duty'} •{' '}
                      {r.hubName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Stop #</label>
                <input
                  type="number"
                  min={1}
                  value={assignSequence}
                  onChange={(e) => setAssignSequence(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busyAction === 'ASSIGN_DELIVERY' || assignableOrders.length === 0}
                  className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyAction === 'ASSIGN_DELIVERY' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Truck className="w-3.5 h-3.5" />
                  )}
                  Assign Rider
                </button>
              </div>
            </div>
          </form>

          {/* Assignments Live Monitor */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                Delivery Assignments & Live OTP Support ({filteredAssignments.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    'ALL',
                    'ASSIGNED',
                    'PICKED_UP',
                    'OUT_FOR_DELIVERY',
                    'DELIVERED',
                    'NDR_FAILED',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAssignmentStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      assignmentStatusFilter === st
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
            </div>

            {filteredAssignments.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No delivery assignments found for this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredAssignments.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 text-xs space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm text-slate-900">
                          Order #{a.orderId}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-mono text-[10px] font-bold">
                          Stop #{a.routeSequence}
                        </span>
                        {renderDeliveryStatusBadge(a.status)}
                        <span className="text-slate-600">
                          Rider: <strong>{a.riderName}</strong> ({a.riderPhone})
                        </span>
                      </div>

                      {/* Admin Support OTP Badges */}
                      <div className="flex flex-wrap items-center gap-2">
                        {a.pickupOtp && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-mono font-bold text-[11px]">
                            <KeyRound className="w-3 h-3 text-amber-600" />
                            Pickup OTP: {a.pickupOtp}
                          </span>
                        )}
                        {a.deliveryOtp && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 font-mono font-bold text-[11px]">
                            <KeyRound className="w-3 h-3 text-indigo-600" />
                            Delivery OTP: {a.deliveryOtp}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-400">Pickup (Seller)</div>
                        <div className="font-semibold text-slate-800">{a.sellerBusinessName}</div>
                        <div className="text-[11px] text-slate-500">
                          {a.sellerPhone || ''} {a.sellerAddress ? `• ${a.sellerAddress}` : ''}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-400">Drop (Buyer)</div>
                        <div className="font-semibold text-slate-800">
                          {a.customerName || `Customer #${a.customerId}`} ({a.customerMobile || '-'})
                        </div>
                        <div className="text-[11px] text-slate-500">{a.deliveryAddress || '-'}</div>
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Collection & Proof
                        </div>
                        <div className="font-mono font-semibold text-slate-800">
                          Expected: ₹{Number(a.expectedCollectAmount || 0).toLocaleString('en-IN')}
                        </div>
                        {a.status === 'DELIVERED' && (
                          <div className="text-[11px] text-emerald-700 font-semibold">
                            Mode: {a.collectionMode} • Cash: ₹
                            {Number(a.cashCollected || 0).toLocaleString('en-IN')} • UPI: ₹
                            {Number(a.upiCollected || 0).toLocaleString('en-IN')}
                            {a.upiReference ? ` (UTR: ${a.upiReference})` : ''}
                          </div>
                        )}
                        {a.status === 'NDR_FAILED' && (
                          <div className="text-[11px] text-rose-700 font-semibold">
                            NDR: {a.ndrReason} {a.ndrRemarks ? `— ${a.ndrRemarks}` : ''}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2 mt-1">
                          {a.podPhotoUrl && (
                            <a
                              href={a.podPhotoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                            >
                              View POD Photo <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {a.ndrPhotoUrl && (
                            <a
                              href={a.ndrPhotoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline"
                            >
                              View NDR Photo <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: RIDER CASH SETTLEMENT ==================== */}
      {subTab === 'CASH' && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-indigo-600" /> Rider COD Cash Ledger & Hub Handover
                </h3>
                <p className="text-[11px] text-slate-500">
                  Verify cash collected by delivery riders and record evening hub cash settlement.
                </p>
              </div>
              <select
                value={selectedCashRiderId}
                onChange={(e) => setSelectedCashRiderId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white font-semibold min-w-[240px]"
              >
                <option value="">-- Select Delivery Rider --</option>
                {deliveryRiders.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.fullName} ({r.employeeCode}) — {r.phone}
                  </option>
                ))}
              </select>
            </div>

            {loadingCash ? (
              <div className="py-10 text-center text-xs text-slate-400">Loading cash ledger...</div>
            ) : !cashSummary ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Select a delivery rider to inspect COD balance and record settlement.
              </div>
            ) : (
              <div className="space-y-5">
                {cashSummary.cashLimitExceeded && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    Rider has reached or exceeded max COD cash limit (₹
                    {Number(cashSummary.maxCashLimit).toLocaleString('en-IN')}). New COD assignments are blocked until cash is settled.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-[11px] font-semibold text-amber-800">Current Cash in Hand</div>
                    <div className="text-2xl font-extrabold font-mono text-amber-900 mt-1">
                      ₹{Number(cashSummary.cashInHand || 0).toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-amber-700 mt-1">
                      Limit: ₹{Number(cashSummary.maxCashLimit || 0).toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">Today COD Collected</div>
                    <div className="text-xl font-extrabold font-mono text-slate-900 mt-1">
                      ₹{Number(cashSummary.todayCodCollected || 0).toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-[11px] font-semibold text-emerald-700">Today Hub Settled</div>
                    <div className="text-xl font-extrabold font-mono text-emerald-800 mt-1">
                      ₹{Number(cashSummary.todayHubSettled || 0).toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200">
                    <div className="text-[11px] font-semibold text-indigo-700">Lifetime Collected / Settled</div>
                    <div className="text-sm font-bold font-mono text-indigo-900 mt-1.5">
                      ₹{Number(cashSummary.totalCodCollected || 0).toLocaleString('en-IN')} / ₹
                      {Number(cashSummary.totalHubSettled || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {/* Settle Cash Handover Form */}
                <form
                  onSubmit={handleSettleCash}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                >
                  <div className="md:col-span-3">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">Cash Received (₹) *</label>
                      {Number(cashSummary.cashInHand) > 0 && (
                        <button
                          type="button"
                          onClick={() => setHandoverAmount(String(cashSummary.cashInHand))}
                          className="text-[10px] font-bold text-indigo-600 hover:underline"
                        >
                          Fill Full ₹{Number(cashSummary.cashInHand).toLocaleString('en-IN')}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      max={Number(cashSummary.cashInHand || 0) || undefined}
                      required
                      value={handoverAmount}
                      onChange={(e) => setHandoverAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl bg-white"
                    />
                  </div>

                  <div className="md:col-span-6">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Handover Note / Receipt Ref
                    </label>
                    <input
                      type="text"
                      value={handoverNote}
                      onChange={(e) => setHandoverNote(e.target.value)}
                      placeholder="e.g., Evening cash counted & received at Kunda Hub"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={busyAction === 'SETTLE_CASH' || Number(cashSummary.cashInHand) <= 0}
                      className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                    >
                      {busyAction === 'SETTLE_CASH' ? 'Recording...' : 'Confirm Cash Settlement'}
                    </button>
                  </div>
                </form>

                {/* Recent Ledger Entries */}
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Order</th>
                        <th className="py-2 px-3">Note</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(cashSummary.recentEntries || []).map((entry) => (
                        <tr key={entry.id}>
                          <td className="py-2.5 px-3 font-mono text-slate-600">{entry.entryDate}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                entry.entryType === 'HUB_SETTLED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {entry.entryType}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            {entry.orderId ? `#${entry.orderId}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{entry.referenceNote || '-'}</td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono font-bold ${
                              entry.entryType === 'HUB_SETTLED'
                                ? 'text-emerald-700'
                                : 'text-amber-800'
                            }`}
                          >
                            {entry.entryType === 'HUB_SETTLED' ? '-' : '+'}₹
                            {Number(entry.amount).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                      {(cashSummary.recentEntries || []).length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No COD or settlement entries for this rider yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: FIELD SALES (SHOP KYC & VISITS) ==================== */}
      {subTab === 'SALES' && (
        <div className="space-y-6">
          {/* Shopkeeper KYC Review Queue */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Onboarded Retail Shops — KYC Review ({filteredShops.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Verify shopfront photo, GPS location, and mobile/GST submitted by Field Sales Executives.
                </p>
              </div>
              <div className="flex gap-1.5">
                {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setKycFilter(st)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                      kycFilter === st
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st} {st === 'PENDING' ? `(${pendingKycCount})` : ''}
                  </button>
                ))}
              </div>
            </div>

            {filteredShops.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No shops found under {kycFilter} status.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredShops.map((shop) => (
                  <div
                    key={shop.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-3 text-xs"
                  >
                    <div className="flex gap-3">
                      <a
                        href={shop.shopPhotoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-24 h-24 rounded-xl overflow-hidden bg-slate-200 shrink-0 border border-slate-200"
                        title="Click to open full shop photo"
                      >
                        <img
                          src={shop.shopPhotoUrl}
                          alt={shop.shopName}
                          className="w-full h-full object-cover"
                        />
                      </a>
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {shop.shopName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              shop.kycStatus === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : shop.kycStatus === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {shop.kycStatus}
                          </span>
                        </div>
                        <div className="text-slate-700">
                          Owner: <strong>{shop.ownerName}</strong> • 📞 {shop.mobile}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-2">
                          {shop.address} ({shop.beatZone})
                        </div>
                        <div className="flex flex-wrap gap-2 text-[10px] text-slate-500">
                          <span>By: {shop.onboardedByName}</span>
                          {shop.gstNumber && <span className="font-mono">GST: {shop.gstNumber}</span>}
                          <a
                            href={`https://www.google.com/maps?q=${shop.latitude},${shop.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-600 font-bold hover:underline inline-flex items-center gap-0.5"
                          >
                            Map Pin <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/70 space-y-2">
                      <input
                        type="text"
                        value={kycRemarksMap[shop.id] ?? shop.kycRemarks ?? ''}
                        onChange={(e) =>
                          setKycRemarksMap((prev) => ({ ...prev, [shop.id]: e.target.value }))
                        }
                        placeholder="KYC remarks (required if rejecting)..."
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyAction === `KYC_${shop.id}`}
                          onClick={() => handleReviewShopKyc(shop, 'APPROVED')}
                          className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve KYC
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `KYC_${shop.id}`}
                          onClick={() => handleReviewShopKyc(shop, 'REJECTED')}
                          className="flex-1 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Daily Beat Visits & Geo-Fence Audit */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Field Sales Beat Visits & Geo-Fence Audit ({visits.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Haversine distance verification (≤ 200m) and mock-GPS detection per shop check-in.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                <input
                  type="date"
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-white font-mono"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                    <th className="py-2 px-3">Sales Executive</th>
                    <th className="py-2 px-3">Shop & Beat</th>
                    <th className="py-2 px-3">Check-In / Out</th>
                    <th className="py-2 px-3">Geo Verification</th>
                    <th className="py-2 px-3">Outcome & Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visits.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{v.opsUserName}</div>
                        <div className="font-mono text-[10px] text-slate-500">{v.employeeCode}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{v.shopName}</div>
                        <div className="text-[10px] text-slate-500">{v.beatZone}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        In: {v.checkInAt ? v.checkInAt.slice(11, 16) : '-'}
                        <br />
                        Out: {v.checkOutAt ? v.checkOutAt.slice(11, 16) : 'Open'}
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              v.geoVerified
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {v.geoVerified ? '✓ GEO VERIFIED' : `⚠ ${v.distanceFromShopMeters}m AWAY`}
                          </span>
                        </div>
                        {v.mockLocationFlagged && (
                          <div className="text-[10px] font-bold text-rose-600">
                            🚨 MOCK GPS FLAGGED
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                          {v.outcome}
                        </span>
                        {v.remarks && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{v.remarks}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {visits.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No field visits logged on {visitDate}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EDIT STAFF ROLES ==================== */}
      {editingRolesStaff && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Update Roles — {editingRolesStaff.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingRolesStaff.employeeCode} • {editingRolesStaff.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRolesStaff(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {ALL_OPS_ROLES.map((r) => {
                const checked = modalSelectedRoles.includes(r.value);
                return (
                  <label
                    key={r.value}
                    className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="text-xs font-bold">{r.label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setModalSelectedRoles((prev) =>
                          prev.includes(r.value)
                            ? prev.filter((item) => item !== r.value)
                            : [...prev, r.value]
                        )
                      }
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setEditingRolesStaff(null)}
                className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === `ROLES_${editingRolesStaff.id}`}
                onClick={handleSaveStaffRoles}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {busyAction === `ROLES_${editingRolesStaff.id}` ? 'Saving...' : 'Save Roles'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OpsCommandCenter;