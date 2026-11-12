// Short-interview refunds in isolated PostgreSQL: Medicine and 11+ credits come back once when an
// interview never reaches Clara or ends within its first 15 seconds (20 on the server, for the
// end request to arrive), never later; the start time is server-only; 11+ charges follow a
// retried interview instead of being lost or doubled.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(
  process.env.PGLITE_MODULE || "@electric-sql/pglite"
);
const db = new PGlite();
const admin = "00000000-0000-4000-8000-000000000001";
const student = "00000000-0000-4000-8000-000000000002";
const other = "00000000-0000-4000-8000-000000000003";
let checks = 0;
const eq = (a, b) => {
  assert.deepEqual(a, b);
  checks++;
};
const reject = async (fn, pattern) => {
  await assert.rejects(fn, pattern);
  checks++;
};
const as = async (role, id = "") => {
  await db.exec(`RESET ROLE; SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
};
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const medicineBalance = async (id) => (await one("SELECT credits FROM medicine_credit_balances WHERE user_id=$1", [id]))?.credits ?? 0;
const schoolBalance = async (id) => (await one("SELECT credits FROM credits_balance WHERE user_id=$1", [id]))?.credits ?? 0;
const charge = async (id, cost) => (await one("SELECT charge_medicine_session($1,$2) AS r", [id, cost])).r;
let refs = 0;
// Sessions are created by the browser, as in production.
const newSession = async (type, user = student) => {
  await as("authenticated", user);
  const { id } = await one("INSERT INTO interview_sessions(session_reference,user_id,interview_type) VALUES($1,$2,$3) RETURNING id", [`R${++refs}`, user, type]);
  await as("service_role");
  return id;
};
// Only the interview brain (service role) writes engine state; its first write starts the clock.
const brain = async (id, state = { done: false, evidence: [], currentStudentTurns: [] }) => {
  await as("service_role");
  await db.query("UPDATE interview_sessions SET engine_state=$2, engine_revision=engine_revision+1 WHERE id=$1", [id, JSON.stringify(state)]);
};
// Pretend Clara started this many seconds ago.
const startedAgo = async (id, seconds) => {
  await as("service_role");
  await db.query(`UPDATE interview_sessions SET engine_started_at=now()-interval '${Number(seconds)} seconds' WHERE id=$1`, [id]);
};
const end = async (id, status = "completed", user = student) => {
  await as("authenticated", user);
  await db.query("UPDATE interview_sessions SET status=$2, ended_at=now() WHERE id=$1", [id, status]);
  await as("service_role");
};
const consume = async (amount, user = student) => {
  await as("authenticated", user);
  const { ok } = await one("SELECT consume_credit($1) AS ok", [amount]);
  await as("service_role");
  return ok;
};
const answered = { done: false, evidence: [], currentStudentTurns: ["I would speak to the patient first."] };

try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION public.is_current_user_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() = '${admin}'::uuid $$;
    GRANT USAGE ON SCHEMA public,auth TO authenticated,anon,service_role;
    INSERT INTO auth.users VALUES('${admin}'),('${student}'),('${other}');
    CREATE TABLE credits_balance(user_id uuid PRIMARY KEY, credits integer NOT NULL DEFAULT 0, updated_at timestamptz DEFAULT now());
    ALTER TABLE credits_balance ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own_credits ON credits_balance FOR SELECT USING (auth.uid() = user_id);
    GRANT SELECT ON credits_balance TO authenticated;
    CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, stripe_session_id text UNIQUE,
      amount integer NOT NULL, currency text NOT NULL DEFAULT 'gbp', credits_purchased integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'pending', metadata jsonb DEFAULT '{}', created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE TABLE interview_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_reference text UNIQUE NOT NULL,
      user_id uuid REFERENCES auth.users(id), interview_type text NOT NULL, status text NOT NULL DEFAULT 'active',
      ended_at timestamptz, last_activity_at timestamptz DEFAULT now(), engine_state jsonb, engine_revision integer NOT NULL DEFAULT 0,
      transcript text);
    ALTER TABLE interview_sessions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own_select ON interview_sessions FOR SELECT USING (auth.uid() = user_id);
    CREATE POLICY own_insert ON interview_sessions FOR INSERT WITH CHECK (auth.uid() = user_id);
    CREATE POLICY own_update ON interview_sessions FOR UPDATE USING (auth.uid() = user_id);
    GRANT SELECT, INSERT, UPDATE ON interview_sessions TO authenticated;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;`);
  for (const file of ["20261022000003_medicine_credits.sql", "20261112000001_short_interview_refunds.sql"]) {
    const sql = await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
  }
  checks++;
  await db.exec("GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role");
  await as("service_role");
  await db.query("INSERT INTO medicine_credit_balances(user_id,credits) VALUES($1,20)", [student]);
  await db.query("INSERT INTO credits_balance(user_id,credits) VALUES($1,10)", [student]);

  // The start time is set once, by the server's first write; browsers cannot set or change it.
  await as("authenticated", student);
  const forged = (await one("INSERT INTO interview_sessions(session_reference,user_id,interview_type,engine_started_at) VALUES('F1',$1,'11-plus',now()) RETURNING id, engine_started_at", [student]));
  eq(forged.engine_started_at, null);
  await as("service_role");
  await brain(forged.id);
  const stamped = (await one("SELECT engine_started_at FROM interview_sessions WHERE id=$1", [forged.id])).engine_started_at;
  assert.ok(stamped instanceof Date); checks++;
  await brain(forged.id, answered);
  eq((await one("SELECT engine_started_at FROM interview_sessions WHERE id=$1", [forged.id])).engine_started_at, stamped);
  await as("authenticated", student);
  await db.query("UPDATE interview_sessions SET engine_started_at=now()+interval '1 hour', last_activity_at=now() WHERE id=$1", [forged.id]);
  await as("service_role");
  eq((await one("SELECT engine_started_at FROM interview_sessions WHERE id=$1", [forged.id])).engine_started_at, stamped);
  await end(forged.id, "abandoned");

  // Medicine: ending within the first 15 seconds returns the credit once, answered or not.
  const quick = await newSession("medicine-ethics-practice");
  eq((await charge(quick, 1)).balance, 19);
  await brain(quick);
  await startedAgo(quick, 8);
  await end(quick, "completed");
  eq(await medicineBalance(student), 20);
  eq((await one("SELECT note FROM medicine_credit_ledger WHERE session_id=$1 AND reason='refund'", [quick])).note,
    "Returned automatically: the interview ended within its first 15 seconds");
  eq((await charge(quick, 1)).reason, "closed");
  const quickAnswer = await newSession("medicine-data-practice");
  await charge(quickAnswer, 1);
  await brain(quickAnswer, answered);
  await end(quickAnswer, "completed");
  eq(await medicineBalance(student), 20);

  // A few seconds' grace for the end request to arrive; after that the charge stands, even with no answer.
  const graced = await newSession("medicine-ethics-practice");
  await charge(graced, 1);
  await brain(graced);
  await startedAgo(graced, 18);
  await end(graced, "completed");
  eq(await medicineBalance(student), 20);
  const late = await newSession("medicine-mmi-practice");
  eq((await charge(late, 6)).balance, 14);
  await brain(late);
  await startedAgo(late, 25);
  await end(late, "abandoned");
  eq(await medicineBalance(student), 14);

  // Medicine: a session that never reached Clara is still refunded.
  const unstarted = await newSession("medicine-roleplay-practice");
  await charge(unstarted, 1);
  await end(unstarted, "error");
  eq(await medicineBalance(student), 14);
  eq((await one("SELECT note FROM medicine_credit_ledger WHERE session_id=$1 AND reason='refund'", [unstarted])).note,
    "Returned automatically: the interview ended before it started");
  eq((await one("SELECT count(*)::int AS n FROM medicine_credit_ledger WHERE reason='refund'")).n, 4);

  // 11+: consume_credit records each successful charge; a failed charge records nothing.
  eq(await consume(3), true);
  eq(await schoolBalance(student), 7);
  eq(await consume(50), false);
  eq((await db.query("SELECT amount, session_id FROM school_credit_charges WHERE user_id=$1", [student])).rows, [{ amount: 3, session_id: null }]);

  // 11+: the next session takes the charge; ending within 15 seconds returns it once.
  const school = await newSession("11-plus");
  eq((await one("SELECT session_id FROM school_credit_charges WHERE user_id=$1", [student])).session_id, school);
  await brain(school);
  await end(school, "completed");
  eq(await schoolBalance(student), 10);
  await as("authenticated", student);
  await reject(() => db.query("UPDATE interview_sessions SET status='active' WHERE id=$1", [school]), /managed by the server/);
  await db.query("UPDATE interview_sessions SET status='error' WHERE id=$1", [school]);
  await as("service_role");
  eq(await schoolBalance(student), 10);

  // 11+: a session that never reached Clara hands the charge to the retry; a retry that runs past
  // 15 seconds keeps it, even with nothing answered.
  eq(await consume(2), true);
  const failed = await newSession("maths-interview");
  await end(failed, "error");
  eq((await one("SELECT session_id, refunded_at FROM school_credit_charges WHERE amount=2")).session_id, null);
  eq(await schoolBalance(student), 8);
  const retry = await newSession("maths-interview");
  eq((await one("SELECT session_id FROM school_credit_charges WHERE amount=2")).session_id, retry);
  await brain(retry);
  await startedAgo(retry, 40);
  await end(retry, "completed");
  eq(await schoolBalance(student), 8);

  // 11+: Medicine sessions never take 11+ charges, old charges are not attached, nor another account's.
  eq(await consume(1), true);
  const medicine = await newSession("medicine-ethics-practice");
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [medicine])).n, 0);
  await db.query("UPDATE school_credit_charges SET created_at=now()-interval '3 hours' WHERE amount=1");
  const stale = await newSession("logic-puzzles");
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [stale])).n, 0);
  await db.query("UPDATE school_credit_charges SET created_at=now() WHERE amount=1");
  const theirs = await newSession("11-plus", other);
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [theirs])).n, 0);

  // Browsers read only their own charges and cannot write them or call the rule directly.
  await as("authenticated", student);
  eq((await db.query("SELECT amount FROM school_credit_charges ORDER BY id")).rows.map((r) => r.amount), [3, 2, 1]);
  await reject(() => db.query("INSERT INTO school_credit_charges(user_id,amount) VALUES($1,5)", [student]), /permission denied/);
  await reject(() => db.query("UPDATE school_credit_charges SET refunded_at=NULL"), /permission denied/);
  await reject(() => db.query("SELECT interview_refund_due(NULL, now())"), /permission denied/);
  await as("authenticated", other);
  eq((await db.query("SELECT * FROM school_credit_charges")).rows.length, 0);
  await as("anon");
  await reject(() => db.query("SELECT * FROM school_credit_charges"), /permission denied/);
  await reject(() => db.query("SELECT consume_credit(1)"), /Not authenticated|permission denied/);
  await as("authenticated", admin);
  eq((await db.query("SELECT * FROM school_credit_charges")).rows.length, 3);
  console.log(`PASS: ${checks} refund checks: interviews that never reach Clara or end within 15 seconds are refunded once on both sites, later ones keep the charge, the start time is server-only, 11+ charges follow retries, private and repeatable.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
