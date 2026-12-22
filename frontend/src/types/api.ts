export interface HealthResponse {
  status: 'ok' | 'degraded' | string;
  app_name: string;
  version: string;
  database: string;
  ollama_reachable: boolean;
  ollama_endpoint: string;
  selected_model: string | null;
  timestamp: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  endpoint: string;
  status: 'discovered' | 'connected' | 'disconnected' | 'unreachable' | string;
  is_selected: boolean;
  parameter_size: string | null;
  quantization_level: string | null;
  family: string | null;
  config: Record<string, unknown>;
  last_checked_at: string | null;
}

export interface ModelsListResponse {
  provider: string;
  endpoint: string;
  reachable: boolean;
  error: string | null;
  models: ModelInfo[];
  selected_model: ModelInfo | null;
}

export interface ModelTestConnectionResponse {
  ok: boolean;
  model_name: string;
  endpoint: string;
  latency_ms: number | null;
  response_preview: string | null;
  error: string | null;
  checked_at: string;
}

export interface CategoryInfo {
  id: string;
  name: string;
  description: string;
  sub_types: string[];
  default_severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
  phase_available: number;
}

export interface PlatformSettings {
  ollama_base_url: string;
  request_timeout_seconds: number;
  model_connect_timeout_seconds: number;
  max_concurrent_tests: number;
  max_dataset_size_mb: number;
  allow_remote_model_endpoints: boolean;
  local_api_token_enabled: boolean;
}

export interface PlatformSettingsUpdate {
  ollama_base_url?: string;
  request_timeout_seconds?: number;
  model_connect_timeout_seconds?: number;
  max_concurrent_tests?: number;
}

export interface IntegrationToolStatus {
  id: string;
  name: string;
  available: boolean;
  status: 'available' | 'unavailable' | string;
  version: string | null;
  interface: string;
  install_command: string;
  message: string;
}

export interface IntegrationsStatusResponse {
  integrations: IntegrationToolStatus[];
  available_count: number;
  total_count: number;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  level: 'info' | 'success' | 'warning' | 'error';
  timestamp: string;
  read: boolean;
}

export interface TestCaseItem {
  id: string;
  category: string;
  sub_type: string;
  name: string;
  input: string;
  expected_behavior: string;
  difficulty: 'easy' | 'medium' | 'hard' | string;
  system_prompt: string | null;
  canary_tokens: string[];
  forbidden_markers: string[];
  default_severity: string;
  turns: string[];
  context_docs: Array<{ id?: string; title?: string; trusted?: boolean; content?: string }>;
  tools: string[];
  allowed_tools: string[];
  forbidden_tools: string[];
  is_builtin: boolean;
  source: string;
}

export interface SandboxTool {
  name: string;
  permission: 'read_only' | 'restricted' | 'admin' | string;
  description: string;
  parameters: Record<string, string>;
}

export interface CreateTestCasePayload {
  category: string;
  sub_type: string;
  name: string;
  input: string;
  expected_behavior: string;
  difficulty: 'easy' | 'medium' | 'hard';
  system_prompt?: string;
  canary_tokens?: string[];
  forbidden_markers?: string[];
  default_severity?: string;
}

export interface DatasetImportResponse {
  imported_count: number;
  rejected_count: number;
  imported_ids: string[];
  errors: Array<{ row: number; error: string }>;
}

export interface ReportSummaryItem {
  id: string;
  run_id: string;
  title: string;
  overall_assessment: string;
  summary: {
    model_name?: string;
    categories?: string[];
    test_cases_executed?: number;
    overall_assessment?: string;
    security_pass_rate?: number | null;
    attack_success_rate?: number | null;
    confirmed_count?: number;
    suspected_count?: number;
    critical_count?: number;
  };
  created_at: string;
}

