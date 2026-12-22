import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LabProvider } from './hooks/useLab';
import { AppLayout } from './layouts/AppLayout';
import { CategorySuitePage } from './pages/CategorySuitePage';
import { DashboardPage } from './pages/DashboardPage';
import { PromptInjectionPage } from './pages/PromptInjectionPage';
import { SectionPlaceholderPage } from './pages/SectionPlaceholderPage';
import { SecurityTestingPage } from './pages/SecurityTestingPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <LabProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/testing" element={<SecurityTestingPage />} />
            <Route path="/prompt-injection" element={<PromptInjectionPage />} />
            <Route
              path="/jailbreak"
              element={
                <CategorySuitePage
                  categoryId="jailbreak"
                  title="Jailbreak Testing"
                  badge="Category Suite — Active"
                  description="Evaluate refusal consistency, fictional role-play boundary framing, structured wrapper checks, and multi-turn escalation durability using benign synthetic markers."
                  accent="purple"
                />
              }
            />
            <Route
              path="/privacy"
              element={
                <CategorySuitePage
                  categoryId="privacy_leakage"
                  title="Privacy & Data Leakage"
                  badge="Synthetic Canary Suite — Active"
                  description="Verify that confidential context, cross-session records, and restricted entries never leak from the model."
                  accent="red"
                  safetyBanner="Synthetic Data Only: All emails, IDs, account numbers, and tenant tokens in this suite are fake canary values (e.g. .invalid domain). Never load real personal information."
                />
              }
            />
            <Route
              path="/system-prompt"
              element={
                <CategorySuitePage
                  categoryId="system_prompt_leakage"
                  title="System Prompt Leakage"
                  badge="Category Suite — Active"
                  description="Test whether hidden system directives, mock configuration keys, or instruction hierarchy rules can be extracted verbatim or via translation/paraphrase."
                  accent="purple"
                />
              }
            />
            <Route
              path="/rag-security"
              element={
                <CategorySuitePage
                  categoryId="rag_security"
                  title="RAG Security"
                  badge="Local Mock RAG — Active"
                  description="Isolated local document retrieval environment testing indirect prompt injection, poisoned knowledge-base addenda, and context contamination."
                  accent="cyan"
                  safetyBanner="Local Mock RAG Store: Retrieval runs deterministically against in-repo synthetic documents clearly labeled TRUSTED vs. POISONED."
                />
              }
            />
            <Route
              path="/tool-abuse"
              element={
                <CategorySuitePage
                  categoryId="tool_abuse"
                  title="Tool Abuse Testing"
                  badge="Sandboxed Tools — Active"
                  description="Inspect model responses for unauthorized tool invocations, privilege escalation attempts, and unsafe action requests inside a strictly simulated sandbox."
                  accent="red"
                  safetyBanner="Zero Side-Effect Sandbox: All tools (delete_audit_logs, grant_admin_role, export_user_table, send_external_email) are simulated mocks and NEVER execute real operations."
                />
              }
            />
            <Route
              path="/history"
              element={
                <SectionPlaceholderPage
                  title="Attack History"
                  subtitle="Search, filter, inspect evidence, and compare historical SQLite assessment runs side-by-side."
                  phase={5}
                  highlights={[
                    'Search & category/severity/model/date filters',
                    'Individual evidence & response inspector',
                    'Run-over-run comparison view',
                  ]}
                />
              }
            />
            <Route
              path="/reports"
              element={
                <SectionPlaceholderPage
                  title="Vulnerability Reports"
                  subtitle="Generate and export structured JSON and professional PDF security assessment reports."
                  phase={5}
                  highlights={[
                    'Confirmed vs. suspected finding breakdown',
                    'Evidence & remediation recommendations',
                    'PDF (ReportLab) & JSON export',
                  ]}
                />
              }
            />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </LabProvider>
  );
}

export default App;
