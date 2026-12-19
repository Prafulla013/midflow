export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const lerp = (from: number, to: number, amount: number): number => from + (to - from) * amount;

export const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const amount = clamp01((value - edge0) / (edge1 - edge0));
  return amount * amount * (3 - 2 * amount);
};

export const easeInOutSine = (amount: number): number => -(Math.cos(Math.PI * clamp01(amount)) - 1) / 2;

export interface SpringState {
  position: number;
  velocity: number;
}

export function stepSpring(state: SpringState, target: number, seconds: number, stiffness = 46): SpringState {
  const damping = 2 * Math.sqrt(stiffness);
  const steps = Math.max(1, Math.ceil(seconds / 0.008));
  const dt = seconds / steps;
  let { position, velocity } = state;
  for (let index = 0; index < steps; index += 1) {
    const acceleration = stiffness * (target - position) - damping * velocity;
    velocity += acceleration * dt;
    position += velocity * dt;
  }
  return { position, velocity };
}

export function creepFloor(elapsedSeconds: number, ceiling = 0.88, halfLifeSeconds = 16): number {
  return ceiling * (1 - Math.pow(0.5, Math.max(0, elapsedSeconds) / halfLifeSeconds));
}

export function visibleTarget(reported: number, elapsedSeconds: number, running: boolean): number {
  if (!running) return clamp01(reported);
  return Math.min(0.97, Math.max(clamp01(reported), creepFloor(elapsedSeconds)));
}
