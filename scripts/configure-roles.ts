/** Applies DB_APP_PASSWORD / DB_SYSTEM_PASSWORD to the runtime roles using DATABASE_URL. */
import "dotenv/config";
import { configureRuntimeRoles } from "./lib/db-roles";

const { DATABASE_URL, DB_APP_PASSWORD, DB_SYSTEM_PASSWORD } = process.env;
if (!DATABASE_URL || !DB_APP_PASSWORD || !DB_SYSTEM_PASSWORD) {
  console.error("DATABASE_URL, DB_APP_PASSWORD and DB_SYSTEM_PASSWORD are required");
  process.exit(1);
}
configureRuntimeRoles(DATABASE_URL, { app: DB_APP_PASSWORD, system: DB_SYSTEM_PASSWORD })
  .then(() => console.log("Runtime roles configured"))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
