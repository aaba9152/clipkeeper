for (const filePath of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(filePath);
  } catch {
    // Ignore missing files; worker can still rely on shell env.
  }
}
