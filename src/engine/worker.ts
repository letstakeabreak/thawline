import { simulate } from "./ice";
import type { City, IceField, Weather } from "./types";

export interface SimulationRequest {
  city: City;
  weather: Weather;
}

export type SimulationResponse =
  | { type: "progress"; value: number }
  | { type: "done"; field: IceField };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SimulationRequest>) => void) | null;
  postMessage(message: SimulationResponse, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  const field = simulate(event.data.city, event.data.weather, (value) => {
    scope.postMessage({ type: "progress", value });
  });
  const transfer = [
    field.samples.x.buffer,
    field.samples.y.buffer,
    field.samples.edge.buffer,
    field.samples.first.buffer,
    field.ice.buffer,
    field.lit.buffer,
  ] as Transferable[];
  scope.postMessage({ type: "done", field }, transfer);
};
