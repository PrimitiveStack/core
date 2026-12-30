import { describe, expect, test } from 'bun:test';

import { err, ok, Result } from '../src/Result';

const isPromise = (value: unknown) =>
	typeof value === 'object' &&
	value !== null &&
	'then' in value &&
	typeof value.then === 'function';

const caught = (run: () => unknown) => {
	try {
		run();
	} catch (error) {
		return error;
	}
	return null;
};

describe('ok and err at runtime', () => {
	test('phantom parameters add no runtime property', () => {
		expect(Object.keys(ok(1))).toEqual(['isOk', 'value']);
		expect(Object.keys(err('x'))).toEqual(['isOk', 'error']);
	});
});

describe('merge', () => {
	test('returns the value of an Ok and the error of an Err', () => {
		expect(ok(1).merge()).toBe(1);
		expect(err('x').merge()).toBe('x');
	});
});

describe('Result.combine with sync entries', () => {
	test('an empty input is Ok', () => {
		expect(Result.combine([])).toEqual(ok([]));
		expect(Result.combine({})).toEqual(ok({}));
	});

	test('ignores symbol keys in a record', () => {
		const key = Symbol('key');
		const result = Result.combine({ [key]: err('skipped'), a: ok(1) });

		expect(result.isOk && result.value).toEqual({ a: 1 });
	});

	test('returns a plain Result, not a Promise', () => {
		const result = Result.combine([ok(1), () => ok(2)] as const);

		expect(isPromise(result)).toBe(false);
		expect(result.isOk && result.value).toEqual([1, 2]);
	});

	test('keeps record keys', () => {
		const result = Result.combine({ a: ok(1), b: ok('x') });

		expect(result.isOk && result.value).toEqual({ a: 1, b: 'x' });
	});

	test('returns the first Err and does not call later getters', () => {
		let called = false;
		const result = Result.combine([
			() => err('boom'),
			() => {
				called = true;
				return ok(2);
			},
		] as const);

		expect(result.isOk).toBe(false);
		expect(!result.isOk && result.error).toBe('boom');
		expect(called).toBe(false);
	});
});

describe('Result.combine with promises', () => {
	test('returns a Promise when an entry is a promise', async () => {
		const pending = Result.combine([ok(1), Promise.resolve(ok(2))] as const);

		expect(isPromise(pending)).toBe(true);

		const result = await pending;

		expect(result.isOk && result.value).toEqual([1, 2]);
	});

	test('returns the Err from a promise', async () => {
		const result = await Result.combine([
			ok(1),
			Promise.resolve(err('boom')),
		] as const);

		expect(result.isOk).toBe(false);
		expect(!result.isOk && result.error).toBe('boom');
	});

	test('keeps entry order when sync and promise entries are mixed', async () => {
		const result = await Result.combine([
			ok(1),
			async () => await Promise.resolve(ok(2)),
			ok(3),
		] as const);

		expect(result.isOk && result.value).toEqual([1, 2, 3]);
	});

	test('does not call later getters after an Err from a promise', async () => {
		let called = false;
		const result = await Result.combine([
			async () => await Promise.resolve(err('late')),
			() => {
				called = true;
				return ok(2);
			},
		] as const);

		expect(result.isOk).toBe(false);
		expect(called).toBe(false);
	});

	test('keeps record keys with a promise entry', async () => {
		const result = await Result.combine({
			a: ok(1),
			b: Promise.resolve(ok('x')),
		});

		expect(result.isOk && result.value).toEqual({ a: 1, b: 'x' });
	});

	test('an entry typed as maybe-a-promise that is sync returns a plain Result', () => {
		const maybe: Result<number, string> | Promise<Result<number, string>> =
			ok(1);
		const result = Result.combine([maybe] as const);

		expect(isPromise(result)).toBe(false);
	});

	test('awaits a callable thenable entry', async () => {
		const fnWithThen: PromiseLike<Result<number, string>> = Object.assign(
			() => 0,
			{
				// oxlint-disable-next-line unicorn/no-thenable -- Regression test specifically verifies callable thenables are awaited.
				async then<TResult1 = Result<number, string>>(
					onFulfilled?:
						| ((
								value: Result<number, string>,
						  ) => TResult1 | PromiseLike<TResult1>)
						| null,
				) {
					const value = ok(5);
					return await Promise.resolve(
						onFulfilled ? onFulfilled(value) : value,
					);
				},
			},
		);
		const result = await Result.combine([() => fnWithThen, ok(2)] as const);

		expect(result).toEqual(ok([5, 2]));
	});
});

