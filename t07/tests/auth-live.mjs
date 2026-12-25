import { runChecks } from "./auth-checks.mjs";
try {
  await runChecks(request => fetch(request, { redirect: "manual" }), undefined, true);
} catch (e) {
  console.error("STEP 4 FAIL:", e.message);
  process.exitCode = 1;
}
