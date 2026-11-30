import type { ReadinessCheck } from "./readiness-check";

export class HealthService {
  constructor(private readonly database: ReadinessCheck) {}

  live() {
    return { status: "ok" };
  }

  async ready(): Promise<boolean> {
    try {
      await this.database.assertReady();
      return true;
    } catch {
      return false;
    }
  }
}
