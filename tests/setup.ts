// Load .env locally; in CI the variables come from the workflow.
import { config } from "dotenv";

config({ quiet: true });

// Never send real email from tests.
delete process.env.SMTP_USER;
delete process.env.SMTP_PASSWORD;
