const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export function getToken() {
  return localStorage.getItem('documind_token');
}

export function setAuth(token, user) {
  localStorage.setItem('documind_token', token);
  localStorage.setItem('documind_user', JSON.stringify(user));
}

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('documind_user'));
  } catch {
    return null;
  }
}

export function clearAuth() {
  localStorage.removeItem('documind_token');
  localStorage.removeItem('documind_user');
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };

  if (token) {
    headers['Authorization'] = 'Bearer ' + token;
  }
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(API_BASE + path, {
    ...options,
    headers,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}
