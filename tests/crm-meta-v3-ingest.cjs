const assert = require('node:assert/strict');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(file, 'utf8');
const app = vm.runInNewContext(read('docs/meta-leads/google-apps-script-template.js') +
  '\n({ rowToObject_, looksLikeMetaHeader_, buildLeadPayload_, isMetaTestLead_ });');
const ui = read('app-meta-leads-workflow.js');
const start = ui.indexOf('  function metaQualification(l){');
const end = ui.indexOf('  // Una sola clasificación compartida', start);
assert(start >= 0 && end > start);
const qualify = vm.runInNewContext(ui.slice(start, end) + '\nmetaQualification;');
const inserted = new Map();
const query = (table) => ({
  id: null,
  select() { return this; },
  eq(k, v) { if (k === 'id') this.id = v; return this; },
  contains() { return this; },
  update() { return this; },
  async maybeSingle() {
    return { data: table === 'lead_integrations'
      ? { id: 'synthetic-integration', organization_id: 'test-org', advisor_id: 'test-advisor', enabled: true }
      : inserted.get(this.id) ?? null };
  },
  async limit() { return { data: [] }; },
  async insert(row) {
    assert.equal(table, 'leads');
    assert(!inserted.has(row.id));
    inserted.set(row.id, row);
    return {};
  },
});
let handler;
const edge = read('supabase/functions/meta-lead-ingest/index.ts').replace(/^import .*\r?\n/, '');
vm.runInNewContext(stripTypeScriptTypes(edge), {
  Deno: { serve: (h) => { handler = h; }, env: { get: () => 'synthetic-env' } },
  createClient: () => ({ from: query }), Request, Response, TextEncoder, crypto,
});
assert.equal(typeof handler, 'function');

const headers = [
  'id', 'created_time', 'campaign_name', 'form_id', 'form_name', 'full_name', 'phone_number', 'email', 'city',
  '¿cuál_describe_mejor_tu_situación_actual_ante_el_imss?',
  'pensando_en_todos_los_trabajos_que_has_tenido_con_imss,_¿consideras_que_acumulaste_al_menos_2_años_cotizando?',
  '¿has_realizado_antes_un_retiro_por_desempleo_de_tu_afore?',
  'ingresa_tu_curp_de_18_caracteres_para_iniciar_la_revisión_de_tu_caso.'
];
assert(app.looksLikeMetaHeader_(headers));
const v3 = 'C&A | Retiro Desempleo | Calificación 2026 V3 | PILOTO';
const v2 = 'C&A | Retiro Desempleo | Calificación 2026 v2';
const v3id = 'f:29940467835594322';
const v2id = 'f:1833223707713149';
const inactive = 'Ya no cotizo con un patrón ante el IMSS.';
const active = 'Actualmente sigo cotizando con un patrón ante el IMSS.';
const high = 'Sí, al menos 2 años.';
const under = 'Creo que tengo menos de 2 años.';
const none = 'No, nunca.';
const old = 'Sí, hace 5 años o más.';
const recent = 'Sí, hace menos de 5 años.';
const unknown = 'No estoy seguro; necesito que lo revisen.';
const oldUnknown = 'Sí, pero no recuerdo cuándo fue.';
const legacyInactive = 'Ya estoy dado de baja del IMSS o actualmente trabajo por mi cuenta / de manera independiente.';
const legacyOld = 'Sí, pero fue hace más de 5 años.';
const cases = [
  [v3id, v3, inactive, high, none, 'favorable', 'green'],
  [v3id, v3, inactive, high, old, 'favorable', 'green'],
  [v3id, v3, active, high, none, 'probable_no_elegible', 'red', 'imss_activo'],
  [v3id, v3, inactive, high, recent, 'probable_no_elegible', 'red', 'retiro_menos_5'],
  [v3id, v3, unknown, high, oldUnknown, 'requiere_revision', 'orange'],
  [v3id, v3, inactive, under, none, 'probable_no_elegible', 'orange', 'cotizacion_insuficiente_declarada'],
  [v2id, v2, legacyInactive, 'Sí, 2 años o más.', legacyOld, 'requiere_revision', 'green'],
  [v2id, v2, legacyInactive, high, legacyOld, 'favorable', 'green'],
  [v2id, v2, active, high, none, 'requiere_revision', 'red'],
  [v2id, v2, legacyInactive, high, recent, 'probable_no_elegible', 'red', 'retiro_menos_5'],
  [v2id, v2, unknown, high, oldUnknown, 'requiere_revision', 'orange'],
  [v2id, v2, legacyInactive, '90 semanas', legacyOld, 'requiere_revision', 'green'],
  [v2id, v2, legacyInactive, '40 semanas', legacyOld, 'requiere_revision', 'red'],
  ['', v3, inactive, high, old, 'favorable', 'green'],
  [v2id, v3, inactive, high, old, 'requiere_revision', 'orange'],
];
const sample = (i, id, form, imss, weeks, withdrawal) => app.rowToObject_(headers, [
  'l:sample-' + i, '2026-12-11T19:40:00-06:00', 'Campaña ficticia', id, form, 'Persona ficticia',
  'p:+520000000000', 'caso-' + i + '@example.invalid', 'Municipio de prueba', imss, weeks, withdrawal,
  'XXXXXXXXXXXXXXXXXX',
]);
const send = (payload) => handler(new Request('http://offline.invalid/meta-lead-ingest', {
  method: 'POST', headers: { 'X-Lead-Integration-Token': 'synthetic-token' }, body: JSON.stringify(payload),
}));

