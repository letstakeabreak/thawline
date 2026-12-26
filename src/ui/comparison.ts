import type { Route } from "../engine/types";

export class Comparison {
  private readonly shortestIce: HTMLElement;
  private readonly shortestMinutes: HTMLElement;
  private readonly thawsideIce: HTMLElement;
  private readonly thawsideMinutes: HTMLElement;
  private readonly verdict: HTMLElement;
  private readonly cautionInput: HTMLInputElement;

  constructor(root: HTMLElement, onCaution: (value: number) => void) {
    this.shortestIce = this.must(root, "#shortest-ice");
    this.shortestMinutes = this.must(root, "#shortest-minutes");
    this.thawsideIce = this.must(root, "#thawside-ice");
    this.thawsideMinutes = this.must(root, "#thawside-minutes");
    this.verdict = this.must(root, "#verdict");
    const input = root.querySelector<HTMLInputElement>("#caution");
    if (!input) throw new Error("Missing caution input");
    this.cautionInput = input;
    input.addEventListener("input", () => onCaution(Number(input.value)));
  }

  setCaution(value: number): void {
    this.cautionInput.value = String(Math.min(Math.max(value, 0), 1));
  }

  update(shortest: Route | null, thawside: Route | null): void {
    this.shortestIce.textContent = shortest ? String(Math.round(shortest.icyMetres)) : "-";
    this.shortestMinutes.textContent = shortest ? `${Math.round(shortest.metres).toLocaleString("en-US")} m walk, ${Math.round(shortest.minutes)} min` : "-";
    this.thawsideIce.textContent = thawside ? String(Math.round(thawside.icyMetres)) : "-";
    this.thawsideMinutes.textContent = thawside ? `${Math.round(thawside.metres).toLocaleString("en-US")} m walk, ${Math.round(thawside.minutes)} min` : "-";
    if (!shortest || !thawside) {
      this.verdict.textContent = "No walking route connects A and B.";
      return;
    }
    const extra = Math.round(thawside.metres - shortest.metres);
    const iceDifference = Math.round(shortest.icyMetres - thawside.icyMetres);
    const timePart = extra <= 0 ? "Same distance" : `${extra} m farther`;
    const icePart = iceDifference === 0
      ? "same ice"
      : iceDifference > 0
        ? `${iceDifference} m less ice`
        : `${-iceDifference} m more ice`;
    this.verdict.textContent = `${timePart}, ${icePart}.`;
  }

  private must(root: HTMLElement, selector: string): HTMLElement {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing element ${selector}`);
    return element;
  }
}
