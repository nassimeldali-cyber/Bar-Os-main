import React from 'react';
import { FileText } from 'lucide-react';
import type { AuditLog } from '../../../types/database';

interface AuditTabProps {
  auditLogs: AuditLog[];
}

export const AuditTab: React.FC<AuditTabProps> = ({ auditLogs }) => {
  return (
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
  );
};
