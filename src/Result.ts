// Local copies of three type-fest helpers. Bundling type-fest's declarations into `dist` also
// shipped its global `SymbolConstructor.observable` augmentation to every consumer.
// oxlint-disable-next-line max-classes-per-file -- ResultError, Ok, and Err are the tightly coupled classes of Result.
type UnknownRecord = Record<PropertyKey, unknown>;
type Simplify<T> = { [K in keyof T]: T[K] } & Record<never, never>;
type Promisable<T> = T | PromiseLike<T>;

// One handler per branch. `match` returns the union of the two handlers' return types.
interface MatchHandlers<T, E, A, B> {
	ok: (value: T) => A;
	err: (error: E) => B;
}

// Type-only key for the phantom parameters. It has no runtime value, and as a symbol it stays out
// of string-keyed autocomplete.
declare const phantom: unique symbol;

/** Thrown by `getOrThrow` when the error is not an `Error`. The original value is in `cause`. */
export class ResultError extends Error {
	override readonly name = 'ResultError';

	constructor(cause: unknown) {
		super('getOrThrow was called on an Err', { cause });
	}
}

// `E` is a phantom parameter: it exists only in the type, so a bare `Ok` still carries an error type.
// `declare` emits no runtime property. The optional property makes `Ok<number, string>` and
// `Ok<number, number>` different types, and keeps `Ok<number, never>` assignable to both.
export class Ok<out T, out E = never> {
	declare readonly [phantom]?: E;
	readonly isOk = true;
	readonly value: T;

	constructor(value: T) {
		this.value = value;
	}

	getOrThrow() {
		return this.value;
	}

	merge(): T | E {
		return this.value;
	}

	/** Calls `handlers.ok` with the value and returns its result. */
	match<A, B>(handlers: MatchHandlers<T, E, A, B>): A | B {
		return handlers.ok(this.value);
	}
}

// `T` is a phantom parameter: it exists only in the type, so a bare `Err` still carries a success type.
// `declare` emits no runtime property. `Err<never, E>` stays assignable to `Err<number, E>`.
export class Err<out T, out E> {
	declare readonly [phantom]?: T;
	readonly isOk = false;
	readonly error: E;

	constructor(error: E) {
		this.error = error;
	}

	/** Throws the error. A value that is not an `Error` is wrapped in a `ResultError` as its `cause`. */
	getOrThrow(): never {
		if (this.error instanceof Error) {
			throw this.error;
		}

		throw new ResultError(this.error);
	}

	merge(): T | E {
		return this.error;
	}

	/** Calls `handlers.err` with the error and returns its result. */
	match<A, B>(handlers: MatchHandlers<T, E, A, B>): A | B {
		return handlers.err(this.error);
	}
}

export type Result<T, E = never> = Ok<T, E> | Err<T, E>;

export function ok(): Ok<undefined>;
export function ok<T>(value: T): Ok<T>;
export function ok(value?: unknown) {
	return new Ok(value);
}

export function err(): Err<never, undefined>;
export function err<E>(error: E): Err<never, E>;
export function err(error?: unknown) {
	return new Err<never, unknown>(error);
}

type UnknownResult = Result<unknown, unknown>;
type UnknownHandlers = MatchHandlers<unknown, unknown, unknown, unknown>;
type MatchArgs = [UnknownResult, UnknownHandlers] | [UnknownHandlers];

type OkValue<TEntry> = TEntry extends Result<infer TOk, unknown> ? TOk : never;

// Tuples keep their shape but drop `readonly`. Records keep only string keys, as `Object.keys` does.
type MappedOkValues<T> = T extends readonly unknown[]
	? { -readonly [i in keyof T]: OkValue<T[i]> }
	: Simplify<{ [K in keyof T as K extends symbol ? never : K]: OkValue<T[K]> }>;

type EntryKeys<T> = T extends readonly unknown[]
	? number
	: Exclude<keyof T, symbol>;

// No entries means no possible Err, so the error type is `never`, not `unknown`.
type GetErrValue<T, TEntries = T[EntryKeys<T> & keyof T]> = [TEntries] extends [
	never,
]
	? never
	: TEntries extends Result<unknown, infer TErr>
		? TErr
		: never;

// Each entry may be a Result, a Promise of one, or a function returning either.
type MappedReturnType<T> = {
	[i in keyof T]: Awaited<T[i] extends () => infer TReturn ? TReturn : T[i]>;
};

type SyncEntry = UnknownResult | (() => UnknownResult);
type AnyEntry = Promisable<UnknownResult> | (() => Promisable<UnknownResult>);

type SyncTuple = readonly SyncEntry[];
type SyncRecord = Record<string, SyncEntry>;
type AnyTuple = readonly AnyEntry[];
type AnyRecord = Record<string, AnyEntry>;

type EntryReturn<TEntry> = TEntry extends () => infer TReturn
	? TReturn
	: TEntry;

