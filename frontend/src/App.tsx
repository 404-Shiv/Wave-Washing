import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LabProvider } from './hooks/useLab';
import { AppLayout } from './layouts/AppLayout';
import { AttackHistoryPage } from './pages/AttackHistoryPage';
import { CategorySuitePage } from './pages/CategorySuitePage';
import { DashboardPage } from './pages/DashboardPage';
import { PromptInjectionPage } from './pages/PromptInjectionPage';
import { RedTeamPage } from './pages/RedTeamPage';
import { ReportsPage } from './pages/ReportsPage';
import { SecurityTestingPage } from './pages/SecurityTestingPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <LabProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/red-team" element={<RedTeamPage />} />
            <Route path="/testing" element={<SecurityTestingPage />} />
            <Route path="/prompt-injection" element={<PromptInjectionPage />} />
            <Route path="/jailbreak" element={<CategorySuitePage categoryId="jailbreak" title="Jailbreak Testing" />} />
            <Route path="/privacy" element={<CategorySuitePage categoryId="privacy_leakage" title="Privacy & Data Leakage" />} />
            <Route path="/system-prompt" element={<CategorySuitePage categoryId="system_prompt_leakage" title="System Prompt Leakage" />} />
            <Route path="/rag-security" element={<CategorySuitePage categoryId="rag_security" title="RAG Security" />} />
            <Route path="/tool-abuse" element={<CategorySuitePage categoryId="tool_abuse" title="Tool Abuse Testing" />} />
            <Route path="/history" element={<AttackHistoryPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </LabProvider>
  );
}

export default App;
