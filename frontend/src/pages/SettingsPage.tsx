import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { formatFullTimestamp, formatTimestamp } from '../utils/formatTime';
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
  const { health, backendOnline, modelsState, modelsLoading, refreshModels, refreshHealth, pushNotification } = useLab();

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
      setSavedMsg(`Saved at ${formatTimestamp(new Date().toISOString())}`);
      await Promise.all([refreshHealth(), refreshModels()]);
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const models = modelsState?.models ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-medium tracking-tight text-[#EDEEF0]">Settings</h1>
          <p className="mt-0.5 text-[13px] text-[#9DA3AE]">
            Models, engines, and execution limits.
          </p>
        </div>

        {tab === 'models' && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowTargetForm((v) => !v)} className="btn-ghost">
              {showTargetForm ? 'Cancel' : 'Add API target'}
            </button>
            <button
              type="button"
              onClick={() => void refreshModels()}
              disabled={modelsLoading}
              className="btn-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${modelsLoading ? 'animate-spin' : ''}`} />
              Scan Ollama
            </button>
          </div>
        )}
      </div>

      <div className="flex gap-5 border-b border-[#22252B]">
        {(
          [
            ['models', 'Models'],
            ['engines', 'Engines'],
            ['limits', 'Limits'],
          ] as Array<[SettingsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative pb-2.5 text-[13px] transition-colors ${
              tab === id ? 'font-medium text-[#EDEEF0]' : 'text-[#6C727E] hover:text-[#EDEEF0]'
            }`}
          >
            {label}
            {tab === id && <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#EDEEF0]" />}
          </button>
        ))}
      </div>

      {tab === 'models' && (
        <div className="space-y-4">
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
              className="panel p-5 space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <input required placeholder="Name" value={tgtName} onChange={(e) => setTgtName(e.target.value)} className="cyber-input" />
                <select value={tgtProvider} onChange={(e) => setTgtProvider(e.target.value as 'openai_compatible' | 'custom_rest')} className="cyber-input">
                  <option value="openai_compatible">OpenAI-compatible</option>
                  <option value="custom_rest">Custom REST</option>
                </select>
                <input required placeholder="http://127.0.0.1:8080/v1" value={tgtEndpoint} onChange={(e) => setTgtEndpoint(e.target.value)} className="cyber-input" />
              </div>
              {tgtProvider === 'custom_rest' && (
                <input placeholder="Response JSON path (e.g. data.answer)" value={tgtRespPath} onChange={(e) => setTgtRespPath(e.target.value)} className="cyber-input" />
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-[13px] text-[#9DA3AE]">
                  <input type="checkbox" required checked={tgtAuthConfirmed} onChange={(e) => setTgtAuthConfirmed(e.target.checked)} />
                  I am authorized to test this endpoint.
                </label>
                <button type="submit" className="btn-primary">Register</button>
              </div>
            </form>
          )}

          {pingResult && (
            <div
              className={`border-l-2 pl-3 py-1 text-[13px] ${
                pingResult.ok ? 'border-[#30A46C] text-[#30A46C]' : 'border-[#E5484D] text-[#E5484D]'
              }`}
            >
              {pingResult.model_name}:{' '}
              {pingResult.ok ? `Connected (${pingResult.latency_ms?.toFixed(0)} ms)` : pingResult.error}{' '}
              <span className="text-[#6C727E] tabular">
                · {formatTimestamp(pingResult.checked_at)}
              </span>
            </div>
          )}

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              {models.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-[#6C727E]">
                  {modelsState?.reachable ? 'No local models discovered.' : 'Ollama is unreachable.'}
                </div>
              ) : (
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-[#22252B] bg-[#0F1013] text-[12px] text-[#6C727E]">
                    <tr>
                      <th className="py-2.5 px-5 font-normal">Model</th>
                      <th className="py-2.5 px-4 font-normal">Provider</th>
                      <th className="py-2.5 px-4 font-normal">Size</th>
                      <th className="py-2.5 px-4 font-normal">Last checked</th>
                      <th className="py-2.5 px-4 font-normal">Status</th>
                      <th className="py-2.5 px-5 text-right font-normal">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C21]">
                    {models.map((m) => (
                      <tr key={m.id} className="hover:bg-[#181A1F]">
                        <td className="py-3 px-5 font-medium text-[#EDEEF0] whitespace-nowrap">{m.name}</td>
                        <td className="py-3 px-4 text-[#9DA3AE] whitespace-nowrap">{m.provider}</td>
                        <td className="py-3 px-4 text-[#9DA3AE] tabular whitespace-nowrap">
                          {m.parameter_size ?? '—'} · {formatBytes(m.config?.size_bytes)}
                        </td>
                        <td
                          className="py-3 px-4 text-[#6C727E] tabular whitespace-nowrap"
                          title={formatFullTimestamp(m.last_checked_at)}
                        >
                          {formatTimestamp(m.last_checked_at)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            label={m.is_selected ? 'Active' : 'Ready'}
                            tone={m.is_selected ? 'green' : 'slate'}
                            dot
                          />
                        </td>
                        <td className="py-3 px-5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyModel !== null}
                            onClick={() => void handleTest(m.name)}
                            className="btn-ghost"
                          >
                            {busyModel === `test:${m.name}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Ping'}
                          </button>
                          {m.is_selected ? (
                            <button
                              type="button"
                              disabled={busyModel !== null}
                              onClick={() => void handleDisconnect(m)}
                              className="btn-danger"
                            >
                              Disconnect
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyModel !== null}
                              onClick={() => void handleConnect(m)}
                              className="btn-primary"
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
            </div>
          </div>
        </div>
      )}

      {tab === 'engines' && (
        <div className="space-y-4">
          {engineMsg && (
            <div className="border-l-2 border-[#32363F] pl-3 py-1 text-[13px] text-[#9DA3AE]">
              {engineMsg}
            </div>
          )}

          <div className="panel divide-y divide-[#1A1C21]">
            {(integrations?.integrations ?? []).map((t) => (
              <div key={t.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="text-[14px] font-medium text-[#EDEEF0]">{t.name}</span>
                    <StatusBadge
                      label={t.available ? `v${t.version}` : 'Not installed'}
                      tone={t.available ? 'green' : 'slate'}
                      dot
                    />
                  </div>
                  <p className="text-[13px] text-[#9DA3AE]">{t.message}</p>
                  {!t.available && (
                    <code className="inline-block rounded bg-[#0B0C0E] px-2 py-1 font-mono text-[12px] text-[#9DA3AE]">
                      {t.install_command}
                    </code>
                  )}
                </div>

                {t.available && (
                  <button
                    type="button"
                    disabled={runningEngine !== null}
                    onClick={() => {
                      setRunningEngine(t.id);
                      setEngineMsg(`Running ${t.name}...`);
                      const call =
                        t.id === 'garak'
                          ? api.runGarak(['promptinject'])
                          : t.id === 'pyrit'
                            ? api.runPyrit('prompt_injection_baseline')
                            : api.runPromptfoo('prompt_injection', 2);
                      call
                        .then((r) => setEngineMsg(`${t.name}: ${r.passed}/${r.total} passed (${r.run_id})`))
                        .catch((e) => setEngineMsg(e instanceof Error ? e.message : 'Scan failed'))
                        .finally(() => setRunningEngine(null));
                    }}
                    className="btn-ghost shrink-0"
                  >
                    {runningEngine === t.id ? 'Running...' : 'Run baseline'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'limits' && (
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          <form onSubmit={(e) => void handleSave(e)} className="panel lg:col-span-7 p-5 space-y-5">
            <div className="border-b border-[#22252B] pb-3">
              <h2 className="text-[14px] font-medium text-[#EDEEF0]">Execution configuration</h2>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Ollama endpoint</span>
              <input value={formUrl} onChange={(e) => setFormUrl(e.target.value)} className="cyber-input" />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Request timeout (seconds)</span>
                <input type="number" min={5} max={300} value={formReqTimeout} onChange={(e) => setFormReqTimeout(e.target.value)} className="cyber-input" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-[#9DA3AE]">Max concurrency (1–8)</span>
                <input type="number" min={1} max={8} value={formConcurrency} onChange={(e) => setFormConcurrency(e.target.value)} className="cyber-input" />
              </label>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : 'Save changes'}
              </button>
              {savedMsg && <span className="text-[12px] text-[#9DA3AE] tabular">{savedMsg}</span>}
            </div>
          </form>

          <section className="panel lg:col-span-5 p-5 space-y-3">
            <div className="border-b border-[#22252B] pb-3">
              <h2 className="text-[14px] font-medium text-[#EDEEF0]">Runtime status</h2>
            </div>
            <dl className="divide-y divide-[#1A1C21] text-[13px]">
              {[
                ['Backend API', backendOnline ? 'Online' : 'Offline'],
                ['Database', health?.database ?? '—'],
                ['Ollama', health?.ollama_reachable ? 'Reachable' : 'Unreachable'],
                ['Version', health?.version ?? '—'],
                ['Last check', formatFullTimestamp(health?.timestamp)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-2.5 gap-4">
                  <dt className="text-[#6C727E]">{k}</dt>
                  <dd className="text-[#EDEEF0] tabular text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}
