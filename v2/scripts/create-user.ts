// Creates a user (there is no sign-up page).
//   npm run user:create -- --email someone@example.com [--currency EUR]
// The password is read from the TPM_PASSWORD environment variable or prompted for.
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { createUser } from "../src/data/users.ts";
import { pool } from "../src/db/client.ts";
import { isCurrency } from "../src/lib/statuses.ts";

const { values } = parseArgs({ options: { email: { type: "string" }, currency: { type: "string", default: "RON" } } });
if (!values.email || !isCurrency(values.currency)) {
  console.error("Usage: npm run user:create -- --email someone@example.com [--currency RON|EUR]");
  process.exit(2);
}
let password = process.env.TPM_PASSWORD ?? "";
if (!password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  password = await rl.question("Password (min. 8 characters): ");
  rl.close();
}
if (password.length < 8) {
  console.error("The password needs at least 8 characters.");
  process.exit(2);
}
const id = await createUser(values.email, password, values.currency);
await pool.end();
console.log(`Created user ${values.email} (id ${id}).`);
