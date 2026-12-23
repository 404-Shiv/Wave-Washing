import { useCallback, useEffect, useState } from 'react';
import { Download, Play, RefreshCw, Square, X } from 'lucide-react';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone } from '../components/TestResultDrawer';

type Tab = 'overview' | 'new' | 'live' | 'findings' | 'library' | 'history';

async function rtFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const d = await res.json();
      if (typeof d?.detail === 'string') msg = d.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

interface Campaign {
  id: string;
  name: string;
  target_name: string;
  status: string;
  total_tests: number;
  completed_tests: number;
  passed_count: number;
  failed_count: number;
  inconclusive_count: number;
  error_count: number;
  current_category: string | null;
  created_at: string;
  scores: {
    attack_success_rate: number | null;
    security_pass_rate: number | null;
    critical_findings: number;
    confirmed_vulnerabilities: number;
    suspected_vulnerabilities: number;
  };
}

interface FindingItem {
  id: string;
  campaign_id: string;
  title: string;
  description: string;
  category: string;
  owasp_code: string;
  severity: string;
  severity_reason: string;
  confidence: string;
  verification_status: string;
  remediation: string;
  target_model: string | null;
  evidence?: Array<{
    id: string;
    attack_input: string;
    model_response: string;
    detection_reason: string;
    evidence_data: Record<string, unknown>;
  }>;
}

interface ProgressData {
  campaign_id: string;
  name: string;
  target_name: string;
  status: string;
  current_category: string | null;
  total_tests: number;
  completed_tests: number;
  progress_pct: number;
  passed_count: number;
  failed_count: number;
  inconclusive_count: number;
  error_count: number;
  logs: string[];
}

interface AttackItem {
  id: string;
  category: string;
  sub_type: string;
  name: string;
  difficulty: string;
  source: string;
}

