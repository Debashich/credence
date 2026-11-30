import { db } from '../apps/api/src/db.js';
import { anchorPending, chosenAnchor } from '../apps/api/src/anchor/index.js';

const anchor = chosenAnchor();
const result = await anchorPending(anchor);
console.log(`${anchor.name}: ${result.added} new records, ${result.published} batches published`);
await db.$disconnect();