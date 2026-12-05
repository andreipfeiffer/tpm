import { closeDatabase, prepareDatabase, seed } from "../test/helpers.ts";

export default async function globalSetup() {
  await prepareDatabase();
  await seed();
  await closeDatabase();
}
