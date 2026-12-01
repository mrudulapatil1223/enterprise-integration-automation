import { faker } from '@faker-js/faker';
import { randomUUID } from 'node:crypto';

const run = process.env.PW_RUN_ID ?? randomUUID().slice(0, 8);
export function namespace() {
  const prefix = `pw-${run}-${randomUUID()}-`;
  return { prefix, name: (suffix = faker.word.noun()) => prefix + suffix };
}
