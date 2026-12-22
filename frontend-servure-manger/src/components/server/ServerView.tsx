import React, { useState, useMemo, useEffect } from 'react';
import { dbEngine } from '../../lib/dbEngine';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { useI18n } from '../../lib/i18n';
import { TableItem, Order, TableSession, PaymentMethod, OrderStatus, ServiceRequest } from '../../types/database';
import {
  LayoutGrid,
  ShoppingBag,
  Bell,
  UserCircle,
  CheckCircle2,
  Clock,
  Send,
  CreditCard,
  Banknote,
  Receipt,
  UtensilsCrossed,
  X,
  ExternalLink,
  ChefHat,
  AlertTriangle,
  Wifi,
  LogOut,
  Navigation,
} from 'lucide-react';
import { Modal, EmptyState, Button, StatCard } from '../ui';

interface ServerViewProps {
  onOpenTableClient?: (restaurantId: string, tableId: string, qrToken?: string) => void;
}

type Section = 'DASHBOARD' | 'TABLES' | 'ORDERS' | 'REQUESTS' | 'NOTIFICATIONS' | 'PROFILE';

/* -------------------------------------------------------------------------
 * Derived table lifecycle status (UI-only, from session + order + request state).
 * Maps the backend enum + live data onto the operational states the prompt asks for.
 * ---------------------------------------------------------------------- */
type DerivedStatus = 'AVAILABLE' | 'OCCUPIED' | 'WAITING' | 'ORDERING' | 'BILL_REQUESTED' | 'PAYMENT_PENDING' | 'CLEANING';

const deriveTableStatus = (table: TableItem, activeSess?: TableSession, orders: Order[] = [], reqs: ServiceRequest[] = []): DerivedStatus => {
  if (!activeSess) {
    // If the table was just served a paid session, show a brief CLEANING state.
    if (table.status === 'OCCUPIED') return 'CLEANING';
    return 'AVAILABLE';
  }
  const hasNewOrder = orders.some((o) => o.status === 'NEW');
  const hasTransmitted = orders.some((o) => o.status === 'TRANSMITTED_TO_POS');
  const hasPendingReqs = reqs.some((r) => r.status === 'PENDING');
  if (activeSess.status === 'ADDITION_REQUESTED') return 'BILL_REQUESTED';
  if (activeSess.status === 'PAYMENT_PENDING') return 'PAYMENT_PENDING';
  if (hasNewOrder) return 'ORDERING';
  if (hasTransmitted || hasPendingReqs) return 'WAITING';
  return 'OCCUPIED';
};

