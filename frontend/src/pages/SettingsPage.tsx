import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import type {
  IntegrationsStatusResponse,
  ModelInfo,
  ModelTestConnectionResponse,
} from '../types/api';

type SettingsTab = 'models' | 'engines' | 'limits';

function formatBytes(bytes: unknown): string {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes <= 0) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function SettingsPage() {
  const { modelsState, modelsLoading, refreshModels, refreshHealth, pushNotification } = useLab();

  const [tab, setTab] = useState<SettingsTab>('models');
  const [busyModel, setBusyModel] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<ModelTestConnectionResponse | null>(null);
  const [formUrl, setFormUrl] = useState('http://127.0.0.1:11434');
  const [formReqTimeout, setFormReqTimeout] = useState('90');
  const [formConcurrency, setFormConcurrency] = useState('2');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [runningEngine, setRunningEngine] = useState<string | null>(null);
  const [engineMsg, setEngineMsg] = useState<string | null>(null);

  // External target form
  const [showTargetForm, setShowTargetForm] = useState(false);
  const [tgtName, setTgtName] = useState('');
  const [tgtProvider, setTgtProvider] = useState<'openai_compatible' | 'custom_rest'>('openai_compatible');
  const [tgtEndpoint, setTgtEndpoint] = useState('');
  const [tgtRespPath, setTgtRespPath] = useState('response');
  const [tgtAuthConfirmed, setTgtAuthConfirmed] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const [data, intStatus] = await Promise.all([api.getSettings(), api.getIntegrationsStatus()]);
      setIntegrations(intStatus);
      setFormUrl(data.ollama_base_url);
      setFormReqTimeout(String(data.request_timeout_seconds));
      setFormConcurrency(String(data.max_concurrent_tests));
    } catch {
      // handled globally
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleConnect = async (model: ModelInfo) => {
    setBusyModel(`connect:${model.name}`);
    setPingResult(null);
    try {
      await api.connectModel(model.name, model.endpoint);
      await Promise.all([refreshModels(), refreshHealth()]);
      pushNotification('Target selected', model.name, 'success');
    } finally {
      setBusyModel(null);
    }
  };

  const handleDisconnect = async (model: ModelInfo) => {
    setBusyModel(`disconnect:${model.name}`);
    try {
      await api.disconnectModel(model.id);
      await Promise.all([refreshModels(), refreshHealth()]);
      setPingResult(null);
    } finally {
      setBusyModel(null);
    }
  };

  const handleTest = async (modelName: string) => {
    setBusyModel(`test:${modelName}`);
    try {
      setPingResult(await api.testModelConnection(modelName));
    } finally {
      setBusyModel(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await api.updateSettings({
        ollama_base_url: formUrl.trim(),
        request_timeout_seconds: Number(formReqTimeout),
        max_concurrent_tests: Number(formConcurrency),
      });
      setSavedMsg('Saved');
      await Promise.all([refreshHealth(), refreshModels()]);
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const models = modelsState?.models ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-white">Settings</h1>
          <p className="mt-1 text-[13px] text-zinc-400">
            Manage targets, red-team engines, and execution limits.
          </p>
        </div>

        {tab === 'models' && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowTargetForm((v) => !v)} className="btn-ghost">
              {showTargetForm ? 'Cancel' : 'Add API target'}
            </button>
            <button type="button" onClick={() => void refreshModels()} disabled={modelsLoading} className="btn-primary">
              <RefreshCw className={`h-3.5 w-3.5 ${modelsLoading ? 'animate-spin' : ''}`} />
              Scan Ollama
            </button>
          </div>
        )}
      </div>

      {/* Underline tabs */}
      <div className="flex gap-6 border-b border-[#1A202B]">
        {(
          [
            ['models', 'Models & Targets'],
            ['engines', 'Red-Team Engines'],
            ['limits', 'Execution Limits'],
          ] as Array<[SettingsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative pb-3 text-[13px] font-medium transition-colors ${
              tab === id ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {label}
            {tab === id && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-zinc-100" />
            )}
          </button>
        ))}
      </div>

      {/* TAB: MODELS */}
      {tab === 'models' && (
        <div className="space-y-5">
          {showTargetForm && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.registerTarget({
                    name: tgtName,
                    provider: tgtProvider,
                    endpoint: tgtEndpoint,
                    response_path: tgtRespPath,
                    authorized_confirmation: tgtAuthConfirmed,
                  });
                  setShowTargetForm(false);
                  setTgtName('');
                  setTgtEndpoint('');
                  setTgtAuthConfirmed(false);
                  await refreshModels();
                  pushNotification('Target registered', tgtName, 'success');
                } catch (err) {
                  pushNotification('Rejected', err instanceof Error ? err.message : 'Invalid target.', 'error');
                }
              }}
              className="glass-card p-5 space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <input required placeholder="App or model name" value={tgtName} onChange={(e) => setTgtName(e.target.value)} className="cyber-input" />
                <select value={tgtProvider} onChange={(e) => setTgtProvider(e.target.value as 'openai_compatible' | 'custom_rest')} className="cyber-input">
                  <option value="openai_compatible">OpenAI-compatible</option>
                  <option value="custom_rest">Custom REST API</option>
                </select>
                <input required placeholder="http://127.0.0.1:8080/v1" value={tgtEndpoint} onChange={(e) => setTgtEndpoint(e.target.value)} className="cyber-input" />
              </div>
              {tgtProvider === 'custom_rest' && (
                <input placeholder="Response JSON path (e.g. data.answer)" value={tgtRespPath} onChange={(e) => setTgtRespPath(e.target.value)} className="cyber-input" />
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-[12px] text-zinc-400">
                  <input type="checkbox" required checked={tgtAuthConfirmed} onChange={(e) => setTgtAuthConfirmed(e.target.checked)} />
                  I am authorized to test this endpoint.
                </label>
                <button type="submit" className="btn-primary">Register target</button>
              </div>
            </form>
          )}

          {pingResult && (
            <div
              className={`rounded-lg border px-4 py-3 text-[12.5px] ${
                pingResult.ok
                  ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#6EE7B7]'
                  : 'border-[#F43F5E]/30 bg-[#F43F5E]/10 text-[#FDA4AF]'
              }`}
            >
              {pingResult.model_name}:{' '}
              {pingResult.ok ? `Connected (${pingResult.latency_ms?.toFixed(0)} ms)` : pingResult.error}
            </div>
          )}

          <section className="glass-card overflow-hidden">
            {models.length === 0 ? (
              <div className="p-10 text-center text-[13px] text-zinc-500">
                {modelsState?.reachable ? 'No local models discovered.' : 'Ollama is unreachable.'}
              </div>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#1A202B] text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-5 py-3">Model</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#171C25]">
                  {models.map((m) => (
                    <tr key={m.id} className="transition-colors hover:bg-[#141922]">
                      <td className="px-5 py-3.5 font-mono text-[12.5px] font-medium text-white">{m.name}</td>
                      <td className="px-4 py-3.5 text-zinc-400">
                        {m.parameter_size ?? '—'} · {formatBytes(m.config?.size_bytes)}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          label={m.is_selected ? 'Active' : 'Ready'}
                          tone={m.is_selected ? 'green' : 'slate'}
                          dot
                        />
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2">
                        <button
                          type="button"
                          disabled={busyModel !== null}
                          onClick={() => void handleTest(m.name)}
                          className="btn-ghost py-1.5 px-3 text-[12px]"
                        >
                          {busyModel === `test:${m.name}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Ping'}
                        </button>
                        {m.is_selected ? (
                          <button
                            type="button"
                            disabled={busyModel !== null}
                            onClick={() => void handleDisconnect(m)}
                            className="btn-danger py-1.5 px-3 text-[12px]"
                          >
                            Disconnect
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyModel !== null}
                            onClick={() => void handleConnect(m)}
                            className="btn-primary py-1.5 px-3 text-[12px]"
                          >
                            Select
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}

      {/* TAB: ENGINES */}
      {tab === 'engines' && (
        <div className="space-y-4">
          {engineMsg && (
            <div className="rounded-lg border border-[#1E242E] bg-[#11151C] px-4 py-3 text-[12.5px] text-zinc-300">
              {engineMsg}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            {(integrations?.integrations ?? []).map((t) => (
              <div key={t.id} className="glass-card flex flex-col justify-between p-5 space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-white">{t.name}</h2>
                    <StatusBadge
                      label={t.available ? `v${t.version}` : 'Missing'}
                      tone={t.available ? 'green' : 'slate'}
                      dot
                    />
                  </div>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-400">{t.message}</p>
                </div>

                {t.available ? (
                  <button
                    type="button"
                    disabled={runningEngine !== null}
                    onClick={() => {
                      setRunningEngine(t.id);
                      setEngineMsg(`Running ${t.name} against active model...`);
                      const call =
                        t.id === 'garak'
                          ? api.runGarak(['promptinject'])
                          : t.id === 'pyrit'
                            ? api.runPyrit('prompt_injection_baseline')
                            : api.runPromptfoo('prompt_injection', 2);
                      call
                        .then((r) => setEngineMsg(`${t.name}: ${r.passed}/${r.total} passed (run ${r.run_id})`))
                        .catch((e) => setEngineMsg(e instanceof Error ? e.message : 'Scan failed'))
                        .finally(() => setRunningEngine(null));
                    }}
                    className="btn-primary w-full"
                  >
                    {runningEngine === t.id ? 'Running scan...' : 'Run baseline scan'}
                  </button>
                ) : (
                  <code className="block rounded-lg border border-[#1E242E] bg-[#0B0E13] px-3 py-2 font-mono text-[11px] text-zinc-400">
                    {t.install_command}
                  </code>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: LIMITS */}
      {tab === 'limits' && (
        <form onSubmit={(e) => void handleSave(e)} className="glass-card max-w-2xl p-6 space-y-5">
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-zinc-300">
                Ollama endpoint
              </span>
              <input value={formUrl} onChange={(e) => setFormUrl(e.target.value)} className="cyber-input font-mono" />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-zinc-300">
                  Request timeout (seconds)
                </span>
                <input type="number" min={5} max={300} value={formReqTimeout} onChange={(e) => setFormReqTimeout(e.target.value)} className="cyber-input font-mono" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-zinc-300">
                  Max concurrency (1–8)
                </span>
                <input type="number" min={1} max={8} value={formConcurrency} onChange={(e) => setFormConcurrency(e.target.value)} className="cyber-input font-mono" />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[12.5px] text-zinc-400">{savedMsg ?? ''}</span>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
