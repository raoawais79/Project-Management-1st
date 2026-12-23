import type {
  PiCustomField,
  PiProjectCategory,
  PiRequirementGroup,
  PiRiskCategory,
} from '../types/projectIntelligence.ts';

export const PI_CATEGORIES: PiProjectCategory[] = [
  'Construction',
  'Infrastructure',
  'Real Estate',
  'Software Development',
  'Information Technology',
  'Manufacturing',
  'Renewable Energy',
  'Engineering',
  'Commercial Projects',
  'Business Development',
  'Research and Development',
  'Customized Projects',
];

export const PI_CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
  { code: 'PKR', symbol: '₨', label: 'Pakistani Rupee (PKR)' },
  { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham (AED)' },
  { code: 'SAR', symbol: '﷼', label: 'Saudi Riyal (SAR)' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR)' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar (CAD)' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar (AUD)' },
];

export function currencySymbolFor(code: string): string {
  return PI_CURRENCIES.find((c) => c.code === code)?.symbol || `${code} `;
}

export const PI_REQUIREMENT_GROUPS: Array<{ key: PiRequirementGroup; label: string }> = [
  { key: 'materials', label: 'Materials' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'machinery', label: 'Machinery' },
  { key: 'technology', label: 'Technology' },
  { key: 'software', label: 'Software' },
  { key: 'hardware', label: 'Hardware' },
  { key: 'employees', label: 'Employees' },
  { key: 'professional_services', label: 'Professional Services' },
  { key: 'contractors', label: 'Contractors' },
  { key: 'labor', label: 'Labor' },
  { key: 'transportation', label: 'Transportation' },
  { key: 'utilities', label: 'Utilities' },
  { key: 'licenses', label: 'Licenses' },
  { key: 'permissions', label: 'Permissions' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'operational', label: 'Operational' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'contingency', label: 'Contingency' },
];

export const PI_RISK_CATEGORIES: PiRiskCategory[] = [
  'Financial',
  'Technical',
  'Operational',
  'Environmental',
  'Weather',
  'Workforce',
  'Legal',
  'Regulatory',
  'Supply Chain',
  'Market',
  'Safety',
  'Security',
];

export const PI_PROVENANCE_META: Record<
  string,
  { label: string; short: string; className: string }
> = {
  verified_external: {
    label: 'Verified External Data',
    short: 'Verified',
    className: 'bg-emerald-500/15 text-emerald-800 border-emerald-500/35 dark:text-emerald-200',
  },
  historical_data: {
    label: 'Historical Data',
    short: 'Historical',
    className: 'bg-blue-500/15 text-blue-800 border-blue-500/35 dark:text-blue-200',
  },
  estimated_market: {
    label: 'Estimated Market Data',
    short: 'Est. Market',
    className: 'bg-amber-500/18 text-amber-800 border-amber-500/35 dark:text-amber-200',
  },
  ai_prediction: {
    label: 'AI Prediction',
    short: 'AI Est.',
    className: 'bg-indigo-500/15 text-indigo-800 border-indigo-500/35 dark:text-indigo-200',
  },
  user_entered: {
    label: 'User-Entered Data',
    short: 'User Input',
    className: 'bg-slate-500/15 text-slate-800 border-slate-500/35 dark:text-slate-200',
  },
};

