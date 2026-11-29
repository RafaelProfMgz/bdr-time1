export const ATRASO_SKELETON_MS = 400;

export function deveExibirSkeleton(
  decorridoMs: number,
  atrasoMs = ATRASO_SKELETON_MS,
): boolean {
  return decorridoMs >= atrasoMs;
}