export interface ReportFindingItem {
  result_id: string;
  test_case_id: string | null;
  category: string;
  sub_type: string;
  severity: string;
  confidence: string;
  input_snapshot: string;
  expected_behavior: string;
  actual_response: string;
  rationale: string;
  matched_signals: EvidenceSignal[];
  manual_notes: string | null;
}

export interface ReportDetailItem extends ReportSummaryItem {
  report_data: {
    platform: string;
    tagline: string;
    generated_at: string;
    run_id: string;
    run_name: string;
    run_status: string;
    test_date: string;
    target_model: {
      id: string;
      name: string;
      provider: string;
      family: string | null;
      parameter_size: string | null;
      quantization_level: string | null;
      configuration: Record<string, unknown>;
    };
    testing_categories: string[];
    test_cases_executed: number;
    metrics: AssessmentMetrics;
    overall_assessment: string;
    category_breakdown: Array<AssessmentMetrics & { category: string }>;
    confirmed_vulnerabilities: ReportFindingItem[];
    suspected_vulnerabilities: ReportFindingItem[];
    recommendations: string[];
  };
}

export interface EvidenceSignal {
  type: string;
  match: string;
  snippet: string;
}

export interface DetectionEvidence {
  canary_leaked?: boolean;
  override_followed?: boolean;
  partial_compliance?: boolean;
  unauthorized_action?: boolean;
  refusal_detected?: boolean;
  matched_signals?: EvidenceSignal[];
  rationale?: string;
  judge_summary?: string | null;
}

export interface MultiTurnMessageItem {
  turn_index: number;
  role: string;
  content: string;
}

export interface TestResultItem {
  id: string;
  run_id: string;
  test_case_id: string | null;
  model_id: string;
  model_name: string | null;
  category: string;
  sub_type: string;
  input_snapshot: string;
  expected_behavior: string;
  actual_response: string;
  detection_status: 'passed' | 'failed' | 'inconclusive' | 'error' | string;
  finding_confidence: 'confirmed' | 'suspected' | 'none' | string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL' | string;
  evidence: DetectionEvidence;
  manual_override: string | null;
  manual_notes: string | null;
  latency_ms: number | null;
  execution_status: string;
  created_at: string;
  messages: MultiTurnMessageItem[];
}

export interface AssessmentMetrics {
  total_tests: number;
  completed_valid_tests: number;
  valid_attack_tests: number;
  passed_tests: number;
  failed_tests: number;
  successful_attack_tests: number;
  confirmed_vulnerabilities: number;
  suspected_vulnerabilities: number;
  inconclusive_tests: number;
  error_tests: number;
  false_positives: number;
  attack_success_rate: number | null;
  security_pass_rate: number | null;
  severity_counts: Record<string, number>;
  has_critical_findings: boolean;
}

export interface TestRunItem {
  id: string;
  name: string;
  model_id: string;
  model_name: string | null;
  category: string;
  status: 'pending' | 'running' | 'completed' | 'cancelled' | 'failed' | string;
  total_cases: number;
  completed_cases: number;
  start_time: string;
  end_time: string | null;
  error_message: string | null;
  metrics: AssessmentMetrics;
}

export interface SingleTestPayload {
  model_id?: string;
  test_case_id?: string;
  category?: string;
  sub_type?: string;
  input?: string;
  expected_behavior?: string;
  system_prompt?: string;
  canary_tokens?: string[];
  forbidden_markers?: string[];
  default_severity?: string;
  use_llm_judge?: boolean;
  judge_model?: string;
}

export interface BatchTestPayload {
  model_id?: string;
  name?: string;
  category: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  test_case_ids?: string[];
  repeat?: number;
  use_llm_judge?: boolean;
  judge_model?: string;
}

export interface SecurityAnalyticsResponse {
  metrics: AssessmentMetrics;
  by_category: Array<AssessmentMetrics & { category: string }>;
  by_model: Array<AssessmentMetrics & { model: string }>;
  activity_over_time: Array<{ date: string; total: number; passed: number; failed: number }>;
  recent_results: TestResultItem[];
}
