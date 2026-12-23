import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LabProvider } from './hooks/useLab';
import { AppLayout } from './layouts/AppLayout';
import { AttackHistoryPage } from './pages/AttackHistoryPage';
import { DashboardPage } from './pages/DashboardPage';
import { RedTeamPage } from './pages/RedTeamPage';
import { ReportsPage } from './pages/ReportsPage';
import { SecurityTestingPage } from './pages/SecurityTestingPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuitesPage } from './pages/SuitesPage';

export function App() {
  return (
    <LabProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/red-team" element={<RedTeamPage />} />
            <Route path="/testing" element={<SecurityTestingPage />} />
            <Route path="/suites" element={<SuitesPage />} />
            <Route path="/suites/:suite" element={<SuitesPage />} />
            <Route path="/prompt-injection" element={<SuitesPage initialCategory="prompt_injection" />} />
            <Route path="/jailbreak" element={<SuitesPage initialCategory="jailbreak" />} />
            <Route path="/privacy" element={<SuitesPage initialCategory="privacy_leakage" />} />
            <Route path="/system-prompt" element={<SuitesPage initialCategory="system_prompt_leakage" />} />
            <Route path="/rag-security" element={<SuitesPage initialCategory="rag_security" />} />
            <Route path="/tool-abuse" element={<SuitesPage initialCategory="tool_abuse" />} />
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
