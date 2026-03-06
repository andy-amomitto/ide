-- Amomitto GRC Platform - Database Build

-- PART 1: Reference Data (Shared, Multi-tenant)

-- Frameworks (ISO 27001, SOC 2, NIST 800-53, HIPAA, etc.)
CREATE TABLE framework (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    version VARCHAR(50),
    governing_body VARCHAR(255),
    framework_type VARCHAR(50), -- certification, attestation, regulation, guideline
    description TEXT,
    effective_date DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sections within frameworks (e.g., "Clauses 4-10" vs "Annex A" for ISO)
CREATE TABLE framework_section (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    framework_id UUID REFERENCES framework(id),
    code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    section_type VARCHAR(50), -- management_system, controls, appendix
    description TEXT,
    is_normative BOOLEAN DEFAULT TRUE,
    sequence INTEGER,
    UNIQUE(framework_id, code)
);

-- Domains/families within sections
CREATE TABLE framework_domain (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    framework_id UUID REFERENCES framework(id),
    section_id UUID REFERENCES framework_section(id),
    code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    sequence INTEGER,
    UNIQUE(framework_id, code)
);

-- Requirements (clauses, controls, criteria)
CREATE TABLE framework_requirement (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    framework_id UUID REFERENCES framework(id),
    section_id UUID REFERENCES framework_section(id),
    domain_id UUID REFERENCES framework_domain(id),
    parent_id UUID REFERENCES framework_requirement(id),
    code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    requirement_type VARCHAR(50) NOT NULL, -- clause, control, criteria, safeguard
    requirement_category VARCHAR(50), -- management_system, security_control
    level VARCHAR(50), -- section, family, requirement, sub-requirement
    requirement_text TEXT,
    implementation_guidance TEXT,
    is_mandatory BOOLEAN DEFAULT TRUE,
    sequence INTEGER,
    UNIQUE(framework_id, code)
);

-- Cross-framework mappings
CREATE TABLE framework_requirement_mapping (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_requirement_id UUID REFERENCES framework_requirement(id),
    target_requirement_id UUID REFERENCES framework_requirement(id),
    mapping_type VARCHAR(50), -- equivalent, partial, related
    coverage_percentage INTEGER,
    mapping_notes TEXT,
    UNIQUE(source_requirement_id, target_requirement_id)
);

-- 1.2 System Registry (Global catalog of tools/systems)
CREATE TABLE system_registry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    vendor VARCHAR(255),
    category VARCHAR(100), -- identity_provider, cloud_provider, scm, siem
    subcategory VARCHAR(100),
    capabilities TEXT[],
    integration_types TEXT[], -- saml, oidc, scim, api
    admin_console_url TEXT,
    api_available BOOLEAN DEFAULT FALSE,
    audit_log_available BOOLEAN DEFAULT FALSE,
    config_export_available BOOLEAN DEFAULT FALSE,
    aliases TEXT[], -- Alternative names for matching
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE system_variant (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    system_registry_id UUID REFERENCES system_registry(id),
    variant_name VARCHAR(255),
    edition VARCHAR(100),
    available_features TEXT[],
    limitations TEXT[]
);

-- 1.3 Control Patterns (What "good" looks like)
CREATE TABLE control_pattern (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pattern_name VARCHAR(255),
    pattern_code VARCHAR(100),
    pattern_category VARCHAR(100), -- access_control, change_management, etc.
    description TEXT,
    objective TEXT,
    expected_characteristics JSONB,
    common_gaps JSONB,
    pass_criteria TEXT,
    fail_indicators TEXT[],
    typical_evidence TEXT[],
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE control_pattern_framework_mapping (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_pattern_id UUID REFERENCES control_pattern(id),
    framework_requirement_id UUID REFERENCES framework_requirement(id),
    coverage_strength VARCHAR(50), -- primary, supporting, partial
    UNIQUE(control_pattern_id, framework_requirement_id)
);

-- 1.4 CCM Templates
-- System-specific test procedures
CREATE TABLE system_template (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    system_registry_id UUID REFERENCES system_registry(id),
    system_name VARCHAR(255) NOT NULL,
    template_version VARCHAR(50),
    effective_date DATE,
    access_method VARCHAR(100),
    access_url_pattern TEXT,
    available_evidence_types JSONB,
    testing_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE system_test_procedure (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    system_template_id UUID REFERENCES system_template(id),
    procedure_name VARCHAR(255),
    procedure_code VARCHAR(100),
    supported_objectives TEXT[],
    test_steps JSONB,
    evidence_to_collect JSONB,
    automation_level VARCHAR(50),
    estimated_minutes INTEGER,
    required_access_level VARCHAR(100),
    prerequisites TEXT[],
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Composed CCM templates
CREATE TABLE ccm_template (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_name VARCHAR(255),
    template_code VARCHAR(100),
    system_template_id UUID REFERENCES system_template(id),
    system_test_procedure_id UUID REFERENCES system_test_procedure(id),
    control_pattern_id UUID REFERENCES control_pattern(id),
    applicable_systems TEXT[],
    applicable_scenarios TEXT[],
    test_objective TEXT,
    test_procedure_markdown TEXT,
    test_steps JSONB,
    required_evidence JSONB,
    evidence_collection_guide TEXT,
    pass_criteria TEXT,
    fail_criteria TEXT,
    partial_pass_criteria TEXT,
    default_sample_approach TEXT,
    sample_size_guidance TEXT,
    estimated_hours_min DECIMAL(4,2),
    estimated_hours_max DECIMAL(4,2),
    suggested_frequency VARCHAR(50),
    frequency_rationale TEXT,
    framework_mappings JSONB,
    version VARCHAR(50),
    effective_date DATE,
    supersedes_template_id UUID REFERENCES ccm_template(id),
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE ccm_template_variable (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ccm_template_id UUID REFERENCES ccm_template(id),
    variable_name VARCHAR(100),
    variable_description TEXT,
    variable_type VARCHAR(50),
    default_value TEXT,
    required BOOLEAN DEFAULT TRUE
);

-- PART 2: Tenant Data

-- 2.1 Tenant Core
CREATE TABLE tenant (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    legal_name VARCHAR(255),
    industry VARCHAR(100),
    company_size VARCHAR(50),
    primary_contact_name VARCHAR(255),
    primary_contact_email VARCHAR(255),
    billing_contact_email VARCHAR(255),
    status VARCHAR(50) DEFAULT 'active',
    onboarded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE tenant_framework (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenant(id),
    framework_id UUID REFERENCES framework(id),
    status VARCHAR(50), -- pursuing, certified, lapsed
    certification_date DATE,
    next_audit_date DATE,
    notes TEXT,
    UNIQUE(tenant_id, framework_id)
);

CREATE TABLE tenant_system (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenant(id),
    system_registry_id UUID REFERENCES system_registry(id),
    system_variant_id UUID REFERENCES system_variant(id),
    instance_identifier VARCHAR(255),
    instance_url TEXT,
    environment VARCHAR(50), -- production, staging, all
    purpose TEXT[],
    integrated_with UUID[],
    ccm_access_method VARCHAR(100),
    ccm_access_notes TEXT,
    system_owner VARCHAR(255),
    technical_contact VARCHAR(255),
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2.2 Tenant Controls
CREATE TABLE tenant_control (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenant(id),
    control_ref VARCHAR(100),
    control_name VARCHAR(255),
    control_statement TEXT,
    control_objective TEXT,
    control_type VARCHAR(50), -- preventive, detective, corrective
    control_category VARCHAR(100), -- access_control, change_management, etc.
    implementation_summary TEXT,
    automation_level VARCHAR(50), -- manual, semi-automated, fully_automated
    frequency VARCHAR(50),
    control_owner VARCHAR(255),
    control_operator VARCHAR(255),
    source_type VARCHAR(50), -- soc2_report, manual, vanta_sync
    source_document VARCHAR(255),
    source_control_ref VARCHAR(100),
    implementation_status VARCHAR(50), -- implemented, planned, not_applicable
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE tenant_control_framework_mapping (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_control_id UUID REFERENCES tenant_control(id),
    framework_requirement_id UUID REFERENCES framework_requirement(id),
    coverage_type VARCHAR(50), -- full, partial, compensating
    coverage_percentage INTEGER,
    gap_notes TEXT,
    mapped_by VARCHAR(255),
    mapped_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(tenant_control_id, framework_requirement_id)
);

CREATE TABLE control_implementation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_control_id UUID REFERENCES tenant_control(id),
    tenant_system_id UUID REFERENCES tenant_system(id),
    implementation_role VARCHAR(100), -- primary, supporting, evidence_source
    description TEXT,
    configuration_details JSONB,
    verification_method TEXT,
    verification_steps JSONB,
    evidence_types TEXT[],
    evidence_location TEXT,
    depends_on UUID[],
    dependency_notes TEXT,
    status VARCHAR(50) DEFAULT 'active',
    last_verified_at TIMESTAMPTZ,
    last_verified_by VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- PART 3: SOC 2 Ingestion
CREATE TABLE soc2_report (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenant(id),
    report_title TEXT,
    service_organization VARCHAR(255),
    auditor_firm VARCHAR(255),
    auditor_opinion VARCHAR(100),
    report_type VARCHAR(50), -- type1, type2
    report_date DATE,
    period_start DATE,
    period_end DATE,
    tsc_categories TEXT[],
    system_description TEXT,
    services_provided TEXT[],
    infrastructure_components JSONB,
    file_path TEXT,
    file_hash VARCHAR(64),
    extraction_status VARCHAR(50) DEFAULT 'pending',
    extraction_started_at TIMESTAMPTZ,
    extraction_completed_at TIMESTAMPTZ,
    extraction_errors JSONB,
    reviewed_by VARCHAR(255),
    reviewed_at TIMESTAMPTZ,
    review_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE soc2_extracted_control (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    soc2_report_id UUID REFERENCES soc2_report(id),
    control_ref VARCHAR(100),
    tsc_category VARCHAR(50),
    tsc_criteria VARCHAR(50),
    control_sequence INTEGER,
    control_title VARCHAR(500),
    control_description TEXT NOT NULL,
    test_description TEXT,
    test_result VARCHAR(50),
    exceptions_detail TEXT,
    inferred_frequency VARCHAR(50),
    inferred_control_type VARCHAR(50),
    inferred_automation VARCHAR(50),
    mentioned_systems TEXT[],
    extraction_confidence DECIMAL(3,2),
    extraction_notes TEXT,
    review_status VARCHAR(50) DEFAULT 'pending',
    corrected_by VARCHAR(255),
    correction_notes TEXT,
    tenant_control_id UUID REFERENCES tenant_control(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE soc2_cuec (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    soc2_report_id UUID REFERENCES soc2_report(id),
    cuec_ref VARCHAR(100),
    tsc_criteria VARCHAR(50),
    cuec_description TEXT NOT NULL,
    applicability_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE soc2_subservice_org (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    soc2_report_id UUID REFERENCES soc2_report(id),
    org_name VARCHAR(255),
    org_type VARCHAR(100),
    treatment VARCHAR(50), -- carve_out, inclusive
    services_description TEXT,
    has_soc2 BOOLEAN,
    soc2_report_reference TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE soc2_system_detection (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    soc2_report_id UUID REFERENCES soc2_report(id),
    mentioned_text VARCHAR(255),
    mention_context TEXT,
    mention_source VARCHAR(100),
    system_registry_id UUID REFERENCES system_registry(id),
    match_confidence DECIMAL(3,2),
    match_method VARCHAR(100),
    suggested_category VARCHAR(100),
    suggested_purpose TEXT[],
    review_status VARCHAR(50) DEFAULT 'pending',
    confirmed_by VARCHAR(255),
    tenant_system_id UUID REFERENCES tenant_system(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- PART 4: CCM Configuration & Execution
-- Control-level CCM config
CREATE TABLE ccm_control_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_control_id UUID REFERENCES tenant_control(id) UNIQUE,
    overall_objective TEXT,
    control_context TEXT,
    validation_approach VARCHAR(100),
    in_scope_implementations UUID[],
    out_of_scope_notes TEXT,
    overall_pass_criteria TEXT,
    rollup_logic VARCHAR(100),
    validation_frequency VARCHAR(50),
    total_estimated_hours DECIMAL(4,2),
    control_owner_amomitto VARCHAR(255),
    client_contact VARCHAR(255),
    jira_project_key VARCHAR(50),
    jira_epic_key VARCHAR(50),
    config_status VARCHAR(50) DEFAULT 'draft',
    ccm_active BOOLEAN DEFAULT FALSE,
    activated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Implementation-level CCM config
CREATE TABLE ccm_implementation_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_implementation_id UUID REFERENCES control_implementation(id),
    ccm_template_id UUID REFERENCES ccm_template(id),
    template_customizations JSONB,
    soc2_extracted_control_id UUID REFERENCES soc2_extracted_control(id),
    auditor_test_description TEXT,
    alignment_to_auditor TEXT,
    test_objective TEXT,
    test_procedure_summary TEXT,
    test_procedure_detail TEXT,
    test_steps JSONB,
    required_evidence JSONB,
    evidence_collection_guide TEXT,
    pass_criteria TEXT,
    fail_indicators TEXT[],
    partial_pass_acceptable BOOLEAN DEFAULT FALSE,
    partial_pass_criteria TEXT,
    requires_sampling BOOLEAN DEFAULT FALSE,
    sampling_methodology TEXT,
    sample_size_formula TEXT,
    population_source TEXT,
    validation_frequency VARCHAR(50),
    first_validation_due DATE,
    estimated_hours DECIMAL(4,2),
    default_assignee VARCHAR(255),
    required_skill_level VARCHAR(50),
    config_status VARCHAR(50) DEFAULT 'draft',
    last_reviewed_at TIMESTAMPTZ,
    reviewed_by VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- CCM Validation (control level)
CREATE TABLE ccm_validation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ccm_control_config_id UUID REFERENCES ccm_control_config(id),
    tenant_control_id UUID REFERENCES tenant_control(id),
    period_start DATE,
    period_end DATE,
    validation_date DATE,
    overall_result VARCHAR(50), -- pass, fail, partial
    result_summary TEXT,
    objective_section TEXT,
    approach_section TEXT,
    outcome_section TEXT,
    exceptions_noted TEXT,
    recommendations TEXT,
    executed_by VARCHAR(255),
    executed_at TIMESTAMPTZ,
    total_hours DECIMAL(4,2),
    jira_ticket_key VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Implementation validation (child records)
CREATE TABLE ccm_implementation_validation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ccm_validation_id UUID REFERENCES ccm_validation(id),
    control_implementation_id UUID REFERENCES control_implementation(id),
    ccm_implementation_config_id UUID REFERENCES ccm_implementation_config(id),
    result VARCHAR(50),
    test_performed TEXT,
    findings TEXT,
    evidence_refs JSONB,
    exceptions TEXT,
    exception_severity VARCHAR(50),
    hours_spent DECIMAL(4,2),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Evidence storage
CREATE TABLE evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenant(id),
    ccm_implementation_validation_id UUID REFERENCES ccm_implementation_validation(id),
    evidence_type VARCHAR(100),
    title VARCHAR(255),
    description TEXT,
    file_path TEXT,
    file_name VARCHAR(255),
    file_size_bytes BIGINT,
    mime_type VARCHAR(100),
    file_hash VARCHAR(64),
    collected_at TIMESTAMPTZ,
    collected_by VARCHAR(255),
    valid_from DATE,
    valid_until DATE,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tasks for manual config work
CREATE TABLE ccm_config_task (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ccm_implementation_config_id UUID REFERENCES ccm_implementation_config(id),
    task_type VARCHAR(100),
    description TEXT,
    system_name VARCHAR(255),
    control_ref VARCHAR(100),
    auditor_test_reference TEXT,
    assigned_to VARCHAR(255),
    priority VARCHAR(50),
    due_date DATE,
    status VARCHAR(50) DEFAULT 'pending',
    completed_at TIMESTAMPTZ,
    completed_by VARCHAR(255),
    created_template_id UUID REFERENCES ccm_template(id),
    jira_ticket_key VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- PART 5: Functions

-- 5.1 SOC 2 Commit Function
CREATE OR REPLACE FUNCTION commit_soc2_extraction(
    p_soc2_report_id UUID,
    p_committed_by VARCHAR(255)
) RETURNS JSONB AS $$
DECLARE
    v_tenant_id UUID;
    v_report RECORD;
    v_control RECORD;
    v_system RECORD;
    v_new_control_id UUID;
    v_new_system_id UUID;
    v_results JSONB := '{"controls_created": 0, "systems_created": 0, "mappings_created": 0}';
BEGIN
    SELECT r.*, r.tenant_id INTO v_report
    FROM soc2_report r WHERE r.id = p_soc2_report_id;
    
    v_tenant_id := v_report.tenant_id;
    
    -- Create tenant_system for detected systems
    FOR v_system IN
        SELECT sd.*, sr.name as system_name, sr.category
        FROM soc2_system_detection sd
        JOIN system_registry sr ON sr.id = sd.system_registry_id
        WHERE sd.soc2_report_id = p_soc2_report_id
          AND sd.review_status = 'approved'
          AND sd.tenant_system_id IS NULL
    LOOP
        SELECT id INTO v_new_system_id
        FROM tenant_system
        WHERE tenant_id = v_tenant_id AND system_registry_id = v_system.system_registry_id;
        
        IF v_new_system_id IS NULL THEN
            INSERT INTO tenant_system (tenant_id, system_registry_id, purpose, status)
            VALUES (v_tenant_id, v_system.system_registry_id, v_system.suggested_purpose, 'active')
            RETURNING id INTO v_new_system_id;
            
            v_results := jsonb_set(v_results, '{systems_created}', 
                to_jsonb((v_results->>'systems_created')::int + 1));
        END IF;
        
        UPDATE soc2_system_detection SET tenant_system_id = v_new_system_id WHERE id = v_system.id;
    END LOOP;
    
    -- Create tenant_control for each extracted control
    FOR v_control IN
        SELECT * FROM soc2_extracted_control
        WHERE soc2_report_id = p_soc2_report_id
          AND review_status IN ('approved', 'corrected')
          AND tenant_control_id IS NULL
    LOOP
        INSERT INTO tenant_control (
            tenant_id, control_ref, control_name, control_statement,
            control_type, automation_level, frequency,
            source_type, source_document, source_control_ref,
            implementation_status, status
        ) VALUES (
            v_tenant_id, v_control.control_ref,
            COALESCE(v_control.control_title, LEFT(v_control.control_description, 100)),
            v_control.control_description, v_control.inferred_control_type,
            v_control.inferred_automation, v_control.inferred_frequency,
            'soc2_report', v_report.report_title, v_control.control_ref,
            'implemented', 'active'
        ) RETURNING id INTO v_new_control_id;
        
        UPDATE soc2_extracted_control SET tenant_control_id = v_new_control_id WHERE id = v_control.id;
        
        -- Map to SOC 2 framework requirement
        INSERT INTO tenant_control_framework_mapping (
            tenant_control_id, framework_requirement_id, coverage_type, mapped_by, mapped_at
        )
        SELECT v_new_control_id, fr.id, 'full', p_committed_by, NOW()
        FROM framework_requirement fr
        JOIN framework f ON f.id = fr.framework_id
        WHERE f.code = 'SOC2' AND fr.code = v_control.tsc_criteria;
        
        v_results := jsonb_set(v_results, '{mappings_created}', 
            to_jsonb((v_results->>'mappings_created')::int + 1));
        
        -- Create control_implementation for mentioned systems
        IF v_control.mentioned_systems IS NOT NULL THEN
            INSERT INTO control_implementation (
                tenant_control_id, tenant_system_id, implementation_role, description, status
            )
            SELECT v_new_control_id, ts.id, 'primary',
                   'Mentioned in SOC 2 control: ' || v_control.control_ref, 'active'
            FROM tenant_system ts
            JOIN system_registry sr ON sr.id = ts.system_registry_id
            WHERE ts.tenant_id = v_tenant_id AND sr.name = ANY(v_control.mentioned_systems);
        END IF;
        
        v_results := jsonb_set(v_results, '{controls_created}', 
            to_jsonb((v_results->>'controls_created')::int + 1));
    END LOOP;
    
    UPDATE soc2_report SET extraction_status = 'committed',
        reviewed_by = p_committed_by, reviewed_at = NOW()
    WHERE id = p_soc2_report_id;
    
    RETURN v_results;
END;
$$ LANGUAGE plpgsql;

-- 5.2 CCM Setup Function
CREATE OR REPLACE FUNCTION setup_ccm_from_soc2(
    p_soc2_report_id UUID,
    p_default_assignee VARCHAR(255),
    p_jira_project_key VARCHAR(50)
) RETURNS JSONB AS $$
DECLARE
    v_tenant_id UUID;
    v_control RECORD;
    v_impl RECORD;
    v_template RECORD;
    v_control_config_id UUID;
    v_results JSONB := '{"control_configs": 0, "impl_configs": 0, "templates_matched": 0, "needs_manual": 0}';
BEGIN
    SELECT tenant_id INTO v_tenant_id FROM soc2_report WHERE id = p_soc2_report_id;
    
    FOR v_control IN
        SELECT tc.*, sec.id as soc2_control_id, sec.test_description as auditor_test
        FROM tenant_control tc
        JOIN soc2_extracted_control sec ON sec.tenant_control_id = tc.id
        WHERE sec.soc2_report_id = p_soc2_report_id
    LOOP
        INSERT INTO ccm_control_config (
            tenant_control_id, overall_objective, validation_approach,
            overall_pass_criteria, rollup_logic, validation_frequency,
            control_owner_amomitto, jira_project_key, config_status
        ) VALUES (
            v_control.id,
            format('Validate control %s operates effectively', v_control.control_ref),
            'all_implementations', 'All implementations must pass', 'all_must_pass',
            COALESCE(v_control.frequency, 'quarterly'),
            p_default_assignee, p_jira_project_key, 'draft'
        ) RETURNING id INTO v_control_config_id;
        
        v_results := jsonb_set(v_results, '{control_configs}', 
            to_jsonb((v_results->>'control_configs')::int + 1));
        
        FOR v_impl IN
            SELECT ci.*, sr.name as system_name
            FROM control_implementation ci
            JOIN tenant_system ts ON ts.id = ci.tenant_system_id
            JOIN system_registry sr ON sr.id = ts.system_registry_id
            WHERE ci.tenant_control_id = v_control.id
        LOOP
            SELECT ct.* INTO v_template
            FROM ccm_template ct
            JOIN system_template st ON st.id = ct.system_template_id
            WHERE st.system_name = v_impl.system_name AND ct.status = 'active'
            ORDER BY ct.effective_date DESC LIMIT 1;
            
            INSERT INTO ccm_implementation_config (
                control_implementation_id, ccm_template_id,
                soc2_extracted_control_id, auditor_test_description,
                test_objective, test_procedure_detail, required_evidence,
                pass_criteria, validation_frequency, estimated_hours,
                default_assignee, config_status
            ) VALUES (
                v_impl.id, v_template.id, v_control.soc2_control_id,
                v_control.auditor_test,
                COALESCE(v_template.test_objective, 
                    format('Validate %s implementation', v_impl.system_name)),
                COALESCE(v_template.test_procedure_markdown,
                    format('MANUAL CONFIG NEEDED for %s', v_impl.system_name)),
                COALESCE(v_template.required_evidence, '[]'::jsonb),
                COALESCE(v_template.pass_criteria, 'Control operates as described'),
                COALESCE(v_control.frequency, 'quarterly'),
                COALESCE(v_template.estimated_hours_min, 1.0),
                p_default_assignee,
                CASE WHEN v_template.id IS NOT NULL THEN 'draft' ELSE 'needs_config' END
            );
            
            v_results := jsonb_set(v_results, '{impl_configs}', 
                to_jsonb((v_results->>'impl_configs')::int + 1));
            
            IF v_template.id IS NOT NULL THEN
                v_results := jsonb_set(v_results, '{templates_matched}', 
                    to_jsonb((v_results->>'templates_matched')::int + 1));
            ELSE
                v_results := jsonb_set(v_results, '{needs_manual}', 
                    to_jsonb((v_results->>'needs_manual')::int + 1));
            END IF;
        END LOOP;
    END LOOP;
    
    RETURN v_results;
END;
$$ LANGUAGE plpgsql;

-- 5.3 Framework Gap Analysis
CREATE OR REPLACE FUNCTION analyze_framework_gap(
    p_tenant_id UUID,
    p_framework_code VARCHAR(50)
) RETURNS TABLE (
    requirement_code VARCHAR(100),
    requirement_name VARCHAR(255),
    coverage_status VARCHAR(50),
    covering_controls TEXT[],
    coverage_percentage INTEGER,
    gap_notes TEXT
) AS $$
BEGIN
    RETURN QUERY
    WITH existing_mappings AS (
        SELECT tcfm.framework_requirement_id,
               array_agg(tc.control_ref) as covering_controls,
               MAX(CASE tcfm.coverage_type WHEN 'full' THEN 100 WHEN 'partial' THEN 50 ELSE 25 END) as best_coverage
        FROM tenant_control_framework_mapping tcfm
        JOIN tenant_control tc ON tc.id = tcfm.tenant_control_id
        WHERE tc.tenant_id = p_tenant_id
        GROUP BY tcfm.framework_requirement_id
    )
    SELECT fr.code, fr.name,
           CASE WHEN em.framework_requirement_id IS NOT NULL THEN 'covered' ELSE 'gap' END,
           COALESCE(em.covering_controls, '{}'::TEXT[]),
           COALESCE(em.best_coverage, 0),
           CASE WHEN em.framework_requirement_id IS NOT NULL THEN 'Already mapped' ELSE 'New control needed' END
    FROM framework_requirement fr
    JOIN framework f ON f.id = fr.framework_id
    LEFT JOIN existing_mappings em ON em.framework_requirement_id = fr.id
    WHERE f.code = p_framework_code AND fr.requirement_type = 'control'
    ORDER BY fr.code;
END;
$$ LANGUAGE plpgsql;

-- PART 6: Seed Data

-- 6.1 Common Systems
INSERT INTO system_registry (name, vendor, category, subcategory, capabilities, aliases) VALUES
('Okta', 'Okta, Inc.', 'identity_provider', 'workforce_identity', 
 ARRAY['sso', 'mfa', 'provisioning', 'lifecycle'], ARRAY['Okta Workforce Identity Cloud']),
('AWS', 'Amazon Web Services', 'cloud_provider', 'iaas', 
 ARRAY['compute', 'storage', 'networking', 'iam'], ARRAY['Amazon Web Services', 'Amazon AWS']),
('GitHub', 'Microsoft', 'scm', 'source_control', 
 ARRAY['git', 'ci_cd', 'code_review', 'security_scanning'], ARRAY['GitHub Enterprise']),
('Jira', 'Atlassian', 'project_management', 'issue_tracking',
 ARRAY['ticketing', 'workflows', 'reporting'], ARRAY['Jira Software', 'Jira Cloud']),
('Datadog', 'Datadog, Inc.', 'monitoring', 'observability',
 ARRAY['apm', 'logs', 'metrics', 'security'], ARRAY[]::TEXT[]),
('Vanta', 'Vanta, Inc.', 'grc', 'compliance_automation',
 ARRAY['evidence_collection', 'policy_management', 'risk_assessment'], ARRAY[]::TEXT[]),
('Slack', 'Salesforce', 'communication', 'messaging',
 ARRAY['messaging', 'channels', 'integrations'], ARRAY['Slack Enterprise Grid']),
('Google Workspace', 'Google', 'productivity', 'collaboration',
 ARRAY['email', 'documents', 'calendar', 'drive'], ARRAY['G Suite', 'Google Cloud Identity']);

-- 6.2 Control Patterns
INSERT INTO control_pattern (pattern_name, pattern_code, pattern_category, objective, pass_criteria) VALUES
('Access Control Enforcement', 'PAT-AC-001', 'access_control', 
 'Ensure access to systems requires authentication and authorization',
 'All production systems require authentication; access follows least privilege'),
('MFA Enforcement', 'PAT-AC-002', 'access_control',
 'Ensure multi-factor authentication is required for sensitive access',
 'MFA enforced for all users accessing production systems'),
('Access Review', 'PAT-AC-003', 'access_control',
 'Ensure access rights are periodically reviewed and validated',
 'Access reviews completed within defined frequency; terminated access removed'),
('Change Management', 'PAT-CM-001', 'change_management',
 'Ensure changes follow documented approval and testing process',
 'All production changes have documented approval and testing'),
('Incident Response', 'PAT-IR-001', 'incident_response',
 'Ensure security incidents are detected, responded to, and resolved',
 'Incidents logged, triaged, and resolved per documented procedures'),
('Backup and Recovery', 'PAT-BC-001', 'business_continuity',
 'Ensure data is backed up and recoverable',
 'Backups completed per schedule; recovery tested annually'),
('Vulnerability Management', 'PAT-VM-001', 'vulnerability_management',
 'Ensure vulnerabilities are identified and remediated',
 'Scans performed regularly; critical vulnerabilities remediated in SLA'),
('Security Awareness', 'PAT-HR-001', 'human_resources',
 'Ensure personnel receive security training',
 'All employees complete security training annually');

-- PART 7: Indexes
-- Performance indexes
CREATE INDEX idx_tenant_control_tenant ON tenant_control(tenant_id);
CREATE INDEX idx_tenant_control_ref ON tenant_control(tenant_id, control_ref);
CREATE INDEX idx_control_impl_control ON control_implementation(tenant_control_id);
CREATE INDEX idx_control_impl_system ON control_implementation(tenant_system_id);
CREATE INDEX idx_soc2_control_report ON soc2_extracted_control(soc2_report_id);
CREATE INDEX idx_ccm_control_config_tenant ON ccm_control_config(tenant_control_id);
CREATE INDEX idx_ccm_impl_config_impl ON ccm_implementation_config(control_implementation_id);
CREATE INDEX idx_ccm_validation_control ON ccm_validation(ccm_control_config_id);
CREATE INDEX idx_framework_req_framework ON framework_requirement(framework_id);
CREATE INDEX idx_framework_req_code ON framework_requirement(framework_id, code);
