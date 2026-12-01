import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { z } from 'zod';
import * as schema from '../../schemas/contracts';
import './styles.css';

type Role = (typeof schema.roles)[number];
type Tab = 'Connections' | 'Integrations' | 'Executions' | 'Messages';
type Connection = z.infer<typeof schema.connectionResponse>;
type Integration = z.infer<typeof schema.integrationResponse>;
type Execution = z.infer<typeof schema.executionResponse>;
type Message = { id: string; status: string; attempts: number; history: string[] };
type Row = Connection | Integration | Execution | Message;
const tabs: Tab[] = ['Connections', 'Integrations', 'Executions', 'Messages'];
const filters: Record<Tab, readonly string[]> = {
  Connections: schema.connectionTypes,
  Integrations: ['true', 'false'],
  Executions: schema.statuses,
  Messages: ['Pending', 'Retrying', 'Succeeded', 'Dead Letter'],
};
class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (response.status === 204 || (response.status === 202 && !response.headers.get('content-type')))
    return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new RequestError(response.status, data.error.message);
  return data as T;
}
function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('Connections');
  const [rows, setRows] = useState<Row[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<Connection | Integration | 'new' | null>(null);
  const [running, setRunning] = useState<Integration | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const admin = role === 'admin';
  const operator = role === 'operator' || admin;

  useEffect(() => {
    api<{ role: Role }>('session')
      .then((session) => setRole(session.role))
      .catch((err: unknown) => {
        if (!(err instanceof RequestError && err.status === 401))
          setError('Could not check your session');
      })
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!role) return;
    let current = true;
    const load = async () => {
      try {
        const params = new URLSearchParams({ search, filter });
        const result = await api<Row[]>(tab.toLowerCase() + '?' + params);
        if (current) setRows(result);
      } catch (err) {
        if (!current) return;
        if (err instanceof RequestError && err.status === 401) setRole(null);
        setError(err instanceof Error ? err.message : 'Request failed');
      }
    };
    void load();
    const interval = ['Executions', 'Messages'].includes(tab)
      ? window.setInterval(load, 1000)
      : undefined;
    return () => {
      current = false;
      window.clearInterval(interval);
    };
  }, [role, tab, search, filter, revision]);

  async function action(work: () => Promise<void>) {
    setError('');
    setNotice('');
    try {
      await work();
      refresh((count) => count + 1);
    } catch (err) {
      if (role && err instanceof RequestError && err.status === 401) setRole(null);
      setError(err instanceof Error ? err.message : 'Request failed');
    }
  }
  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    void action(async () => {
      setRole((await api<{ role: Role }>('login', 'POST', form)).role);
    });
  }
  function selectTab(next: Tab) {
    setTab(next);
    setRows([]);
    setSearch('');
    setFilter('');
    setEditing(null);
    setRunning(null);
    setPublishing(false);
    setError('');
    setNotice('');
  }
  function showEditor(value: Connection | Integration | 'new') {
    void action(async () => {
      if (tab === 'Integrations') setConnections(await api<Connection[]>('connections'));
      setEditing(value);
    });
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const route = tab.toLowerCase();
    const key = editing && editing !== 'new' ? editing.id : '';
    void action(async () => {
      const body =
        tab === 'Connections'
          ? { name: data.get('name'), type: data.get('type'), reachable: data.has('reachable') }
          : {
              name: data.get('name'),
              sourceId: data.get('sourceId'),
              destinationId: data.get('destinationId'),
              mapping: JSON.parse(String(data.get('mapping'))),
            };
      await api(key ? route + '/' + key : route, key ? 'PUT' : 'POST', body);
      setEditing(null);
      setNotice('Changes saved');
    });
  }
  function submitExecution(event: FormEvent<HTMLFormElement>, item: Integration) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action(async () => {
      await api('integrations/' + item.id + '/execute', 'POST', {
        payload: JSON.parse(String(form.get('payload'))),
        failure: form.get('failure'),
      });
      selectTab('Executions');
      setSearch(item.name);
      setNotice('Execution queued');
    });
  }
  function mutation(path: string, method: string, body?: unknown, message = 'Changes saved') {
    void action(async () => {
      await api(path, method, body);
      setNotice(message);
    });
  }
  function rowActions(row: Connection | Integration) {
    const path = tab.toLowerCase() + '/' + row.id;
    return (
      <div className="actions">
        {admin && !row.locked && <button onClick={() => showEditor(row)}>Edit</button>}
        {'reachable' in row && operator && (
          <button
            onClick={() =>
              void action(async () => {
                const result = await api<{ reachable: boolean }>(path + '/check', 'POST');
                setNotice(result.reachable ? 'Connection reachable' : 'Connection unavailable');
              })
            }
          >
            Test connection
          </button>
        )}
        {'active' in row && (
          <>
            {admin && !row.locked && (
              <button
                onClick={() => mutation(path + '/activation', 'POST', { active: !row.active })}
              >
                {row.active ? 'Deactivate' : 'Activate'}
              </button>
            )}
            {operator && row.active && <button onClick={() => setRunning(row)}>Execute</button>}
          </>
        )}
        {admin && (
          <button onClick={() => mutation(path + '/lock', 'POST', { locked: !row.locked })}>
            {row.locked ? 'Unlock' : 'Lock'}
          </button>
        )}
        {admin && !row.locked && !('active' in row && row.active) && (
          <button onClick={() => mutation(path, 'DELETE', undefined, 'Resource deleted')}>
            Delete
          </button>
        )}
      </div>
    );
  }
  if (!ready)
    return (
      <main>
        <p role="status">Checking session…</p>
      </main>
    );
  if (!role)
    return (
      <main className="signin">
        <form className="panel" onSubmit={login}>
          <h1>IntegrateFlow</h1>
          <p>Sign in to your integration workspace.</p>
          {error && <p role="alert">{error}</p>}
          <label>
            Username
            <input name="username" autoComplete="username" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <button className="primary">Sign in</button>
        </form>
      </main>
    );
  const item = editing === 'new' ? null : editing;
  return (
    <div className="workspace">
      <aside>
        <strong>IntegrateFlow</strong>
        <nav aria-label="Workspace">
          {tabs.map((entry) => (
            <button
              key={entry}
              aria-current={entry === tab ? 'page' : undefined}
              onClick={() => selectTab(entry)}
            >
              {entry}
            </button>
          ))}
        </nav>
      </aside>
      <main>
        <header>
          <span>Workspace</span>
          <div>
            <span className="pill" data-testid="session-role">
              {role}
            </span>
            <button
              onClick={() =>
                void action(async () => {
                  await api('logout', 'POST');
                  selectTab('Connections');
                  setRole(null);
                })
              }
            >
              Sign out
            </button>
          </div>
        </header>
        <div className="heading">
          <h1>{tab}</h1>
          {admin && (tab === 'Connections' || tab === 'Integrations') && (
            <button className="primary" onClick={() => showEditor('new')}>
              {tab === 'Connections' ? 'New connection' : 'New integration'}
            </button>
          )}
          {operator && tab === 'Messages' && (
            <button className="primary" onClick={() => setPublishing(true)}>
              Publish messages
            </button>
          )}
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {editing && (
          <form className="panel editor" onSubmit={save}>
            <h2>
              {item ? 'Edit' : 'New'} {tab === 'Connections' ? 'connection' : 'integration'}
            </h2>
            <label>
              Name
              <input name="name" defaultValue={item?.name} required />
            </label>
            {tab === 'Connections' ? (
              <>
                <div>
                  <label htmlFor="connection-type">Type</label>
                  <select
                    id="connection-type"
                    name="type"
                    defaultValue={item && 'type' in item ? item.type : schema.connectionTypes[0]}
                  >
                    {schema.connectionTypes.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </div>
                <label className="checkbox">
                  <input
                    name="reachable"
                    type="checkbox"
                    defaultChecked={!item || !('reachable' in item) || item.reachable}
                  />{' '}
                  Simulate reachable
                </label>
              </>
            ) : (
              <>
                {(['sourceId', 'destinationId'] as const).map((field) => (
                  <div key={field}>
                    <label htmlFor={field}>{field === 'sourceId' ? 'Source' : 'Destination'}</label>
                    <select
                      id={field}
                      name={field}
                      defaultValue={item && 'sourceId' in item ? item[field] : ''}
                      required
                    >
                      <option value="">Choose connection</option>
                      {connections.map((connection) => (
                        <option key={connection.id} value={connection.id}>
                          {connection.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <label>
                  Field mapping (JSON)
                  <textarea
                    name="mapping"
                    defaultValue={JSON.stringify(
                      item && 'mapping' in item ? item.mapping : {},
                      null,
                      2,
                    )}
                  />
                </label>
              </>
            )}
            <div className="actions">
              <button className="primary">Save</button>
              <button type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {running && (
          <form className="panel editor" onSubmit={(event) => submitExecution(event, running)}>
            <h2>Execute {running.name}</h2>
            <label>
              Request payload (JSON)
              <textarea name="payload" defaultValue="{}" />
            </label>
            <label>
              Failure scenario
              <select name="failure">
                <option value="none">None</option>
                <option value="transient">Transient</option>
                <option value="permanent">Permanent</option>
              </select>
            </label>
            <div className="actions">
              <button className="primary">Queue execution</button>
              <button type="button" onClick={() => setRunning(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {publishing && (
          <form
            className="panel editor"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void action(async () => {
                const results = await api<{ accepted: boolean }[]>(
                  'messages',
                  'POST',
                  JSON.parse(String(data.get('messages'))),
                );
                setPublishing(false);
                setNotice(`${results.filter((row) => row.accepted).length} messages accepted`);
              });
            }}
          >
            <h2>Publish messages</h2>
            <label>
              Messages (JSON array)
              <textarea name="messages" defaultValue="[]" />
            </label>
            <div className="actions">
              <button className="primary">Publish</button>
              <button type="button" onClick={() => setPublishing(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        <section className="panel" aria-label={tab + ' results'}>
          <div className="toolbar">
            <label>
              Search
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={tab === 'Messages' ? 'Message ID' : 'Name or ID'}
              />
            </label>
            <label>
              Filter
              <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="">All</option>
                {filters[tab].map((value) => (
                  <option key={value} value={value}>
                    {value === 'true' ? 'Active' : value === 'false' ? 'Inactive' : value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {(tab === 'Connections'
                    ? ['Name', 'Type', 'State', 'Actions']
                    : tab === 'Integrations'
                      ? ['Name', 'Status', 'State', 'Actions']
                      : tab === 'Executions'
                        ? [
                            'Integration',
                            'Execution ID',
                            'Status',
                            'Started',
                            'Ended',
                            'Duration',
                            'Details',
                          ]
                        : ['Message ID', 'Status', 'Attempts', 'History']
                  ).map((heading) => (
                    <th key={heading}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} data-testid="resource-row">
                    {'name' in row ? (
                      <>
                        <td>{row.name}</td>
                        <td>{'type' in row ? row.type : row.active ? 'Active' : 'Inactive'}</td>
                        <td>{row.locked ? 'Locked' : 'Unlocked'}</td>
                        <td>{rowActions(row)}</td>
                      </>
                    ) : 'integrationName' in row ? (
                      <>
                        <td>{row.integrationName}</td>
                        <td className="identifier">{row.id}</td>
                        <td>
                          <span className="pill">{row.status}</span>
                        </td>
                        <td>{new Date(row.startedAt).toLocaleString()}</td>
                        <td>{row.endedAt ? new Date(row.endedAt).toLocaleString() : '—'}</td>
                        <td>{row.durationMs === null ? '—' : row.durationMs + ' ms'}</td>
                        <td>
                          <details>
                            <summary>Payloads</summary>
                            <pre>
                              {JSON.stringify(
                                { request: row.request, response: row.response },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                          {operator && row.status === 'Failed' && row.attempts < 3 && (
                            <button
                              onClick={() =>
                                mutation(
                                  'executions/' + row.id + '/retry',
                                  'POST',
                                  undefined,
                                  'Retry queued',
                                )
                              }
                            >
                              Retry
                            </button>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{row.id}</td>
                        <td>
                          <span className="pill">{row.status}</span>
                        </td>
                        <td>{row.attempts}</td>
                        <td>{row.history.join(' → ')}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <p className="empty">No records found.</p>}
        </section>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
