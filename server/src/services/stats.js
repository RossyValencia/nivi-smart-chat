import { query } from '../db/pool.js';
import { priceFor } from './settings.js';

export async function getStats() {
  const one = async (sql) => (await query(sql)).rows[0];

  const totals = await one(`
    SELECT
      (SELECT count(*)::int FROM conversations) AS conversations,
      (SELECT count(*)::int FROM messages) AS messages,
      (SELECT count(*)::int FROM generations) AS generations,
      (SELECT count(*)::int FROM generations WHERE selected IS NOT NULL) AS selected,
      (SELECT count(*)::int FROM generations WHERE selected = 'main') AS selected_main,
      (SELECT count(*)::int FROM generations WHERE retries > 0) AS repetition_retries,
      (SELECT COALESCE(round(avg(latency_ms)), 0)::int FROM generations) AS avg_latency_ms`);

  const usageByModel = (await query(`
    SELECT model, sum(input_tokens)::bigint AS input, sum(output_tokens)::bigint AS output, count(*)::int AS calls
    FROM usage_log GROUP BY model`)).rows;

  let cost = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let calls = 0;
  for (const u of usageByModel) {
    const p = priceFor(u.model);
    const i = Number(u.input);
    const o = Number(u.output);
    inputTokens += i;
    outputTokens += o;
    calls += u.calls;
    cost += (i / 1e6) * p.inPerM + (o / 1e6) * p.outPerM;
  }

  const perDay = (await query(`
    SELECT to_char(d::date, 'YYYY-MM-DD') AS day, COALESCE(g.n, 0)::int AS generations
    FROM generate_series(current_date - interval '13 days', current_date, interval '1 day') d
    LEFT JOIN (
      SELECT created_at::date AS day, count(*) AS n FROM generations GROUP BY 1
    ) g ON g.day = d::date ORDER BY d`)).rows;

  const tones = (await query(`
    SELECT tone AS label, count(*)::int AS count FROM generations
    WHERE tone <> '' GROUP BY tone ORDER BY count DESC`)).rows;

  const topics = (await query(`
    SELECT topic AS label, count(*)::int AS count FROM conversations
    WHERE topic IS NOT NULL AND topic <> '' GROUP BY topic ORDER BY count DESC LIMIT 8`)).rows;

  return {
    totals: {
      ...totals,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      api_calls: calls,
      estimated_cost_usd: Math.round(cost * 10000) / 10000,
      acceptance_rate: totals.generations ? Math.round((totals.selected / totals.generations) * 100) : 0,
    },
    per_day: perDay,
    tones,
    topics,
  };
}
