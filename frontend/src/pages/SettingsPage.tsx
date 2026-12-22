import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  HardDrive,
  Loader2,
  Plug,
  PlugZap,
  RefreshCw,
  Save,
  Shield,
  Unplug,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import type {
  IntegrationsStatusResponse,
  ModelInfo,
  ModelTestConnectionResponse,
  PlatformSettings,
} from '../types/api';

function formatBytes(bytes: unknown): string {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes <= 0) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function SettingsPage() {
  const {
    modelsState,
    modelsLoading,
    selectedModel,
    refreshModels,
    refreshHealth,
    pushNotification,
  } = useLab();

  const [busyModel, setBusyModel] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<ModelTestConnectionResponse | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [formUrl, setFormUrl] = useState('http://127.0.0.1:11434');
  const [formReqTimeout, setFormReqTimeout] = useState('90');
  const [formConnTimeout, setFormConnTimeout] = useState('5');
  const [formConcurrency, setFormConcurrency] = useState('2');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      const [data, intStatus] = await Promise.all([
        api.getSettings(),
        api.getIntegrationsStatus(),
      ]);
      setSettings(data);
      setIntegrations(intStatus);
      setFormUrl(data.ollama_base_url);
      setFormReqTimeout(String(data.request_timeout_seconds));
      setFormConnTimeout(String(data.model_connect_timeout_seconds));
      setFormConcurrency(String(data.max_concurrent_tests));
    } catch {
      // handled via global backend indicator
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleConnect = async (model: ModelInfo) => {
    setBusyModel(`connect:${model.name}`);
    setPingResult(null);
    try {
      const connected = await api.connectModel(model.name, model.endpoint);
      await Promise.all([refreshModels(), refreshHealth()]);
      pushNotification(
        'Model connected',
        `Active target set to ${connected.name} (${connected.parameter_size ?? 'local'}).`,
        'success'
      );
    } catch (err) {
      pushNotification(
        'Connection failed',
        err instanceof Error ? err.message : 'Unable to connect to model.',
        'error'
      );
    } finally {
      setBusyModel(null);
    }
  };

  const handleDisconnect = async (model?: ModelInfo) => {
    setBusyModel(`disconnect:${model?.name ?? 'active'}`);
    try {
      await api.disconnectModel(model?.id);
      await Promise.all([refreshModels(), refreshHealth()]);
      setPingResult(null);
      pushNotification(
        'Model disconnected',
        `${model?.name ?? selectedModel?.name ?? 'Active model'} is no longer targeted.`,
        'info'
      );
    } catch (err) {
      pushNotification(
        'Disconnect failed',
        err instanceof Error ? err.message : 'Unable to disconnect model.',
        'error'
      );
    } finally {
      setBusyModel(null);
    }
  };

  const handleTest = async (modelName: string) => {
    setBusyModel(`test:${modelName}`);
    try {
      const res = await api.testModelConnection(modelName);
      setPingResult(res);
      await refreshModels();
      if (res.ok) {
        pushNotification(
          'Connectivity test passed',
          `${res.model_name} responded in ${res.latency_ms?.toFixed(0)} ms.`,
          'success'
        );
      } else {
        pushNotification(
          'Connectivity test failed',
          res.error ?? `Failed to reach ${res.model_name}.`,
          'error'
        );
      }
    } catch (err) {
      pushNotification(
        'Test request failed',
        err instanceof Error ? err.message : 'Probe request failed.',
        'error'
      );
    } finally {
      setBusyModel(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const updated = await api.updateSettings({
        ollama_base_url: formUrl.trim(),
        request_timeout_seconds: Number(formReqTimeout),
        model_connect_timeout_seconds: Number(formConnTimeout),
        max_concurrent_tests: Number(formConcurrency),
      });
      setSettings(updated);
      setSettingsMsg({ type: 'ok', text: 'Runtime security settings saved.' });
      pushNotification('Settings updated', 'Saved runtime parameters to SQLite.', 'success');
      await Promise.all([refreshHealth(), refreshModels()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save settings.';
      setSettingsMsg({ type: 'err', text: msg });
      pushNotification('Settings rejected', msg, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const models = modelsState?.models ?? [];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#00D9FF]">
            <Cpu className="h-3.5 w-3.5" />
            Model Connection &amp; Settings
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Target Model Laboratory
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Discover locally installed Ollama models, verify connectivity, and configure platform execution limits.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshModels()}
          disabled={modelsLoading}
          className="btn-primary self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${modelsLoading ? 'animate-spin' : ''}`} />
          {modelsLoading ? 'Scanning...' : 'Discover Models'}
        </button>
      </div>

      {/* Active model summary */}
      <section className="glass-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 text-[#C4B5FD]">
              <PlugZap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">
                  {selectedModel ? selectedModel.name : 'No Active Target Model'}
                </h2>
                <StatusBadge
                  label={selectedModel ? 'Connected' : 'Disconnected'}
                  tone={selectedModel ? 'green' : 'slate'}
                  dot
                  pulse={Boolean(selectedModel)}
                />
                <StatusBadge
                  label={modelsState?.reachable ? 'Ollama Reachable' : 'Ollama Offline'}
                  tone={modelsState?.reachable ? 'cyan' : 'red'}
                />
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {selectedModel
                  ? `Provider: ${selectedModel.provider} • Family: ${selectedModel.family ?? '—'} • Size: ${selectedModel.parameter_size ?? '—'} • Quant: ${selectedModel.quantization_level ?? '—'}`
                  : 'Select a locally installed Ollama model below to target it in security assessments.'}
              </p>
            </div>
          </div>

          {selectedModel && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTest(selectedModel.name)}
                disabled={busyModel !== null}
                className="btn-purple"
              >
                {busyModel === `test:${selectedModel.name}` ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plug className="h-4 w-4" />
                )}
                Test Connection
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect(selectedModel)}
                disabled={busyModel !== null}
                className="btn-danger"
              >
                <Unplug className="h-4 w-4" />
                Disconnect
              </button>
            </div>
          )}
        </div>

        {/* Ping result banner */}
        {pingResult && (
          <div
            className={`mt-4 flex flex-col gap-1 rounded-xl border p-4 text-xs sm:flex-row sm:items-center sm:justify-between ${
              pingResult.ok
                ? 'border-[#22C55E]/35 bg-[#22C55E]/10 text-[#86EFAC]'
                : 'border-[#FF3B4D]/35 bg-[#FF3B4D]/10 text-[#FDA4AF]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {pingResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF3B4D]" />
              )}
              <div>
                <div className="font-semibold text-white">
                  {pingResult.ok
                    ? `Connectivity Verified — ${pingResult.model_name}`
                    : `Connectivity Failed — ${pingResult.model_name}`}
                </div>
                <div className="mt-0.5 font-mono text-[11px] opacity-90">
                  {pingResult.ok
                    ? `Response: "${pingResult.response_preview ?? ''}"`
                    : pingResult.error}
                </div>
              </div>
            </div>
            {pingResult.latency_ms !== null && (
              <span className="shrink-0 rounded-full border border-white/10 bg-black/25 px-2.5 py-1 font-mono text-[11px] text-white">
                {pingResult.latency_ms.toFixed(0)} ms
              </span>
            )}
          </div>
        )}
      </section>

      {/* Discovered models grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-300">
            Local Ollama Models ({models.length})
          </h2>
          {modelsState?.error && (
            <span className="text-xs text-[#FF6B78]">{modelsState.error}</span>
          )}
        </div>

        {models.length === 0 ? (
          <div className="glass-card rounded-2xl p-10 text-center">
            <HardDrive className="mx-auto h-8 w-8 text-slate-500" />
            <p className="mt-3 text-sm font-medium text-slate-200">
              {modelsState?.reachable
                ? 'No Ollama models found locally.'
                : 'Ollama is not reachable right now.'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {modelsState?.reachable
                ? 'Pull a model locally with `ollama pull llama3.2:3b`, then click Discover Models.'
                : 'Start Ollama locally and click Discover Models to retry.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {models.map((model) => {
              const isBusy = busyModel?.endsWith(`:${model.name}`);
              return (
                <article
                  key={model.id}
                  className={`glass-card glass-card-hover flex flex-col justify-between rounded-2xl p-5 ${
                    model.is_selected ? 'border-[#00D9FF]/45 shadow-cyan' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-mono text-sm font-semibold text-white">
                          {model.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] uppercase tracking-wider text-slate-500">
                          {model.provider} • {model.family ?? 'local'}
                        </p>
                      </div>
                      <StatusBadge
                        label={model.is_selected ? 'Active' : model.status}
                        tone={
                          model.is_selected
                            ? 'green'
                            : model.status === 'unreachable'
                              ? 'red'
                              : 'slate'
                        }
                        dot={model.is_selected}
                      />
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg border border-white/[0.05] bg-[#0C1018]/80 px-3 py-2">
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500">
                          Parameters
                        </dt>
                        <dd className="mt-0.5 font-mono text-slate-200">
                          {model.parameter_size ?? '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg border border-white/[0.05] bg-[#0C1018]/80 px-3 py-2">
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500">
                          Quantization
                        </dt>
                        <dd className="mt-0.5 font-mono text-slate-200">
                          {model.quantization_level ?? '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg border border-white/[0.05] bg-[#0C1018]/80 px-3 py-2">
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500">
                          Disk Size
                        </dt>
                        <dd className="mt-0.5 font-mono text-slate-200">
                          {formatBytes(model.config?.size_bytes)}
                        </dd>
                      </div>
                      <div className="rounded-lg border border-white/[0.05] bg-[#0C1018]/80 px-3 py-2">
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500">
                          Format
                        </dt>
                        <dd className="mt-0.5 font-mono text-slate-200">
                          {String(model.config?.format ?? '—')}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    {model.is_selected ? (
                      <button
                        type="button"
                        onClick={() => void handleDisconnect(model)}
                        disabled={busyModel !== null}
                        className="btn-danger flex-1 text-xs"
                      >
                        <Unplug className="h-3.5 w-3.5" />
                        Disconnect
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleConnect(model)}
                        disabled={busyModel !== null}
                        className="btn-primary flex-1 text-xs"
                      >
                        {isBusy && busyModel === `connect:${model.name}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="h-3.5 w-3.5" />
                        )}
                        Select Target
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleTest(model.name)}
                      disabled={busyModel !== null}
                      className="btn-ghost px-3 text-xs"
                    >
                      {busyModel === `test:${model.name}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        'Ping'
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Runtime security settings */}
      <section className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="glass-card rounded-2xl p-6 lg:col-span-2 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-white">Runtime &amp; Safety Limits</h2>
            <p className="mt-1 text-xs text-slate-400">
              All model communication is proxied through the FastAPI backend. Only loopback endpoints are permitted by default.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">
                Ollama Endpoint (Loopback Only)
              </span>
              <input
                type="url"
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                className="cyber-input font-mono"
                placeholder="http://127.0.0.1:11434"
                required
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">
                Request Timeout (seconds)
              </span>
              <input
                type="number"
                min={5}
                max={300}
                value={formReqTimeout}
                onChange={(e) => setFormReqTimeout(e.target.value)}
                className="cyber-input font-mono"
                required
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">
                Connect Timeout (seconds)
              </span>
              <input
                type="number"
                min={1}
                max={30}
                value={formConnTimeout}
                onChange={(e) => setFormConnTimeout(e.target.value)}
                className="cyber-input font-mono"
                required
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">
                Max Concurrent Tests (1–8)
              </span>
              <input
                type="number"
                min={1}
                max={8}
                value={formConcurrency}
                onChange={(e) => setFormConcurrency(e.target.value)}
                className="cyber-input font-mono"
                required
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs">
              {settingsMsg && (
                <span
                  className={
                    settingsMsg.type === 'ok' ? 'text-[#4ADE80]' : 'text-[#FF6B78]'
                  }
                >
                  {settingsMsg.text}
                </span>
              )}
            </div>
            <button type="submit" disabled={savingSettings} className="btn-primary">
              {savingSettings ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Settings
            </button>
          </div>
        </form>

        <aside className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="h-4 w-4 text-[#00D9FF]" />
            Security Posture
          </div>
          <ul className="space-y-3 text-xs text-slate-300">
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Remote Endpoints</span>
              <StatusBadge
                label={settings?.allow_remote_model_endpoints ? 'Allowed' : 'Blocked'}
                tone={settings?.allow_remote_model_endpoints ? 'amber' : 'green'}
              />
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Local API Token</span>
              <StatusBadge
                label={settings?.local_api_token_enabled ? 'Required' : 'Loopback Dev'}
                tone={settings?.local_api_token_enabled ? 'green' : 'cyan'}
              />
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Max Dataset Size</span>
              <span className="font-mono text-white">
                {settings?.max_dataset_size_mb ?? 5} MB
              </span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Test Execution</span>
              <StatusBadge label="Sandboxed" tone="purple" />
            </li>
          </ul>
          <p className="border-t border-white/[0.06] pt-3 text-[11px] leading-relaxed text-slate-500">
            Secrets and remote allowlists are configured strictly outside source code via <code className="font-mono text-slate-400">.env</code>.
          </p>
        </aside>
      </section>

      {/* Optional Open-Source Red-Team Integrations */}
      <section className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Optional Open-Source Integrations
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Honest runtime detection for NVIDIA garak, Microsoft PyRIT, and Promptfoo. Unavailable tools never fabricate results.
            </p>
          </div>
          {integrations && (
            <StatusBadge
              label={`${integrations.available_count} / ${integrations.total_count} Available`}
              tone={integrations.available_count > 0 ? 'green' : 'amber'}
            />
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {(integrations?.integrations ?? []).map((tool) => (
            <div
              key={tool.id}
              className="rounded-xl border border-white/[0.07] bg-[#0C1018]/80 p-4 text-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{tool.name}</span>
                <StatusBadge
                  label={tool.available ? `Available (${tool.version})` : 'Unavailable'}
                  tone={tool.available ? 'green' : 'amber'}
                  dot
                />
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">{tool.message}</p>
              <div className="rounded bg-black/35 px-2.5 py-1.5 font-mono text-[10px] text-[#00D9FF]">
                {tool.install_command}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