describe('match', () => {
	const handlers = {
		ok: (value: number) => value * 10,
		err: (error: string) => error.length,
	};

	test('ok calls the ok handler with the value', () => {
		expect(ok(2).match({ ok: (value) => value * 10, err: () => 0 })).toBe(20);
	});

	test('err calls the err handler with the error', () => {
		expect(
			err('abc').match({ ok: () => 0, err: (error) => error.length }),
		).toBe(3);
	});

	test('calls only the handler for the branch the Result holds', () => {
		const calls: string[] = [];

		ok(1).match({ ok: () => calls.push('ok'), err: () => calls.push('err') });
		err('x').match({
			ok: () => calls.push('ok'),
			err: () => calls.push('err'),
		});

		expect(calls).toEqual(['ok', 'err']);
	});

	test('works on a Result that has not been narrowed', () => {
		const results: Result<number, string>[] = [ok(1), err('x')];
		const labels = results.map((result) =>
			result.match({
				ok: (value) => `ok ${value}`,
				err: (error) => `err ${error}`,
			}),
		);

		expect(labels).toEqual(['ok 1', 'err x']);
	});

	test('await resolves an async handler, so no matchAsync is needed', async () => {
		const output = await ok(2).match({
			ok: async (value) => await Promise.resolve(value * 10),
			err: async () => await Promise.resolve(0),
		});

		expect(output).toBe(20);
	});

	test('a throwing handler propagates its thrown value unchanged', () => {
		const thrown = { status: 400 };
		const throwing = (): never => {
			// oxlint-disable-next-line typescript/only-throw-error -- Verifies non-Error thrown values propagate unchanged.
			throw thrown;
		};

		expect(caught(() => ok(1).match({ ok: throwing, err: () => 0 }))).toBe(
			thrown,
		);
		expect(caught(() => err('x').match({ ok: () => 0, err: throwing }))).toBe(
			thrown,
		);
		expect(
			caught(() => Result.match(err('x'), { ok: () => 0, err: throwing })),
		).toBe(thrown);
	});

	test('Result.match(result, handlers) gives the same result as the method', () => {
		expect(Result.match(ok(2), handlers)).toBe(20);
		expect(Result.match(err('abc'), handlers)).toBe(3);
	});

	test('Result.match(handlers)(result) gives the same result as the method', () => {
		const toNumber = Result.match(handlers);

		expect(toNumber(ok(2))).toBe(20);
		expect(toNumber(err('abc'))).toBe(3);
	});

	test('the data-last form works inside map', () => {
		const results: Result<number, string>[] = [ok(2), err('abc')];

		expect(results.map(Result.match(handlers))).toEqual([20, 3]);
	});
});

describe('Result.combine with promises it never reaches', () => {
	test('a later rejection is not left unhandled', async () => {
		const unhandled: unknown[] = [];
		const record = (reason: unknown) => {
			unhandled.push(reason);
		};
		process.on('unhandledRejection', record);

		const later = Promise.reject(new Error('late'));
		const result = await Result.combine([Promise.resolve(err('first')), later]);
		await Bun.sleep(20);
		process.off('unhandledRejection', record);

		expect(result).toEqual(err('first'));
		expect(unhandled).toEqual([]);
	});
});
