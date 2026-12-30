import { err, ok, Result } from './Result';

type IsAny<T> = 0 extends 1 & T ? true : false;

// A sync source gives a Result. An async callback can still throw before returning a promise
// (or traverse an empty array), so it gives `Result | Promise<Result>`.
// `any` (from `JSON.parse`, say), `unknown`, and `never` (a function that only throws) count as sync.
type Wrapped<T, Value, E> =
	IsAny<T> extends true
		? Result<Value, E>
		: [T] extends [never]
			? Result<Value, E>
			: T extends PromiseLike<unknown>
				? Result<Value, E> | Promise<Result<Value, E>>
				: Result<Value, E>;

const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
	typeof value === 'object' &&
	value !== null &&
	'then' in value &&
	typeof value.then === 'function';

interface From<E> {
	<T>(promise: PromiseLike<T>): Promise<Result<T, E>>;
	<T>(run: () => T): Wrapped<T, Awaited<T>, E>;
}

// Runs `step` on one item at a time and stops at the first failure.
type Traverse<E> = <Item, T>(
	items: readonly Item[],
	step: (item: Item) => T,
) => Wrapped<T, Awaited<T>[], E>;

// Named so the published declarations refer to `typeof Result` instead of copying its types.
export type DefinedResult<E> = typeof Result & {
	from: From<E>;
	traverse: Traverse<E>;
};

export const defineResult = <E>(
	toError: (thrown: unknown) => E,
): DefinedResult<E> => {
	const fail = (thrown: unknown) => err(toError(thrown));
	const settle = async (promise: PromiseLike<unknown>) => {
		try {
			return ok(await promise);
		} catch (error) {
			return fail(error);
		}
	};

	function from<T>(promise: PromiseLike<T>): Promise<Result<T, E>>;
	function from<T>(run: () => T): Wrapped<T, Awaited<T>, E>;
	function from(source: PromiseLike<unknown> | (() => unknown)): unknown {
		if (typeof source !== 'function') {
			return settle(source);
		}

		try {
			const value = source();

			return isPromiseLike(value) ? settle(value) : ok(value);
		} catch (error) {
			return fail(error);
		}
	}

	function traverse<Item, T>(
		items: readonly Item[],
		step: (item: Item) => T,
	): Wrapped<T, Awaited<T>[], E>;
	function traverse(
		items: readonly unknown[],
		step: (item: unknown) => unknown,
	): unknown {
		return Result.combine(items.map((item) => () => from(() => step(item))));
	}

	return { ...Result, from, traverse };
};
