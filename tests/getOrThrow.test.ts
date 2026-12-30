import { describe, expect, test } from 'bun:test';

import { err, ResultError } from '../src/Result';

const thrown = (run: () => unknown) => {
	try {
		run();
	} catch (error) {
		return error;
	}
	throw new Error('did not throw');
};

describe('getOrThrow', () => {
	test('throws an Error as it is', () => {
		const error = new TypeError('bad');

		expect(thrown(() => err(error).getOrThrow())).toBe(error);
	});

	test('wraps any other value and keeps it as the cause', () => {
		const error = thrown(() => err('bad').getOrThrow());

		expect(error).toBeInstanceOf(ResultError);
		if (error instanceof ResultError) {
			expect(error.cause).toBe('bad');
		}
	});
});
