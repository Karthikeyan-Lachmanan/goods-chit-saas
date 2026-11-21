// Imported first by main.ts so .env is loaded before any module reads process.env.
// Local convenience only; production uses real environment variables / a secrets manager.
if (process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* no .env file */
  }
}
