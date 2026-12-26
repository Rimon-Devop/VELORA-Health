import type { PGliteInterface, Transaction } from '@electric-sql/pglite';

/**
 * The part of the `postgres` package that src/server uses, on top of PGlite.
 * The build for the browser edition puts this file in place of that package.
 */
type Row = Record<string, unknown>;
type Runner = Pick<PGliteInterface | Transaction, 'query'>;

class Name {
  constructor(readonly name: string) {}
}
class Json {
  constructor(readonly value: unknown) {}
}

const quote = (name: string) =>
  name
    .split('.')
    .map((part) => `"${part.replaceAll('"', '""')}"`)
    .join('.');

/** One tagged template: a fragment when used inside another one, a query when awaited. */
class Statement implements PromiseLike<Row[]> {
  constructor(
    private readonly runner: () => Runner,
    private readonly strings: TemplateStringsArray,
    private readonly values: unknown[],
  ) {}

  private build(params: unknown[]): string {
    return this.strings.reduce((text, part, index) => {
      const value = this.values[index - 1];
      if (value instanceof Statement) return text + value.build(params) + part;
      if (value instanceof Name) return text + quote(value.name) + part;
      params.push(value instanceof Json ? value.value : value);
      return `${text}$${params.length}${part}`;
    });
  }
  private async run(): Promise<Row[]> {
    const params: unknown[] = [];
    const text = this.build(params);
    return (await this.runner().query<Row>(text, params)).rows;
  }
  then<A = Row[], B = never>(
    done?: ((rows: Row[]) => A | PromiseLike<A>) | null,
    failed?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ) {
    return this.run().then(done, failed);
  }
  catch<B>(failed: (reason: unknown) => B | PromiseLike<B>) {
    return this.run().catch(failed);
  }
}

const tag = (runner: () => Runner) =>
  Object.assign(
    (first: TemplateStringsArray | string, ...values: unknown[]) =>
      typeof first === 'string' ? new Name(first) : new Statement(runner, first, values),
    { json: (value: unknown) => new Json(value) },
  );

let database: PGliteInterface | null = null;
export const setDatabase = (value: PGliteInterface) => {
  database = value;
};

export default function postgres() {
  const db = () => {
    if (!database) throw new Error('The browser database is not open');
    return database;
  };
  return Object.assign(tag(db), {
    begin: <T>(work: (tx: ReturnType<typeof tag>) => Promise<T>) =>
      db().transaction((tx) => work(tag(() => tx))),
    end: async () => {},
  });
}
