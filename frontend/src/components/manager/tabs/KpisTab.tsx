import React from 'react';
import { TrendingUp, CreditCard, Banknote, Clock } from 'lucide-react';
import type { Payment, TableSession, TableItem } from '../../../types/database';

interface KpisTabProps {
  payments: Payment[];
  sessions: TableSession[];
  tables: TableItem[];
  allOrders: any[];
  currency: string;
}

export const KpisTab: React.FC<KpisTabProps> = ({
  payments,
  sessions,
  tables,
  allOrders,
  currency,
}) => {
  const totalRevenue = payments.reduce((sum, p) => sum + p.amount, 0);
  const cashRevenue = payments
    .filter((p) => p.method === 'CASH')
    .reduce((sum, p) => sum + p.amount, 0);
  const tpeRevenue = payments
    .filter((p) => p.method === 'TPE')
    .reduce((sum, p) => sum + p.amount, 0);
  const openSessionsCount = sessions.filter((s) =>
    ['OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING'].includes(s.status)
  ).length;
  const billsRequestedCount = sessions.filter((s) => s.status === 'ADDITION_REQUESTED').length;
  const occupiedTablesCount = tables.filter((t) => t.status !== 'AVAILABLE').length;
  const availableTablesCount = tables.filter((t) => t.status === 'AVAILABLE').length;
  const pendingOrdersCount = allOrders.filter(
    (o) => !['SERVED', 'CANCELLED'].includes(o.status)
  ).length;

  return (
    <div className="space-y-6">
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
          <p className="text-2xl font-black text-indigo-600 mt-1">{openSessionsCount}</p>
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
          <p className="text-2xl font-black text-amber-500 mt-1">{pendingOrdersCount}</p>
          <p className="text-[10px] text-slate-500 mt-2">{allOrders.length} commande(s) au total</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-2xs">
          <h3 className="font-bold text-sm text-slate-900 mb-4 flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500" />
            État Instantané des Tables
          </h3>
          <div className="grid grid-cols-5 gap-2">
            {tables.map((tbl) => {
              const statusColor: Record<string, string> = {
                AVAILABLE: 'bg-emerald-100 border-emerald-300 text-emerald-900',
                OCCUPIED: 'bg-blue-100 border-blue-300 text-blue-900',
                BILL_REQUESTED: 'bg-amber-300 border-amber-500 text-slate-950 font-black animate-pulse',
                PAYMENT_PENDING: 'bg-purple-100 border-purple-300 text-purple-900',
              };
              return (
                <div
                  key={tbl.id}
                  className={`p-2 rounded-xl border text-center ${statusColor[tbl.status]}`}
                >
                  <span className="text-xs font-black block">#{tbl.table_number}</span>
                  <span className="text-[9px] uppercase tracking-wider block opacity-75">
                    {tbl.status.slice(0, 4)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
