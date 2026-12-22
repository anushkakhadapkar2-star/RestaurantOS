import { closeAppPool } from "@/db";
import { seedDefaultRestaurant } from "./default-restaurant";

async function main() {
  const result = await seedDefaultRestaurant();
  console.log("[db:seed] Seeded default restaurant cleanly:", result);
  await closeAppPool();
}

main().catch(async (err) => {
  console.error("[db:seed] FAILED:", err);
  await closeAppPool().catch(() => undefined);
  process.exit(1);
});
