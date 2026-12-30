import { describe, expect, test } from 'tstyche';

import { defineResult } from '../../src/defineResult';
import type { Result } from '../../src/Result';

const Kit = defineResult(() => 'failed' as const);

describe('defineResult', () => {
	test('from is sync for a sync function and may be sync or async for an async callback', () => {
		expect(Kit.from(() => 1)).type.toBe<Result<number, 'failed'>>();
		expect(Kit.from(async () => await Promise.resolve(1))).type.toBe<
			Result<number, 'failed'> | Promise<Result<number, 'failed'>>
		>();
		expect(Kit.from(Promise.resolve(1))).type.toBe<
			Promise<Result<number, 'failed'>>
		>();
	});

	test('from treats a function that only throws as sync', () => {
		expect(
			Kit.from((): never => {
				throw new Error('boom');
			}),
		).type.toBe<Result<never, 'failed'>>();
	});

	test('traverse returns an array of the step values', () => {
		expect(Kit.traverse([1], (n) => `${n}`)).type.toBe<
			Result<string[], 'failed'>
		>();
		expect(Kit.traverse([1], async (n) => await Promise.resolve(n))).type.toBe<
			Result<number[], 'failed'> | Promise<Result<number[], 'failed'>>
		>();
		expect(
			Kit.traverse([], (): never => {
				throw new Error('boom');
			}),
		).type.toBe<Result<never[], 'failed'>>();
	});
});
