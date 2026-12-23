import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PiComputedBundle, PiProjectAnalysis } from '../src/types/projectIntelligence.ts';
import { formatPiCurrency } from '../src/utils/piCatalog.ts';
import { neutralizeFormulaCell, sanitizeFilename } from './exportService.ts';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function exportCharterToPdf(
  analysis: PiProjectAnalysis,
  bundle: PiComputedBundle
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const charter = analysis.charter;
  if (!charter) throw new Error('Generate the Project Charter before exporting.');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const curr = bundle.financials.currency;

  // Header
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(charter.projectTitle.slice(0, 70), 40, 38);
  doc.setFontSize(10);
  doc.text(
    `Folio Harbor — AI Project Intelligence Charter  |  Version v${analysis.currentVersion}  |  Status: ${analysis.status.replace('_', ' ').toUpperCase()}`,
    40,
    58
  );
  doc.text(`Generated: ${charter.generatedAt.slice(0, 10)}  |  Currency: ${curr}`, 40, 72);

  let y = 108;
  const addSection = (title: string, body: string) => {
    if (y > 740) {
      doc.addPage();
      y = 48;
    }
    doc.setTextColor(30, 58, 138);
    doc.setFontSize(11);
    doc.text(title, 40, y);
    y += 14;
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(body || '—', pageWidth - 80) as string[];
    doc.text(lines, 40, y);
    y += lines.length * 12 + 10;
  };

  addSection('1. Background & Business Justification', `${charter.background}\n\n${charter.businessJustification}`);
  addSection('2. Objectives', charter.objectives.map((o, i) => `${i + 1}. ${o}`).join('\n'));
  addSection('3. Scope & Deliverables', `${charter.scope}\n\nDeliverables:\n${charter.deliverables.map((d) => `• ${d}`).join('\n')}`);
  addSection('4. Financial Feasibility Summary', charter.financialFeasibilitySummary);
  addSection('5. Timeline & Resources', `${charter.timelineSummary}\n${charter.resourcesSummary}`);

  // Key Milestones Table
  autoTable(doc, {
    startY: Math.min(y, 700),
    head: [['Milestone', 'Target Date', 'Phase']],
    body: charter.milestones.map((m) => [m.name, m.date, m.phase]),
    margin: { left: 40, right: 40 },
    headStyles: { fillColor: [30, 64, 175], fontSize: 9 },
    bodyStyles: { fontSize: 8.5 },
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 20;

  // Risk Register Summary Table
  autoTable(doc, {
    startY: y,
    head: [['Code', 'Risk', 'Priority', 'Mitigation']],
    body: charter.riskRegisterSummary.map((r) => [r.code, r.title, r.priority, r.mitigation]),
    margin: { left: 40, right: 40 },
    headStyles: { fillColor: [185, 28, 28], fontSize: 9 },
    bodyStyles: { fontSize: 8 },
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 20;

  addSection('6. Quality, Assumptions & Constraints', `Quality:\n${charter.qualityRequirements.map((q) => `• ${q}`).join('\n')}\n\nAssumptions:\n${charter.assumptions.map((a) => `• ${a}`).join('\n')}\n\nConstraints:\n${charter.constraints.map((c) => `• ${c}`).join('\n')}`);
  addSection('7. Success Criteria & Approval Requirements', `Success Criteria:\n${charter.successCriteria.map((s) => `• ${s}`).join('\n')}\n\nApproval:\n${charter.approvalRequirements.map((a) => `• ${a}`).join('\n')}`);

  if (charter.missingInformationWarnings.length > 0) {
    addSection('8. Missing Information & Data Warnings', charter.missingInformationWarnings.map((w) => `• ${w}`).join('\n'));
  }

  // Client Offer Feasibility & Construction Impact Summary
  const ofr = bundle.offerFeasibility;
  const ci = bundle.constructionImpact;
  addSection(
    '9. Client Offer Feasibility Summary',
    [
      `Revenue State: ${ofr.revenueState.replace('_', ' ')} | Verdict: ${ofr.status}`,
      `Client Offered Price: ${ofr.clientOfferedPrice !== null ? formatPiCurrency(ofr.clientOfferedPrice, curr) : 'Not Entered'}`,
      `Total Expected Delivery Cost: ${formatPiCurrency(ofr.totalExpectedDeliveryCost, curr)} (Base ${formatPiCurrency(ofr.baseEstimatedCost, curr)}, Weather/Ramadan/Hol. ${formatPiCurrency(ofr.weatherRamadanHolidayCost, curr)}, Risk ${formatPiCurrency(ofr.riskExposureCost, curr)})`,
      `Expected Profit / Loss: ${ofr.expectedProfit !== null ? formatPiCurrency(ofr.expectedProfit, curr) : 'Awaiting Offer'} | Margin: ${ofr.profitMarginPct !== null ? `${ofr.profitMarginPct}%` : '—'} | RoC: ${ofr.returnOnCostPct !== null ? `${ofr.returnOnCostPct}%` : '—'}`,
      `Break-Even Price: ${formatPiCurrency(ofr.breakEvenPrice, curr)} | Min. Acceptable Price: ${formatPiCurrency(ofr.minimumAcceptablePrice, curr)}`,
      ofr.statusReason,
    ].join('\n')
  );
  addSection(
    '10. Weather, Ramadan & Holiday Construction Impact',
    [
      `Location: ${ci.locationLabel} (${ci.projectStartDate} to ${ci.baselineEndDate}; Revised End: ${ci.revisedEndDate})`,
      `Delays (Deduplicated): Baseline ${ci.baselineDurationDays}d | Weather ${ci.weatherOnlyDelayDays}d | Ramadan ${ci.ramadanOnlyDelayDays}d | Holidays ${ci.holidayOnlyDelayDays}d | Overlap Saved ${ci.overlapDaysSaved}d | Combined +${ci.combinedDelayDays}d`,
      `Productive Hours: ${ci.availableProductiveHours} / ${ci.baselineProductiveHours} hrs | Additional Cost: ${formatPiCurrency(ci.totalAdditionalCost, curr)}`,
      ci.ramadanWindowLabel ? `Ramadan Window: ${ci.ramadanWindowLabel}` : 'Ramadan Window: None in range / disabled',
      `Data Basis: ${ci.sourceSummary}`,
    ].join('\n')
  );

  const out = Buffer.from(doc.output('arraybuffer'));
  return {
    buffer: out,
    contentType: 'application/pdf',
    filename: sanitizeFilename(`${charter.projectTitle}_charter_v${analysis.currentVersion}`, 'pdf'),
  };
}

export async function exportCharterToExcel(
  analysis: PiProjectAnalysis,
  bundle: PiComputedBundle
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Folio Harbor — AI Project Intelligence';
  wb.created = new Date();
  const curr = bundle.financials.currency;

  // Sheet 1: Charter & Executive Summary
  const s1 = wb.addWorksheet('Executive Charter');
  s1.columns = [
    { header: 'Section', key: 'section', width: 28 },
    { header: 'Details', key: 'details', width: 72 },
  ];
  const ch = analysis.charter;
  const rows1: Array<[string, string | number]> = [
    ['Project Title', ch?.projectTitle || analysis.basicInfo.projectName],
    ['Category', analysis.basicInfo.category],
    ['Status', analysis.status],
    ['Version', `v${analysis.currentVersion}`],
    ['Owner / PM', analysis.basicInfo.owner],
    ['Client', analysis.basicInfo.client],
    ['Location', [analysis.basicInfo.city, analysis.basicInfo.provinceState, analysis.basicInfo.country].filter(Boolean).join(', ')],
    ['Currency', curr],
    ['Total Project Cost', formatPiCurrency(bundle.financials.totalProjectCost, curr)],
    ['Expected Revenue / Benefit', formatPiCurrency(bundle.financials.expectedRevenueOrBenefit, curr)],
    ['Net Profit', formatPiCurrency(bundle.financials.netProfit, curr)],
    ['ROI (%)', bundle.financials.roiPct ?? 'N/A'],
    ['NPV', formatPiCurrency(bundle.financials.npv, curr)],
    ['IRR (%)', bundle.financials.irrPct ?? 'N/A'],
    ['Break-Even Revenue', formatPiCurrency(bundle.financials.breakEvenRevenue, curr)],
    ['Payback Period (yrs)', bundle.financials.paybackPeriodYears ?? 'N/A'],
    ['Timeline', `${bundle.schedule.projectStartDate} to ${bundle.schedule.projectEndDate} (${bundle.schedule.totalDurationDays} days)`],
    ['Business Justification', ch?.businessJustification || ''],
    ['Scope', ch?.scope || analysis.basicInfo.scope],
  ];
  rows1.forEach(([sec, det]) => s1.addRow({ section: neutralizeFormulaCell(sec), details: neutralizeFormulaCell(det) }));

  // Sheet 2: Requirements & BoQ
  const s2 = wb.addWorksheet('Requirements & BoQ');
  s2.columns = [
    { header: 'Group', key: 'group', width: 20 },
    { header: 'Item', key: 'name', width: 32 },
    { header: 'Spec', key: 'spec', width: 34 },
    { header: 'Qty', key: 'qty', width: 12 },
    { header: 'Unit', key: 'unit', width: 12 },
    { header: `Unit Price (${curr})`, key: 'unitPrice', width: 18 },
    { header: `Total (${curr})`, key: 'total', width: 18 },
    { header: 'Provenance', key: 'prov', width: 18 },
    { header: 'Supplier / Source', key: 'source', width: 28 },
  ];
  for (const r of analysis.requirements) {
    s2.addRow({
      group: neutralizeFormulaCell(r.group),
      name: neutralizeFormulaCell(r.name),
      spec: neutralizeFormulaCell(r.specification),
      qty: r.quantity,
      unit: neutralizeFormulaCell(r.unit),
      unitPrice: r.estimatedUnitPrice,
      total: r.totalCost,
      prov: neutralizeFormulaCell(r.provenance),
      source: neutralizeFormulaCell(r.supplierOrSource),
    });
  }

  // Sheet 3: Workforce Scenarios
  const s3 = wb.addWorksheet('Workforce Scenarios');
  s3.columns = [
    { header: 'Scenario', key: 'label', width: 24 },
    { header: 'Headcount', key: 'headcount', width: 12 },
    { header: 'Base Wages', key: 'wages', width: 16 },
    { header: 'Supervision', key: 'sup', width: 14 },
    { header: 'Training', key: 'trn', width: 14 },
    { header: 'Rework', key: 'rwk', width: 14 },
    { header: 'Safety', key: 'saf', width: 14 },
    { header: 'Total Workforce Cost', key: 'tot', width: 20 },
    { header: 'Eff. Duration (d)', key: 'dur', width: 16 },
    { header: 'Projected Net Profit', key: 'prof', width: 20 },
  ];
  for (const w of bundle.workforceScenarios) {
    s3.addRow({
      label: w.label,
      headcount: w.headcount,
      wages: w.baseWageCost,
      sup: w.supervisionCost,
      trn: w.trainingCost,
      rwk: w.reworkAllowance,
      saf: w.safetyAllowance,
      tot: w.totalWorkforceCost,
      dur: w.effectiveDurationDays,
      prof: w.projectedNetProfit,
    });
  }

  // Sheet 4: Schedule / WBS
  const s4 = wb.addWorksheet('Schedule & CPM');
  s4.columns = [
    { header: 'WBS', key: 'wbs', width: 10 },
    { header: 'Phase', key: 'phase', width: 18 },
    { header: 'Task', key: 'name', width: 36 },
    { header: 'Start', key: 'start', width: 14 },
    { header: 'End', key: 'end', width: 14 },
    { header: 'Duration (d)', key: 'dur', width: 14 },
    { header: 'Float (d)', key: 'flt', width: 12 },
    { header: 'Critical', key: 'crit', width: 10 },
    { header: 'Role', key: 'role', width: 22 },
  ];
  for (const t of bundle.schedule.tasks) {
    s4.addRow({
      wbs: neutralizeFormulaCell(t.wbsCode),
      phase: neutralizeFormulaCell(t.phase),
      name: neutralizeFormulaCell(t.name),
      start: t.startDate,
      end: t.endDate,
      dur: t.durationDays,
      flt: t.totalFloatDays ?? 0,
      crit: t.isCritical ? 'YES' : 'No',
      role: neutralizeFormulaCell(t.assignedRole),
    });
  }

  // Sheet 5: Risk Register
  const s5 = wb.addWorksheet('Risk Register');
  s5.columns = [
    { header: 'Code', key: 'code', width: 12 },
    { header: 'Category', key: 'cat', width: 16 },
    { header: 'Title', key: 'title', width: 30 },
    { header: 'Prob (1-5)', key: 'prob', width: 12 },
    { header: 'Impact (1-5)', key: 'imp', width: 12 },
    { header: 'Score', key: 'score', width: 10 },
    { header: 'Priority', key: 'prio', width: 12 },
    { header: `Exposure (${curr})`, key: 'exp', width: 16 },
    { header: 'Mitigation', key: 'mit', width: 42 },
  ];
  for (const r of analysis.risks) {
    s5.addRow({
      code: neutralizeFormulaCell(r.code),
      cat: neutralizeFormulaCell(r.category),
      title: neutralizeFormulaCell(r.title),
      prob: r.probability,
      imp: r.impact,
      score: r.riskScore,
      prio: r.priority,
      exp: r.financialExposure,
      mit: neutralizeFormulaCell(r.preventiveMeasures),
    });
  }

  // Sheet 6: Client Offer Feasibility (A-M)
  const s6 = wb.addWorksheet('Client Offer Feasibility');
  s6.columns = [
    { header: 'Ref', key: 'ref', width: 8 },
    { header: 'Metric', key: 'metric', width: 42 },
    { header: `Value (${curr})`, key: 'value', width: 28 },
    { header: 'Notes', key: 'notes', width: 48 },
  ];
  const ofr = bundle.offerFeasibility;
  const offerRows: Array<[string, string, string | number, string]> = [
    ['A', 'Client Maximum Offered Price', ofr.clientOfferedPrice ?? 'Not Entered', ofr.revenueState],
    ['B', 'Base Estimated Project Cost', ofr.baseEstimatedCost, ''],
    ['C', 'Weather / Ramadan / Holiday Cost', ofr.weatherRamadanHolidayCost, ''],
    ['D', 'Contingency Reserve', ofr.contingencyAmount, 'Included in B'],
    ['E', 'Total Expected Delivery Cost', ofr.totalExpectedDeliveryCost, 'B + C + M'],
    ['F', 'Expected Profit / Loss', ofr.expectedProfit ?? 'Awaiting Offer', 'A - E'],
    ['G', 'Profit Margin (%)', ofr.profitMarginPct ?? 'N/A', 'Profit / Offer * 100'],
    ['H', 'Return on Cost (%)', ofr.returnOnCostPct ?? 'N/A', 'Profit / Total Cost * 100'],
    ['I', 'Break-Even Price', ofr.breakEvenPrice, ''],
    ['J', 'Minimum Acceptable Price', ofr.minimumAcceptablePrice, 'E + Required Profit'],
    ['K', 'Offer Gap vs Min Acceptable', ofr.offerGap ?? 'N/A', 'A - J'],
    ['L', 'Required Cost Reduction', ofr.requiredCostReduction ?? 'N/A', ''],
    ['M', 'Risk Exposure Included', ofr.riskExposureCost, ofr.status],
  ];
  offerRows.forEach(([ref, metric, value, notes]) =>
    s6.addRow({
      ref,
      metric: neutralizeFormulaCell(metric),
      value: typeof value === 'string' ? neutralizeFormulaCell(value) : value,
      notes: neutralizeFormulaCell(notes),
    })
  );

  // Sheet 7: Construction Impact Monthly
  const s7 = wb.addWorksheet('Construction Impact Monthly');
  s7.columns = [
    { header: 'Month', key: 'label', width: 14 },
    { header: 'Avg Temp (C)', key: 'temp', width: 13 },
    { header: 'Rain (mm)', key: 'rain', width: 11 },
    { header: 'Risk', key: 'risk', width: 11 },
    { header: 'Work Days', key: 'work', width: 11 },
    { header: 'Ramadan Days', key: 'ram', width: 13 },
    { header: 'Holidays', key: 'hol', width: 32 },
    { header: 'Avail. Hours', key: 'hrs', width: 13 },
    { header: 'Est. Delay (d)', key: 'delay', width: 14 },
    { header: `Add. Cost (${curr})`, key: 'cost', width: 16 },
    { header: 'Recommended Action', key: 'action', width: 46 },
  ];
  for (const m of bundle.constructionImpact.monthlyBreakdown) {
    s7.addRow({
      label: neutralizeFormulaCell(m.label),
      temp: m.avgTempC ?? '',
      rain: m.precipMm ?? '',
      risk: neutralizeFormulaCell(m.weatherRiskLevel),
      work: m.workingDays,
      ram: m.ramadanDaysInMonth,
      hol: neutralizeFormulaCell(m.holidaysInMonth.join('; ')),
      hrs: m.availableProductiveHours,
      delay: m.estimatedDelayDays,
      cost: m.additionalCost,
      action: neutralizeFormulaCell(m.recommendedAction),
    });
  }

  // Sheet 8: Holidays & Ramadan
  const s8 = wb.addWorksheet('Holidays & Ramadan');
  s8.columns = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Holiday Name', key: 'name', width: 36 },
    { header: 'Category', key: 'cat', width: 14 },
    { header: 'Confirmation', key: 'conf', width: 18 },
    { header: 'Active', key: 'active', width: 10 },
    { header: 'Hours Avail.', key: 'hrs', width: 12 },
    { header: 'Source / Note', key: 'note', width: 48 },
  ];
  for (const h of bundle.constructionImpact.holidays) {
    s8.addRow({
      date: h.date,
      name: neutralizeFormulaCell(h.name),
      cat: neutralizeFormulaCell(h.category),
      conf: h.provisional ? 'Provisional Lunar' : 'Fixed',
      active: h.active ? 'Yes' : 'Disabled',
      hrs: h.hoursAvailable,
      note: neutralizeFormulaCell(h.sourceNote),
    });
  }

  const rawBuf = await wb.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(rawBuf),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: sanitizeFilename(`${analysis.basicInfo.projectName}_charter_v${analysis.currentVersion}`, 'xlsx'),
  };
}

export async function exportCharterToWord(
  analysis: PiProjectAnalysis,
  bundle: PiComputedBundle
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const ch = analysis.charter;
  if (!ch) throw new Error('Generate the Project Charter before exporting.');
  const curr = bundle.financials.currency;

  const list = (items: string[]) =>
    `<ul>${items.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`;

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(ch.projectTitle)}</title>
<style>
  body { font-family: Calibri, Arial, sans-serif; color: #1e293b; line-height: 1.45; margin: 28px; }
  h1 { color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 6px; }
  h2 { color: #1d4ed8; margin-top: 18px; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 11pt; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #eff6ff; color: #1e3a8a; }
  .meta { background: #f8fafc; padding: 10px; border: 1px solid #e2e8f0; margin-bottom: 16px; }
</style>
</head>
<body>
  <h1>${escapeHtml(ch.projectTitle)}</h1>
  <div class="meta">
    <strong>Folio Harbor — AI Project Intelligence Proposal Charter</strong><br/>
    Version: v${analysis.currentVersion} | Status: ${escapeHtml(analysis.status)} | Currency: ${escapeHtml(curr)} | Generated: ${escapeHtml(ch.generatedAt.slice(0, 10))}<br/>
    Project Manager: ${escapeHtml(ch.projectManager)} | Category: ${escapeHtml(analysis.basicInfo.category)}
  </div>
  <h2>1. Background</h2><p>${escapeHtml(ch.background)}</p>
  <h2>2. Business Justification</h2><p>${escapeHtml(ch.businessJustification)}</p>
  <h2>3. Objectives</h2>${list(ch.objectives)}
  <h2>4. Scope</h2><p>${escapeHtml(ch.scope)}</p>
  <h2>5. Deliverables</h2>${list(ch.deliverables)}
  <h2>6. Requirements Summary</h2>${list(ch.requirementsSummary)}
  <h2>7. Financial Feasibility</h2><p>${escapeHtml(ch.financialFeasibilitySummary)}</p>
  <h2>8. Timeline &amp; Resources</h2><p>${escapeHtml(ch.timelineSummary)}</p><p>${escapeHtml(ch.resourcesSummary)}</p>
  <h2>9. Milestones</h2>
  <table><tr><th>Milestone</th><th>Date</th><th>Phase</th></tr>
  ${ch.milestones.map((m) => `<tr><td>${escapeHtml(m.name)}</td><td>${escapeHtml(m.date)}</td><td>${escapeHtml(m.phase)}</td></tr>`).join('')}
  </table>
  <h2>10. Risk Register Summary</h2>
  <table><tr><th>Code</th><th>Risk</th><th>Priority</th><th>Mitigation</th></tr>
  ${ch.riskRegisterSummary.map((r) => `<tr><td>${escapeHtml(r.code)}</td><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.priority)}</td><td>${escapeHtml(r.mitigation)}</td></tr>`).join('')}
  </table>
  <h2>11. Quality Requirements</h2>${list(ch.qualityRequirements)}
  <h2>12. Assumptions</h2>${list(ch.assumptions)}
  <h2>13. Constraints</h2>${list(ch.constraints)}
  <h2>14. Dependencies</h2>${list(ch.dependencies)}
  <h2>15. Success Criteria</h2>${list(ch.successCriteria)}
  <h2>16. Approval Requirements</h2>${list(ch.approvalRequirements)}
  ${ch.missingInformationWarnings.length ? `<h2>17. Missing Information Warnings</h2>${list(ch.missingInformationWarnings)}` : ''}
  <h2>18. Client Offer Feasibility Summary</h2>
  <table><tr><th>Metric</th><th>Value</th></tr>
    <tr><td>Verdict</td><td>${escapeHtml(bundle.offerFeasibility.status)}</td></tr>
    <tr><td>Revenue State</td><td>${escapeHtml(bundle.offerFeasibility.revenueState)}</td></tr>
    <tr><td>Client Offered Price</td><td>${escapeHtml(bundle.offerFeasibility.clientOfferedPrice !== null ? formatPiCurrency(bundle.offerFeasibility.clientOfferedPrice, curr) : 'Not Entered')}</td></tr>
    <tr><td>Total Expected Delivery Cost</td><td>${escapeHtml(formatPiCurrency(bundle.offerFeasibility.totalExpectedDeliveryCost, curr))}</td></tr>
    <tr><td>Expected Profit / Loss</td><td>${escapeHtml(bundle.offerFeasibility.expectedProfit !== null ? formatPiCurrency(bundle.offerFeasibility.expectedProfit, curr) : 'Awaiting Offer')}</td></tr>
    <tr><td>Profit Margin / Return on Cost</td><td>${escapeHtml(`${bundle.offerFeasibility.profitMarginPct ?? '—'}% / ${bundle.offerFeasibility.returnOnCostPct ?? '—'}%`)}</td></tr>
    <tr><td>Minimum Acceptable Price</td><td>${escapeHtml(formatPiCurrency(bundle.offerFeasibility.minimumAcceptablePrice, curr))}</td></tr>
  </table>
  <h2>19. Construction Impact, Ramadan &amp; Holidays Summary</h2>
  <p>${escapeHtml(`Location: ${bundle.constructionImpact.locationLabel}. Baseline ${bundle.constructionImpact.baselineDurationDays}d, combined deduplicated delay +${bundle.constructionImpact.combinedDelayDays}d (${bundle.constructionImpact.overlapDaysSaved}d overlaps removed). Revised end date: ${bundle.constructionImpact.revisedEndDate}. Additional cost: ${formatPiCurrency(bundle.constructionImpact.totalAdditionalCost, curr)}.`)}</p>
  <p><em>${escapeHtml(bundle.constructionImpact.sourceSummary)}</em></p>
</body>
</html>`;

  const baseName = sanitizeFilename(`${ch.projectTitle}_charter_v${analysis.currentVersion}`, 'csv').replace(/\.csv$/, '');
  return {
    buffer: Buffer.from(html, 'utf8'),
    contentType: 'application/msword',
    filename: `${baseName}.doc`,
  };
}
