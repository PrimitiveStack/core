import { describe, expect, test } from 'tstyche';

import { err, ok, Result } from '../../src/Result';
import type { Err, Ok } from '../../src/Result';

declare const maybe: Result<number, string> | Promise<Result<number, string>>;
declare const result: Result<number, string>;

// A bare ok() or err() must not turn the other type parameter into unknown.
declare function passThrough<T, E>(result: Result<T, E>): Result<T, E>;

describe('phantom parameters', () => {
	test('Ok carries its error type', () => {
		expect<Ok<number, string>>().type.not.toBe<Ok<number, number>>();
		expect<Ok<number, string>>().type.not.toBeAssignableTo<
			Ok<number, number>
		>();
	});

	test('Ok<T, never> is assignable to Ok<T, E> for any E', () => {
		expect<Ok<number>>().type.toBeAssignableTo<Ok<number, string>>();
		expect<Ok<number>>().type.toBeAssignableTo<Ok<number, number>>();
	});

	test('Err carries its success type', () => {
		expect<Err<number, string>>().type.not.toBe<Err<string, string>>();
		expect<Err<number, string>>().type.not.toBeAssignableTo<
			Err<string, string>
		>();
	});

	test('Err<never, E> is assignable to Err<T, E> for any T', () => {
		expect<Err<never, string>>().type.toBeAssignableTo<Err<number, string>>();
		expect<Err<never, string>>().type.toBeAssignableTo<Err<string, string>>();
	});
});

describe('ok and err', () => {
	test('are assignable to a matching Result<T, E>', () => {
		expect(ok(1)).type.toBeAssignableTo<Result<number, string>>();
		expect(err('x')).type.toBeAssignableTo<Result<number, string>>();
	});

	test('reject a wrong success type', () => {
		// @ts-expect-error Type 'Ok<string, never>' is not assignable to type 'Result<number, string>'
		const wrong: Result<number, string> = ok('x');

		expect(wrong).type.toBe<Result<number, string>>();
	});

	test('reject a wrong error type', () => {
		// @ts-expect-error Type 'Err<never, number>' is not assignable to type 'Result<number, string>'
		const wrong: Result<number, string> = err(1);

		expect(wrong).type.toBe<Result<number, string>>();
	});

	test('a Result with another error type is not assignable', () => {
		expect<Result<number, string>>().type.not.toBeAssignableTo<
			Result<number, number>
		>();
	});
});

describe('Result defaults', () => {
	test('Result error type defaults to never', () => {
		expect<Result<number>>().type.toBe<Result<number>>();
	});
});

describe('phantom keys', () => {
	test('do not appear among the string keys', () => {
		expect<Extract<keyof Ok<number, string>, string>>().type.toBe<
			'isOk' | 'value' | 'getOrThrow' | 'merge' | 'match'
		>();
		expect<Extract<keyof Err<number, string>, string>>().type.toBe<
			'isOk' | 'error' | 'getOrThrow' | 'merge' | 'match'
		>();
	});
});

describe('merge', () => {
	test('returns the success or the error type', () => {
		expect<ReturnType<Result<number, string>['merge']>>().type.toBe<
			number | string
		>();
	});
});

describe('Result passed through a generic function', () => {
	test('a bare ok() keeps the error type assignable', () => {
		const fromOk = passThrough(ok(1));

		expect(fromOk).type.toBeAssignableTo<Result<number, string>>();
	});

	test('a bare err() keeps the success type assignable', () => {
		const fromErr = passThrough(err('x'));

		expect(fromErr).type.toBeAssignableTo<Result<number, string>>();
	});
});

describe('Result.combine with sync entries', () => {
	test('only Ok entries have error type never', () => {
		const allOk = Result.combine([ok(1), () => ok('x')] as const);

		expect(allOk).type.toBe<Result<[number, string]>>();
	});

	test('an Ok and an Err keep the Err error type', () => {
		const mixed = Result.combine([ok(1), err('boom' as const)] as const);

		expect(mixed).type.toBe<Result<[number, never], 'boom'>>();
		expect(mixed).type.not.toBe<Result<[number, never], 'other'>>();
	});

	test('a record gives the same result', () => {
		const record = Result.combine({ a: ok(1), b: err('boom' as const) });

		expect(record).type.toBe<Result<{ a: number; b: never }, 'boom'>>();
	});

	test('is assignable to a Result with a wider error type', () => {
		const allOk = Result.combine([ok(1), ok(2)] as const);

		expect(allOk).type.toBeAssignableTo<Result<[number, number], string>>();
	});
});

describe('Result.combine edge cases', () => {
	test('an empty tuple cannot fail', () => {
		expect(Result.combine([] as const)).type.toBe<Result<[]>>();
	});

	test('an empty record cannot fail', () => {
		// oxlint-disable-next-line typescript/no-generated-empty-object-type -- Asserts an empty record produces an empty object type.
		expect(Result.combine({})).type.toBe<Result<Record<never, never>>>();
	});

	test('symbol keys are not part of the record result', () => {
		const key = Symbol('key');
		const record = Result.combine({ [key]: err('skipped' as const), a: ok(1) });

		expect(record).type.toBe<Result<{ a: number }>>();
	});
});

