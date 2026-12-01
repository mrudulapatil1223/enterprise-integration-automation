import type { Page } from '@playwright/test';

export class WorkspaceTable {
  constructor(private page: Page) {}
  row(value: string) {
    return this.page.getByTestId('resource-row').filter({ hasText: value });
  }
  async search(value: string) {
    await this.page.getByLabel('Search').fill(value);
  }
}
