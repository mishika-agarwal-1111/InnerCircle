import { describe, expect, it } from 'vitest';
import { createCaptureGate } from '../../apps/extension/lib/capture-gate';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('capture-gate', () => {
  it('runs subsequent non-forced ticks after initial force: true capture completes', async () => {
    const calls: boolean[] = [];
    const gate = createCaptureGate(
      async (opts: { force: boolean }) => {
        calls.push(opts.force);
        return { ok: true, count: calls.length };
      },
      { ok: true, count: -1 },
    );

    // Regression test for the Promise-identity bug where cycleInFlight stayed non-null forever
    const first = await gate.run({ force: true });
    expect(first).toEqual({ ok: true, count: 1 });
    expect(gate.isInFlight()).toBe(false);

    const tick1 = await gate.run({ force: false });
    const tick2 = await gate.run({ force: false });
    const tick3 = await gate.run({ force: false });

    expect(tick1).toEqual({ ok: true, count: 2 });
    expect(tick2).toEqual({ ok: true, count: 3 });
    expect(tick3).toEqual({ ok: true, count: 4 });
    expect(calls).toEqual([true, false, false, false]);
  });

  it('skips overlapping non-forced ticks while a capture is genuinely in flight', async () => {
    const pending = deferred<{ ok: boolean; id: number }>();
    let runs = 0;

    const gate = createCaptureGate(
      async (_opts: { force: boolean }) => {
        runs += 1;
        if (runs === 1) return pending.promise;
        return { ok: true, id: runs };
      },
      { ok: true, id: -1 },
    );

    const firstPromise = gate.run({ force: false });
    expect(gate.isInFlight()).toBe(true);

    // Overlapping ticks while first is still running are skipped cleanly
    const skipped1 = await gate.run({ force: false });
    const skipped2 = await gate.run({ force: false });
    expect(skipped1.id).toBe(-1);
    expect(skipped2.id).toBe(-1);
    expect(runs).toBe(1);

    pending.resolve({ ok: true, id: 1 });
    await firstPromise;
    expect(gate.isInFlight()).toBe(false);

    // Next tick after settle executes normally
    const next = await gate.run({ force: false });
    expect(next).toEqual({ ok: true, id: 2 });
    expect(runs).toBe(2);
  });

  it('resets cleanly after a rejected capture so future ticks still run', async () => {
    let attempt = 0;
    const gate = createCaptureGate(
      async (_opts: { force: boolean }) => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error('transient capture failure');
        }
        return { ok: true, attempt };
      },
      { ok: true, attempt: -1 },
    );

    await expect(gate.run({ force: false })).rejects.toThrow('transient capture failure');
    expect(gate.isInFlight()).toBe(false);

    const recovered = await gate.run({ force: false });
    expect(recovered).toEqual({ ok: true, attempt: 2 });
  });

  it('chains force: true calls behind an in-flight capture and resets cleanly afterward', async () => {
    const first = deferred<{ ok: boolean; label: string }>();
    const order: string[] = [];

    const gate = createCaptureGate(
      async (opts: { force: boolean }) => {
        if (!opts.force && order.length === 0) {
          order.push('tick-start');
          const res = await first.promise;
          order.push('tick-end');
          return res;
        }
        order.push(opts.force ? 'force' : 'tick-after');
        return { ok: true, label: opts.force ? 'forced' : 'after' };
      },
      { ok: true, label: 'skipped' },
    );

    const p1 = gate.run({ force: false });
    const p2 = gate.run({ force: true });

    expect(order).toEqual(['tick-start']);
    first.resolve({ ok: true, label: 'first' });

    expect(await p1).toEqual({ ok: true, label: 'first' });
    expect(await p2).toEqual({ ok: true, label: 'forced' });
    expect(order).toEqual(['tick-start', 'tick-end', 'force']);
    expect(gate.isInFlight()).toBe(false);

    const p3 = await gate.run({ force: false });
    expect(p3).toEqual({ ok: true, label: 'after' });
    expect(order).toEqual(['tick-start', 'tick-end', 'force', 'tick-after']);
  });
});