export function getDynamicFieldsForCategory(category: PiProjectCategory): PiCustomField[] {
  const mk = (id: string, label: string, unit = '', required = false, rationale = ''): PiCustomField => ({
    id,
    label,
    value: '',
    unit,
    required,
    source: 'category_default',
    rationale,
  });

  switch (category) {
    case 'Construction':
    case 'Real Estate':
      return [
        mk('land_area', 'Land Area', 'sq ft / sq m', true, 'Required for excavation, zoning setback, and site mobilization costs.'),
        mk('covered_area', 'Covered Area', 'sq ft / sq m', true, 'Primary driver for structural steel, concrete, finishing, and MEP quantities.'),
        mk('floors', 'Number of Floors', 'floors', true, 'Determines vertical load, scaffolding, lift/elevator, and crane requirements.'),
        mk('building_type', 'Building Type', '', true, 'Commercial, residential, industrial, or mixed-use codes change unit costs.'),
        mk('foundation_type', 'Foundation Type', '', false, 'Isolated footing, raft, or piling depends on soil bearing capacity.'),
        mk('construction_method', 'Construction Method', '', false, 'RCC frame, steel frame, precast, or modular impacts timeline & labor.'),
        mk('structural_specs', 'Structural Specifications', '', false, 'Grade of concrete, rebar spec, and seismic zone compliance.'),
        mk('material_specs', 'Material Finish Standard', '', false, 'Standard, mid-tier, or premium finishes drive material budget variance.'),
      ];
    case 'Infrastructure':
    case 'Engineering':
      return [
        mk('corridor_length', 'Route / Footprint Size', 'km / sq m', true, 'Sets earthwork, piping, cabling, and surveying quantities.'),
        mk('design_capacity', 'Design Load / Throughput Capacity', '', true, 'Defines structural sizing, pumps, switchgear, or bridge load class.'),
        mk('terrain_type', 'Terrain & Soil Profile', '', false, 'Flat, mountainous, wetland, or urban corridor affects machinery selection.'),
        mk('utility_relocations', 'Existing Utility Relocations', '', false, 'Power, water, telecom, or gas diversions require municipal permits.'),
        mk('compliance_codes', 'Engineering Standards & Codes', '', true, 'ISO, ASTM, AASHTO, or national design codes govern QA tests.'),
        mk('environmental_clearance', 'Environmental Clearance Needed', '', false, 'EIA/EPA approvals can drive critical path lead times.'),
      ];
    case 'Software Development':
    case 'Information Technology':
      return [
        mk('app_type', 'Application Type', '', true, 'Web SaaS, mobile app, enterprise ERP, API platform, or embedded system.'),
        mk('software_reqs', 'Core Software Requirements', '', true, 'Functional modules, workflows, reporting, and compliance needs.'),
        mk('hardware_reqs', 'Hardware / Device Requirements', '', false, 'Workstations, servers, IoT sensors, or test device matrix.'),
        mk('tech_stack', 'Programming Technologies & Stack', '', true, 'Languages, frameworks, databases, and AI/ML runtime choices.'),
        mk('expected_users', 'Target Active Users & Peak Load', 'users', true, 'Drives hosting tier, database scaling, and performance testing.'),
        mk('hosting_model', 'Hosting & Cloud Region', '', true, 'Cloud, hybrid, or on-prem region affects recurring infra & residency.'),
        mk('security_reqs', 'Security & Compliance Standards', '', true, 'SOC2, GDPR, HIPAA, ISO 27001, SSO/RBAC, and penetration testing.'),
        mk('integrations', 'Third-Party Integration Requirements', '', false, 'ERP, payments, CRM, OAuth, or legacy data migrations.'),
      ];
    case 'Renewable Energy':
      return [
        mk('energy_capacity', 'Energy Capacity', 'kW / MW', true, 'Primary sizing factor for panels/turbines, inverters, and grid tie-in.'),
        mk('installation_area', 'Installation Area', 'acres / sq m', true, 'Determines land lease, racking, fencing, and mounting civil work.'),
        mk('equipment_spec', 'Primary Generation Equipment', '', true, 'Monocrystalline PV, wind turbine class, or hydro turbine spec.'),
        mk('expected_yield', 'Expected Annual Energy Production', 'MWh / year', true, 'Drives PPA revenue, NPV, IRR, and payback period.'),
        mk('grid_connectivity', 'Grid Connectivity & Substation Distance', 'km / kV', true, 'Interconnection lines, transformers, and utility approval fees.'),
        mk('storage_reqs', 'Battery Storage Requirements', 'kWh / MWh', false, 'BESS capacity for peak shaving, backup, or off-grid operation.'),
      ];
    case 'Manufacturing':
      return [
        mk('production_capacity', 'Target Production Capacity', 'units / month', true, 'Sizes machinery lines, shifts, and raw material buffer.'),
        mk('factory_area', 'Facility Floor Area', 'sq ft / sq m', true, 'Covers production bays, warehousing, QA lab, and loading docks.'),
        mk('automation_level', 'Automation Level', '', false, 'Manual, semi-automated, or CNC/robotic line changes capex vs. labor.'),
        mk('raw_materials', 'Primary Raw Materials & Feedstock', '', true, 'Sets procurement lead times, import duties, and unit BOM cost.'),
        mk('quality_standards', 'Quality & Safety Certifications', '', true, 'ISO 9001, CE, FDA, or workplace EHS compliance requirements.'),
        mk('power_water_load', 'Utility Load (Power / Water / Gas)', '', false, 'Determines transformer, compressor, and wastewater needs.'),
      ];
    case 'Commercial Projects':
    case 'Business Development':
      return [
        mk('target_market', 'Target Market & Geography', '', true, 'Defines demand volume, pricing ceiling, and marketing spend.'),
        mk('revenue_model', 'Revenue & Pricing Model', '', true, 'Subscription, retail margin, franchise, B2B contract, or service fees.'),
        mk('facility_size', 'Facility / Store / Office Size', 'sq ft / seats', false, 'Drives lease, fit-out, furnishing, and utility operating costs.'),
        mk('sales_volume', 'Expected Monthly Customer Volume', '', true, 'Feeds break-even and revenue sensitivity modeling.'),
        mk('licensing_reqs', 'Trade Licenses & Regulatory Permits', '', false, 'Municipal, sector, food, or import/export approvals.'),
      ];
    case 'Research and Development':
      return [
        mk('research_objective', 'Core Research Hypothesis / TRL Stage', '', true, 'Establishes lab instrumentation, trials, and IP protection scope.'),
        mk('lab_equipment', 'Specialized Lab Equipment', '', true, 'Testing rigs, compute clusters, or analytical instruments.'),
        mk('regulatory_approvals', 'Ethics / Safety / Patent Clearances', '', false, 'IRB, biosafety, or patent filing timelines and fees.'),
        mk('pilot_scale', 'Pilot / Prototype Batch Size', 'units', false, 'Scales trial consumables and external verification testing.'),
      ];
    default:
      return [
        mk('custom_scope_driver', 'Primary Project Scale Driver', '', true, 'Quantifies core workload, volume, or footprint.'),
        mk('custom_delivery_model', 'Delivery & Execution Model', '', false, 'In-house, turnkey contractor, or hybrid team.'),
        mk('custom_regulatory', 'Key Standards or Permits', '', false, 'Identifies mandatory approvals before launch.'),
      ];
  }
}

