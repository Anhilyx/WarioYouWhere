export async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, { credentials: 'include', ...options, headers: { 'Content-Type': 'application/json', ...options.headers }, ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error([data.error || 'Network error.', ...(Array.isArray(data.details) ? data.details.filter(d => d.message).map(d => `${d.field || ''} ${d.message}`) : [])].join(' '));
  return data;
}
