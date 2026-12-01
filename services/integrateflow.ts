import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { z } from 'zod';
import * as schema from '../schemas/contracts';

export async function read<T>(response: APIResponse, status: number, contract: z.ZodType<T>) {
  expect(response.status()).toBe(status);
  return contract.parse(await response.json());
}
export class IntegrateFlow {
  constructor(public request: APIRequestContext) {}
  connection(data: z.input<typeof schema.connection>) {
    return this.request
      .post('/api/connections', { data })
      .then((response) => read(response, 201, schema.connectionResponse));
  }
  integration(data: z.input<typeof schema.integration>) {
    return this.request
      .post('/api/integrations', { data })
      .then((response) => read(response, 201, schema.integrationResponse));
  }
  executions(search: string, filter = '') {
    return this.request
      .get('/api/executions', { params: { search, filter } })
      .then((response) => read(response, 200, z.array(schema.executionResponse)));
  }
  async activate(id: string, active = true) {
    return read(
      await this.request.post(`/api/integrations/${id}/activation`, { data: { active } }),
      200,
      schema.integrationResponse,
    );
  }
  async execute(id: string, data: z.input<typeof schema.execution>) {
    return read(
      await this.request.post(`/api/integrations/${id}/execute`, { data }),
      202,
      schema.executionResponse,
    );
  }
}
