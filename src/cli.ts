import { renderReport } from './report/render.js';
import { extractCorpus, runPipeline } from './pipeline.js';
import { scoreCorpus } from './score/score.js';
import { loadWeights } from './score/weights.js';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`missing env var: ${name}`);
    process.exit(1);
  }
  return v;
}

async function main(): Promise<void> {
  const [cmd, arg] = process.argv.slice(2);
  const weights = await loadWeights();

  if (cmd === 'run' && arg) {
    const env = {
      redditClientId: requireEnv('REDDIT_CLIENT_ID'),
      redditClientSecret: requireEnv('REDDIT_CLIENT_SECRET'),
      geminiApiKey: requireEnv('GEMINI_API_KEY'),
      userAgent: process.env.REDSCORE_UA ?? 'macos:redscore:v0.1.0 (personal research prototype)',
      root: process.cwd(),
      now: () => new Date(),
    };
    const { dir, report } = await runPipeline(arg, env, weights);
    console.log(renderReport(report));
    console.log(`\ncorpus: ${dir}`);
  } else if (cmd === 'score' && arg) {
    console.log(renderReport(await scoreCorpus(arg, weights)));
  } else if (cmd === 'extract' && arg) {
    await extractCorpus(arg, { geminiApiKey: requireEnv('GEMINI_API_KEY'), root: process.cwd() });
    console.log(renderReport(await scoreCorpus(arg, weights)));
  } else {
    console.log('usage:\n  npm run redscore -- run "<query>"\n  npm run redscore -- score <corpus-dir>\n  npm run redscore -- extract <corpus-dir>');
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
