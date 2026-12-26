import type { City, IceField, Weather } from "./types";
import type { SimulationRequest, SimulationResponse } from "./worker";

export function simulateInWorker(
  city: City,
  weather: Weather,
  onProgress?: (value: number) => void,
): Promise<IceField> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const finish = () => worker.terminate();

    worker.onmessage = (event: MessageEvent<SimulationResponse>) => {
      const message = event.data;
      if (message.type === "progress") {
        onProgress?.(message.value);
      } else {
        finish();
        resolve(message.field);
      }
    };
    worker.onerror = (event) => {
      finish();
      reject(event.error instanceof Error ? event.error : new Error(event.message));
    };
    worker.onmessageerror = () => {
      finish();
      reject(new Error("engine worker returned a message that could not be decoded"));
    };

    const request: SimulationRequest = { city, weather };
    worker.postMessage(request);
  });
}
