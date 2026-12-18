import React from 'react';
import { CreditCard } from 'lucide-react';
import type { Payment, TableItem } from '../../../types/database';

interface PaymentsTabProps {
  payments: Payment[];
  tables: TableItem[];
  currency: string;
}

export const PaymentsTab: React.FC<PaymentsTabProps> = ({ payments, tables, currency }) => {
  return (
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
                    <td className="p-3.5 font-bold text-slate-900">
                      Table {tbl?.table_number || '?'}
                    </td>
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
  );
};
