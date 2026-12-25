import {diaryChecks} from "./diary-checks.mjs";
await diaryChecks(req=>fetch(req,{redirect:"manual"}));