(async () => {
  for (const [i, [id, form, imss, weeks, withdrawal, expected, tone, reason]] of cases.entries()) {
    const row = sample(i, id, form, imss, weeks, withdrawal);
    const payload = app.buildLeadPayload_(row);
    assert(!app.isMetaTestLead_(row, payload));
    const response = await send(payload);
    const result = await response.json();
    assert.equal(response.status, 201, JSON.stringify(result));
    const saved = inserted.get(result.lead_id);
    assert.equal(result.precalificacion, expected, 'Edge classification ' + i);
    assert.equal(qualify(saved.payload).tone, tone, 'CRM badge ' + i);
    assert.equal(saved.status, 'semanas');
    assert.equal(saved.archive_type, null);
    assert.equal(saved.recontact_date, null);
    assert.equal(saved.curp, 'XXXXXXXXXXXXXXXXXX');
    assert.equal(saved.payload.email, 'caso-' + i + '@example.invalid');
    assert.equal(saved.payload.metaLead.answers.imss_status_declared, imss);
    assert.equal(saved.payload.metaLead.answers.weeks_declared, weeks);
    assert.equal(saved.payload.metaLead.answers.previous_withdrawal_declared, withdrawal);
    assert.equal(saved.payload.metaLead.formVersion, id === v3id || (!id && form === v3) ? 'v3' : undefined);
    assert.equal(saved.payload.elegibilidad.verificado, undefined);
    if (reason) assert(saved.payload.elegibilidadDeclarada.motivos.includes(reason));
    if (id === v3id && imss === inactive) assert.equal(saved.payload.elegibilidadDeclarada.sinCotizar, 'sin_cotizar');
  }
  const sample0 = sample(0, v3id, v3, inactive, high, none);
  const repeated = await (await send(app.buildLeadPayload_(sample0))).json();
  assert.equal(repeated.duplicate, true);
  assert.equal(inserted.size, cases.length);
  const metaFixture = { ...sample0, email: 'test@meta.com' };
  assert(app.isMetaTestLead_(metaFixture, app.buildLeadPayload_(metaFixture)));
  console.log('PASS: ' + cases.length + ' Sheets → Edge handler → mock storage → CRM badge cases; duplication and Meta dummy safeguards.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
