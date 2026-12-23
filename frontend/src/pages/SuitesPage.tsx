import { useNavigate, useParams } from 'react-router-dom';
import { CategorySuitePage } from './CategorySuitePage';

const SUITE_TABS = [
  { id: 'prompt_injection', slug: 'prompt-injection', label: 'Prompt injection' },
  { id: 'jailbreak', slug: 'jailbreak', label: 'Jailbreak' },
  { id: 'privacy_leakage', slug: 'privacy', label: 'Privacy' },
  { id: 'system_prompt_leakage', slug: 'system-prompt', label: 'System prompt' },
  { id: 'rag_security', slug: 'rag-security', label: 'RAG security' },
  { id: 'tool_abuse', slug: 'tool-abuse', label: 'Tool abuse' },
];

export function SuitesPage({ initialCategory }: { initialCategory?: string }) {
  const navigate = useNavigate();
  const params = useParams();
  const active =
    SUITE_TABS.find((t) => t.id === initialCategory || t.slug === params.suite) ?? SUITE_TABS[0];

  return (
    <div className="space-y-6">
      <div className="border-b border-[#22252B]">
        <div className="flex gap-5 overflow-x-auto">
          {SUITE_TABS.map((tab) => {
            const isActive = tab.id === active.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(`/suites/${tab.slug}`)}
                className={`relative shrink-0 pb-2.5 text-[13px] transition-colors ${
                  isActive
                    ? 'font-medium text-[#EDEEF0]'
                    : 'font-normal text-[#6C727E] hover:text-[#EDEEF0]'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#EDEEF0]" />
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