export function formatPiCurrency(amount: number | null | undefined, currencyCode: string): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  const sym = currencySymbolFor(currencyCode);
  const abs = Math.abs(amount);
  const locale = currencyCode.toUpperCase() === 'PKR' || currencyCode.toUpperCase() === 'INR' ? 'en-PK' : 'en-US';
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: abs >= 1000 ? 0 : 2,
  });
  return amount < 0 ? `-${sym}${formatted}` : `${sym}${formatted}`;
}

export function formatSouthAsianUnit(amount: number | null | undefined, currencyCode: string): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  const isPkrLike = ['PKR', 'INR'].includes(currencyCode.toUpperCase());
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const sym = currencySymbolFor(currencyCode);
  if (!isPkrLike) return formatPiCurrency(amount, currencyCode);
  if (abs >= 10_000_000) return `${sign}${sym}${(abs / 10_000_000).toFixed(2)} Cr`;
  if (abs >= 100_000) return `${sign}${sym}${(abs / 100_000).toFixed(2)} Lakh`;
  return formatPiCurrency(amount, currencyCode);
}

export function offerUnitMultiplier(unit: 'rupees' | 'thousands' | 'lakhs' | 'crores'): number {
  if (unit === 'thousands') return 1_000;
  if (unit === 'lakhs') return 100_000;
  if (unit === 'crores') return 10_000_000;
  return 1;
}