describe('Result.combine with promises', () => {
	test('a promise entry returns a Promise', () => {
		const value = Result.combine([
			ok(1),
			Promise.resolve(err('boom' as const)),
		] as const);

		expect(value).type.toBe<Promise<Result<[number, never], 'boom'>>>();
	});

	test('a function returning a promise returns a Promise', () => {
		const getter = Result.combine([
			async () => await Promise.resolve(ok(1)),
		] as const);

		expect(getter).type.toBe<Promise<Result<[number]>>>();
	});

	test('a record with a promise returns a Promise', () => {
		const record = Result.combine({
			a: ok(1),
			b: Promise.resolve(err('boom' as const)),
		});

		expect(record).type.toBe<
			Promise<Result<{ a: number; b: never }, 'boom'>>
		>();
	});

	test('an entry that may be a promise returns Result | Promise<Result>', () => {
		const value = Result.combine([ok(true), maybe] as const);

		expect(value).type.toBe<
			| Result<[boolean, number], string>
			| Promise<Result<[boolean, number], string>>
		>();
	});

	test('a sync call is not a Promise', () => {
		const value = Result.combine([ok(1), ok(2)] as const);

		expect(value).type.not.toBeAssignableTo<Promise<unknown>>();
	});
});

describe('match', () => {
	test('the return type is the union of the two handler return types', () => {
		const output = result.match({
			ok: (value) => value.toFixed(2),
			err: (error) => error.length,
		});

		expect(output).type.toBe<string | number>();
	});

	test('the ok handler receives T and the err handler receives E', () => {
		result.match({
			// A number has no toUpperCase, so this handler must not compile.
			// @ts-expect-error Property 'toUpperCase' does not exist
			// oxlint-disable-next-line typescript/no-unsafe-return, typescript/no-unsafe-call -- Intentional @ts-expect-error type test.
			ok: (value) => value.toUpperCase(),
			// A string has no toFixed, so this handler must not compile.
			// @ts-expect-error Property 'toFixed' does not exist
			// oxlint-disable-next-line typescript/no-unsafe-return, typescript/no-unsafe-call -- Intentional @ts-expect-error type test.
			err: (error) => error.toFixed(2),
		});
	});

	test('omitting a handler does not compile', () => {
		// A handler is missing, so the call must not compile.
		// @ts-expect-error Property 'err' is missing
		result.match({ ok: (value: number) => value });
		// @ts-expect-error Property 'ok' is missing
		result.match({ err: (error: string) => error });
	});

	test('works on an unnarrowed Result<T, E>', () => {
		const output = result.match({
			ok: (value) => value + 1,
			err: (error) => error.length,
		});

		expect(output).type.toBe<number>();
	});

	test('the data-first form returns the union of the two handler return types', () => {
		const output = Result.match(result, {
			ok: (value) => value.toFixed(2),
			err: (error) => error.length,
		});

		expect(output).type.toBe<string | number>();
	});

	test('the data-first form types the handlers with T and E', () => {
		Result.match(result, {
			// A number has no toUpperCase, so this handler must not compile.
			// @ts-expect-error Property 'toUpperCase' does not exist
			// oxlint-disable-next-line typescript/no-unsafe-return, typescript/no-unsafe-call -- Intentional @ts-expect-error type test.
			ok: (value) => value.toUpperCase(),
			// A string has no toFixed, so this handler must not compile.
			// @ts-expect-error Property 'toFixed' does not exist
			// oxlint-disable-next-line typescript/no-unsafe-return, typescript/no-unsafe-call -- Intentional @ts-expect-error type test.
			err: (error) => error.toFixed(2),
		});
	});

	test('the data-first form rejects a missing handler', () => {
		// A handler is missing, so the call must not compile.
		// @ts-expect-error Argument of type '{ ok: (value: number) => number; }' is not assignable
		Result.match(result, { ok: (value: number) => value });
	});

	test('the data-last form returns a function from Result<T, E>', () => {
		const toText = Result.match({
			ok: (value: number) => value.toFixed(2),
			err: (error: string) => error.toUpperCase(),
		});

		expect(toText).type.toBe<(result: Result<number, string>) => string>();
	});

	test('the data-last form infers T and E from where it is used', () => {
		const texts = [result].map(
			Result.match({
				ok: (value) => value.toFixed(2),
				err: (error) => error.toUpperCase(),
			}),
		);

		expect(texts).type.toBe<string[]>();
	});

	test('the data-last form rejects a missing handler', () => {
		// A handler is missing, so the call must not compile.
		// @ts-expect-error Argument of type '{ ok: (value: number) => number; }' is not assignable
		Result.match({ ok: (value: number) => value });
	});
});
