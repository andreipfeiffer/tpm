function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name} (see .env.example)`);
  }
  return value;
}

export const config = {
  databaseUrl: required("DATABASE_URL"),
  port: Number(process.env.PORT ?? 3003),
  timeZone: process.env.APP_TZ ?? "Europe/Bucharest",
  cookieSecure: process.env.COOKIE_SECURE === "true",
  sessionDays: Number(process.env.SESSION_DAYS ?? 30),
};
