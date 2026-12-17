import React, { useState, useMemo, useEffect } from 'react';
import { dbEngine, generateUUID } from '../../lib/dbEngine';
import { backend, isBackendConfigured } from '../../lib/api/backendClient';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { QRCodeModal } from '../common/QRCodeModal';
import { runAllTests, TestResult } from '../../lib/testRunner';
import {
  TableItem,
  Category,
  Product
} from '../../types/database';
import {
  TrendingUp,
  CreditCard,
  Banknote,
  Users,
  QrCode,
  UtensilsCrossed,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Play,
  RotateCcw,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  FileText,
  ChevronDown,
  Wifi,
  Eye,
  EyeOff
} from 'lucide-react';

interface ManagerViewProps {
  onOpenTableClient?: (restaurantId: string, tableId: string, qrToken?: string) => void;
}

export const ManagerView: React.FC<ManagerViewProps> = ({ onOpenTableClient }) => {
  const { currentRestaurant, currentUser, isDemoMode, switchUser } = useAuth();
  const { lastEventTimestamp } = useRealtime();

  const [activeTab, setActiveTab] = useState<
    'KPIS' | 'TABLES' | 'SERVERS' | 'MENU' | 'SESSIONS' | 'PAYMENTS' | 'AUDIT' | 'TESTS'
  >('KPIS');

  const restaurantId = currentRestaurant?.id || dbEngine.getRestaurantId() || '';
  const liveRestaurant = useMemo(
    () => dbEngine.getRestaurant(restaurantId) || currentRestaurant,
    [restaurantId, currentRestaurant, lastEventTimestamp]
  );
  const currency = liveRestaurant?.currency || 'DT';

  // Wi-Fi settings form
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [showWifiPassword, setShowWifiPassword] = useState(false);
  const [wifiSavedNotice, setWifiSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setWifiSsid(liveRestaurant?.wifi_ssid || '');
    setWifiPassword(liveRestaurant?.wifi_password || '');
  }, [liveRestaurant?.id, liveRestaurant?.wifi_ssid, liveRestaurant?.wifi_password]);

  const staffProfiles = dbEngine.getStaffProfiles(restaurantId);

  const [showAccountMenu, setShowAccountMenu] = useState(false);

  // Data fetching
  const tables = useMemo(() => dbEngine.getTables(restaurantId), [restaurantId, lastEventTimestamp]);
  // Includes deactivated tables so managers can reactivate them
  const allTablesRaw = useMemo(
    () => dbEngine.getState().tables.filter((t) => t.restaurant_id === restaurantId),
    [restaurantId, lastEventTimestamp]
  );
  const categories = useMemo(() => dbEngine.getCategories(restaurantId), [restaurantId, lastEventTimestamp]);
  const products = useMemo(() => dbEngine.getProducts(restaurantId), [restaurantId, lastEventTimestamp]);
  const servers = useMemo(() => dbEngine.getStaffProfiles(restaurantId).filter((p) => p.role === 'SERVER'), [restaurantId, lastEventTimestamp]);
  const sessions = useMemo(() => dbEngine.getAllSessions(restaurantId), [restaurantId, lastEventTimestamp]);
  const payments = useMemo(() => dbEngine.getPayments(restaurantId), [restaurantId, lastEventTimestamp]);
  const auditLogs = useMemo(() => dbEngine.getAuditLogs(restaurantId), [restaurantId, lastEventTimestamp]);
  const allOrders = useMemo(() => dbEngine.getAllOrders(restaurantId), [restaurantId, lastEventTimestamp]);

  // QR Modal
  const [selectedQrTable, setSelectedQrTable] = useState<TableItem | null>(null);

  // New Table Form
  const [isAddingTable, setIsAddingTable] = useState(false);
  const [newTableNum, setNewTableNum] = useState('');
  const [newTableZone, setNewTableZone] = useState('Terrasse');
  const [newTableCapacity, setNewTableCapacity] = useState('4');

  // New Server Form
  const [isAddingServer, setIsAddingServer] = useState(false);
  const [newServerUsername, setNewServerUsername] = useState('');
  const [newServerName, setNewServerName] = useState('');
  const [newServerEmail, setNewServerEmail] = useState('');
  const [newServerPassword, setNewServerPassword] = useState('');

  // Assign tables to server modal
  const [assigningServer, setAssigningServer] = useState<string | null>(null);
  const [assignedTablesSelection, setAssignedTablesSelection] = useState<string[]>([]);

  // Menu Creation Modals
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newProdImage, setNewProdImage] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Edit Table state
  const [editingTable, setEditingTable] = useState<TableItem | null>(null);
  const [editTableNum, setEditTableNum] = useState('');
  const [editTableZone, setEditTableZone] = useState('');
  const [editTableCapacity, setEditTableCapacity] = useState('4');
  const [editTableActive, setEditTableActive] = useState(true);

  // Edit Category state
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [editCategoryOrder, setEditCategoryOrder] = useState('0');

  // Edit Product state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdCategory, setEditProdCategory] = useState('');
  const [editProdPrice, setEditProdPrice] = useState('');
  const [editProdDesc, setEditProdDesc] = useState('');
  const [editProdImage, setEditProdImage] = useState('');
  const [editProdOrder, setEditProdOrder] = useState('0');

  // Automated Tests State
  const [testResults, setTestResults] = useState<{
    total: number;
    passed: number;
    failed: number;
    results: TestResult[];
  } | null>(null);
  const [isRunningTests, setIsRunningTests] = useState(false);

  // Calculate KPIs
  const totalRevenue = useMemo(() => {
    return payments.reduce((sum, p) => sum + p.amount, 0);
  }, [payments]);

  const cashRevenue = useMemo(() => {
    return payments.filter((p) => p.method === 'CASH').reduce((sum, p) => sum + p.amount, 0);
  }, [payments]);

  const tpeRevenue = useMemo(() => {
    return payments.filter((p) => p.method === 'TPE').reduce((sum, p) => sum + p.amount, 0);
  }, [payments]);

  const openSessionsCount = useMemo(() => {
    return sessions.filter((s) => ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(s.status)).length;
  }, [sessions]);

  const occupiedTablesCount = useMemo(() => {
    return tables.filter((t) => t.status !== 'AVAILABLE').length;
  }, [tables]);

  const availableTablesCount = useMemo(() => {
    return tables.filter((t) => t.status === 'AVAILABLE').length;
  }, [tables]);

  const pendingOrdersCount = useMemo(() => {
    return allOrders.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status)).length;
  }, [allOrders]);

  const billsRequestedCount = useMemo(() => {
    return sessions.filter((s) => s.status === 'ADDITION_REQUESTED').length;
  }, [sessions]);

  // Handlers
  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNum.trim()) return;
    try {
      if (isDemoMode) {
        dbEngine.createTable(restaurantId, newTableNum.trim(), newTableZone);
      } else {
        if (!isBackendConfigured) {
          alert('Le backend NestJS doit être configuré (VITE_API_BASE_URL) pour créer des tables en mode Live.');
          return;
        }
        await backend.tables.create(restaurantId, {
          table_number: newTableNum.trim(),
          zone: newTableZone,
          capacity: parseInt(newTableCapacity, 10) || 4,
          is_active: true,
        });
        await dbEngine.refreshStateFromSupabase();
      }
      setNewTableNum('');
      setNewTableCapacity('4');
      setIsAddingTable(false);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServerUsername || !newServerName || !newServerEmail) return;
    try {
      if (isDemoMode) {
        dbEngine.createServerProfile(restaurantId, newServerUsername, newServerName, newServerEmail);
      } else {
        if (!newServerPassword || newServerPassword.length < 8) {
          alert('Un mot de passe (min 8 caractères) est requis en mode Live.');
          return;
        }
        if (!isBackendConfigured) {
          alert('Le backend NestJS doit être configuré (VITE_API_BASE_URL) pour créer des serveurs en mode Live.');
          return;
        }
        await backend.staff.create(restaurantId, {
          username: newServerUsername,
          fullName: newServerName,
          email: newServerEmail,
          password: newServerPassword,
        });
        await dbEngine.refreshStateFromSupabase();
      }
      setNewServerUsername('');
      setNewServerName('');
      setNewServerEmail('');
      setNewServerPassword('');
      setIsAddingServer(false);
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la création du serveur');
    }
  };

  const handleRotateQr = async (tableId: string) => {
    try {
      if (isDemoMode) {
        dbEngine.updateTable(tableId, { qr_token: generateUUID() });
        return;
      }
      if (!isBackendConfigured) {
        alert('Le backend NestJS doit être configuré (VITE_API_BASE_URL) pour la rotation QR en mode Live.');
        return;
      }
      await backend.tables.rotateQr(restaurantId, tableId);
      await dbEngine.refreshStateFromSupabase();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la rotation du QR');
    }
  };

  const handleSaveAssignments = () => {
    if (!assigningServer) return;
    dbEngine.setServerTableAssignments(restaurantId, assigningServer, assignedTablesSelection);
    setAssigningServer(null);
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    dbEngine.createCategory(restaurantId, newCategoryName);
    setNewCategoryName('');
    setIsAddingCategory(false);
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName || !newProdCategory || !newProdPrice) return;
    dbEngine.createProduct(restaurantId, {
      category_id: newProdCategory,
      name: newProdName,
      description: newProdDesc,
      price: parseFloat(newProdPrice),
      image_url: newProdImage || undefined,
      available: true,
      display_order: products.length + 1
    });
    setNewProdName('');
    setNewProdDesc('');
    setNewProdPrice('');
    setNewProdImage('');
    setIsAddingProduct(false);
  };

  const handleImageUpload = async (file: File, setImageUrl: (url: string) => void) => {
    if (!isBackendConfigured) {
      alert('Image upload requires backend to be configured (VITE_API_BASE_URL)');
      return;
    }
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      alert('Only JPEG, PNG, and WebP images are allowed (max 5MB)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert('Image size must be less than 5MB');
      return;
    }

    setIsUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/upload/image`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('supabase.token')}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Upload failed');
      }

      const data = await response.json();
      setImageUrl(data.url);
    } catch (err: any) {
      alert(err?.message || 'Failed to upload image');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // ---- Table edit / delete ----
  const openEditTable = (t: TableItem) => {
    setEditingTable(t);
    setEditTableNum(t.table_number);
    setEditTableZone(t.zone);
    setEditTableCapacity(String((t as any).capacity || 4));
    setEditTableActive(t.is_active);
  };

  const handleUpdateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTable || !editTableNum.trim()) return;
    try {
      if (isDemoMode) {
        dbEngine.updateTable(editingTable.id, {
          table_number: editTableNum.trim(),
          zone: editTableZone.trim() || editingTable.zone,
          is_active: editTableActive
        });
      } else {
        if (!isBackendConfigured) {
          alert('Le backend NestJS doit être configuré (VITE_API_BASE_URL) pour modifier des tables en mode Live.');
          return;
        }
        await backend.tables.update(restaurantId, editingTable.id, {
          table_number: editTableNum.trim(),
          zone: editTableZone.trim() || editingTable.zone,
          capacity: parseInt(editTableCapacity, 10) || 4,
          is_active: editTableActive,
        });
        await dbEngine.refreshStateFromSupabase();
      }
      setEditingTable(null);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  const handleDeleteTable = (t: TableItem) => {
    if (!window.confirm(`Supprimer définitivement la table ${t.table_number} ? (Impossible si elle a un historique)`)) return;
    try {
      dbEngine.deleteTable(t.id);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  // ---- Category edit / delete ----
  const openEditCategory = (c: Category) => {
    setEditingCategory(c);
    setEditCategoryName(c.name);
    setEditCategoryOrder(String(c.display_order ?? 0));
  };

  const handleUpdateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !editCategoryName.trim()) return;
    try {
      dbEngine.updateCategory(editingCategory.id, {
        name: editCategoryName.trim(),
        display_order: parseInt(editCategoryOrder, 10) || editingCategory.display_order
      });
      setEditingCategory(null);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  const handleDeleteCategory = (c: Category) => {
    if (!window.confirm(`Supprimer la catégorie "${c.name}" ? (Impossible si elle contient des produits)`)) return;
    try {
      dbEngine.deleteCategory(c.id);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  // ---- Product edit / delete ----
  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setEditProdName(p.name);
    setEditProdCategory(p.category_id);
    setEditProdPrice(String(p.price));
    setEditProdDesc(p.description || '');
    setEditProdImage(p.image_url || '');
    setEditProdOrder(String(p.display_order ?? 0));
  };

  const handleUpdateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !editProdName.trim() || !editProdCategory || !editProdPrice) return;
    const price = parseFloat(editProdPrice);
    if (isNaN(price) || price < 0) {
      alert('Prix invalide');
      return;
    }
    try {
      dbEngine.updateProduct(editingProduct.id, {
        name: editProdName.trim(),
        category_id: editProdCategory,
        price,
        description: editProdDesc.trim(),
        image_url: editProdImage.trim() || undefined,
        display_order: parseInt(editProdOrder, 10) || editingProduct.display_order
      });
      setEditingProduct(null);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  const handleDeleteProduct = (p: Product) => {
    if (!window.confirm(`Supprimer le produit "${p.name}" ? (Impossible s'il est référencé par des commandes)`)) return;
    try {
      dbEngine.deleteProduct(p.id);
    } catch (err: any) {
      alert(err?.message);
    }
  };

  const handleSaveWifi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurantId) return;
    dbEngine.updateRestaurant(
      restaurantId,
      {
        wifi_ssid: wifiSsid.trim(),
        wifi_password: wifiPassword.trim(),
      },
      currentUser?.id,
      currentUser?.full_name
    );
    setWifiSavedNotice('Paramètres Wi-Fi mis à jour pour tous les clients.');
    setTimeout(() => setWifiSavedNotice(null), 4000);
  };

  const handleRunTests = async () => {
    setIsRunningTests(true);
    try {
      const res = await runAllTests();
      setTestResults(res);
    } catch (e) {
      console.error(e);
    } finally {
      setIsRunningTests(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-20">
      {/* Top Banner */}
      <div className="bg-slate-900 text-white px-4 py-5 border-b border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-amber-400 text-slate-950 font-black text-xs">
                GÉRANT
              </span>
              <h1 className="text-xl font-black tracking-tight">
                Direction — {currentRestaurant?.name}
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Supervision temps réel, menu, tables et journal d'audit
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isDemoMode && (
              <button
                onClick={() => {
                     if (window.confirm('Effacer les données locales et recharger depuis la base de données ?')) {
                     dbEngine.resetToSeed();
                   }
                }}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Réinitialiser Démo
              </button>
            )}
            <button
              onClick={() => {
                setActiveTab('TESTS');
                handleRunTests();
              }}
              className="px-3.5 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Lancer les 15 Tests
            </button>
          </div>
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-20 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-2 overflow-x-auto py-2.5">
          {[
            { id: 'KPIS', label: 'Indicateurs KPIs', icon: TrendingUp },
            { id: 'TABLES', label: 'Gestion Tables & QR', icon: QrCode },
            { id: 'SERVERS', label: 'Serveurs & Affectations', icon: Users },
            { id: 'MENU', label: 'Menu & Produits', icon: UtensilsCrossed },
            { id: 'SESSIONS', label: 'Sessions & Commandes', icon: Clock },
            { id: 'PAYMENTS', label: 'Encaissements', icon: CreditCard },
            { id: 'AUDIT', label: 'Journal d\'Audit', icon: FileText },
            { id: 'TESTS', label: 'Tests & Diagnostics (15)', icon: ShieldCheck, highlight: true }
          ].map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 ${
                  isSelected
                    ? 'bg-slate-900 text-white shadow-xs'
                    : tab.highlight
                    ? 'text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 ${tab.highlight && !isSelected ? 'text-amber-600' : ''}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* ===================================================================
            TAB 1: KPIS DASHBOARD
           =================================================================== */}
        {activeTab === 'KPIS' && (
          <div className="space-y-6">
            {/* Top Cards Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Chiffre d'Affaires (Jour)
                </span>
                <p className="text-2xl font-black text-slate-900 mt-1">
                  {totalRevenue.toFixed(3)} <span className="text-xs font-bold text-slate-500">{currency}</span>
                </p>
                <div className="mt-2 text-[10px] text-slate-500 flex gap-2">
                  <span>Espèces: <strong>{cashRevenue.toFixed(3)}</strong></span>
                  <span>•</span>
                  <span>TPE: <strong>{tpeRevenue.toFixed(3)}</strong></span>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Sessions Ouvertes
                </span>
                <p className="text-2xl font-black text-indigo-600 mt-1">
                  {openSessionsCount}
                </p>
                <p className="text-[10px] text-slate-500 mt-2">
                  {billsRequestedCount} demande(s) d'addition
                </p>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Occupation des Tables
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <p className="text-2xl font-black text-slate-900">{occupiedTablesCount}</p>
                  <span className="text-xs font-semibold text-slate-400">/ {tables.length} tables</span>
                </div>
                <p className="text-[10px] text-emerald-600 font-semibold mt-2">
                  {availableTablesCount} table(s) disponibles
                </p>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Commandes en Cours
                </span>
                <p className="text-2xl font-black text-amber-500 mt-1">
                  {pendingOrdersCount}
                </p>
                <p className="text-[10px] text-slate-500 mt-2">
                  {allOrders.length} commande(s) au total
                </p>
              </div>
            </div>

            {/* Split Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Payment Methods Breakdown */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-4 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-indigo-600" />
                  Répartition des Règlements
                </h3>
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                        <Banknote className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-xs">Espèces (Cash)</p>
                        <p className="text-[10px] text-slate-400">
                          {payments.filter((p) => p.method === 'CASH').length} transaction(s)
                        </p>
                      </div>
                    </div>
                    <span className="font-black text-sm text-slate-900">{cashRevenue.toFixed(3)} {currency}</span>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-xs">TPE (Carte bancaire)</p>
                        <p className="text-[10px] text-slate-400">
                          {payments.filter((p) => p.method === 'TPE').length} transaction(s)
                        </p>
                      </div>
                    </div>
                    <span className="font-black text-sm text-slate-900">{tpeRevenue.toFixed(3)} {currency}</span>
                  </div>
                </div>
              </div>

              {/* Realtime Live Room Status */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-4 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-500" />
                  État Instantané des Tables
                </h3>
                <div className="grid grid-cols-5 gap-2">
                  {tables.map((tbl) => {
                    const statusColor = {
                      AVAILABLE: 'bg-emerald-100 border-emerald-300 text-emerald-900',
                      OCCUPIED: 'bg-blue-100 border-blue-300 text-blue-900',
                      BILL_REQUESTED: 'bg-amber-300 border-amber-500 text-slate-950 font-black animate-pulse',
                      PAYMENT_PENDING: 'bg-purple-100 border-purple-300 text-purple-900'
                    };
                    return (
                      <div
                        key={tbl.id}
                        className={`p-2 rounded-xl border text-center ${statusColor[tbl.status]}`}
                      >
                        <span className="text-xs font-black block">#{tbl.table_number}</span>
                        <span className="text-[9px] uppercase tracking-wider block opacity-75">{tbl.status.slice(0, 4)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Guest Wi-Fi Configuration Card */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-sky-600" />
                    Wi-Fi Clients (Zoo Bar)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Les informations enregistrées ici s&apos;affichent immédiatement dans le menu QR des clients.
                  </p>
                </div>
                {wifiSavedNotice && (
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                    {wifiSavedNotice}
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveWifi} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Nom du réseau (SSID)
                  </label>
                  <input
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    placeholder="Ex: ZOO_BAR_GUEST"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Mot de passe Wi-Fi
                  </label>
                  <div className="relative">
                    <input
                      type={showWifiPassword ? 'text' : 'password'}
                      value={wifiPassword}
                      onChange={(e) => setWifiPassword(e.target.value)}
                      placeholder="Mot de passe client (laisser vide si ouvert)"
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowWifiPassword((prev) => !prev)}
                      aria-label={showWifiPassword ? 'Masquer le mot de passe Wi-Fi' : 'Afficher le mot de passe Wi-Fi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showWifiPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition shadow-sm"
                  >
                    Enregistrer le Wi-Fi
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 2: TABLES & QR MANAGEMENT
           =================================================================== */}
        {activeTab === 'TABLES' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-black text-base text-slate-900">Tables & QR Codes</h2>
                <p className="text-xs text-slate-500">Chaque table dispose d'un QR code permanent unique</p>
              </div>
              <button
                onClick={() => setIsAddingTable(true)}
                className="py-2 px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
              >
                + Ajouter une Table
              </button>
            </div>

            {/* Add Table Modal */}
            {isAddingTable && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm mb-4 animate-in fade-in">
                <form onSubmit={handleCreateTable} className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Numéro de table :</label>
                    <input
                      type="text"
                      value={newTableNum}
                      onChange={(e) => setNewTableNum(e.target.value)}
                      placeholder="Ex: 11"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-32 focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Zone :</label>
                    <select
                      value={newTableZone}
                      onChange={(e) => setNewTableZone(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:border-amber-400"
                    >
                      <option value="Terrasse">Terrasse</option>
                      <option value="Salle Lounge">Salle Lounge</option>
                      <option value="Bar VIP">Bar VIP</option>
                      <option value="Mezzanine">Mezzanine</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Capacité :</label>
                    <input
                      type="number"
                      value={newTableCapacity}
                      onChange={(e) => setNewTableCapacity(e.target.value)}
                      placeholder="Ex: 4"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-24 focus:outline-hidden focus:border-amber-400"
                      min="1"
                      max="20"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="py-2.5 px-4 bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs rounded-xl transition"
                  >
                    Enregistrer
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddingTable(false)}
                    className="py-2.5 px-3 text-xs text-slate-500 hover:text-slate-800"
                  >
                    Annuler
                  </button>
                </form>
              </div>
            )}

            {/* Edit Table Form */}
            {editingTable && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm mb-4 animate-in fade-in">
                <form onSubmit={handleUpdateTable} className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Numéro de table :</label>
                    <input
                      type="text"
                      value={editTableNum}
                      onChange={(e) => setEditTableNum(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-32 focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Zone :</label>
                    <select
                      value={editTableZone}
                      onChange={(e) => setEditTableZone(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 focus:outline-hidden focus:border-amber-400"
                    >
                      <option value="Terrasse">Terrasse</option>
                      <option value="Salle Lounge">Salle Lounge</option>
                      <option value="Bar VIP">Bar VIP</option>
                      <option value="Mezzanine">Mezzanine</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Capacité :</label>
                    <input
                      type="number"
                      value={editTableCapacity}
                      onChange={(e) => setEditTableCapacity(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-24 focus:outline-hidden focus:border-amber-400"
                      min="1"
                      max="20"
                      required
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editTableActive}
                      onChange={(e) => setEditTableActive(e.target.checked)}
                      className="w-4 h-4 accent-amber-500"
                    />
                    Table active
                  </label>
                  <button
                    type="submit"
                    className="py-2.5 px-4 bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs rounded-xl transition"
                  >
                    Enregistrer
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTable(null)}
                    className="py-2.5 px-3 text-xs text-slate-500 hover:text-slate-800"
                  >
                    Annuler
                  </button>
                </form>
              </div>
            )}

            {/* Tables Table Grid */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                    <th className="p-3.5">Numéro</th>
                    <th className="p-3.5">Zone</th>
                    <th className="p-3.5">Statut Actuel</th>
                    <th className="p-3.5">Session en cours</th>
                    <th className="p-3.5">Serveurs assignés</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allTablesRaw.map((t) => {
                    const activeSess = dbEngine.getActiveSession(t.id);
                    const assignedServers = servers.filter((s) =>
                      dbEngine.getServerAssignedTableIds(s.id).includes(t.id)
                    );

                    return (
                      <tr key={t.id} className={`hover:bg-slate-50/50 ${!t.is_active ? 'opacity-50' : ''}`}>
                        <td className="p-3.5 font-black text-slate-900 text-sm">
                          Table {t.table_number}
                          {!t.is_active && (
                            <span className="ml-2 text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 uppercase">Désactivée</span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-600">{t.zone}</td>
                        <td className="p-3.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            !t.is_active
                              ? 'bg-slate-200 text-slate-600'
                              : t.status === 'AVAILABLE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : t.status === 'BILL_REQUESTED'
                              ? 'bg-amber-400 text-slate-950 font-black'
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            {!t.is_active ? 'INACTIVE' : t.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-600">
                          {activeSess ? (
                            <span className="font-mono text-indigo-600 font-bold">
                              {activeSess.session_code} ({activeSess.total_amount.toFixed(3)} {currency})
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-600">
                          {assignedServers.length > 0 ? (
                            assignedServers.map((s) => s.username).join(', ')
                          ) : (
                            <span className="text-amber-600 text-[10px]">Non assignée</span>
                          )}
                        </td>
                        <td className="p-3.5 text-right space-x-1.5">
                          <button
                            onClick={() => setSelectedQrTable(t)}
                            className="py-1.5 px-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            QR Code
                          </button>
                          <button
                            onClick={() => handleRotateQr(t.id)}
                            title="Régénérer le jeton QR de cette table"
                            className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Régénérer
                          </button>
                          <button
                            onClick={() => openEditTable(t)}
                            className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
                          >
                            Modifier
                          </button>
                          <button
                            onClick={() => handleDeleteTable(t)}
                            className="py-1.5 px-2.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-semibold transition"
                          >
                            Supprimer
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 3: SERVERS & ASSIGNMENTS
           =================================================================== */}
         {activeTab === 'SERVERS' && (
           <div className="space-y-4">
             <div className="flex items-center justify-between">
               <div>
                 <h2 className="font-black text-base text-slate-900">Équipe & Affectation des Tables</h2>
                 <p className="text-xs text-slate-500">Affectez plusieurs tables à chaque serveur (Section 7 & 13)</p>
               </div>
               <div className="flex items-center gap-2">
                 {isDemoMode && (
                   <div className="relative">
                     <button
                       onClick={() => setShowAccountMenu(!showAccountMenu)}
                       className="flex items-center gap-1.5 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition border border-slate-700"
                     >
                       <span>Changer de compte (Démo)</span>
                       <ChevronDown className="w-3.5 h-3.5" />
                     </button>

                     {showAccountMenu && (
                       <>
                         <div className="fixed inset-0 z-40" onClick={() => setShowAccountMenu(false)} />
                         <div className="absolute right-0 top-10 w-56 bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-100 z-50 p-2 animate-in fade-in duration-150">
                           <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 py-1.5">
                             Comptes de démonstration
                           </p>
                            {staffProfiles.map((staff) => (
                              <button
                                key={staff.id}
                                onClick={() => {
                                  switchUser(staff.id);
                                  setShowAccountMenu(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition ${
                                  currentUser?.id === staff.id
                                    ? 'bg-amber-100 text-amber-900 font-semibold'
                                    : 'hover:bg-slate-100 text-slate-700'
                                }`}
                              >
                                <div>
                                  <div>{staff.full_name} ({staff.role === 'MANAGER' ? 'Gérant' : 'Serveur'})</div>
                                  <div className="text-[10px] text-slate-400">{staff.username}</div>
                                </div>
                                {currentUser?.id === staff.id && (
                                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                                )}
                              </button>
                            ))}
                         </div>
                       </>
                     )}
                   </div>
                 )}
                 <button
                   onClick={() => setIsAddingServer(true)}
                   className="py-2 px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                 >
                   + Nouveau Serveur
                 </button>
               </div>
             </div>

            {/* Add Server Form */}
            {isAddingServer && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm mb-4 animate-in fade-in">
                <form onSubmit={handleCreateServer} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Identifiant (Username) :</label>
                    <input
                      type="text"
                      value={newServerUsername}
                      onChange={(e) => setNewServerUsername(e.target.value)}
                      placeholder="Ex: U875"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Nom complet :</label>
                    <input
                      type="text"
                      value={newServerName}
                      onChange={(e) => setNewServerName(e.target.value)}
                      placeholder="Ex: Hedi Serveur"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Email :</label>
                    <input
                      type="email"
                      value={newServerEmail}
                      onChange={(e) => setNewServerEmail(e.target.value)}
                      placeholder="hedi@zoobar.tn"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                  {!isDemoMode && (
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Mot de passe (min 8) :</label>
                      <input
                        type="password"
                        value={newServerPassword}
                        onChange={(e) => setNewServerPassword(e.target.value)}
                        placeholder="••••••••"
                        minLength={8}
                        className="text-xs p-2.5 rounded-xl border border-slate-200 w-full focus:outline-hidden focus:border-amber-400"
                        required
                      />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="py-2.5 px-4 bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs rounded-xl transition"
                    >
                      Créer
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingServer(false)}
                      className="py-2.5 px-3 text-xs text-slate-500 hover:text-slate-800"
                    >
                      Annuler
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Servers List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {servers.map((srv) => {
                const assigned = dbEngine.getServerAssignedTableIds(srv.id);
                const assignedTableNumbers = tables
                  .filter((t) => assigned.includes(t.id))
                  .map((t) => t.table_number);

                return (
                  <div key={srv.id} className="bg-white rounded-3xl p-5 border border-slate-200 shadow-2xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-sm text-slate-900">{srv.full_name}</span>
                            <span className="bg-slate-900 text-amber-300 font-bold text-[10px] px-2 py-0.5 rounded-full">
                              {srv.username}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{srv.email}</p>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          srv.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}>
                          {srv.is_active ? 'Actif' : 'Désactivé'}
                        </span>
                      </div>

                      <div className="py-3">
                        <span className="text-xs font-bold text-slate-700 block mb-1.5">
                          Tables affectées ({assignedTableNumbers.length}) :
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {assignedTableNumbers.length === 0 ? (
                            <span className="text-xs text-slate-400">Aucune table attribuée</span>
                          ) : (
                            assignedTableNumbers.map((num) => (
                              <span
                                key={num}
                                className="bg-slate-100 text-slate-800 font-extrabold text-xs px-2.5 py-1 rounded-lg border border-slate-200"
                              >
                                Table {num}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex gap-2">
                      <button
                        onClick={() => {
                          setAssigningServer(srv.id);
                          setAssignedTablesSelection(assigned);
                        }}
                        className="flex-1 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition"
                      >
                        Modifier les tables
                      </button>
                      <button
                        onClick={() => dbEngine.toggleServerStatus(srv.id, restaurantId)}
                        className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition"
                      >
                        {srv.is_active ? 'Désactiver' : 'Réactiver'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Assign Tables */}
            {assigningServer && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
                <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl p-6 border border-slate-100">
                  <h3 className="font-black text-base mb-1">Affecter les tables</h3>
                  <p className="text-xs text-slate-500 mb-4">
                    Cochez les tables attribuées à ce serveur. Il recevra uniquement les alertes de ses tables.
                  </p>

                  <div className="grid grid-cols-3 gap-2 max-h-60 overflow-y-auto mb-4 p-1">
                    {tables.map((t) => {
                      const isChecked = assignedTablesSelection.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setAssignedTablesSelection((prev) =>
                              isChecked ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                            );
                          }}
                          className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-between ${
                            isChecked
                              ? 'bg-amber-400 border-amber-500 text-slate-950 shadow-xs'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span>Table {t.table_number}</span>
                          {isChecked && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveAssignments}
                      className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition"
                    >
                      Enregistrer Affectation
                    </button>
                    <button
                      onClick={() => setAssigningServer(null)}
                      className="py-2.5 px-4 text-xs text-slate-600 hover:text-slate-900"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 4: MENU & PRODUCTS MANAGEMENT
           =================================================================== */}
        {activeTab === 'MENU' && (
          <div className="space-y-6">
            {/* Header with actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-black text-base text-slate-900">Carte & Produits</h2>
                <p className="text-xs text-slate-500">
                  Gérez les prix, descriptions et la disponibilité instantanée
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setIsAddingCategory(true)}
                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition"
                >
                  + Nouvelle Catégorie
                </button>
                <button
                  onClick={() => setIsAddingProduct(true)}
                  className="py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition"
                >
                  + Nouveau Produit
                </button>
              </div>
            </div>

            {/* Add Category Form */}
            {isAddingCategory && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm animate-in fade-in">
                <form onSubmit={handleCreateCategory} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Nom de la catégorie (ex: Vins & Champagnes)"
                    className="text-xs p-2.5 rounded-xl border border-slate-200 flex-1 focus:outline-hidden focus:border-amber-400"
                    required
                  />
                  <button type="submit" className="py-2.5 px-4 bg-amber-400 text-slate-950 font-bold text-xs rounded-xl">
                    Ajouter
                  </button>
                  <button type="button" onClick={() => setIsAddingCategory(false)} className="text-xs text-slate-500">
                    Annuler
                  </button>
                </form>
              </div>
            )}

            {/* Add Product Form */}
            {isAddingProduct && (
              <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-md animate-in fade-in">
                <h4 className="font-bold text-sm mb-3">Créer un nouveau produit</h4>
                <form onSubmit={handleCreateProduct} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1">Nom du produit :</label>
                    <input
                      type="text"
                      value={newProdName}
                      onChange={(e) => setNewProdName(e.target.value)}
                      placeholder="Ex: Gin Tonic Concombre"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Catégorie :</label>
                    <select
                      value={newProdCategory}
                      onChange={(e) => setNewProdCategory(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      required
                    >
                      <option value="">Sélectionner une catégorie</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Prix ({currency}) :</label>
                    <input
                      type="number"
                      step="0.1"
                      value={newProdPrice}
                      onChange={(e) => setNewProdPrice(e.target.value)}
                      placeholder="Ex: 19.500"
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Description :</label>
                    <input
                      type="text"
                      value={newProdDesc}
                      onChange={(e) => setNewProdDesc(e.target.value)}
                      placeholder="Ingrédients, saveurs..."
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-xs font-semibold block mb-1">Image du produit :</label>
                    <div className="flex gap-2 items-start">
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleImageUpload(file, setNewProdImage);
                        }}
                        disabled={isUploadingImage}
                        className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      />
                      {isUploadingImage && (
                        <span className="text-xs text-amber-600 font-semibold py-2.5">Uploading...</span>
                      )}
                    </div>
                    {newProdImage && (
                      <div className="mt-2">
                        <img src={newProdImage} alt="Preview" className="h-20 w-20 object-cover rounded-lg border border-slate-200" />
                        <button
                          type="button"
                          onClick={() => setNewProdImage('')}
                          className="text-xs text-red-600 mt-1 hover:underline"
                        >
                          Remove image
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="md:col-span-2 flex gap-2 pt-2">
                    <button type="submit" className="py-2.5 px-4 bg-amber-400 font-bold text-xs text-slate-950 rounded-xl">
                      Enregistrer le produit
                    </button>
                    <button type="button" onClick={() => setIsAddingProduct(false)} className="text-xs text-slate-500">
                      Annuler
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Categories management */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 mb-3">Catégories</h4>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => {
                  const prodCount = products.filter((p) => p.category_id === c.id).length;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                    >
                      <span className="font-bold text-slate-800">{c.name}</span>
                      <span className="text-[10px] text-slate-400">({prodCount})</span>
                      <button
                        onClick={() => openEditCategory(c)}
                        className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-600 font-semibold text-[10px] border border-slate-200 transition"
                      >
                        Modifier
                      </button>
                      <button
                        onClick={() => handleDeleteCategory(c)}
                        className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 font-semibold text-[10px] border border-red-100 transition"
                      >
                        Suppr.
                      </button>
                    </div>
                  );
                })}
                {categories.length === 0 && (
                  <p className="text-xs text-slate-400">Aucune catégorie — créez-en une ci-dessus.</p>
                )}
              </div>
            </div>

            {/* Edit Category Form */}
            {editingCategory && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm animate-in fade-in">
                <form onSubmit={handleUpdateCategory} className="flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-48">
                    <label className="text-xs font-bold text-slate-700 block mb-1">Nom de la catégorie :</label>
                    <input
                      type="text"
                      value={editCategoryName}
                      onChange={(e) => setEditCategoryName(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Ordre d'affichage :</label>
                    <input
                      type="number"
                      value={editCategoryOrder}
                      onChange={(e) => setEditCategoryOrder(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-24 focus:outline-hidden focus:border-amber-400"
                    />
                  </div>
                  <button type="submit" className="py-2.5 px-4 bg-amber-400 text-slate-950 font-bold text-xs rounded-xl">
                    Enregistrer
                  </button>
                  <button type="button" onClick={() => setEditingCategory(null)} className="py-2.5 px-3 text-xs text-slate-500">
                    Annuler
                  </button>
                </form>
              </div>
            )}

            {/* Edit Product Form */}
            {editingProduct && (
              <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-md animate-in fade-in">
                <h4 className="font-bold text-sm mb-3">Modifier le produit</h4>
                <form onSubmit={handleUpdateProduct} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1">Nom du produit :</label>
                    <input
                      type="text"
                      value={editProdName}
                      onChange={(e) => setEditProdName(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Catégorie :</label>
                    <select
                      value={editProdCategory}
                      onChange={(e) => setEditProdCategory(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      required
                    >
                      <option value="">Sélectionner une catégorie</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Prix ({currency}) :</label>
                    <input
                      type="number"
                      step="0.001"
                      value={editProdPrice}
                      onChange={(e) => setEditProdPrice(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Ordre d'affichage :</label>
                    <input
                      type="number"
                      value={editProdOrder}
                      onChange={(e) => setEditProdOrder(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-xs font-semibold block mb-1">Description :</label>
                    <input
                      type="text"
                      value={editProdDesc}
                      onChange={(e) => setEditProdDesc(e.target.value)}
                      className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-xs font-semibold block mb-1">Image du produit :</label>
                    <div className="flex gap-2 items-start">
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleImageUpload(file, setEditProdImage);
                        }}
                        disabled={isUploadingImage}
                        className="text-xs p-2.5 rounded-xl border border-slate-200 w-full"
                      />
                      {isUploadingImage && (
                        <span className="text-xs text-amber-600 font-semibold py-2.5">Uploading...</span>
                      )}
                    </div>
                    {editProdImage && (
                      <div className="mt-2">
                        <img src={editProdImage} alt="Preview" className="h-20 w-20 object-cover rounded-lg border border-slate-200" />
                        <button
                          type="button"
                          onClick={() => setEditProdImage('')}
                          className="text-xs text-red-600 mt-1 hover:underline"
                        >
                          Remove image
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="md:col-span-2 flex gap-2 pt-2">
                    <button type="submit" className="py-2.5 px-4 bg-amber-400 font-bold text-xs text-slate-950 rounded-xl">
                      Enregistrer les modifications
                    </button>
                    <button type="button" onClick={() => setEditingProduct(null)} className="text-xs text-slate-500">
                      Annuler
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Products Table */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                    <th className="p-3.5">Image</th>
                    <th className="p-3.5">Produit</th>
                    <th className="p-3.5">Catégorie</th>
                    <th className="p-3.5">Prix</th>
                    <th className="p-3.5">Disponibilité</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => {
                    const cat = categories.find((c) => c.id === p.category_id);

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/50">
                        <td className="p-3.5">
                          {p.image_url ? (
                            <img src={p.image_url} alt={p.name} className="h-12 w-12 object-cover rounded-lg border border-slate-200" />
                          ) : (
                            <div className="h-12 w-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-[10px]">
                              No img
                            </div>
                          )}
                        </td>
                        <td className="p-3.5">
                          <span className="font-bold text-slate-900 block">{p.name}</span>
                          <span className="text-[11px] text-slate-500 line-clamp-1">{p.description}</span>
                        </td>
                        <td className="p-3.5 text-slate-600">{cat?.name || '—'}</td>
                        <td className="p-3.5 font-extrabold text-slate-900 text-sm">
                          {p.price.toFixed(3)} {currency}
                        </td>
                        <td className="p-3.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            p.available ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800 font-black'
                          }`}>
                            {p.available ? 'Disponible' : 'Épuisé'}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openEditProduct(p)}
                              className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
                            >
                              Modifier
                            </button>
                            <button
                              onClick={() => dbEngine.toggleProductAvailability(p.id)}
                              className={`py-1.5 px-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                                p.available
                                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              }`}
                            >
                              {p.available ? (
                                <>
                                  <ToggleRight className="w-4 h-4 text-emerald-600" />
                                  Rupture
                                </>
                              ) : (
                                <>
                                  <ToggleLeft className="w-4 h-4" />
                                  Disponible
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(p)}
                              className="py-1.5 px-2.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-semibold transition"
                            >
                              Suppr.
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 5: SESSIONS & LIVE ORDERS
           =================================================================== */}
        {activeTab === 'SESSIONS' && (
          <div className="space-y-4">
            <h2 className="font-black text-base text-slate-900">Registre des Sessions de Table</h2>

            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                    <th className="p-3.5">Session</th>
                    <th className="p-3.5">Table</th>
                    <th className="p-3.5">Ouverture</th>
                    <th className="p-3.5">Clôture</th>
                    <th className="p-3.5">Statut</th>
                    <th className="p-3.5 text-right">Total Cumulé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s) => {
                    const tbl = tables.find((t) => t.id === s.table_id);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/50">
                        <td className="p-3.5 font-mono font-bold text-indigo-600">{s.session_code}</td>
                        <td className="p-3.5 font-bold text-slate-900">Table {tbl?.table_number || '?'}</td>
                        <td className="p-3.5 text-slate-500">{new Date(s.opened_at).toLocaleTimeString()}</td>
                        <td className="p-3.5 text-slate-500">
                          {s.closed_at ? new Date(s.closed_at).toLocaleTimeString() : '—'}
                        </td>
                        <td className="p-3.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            s.status === 'OPEN'
                              ? 'bg-emerald-100 text-emerald-800'
                              : s.status === 'CLOSED'
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {s.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right font-black text-slate-900 text-sm">
                          {s.total_amount.toFixed(3)} {currency}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 6: PAYMENTS JOURNAL
           =================================================================== */}
        {activeTab === 'PAYMENTS' && (
          <div className="space-y-4">
            <h2 className="font-black text-base text-slate-900">Journal des Paiements & Règlements</h2>

            {payments.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-3xl border border-slate-200 text-slate-400">
                <CreditCard className="w-12 h-12 mx-auto mb-2 opacity-30" />
                <p className="text-sm font-semibold">Aucun paiement enregistré pour l'instant.</p>
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                      <th className="p-3.5">Date & Heure</th>
                      <th className="p-3.5">Table</th>
                      <th className="p-3.5">Mode</th>
                      <th className="p-3.5">Montant</th>
                      <th className="p-3.5">Encaissé par</th>
                      <th className="p-3.5 text-right">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((p) => {
                      const tbl = tables.find((t) => t.id === p.table_id);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="p-3.5 text-slate-600">
                            {new Date(p.created_at).toLocaleString()}
                          </td>
                          <td className="p-3.5 font-bold text-slate-900">Table {tbl?.table_number || '?'}</td>
                          <td className="p-3.5">
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                              p.method === 'CASH' ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-100 text-indigo-800'
                            }`}>
                              {p.method}
                            </span>
                          </td>
                          <td className="p-3.5 font-black text-sm text-slate-900">
                            {p.amount.toFixed(3)} {currency}
                          </td>
                          <td className="p-3.5 text-slate-600">{p.notes || 'Staff'}</td>
                          <td className="p-3.5 text-right">
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                              {p.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 7: AUDIT LOGS
           =================================================================== */}
        {activeTab === 'AUDIT' && (
          <div className="space-y-4">
            <h2 className="font-black text-base text-slate-900">Journal d'Audit Sécurisé (Section 24)</h2>
            <p className="text-xs text-slate-500">Traçabilité complète des actions personnel et client</p>

            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/50">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center font-bold shrink-0 mt-0.5">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">{log.action}</span>
                        <span className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded-md text-slate-600">
                          {log.entity_type}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Par: <strong>{log.user_name || 'Système'}</strong> • Détails :{' '}
                        {log.details ? JSON.stringify(log.details) : '—'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {new Date(log.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 8: AUTOMATED TESTS & DIAGNOSTICS (SECTION 31)
           =================================================================== */}
        {activeTab === 'TESTS' && (
          <div className="space-y-4">
            <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-400" />
                  <h3 className="font-black text-lg">Banc de Test Automatisé des 15 Scénarios Critiques</h3>
                </div>
                <p className="text-xs text-slate-300 mt-1 max-w-xl">
                  Exécute et valide les 15 flux métier critiques décrits dans la Section 31 du cahier des charges : session unique, commandes multiples, transmission caisse, RLS, double paiement bloqué, libération table, et produit indisponible.
                </p>
              </div>

              <button
                onClick={handleRunTests}
                disabled={isRunningTests}
                className="py-3 px-5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 font-black text-xs rounded-2xl flex items-center justify-center gap-2 shadow-lg transition shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                {isRunningTests ? 'Exécution des tests...' : 'Exécuter tous les tests'}
              </button>
            </div>

            {testResults && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-4 bg-white rounded-2xl border border-slate-200">
                    <span className="text-xs text-slate-500">Total Scénarios</span>
                    <p className="text-2xl font-black text-slate-900">{testResults.total}</p>
                  </div>
                  <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200">
                    <span className="text-xs text-emerald-700 font-bold">Succès (100%)</span>
                    <p className="text-2xl font-black text-emerald-800">{testResults.passed}</p>
                  </div>
                  <div className="p-4 bg-red-50 rounded-2xl border border-red-200">
                    <span className="text-xs text-red-700 font-bold">Échecs</span>
                    <p className="text-2xl font-black text-red-800">{testResults.failed}</p>
                  </div>
                </div>

                <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden divide-y divide-slate-100 shadow-2xs">
                  {testResults.results.map((r) => (
                    <div key={r.id} className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/50">
                      <div className="flex items-start gap-3">
                        {r.passed ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-xs text-slate-900">{r.title}</span>
                            <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-slate-100 text-slate-600">
                              {r.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1">{r.details}</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                        {r.durationMs} ms
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* QR Code Modal */}
      {selectedQrTable && currentRestaurant && (
        <QRCodeModal
          table={selectedQrTable}
          restaurant={currentRestaurant}
          onClose={() => setSelectedQrTable(null)}
          onOpenClientView={(restId, tblId, qrToken) => {
            setSelectedQrTable(null);
            if (onOpenTableClient) onOpenTableClient(restId, tblId, qrToken);
          }}
        />
      )}
    </div>
  );
};
