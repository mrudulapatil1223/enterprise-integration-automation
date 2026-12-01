# Test scenarios

| ID prefix | Coverage                                                                                      |
| --------- | --------------------------------------------------------------------------------------------- |
| UI        | Sign-in, role-specific controls, filtering, locking and message publishing                    |
| SEC       | Cookie enforcement, logout, expiry, permission checks and error consistency                   |
| CON       | Connection types, validation, updates, locks, connectivity and references                     |
| INT       | Mapping and references, validation, state, activation and deletion                            |
| MSG       | Delivery outcomes, bounded retries, dead letters, atomic validation and concurrent duplicates |
| EXE       | Execution retries, masking and exhausted attempts                                             |
| DB        | Record integrity, rollback, uniqueness, cleanup and execution persistence                     |
| E2E       | Browser-driven integration lifecycle, monitoring and PostgreSQL verification                  |

Run `npx playwright test --list` for the exact current scenario inventory and browser combinations.