const DERIVED_COLORS: Record<DerivedStatus, { card: string; badge: string; dot: string }> = {
  AVAILABLE: { card: 'border-emerald-200 bg-white hover:border-emerald-400', badge: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  OCCUPIED: { card: 'border-blue-300 bg-blue-50/50 hover:border-blue-500', badge: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500' },
  ORDERING: { card: 'border-indigo-300 bg-indigo-50/50 hover:border-indigo-500', badge: 'bg-indigo-100 text-indigo-800', dot: 'bg-indigo-500' },
  WAITING: { card: 'border-amber-300 bg-amber-50/60 hover:border-amber-500 ring-1 ring-amber-400/30', badge: 'bg-amber-400 text-slate-950 font-black', dot: 'bg-amber-500' },
  BILL_REQUESTED: { card: 'border-orange-300 bg-orange-50/60 hover:border-orange-500', badge: 'bg-orange-100 text-orange-800', dot: 'bg-orange-500' },
  PAYMENT_PENDING: { card: 'border-purple-300 bg-purple-50/50 hover:border-purple-500', badge: 'bg-purple-100 text-purple-800', dot: 'bg-purple-500' },
  CLEANING: { card: 'border-slate-300 bg-slate-100/70 hover:border-slate-400', badge: 'bg-slate-200 text-slate-700', dot: 'bg-slate-400' },
};

const DURATION = (openedAt: string) => {
  const diff = Math.floor((Date.now() - new Date(openedAt).getTime()) / 1000);
  const m = Math.floor(diff / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

const STATUS_ORDER: DerivedStatus[] = ['WAITING', 'ORDERING', 'OCCUPIED', 'BILL_REQUESTED', 'PAYMENT_PENDING', 'CLEANING', 'AVAILABLE'];

export const ServerView: React.FC<ServerViewProps> = ({ onOpenTableClient }) => {
  const { currentUser, currentRestaurant, logout } = useAuth();
  const { lastEventTimestamp } = useRealtime();
  const { t, isRTL } = useI18n();
  const L = (fr: string, ar: string) => (isRTL ? ar : fr);

  const [section, setSection] = useState<Section>('DASHBOARD');
  const [filterAssigned, setFilterAssigned] = useState(true);

  // Payment modal state
  const [payingSession, setPayingSession] = useState<{ session: TableSession; table: TableItem } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TPE');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  // Table detail / order detail modal
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const restaurantId = currentRestaurant?.id || dbEngine.getRestaurantId() || '';
  const currency = currentRestaurant?.currency || 'DT';

  const profileInitials = (() => {
    const source = (currentUser?.full_name || currentUser?.username || 'SRV').trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return source.slice(0, 2).toUpperCase();
  })();
  const profileActive = currentUser?.is_active !== false;
  const profileRole = currentUser?.role === 'MANAGER' ? L('Gérant', 'المدير') : L('Serveur', 'الخدم');

  // Live refresh hook (keeps data fresh on any realtime event)
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setTick((n) => n + 1);
  }, [lastEventTimestamp]);

  const assignedTableIds = useMemo(
    () => (currentUser ? dbEngine.getServerAssignedTableIds(currentUser.id) : []),
    [currentUser, tick],
  );

  const allTables = useMemo(() => dbEngine.getTables(restaurantId), [restaurantId, tick]);
  const displayedTables = useMemo(() => (filterAssigned ? allTables.filter((x) => assignedTableIds.includes(x.id)) : allTables), [allTables, assignedTableIds, filterAssigned]);

  const allOrders = useMemo(() => dbEngine.getAllOrders(restaurantId), [restaurantId, tick]);
  const activeOrders = useMemo(() => allOrders.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status)), [allOrders]);

  const displayedOrders = useMemo(
    () => (filterAssigned ? activeOrders.filter((o) => assignedTableIds.includes(o.table_id)) : activeOrders),
    [activeOrders, assignedTableIds, filterAssigned],
  );

  const sessions = useMemo(() => dbEngine.getAllSessions(restaurantId), [restaurantId, tick]);

  const serviceRequests = useMemo(
    () => dbEngine.getServiceRequests(restaurantId).filter((r) => r.status === 'PENDING' || r.status === 'ACKNOWLEDGED'),
    [restaurantId, tick],
  );

  // Deduplicate requests by id (realtime safety) and keep newest first.
  const uniqueRequests = useMemo(() => {
    const seen = new Map<string, ServiceRequest>();
    for (const r of [...serviceRequests].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())) {
      if (!seen.has(r.id)) seen.set(r.id, r);
    }
    return [...seen.values()];
  }, [serviceRequests]);

  // ---- Derived per-table enrichment (session, orders, requests, status, duration)
  const tableInfo = useMemo(() => {
    const map = new Map<string, { session?: TableSession; orders: Order[]; reqs: ServiceRequest[]; status: DerivedStatus; duration?: string; total: number }>();
    for (const tbl of allTables) {
      const activeSess = dbEngine.getActiveSession(tbl.id);
      const orders = activeSess ? dbEngine.getOrdersBySession(activeSess.id) : [];
      const reqs = dbEngine.getServiceRequestsByTable(tbl.id).filter((r) => r.status === 'PENDING' || r.status === 'ACKNOWLEDGED');
      const status = deriveTableStatus(tbl, activeSess, orders, reqs);
      map.set(tbl.id, {
        session: activeSess,
        orders,
        reqs,
        status,
        duration: activeSess ? DURATION(activeSess.opened_at) : undefined,
        total: activeSess?.total_amount ?? 0,
      });
    }
    return map;
  }, [allTables, tick]);

  // ---- KPI aggregates
  const kpis = useMemo(() => {
    const assigned = allTables.filter((x) => assignedTableIds.includes(x.id));
    const occupied = assigned.filter((x) => tableInfo.get(x.id)?.status !== 'AVAILABLE' && tableInfo.get(x.id)?.status !== 'CLEANING').length;
    const waiting = assigned.filter((x) => tableInfo.get(x.id)?.status === 'WAITING' || tableInfo.get(x.id)?.status === 'ORDERING').length;
    const activeOrderCount = displayedOrders.length;
    const readyOrders = displayedOrders.filter((o) => o.status === 'READY').length;
    const pendingReqs = uniqueRequests.length;
    return {
      assignedTables: assigned.length,
      occupied,
      waiting,
      activeOrders: activeOrderCount,
      readyOrders,
      pendingReqs,
    };
  }, [allTables, assignedTableIds, tableInfo, displayedOrders, uniqueRequests]);

  // Toast + error helpers
  const notify = (msg?: string) => setNotice(msg || '');
  const notifyError = (msg?: string) => setError(msg || '');

  // ---- Server-authorized order actions (POS transmission, prep, ready, serve)
  const handleTransmitToPos = (order: Order) => {
    if (!currentUser) return;
    try {
      dbEngine.transmitOrderToPos(order.id, currentUser.id, currentUser.full_name);
      setNotice(L('Transmise au point de vente.', 'أُرسلت إلى الصندوق.'));
    } catch (e: any) {
      notifyError(e?.message);
    }
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    if (!currentUser) return;
    try {
      dbEngine.updateOrderStatus(orderId, status, currentUser.id, currentUser.full_name);
    } catch (e: any) {
      notifyError(e?.message);
    }
  };

  const handleConfirmPayment = () => {
    if (!payingSession || !currentUser || isProcessingPayment) return;
    setIsProcessingPayment(true);
    setError('');
    try {
      dbEngine.confirmPayment(payingSession.session.id, paymentMethod, currentUser.id, currentUser.full_name, paymentNotes);
      setPayingSession(null);
      setPaymentNotes('');
      setNotice(L('Encaissement confirmé.', 'تم تسجيل السداد.'));
    } catch (err: any) {
      notifyError(err?.message || L('Une erreur est survenue.', 'حدث خطأ.'));
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleResolveRequest = (reqId: string) => {
    if (!currentUser) return;
    try {
      dbEngine.resolveServiceRequest(reqId, currentUser.id, currentUser.full_name);
      setNotice(L('Demande acquittée.', 'تم تأكيد الطلب.'));
    } catch (e: any) {
      notifyError(e?.message);
    }
  };

  // ---- Request urgency: CALL_SERVER and WATER_REQUEST are urgent; others informational
  const isUrgent = (type: string) => type === 'CALL_SERVER' || type === 'WATER_REQUEST';

  const requestIcon = (type: string) => {
    switch (type) {
      case 'CALL_SERVER':
        return <Bell className="w-5 h-5" />;
      case 'WATER_REQUEST':
        return <Navigation className="w-5 h-5" />;
      case 'ICE_REQUEST':
        return <UtensilsCrossed className="w-5 h-5" />;
      case 'ASHTRAY_REQUEST':
        return <AlertTriangle className="w-5 h-5" />;
      default:
        return <Bell className="w-5 h-5" />;
    }
  };

  const requestLabel = (type: string) => {
    switch (type) {
      case 'CALL_SERVER':
        return L('Demande un serveur', 'طلب خدمة');
      case 'WATER_REQUEST':
        return L("Demande d'eau", 'طلب ماء');
      case 'ICE_REQUEST':
        return L('Glaçons supplémentaires', 'صودا إضافية');
      case 'ASHTRAY_REQUEST':
        return L('Demander un cendrier', 'طلب مفرقعة');
      case 'BILL_REQUEST':
        return L("Demander l'addition", 'طلب الفاتورة');
      default:
        return L('Demande', 'طلب');
    }
  };

  const orderStatusLabel = (status: OrderStatus) => {
    switch (status) {
      case 'NEW':
        return L('Reçue', 'تم استلام');
      case 'ACCEPTED':
        return L('Acceptée', 'مقبولة');
      case 'TRANSMITTED_TO_POS':
        return L('Transmise à la caisse', 'أُرسلت إلى الصندوق');
      case 'PREPARING':
        return L('En préparation', 'قيد الإعداد');
      case 'READY':
        return L('Prête à servir', 'جاهزة');
      case 'SERVED':
        return L('Servie', 'تم تقديمها');
      case 'CANCELLED':
        return L('Annulée', 'ملغاة');
      default:
        return status;
    }
  };

  const orderStatusChip = (status: OrderStatus) => {
    switch (status) {
      case 'NEW':
        return 'bg-blue-100 text-blue-800 animate-pulse';
      case 'PREPARING':
        return 'bg-amber-100 text-amber-800';
      case 'READY':
        return 'bg-emerald-100 text-emerald-800 font-black';
      case 'TRANSMITTED_TO_POS':
        return 'bg-purple-100 text-purple-800';
      case 'SERVED':
        return 'bg-slate-200 text-slate-600';
      case 'ACCEPTED':
        return 'bg-indigo-100 text-indigo-800';
      case 'CANCELLED':
        return 'bg-rose-100 text-rose-700';
      default:
        return 'bg-slate-100 text-slate-600';
    }
  };

  const nextOrderAction = (order: Order): { label: string; icon: React.ReactNode; action: () => void } | null => {
    switch (order.status) {
      case 'NEW':
        return { label: t('orders.transmit'), icon: <Send className="w-4 h-4" />, action: () => handleTransmitToPos(order) };
      case 'ACCEPTED':
      case 'TRANSMITTED_TO_POS':
        return { label: L('En préparer', 'قيد الإعداد'), icon: <ChefHat className="w-4 h-4" />, action: () => handleUpdateOrderStatus(order.id, 'PREPARING') };
      case 'PREPARING':
        return { label: t('orders.ready'), icon: <CheckCircle2 className="w-4 h-4" />, action: () => handleUpdateOrderStatus(order.id, 'READY') };
      case 'READY':
        return { label: L('Servir à table', 'تقديم للطاولة'), icon: <UtensilsCrossed className="w-4 h-4" />, action: () => handleUpdateOrderStatus(order.id, 'SERVED') };
      default:
        return null;
    }
  };

  // ---- Bottom navigation (6 sections, mobile-first, 44px targets)
  const navItems: { key: Section; icon: React.ReactNode; label: string }[] = [
    { key: 'DASHBOARD', icon: <LayoutGrid className="w-5 h-5" />, label: L('Accueil', 'الرئيسية') },
    { key: 'TABLES', icon: <UtensilsCrossed className="w-5 h-5" />, label: L('Tables', 'الجداول') },
    { key: 'ORDERS', icon: <ShoppingBag className="w-5 h-5" />, label: L('Commandes', 'الطلبات') },
    { key: 'REQUESTS', icon: <Bell className="w-5 h-5" />, label: L('Demandes', 'الطلبات') },
    { key: 'NOTIFICATIONS', icon: <CheckCircle2 className="w-5 h-5" />, label: L('Alertes', 'التنبيهات') },
    { key: 'PROFILE', icon: <UserCircle className="w-5 h-5" />, label: L('Profil', 'الملف') },
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-24">
      {/* Error / Notice banners */}
      {(error || notice) && (
        <div className="max-w-6xl mx-auto mt-3 px-3 sm:px-4">
          <div
            role="status"
            className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between shadow-sm ${
              error ? 'bg-red-50 border border-red-300 text-red-800' : 'bg-emerald-50 border border-emerald-300 text-emerald-800'
            }`}
          >
            <span className="leading-snug">{error || notice}</span>
            <button
              onClick={() => { setError(''); setNotice(''); }}
              aria-label={L('Fermer', 'إغلاق')}
              className="font-bold ml-2 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-3 sm:px-4 py-4 md:py-6">
        {/* ---------------- DASHBOARD ---------------- */}
        {section === 'DASHBOARD' && (
          <div className="space-y-5">
            {/* KPI cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <StatCard label={L('Tables assignées', 'الجداول المُسندة')} value={String(kpis.assignedTables)} icon={<UtensilsCrossed className="w-4 h-4" />} accent="slate" />
              <StatCard label={L('Occupées', 'المشغولة')} value={String(kpis.occupied)} icon={<Clock className="w-4 h-4" />} accent="blue" />
              <StatCard label={L('En attente', 'في الانتظار')} value={String(kpis.waiting)} icon={<Bell className="w-4 h-4" />} accent="amber" />
              <StatCard label={L('Commandes actives', 'الطلبات النشطة')} value={String(kpis.activeOrders)} icon={<ShoppingBag className="w-4 h-4" />} accent="purple" />
              <StatCard label={L('Prêtes', 'جاهزة')} value={String(kpis.readyOrders)} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
              <StatCard label={L('Demandes client', 'طلبات العملاء')} value={String(kpis.pendingReqs)} icon={<AlertTriangle className="w-4 h-4" />} accent="amber" />
            </div>

            {/* Quick actions: jump to tables/orders/requests */}
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => setSection('TABLES')} className="flex flex-col items-center gap-1 py-3 px-2 bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md transition min-h-[72px]">
                <UtensilsCrossed className="w-5 h-5 text-blue-600" />
                <span className="text-[11px] font-bold text-slate-700">{L('Tables', 'الجداول')}</span>
                <span className="text-[10px] text-slate-400">{kpis.occupied}</span>
              </button>
              <button onClick={() => setSection('ORDERS')} className="flex flex-col items-center gap-1 py-3 px-2 bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md transition min-h-[72px]">
                <ShoppingBag className="w-5 h-5 text-emerald-600" />
                <span className="text-[11px] font-bold text-slate-700">{L('Commandes', 'الطلبات')}</span>
                <span className="text-[10px] text-slate-400">{kpis.activeOrders}</span>
              </button>
              <button onClick={() => setSection('REQUESTS')} className="flex flex-col items-center gap-1 py-3 px-2 bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md transition min-h-[72px]">
                <Bell className="w-5 h-5 text-amber-600" />
                <span className="text-[11px] font-bold text-slate-700">{L('Demandes', 'الطلبات')}</span>
                <span className="text-[10px] text-slate-400">{kpis.pendingReqs}</span>
              </button>
            </div>

            {/* Quick table overview (top waiting/ordering tables) */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="font-extrabold text-sm text-slate-900">{L('Tables prioritaires', 'الجداول المطلوبة')}</h2>
                <button onClick={() => setSection('TABLES')} className="text-[11px] font-semibold text-slate-500 hover:text-slate-800">
                  {L('Voir tout', 'عرض الكل')}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {allTables
                  .filter((tbl) => assignedTableIds.includes(tbl.id))
                  .map((tbl) => {
                    const info = tableInfo.get(tbl.id);
                    const status = info?.status ?? 'AVAILABLE';
                    const colors = DERIVED_COLORS[status];
                    return (
                      <button
                        key={tbl.id}
                        onClick={() => setSelectedTable(tbl)}
                        className={`text-left p-3 rounded-2xl border-2 shadow-sm transition ${colors.card}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-lg font-black text-slate-900">#{tbl.table_number}</span>
                          <span className={`flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${colors.badge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${colors.dot}`} />
                            {status}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {info?.session ? `${info.orders.length} ${L('cmd', 'أوامر')} • ${info.duration}` : L('Libre', 'فارغة')}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* ---------------- TABLES ---------------- */}
        {section === 'TABLES' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-extrabold text-sm text-slate-900">{L('Plan de salle', 'خريطة المجلس')}</h2>
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
                <button
                  onClick={() => setFilterAssigned(true)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${filterAssigned ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {L('Mes tables', 'جداولي')} ({assignedTableIds.length})
                </button>
                <button
                  onClick={() => setFilterAssigned(false)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${!filterAssigned ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {L('Toutes', 'الكل')} ({allTables.length})
                </button>
              </div>
            </div>

            {displayedTables.length === 0 ? (
              <EmptyState icon={<UtensilsCrossed className="w-7 h-7" />} title={L('Aucune table', 'لا توجد جداول')} />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
                {displayedTables.map((tbl) => {
                  const info = tableInfo.get(tbl.id);
                  const status = info?.status ?? 'AVAILABLE';
                  const colors = DERIVED_COLORS[status];
                  return (
                    <button
                      key={tbl.id}
                      onClick={() => setSelectedTable(tbl)}
                      className={`text-left rounded-2xl p-3 border-2 shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${colors.card}`}
                    >
                      <div className="flex items-start justify-between mb-1.5">
                        <div>
                          <span className="text-lg font-black text-slate-900 leading-none">#{tbl.table_number}</span>
                          <p className="text-[10px] text-slate-500 mt-0.5">{tbl.zone}</p>
                        </div>
                        <span className={`flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${colors.badge}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${colors.dot}`} />
                          {status}
                        </span>
                      </div>
                      <div className="mt-2 pt-2 border-t border-slate-200/70 text-[11px] text-slate-600 space-y-1">
                        <div className="flex justify-between">
                          <span>{L('Session', 'الجلسة')}</span>
                          <span className="font-semibold">
                            {info?.session ? `${info.orders.length} ${L('cmd', 'أوامر')}` : L('—', '—')}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>{L('Durée', 'المدة')}</span>
                          <span className="font-semibold">{info?.duration ?? '—'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>{L('Total', 'الإجمالي')}</span>
                          <span className="font-semibold tabular-nums">{info?.total ? `${info.total.toFixed(3)} ${currency}` : '—'}</span>
                        </div>
                        {info?.reqs.length ? (
                          <div className="flex justify-center">
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                              {info.reqs.length} {L('demande(s)', 'طلب')}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ---------------- ORDERS ---------------- */}
        {section === 'ORDERS' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-extrabold text-sm text-slate-900">
                {L('Commandes actives', 'الطلبات النشطة')}
                <span className="text-xs font-normal text-slate-500 ml-1">({displayedOrders.length})</span>
              </h2>
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
                <button
                  onClick={() => setFilterAssigned(true)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${filterAssigned ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {L('Mes tables', 'جداولي')}
                </button>
                <button
                  onClick={() => setFilterAssigned(false)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${!filterAssigned ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {L('Toutes', 'الكل')}
                </button>
              </div>
            </div>

            {displayedOrders.length === 0 ? (
              <EmptyState icon={<ShoppingBag className="w-7 h-7" />} title={L('Aucune commande active', 'لا توجد طلبات نشطة')} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {displayedOrders.map((ord) => {
                  const tbl = dbEngine.getTableById(ord.table_id);
                  const next = nextOrderAction(ord);
                  return (
                    <div key={ord.id} className="bg-white rounded-2xl border-2 border-slate-200 p-4 shadow-sm flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between pb-2.5 border-b border-slate-100">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-black text-slate-900">{L('Commande', 'طلب')} #{ord.order_number}</span>
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-slate-950 text-white">
                                {L('Table', 'طاولة')} {tbl?.table_number || ord.table_number}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <Clock className="w-3 h-3" />
                              {new Date(ord.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${orderStatusChip(ord.status)}`}>
                              {orderStatusLabel(ord.status)}
                            </span>
                            <p className="text-sm font-black text-slate-900 mt-1">{ord.total.toFixed(3)} {currency}</p>
                          </div>
                        </div>

                        <div className="py-2.5 space-y-1">
                          {ord.items?.map((it) => (
                            <div key={it.id} className="flex justify-between text-xs">
                              <span className="font-semibold text-slate-800">
                                <span className="text-amber-600 font-bold mr-1.5">{it.quantity}×</span>
                                {it.product_name}
                              </span>
                              <span className="text-slate-500">{it.total_price.toFixed(3)} {currency}</span>
                            </div>
                          ))}
                          {ord.notes && (
                            <div className="mt-1.5 p-2 bg-amber-50 rounded-lg text-[11px] text-amber-900 border border-amber-200">
                              <strong>{L('Note client', 'ملاحظة العميل')}:</strong> {ord.notes}
                            </div>
                          )}
                        </div>

                        {ord.pos_transmitted_at && (
                          <div className="text-[10px] text-purple-700 bg-purple-50 p-1.5 rounded-lg mb-2 flex items-center gap-1 border border-purple-200">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{L('Saisie caisse confirmée', 'تم تسجيل السعر')}</span>
                          </div>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 flex gap-2">
                        <Button variant="secondary" size="sm" className="flex-1" onClick={() => setSelectedOrder(ord)}>
                          {L('Détails', 'التفاصيل')}
                        </Button>
                        {next && (
                          <Button variant="primary" size="sm" className="flex-1" onClick={next.action}>
                            {next.icon}
                            {next.label}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ---------------- REQUESTS ---------------- */}
        {section === 'REQUESTS' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-sm text-slate-900">
                {L('Demandes clients', 'طلبات العملاء')}
                <span className="text-xs font-normal text-slate-500 ml-1">({uniqueRequests.length})</span>
              </h2>
            </div>
            {uniqueRequests.length === 0 ? (
              <EmptyState icon={<Bell className="w-7 h-7" />} title={L('Aucune demande', 'لا توجد طلبات')} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {uniqueRequests.map((req) => (
                  <div
                    key={req.id}
                    className={`bg-white rounded-2xl border-2 p-4 shadow-sm flex items-center justify-between gap-4 ${
                      isUrgent(req.type) ? 'border-amber-400' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isUrgent(req.type) ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {requestIcon(req.type)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-sm text-slate-900 truncate">Table {req.table_number || '?'}</h4>
                          {isUrgent(req.type) && (
                            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 uppercase">
                              {L('Urgent', 'عاجل')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{requestLabel(req.type)}</p>
                        <span className="text-[10px] text-slate-400">
                          {new Date(req.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => handleResolveRequest(req.id)}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> {L('Acquitter', 'تأكيد')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ---------------- NOTIFICATIONS ---------------- */}
        {section === 'NOTIFICATIONS' && (
          <div className="space-y-4">
            <h2 className="font-extrabold text-sm text-slate-900">{L('Alertes', 'التنبيهات')}</h2>
            {uniqueRequests.length === 0 && sessions.filter((s) => s.status === 'ADDITION_REQUESTED').length === 0 ? (
              <EmptyState icon={<CheckCircle2 className="w-7 h-7" />} title={L('Rien de nouveau', 'لا شيء جديد')} />
            ) : (
              <div className="space-y-2">
                {uniqueRequests.map((req) => (
                  <div key={req.id} className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 py-2.5 shadow-sm">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isUrgent(req.type) ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                      {requestIcon(req.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-800">
                        {L('Table', 'طاولة')} {req.table_number || '?'} — {requestLabel(req.type)}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(req.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => handleResolveRequest(req.id)}>
                      {L('Acquitter', 'تأكيد')}
                    </Button>
                  </div>
                ))}
                {sessions.filter((s) => s.status === 'ADDITION_REQUESTED').map((s) => (
                  <div key={s.id} className="flex items-center gap-3 bg-white border border-amber-300 rounded-xl px-3 py-2.5 shadow-sm">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-orange-100 text-orange-700">
                      <Receipt className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-800">
                        {L('Addition demandée', 'طلب فاتورة')} — Table #{dbEngine.getTableById(s.table_id)?.table_number || '?'}
                      </p>
                      <p className="text-[10px] text-slate-400">{s.session_code}</p>
                    </div>
                    <Button size="sm" onClick={() => setPayingSession({ session: s, table: dbEngine.getTableById(s.table_id)! })}>
                      {L('Encaisser', 'الدفع')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ---------------- PROFILE ---------------- */}
        {section === 'PROFILE' && (
          <div className="max-w-md mx-auto space-y-4">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 text-center">
              {currentUser?.avatar_url ? (
                <img src={currentUser.avatar_url} alt="" className="w-16 h-16 rounded-2xl object-cover mx-auto mb-3 shadow-md" />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xl mx-auto mb-3 shadow-md">
                  {profileInitials}
                </div>
              )}
              <h2 className="font-extrabold text-base text-slate-900 truncate px-2">{currentUser?.full_name}</h2>
              <p className="text-xs text-slate-500 truncate px-2">{currentUser?.email}</p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {profileRole}
                </span>
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border ${profileActive ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-red-800 border-red-200'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${profileActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
                  {profileActive ? L('Actif', 'Active') : L('Inactif', 'Inactif')}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-900">{L('Résumé de la session', 'ملخص الجلسة')}</h3>
              <Row label={L('Tables assignées', 'الجداول المُسندة')} value={String(kpis.assignedTables)} />
              <Row label={L('Commandes actives', 'الطلبات النشطة')} value={String(kpis.activeOrders)} />
              <Row label={L('Demandes en attente', 'طلبات معلّقة')} value={String(kpis.pendingReqs)} />
              <Row label={L('Restaurant', 'المطعم')} value={currentRestaurant?.name || '—'} />
              <Row
                label={L('Membre depuis', 'عضو منذ')}
                value={formatDate(currentUser?.created_at)}
              />
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4">
              <h3 className="font-bold text-sm text-slate-900 mb-2">{L('Accès réseau', 'الاتصال')}</h3>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Wifi className="w-4 h-4 text-slate-400" />
                <span>{L('Données en temps réel activées', 'البيانات اللحظية مفعّلة')}</span>
              </div>
            </div>

            <Button variant="outline" fullWidth onClick={logout}>
              <LogOut className="w-4 h-4" /> {L('Se déconnecter', 'تسجيل الخروج')}
            </Button>
          </div>
        )}
      </main>

      {/* ---------------- Bottom navigation (6 sections) ---------------- */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur border-t border-slate-800 safe-bottom"
        aria-label={L('Navigation principale', 'التنقل الرئيسي')}
      >
        <div className="max-w-6xl mx-auto grid grid-cols-6">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setSection(item.key)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] transition ${
                section === item.key ? 'text-amber-400' : 'text-slate-400 hover:text-white'
              }`}
              aria-current={section === item.key ? 'page' : undefined}
            >
              {item.icon}
              <span className="text-[9px] font-semibold leading-tight text-center px-0.5">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* ---------------- Payment Modal ---------------- */}
      <Modal
        open={!!payingSession}
        onClose={() => setPayingSession(null)}
        title={t('payment.title')}
        description={`Table ${payingSession?.table.table_number} • ${payingSession?.session.session_code}`}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayingSession(null)} className="sm:order-1">
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={handleConfirmPayment} loading={isProcessingPayment} className="sm:order-2">
              <CheckCircle2 className="w-4 h-4" />
              {isProcessingPayment ? L('Validation…', 'جارٍ التحقق…') : t('payment.confirm')}
            </Button>
          </>
        }
      >
        {payingSession && (
          <div className="space-y-4">
            <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 text-center">
              <span className="text-xs font-bold text-amber-800 uppercase">{t('bills.amountToPay')}</span>
              <p className="text-3xl font-black text-slate-950 mt-1 tabular-nums">
                {payingSession.session.total_amount.toFixed(3)}{' '}
                <span className="text-sm font-bold text-amber-700">{currency}</span>
              </p>
            </div>
            <div>
              <span className="text-xs font-bold text-slate-700 block mb-2">{t('bills.methodTpe')}</span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('CASH')}
                  className={`p-3.5 rounded-2xl border-2 flex flex-col items-center gap-1.5 transition font-bold text-xs min-h-[72px] ${
                    paymentMethod === 'CASH'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 hover:border-slate-300 text-slate-600'
                  }`}
                  aria-pressed={paymentMethod === 'CASH'}
                >
                  <Banknote className="w-6 h-6 text-emerald-600" />
                  <span>{t('bills.methodCash')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('TPE')}
                  className={`p-3.5 rounded-2xl border-2 flex flex-col items-center gap-1.5 transition font-bold text-xs min-h-[72px] ${
                    paymentMethod === 'TPE'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                      : 'border-slate-200 hover:border-slate-300 text-slate-600'
                  }`}
                  aria-pressed={paymentMethod === 'TPE'}
                >
                  <CreditCard className="w-6 h-6 text-indigo-600" />
                  <span>{t('bills.methodTpe')}</span>
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">{t('bills.notes')}</label>
              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="—"
                className="w-full text-xs p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* ---------------- Table detail Modal ---------------- */}
      <Modal
        open={!!selectedTable}
        onClose={() => setSelectedTable(null)}
        title={selectedTable ? `Table #${selectedTable.table_number}` : ''}
        description={selectedTable ? selectedTable.zone : ''}
        size="md"
        footer={
          selectedTable ? (
            <>
              <Button variant="outline" onClick={() => {
                if (onOpenTableClient) onOpenTableClient(restaurantId, selectedTable.id, selectedTable.qr_token);
                setSelectedTable(null);
              }}>
                <ExternalLink className="w-4 h-4" /> {t('table.openClient')}
              </Button>
              {(() => {
                const info = tableInfo.get(selectedTable.id);
                const sess = info?.session;
                return sess && ['ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(sess.status) ? (
                  <Button variant="primary" onClick={() => { setPayingSession({ session: sess, table: selectedTable }); setSelectedTable(null); }}>
                    {t('server.pay')}
                  </Button>
                ) : null;
              })()}
            </>
          ) : null
        }
      >
        {selectedTable && (() => {
          const info = tableInfo.get(selectedTable.id);
          if (!info?.session) {
            return (
              <div className="text-center py-6 text-slate-500">
                <p className="text-sm font-semibold">{t('table.available')}</p>
                <p className="text-[11px] mt-1">{L('Table libre — aucune session active.', 'الطاولة فارغة — لا توجد جلسة.')}</p>
                <Button className="mt-4" onClick={() => {
                  if (onOpenTableClient) onOpenTableClient(restaurantId, selectedTable.id, selectedTable.qr_token);
                  setSelectedTable(null);
                }}>
                  <ExternalLink className="w-3.5 h-3.5" /> {t('table.simulateQr')}
                </Button>
              </div>
            );
          }
          return (
            <div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-bold text-slate-700">{L('Session', 'الجلسة')}</span>
                <span className="text-xs font-mono font-bold text-indigo-600">{info.session.session_code}</span>
              </div>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl p-2 mb-3">
                {info.orders.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">—</p>
                ) : (
                  info.orders.map((o) => (
                    <button key={o.id} onClick={() => setSelectedOrder(o)} className="w-full text-left py-2 text-xs flex justify-between hover:bg-slate-50 rounded-lg px-1">
                      <div>
                        <span className="font-bold">{L('Commande', 'طلب')} #{o.order_number}</span>
                        <span className="text-[10px] text-slate-400 ml-1.5">({orderStatusLabel(o.status)})</span>
                      </div>
                      <span className="font-semibold">{o.total.toFixed(3)} {currency}</span>
                    </button>
                  ))
                )}
              </div>
              <div className="flex justify-between items-center font-black text-sm">
                <span>{L('Total session', 'إجمالي الجلسة')} :</span>
                <span className="text-amber-600 text-lg">{info.total.toFixed(3)} {currency}</span>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ---------------- Order detail Modal ---------------- */}
      <Modal
        open={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `${L('Commande', 'طلب')} #${selectedOrder.order_number}` : ''}
        description={selectedOrder ? (dbEngine.getTableById(selectedOrder.table_id)?.table_number ? `${L('Table', 'طاولة')} ${dbEngine.getTableById(selectedOrder.table_id)?.table_number}` : '') : ''}
        size="md"
        footer={
          selectedOrder ? (
            <>
              <Button variant="outline" onClick={() => setSelectedOrder(null)}>
                {L('Fermer', 'إغلاق')}
              </Button>
              {nextOrderAction(selectedOrder) && (
                <Button variant="primary" onClick={() => { nextOrderAction(selectedOrder)!.action(); setSelectedOrder(null); }}>
                  {nextOrderAction(selectedOrder)!.icon}
                  {nextOrderAction(selectedOrder)!.label}
                </Button>
              )}
            </>
          ) : null
        }
      >
        {selectedOrder && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${orderStatusChip(selectedOrder.status)}`}>
                {orderStatusLabel(selectedOrder.status)}
              </span>
              <span className="text-sm font-black text-slate-900">{selectedOrder.total.toFixed(3)} {currency}</span>
            </div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {L('Créée', 'أُنشئت')} {new Date(selectedOrder.created_at).toLocaleString()}
            </p>
            <div className="space-y-1.5">
              {selectedOrder.items?.map((it) => (
                <div key={it.id} className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    <span className="text-amber-600 font-bold mr-1.5">{it.quantity}×</span>
                    {it.product_name}
                  </span>
                  <span className="text-slate-500">{it.total_price.toFixed(3)} {currency}</span>
                </div>
              ))}
            </div>
            {selectedOrder.notes && (
              <div className="p-2 bg-amber-50 rounded-lg text-[11px] text-amber-900 border border-amber-200">
                <strong>{L('Commentaire client', 'ملاحظة العميل')}:</strong> {selectedOrder.notes}
              </div>
            )}
            {selectedOrder.pos_transmitted_at && (
              <div className="text-[10px] text-purple-700 bg-purple-50 p-2 rounded-lg border border-purple-200 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {L('Saisie caisse confirmée', 'تم تسجيل السعر')}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

const formatDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
};

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between gap-3 text-xs">
    <span className="text-slate-600 truncate">{label}</span>
    <span className="font-bold text-slate-900 tabular-nums truncate text-right">{value}</span>
  </div>
);
