import { describe, expect, test } from 'bun:test';

import { defineResult } from '../src/defineResult';
import { err, ok } from '../src/Result';

const Kit = defineResult((thrown) =>
	thrown instanceof Error ? thrown.message : String(thrown),
);
const fail = (message: string): never => {
	throw new Error(message);
};
// oxlint-disable-next-line typescript/promise-function-async -- Intentionally non-async to verify a throw before a promise exists.
const loadEarly = (): Promise<string> => fail('early');

describe('from', () => {
	test('wraps a sync value and a sync throw', () => {
		expect(Kit.from(() => 1)).toEqual(ok(1));
		expect(Kit.from(() => fail('sync'))).toEqual(err('sync'));
	});

	test('wraps an async function and a promise', async () => {
		expect(await Kit.from(async () => await Promise.resolve('a'))).toEqual(
			ok('a'),
		);
		expect(
			await Kit.from(async () => await Promise.reject(new Error('async'))),
		).toEqual(err('async'));
		expect(await Kit.from(Promise.reject(new Error('rejected')))).toEqual(
			err('rejected'),
		);
	});

	test('catches a throw that happens before the promise exists', () => {
		expect(Kit.from(loadEarly)).toEqual(err('early'));
	});
});

describe('traverse', () => {
	test('collects every value in order', () => {
		expect(Kit.traverse([1, 2], (n) => n * 2)).toEqual(ok([2, 4]));
		expect(Kit.traverse([], (n: number) => n)).toEqual(ok([]));
	});

	test('returns a Result immediately for an empty array even with an async step', () => {
		expect(
			Kit.traverse([], async (n: number) => await Promise.resolve(n)),
		).toEqual(ok([]));
	});

	test('stops at the first failure', async () => {
		const started: number[] = [];
		const result = await Kit.traverse([1, 2, 3], async (n) => {
			started.push(n);

			return await (n === 2
				? Promise.reject(new Error('two'))
				: Promise.resolve(n));
		});

		expect(result).toEqual(err('two'));
		expect(started).toEqual([1, 2]);
	});
});
