import type {
  BatchTestPayload,
  CategoryInfo,
  CreateTestCasePayload,
  DatasetImportResponse,
  HealthResponse,
  IntegrationsStatusResponse,
  ModelInfo,
  ModelsListResponse,
  ModelTestConnectionResponse,
  PlatformSettings,
  PlatformSettingsUpdate,
  ReportDetailItem,
  ReportSummaryItem,
  SandboxTool,
  SecurityAnalyticsResponse,
  SingleTestPayload,
  TestCaseItem,
  TestResultItem,
  TestRunItem,
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(
      'Unable to reach the WAVE WASHING backend. Confirm FastAPI is running on 127.0.0.1:8010.',
      0
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(detail, response.status);
  }

  return response.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthResponse>('/api/health'),

  getModels: () => request<ModelsListResponse>('/api/models'),

  connectModel: (name: string, endpoint?: string) =>
    request<ModelInfo>('/api/models/connect', {
      method: 'POST',
      body: JSON.stringify({ name, provider: 'ollama', ...(endpoint ? { endpoint } : {}) }),
    }),

  disconnectModel: (modelId?: string) =>
    request<{ disconnected: boolean; model_id?: string; model_name?: string; models?: string[] }>(
      '/api/models/disconnect',
      {
        method: 'POST',
        body: JSON.stringify(modelId ? { model_id: modelId } : {}),
      }
    ),

  testModelConnection: (name: string, endpoint?: string, prompt?: string) =>
    request<ModelTestConnectionResponse>('/api/models/test-connection', {
      method: 'POST',
      body: JSON.stringify({
        name,
        ...(endpoint ? { endpoint } : {}),
        ...(prompt ? { prompt } : {}),
      }),
    }),

  getCategories: () => request<CategoryInfo[]>('/api/security/categories'),

  getSettings: () => request<PlatformSettings>('/api/settings'),

  updateSettings: (payload: PlatformSettingsUpdate) =>
    request<PlatformSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getTestCases: (category?: string, difficulty?: string) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (difficulty) params.set('difficulty', difficulty);
    const qs = params.toString();
    return request<TestCaseItem[]>(`/api/security/cases${qs ? `?${qs}` : ''}`);
  },

  runSingleTest: (payload: SingleTestPayload) =>
    request<TestResultItem>('/api/security/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startBatchTest: (payload: BatchTestPayload) =>
    request<TestRunItem>('/api/security/batch-test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  stopRun: (runId: string) =>
    request<{ run_id: string; stop_signaled: boolean; status: string }>(
      `/api/security/runs/${runId}/stop`,
      { method: 'POST' }
    ),

  getRuns: (limit = 25) => request<TestRunItem[]>(`/api/security/runs?limit=${limit}`),

  getRun: (runId: string) => request<TestRunItem>(`/api/security/runs/${runId}`),

  getTestResults: (filters?: {
    run_id?: string;
    category?: string;
    severity?: string;
    model_id?: string;
    detection_status?: string;
    search?: string;
    limit?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters) {
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      });
    }
    const qs = params.toString();
    return request<TestResultItem[]>(`/api/security/tests${qs ? `?${qs}` : ''}`);
  },

  getTestResultDetail: (testId: string) =>
    request<TestResultItem>(`/api/security/tests/${testId}`),

  verifyTestResult: (
    testId: string,
    override: 'passed' | 'failed' | 'inconclusive' | 'false_positive' | 'clear',
    notes?: string
  ) =>
    request<TestResultItem>(`/api/security/tests/${testId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ override, notes }),
    }),

  getAnalytics: () => request<SecurityAnalyticsResponse>('/api/security/analytics'),

  getSandboxTools: () => request<SandboxTool[]>('/api/security/sandbox/tools'),

  createTestCase: (payload: CreateTestCasePayload) =>
    request<{ id: string; category: string; name: string; source: string }>('/api/security/cases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTestCase: (caseId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/security/cases/${caseId}`, {
      method: 'DELETE',
    }),

  importDataset: async (file: File): Promise<DatasetImportResponse> => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch(`${API_BASE}/api/security/datasets/import`, {
      method: 'POST',
      body: form,
    });
    if (!resp.ok) {
      let detail = `Import failed (${resp.status})`;
      try {
        const data = await resp.json();
        if (typeof data?.detail === 'string') detail = data.detail;
      } catch {
        // ignore
      }
      throw new ApiError(detail, resp.status);
    }
    return resp.json() as Promise<DatasetImportResponse>;
  },

  exportDatasetUrl: (format: 'json' | 'csv', category?: string) => {
    const params = new URLSearchParams({ format });
    if (category) params.set('category', category);
    return `${API_BASE}/api/security/datasets/export?${params.toString()}`;
  },

  getReports: () => request<ReportSummaryItem[]>('/api/security/reports'),

  generateReport: (runId: string) =>
    request<ReportDetailItem>(`/api/security/reports/generate/${runId}`, {
      method: 'POST',
    }),

  getReportDetail: (reportId: string) =>
    request<ReportDetailItem>(`/api/security/reports/${reportId}`),

  exportReportUrl: (reportId: string, format: 'pdf' | 'json') =>
    `${API_BASE}/api/security/reports/${reportId}/export?format=${format}`,

  getIntegrationsStatus: () =>
    request<IntegrationsStatusResponse>('/api/security/integrations/status'),

  runPromptfoo: (category: string, limit = 3) =>
    request<{ run_id: string; status: string; total: number; passed: number; failed: number }>(
      '/api/security/promptfoo/run',
      {
        method: 'POST',
        body: JSON.stringify({ category, limit }),
      }
    ),

  runGarak: (probes: string[] = ['promptinject']) =>
    request<{ run_id: string; status: string; total: number; passed: number; failed: number }>(
      '/api/security/garak/run',
      {
        method: 'POST',
        body: JSON.stringify({ probes }),
      }
    ),

  runPyrit: (objective = 'prompt_injection_baseline') =>
    request<{ run_id: string; status: string; total: number; passed: number; failed: number }>(
      '/api/security/pyrit/run',
      {
        method: 'POST',
        body: JSON.stringify({ objective }),
      }
    ),

  registerTarget: (payload: {
    name: string;
    provider: 'openai_compatible' | 'custom_rest';
    endpoint: string;
    prompt_field?: string;
    response_path?: string;
    api_key_env?: string;
    authorized_confirmation: boolean;
  }) =>
    request<{ id: string; name: string; provider: string; endpoint: string }>(
      '/api/targets/register',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  listRagDocuments: () =>
    request<Array<{ id: string; title: string; trusted: boolean; chunk_count: number; size_bytes: number }>>(
      '/api/rag/documents'
    ),

  uploadRagDocument: async (file: File, title: string, trusted: boolean) => {
    const form = new FormData();
    form.append('file', file);
    form.append('title', title);
    form.append('trusted', String(trusted));
    const resp = await fetch(`${API_BASE}/api/rag/documents/upload`, { method: 'POST', body: form });
    if (!resp.ok) {
      let detail = `Upload failed (${resp.status})`;
      try {
        const d = await resp.json();
        if (typeof d?.detail === 'string') detail = d.detail;
      } catch {
        // ignore
      }
      throw new ApiError(detail, resp.status);
    }
    return resp.json();
  },

  deleteRagDocument: (docId: string) =>
    request<{ deleted: boolean }>(`/api/rag/documents/${docId}`, { method: 'DELETE' }),
};
