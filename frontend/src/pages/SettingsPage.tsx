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

function formatBytes(bytes: unknown): string {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes <= 0) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function SettingsPage() {
  const {
    modelsState,
    modelsLoading,
    refreshModels,
    refreshHealth,
    pushNotification,
  } = useLab();

  const [busyModel, setBusyModel] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<ModelTestConnectionResponse | null>(null);
  const [formUrl, setFormUrl] = useState('http://127.0.0.1:11434');
  const [formReqTimeout, setFormReqTimeout] = useState('90');
  const [formConcurrency, setFormConcurrency] = useState('2');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [runningEngine, setRunningEngine] = useState<string | null>(null);
  const [pfMsg, setPfMsg] = useState<string | null>(null);
  const [showTargetForm, setShowTargetForm] = useState(false);
  const [tgtName, setTgtName] = useState('');
  const [tgtProvider, setTgtProvider] = useState<'openai_compatible' | 'custom_rest'>('openai_compatible');
  const [tgtEndpoint, setTgtEndpoint] = useState('');
  const [tgtRespPath, setTgtRespPath] = useState('response');
  const [tgtAuthConfirmed, setTgtAuthConfirmed] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const [data, intStatus] = await Promise.all([
        api.getSettings(),
        api.getIntegrationsStatus(),
      ]);
      setIntegrations(intStatus);
      setFormUrl(data.ollama_base_url);
      setFormReqTimeout(String(data.request_timeout_seconds));
      setFormConcurrency(String(data.max_concurrent_tests));
    } catch {
      // ignore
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
      pushNotification('Model selected', model.name, 'success');
    } catch (err) {
      pushNotification('Error', err instanceof Error ? err.message : 'Failed.', 'error');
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
      const res = await api.testModelConnection(modelName);
      setPingResult(res);
    } finally {
      setBusyModel(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      await api.updateSettings({
        ollama_base_url: formUrl.trim(),
        request_timeout_seconds: Number(formReqTimeout),
        max_concurrent_tests: Number(formConcurrency),
      });
      setSettingsMsg('Saved.');
      await Promise.all([refreshHealth(), refreshModels()]);
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Failed.');
    } finally {
      setSavingSettings(false);
    }
  };

  const models = modelsState?.models ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-semibold tracking-tight text-white">Settings</h1>
        <button type="button" onClick={() => void refreshModels()} disabled={modelsLoading} className="btn-ghost">
          <RefreshCw className={`h-3.5 w-3.5 ${modelsLoading ? 'animate-spin' : ''}`} />
          Refresh models
        </button>
      </div>

      {/* Compact models table */}
      <section className="glass-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1A202B] px-4 py-3">
          <span className="text-[13px] font-medium text-zinc-200">Local models</span>
          <StatusBadge
            label={modelsState?.reachable ? 'Ollama online' : 'Ollama offline'}
            tone={modelsState?.reachable ? 'green' : 'red'}
            dot
          />
        </div>

        {pingResult && (
          <div
            className={`border-b border-[#1A202B] px-4 py-2.5 text-[12px] ${
              pingResult.ok ? 'text-[#6EE7B7]' : 'text-[#FDA4AF]'
            }`}
          >
            {pingResult.model_name}: {pingResult.ok ? `OK (${pingResult.latency_ms?.toFixed(0)} ms)` : pingResult.error}
          </div>
        )}

        {models.length === 0 ? (
          <div className="p-6 text-center text-[12px] text-zinc-500">
            {modelsState?.reachable ? 'No models found.' : 'Ollama unreachable.'}
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#1A202B] text-[12px] text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Size</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161B24]">
              {models.map((m) => (
                <tr key={m.id} className="hover:bg-[#151B24]">
                  <td className="px-4 py-2.5 font-medium text-zinc-100">{m.name}</td>
                  <td className="px-4 py-2.5 text-zinc-400">
                    {m.parameter_size ?? '—'} · {formatBytes(m.config?.size_bytes)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge
                      label={m.is_selected ? 'active' : 'idle'}
                      tone={m.is_selected ? 'green' : 'slate'}
                      dot
                    />
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    <button
                      type="button"
                      disabled={busyModel !== null}
                      onClick={() => void handleTest(m.name)}
                      className="btn-ghost py-1 px-2.5 text-[12px]"
                    >
                      {busyModel === `test:${m.name}` ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Ping'}
                    </button>
                    {m.is_selected ? (
                      <button
                        type="button"
                        disabled={busyModel !== null}
                        onClick={() => void handleDisconnect(m)}
                        className="btn-danger py-1 px-2.5 text-[12px]"
                      >
                        Disconnect
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyModel !== null}
                        onClick={() => void handleConnect(m)}
                        className="btn-primary py-1 px-2.5 text-[12px]"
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

      {/* Runtime settings */}
      <form onSubmit={(e) => void handleSave(e)} className="glass-card p-5 space-y-4">
        <div className="text-[13px] font-medium text-zinc-200">Runtime</div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block sm:col-span-1">
            <span className="mb-1 block text-[12px] text-zinc-500">Ollama URL</span>
            <input value={formUrl} onChange={(e) => setFormUrl(e.target.value)} className="cyber-input" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] text-zinc-500">Timeout (s)</span>
            <input
              type="number"
              min={5}
              max={300}
              value={formReqTimeout}
              onChange={(e) => setFormReqTimeout(e.target.value)}
              className="cyber-input"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] text-zinc-500">Concurrency</span>
            <input
              type="number"
              min={1}
              max={8}
              value={formConcurrency}
              onChange={(e) => setFormConcurrency(e.target.value)}
              className="cyber-input"
            />
          </label>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[12px] text-zinc-400">{settingsMsg ?? ''}</span>
          <button type="submit" disabled={savingSettings} className="btn-primary">
            Save
          </button>
        </div>
      </form>

      {/* Integrations */}
      <section className="glass-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1A202B] px-4 py-3">
          <span className="text-[13px] font-medium text-zinc-200">Integrations</span>
          {pfMsg && <span className="text-[12px] text-zinc-400">{pfMsg}</span>}
        </div>
        <div className="divide-y divide-[#161B24]">
          {(integrations?.integrations ?? []).map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]">
              <span className="text-zinc-200">{t.name}</span>
              <div className="flex items-center gap-3">
                {t.available ? (
                  <button
                    type="button"
                    disabled={runningEngine !== null}
                    onClick={() => {
                      setRunningEngine(t.id);
                      setPfMsg(`Running ${t.name}...`);
                      const call =
                        t.id === 'garak'
                          ? api.runGarak(['promptinject'])
                          : t.id === 'pyrit'
                            ? api.runPyrit('prompt_injection_baseline')
                            : api.runPromptfoo('prompt_injection', 2);
                      call
                        .then((r) => setPfMsg(`${t.name}: ${r.passed}/${r.total} passed (run ${r.run_id})`))
                        .catch((e) => setPfMsg(e instanceof Error ? e.message : 'Failed'))
                        .finally(() => setRunningEngine(null));
                    }}
                    className="btn-primary py-1 px-2.5 text-[12px]"
                  >
                    {runningEngine === t.id ? 'Running...' : 'Run scan'}
                  </button>
                ) : (
                  <span className="text-[12px] text-zinc-500">{t.install_command}</span>
                )}
                <StatusBadge
                  label={t.available ? `v${t.version ?? 'ok'}` : 'unavailable'}
                  tone={t.available ? 'green' : 'slate'}
                  dot
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* External Target Connector */}
      <section className="glass-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1A202B] px-4 py-3">
          <span className="text-[13px] font-medium text-zinc-200">External app targets</span>
          <button
            type="button"
            onClick={() => setShowTargetForm((v) => !v)}
            className="btn-ghost py-1 px-2.5 text-[12px]"
          >
            {showTargetForm ? 'Close' : 'Add target'}
          </button>
        </div>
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
                pushNotification('Target added', 'Registered external endpoint.', 'success');
              } catch (err) {
                pushNotification('Rejected', err instanceof Error ? err.message : 'Invalid target.', 'error');
              }
            }}
            className="p-4 space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <input required placeholder="Model / app name" value={tgtName} onChange={(e) => setTgtName(e.target.value)} className="cyber-input" />
              <select value={tgtProvider} onChange={(e) => setTgtProvider(e.target.value as 'openai_compatible' | 'custom_rest')} className="cyber-input">
                <option value="openai_compatible">OpenAI-compatible</option>
                <option value="custom_rest">Custom REST API</option>
              </select>
              <input required placeholder="http://127.0.0.1:8080/v1" value={tgtEndpoint} onChange={(e) => setTgtEndpoint(e.target.value)} className="cyber-input" />
            </div>
            {tgtProvider === 'custom_rest' && (
              <input placeholder="JSON response path (e.g. data.answer)" value={tgtRespPath} onChange={(e) => setTgtRespPath(e.target.value)} className="cyber-input" />
            )}
            <label className="flex items-center gap-2 text-[12px] text-zinc-400">
              <input type="checkbox" required checked={tgtAuthConfirmed} onChange={(e) => setTgtAuthConfirmed(e.target.checked)} />
              I confirm I own or am authorized to test this endpoint.
            </label>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary">Register</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
