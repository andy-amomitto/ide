import { useState } from 'react';
import { api } from '../api';

interface Template {
    name: string;
    skills: string[];
    prompt: string;
}

interface TemplateCategory {
    [framework: string]: Template[];
}

const TEMPLATES: TemplateCategory = {
    soc2: [
        {
            name: 'CC6 Evidence Review',
            skills: ['soc2-evidence'],
            prompt: 'Review the loaded documents and provide a complete CC6 evidence checklist for our Type II audit. For each CC6 control, identify what evidence we have, what\'s missing, and priority gaps to address.',
        },
        {
            name: 'Draft Access Control Policy',
            skills: ['policy-drafting'],
            prompt: 'Draft a comprehensive Access Control Policy for {client_name} covering CC6.1 through CC6.3. Include scope, policy statements with control references, roles and responsibilities, and review schedule. Save as access-control-policy.md',
        },
        {
            name: 'Vendor Assessment',
            skills: ['questionnaire-response'],
            prompt: 'Generate a vendor security assessment questionnaire covering CC9.2 requirements. Include sections for security controls, data handling, incident response, and business continuity.',
        },
        {
            name: 'Gap Analysis Report',
            skills: ['soc2-evidence', 'policy-drafting'],
            prompt: 'Analyze the loaded documents and produce a SOC 2 gap analysis report. Structure by Trust Services Category, show covered controls, gaps, and remediation priority. Save as gap-analysis-{date}.md',
        },
        {
            name: 'Audit Prep Summary',
            skills: ['soc2-evidence'],
            prompt: 'Produce an audit preparation summary for {client_name}\'s upcoming Type II examination. Include readiness assessment, outstanding items, and recommended actions for the next 30 days.',
        },
    ],
    iso27001: [
        {
            name: 'Clause 9.1 Monitoring Review',
            skills: ['iso27001-evidence'],
            prompt: 'Review our monitoring and measurement approach against ISO 27001 Clause 9.1 requirements. Identify gaps in our current monitoring strategy and recommend improvements.',
        },
        {
            name: 'Annex A Controls Mapping',
            skills: ['iso27001-evidence'],
            prompt: 'Map our current security controls against ISO 27001:2022 Annex A requirements. Show which controls are in place, partially implemented, or missing entirely.',
        },
        {
            name: 'Risk Assessment',
            skills: ['risk-assessment'],
            prompt: 'Conduct a risk assessment following ISO 27001 Clause 6.1.2 methodology. Identify information security risks, assess likelihood and impact, and propose risk treatment options.',
        },
    ],
};

interface Props {
    open: boolean;
    onClose: () => void;
    onSelectTemplate: (prompt: string) => void;
    framework: string;
    clientName: string;
}

export default function PromptTemplates({ open, onClose, onSelectTemplate, framework, clientName }: Props) {
    const [loading, setLoading] = useState<string | null>(null);

    if (!open) return null;

    const templates = TEMPLATES[framework] || TEMPLATES.soc2;
    const today = new Date().toISOString().split('T')[0];

    const handleSelect = async (template: Template) => {
        setLoading(template.name);

        // Auto-load required skills
        for (const skillId of template.skills) {
            try {
                await api.loadSkill(skillId);
            } catch {
                // Skill may not exist — that's ok, continue
            }
        }

        // Substitute variables in prompt
        const prompt = template.prompt
            .replace(/\{client_name\}/g, clientName)
            .replace(/\{date\}/g, today);

        onSelectTemplate(prompt);
        setLoading(null);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <div
                className="relative glass-panel w-[480px] max-h-[70vh] overflow-hidden flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
                    <div className="flex items-center gap-2">
                        <span className="text-[14px]">⚡</span>
                        <span className="text-[13px] font-semibold text-white">Prompt Templates</span>
                        <span className="pill-badge pill-badge-blue text-[9px] uppercase">
                            {framework}
                        </span>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-text-tertiary hover:text-white transition-colors text-[14px]"
                    >
                        ✕
                    </button>
                </div>

                {/* Template list */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                    {templates.map(template => (
                        <button
                            key={template.name}
                            onClick={() => handleSelect(template)}
                            disabled={loading !== null}
                            className="w-full text-left glass-card px-4 py-3.5 hover:bg-white/[0.08] transition-all cursor-pointer group disabled:opacity-50"
                        >
                            <div className="flex items-center justify-between mb-1.5">
                                <span className="text-[12px] font-medium text-white group-hover:text-accent transition-colors">
                                    {template.name}
                                </span>
                                {loading === template.name && (
                                    <span className="text-[9px] text-accent">Loading skills...</span>
                                )}
                            </div>
                            <p className="text-[11px] text-text-tertiary leading-relaxed line-clamp-2">
                                {template.prompt.slice(0, 120)}...
                            </p>
                            <div className="flex items-center gap-1.5 mt-2">
                                {template.skills.map(s => (
                                    <span key={s} className="pill-badge pill-badge-blue text-[8px]">
                                        {s}
                                    </span>
                                ))}
                            </div>
                        </button>
                    ))}
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t border-white/[0.06]">
                    <p className="text-[10px] text-text-tertiary">
                        Templates auto-load required skills and populate your chat input. Edit before sending.
                    </p>
                </div>
            </div>
        </div>
    );
}
