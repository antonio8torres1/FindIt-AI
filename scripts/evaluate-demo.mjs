import { performance } from 'node:perf_hooks';
import { demoEmbedding, describeObject } from '../supabase/functions/_shared/analysis.ts';
import { negatives, positives } from '../tests/fixtures/matching.mjs';

const clock = [];
function embed(text) {
  const start = performance.now();
  const vector = demoEmbedding(describeObject([text]));
  clock.push(performance.now() - start);
  return vector;
}

const candidates = [...positives.map(([, found]) => found), ...negatives].map(embed);
let truePositives = 0;
let suggestions = 0;

for (const [caseId, [lost]] of positives.entries()) {
  const query = embed(lost);
  const ranked = candidates.map((candidate, candidateId) => ({
    candidateId,
    similarity: candidate.reduce((sum, n, index) => sum + n * query[index], 0),
  })).filter(({ similarity }) => similarity >= 0.55)
    .sort((a, b) => b.similarity - a.similarity || a.candidateId - b.candidateId)
    .slice(0, 5);
  suggestions += ranked.length;
  if (ranked.some(({ candidateId }) => candidateId === caseId)) truePositives += 1;
}

const duration = clock.toSorted((a, b) => a - b);
const percentile = (value) => Number(duration[Math.ceil(value * duration.length) - 1].toFixed(3));
const ratio = (numerator, denominator) => denominator ? Number((numerator / denominator).toFixed(3)) : 0;

console.log(JSON.stringify({
  mode: 'demo-hash-v1, similitud de texto aislada',
  positivePairs: positives.length,
  negativeDistractors: negatives.length,
  recallAt5: ratio(truePositives, positives.length),
  precisionAmongSuggestions: ratio(truePositives, suggestions),
  truePositives,
  suggestions,
  falsePositives: suggestions - truePositives,
  embeddingLatencyMs: { observations: duration.length, p50: percentile(0.5), p95: percentile(0.95) },
}, null, 2));