// True only when the entry is always a promise. A `Result | Promise<Result>` entry is not.
type IsDefinitelyPromise<TEntry> = [EntryReturn<TEntry>] extends [
	PromiseLike<unknown>,
]
	? true
	: false;

type DefinitePromiseFlags<T> = { [i in keyof T]: IsDefinitelyPromise<T[i]> };

type HasDefinitePromise<T> = T extends readonly unknown[]
	? true extends DefinitePromiseFlags<T>[number]
		? true
		: false
	: true extends DefinitePromiseFlags<T>[keyof T]
		? true
		: false;

// A definite promise forces a Promise. A maybe-promise entry gives Result | Promise<Result>.
type Pending<T, TResult> =
	HasDefinitePromise<T> extends true
		? Promise<TResult>
		: TResult | Promise<TResult>;

const isPromiseLike = (value: unknown): value is PromiseLike<UnknownResult> =>
	((typeof value === 'object' && value !== null) ||
		typeof value === 'function') &&
	'then' in value &&
	typeof value.then === 'function';

// Sync entries only: returns a Result.
/**
 * Combines a tuple or record of Results, or of functions returning them.
 * Entries are handled in order, one at a time: a function is not called, and the next entry is not
 * awaited, until the previous one has resolved to Ok. The first Err is returned and ends the run.
 * Promises that were already created before the call are already running.
 * If the run ends before reaching one of them, its rejection is ignored.
 */
function combine<const TResultsTuple extends SyncTuple>(
	results: TResultsTuple,
): Result<
	MappedOkValues<MappedReturnType<TResultsTuple>>,
	GetErrValue<MappedReturnType<TResultsTuple>>
>;

function combine<TResultsRecord extends SyncRecord>(
	results: TResultsRecord,
): Result<
	MappedOkValues<MappedReturnType<TResultsRecord>>,
	GetErrValue<MappedReturnType<TResultsRecord>>
>;

// At least one entry may be a promise: returns a Promise, or Result | Promise when a promise is only possible.
function combine<const TResultsTuple extends AnyTuple>(
	results: TResultsTuple,
): Pending<
	TResultsTuple,
	Result<
		MappedOkValues<MappedReturnType<TResultsTuple>>,
		GetErrValue<MappedReturnType<TResultsTuple>>
	>
>;

function combine<TResultsRecord extends AnyRecord>(
	results: TResultsRecord,
): Pending<
	TResultsRecord,
	Result<
		MappedOkValues<MappedReturnType<TResultsRecord>>,
		GetErrValue<MappedReturnType<TResultsRecord>>
	>
>;

function combine(results: AnyTuple | AnyRecord): unknown {
	const isTuple = Array.isArray(results);
	const entries: (readonly [PropertyKey, AnyEntry])[] = isTuple
		? results.map((entry, index) => [index, entry] as const)
		: Object.entries(results);
	const unwrappedOkValues: unknown[] | UnknownRecord = isTuple ? [] : {};

	const collect = (key: PropertyKey, value: unknown) => {
		if (Array.isArray(unwrappedOkValues)) {
			unwrappedOkValues.push(value);
		} else {
			unwrappedOkValues[key] = value;
		}
	};

	// Runs entries in order. Stays sync until an entry is a promise, then continues as a promise.
	const run = (start: number): UnknownResult | Promise<UnknownResult> => {
		for (let index = start; index < entries.length; index += 1) {
			const current = entries[index];
			if (current === undefined) {
				break;
			}
			const [key, entry] = current;
			const pending = typeof entry === 'function' ? entry() : entry;

			if (isPromiseLike(pending)) {
				const settle = async () => {
					const result = await pending;
					if (!result.isOk) {
						return result;
					}

					collect(key, result.value);

					return await run(index + 1);
				};

				return settle();
			}

			if (!pending.isOk) {
				return pending;
			}

			collect(key, pending.value);
		}

		return ok(unwrappedOkValues);
	};

	// An early Err skips later entries. Without a handler, a skipped promise that rejects is unhandled.
	for (const [, entry] of entries) {
		if (entry instanceof Promise) {
			entry.catch(() => null);
		}
	}

	return run(0);
}

/**
 * Matches a Result by branch, the same as `result.match(handlers)`.
 * A handler that throws propagates the thrown value unchanged.
 */
function match<T, E, A, B>(
	result: Result<T, E>,
	handlers: MatchHandlers<T, E, A, B>,
): A | B;

/**
 * Returns a function that matches a Result by branch, for pipes and `map`.
 * `Result.match(handlers)(result)` is the same as `result.match(handlers)`.
 */
function match<T, E, A, B>(
	handlers: MatchHandlers<T, E, A, B>,
): (result: Result<T, E>) => A | B;

function match(...args: MatchArgs): unknown {
	return args.length === 2
		? args[0].match(args[1])
		: (result: UnknownResult) => result.match(args[0]);
}

export const Result = { combine, match } as const;
