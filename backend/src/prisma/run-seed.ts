import {
  db,
} from "./db.ts";

import {
  seed,
} from "./seed.ts";

try {
  await seed();

  console.log(
    "Seed completed",
  );
} finally {
  await db.close();
}