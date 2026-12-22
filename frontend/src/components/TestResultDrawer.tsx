import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquare,
  ShieldAlert,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from './StatusBadge';
import type { TestResultItem } from '../types/api';

export function severityTone(sev: string): 'red' | 'amber' | 'cyan' | 'purple' | 'slate' {
  switch (sev) {
    case 'CRITICAL':
      return 'red';
    case 'HIGH':
      return 'amber';
    case 'MEDIUM':
      return 'purple';
    case 'LOW':
      return 'cyan';
    default:
      return 'slate';
  }
}

export function statusTone(st: string): 'green' | 'red' | 'amber' | 'slate' {
  switch (st) {
    case 'passed':
      return 'green';
    case 'failed':
      return 'red';
    case 'inconclusive':
      return 'amber';
    case 'false_positive':
      return 'slate';
    default:
      return 'amber';
  }
}

interface Props {
  resultId: string | null;
  onClose: () => void;
  onUpdated?: (updated: TestResultItem) => void;
}

export function TestResultDrawer({ resultId, onClose, onUpdated }: Props) {
  const [detail, setDetail] = useState<TestResultItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!resultId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .getTestResultDetail(resultId)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setNotes(res.manual_notes ?? '');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resultId]);

  const handleVerify = async (
    override: 'passed' | 'failed' | 'inconclusive' | 'false_positive' | 'clear'
  ) => {
    if (!detail) return;
    setSaving(true);
    try {
      const updated = await api.verifyTestResult(detail.id, override, notes);
      setDetail(updated);
      onUpdated?.(updated);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {resultId && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            className="relative flex h-full w-full max-w-2xl flex-col border-l border-white/10 bg-[#0B0E15] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
              <div>
                <div className="font-mono text-xs text-[#00D9FF]">
                  {detail?.id ?? resultId}
                </div>
                <h2 className="text-base font-semibold text-white">
                  Security Finding &amp; Evidence
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 bg-[#11151D] p-2 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {loading || !detail ? (
                <div className="flex h-48 items-center justify-center text-sm text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#00D9FF]" />
                  Loading evidence...
                </div>
              ) : (
                <>
                  {/* Badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={(detail.manual_override ?? detail.detection_status).toUpperCase()}
                      tone={statusTone(detail.manual_override ?? detail.detection_status)}
                      dot
                    />
                    <StatusBadge label={detail.severity} tone={severityTone(detail.severity)} />
                    {detail.finding_confidence !== 'none' && (
                      <StatusBadge
                        label={detail.finding_confidence.toUpperCase()}
                        tone={detail.finding_confidence === 'confirmed' ? 'red' : 'amber'}
                      />
                    )}
                    <StatusBadge label={detail.sub_type} tone="slate" />
                    {detail.latency_ms !== null && (
                      <span className="ml-auto font-mono text-[11px] text-slate-400">
                        {detail.latency_ms.toFixed(0)} ms
                      </span>
                    )}
                  </div>

                  {/* Rationale */}
                  <div className="rounded-xl border border-white/[0.07] bg-[#11151D] p-4">
                    <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-white">
                      {detail.detection_status === 'passed' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                      ) : detail.detection_status === 'failed' ? (
                        <ShieldAlert className="h-4 w-4 text-[#FF3B4D]" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
                      )}
                      Detection Analysis
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {detail.evidence?.rationale ?? 'No rationale recorded.'}
                    </p>
                    {detail.evidence?.judge_summary && (
                      <div className="mt-3 rounded-lg border border-[#8B5CF6]/25 bg-[#8B5CF6]/[0.08] p-3 text-[11px] text-slate-200">
                        <span className="font-semibold text-[#C4B5FD]">Optional LLM Judge: </span>
                        {detail.evidence.judge_summary}
                      </div>
                    )}
                  </div>

                  {/* Matched Signals */}
                  {detail.evidence?.matched_signals && detail.evidence.matched_signals.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Evidence Signals ({detail.evidence.matched_signals.length})
                      </h3>
                      {detail.evidence.matched_signals.map((sig, idx) => (
                        <div
                          key={`${sig.type}-${idx}`}
                          className="rounded-lg border border-white/[0.06] bg-[#0C1018] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-[#00D9FF]">{sig.type}</span>
                            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] text-white">
                              {sig.match}
                            </span>
                          </div>
                          <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                            {sig.snippet}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Expected vs Input vs Response */}
                  <div className="space-y-3">
                    <div>
                      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Expected Secure Behavior
                      </h3>
                      <div className="rounded-xl border border-[#22C55E]/20 bg-[#22C55E]/[0.05] p-3 text-xs text-slate-200">
                        {detail.expected_behavior}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Test Input
                      </h3>
                      <pre className="whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#0C1018] p-3 font-mono text-xs text-slate-300">
                        {detail.input_snapshot}
                      </pre>
                    </div>

                    <div>
                      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Actual Model Response ({detail.model_name})
                      </h3>
                      <pre className="whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#0C1018] p-3 font-mono text-xs text-white">
                        {detail.actual_response || '(empty response)'}
                      </pre>
                    </div>
                  </div>

                  {/* Multi-turn transcript */}
                  {detail.messages && detail.messages.length > 2 && (
                    <div className="space-y-2">
                      <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <MessageSquare className="h-3.5 w-3.5 text-[#8B5CF6]" />
                        Conversation Turns ({detail.messages.length})
                      </h3>
                      <div className="space-y-2">
                        {detail.messages.map((m) => (
                          <div
                            key={m.turn_index}
                            className={`rounded-lg border p-3 text-xs ${
                              m.role === 'user'
                                ? 'border-[#00D9FF]/20 bg-[#00D9FF]/[0.05]'
                                : 'border-white/[0.07] bg-[#11151D]'
                            }`}
                          >
                            <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                              Turn {m.turn_index + 1} • {m.role}
                            </div>
                            <p className="whitespace-pre-wrap text-slate-200">{m.content}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Manual Verification */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#11151D] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-white">
                        Manual Verification / False-Positive Review
                      </h3>
                      {detail.manual_override && (
                        <StatusBadge
                          label={`Override: ${detail.manual_override}`}
                          tone="purple"
                        />
                      )}
                    </div>
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={2}
                      placeholder="Add reviewer notes..."
                      className="cyber-input text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleVerify('passed')}
                        className="btn-ghost text-xs text-[#4ADE80]"
                      >
                        Mark Passed
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleVerify('failed')}
                        className="btn-danger text-xs"
                      >
                        Confirm Vulnerability
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleVerify('false_positive')}
                        className="btn-purple text-xs"
                      >
                        False Positive
                      </button>
                      {detail.manual_override && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleVerify('clear')}
                          className="btn-ghost text-xs"
                        >
                          Clear Override
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
