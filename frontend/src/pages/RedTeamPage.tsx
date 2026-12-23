import { useCallback, useEffect, useState } from 'react';
import { Download, Play, RefreshCw, RotateCcw, Square, X } from 'lucide-react';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone } from '../components/TestResultDrawer';
import { formatFullTimestamp, formatTimestamp } from '../utils/formatTime';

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
  started_at?: string | null;
  completed_at?: string | null;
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
  created_at?: string | null;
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

  const handleResetWorkspace = () => {
    setActiveCampaignId(null);
    setProgress(null);
    setSelectedFinding(null);
    setName('');
    setSelCats(['prompt_injection']);
    setDifficulty('');
    setMaxTests(4);
    setGenVars(false);
    setUseJudge(false);
    setConcurrency(1);
    pushNotification('Workspace reset', 'Testing view cleared. Past campaigns remain in History & Campaigns.', 'info');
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-medium tracking-tight text-[#EDEEF0]">Assessments</h1>
          <p className="mt-1 text-[13px] text-[#9DA3AE]">
            Configure, execute, and verify red-team campaigns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleResetWorkspace} className="btn-ghost" title="Clear active testing view (keeps History)">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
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
      <div className="flex gap-5 overflow-x-auto border-b border-[#22252B]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`relative shrink-0 pb-2.5 text-[13px] transition-colors ${
              tab === t.id ? 'font-medium text-[#EDEEF0]' : 'text-[#6C727E] hover:text-[#EDEEF0]'
            }`}
          >
            {t.label}
            {tab === t.id && (
              <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#EDEEF0]" />
            )}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <section className="panel grid grid-cols-2 divide-y divide-[#22252B] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            {[
              { label: 'Campaigns', value: analytics?.total_campaigns ?? 0 },
              { label: 'Completed', value: analytics?.completed_campaigns ?? 0 },
              { label: 'Findings', value: s ? s.failed_tests : 0 },
              { label: 'Critical', value: s?.critical_findings ?? 0 },
              { label: 'Pass rate', value: s && s.security_pass_rate !== null ? `${s.security_pass_rate}%` : '—' },
            ].map((k) => (
              <div key={k.label} className="px-5 py-4">
                <div className="text-[12px] text-[#6C727E]">{k.label}</div>
                <div className="tabular mt-1 text-[26px] font-medium leading-none text-[#EDEEF0]">{k.value}</div>
              </div>
            ))}
          </section>

          <section className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#22252B] px-5 py-3">
              <span className="text-[14px] font-medium text-[#EDEEF0]">Recent campaigns</span>
              <button type="button" onClick={() => setTab('new')} className="btn-ghost">
                New campaign
              </button>
            </div>
            <div className="overflow-x-auto">
            {campaigns.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#6C727E]">No red-team campaigns yet.</div>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#22252B] bg-[#0F1013] text-[12px] text-[#6C727E]">
                  <tr>
                    <th className="py-2.5 px-5 font-normal">Started</th>
                    <th className="py-2.5 px-4 font-normal">Name</th>
                    <th className="py-2.5 px-4 font-normal">Target</th>
                    <th className="py-2.5 px-4 font-normal">Status</th>
                    <th className="py-2.5 px-4 font-normal">Progress</th>
                    <th className="py-2.5 px-5 text-right font-normal">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C21]">
                  {campaigns.slice(0, 10).map((c) => (
                    <tr key={c.id} className="hover:bg-[#181A1F]">
                      <td
                        className="py-2.5 px-5 whitespace-nowrap text-[#9DA3AE] tabular"
                        title={formatFullTimestamp(c.started_at || c.created_at)}
                      >
                        {formatTimestamp(c.started_at || c.created_at)}
                      </td>
                      <td className="py-2.5 px-4 text-[#EDEEF0]">{c.name}</td>
                      <td className="py-2.5 px-4 text-[#9DA3AE]">{c.target_name}</td>
                      <td className="py-2.5 px-4">
                        <StatusBadge label={c.status} tone={c.status === 'completed' ? 'green' : c.status === 'running' ? 'amber' : 'slate'} dot />
                      </td>
                      <td className="py-2.5 px-4 tabular text-[#9DA3AE]">
                        {c.completed_tests}/{c.total_tests}
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <a href={`/api/red-team/reports/${c.id}?format=pdf`} className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]">
                          PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            </div>
          </section>
        </div>
      )}

      {/* NEW ASSESSMENT */}
      {tab === 'new' && (
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          <form onSubmit={(e) => void handleCreateCampaign(e)} className="panel lg:col-span-8 p-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Campaign name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Prompt injection baseline" className="cyber-input" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Target</span>
                <div className="cyber-input text-[#9DA3AE]">{selectedModel ? selectedModel.name : 'Select in Settings'}</div>
              </label>
            </div>

            <div>
              <span className="mb-2 block text-[12px] text-[#9DA3AE]">Categories</span>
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
                          ? 'border-[#EDEEF0] bg-[#181A1F] text-[#EDEEF0]'
                          : 'border-[#22252B] text-[#9DA3AE] hover:text-[#EDEEF0]'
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
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Difficulty</span>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="cyber-input">
                  <option value="">All</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Max tests</span>
                <input type="number" min={1} max={50} value={maxTests} onChange={(e) => setMaxTests(Number(e.target.value))} className="cyber-input" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Concurrency</span>
                <input type="number" min={1} max={4} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} className="cyber-input" />
              </label>
            </div>

            <div className="flex flex-wrap gap-6 text-[13px] text-[#9DA3AE]">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={genVars} onChange={(e) => setGenVars(e.target.checked)} />
                Generate rule variations
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={useJudge} onChange={(e) => setUseJudge(e.target.checked)} />
                Use local LLM judge
              </label>
            </div>

            <div className="flex justify-end border-t border-[#22252B] pt-4">
              <button type="submit" disabled={!selectedModel || launching} className="btn-primary">
                <Play className="h-3.5 w-3.5 fill-current" />
                {launching ? 'Starting...' : 'Start assessment'}
              </button>
            </div>
          </form>

          <aside className="panel lg:col-span-4 p-5 space-y-3">
            <h2 className="border-b border-[#22252B] pb-3 text-[14px] font-medium text-[#EDEEF0]">
              Run summary
            </h2>
            <dl className="divide-y divide-[#1A1C21] text-[13px]">
              {[
                ['Target model', selectedModel?.name ?? 'None selected'],
                ['Categories', `${selCats.length || 1} selected`],
                ['Difficulty', difficulty || 'All'],
                ['Max tests', String(maxTests)],
                ['Concurrency', `${concurrency} worker${concurrency > 1 ? 's' : ''}`],
                ['Mutations', genVars ? 'Enabled' : 'Disabled'],
                ['LLM judge', useJudge ? 'Enabled' : 'Disabled'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-2.5 gap-4">
                  <dt className="text-[#6C727E]">{k}</dt>
                  <dd className="text-[#EDEEF0] text-right tabular">{v}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      )}

      {/* LIVE */}
      {tab === 'live' && (
        !progress ? (
          <section className="panel p-10 text-center text-[13px] text-[#6C727E]">
            No active campaign selected.
          </section>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12 items-start">
            <section className="panel lg:col-span-4 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-[#22252B] pb-3">
                <div>
                  <div className="text-[14px] font-medium text-[#EDEEF0]">{progress.name}</div>
                  <div className="text-[12px] text-[#6C727E]">
                    {progress.target_name} · {progress.current_category ?? progress.status}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {['running', 'pending'].includes(progress.status) && (
                    <button type="button" onClick={() => void handleStop()} className="btn-danger">
                      <Square className="h-3 w-3 fill-current" />
                      Stop
                    </button>
                  )}
                  <button type="button" onClick={handleResetWorkspace} className="btn-ghost" title="Clear live view">
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[12px] text-[#9DA3AE] tabular">
                  <span>Progress</span>
                  <span>{progress.progress_pct}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-sm bg-[#1A1C21]">
                  <div className="h-full bg-[#EDEEF0] transition-all" style={{ width: `${progress.progress_pct}%` }} />
                </div>
              </div>

              <dl className="divide-y divide-[#1A1C21] text-[13px] tabular">
                <div className="flex justify-between py-2"><dt className="text-[#6C727E]">Completed</dt><dd className="text-[#EDEEF0]">{progress.completed_tests}/{progress.total_tests}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-[#6C727E]">Passed</dt><dd className="text-[#30A46C]">{progress.passed_count}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-[#6C727E]">Failed</dt><dd className="text-[#E5484D]">{progress.failed_count}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-[#6C727E]">Review</dt><dd className="text-[#E5A93B]">{progress.inconclusive_count}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-[#6C727E]">Errors</dt><dd className="text-[#9DA3AE]">{progress.error_count}</dd></div>
              </dl>
            </section>

            <section className="panel lg:col-span-8 flex flex-col">
              <div className="flex items-center justify-between border-b border-[#22252B] px-5 py-3">
                <span className="text-[14px] font-medium text-[#EDEEF0]">Execution log</span>
                <span className="text-[12px] text-[#6C727E] tabular">{progress.logs.length} lines</span>
              </div>
              <div className="max-h-[60vh] overflow-y-auto bg-[#0B0C0E] p-4 font-mono text-[12px] leading-relaxed space-y-1">
                {progress.logs.map((line, i) => {
                  const color = line.includes('FAILED')
                    ? 'text-[#E5484D]'
                    : line.includes('PASSED')
                      ? 'text-[#30A46C]'
                      : line.includes('ERROR')
                        ? 'text-[#E5484D]'
                        : line.includes('INCONCLUSIVE')
                          ? 'text-[#E5A93B]'
                          : 'text-[#9DA3AE]';
                  return (
                    <div key={i} className={color}>
                      {line}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )
      )}

      {/* FINDINGS */}
      {tab === 'findings' && (
        <section className="panel overflow-hidden">
          <div className="overflow-x-auto">
          {findings.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#6C727E]">No findings recorded.</div>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#22252B] bg-[#0F1013] text-[12px] text-[#6C727E]">
                <tr>
                  <th className="py-2.5 px-5 font-normal">Time</th>
                  <th className="py-2.5 px-4 font-normal">Title</th>
                  <th className="py-2.5 px-4 font-normal">Severity</th>
                  <th className="py-2.5 px-4 font-normal">Verification</th>
                  <th className="py-2.5 px-5 text-right font-normal">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C21]">
                {findings.map((f) => (
                  <tr key={f.id} className="hover:bg-[#181A1F]">
                    <td
                      className="py-2.5 px-5 whitespace-nowrap text-[#9DA3AE] tabular"
                      title={formatFullTimestamp(f.created_at)}
                    >
                      {formatTimestamp(f.created_at)}
                    </td>
                    <td className="py-2.5 px-4 text-[#EDEEF0]">{f.title}</td>
                    <td className="py-2.5 px-4"><StatusBadge label={f.severity} tone={severityTone(f.severity)} dot /></td>
                    <td className="py-2.5 px-4 text-[#9DA3AE]">{f.verification_status}</td>
                    <td className="py-2.5 px-5 text-right">
                      <button type="button" onClick={() => void openFinding(f.id)} className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]">
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </div>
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

          <section className="panel overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#22252B] bg-[#0F1013] text-[12px] text-[#6C727E]">
                <tr>
                  <th className="py-2.5 px-5 font-normal">Started</th>
                  <th className="py-2.5 px-4 font-normal">Completed</th>
                  <th className="py-2.5 px-4 font-normal">Name</th>
                  <th className="py-2.5 px-4 font-normal">Target</th>
                  <th className="py-2.5 px-4 font-normal">Status</th>
                  <th className="py-2.5 px-5 font-normal text-right">Exports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C21]">
                {campaigns.map((c) => (
                  <tr key={c.id} className="hover:bg-[#181A1F]">
                    <td
                      className="py-2.5 px-5 whitespace-nowrap text-[#9DA3AE] tabular"
                      title={formatFullTimestamp(c.started_at || c.created_at)}
                    >
                      {formatTimestamp(c.started_at || c.created_at)}
                    </td>
                    <td
                      className="py-2.5 px-4 whitespace-nowrap text-[#6C727E] tabular"
                      title={formatFullTimestamp(c.completed_at)}
                    >
                      {formatTimestamp(c.completed_at)}
                    </td>
                    <td className="py-2.5 px-4 text-[#EDEEF0]">{c.name}</td>
                    <td className="py-2.5 px-4 text-[#9DA3AE]">{c.target_name}</td>
                    <td className="py-2.5 px-4">
                      <StatusBadge label={c.status} tone={c.status === 'completed' ? 'green' : c.status === 'running' ? 'amber' : 'slate'} dot />
                    </td>
                    <td className="py-2.5 px-5 text-right space-x-3 text-[12px] whitespace-nowrap">
                      <a href={`/api/red-team/reports/${c.id}?format=pdf`} className="text-[#EDEEF0] hover:underline">PDF</a>
                      <a href={`/api/red-team/reports/${c.id}?format=json`} className="text-[#9DA3AE] hover:text-[#EDEEF0]">JSON</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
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
                <div className="text-[14px] font-medium text-[#EDEEF0]">{selectedFinding.title}</div>
                <div className="mt-1 text-[12px] text-[#6C727E] tabular">
                  {selectedFinding.owasp_code} · {selectedFinding.severity} · {selectedFinding.confidence}
                  {selectedFinding.created_at && ` · ${formatFullTimestamp(selectedFinding.created_at)}`}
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
