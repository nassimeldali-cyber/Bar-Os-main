import React from 'react';
import { Play, Sparkles, CheckCircle2, XCircle } from 'lucide-react';
import { runAllTests, TestResult } from '../../../lib/testRunner';

interface TestResultItem {
  id: string;
  title: string;
  category: string;
  details: string;
  passed: boolean;
  durationMs: number;
}

interface TestsTabProps {
  testResults: {
    total: number;
    passed: number;
    failed: number;
    results: TestResultItem[];
  } | null;
  isRunningTests: boolean;
  onRunTests: () => void;
}

export const TestsTab: React.FC<TestsTabProps> = ({
  testResults,
  isRunningTests,
  onRunTests,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h3 className="font-black text-lg">Banc de Test Automatisé des 15 Scénarios Critiques</h3>
          </div>
          <p className="text-xs text-slate-300 mt-1 max-w-xl">
            Exécute et valide les 15 flux métier critiques décrits dans la Section 31 du cahier des charges.
          </p>
        </div>

        <button
          onClick={onRunTests}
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
              <span className="text-xs text-emerald-700 font-bold">Succès</span>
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
  );
};
