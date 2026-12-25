import {ownershipChecks} from './ownership-checks.mjs';
await ownershipChecks(req=>fetch(req,{redirect:'manual'}));
