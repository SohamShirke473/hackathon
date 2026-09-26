// Test-only placeholders satisfy template logger configuration. No live services are contacted.
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "fatal";
process.env.DATABASE_URL = "postgresql://test:test@database.invalid/test";
process.env.CLERK_PUBLISHABLE_KEY = "test-only-placeholder";
process.env.CLERK_SECRET_KEY = "test-only-placeholder";
