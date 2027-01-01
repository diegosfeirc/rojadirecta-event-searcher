import { spawnSync } from "node:child_process";

/**
 * Runs a command in the folder of the package and gives what it printed. It has
 * no terminal, so that drizzle-kit never stops to ask, here or in CI.
 */
const run = (command: string, ...args: string[]) => {
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (error) throw error;
  return { failed: status !== 0, output: stdout + stderr };
};

const findProblem = (): string | undefined => {
  const check = run("drizzle-kit", "check");
  if (check.failed) return `The migrations are not valid.\n${check.output}`;

  // Its exit code is not enough: when a change may be a rename it wants to ask,
  // and without a terminal it writes nothing and still ends with 0.
  const generate = run("drizzle-kit", "generate");
  if (generate.failed || !generate.output.includes("No schema changes")) {
    return `schema.ts has changes without a migration. Run pnpm db:generate and commit the result.\n${generate.output}`;
  }

  const { failed, output } = run("git", "status", "--porcelain", "migrations");
  return failed || output
    ? `Commit the migrations that changed.\n${output}`
    : undefined;
};

const problem = findProblem();
if (problem) {
  console.error(problem);
  process.exitCode = 1;
} else {
  console.log("Every change of schema.ts has its migration.");
}
