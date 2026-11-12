// Defaults to a read-only deployment plan. --apply is an explicit live deployment.
// Never resets the database, replays historical migrations or broadly prunes functions.
// The three retired avatar endpoints are explicitly removed after successful deployment.
import {
  readdir,
  readFile,
  mkdir,
  mkdtemp,
  writeFile,
  copyFile,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const project = "fjkuuzfuysemrofcmnvd";
const names = (
  await readdir(new URL("../supabase/functions/", import.meta.url), {
    withFileTypes: true,
  })
)
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
  .map((entry) => entry.name)
  .sort();
for (const name of names) {
  if (!/^[a-z][a-z0-9-]+$/.test(name))
    throw new Error("Invalid function directory");
  await readFile(
    new URL(`../supabase/functions/${name}/index.ts`, import.meta.url),
  );
}
const retiredFunctions = [
  "tavus-create-conversation",
  "tavus-end-conversation",
  "tavus-webhook",
];
const apply = process.argv.includes("--apply");
const allowedMigrations = new Set([
  "20261022000002_interview_lab.sql",
  "20261022000003_medicine_credits.sql",
  "20261024000001_creator_programme.sql",
  "20261104000001_creator_codes.sql",
  "20261112000001_unanswered_interview_refunds.sql",
  "20261022000001_school_guest_trials.sql",
  "20261015000001_medicine_question_wording.sql",
  "20261006000001_school_classes.sql",
  "20261006000002_school_feedback_references.sql",
  "20261005000001_mmi_practice_mock.sql",
  "20261002000001_question_review.sql",
  "20261002000002_question_review_conflicts.sql",
  "20261001000003_mmi_feedback_inbox.sql",
  "20261001000002_mmi_beta_links.sql",
  "20261001000001_mmi_guest_trials.sql",
  "20260916000001_medicine_engine_reliability.sql",
  "20260917000001_backend_payment_integrity.sql",
  "20260917000002_backend_attempt_integrity.sql",
]);
console.log(
  `${apply ? "Deploying" : "Planning"} ${names.length} functions for ${project}: ${names.join(", ")}`,
);
function cli(args, combined = false, cwd = root) {
  // Arguments are fixed command words, project ID and validated directory names, never secrets.
  if (args.some((value) => !/^[A-Za-z0-9_./=-]+$/.test(value)))
    throw new Error("Unsafe CLI argument");
  const command = [
    "npx",
    "--yes",
    "supabase@2.117.0",
    ...args,
    "--agent",
    "no",
    "--output-format",
    "text",
  ];
  const result =
    process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", command.join(" ")], {
          cwd,
          encoding: "utf8",
          windowsHide: true,
        })
      : spawnSync(command[0], command.slice(1), {
          cwd,
          encoding: "utf8",
        });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      (result.stderr || result.stdout || "Supabase command failed").trim(),
    );
  return combined ? `${result.stdout}\n${result.stderr}` : result.stdout;
}
try {
  const projects = JSON.parse(cli(["projects", "list", "--output", "json"]));
  if (
    !Array.isArray(projects) ||
    !projects.some((item) => item.id === project || item.ref === project)
  )
    throw new Error("Account does not have access to the configured project");
  const before = JSON.parse(
    cli(["functions", "list", "--project-ref", project, "--output", "json"]),
  );
  const toRetire = retiredFunctions.filter((name) =>
    before.some((item) => (item.slug || item.name) === name),
  );
  console.log(
    `Retired endpoints to remove: ${toRetire.join(", ") || "none present"}`,
  );
  const secrets = JSON.parse(
    cli(["secrets", "list", "--project-ref", project, "--output", "json"]),
  );
  const secretNames = new Set(secrets.map((item) => item.name));
  const required = [
    "MMI_GUEST_LINK_SECRET",
    "OPENAI_API_KEY",
    "ANAM_API_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "RESEND_API_KEY",
    "DEEPGRAM_API_KEY",
  ];
  const missing = required.filter((name) => !secretNames.has(name));
  console.log(
    `Secrets: ${missing.length ? `missing ${missing.join(", ")}` : "required names present (values not inspected)"}`,
  );
  // This project has historical local/remote timestamp differences and schema applied
  // outside the CLI. Fetch the real remote ledger into an isolated work directory;
  // append only this reviewed release, without repairing history or replaying old SQL.
  const tempRoot = join(root, "supabase", ".temp");
  await mkdir(tempRoot, { recursive: true });
  const migrationRoot = await mkdtemp(join(tempRoot, "release-"));
  await mkdir(join(migrationRoot, "supabase", "migrations"), {
    recursive: true,
  });
  await writeFile(
    join(migrationRoot, "supabase", "config.toml"),
    `project_id = "${project}"\n`,
  );
  cli(
    ["migration", "fetch", "--project-ref", project, "--yes"],
    true,
    migrationRoot,
  );
  const remoteFiles = await readdir(
    join(migrationRoot, "supabase", "migrations"),
  );
  const remoteVersions = new Set(remoteFiles.map((name) => name.split("_")[0]));
  for (const name of allowedMigrations) {
    if (!remoteVersions.has(name.split("_")[0]))
      await copyFile(
        join(root, "supabase", "migrations", name),
        join(migrationRoot, "supabase", "migrations", name),
      );
  }
  console.log(
    `Migration baseline: ${remoteVersions.size} recorded remote versions; only the reviewed release migrations may be added.`,
  );
  const preview = cli(
    ["db", "push", "--project-ref", project, "--dry-run", "--skip-vault"],
    true,
    migrationRoot,
  );
  console.log(preview);
  const pending = [
    ...preview.matchAll(/\b(\d{14}_[A-Za-z0-9_-]+\.sql)\b/g),
  ].map((match) => match[1]);
  const unexpected = pending.filter((name) => !allowedMigrations.has(name));
  if (unexpected.length)
    throw new Error(
      `Historical migrations need reconciliation before deployment: ${unexpected.join(", ")}`,
    );
  if (!pending.length && !/up to date|no.*migration|nothing to/i.test(preview))
    throw new Error(
      "Could not determine the pending migration list. Review it manually; no changes applied.",
    );
  if (!apply) {
    console.log(
      "Read-only plan complete. --apply deploys the active functions and removes only the three retired avatar endpoints.",
    );
  } else {
    if (missing.length)
      throw new Error(
        "Required provider configuration is missing; no deployment applied.",
      );
    // Verify local checks immediately before mutation; caller must also perform the documented SQL rehearsal.
    for (const args of [
      [
        "node_modules/vitest/vitest.mjs",
        "run",
        "--config",
        "scripts/vitest-backend.config.ts",
      ],
      [
        "node_modules/typescript/bin/tsc",
        "--noEmit",
        "-p",
        "tsconfig.app.json",
      ],
    ]) {
      const result = spawnSync(process.execPath, args, {
        cwd: root,
        stdio: "inherit",
        windowsHide: true,
      });
      if (result.status !== 0)
        throw new Error("Local checks failed; no deployment applied.");
    }
    console.log(
      cli(
        ["db", "push", "--project-ref", project, "--skip-vault", "--yes"],
        true,
        migrationRoot,
      ),
    );
    console.log(
      cli(
        [
          "functions",
          "deploy",
          ...names,
          "--project-ref",
          project,
          "--use-api",
        ],
        true,
      ),
    );
    for (const name of toRetire) {
      console.log(
        cli(
          ["functions", "delete", name, "--project-ref", project, "--yes"],
          true,
        ),
      );
    }
    const deployed = JSON.parse(
      cli(["functions", "list", "--project-ref", project, "--output", "json"]),
    );
    if (
      deployed.some((item) => retiredFunctions.includes(item.slug || item.name))
    )
      throw new Error(
        "A retired avatar endpoint is still deployed; review removal output.",
      );
    const available = new Set(
      deployed
        .filter((item) => item.status === "ACTIVE")
        .map((item) => item.slug || item.name),
    );
    const absent = names.filter((name) => !available.has(name));
    if (absent.length)
      throw new Error(
        `Post-deployment function inventory incomplete: ${absent.join(", ")}`,
      );
    console.log(
      "All functions report ACTIVE. Authenticated live avatar/payment acceptance remains a separate check.",
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
