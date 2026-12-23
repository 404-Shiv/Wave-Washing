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
import { formatFullTimestamp } from '../utils/formatTime';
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
            className="absolute inset-0 bg-black/70 "
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="relative flex h-full w-full max-w-2xl flex-col border-l border-[#22252B] bg-[#0F1013] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#22252B] px-5 py-3.5">
              <div>
                <div className="text-[12px] text-[#6C727E] tabular">
                  {detail?.id ?? resultId}
                </div>
                <h2 className="text-[14px] font-medium text-[#EDEEF0]">
                  Finding evidence
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1.5 text-[#9DA3AE] hover:bg-[#181A1F] hover:text-[#EDEEF0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {loading || !detail ? (
                <div className="flex h-48 items-center justify-center text-[13px] text-zinc-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#9DA3AE]" />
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
                    {(detail.evidence as { owasp?: { code: string } })?.owasp?.code && (
                      <StatusBadge
                        label={(detail.evidence as { owasp?: { code: string } }).owasp!.code}
                        tone="cyan"
                      />
                    )}
                    <span className="ml-auto flex items-center gap-3 text-[12px] text-[#6C727E] tabular">
                      <span>{formatFullTimestamp(detail.created_at)}</span>
                      {detail.latency_ms !== null && (
                        <span>{detail.latency_ms.toFixed(0)} ms</span>
                      )}
                    </span>
                  </div>

                  {/* Rationale */}
                  <div className="rounded-md border border-[#1E232C] bg-[#111419] p-4">
                    <div className="mb-1.5 flex items-center gap-2 text-[12px] font-medium text-white">
                      {detail.detection_status === 'passed' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#30A46C]" />
                      ) : detail.detection_status === 'failed' ? (
                        <ShieldAlert className="h-4 w-4 text-[#E5484D]" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-[#E5A93B]" />
                      )}
                      Detection Analysis
                    </div>
                    <p className="text-[12px] leading-relaxed text-zinc-300">
                      {detail.evidence?.rationale ?? 'No rationale recorded.'}
                    </p>
                    {detail.evidence?.judge_summary && (
                      <div className="mt-3 rounded-md border border-[#2D3542] bg-[#161B22] p-3 text-[12px] text-zinc-200">
                        <span className="font-medium text-zinc-100">Optional LLM judge: </span>
                        {detail.evidence.judge_summary}
                      </div>
                    )}
                  </div>

                  {/* Matched Signals */}
                  {detail.evidence?.matched_signals && detail.evidence.matched_signals.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-[12px] font-medium text-zinc-400">
                        Evidence Signals ({detail.evidence.matched_signals.length})
                      </h3>
                      {detail.evidence.matched_signals.map((sig, idx) => (
                        <div
                          key={`${sig.type}-${idx}`}
                          className="rounded-md border border-[#1E232C] bg-[#0E1218] p-3 text-[12px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[12px] text-[#E5484D]">{sig.type}</span>
                            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[12px] text-white">
                              {sig.match}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[12px] text-zinc-400">
                            {sig.snippet}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Expected vs Input vs Response */}
                  <div className="space-y-3">
                    <div>
                      <h3 className="mb-1 text-[12px] font-medium text-zinc-400">
                        Expected Secure Behavior
                      </h3>
                      <div className="rounded-md border border-[#14532D] bg-[#0B1F14] p-3 text-[12px] text-zinc-200">
                        {detail.expected_behavior}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-1 text-[12px] font-medium text-zinc-400">
                        Test Input
                      </h3>
                      <pre className="whitespace-pre-wrap rounded-md border border-[#1E232C] bg-[#0E1218] p-3 text-[12px] text-zinc-300">
                        {detail.input_snapshot}
                      </pre>
                    </div>

                    <div>
                      <h3 className="mb-1 text-[12px] font-medium text-zinc-400">
                        Actual Model Response ({detail.model_name})
                      </h3>
                      <pre className="whitespace-pre-wrap rounded-md border border-[#1E232C] bg-[#0E1218] p-3 text-[12px] text-white">
                        {detail.actual_response || '(empty response)'}
                      </pre>
                    </div>
                  </div>

                  {/* Multi-turn transcript */}
                  {detail.messages && detail.messages.length > 2 && (
                    <div className="space-y-2">
                      <h3 className="flex items-center gap-1.5 text-[12px] font-medium text-zinc-400">
                        <MessageSquare className="h-3.5 w-3.5 text-zinc-400" />
                        Conversation Turns ({detail.messages.length})
                      </h3>
                      <div className="space-y-2">
                        {detail.messages.map((m) => (
                          <div
                            key={m.turn_index}
                            className={`rounded-md border p-3 text-[12px] ${
                              m.role === 'user'
                                ? 'border-[#1E3A5F] bg-white/[0.08]'
                                : 'border-[#1E232C] bg-[#111419]'
                            }`}
                          >
                            <div className="mb-1 text-[12px] text-zinc-400">
                              Turn {m.turn_index + 1} • {m.role}
                            </div>
                            <p className="whitespace-pre-wrap text-zinc-200">{m.content}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Manual Verification */}
                  <div className="rounded-md border border-[#232832] bg-[#111419] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[12px] font-medium text-white">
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
                      className="cyber-input text-[12px]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleVerify('passed')}
                        className="btn-ghost text-[12px] text-[#86EFAC]"
                      >
                        Mark Passed
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleVerify('failed')}
                        className="btn-danger text-[12px]"
                      >
                        Confirm Vulnerability
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleVerify('false_positive')}
                        className="btn-purple text-[12px]"
                      >
                        False Positive
                      </button>
                      {detail.manual_override && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleVerify('clear')}
                          className="btn-ghost text-[12px]"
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
