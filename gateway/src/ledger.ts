/* The gateway's only memory: which suggestions have arrived, and how many each person sent today. It stops a retry or a
   double press from making two posts. It holds no text, names or addresses. People and suggestions are keyed hashes
   (index.ts makes them), the person's hash changes every day, and sweep() deletes both. */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';

const DAY = 86_400_000;
const KEEP = 30 * DAY;
// Longer than any request to GitHub may take, so a write older than this was cut off.
const CUT_OFF = 60_000;

export type Claim =
  | 'write'     // ours to post
  | 'look'      // an earlier try may have got through: look for it before posting
  | 'sent' | 'busy' | 'different' | 'person-limit' | 'total-limit';
export type Outcome = 'sent' | 'failed' | 'unsure';
type Row = { receipt: string; digest: string; state: Outcome | 'writing'; at: number };

export class Ledger extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS suggestions (receipt TEXT PRIMARY KEY, digest TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS by_digest ON suggestions (digest);
      CREATE TABLE IF NOT EXISTS people (person TEXT NOT NULL, day INTEGER NOT NULL, sent INTEGER NOT NULL, PRIMARY KEY (day, person));
      CREATE TABLE IF NOT EXISTS copies (queue INTEGER PRIMARY KEY, state TEXT NOT NULL, number INTEGER, at INTEGER NOT NULL);
    `);
  }

  /** Decides what to do with a suggestion and, if it's to be posted, reserves it in the same step. */
  claim(receipt: string, digest: string, person: string, personLimit: number, totalLimit: number): Claim {
    const now = Date.now(), day = Math.floor(now / DAY);
    return this.ctx.storage.transactionSync((): Claim => {
      const [mine] = this.sql.exec<Row>('SELECT * FROM suggestions WHERE receipt = ?', receipt).toArray();
      if (mine) {
        if (mine.digest !== digest) return 'different';
        if (mine.state === 'sent') return 'sent';
        if (mine.state === 'writing' && now - mine.at < CUT_OFF) return 'busy';
        this.sql.exec("UPDATE suggestions SET state = 'writing', at = ? WHERE receipt = ?", now, receipt);
        return mine.state === 'failed' ? 'write' : 'look';
      }
      // The same words under a new receipt: a second tab, or a page reloaded after sending.
      const same = this.sql.exec<Row>("SELECT * FROM suggestions WHERE digest = ? AND state != 'failed'", digest).toArray();
      if (same.some((s) => s.state === 'sent')) return 'sent';
      if (same.some((s) => s.state === 'writing' && now - s.at < CUT_OFF)) return 'busy';

      const { mineToday, allToday } = this.sql.exec<{ mineToday: number; allToday: number }>(
        'SELECT COALESCE(SUM(CASE WHEN person = ? THEN sent END), 0) AS mineToday, COALESCE(SUM(sent), 0) AS allToday FROM people WHERE day = ?',
        person, day).one();
      if (mineToday >= personLimit) return 'person-limit';
      if (allToday >= totalLimit) return 'total-limit';
      this.sql.exec('INSERT INTO people VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET sent = sent + 1', person, day);
      this.sql.exec("INSERT INTO suggestions VALUES (?, ?, 'writing', ?)", receipt, digest, now);
      return 'write';
    });
  }

  finish(receipt: string, outcome: Outcome) {
    this.sql.exec('UPDATE suggestions SET state = ?, at = ? WHERE receipt = ?', outcome, Date.now(), receipt);
  }

  /** The same idea for copying a queue post to the public repo. A number means it's already there. */
  claimCopy(queue: number): 'write' | 'look' | 'busy' | number {
    const now = Date.now();
    return this.ctx.storage.transactionSync(() => {
      const [row] = this.sql.exec<{ state: string; number: number | null; at: number }>('SELECT * FROM copies WHERE queue = ?', queue).toArray();
      if (row?.number) return row.number;
      if (row?.state === 'writing' && now - row.at < CUT_OFF) return 'busy';
      this.sql.exec("INSERT INTO copies VALUES (?, 'writing', NULL, ?) ON CONFLICT DO UPDATE SET state = 'writing', at = excluded.at", queue, now);
      return !row || row.state === 'failed' ? 'write' : 'look';
    });
  }

  finishCopy(queue: number, outcome: Outcome, number: number | null = null) {
    this.sql.exec('UPDATE copies SET state = ?, number = ?, at = ? WHERE queue = ?', outcome, number, Date.now(), queue);
  }

  /** Forgets yesterday's people and month-old suggestions. Copies are two public numbers, so they can stay. */
  sweep(now = Date.now()) {
    this.sql.exec('DELETE FROM people WHERE day < ?', Math.floor(now / DAY));
    this.sql.exec('DELETE FROM suggestions WHERE at < ?', now - KEEP);
  }
}
