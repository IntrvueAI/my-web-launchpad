// Unanswered-interview refunds in isolated PostgreSQL: Medicine and 11+ credits come back once when
// an interview ends before any answer, never after an answer or a deliberate skip, and 11+ charges
// follow a retried interview instead of being lost or doubled.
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
// Only the interview brain (service role) writes engine state.
const brain = async (id, state) => {
  await as("service_role");
  await db.query("UPDATE interview_sessions SET engine_state=$2, engine_revision=engine_revision+1 WHERE id=$1", [id, JSON.stringify(state)]);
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
const welcomed = { done: false, transcript: [{ role: "assistant", content: "Hello" }], evidence: [], currentStudentTurns: [] };
const answered = { ...welcomed, currentStudentTurns: ["I would speak to the patient first."] };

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
  for (const file of ["20261022000003_medicine_credits.sql", "20261112000001_unanswered_interview_refunds.sql"]) {
    const sql = await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
  }
  checks++;
  await db.exec("GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role");
  await as("service_role");
  await db.query("INSERT INTO medicine_credit_balances(user_id,credits) VALUES($1,20)", [student]);
  await db.query("INSERT INTO credits_balance(user_id,credits) VALUES($1,10)", [student]);

  // What counts as answered: a recorded answer or a deliberate skip, never Clara's own lines.
  const answeredFn = async (state) => (await one("SELECT interview_was_answered($1::jsonb) AS a", [state === null ? null : JSON.stringify(state)])).a;
  eq(await answeredFn(null), false);
  eq(await answeredFn(welcomed), false);
  eq(await answeredFn({ ...welcomed, currentStudentTurns: ["  "] }), false);
  eq(await answeredFn(answered), true);
  eq(await answeredFn({ ...welcomed, evidence: [{ studentAnswer: "", completionReason: "time_up", skipped: false }] }), false);
  eq(await answeredFn({ ...welcomed, evidence: [{ studentAnswer: "", skipped: true }] }), true);
  eq(await answeredFn({ ...welcomed, evidence: [{ studentAnswer: "Benefits and risks." }] }), true);
  eq(await answeredFn({ evidence: "broken", currentStudentTurns: 7 }), false);

  // Medicine: ending after the welcome but before any answer returns the credit once.
  const mini = await newSession("medicine-ethics-practice");
  eq((await charge(mini, 1)).balance, 19);
  await brain(mini, welcomed);
  await end(mini, "completed");
  eq(await medicineBalance(student), 20);
  eq((await one("SELECT note FROM medicine_credit_ledger WHERE session_id=$1 AND reason='refund'", [mini])).note,
    "Returned automatically: the interview ended before any answer was given");
  eq((await charge(mini, 1)).reason, "closed");

  // Medicine: a station that ran out of time with nothing said is refunded; an answer keeps the charge.
  const silent = await newSession("medicine-data-practice");
  await charge(silent, 1);
  await brain(silent, { ...welcomed, evidence: [{ studentAnswer: "", completionReason: "time_up", skipped: false }] });
  await end(silent, "completed");
  eq(await medicineBalance(student), 20);
  const real = await newSession("medicine-mmi-practice");
  eq((await charge(real, 6)).balance, 14);
  await brain(real, answered);
  await end(real, "completed");
  eq(await medicineBalance(student), 14);
  const skipped = await newSession("medicine-ethics-practice");
  await charge(skipped, 1);
  await brain(skipped, { ...welcomed, evidence: [{ studentAnswer: "", skipped: true }] });
  await end(skipped, "abandoned");
  eq(await medicineBalance(student), 13);

  // Medicine: the original rule still holds for a session that never reached Clara.
  const unstarted = await newSession("medicine-roleplay-practice");
  await charge(unstarted, 1);
  await end(unstarted, "error");
  eq(await medicineBalance(student), 13);
  eq((await one("SELECT note FROM medicine_credit_ledger WHERE session_id=$1 AND reason='refund'", [unstarted])).note,
    "Returned automatically: the interview ended before it started");
  eq((await one("SELECT count(*)::int AS n FROM medicine_credit_ledger WHERE reason='refund'")).n, 3);

  // 11+: consume_credit records each successful charge; a failed charge records nothing.
  eq(await consume(3), true);
  eq(await schoolBalance(student), 7);
  eq(await consume(50), false);
  eq((await db.query("SELECT amount, session_id FROM school_credit_charges WHERE user_id=$1", [student])).rows, [{ amount: 3, session_id: null }]);

  // 11+: the next session takes the charge; ending before any answer returns it once.
  const school = await newSession("11-plus");
  eq((await one("SELECT session_id FROM school_credit_charges WHERE user_id=$1", [student])).session_id, school);
  await brain(school, welcomed);
  await end(school, "completed");
  eq(await schoolBalance(student), 10);
  await as("authenticated", student);
  await reject(() => db.query("UPDATE interview_sessions SET status='active' WHERE id=$1", [school]), /managed by the server/);
  await db.query("UPDATE interview_sessions SET status='error' WHERE id=$1", [school]);
  await as("service_role");
  eq(await schoolBalance(student), 10);

  // 11+: a session that never reached Clara hands the charge to the retry; an answered retry keeps it.
  eq(await consume(2), true);
  const failed = await newSession("maths-interview");
  await end(failed, "error");
  eq((await one("SELECT session_id, refunded_at FROM school_credit_charges WHERE amount=2")).session_id, null);
  eq(await schoolBalance(student), 8);
  const retry = await newSession("maths-interview");
  eq((await one("SELECT session_id FROM school_credit_charges WHERE amount=2")).session_id, retry);
  await brain(retry, answered);
  await end(retry, "completed");
  eq(await schoolBalance(student), 8);

  // 11+: a free session after an answered one takes no charge, and Medicine sessions never take 11+ charges.
  const free = await newSession("chat-with-clara");
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [free])).n, 0);
  eq(await consume(1), true);
  const medicine = await newSession("medicine-ethics-practice");
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [medicine])).n, 0);
  // Charges older than two hours are not attached to a new session.
  await db.query("UPDATE school_credit_charges SET created_at=now()-interval '3 hours' WHERE amount=1");
  const late = await newSession("logic-puzzles");
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [late])).n, 0);
  // Another account's session never takes this account's charge.
  await db.query("UPDATE school_credit_charges SET created_at=now() WHERE amount=1");
  const theirs = await newSession("11-plus", other);
  eq((await one("SELECT count(*)::int AS n FROM school_credit_charges WHERE session_id=$1", [theirs])).n, 0);

  // Browsers read only their own charges and cannot write them or call the check directly.
  await as("authenticated", student);
  eq((await db.query("SELECT amount FROM school_credit_charges ORDER BY id")).rows.map((r) => r.amount), [3, 2, 1]);
  await reject(() => db.query("INSERT INTO school_credit_charges(user_id,amount) VALUES($1,5)", [student]), /permission denied/);
  await reject(() => db.query("UPDATE school_credit_charges SET refunded_at=NULL"), /permission denied/);
  await reject(() => db.query("SELECT interview_was_answered('{}'::jsonb)"), /permission denied/);
  await as("authenticated", other);
  eq((await db.query("SELECT * FROM school_credit_charges")).rows.length, 0);
  await as("anon");
  await reject(() => db.query("SELECT * FROM school_credit_charges"), /permission denied/);
  await reject(() => db.query("SELECT consume_credit(1)"), /Not authenticated|permission denied/);
  await as("authenticated", admin);
  eq((await db.query("SELECT * FROM school_credit_charges")).rows.length, 3);
  console.log(`PASS: ${checks} refund checks: unanswered Medicine and 11+ interviews refunded once, answers and skips keep the charge, 11+ charges follow retries, private and repeatable.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
