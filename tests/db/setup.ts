import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import type { TestProject } from 'vitest/node';
import { migrate } from '../../scripts/migrate';

declare module 'vitest' {
  interface ProvidedContext {
    adminUrl: string;
    appUrl: string;
  }
}

/** Builds a clean database from the migrations for every run and drops it afterwards. */
export default async function setup(project: TestProject) {
  const root = new URL(process.env.TEST_ADMIN_URL ?? 'postgres://postgres:postgres@127.0.0.1:54329/postgres');
  const name = `velora_test_${randomBytes(4).toString('hex')}`;
  const server = postgres(root.href, { max: 1, onnotice: () => {} });
  await server`create database ${server(name)}`;

  const admin = new URL(root);
  admin.pathname = `/${name}`;
  await migrate(admin.href, () => {});
  // A login that has exactly the privileges of the application role.
  await server.unsafe(`create role ${name} login password 'test' in role velora_app`);
  const app = new URL(admin);
  app.username = name;
  app.password = 'test';
  project.provide('adminUrl', admin.href);
  project.provide('appUrl', app.href);

  return async () => {
    await server`drop database ${server(name)} with (force)`;
    await server`drop role ${server(name)}`;
    await server.end();
  };
}
