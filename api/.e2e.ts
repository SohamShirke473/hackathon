const { CivicService } = await import('./src/modules/civic/service.ts');
const { MemoryStore } = await import('./src/modules/civic/store.ts');
const { AiSdkDriver } = await import('./src/modules/civic/agent.ts');
const { WebRetrieval } = await import('./src/modules/civic/providers.ts');
const { researchWorkflow } = await import('./src/modules/civic/worker.ts');
const { randomUUID } = await import('node:crypto');
const service = new CivicService(new MemoryStore(), 180_000);
const owner = 'e2e-check';
const query = 'How do I register a new shop (Shop and Establishment registration) in Mumbai, Maharashtra? I am the owner and have not applied yet.';
const plan = await service.create(owner, randomUUID(), { query, title: 'E2E shop registration' });
const accepted = await service.start(owner, plan.id, { requestId: randomUUID(), expectedRevision: 1, intent: 'generate',
  message: { id: randomUUID(), role: 'user', parts: [{ type: 'text', text: query }] } });
const t = Date.now();
const checkpoint = async <T,>(name: string, task: () => Promise<T>) => {
  const r: any = await task();
  const sec = ((Date.now() - t) / 1000).toFixed(0);
  if (r && typeof r === 'object' && 'graph' in r && 'error' in r) console.log(`  ${sec}s ${name} VALIDATION:`, r.error ? String(r.error).slice(0, 900) : 'passed');
  else if (/^verify/.test(name)) console.log(`  ${sec}s ${name} VERDICT:`, JSON.stringify(r?.calls?.find((c: any) => c.name === 'verify')?.input ?? r?.calls).slice(0, 900));
  else if (/^model-/.test(name)) console.log(`  ${sec}s ${name} ->`, (r?.calls ?? []).map((c: any) => c.name).join(','));
  return r;
};
try {
  await researchWorkflow(service, new AiSdkDriver(),
    new WebRetrieval({ exaKey: process.env.EXA_API_KEY, firecrawlKey: process.env.FIRECRAWL_API_KEY, databaseUrl: process.env.DATABASE_URL }),
    checkpoint as any, plan.id, accepted.runId);
} catch (e) { console.log('WORKFLOW THREW:', (e as Error).name, (e as any).code ?? '', (e as Error).message.slice(0, 400)); }
const r = await service.get(owner, plan.id);
const run = r.runs[accepted.runId].run;
console.log(`\nRUN: status=${run.status} outcome=${run.outcome} in ${((Date.now()-t)/1000).toFixed(0)}s | progress ${JSON.stringify(run.progress)} | error ${JSON.stringify(run.error)}`);
if (run.resolution) console.log('resolution:', run.resolution.status, '|', run.resolution.message.slice(0, 200), '| questions:', run.resolution.questions.map(q => q.text).join(' / '));
const g = r.plan.graphJson;
console.log(`plan: state=${r.plan.state} dataMode=${g.dataMode} steps=${g.nodes.filter(n=>n.kind==='step').length} docs=${g.nodes.filter(n=>n.kind==='requirement').length} evidence=${g.evidence.length} questions=${g.questions.length} next=${g.evaluation.nextActionIds.length} warnings=${g.evaluation.warnings.map(w=>w.code).join(',')}`);
for (const n of g.nodes.filter(n => n.kind === 'step')) console.log('  -', n.title);
const last = [...r.messages].reverse().find(m => m.role === 'assistant');
if (last) console.log('assistant:', last.parts.map((p: any) => p.text).join(' ').slice(0, 300));
