import { defineConfig } from "prisma/config";
import config from "./prisma.config";
import { getTestDatabaseUrl } from "./src/database/test-database-url";

export default defineConfig({
    ...config,
    datasource: { url: getTestDatabaseUrl() },
});
