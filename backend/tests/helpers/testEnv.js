/**
 * Fake configuration for every test file (loaded through Jest `setupFiles`).
 * Nothing here points at a real service, and the real .env is never read.
 */
const os = require('os');
const path = require('path');

Object.assign(process.env, {
  NODE_ENV: 'test',
  PORT: '0',
  CORS_ORIGIN: 'http://localhost:5173',
  JWT_SECRET: 'test-secret-test-secret-test-secret-test-secret-1234',
  JWT_EXPIRES_IN: '1h',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'testpassword123',
  FIREBASE_PROJECT_ID: 'test-project',
  FIREBASE_CLIENT_EMAIL: 'test@test.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nfake\\n-----END PRIVATE KEY-----\\n',
  FIREBASE_DATABASE_URL: 'https://test.firebaseio.com',
  ANALYTICS_SINK: 'csv',
  ANALYTICS_CSV_PATH: path.join(os.tmpdir(), `queueless_test_events_${process.pid}_${Date.now()}.csv`),
});
delete process.env.MONGO_URI;
delete process.env.SMTP_HOST;
delete process.env.AI_PROVIDER;
delete process.env.AI_API_KEY;
