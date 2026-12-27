// Offline checks only. No browser execution, credentials, writes, or remote requests.
import {readFileSync, lstatSync} from 'node:fs';
import {resolve, basename} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const uiFiles = new Set([
  'clinic-personnel.js','clinic-employment-contract.js','clinic-personnel-payroll.js','clinic-payroll-estimate.js','clinic-personnel.css',
  'clinic-staff-essentials.js','clinic-attendance.js','clinic-attendance.css','clinic-attendance-notices.js',
  'clinic-entry.js','clinic-pro-workflows.js','clinic-pro-payroll.js','clinic-pro-workflows.css',
  'clinic-note-dictation.js','clinic-note-dictation-worker.mjs','clinic-note-capture.js',
  'public-inquiry.html','public-inquiry.js','public-inquiry.css',
  'signup-events.js', 'hq-signup.js',
  'hq-operations.js', 'hq-operations.css',
 'hq-partners.js','hq-partners.css','hq-incident-list.js',
 'prescription-review-core.js','carestep-brand.css','carestep-logo.png','clinic-logo-492.png','demo.html','carestep-tour.js','carestep-tour.css',
 'clinic-today-documents.js','clinic-today-documents.css',
 'clinic-demo.js','clinic-demo.css',
 'clinic-care-handoff.js','clinic-continuity.js','clinic-care-links.js','clinic-connections.js','clinic-connections.css','record-handoff.js',
 'record-list-layout.js','surgery-ledger.js','surgery-ledger.css',
 'surgery-consent-form.js','consent-pagination.js','upng-2.1.0.js','UPNG-LICENSE.txt','pako-deflate-2.1.0.min.js','PAKO-LICENSE.txt','consent-ink.js','consent-ink.css','html2canvas-1.4.1.min.js','html2canvas-1.4.1.LICENSE.txt','clinic-support.js','clinic-support.css','consent-library.js','consent-library.css','consent-source-search.js',
 'clinic-today-purchases.js','clinic-today-purchases.css','navigation-attention.js','billing-flow.js','subscription-resources.js','subscription-resources.css',
 'carestep-privacy.js','hq-individual-auth.js',
 'clinical-print.js','clinical-print.css',
 'hq-incidents.js','hq-incidents.css',
 'healthcheck-report-layout.js','healthcheck-report-pdf.js','healthcheck-report-layout.css','paged-0.4.3.min.js','paged-0.4.3.LICENSE.md',
 'hq-clinical-storage.js','hq-healthcheck-usage.js','healthcheck-record.js','healthcheck-record.css',
 'home-runtime.js','home-calm.css',
 'clinic-dialog.js','clinic-update-notice.js',
 'clinic-purchases.js','clinic-purchases.css',
 'clinic-calm.css','clinic-record-workspace.js','clinic-record-start.js','clinic-record-start.css','clinic-inpatients.js',
 'builder-flow.js','builder-flow.css','builder-flow-medication-preview.js','builder-flow-medication-preview.css',
 'clinic-read-deadline.js','clinic-output-libraries.js','jszip-3.10.1.min.js','clinic-lazy-modules.js','hospital-operations.css',
 'clinic-followup-tasks.js','clinic-followup-tasks.css',
 'clinic-settings.js','clinic-settings.css','clinic-capabilities.js',
 'clinical-assist.js','clinical-assist.css',
 'record-input-choices.js','record-input-choices.css',
 'record-flow-guidance.js','record-flow-guidance.css','clinic-workflow-state.js','clinic-workflow-state.css',
 'chronic-record.js','chronic-choices.js','chronic-record.css',
 'ophthalmic-record.js','ophthalmic-record.css',
 'neuro-record.js','neuro-record.css',
 'dental-record.js','dental-workflow.js','dental-record.css',
 'clinic-account-reads.js','ward-fluid-care.js','clinic-today-ward.js','clinic-navigation.js','clinic-navigation.css','clinic-navigation-kr.woff2',
 'practice-injection.js','practice-injection-workflow.js','clinical-compact.js','clinical-efficiency.js','anesthesia-efficiency.js','anesthesia-dashboard.js','anesthesia-record.js','anesthesia-record.css',
 'practice-prescription-summary.js','practice-prescription-library.js','practice-prescription-safety.js','clinical-knowledge.js','clinical-knowledge.css','clinical-workspace.js','clinical-workspace.css','clinical-care-ui.css','clinical-protocol-starters.js',
 'practice-calculator-clarity.js','practice-calculator-clarity.css',
 'practice-calculator-flow.js','practice-calculator-settings.js','practice-calculator-organize.js','practice-calculator-organize.css',
 'practice-anesthesia.js','practice-anesthesia-cri.js','practice-cardiac.js','practice-special-calculators.css','practice-fluid-plan.js',
 'practice-calcium-guided.js','practice-preparation.js','practice-medication-flow.js','practice-rx-workflow.js','practice-medication-assist.js',
 'practice-prescription-image.js','clinic-tab-position.js',
 'practice-potassium-mix.js','clinic-install.js','clinic-install.css','clinic.webmanifest','clinic-icon.svg','clinic-icon-192.png','clinic-icon-512.png',
  'practice-strengths.js','practice-ingredients.js','practice-strength-catalog.json',
  'practice-calculator-ease.js','practice-products.js','practice-prescription.js','practice-prescription-ui.js',
  'practice-nutrition-foods.js','practice-nutrition-foods.css','practice-food-catalog.json','practice-nutrition.js','practice-calcium-transfusion.js','practice-emergency.js', 'practice-cri-presets.js',
  'practice-library.js','practice-library-dose.js',
  'practice-calculator-simple.js','practice-acid-base.js','practice-calculator-workspace.js','practice-reference.js','practice-reference-ui.js','practice-calculators.js','practice-tools.js','practice-clinic.js','practice-intake.js','practice-intake.css','practice-tools.css','intake.html',
  'training-automation.js','training-automation.css',
  'guardian-studio.js','guardian-studio.css',
  'staff-training-pdf.js','pretendard-regular-1.3.9.ttf','pdf-lib-1.17.1.min.js','pdf-fontkit-1.1.1.min.js','PDF-LIB-LICENSE.txt','PDF-FONTKIT-LICENSE.txt',
  'staff-training.js','staff-training.css','staff-training-clinic.js','staff-training-hq.js',
  'clinic-reliability.js', 'clinic-organization.js', 'clinic-organization.css', 'home-display.js', 'deployment-status.js', 'home-insights.js', 'home-insights.css', 'home-navigation.js', 'home-navigation.css', 'home-readability.css', 'pretendard-variable-1.3.9.woff2', 'PRETENDARD-LICENSE.txt',
  'home-reminders.js', 'clinic-read-flow.js', 'carestep-ui.css', 'clinic-care.js', 'home-care.js', 'index.html', 'hq-workspace.js','hq-ux.js', 'hq-ux.css', 'hq.html', 'home.html', 'carestep-workflow.css', 'home-access-clinic.js', 'home-access-clinic.css', 'r61-clinic.js', 'r61-route.js', 'r65-clinic.js',
  'r83-clinic.js', 'carestep-home.js', 'date-input-guard.js', 'patient-breeds.js',
  'patient-crm.js', 'patient-timeline.js', 'sw.js', 'carestep-home.css',
  'carestep-home-response-edit.css', 'patient-crm.css', 'manifest.webmanifest',
  'carestep-home-icon.svg', 'carestep-home-icon-192.png', 'carestep-home-icon-512.png'
]);

