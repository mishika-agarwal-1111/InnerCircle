export interface CaptureGateOptions {
  force: boolean;
}

/**
 * Serializes capture cycles so overlapping non-forced interval ticks are skipped
 * while an execution is genuinely in flight, and always clears immediately on settle.
 */
export function createCaptureGate<TOptions extends CaptureGateOptions, TResult>(
  executor: (options: TOptions) => Promise<TResult>,
  skippedResult: TResult,
): {
  run: (options: TOptions) => Promise<TResult>;
  isInFlight: () => boolean;
} {
  let inFlight: Promise<unknown> | null = null;
  let activeToken = 0;

  const track = (promise: Promise<TResult>): Promise<TResult> => {
    const token = ++activeToken;
    inFlight = promise;
    const clear = () => {
      if (activeToken === token) {
        inFlight = null;
      }
    };
    // Register settlement handler BEFORE caller awaits `promise`,
    // so `isInFlight()` is already false on the very line after `await`.
    promise.then(clear, clear);
    return promise;
  };

  const invoke = (options: TOptions): Promise<TResult> => {
    try {
      return Promise.resolve(executor(options));
    } catch (err) {
      return Promise.reject(err);
    }
  };

  const run = (options: TOptions): Promise<TResult> => {
    if (inFlight !== null) {
      if (!options.force) {
        return Promise.resolve(skippedResult);
      }
      const chained = inFlight.then(
        () => invoke(options),
        () => invoke(options),
      );
      return track(chained);
    }

    return track(invoke(options));
  };

  return {
    run,
    isInFlight: () => inFlight !== null,
  };
}