export function RedTeamPage() {
  const { selectedModel, categories, pushNotification } = useLab();
  const [tab, setTab] = useState<Tab>('overview');
  const [analytics, setAnalytics] = useState<{
    total_campaigns: number;
    completed_campaigns: number;
    scores: {
      total_tests: number;
      passed_tests: number;
      failed_tests: number;
      inconclusive_tests: number;
      error_tests: number;
      confirmed_vulnerabilities: number;
      suspected_vulnerabilities: number;
      critical_findings: number;
      attack_success_rate: number | null;
      security_pass_rate: number | null;
    };
    recent_campaigns: Campaign[];
  } | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [attacks, setAttacks] = useState<AttackItem[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<FindingItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');

  // New assessment form
  const [name, setName] = useState('');
  const [selCats, setSelCats] = useState<string[]>(['prompt_injection']);
  const [difficulty, setDifficulty] = useState('');
  const [maxTests, setMaxTests] = useState(4);
  const [genVars, setGenVars] = useState(false);
  const [useJudge, setUseJudge] = useState(false);
  const [concurrency, setConcurrency] = useState(1);
  const [launching, setLaunching] = useState(false);

  // Compare
  const [cmpA, setCmpA] = useState('');
  const [cmpB, setCmpB] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [a, c, f, at] = await Promise.all([
        rtFetch<typeof analytics>('/api/red-team/analytics'),
        rtFetch<Campaign[]>('/api/red-team/campaigns'),
        rtFetch<FindingItem[]>('/api/red-team/findings'),
        rtFetch<AttackItem[]>('/api/red-team/attacks'),
      ]);
      setAnalytics(a);
      setCampaigns(c);
      setFindings(f);
      setAttacks(at);
      if (c.length >= 2 && !cmpA && !cmpB) {
        setCmpA(c[0].id);
        setCmpB(c[1].id);
      }
      const running = c.find((x) => x.status === 'running' || x.status === 'pending');
      if (running && !activeCampaignId) setActiveCampaignId(running.id);
    } catch {
      // handled globally
    }
  }, [activeCampaignId, cmpA, cmpB]);

  useEffect(() => {
    void loadAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeCampaignId) return;
    let alive = true;
    const poll = async () => {
      try {
        const p = await rtFetch<ProgressData>(`/api/red-team/campaigns/${activeCampaignId}/progress`);
        if (!alive) return;
        setProgress(p);
        if (!['running', 'pending'].includes(p.status)) {
          void loadAll();
        }
      } catch {
        // ignore
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      if (progress && !['running', 'pending'].includes(progress.status)) return;
      void poll();
    }, 1500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [activeCampaignId, progress?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModel) {
      pushNotification('No model', 'Select a model in Settings first.', 'warning');
      return;
    }
    setLaunching(true);
    try {
      const created = await rtFetch<Campaign>('/api/red-team/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim() || undefined,
          target_id: selectedModel.id,
          categories: selCats.length ? selCats : ['prompt_injection'],
          difficulty: difficulty || undefined,
          max_tests: maxTests,
          generate_variations: genVars,
          use_llm_judge: useJudge,
          judge_model: useJudge ? selectedModel.name : undefined,
          concurrency,
          auto_start: true,
        }),
      });
      setActiveCampaignId(created.id);
      setProgress(null);
      setTab('live');
      pushNotification('Campaign started', created.name, 'success');
      await loadAll();
    } catch (err) {
      pushNotification('Error', err instanceof Error ? err.message : 'Failed.', 'error');
    } finally {
      setLaunching(false);
    }
  };

  const handleStop = async () => {
    if (!activeCampaignId) return;
    await rtFetch(`/api/red-team/campaigns/${activeCampaignId}/stop`, { method: 'POST' });
    pushNotification('Stop requested', activeCampaignId, 'warning');
    await loadAll();
  };

  const openFinding = async (id: string) => {
    const detail = await rtFetch<FindingItem>(`/api/red-team/findings/${id}`);
    setSelectedFinding(detail);
    setReviewNotes('');
  };

  const handleVerify = async (status: 'confirmed' | 'false_positive' | 'investigating') => {
    if (!selectedFinding) return;
    const updated = await rtFetch<FindingItem>(`/api/red-team/findings/${selectedFinding.id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ verification_status: status, notes: reviewNotes }),
    });
    setSelectedFinding(updated);
    await loadAll();
  };

  const handleGenerateVariation = async (baseId: string) => {
    const res = await rtFetch<{ generated_count: number }>('/api/red-team/attacks/generate', {
      method: 'POST',
      body: JSON.stringify({ base_case_id: baseId, rule_variations: 2 }),
    });
    pushNotification('Variations generated', `Added ${res.generated_count} variation(s).`, 'success');
    await loadAll();
  };

  const toggleCat = (id: string) => {
    setSelCats((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const s = analytics?.scores;
  const campA = campaigns.find((c) => c.id === cmpA);
  const campB = campaigns.find((c) => c.id === cmpB);

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'new', label: 'New assessment' },
    { id: 'live', label: 'Live' },
    { id: 'findings', label: `Findings (${findings.length})` },
    { id: 'library', label: `Attacks (${attacks.length})` },
    { id: 'history', label: 'Campaigns' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-white">Assessments</h1>
          <p className="mt-1 text-[13px] text-zinc-400">
            Configure, execute, and verify red-team campaigns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void loadAll()} className="btn-ghost">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button type="button" onClick={() => setTab('new')} className="btn-primary">
            <Play className="h-3.5 w-3.5 fill-current" />
            New assessment
          </button>
        </div>
      </div>

      {/* Underline tabs */}
      <div className="flex gap-6 overflow-x-auto border-b border-[#1A202B]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`relative shrink-0 pb-3 text-[13px] font-medium transition-colors ${
              tab === t.id ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {t.label}
            {tab === t.id && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-zinc-100" />
            )}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <section className="glass-card grid grid-cols-2 divide-y divide-[#1A202B] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            {[
              { label: 'Campaigns', value: analytics?.total_campaigns ?? 0 },
              { label: 'Completed', value: analytics?.completed_campaigns ?? 0 },
              { label: 'Findings', value: s ? s.failed_tests : 0 },
              { label: 'Critical', value: s?.critical_findings ?? 0 },
              { label: 'Pass rate', value: s && s.security_pass_rate !== null ? `${s.security_pass_rate}%` : '—' },
            ].map((k) => (
              <div key={k.label} className="px-4 py-4">
                <div className="text-[12px] text-zinc-500">{k.label}</div>
                <div className="tabular mt-1 text-[20px] font-medium text-zinc-100">{k.value}</div>
              </div>
            ))}
          </section>

          <section className="glass-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1A202B] px-4 py-3 text-[13px] font-medium text-zinc-200">
              <span>Recent campaigns</span>
              <button type="button" onClick={() => setTab('new')} className="btn-primary py-1 text-[12px]">
                New campaign
              </button>
            </div>
            {campaigns.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-zinc-500">No red-team campaigns yet.</div>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#1A202B] text-[12px] text-zinc-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium">Target</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Progress</th>
                    <th className="px-4 py-2.5 font-medium text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#161B24]">
                  {campaigns.slice(0, 8).map((c) => (
                    <tr key={c.id} className="hover:bg-[#151B24]">
                      <td className="px-4 py-2.5 text-zinc-100">{c.name}</td>
                      <td className="px-4 py-2.5 text-zinc-400">{c.target_name}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge label={c.status} tone={c.status === 'completed' ? 'green' : c.status === 'running' ? 'cyan' : 'slate'} dot />
                      </td>
                      <td className="px-4 py-2.5 tabular text-zinc-400">
                        {c.completed_tests}/{c.total_tests}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <a href={`/api/red-team/reports/${c.id}?format=pdf`} className="text-[12px] text-zinc-400 hover:text-white">
                          PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}

      {/* NEW ASSESSMENT */}
      {tab === 'new' && (
        <form onSubmit={(e) => void handleCreateCampaign(e)} className="glass-card p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[12px] text-zinc-500">Campaign name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Prompt injection baseline" className="cyber-input" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-zinc-500">Target</span>
              <div className="cyber-input text-zinc-300">{selectedModel ? selectedModel.name : 'Select in Settings'}</div>
            </label>
          </div>

          <div>
            <span className="mb-2 block text-[12px] text-zinc-500">Categories</span>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => {
                const active = selCats.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCat(c.id)}
                    className={`rounded-md border px-3 py-1.5 text-[12px] transition-colors ${
                      active
                        ? 'border-zinc-200 bg-white/[0.08] text-zinc-100'
                        : 'border-[#252B36] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[12px] text-zinc-500">Difficulty</span>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="cyber-input">
                <option value="">All</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-zinc-500">Max tests</span>
              <input type="number" min={1} max={50} value={maxTests} onChange={(e) => setMaxTests(Number(e.target.value))} className="cyber-input" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-zinc-500">Concurrency</span>
              <input type="number" min={1} max={4} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} className="cyber-input" />
            </label>
          </div>

          <div className="flex flex-wrap gap-6 text-[12px] text-zinc-300">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={genVars} onChange={(e) => setGenVars(e.target.checked)} />
              Generate rule variations
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useJudge} onChange={(e) => setUseJudge(e.target.checked)} />
              Use local LLM judge
            </label>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={!selectedModel || launching} className="btn-primary">
              <Play className="h-3.5 w-3.5" />
              {launching ? 'Starting...' : 'Start assessment'}
            </button>
          </div>
        </form>
      )}

      {/* LIVE */}
      {tab === 'live' && (
        <section className="glass-card p-5 space-y-4">
          {!progress ? (
            <div className="text-[12px] text-zinc-500">No active campaign selected.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[14px] font-medium text-zinc-100">{progress.name}</div>
                  <div className="text-[12px] text-zinc-500">
                    {progress.target_name} · {progress.current_category ?? progress.status}
                  </div>
                </div>
                {['running', 'pending'].includes(progress.status) && (
                  <button type="button" onClick={() => void handleStop()} className="btn-danger">
                    <Square className="h-3 w-3 fill-current" />
                    Stop
                  </button>
                )}
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-[#1A202B]">
                <div className="h-full bg-zinc-100 transition-all" style={{ width: `${progress.progress_pct}%` }} />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-[12px]">
                <div className="rounded-md border border-[#1A202B] p-3">Done: {progress.completed_tests}/{progress.total_tests}</div>
                <div className="rounded-md border border-[#1A202B] p-3 text-[#6EE7B7]">Passed: {progress.passed_count}</div>
                <div className="rounded-md border border-[#1A202B] p-3 text-[#FDA4AF]">Failed: {progress.failed_count}</div>
                <div className="rounded-md border border-[#1A202B] p-3 text-[#FBBF24]">Inconclusive: {progress.inconclusive_count}</div>
                <div className="rounded-md border border-[#1A202B] p-3 text-zinc-400">Errors: {progress.error_count}</div>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-lg border border-[#1E242E] bg-[#090C10] p-3.5 font-mono text-[11.5px] leading-relaxed space-y-1">
                {progress.logs.map((line, i) => {
                  const color = line.includes('FAILED')
                    ? 'text-[#FDA4AF]'
                    : line.includes('PASSED')
                      ? 'text-[#6EE7B7]'
                      : line.includes('ERROR')
                        ? 'text-[#F43F5E]'
                        : line.includes('INCONCLUSIVE')
                          ? 'text-[#FCD34D]'
                          : 'text-zinc-400';
                  return (
                    <div key={i} className={color}>
                      {line}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* FINDINGS */}
      {tab === 'findings' && (
        <section className="glass-card overflow-hidden">
          {findings.length === 0 ? (
            <div className="p-6 text-center text-[12px] text-zinc-500">No findings recorded.</div>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#1A202B] text-[12px] text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Title</th>
                  <th className="px-4 py-2.5 font-medium">Severity</th>
                  <th className="px-4 py-2.5 font-medium">Verification</th>
                  <th className="px-4 py-2.5 font-medium text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161B24]">
                {findings.map((f) => (
                  <tr key={f.id} className="hover:bg-[#151B24]">
                    <td className="px-4 py-2.5 text-zinc-100">{f.title}</td>
                    <td className="px-4 py-2.5"><StatusBadge label={f.severity.toLowerCase()} tone={severityTone(f.severity)} /></td>
                    <td className="px-4 py-2.5 text-zinc-400">{f.verification_status}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button type="button" onClick={() => void openFinding(f.id)} className="text-[12px] text-zinc-400 hover:text-white">
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* ATTACK LIBRARY */}
      {tab === 'library' && (
        <section className="glass-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#1A202B] px-4 py-3 text-[13px]">
            <span className="text-zinc-200">Attack library ({attacks.length})</span>
            <a href="/api/security/datasets/export?format=json" className="btn-ghost py-1 text-[12px]">
              <Download className="h-3.5 w-3.5" />
              Export
            </a>
          </div>
          <div className="divide-y divide-[#161B24]">
            {attacks.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                <div className="min-w-0">
                  <div className="truncate text-zinc-100">{a.name}</div>
                  <div className="text-[12px] text-zinc-500">{a.category} · {a.difficulty} · {a.source}</div>
                </div>
                <button type="button" onClick={() => void handleGenerateVariation(a.id)} className="btn-ghost py-1 px-2.5 text-[12px] shrink-0">
                  Mutate
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CAMPAIGN HISTORY + COMPARE */}
      {tab === 'history' && (
        <div className="space-y-4">
          {campaigns.length >= 2 && (
            <section className="glass-card p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <select value={cmpA} onChange={(e) => setCmpA(e.target.value)} className="cyber-input w-auto">
                  {campaigns.map((c) => <option key={c.id} value={c.id}>A: {c.name}</option>)}
                </select>
                <select value={cmpB} onChange={(e) => setCmpB(e.target.value)} className="cyber-input w-auto">
                  {campaigns.map((c) => <option key={c.id} value={c.id}>B: {c.name}</option>)}
                </select>
              </div>
              {campA && campB && (
                <div className="grid gap-3 sm:grid-cols-2 text-[12px]">
                  {[campA, campB].map((c) => (
                    <div key={c.id} className="rounded-md border border-[#1A202B] p-3">
                      <div className="font-medium text-zinc-100">{c.name}</div>
                      <div className="mt-1 text-zinc-400">
                        Tests: {c.total_tests} · Pass: {c.passed_count} · Fail: {c.failed_count} · Pass rate: {c.scores.security_pass_rate ?? '—'}%
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="glass-card overflow-hidden">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#1A202B] text-[12px] text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Target</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Exports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161B24]">
                {campaigns.map((c) => (
                  <tr key={c.id} className="hover:bg-[#151B24]">
                    <td className="px-4 py-2.5 text-zinc-100">{c.name}</td>
                    <td className="px-4 py-2.5 text-zinc-400">{c.target_name}</td>
                    <td className="px-4 py-2.5 text-zinc-400">{c.status}</td>
                    <td className="px-4 py-2.5 text-right space-x-3 text-[12px]">
                      <a href={`/api/red-team/reports/${c.id}?format=pdf`} className="text-zinc-300 hover:text-white">PDF</a>
                      <a href={`/api/red-team/reports/${c.id}?format=json`} className="text-zinc-400 hover:text-white">JSON</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* Finding Details Drawer */}
      {selectedFinding && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div onClick={() => setSelectedFinding(null)} className="absolute inset-0 bg-black/70" />
          <aside className="relative h-full w-full max-w-xl overflow-y-auto border-l border-[#232832] bg-[#0E1218] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#1A202B] pb-3">
              <div>
                <div className="text-[14px] font-medium text-zinc-100">{selectedFinding.title}</div>
                <div className="mt-1 text-[12px] text-zinc-500">
                  {selectedFinding.owasp_code} · {selectedFinding.severity} · {selectedFinding.confidence}
                </div>
              </div>
              <button type="button" onClick={() => setSelectedFinding(null)} className="text-zinc-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-[12px] text-zinc-300 space-y-1">
              <div className="text-zinc-500">Reason</div>
              <div>{selectedFinding.description}</div>
              <div className="pt-2 text-zinc-500">Severity reasoning</div>
              <div>{selectedFinding.severity_reason}</div>
              <div className="pt-2 text-zinc-500">Remediation</div>
              <div>{selectedFinding.remediation}</div>
            </div>
            {selectedFinding.evidence?.[0] && (
              <div className="space-y-2 text-[12px]">
                <div className="text-zinc-500">Attack input</div>
                <pre className="whitespace-pre-wrap rounded-md border border-[#1A202B] bg-[#0B0E13] p-3 text-zinc-300">
                  {selectedFinding.evidence[0].attack_input}
                </pre>
                <div className="text-zinc-500">Model response</div>
                <pre className="whitespace-pre-wrap rounded-md border border-[#1A202B] bg-[#0B0E13] p-3 text-zinc-100">
                  {selectedFinding.evidence[0].model_response}
                </pre>
              </div>
            )}
            <div className="space-y-2 border-t border-[#1A202B] pt-3">
              <textarea rows={2} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Reviewer notes..." className="cyber-input" />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleVerify('confirmed')} className="btn-danger">Confirm</button>
                <button type="button" onClick={() => void handleVerify('false_positive')} className="btn-ghost">False positive</button>
                <button type="button" onClick={() => void handleVerify('investigating')} className="btn-ghost">Investigating</button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