export function readUI(root, path) {
  if (!uiFiles.has(path) || basename(path) !== path) throw Error(`UI_SCOPE_BLOCK: ${path}`);
  const full = resolve(root, path);
  const stat = lstatSync(full);
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error(`NOT_REGULAR_FILE: ${path}`);
  const bytes = readFileSync(full);
  if (!bytes.length) throw Error(`EMPTY_FILE: ${path}`);
  return bytes;
}

function syntax(source, label, module = false) {
  const args = module ? ['--input-type=module', '--check'] : ['--check'];
  const result = spawnSync(process.execPath, args, {input: source, encoding: 'utf8', timeout: 15000});
  if (result.error || result.status !== 0) throw Error(`SYNTAX_FAIL ${label}\n${result.stderr || result.error || ''}`);
}

export function checkUI(root, paths) {
  if (!paths.length) throw Error('Provide the changed frontend filenames.');
  return [...new Set(paths)].map(path => {
    const bytes = readUI(root, path), source = bytes.toString('utf8');
    const checks = ['nonempty-regular-file'];
    if (path.endsWith('.js') || path.endsWith('.mjs')) { syntax(source, path, path.endsWith('.mjs')); checks.push('javascript-syntax'); }
    if (path.endsWith('.html')) {
      if (!/<html\b/i.test(source) || !/<\/html\s*>/i.test(source)) throw Error(`HTML_DOCUMENT_MISSING: ${path}`);
      let i = 0;
      for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
        const attrs = match[1];
        if (/\bsrc\s*=/i.test(attrs)) continue;
        const type = /\btype\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1]?.toLowerCase() || '';
        if (type && !['module', 'text/javascript', 'application/javascript'].includes(type)) continue;
        syntax(match[2], `${path} inline script ${++i}`, type === 'module');
      }
      checks.push(`html-wrapper-and-${i}-inline-script-syntax`);
    }
    if (path.endsWith('.webmanifest') || path.endsWith('.json')) { JSON.parse(source); checks.push('json-syntax'); }
    return {file: path, bytes: bytes.length, checks};
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify({ok: true, checks: checkUI(process.cwd(), process.argv.slice(2))}, null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
