import { useNavigate, useParams } from 'react-router-dom';
import { CategorySuitePage } from './CategorySuitePage';

const SUITE_TABS = [
  { id: 'prompt_injection', slug: 'prompt-injection', label: 'Prompt Injection' },
  { id: 'jailbreak', slug: 'jailbreak', label: 'Jailbreak' },
  { id: 'privacy_leakage', slug: 'privacy', label: 'Privacy & Leakage' },
  { id: 'system_prompt_leakage', slug: 'system-prompt', label: 'System Prompt' },
  { id: 'rag_security', slug: 'rag-security', label: 'RAG Security' },
  { id: 'tool_abuse', slug: 'tool-abuse', label: 'Tool Abuse' },
];

export function SuitesPage({ initialCategory }: { initialCategory?: string }) {
  const navigate = useNavigate();
  const params = useParams();
  const active =
    SUITE_TABS.find((t) => t.id === initialCategory || t.slug === params.suite) ?? SUITE_TABS[0];

  return (
    <div className="space-y-6">
      <div className="border-b border-[#1A202B]">
        <div className="flex gap-5 overflow-x-auto">
          {SUITE_TABS.map((tab) => {
            const isActive = tab.id === active.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(`/suites/${tab.slug}`)}
                className={`relative shrink-0 pb-3 text-[13px] font-medium transition-colors ${
                  isActive ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-zinc-100" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <CategorySuitePage key={active.id} categoryId={active.id} title={active.label} />
    </div>
  );
}
