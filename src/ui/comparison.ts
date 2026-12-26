import type { Route } from "../engine/types";

export class Comparison {
  private readonly shortestIce: HTMLElement;
  private readonly shortestMinutes: HTMLElement;
  private readonly thawlineIce: HTMLElement;
  private readonly thawlineMinutes: HTMLElement;
  private readonly verdict: HTMLElement;
  private readonly cautionInput: HTMLInputElement;

  constructor(root: HTMLElement, onCaution: (value: number) => void) {
    this.shortestIce = this.must(root, "#shortest-ice");
    this.shortestMinutes = this.must(root, "#shortest-minutes");
    this.thawlineIce = this.must(root, "#thawline-ice");
    this.thawlineMinutes = this.must(root, "#thawline-minutes");
    this.verdict = this.must(root, "#verdict");
    const input = root.querySelector<HTMLInputElement>("#caution");
    if (!input) throw new Error("Missing caution input");
    this.cautionInput = input;
    input.addEventListener("input", () => onCaution(Number(input.value)));
  }

  setCaution(value: number): void {
    this.cautionInput.value = String(Math.min(Math.max(value, 0), 1));
  }

  update(shortest: Route | null, thawline: Route | null): void {
    this.shortestIce.textContent = shortest ? String(Math.round(shortest.icyMetres)) : "-";
    this.shortestMinutes.textContent = shortest ? `${Math.round(shortest.minutes)} min` : "-";
    this.thawlineIce.textContent = thawline ? String(Math.round(thawline.icyMetres)) : "-";
    this.thawlineMinutes.textContent = thawline ? `${Math.round(thawline.minutes)} min` : "-";
    if (!shortest || !thawline) {
      this.verdict.textContent = "No walking route connects A and B.";
      return;
    }
    const minuteDifference = Math.round(thawline.minutes - shortest.minutes);
    const iceDifference = Math.round(shortest.icyMetres - thawline.icyMetres);
    const timePart = minuteDifference === 0
      ? "Same time"
      : minuteDifference > 0
        ? `${minuteDifference} min longer`
        : `${-minuteDifference} min faster`;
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
