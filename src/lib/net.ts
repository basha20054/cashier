"use client";

/** Races a server action against a timeout so weak ("lie-fi") mobile connections fall back to offline storage instead of hanging. */
export function withNetworkTimeout<T>(promise: Promise<T>, ms = 6500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("NETWORK_TIMEOUT")), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
