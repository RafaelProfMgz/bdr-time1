export interface ReadinessCheck {
  assertReady(): Promise<void>;
}
