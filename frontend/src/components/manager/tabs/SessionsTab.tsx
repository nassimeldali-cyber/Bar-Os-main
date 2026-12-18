import React from 'react';
import type { TableSession, TableItem } from '../../../types/database';

interface SessionsTabProps {
  sessions: TableSession[];
  tables: TableItem[];
  currency: string;
}

export const SessionsTab: React.FC<SessionsTabProps> = ({ sessions, tables, currency }) => {
  return (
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
                  <td className="p-3.5 font-bold text-slate-900">
                    Table {tbl?.table_number || '?'}
                  </td>
                  <td className="p-3.5 text-slate-500">
                    {new Date(s.opened_at).toLocaleTimeString()}
                  </td>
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
  );
};
