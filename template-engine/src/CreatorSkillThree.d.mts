export function createSkillStage(options: {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  mode: string;
  colors: [string, string, string];
  imageUrl?: string;
}): Promise<{draw(progress: number): void; dispose(): void}>;
