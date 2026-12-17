import { createApi } from './api.js';

const storageKey = 'shiftflow.access_token';

export function createSession(onExpire) {
  let user = null;
  let token = window.sessionStorage.getItem(storageKey);

  const api = createApi(() => {
    clear();
    onExpire();
  });
  api.setToken(token);

  function setToken(value) {
    token = value;
    api.setToken(value);
    if (value) window.sessionStorage.setItem(storageKey, value);
    else window.sessionStorage.removeItem(storageKey);
  }

  function clear() {
    user = null;
    setToken(null);
  }

  return {
    api,
    get user() { return user; },
    get hasToken() { return Boolean(token); },
    async restore() {
      if (token) user = await api.me();
    },
    async login(credentials, signal) {
      const { access_token } = await api.login(credentials, signal);
      const account = await api.me(signal, access_token);
      signal.throwIfAborted();
      user = account;
      setToken(access_token);
    },
    logout: clear,
  };
}
