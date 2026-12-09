// backend/scripts/uji-splash-auth.js
// Uji Splash Screen delay (2500 ms), auto-login, login normal, logout,
// kondisi gagal koneksi + tombol coba lagi tanpa delay berulang, dan pembersihan timer.
//
// Menjalankan kode ASLI dari:
//   - frontend/services/api.js
//   - frontend/context/AuthContext.js
//   - frontend/components/SplashFrozzy.js
//   - frontend/app/_layout.js
//
// Jalankan: node backend/scripts/uji-splash-auth.js

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const FRONTEND = path.join(ROOT, 'frontend');
const requireFrontend = createRequire(path.join(FRONTEND, 'package.json'));

const babel = requireFrontend('@babel/core');
const React = requireFrontend('react');
const ReactDOMClient = requireFrontend('react-dom/client');

// ------------------------------------------------------------------
// Minimal DOM shim untuk react-dom/client di Node (tanpa jsdom)
// ------------------------------------------------------------------
class FakeNode {
  constructor(type, doc) {
    this.nodeType = type;
    this.ownerDocument = doc;
    this.childNodes = [];
    this.parentNode = null;
    this.props = {};
    this._listeners = {};
    this._text = '';
  }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return this.parentNode.childNodes[idx + 1] || null;
  }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child, ref) {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }
  removeChild(child) {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(k, v) { this.props[k] = v; }
  removeAttribute(k) { delete this.props[k]; }
  addEventListener(type, fn) {
    this._listeners[type] = this._listeners[type] || [];
    this._listeners[type].push(fn);
  }
  removeEventListener(type, fn) {
    if (!this._listeners[type]) return;
    this._listeners[type] = this._listeners[type].filter((f) => f !== fn);
  }
  set textContent(v) {
    this.childNodes = [];
    if (v !== '' && v != null) {
      const t = this.ownerDocument.createTextNode(String(v));
      t.parentNode = this;
      this.childNodes.push(t);
    }
  }
  set nodeValue(v) { this._text = String(v); }
  get nodeValue() { return this._text; }
  get textContent() {
    if (this.nodeType === 3) return this._text;
    return this.childNodes.map((c) => c.textContent).join(' ');
  }
}

function createFakeDocument() {
  const doc = {
    nodeType: 9,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    createElement(tag) {
      const el = new FakeNode(1, doc);
      el.tagName = tag.toUpperCase();
      el.style = {};
      return el;
    },
    createElementNS(_ns, tag) { return doc.createElement(tag); },
    createTextNode(text) {
      const n = new FakeNode(3, doc);
      n._text = String(text);
      return n;
    },
    createComment(text) {
      const n = new FakeNode(8, doc);
      n._text = String(text);
      return n;
    },
  };
  doc.body = doc.createElement('body');
  return doc;
}

function findAll(node, pred, acc = []) {
  if (!node) return acc;
  if (pred(node)) acc.push(node);
  for (const c of node.childNodes || []) findAll(c, pred, acc);
  return acc;
}

// ------------------------------------------------------------------
// Fake Clock untuk menguji timer 2500 ms & cleanup secara deterministik
// ------------------------------------------------------------------
function buatFakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();

  const fakeSetTimeout = (fn, ms = 0, ...args) => {
    const id = nextId++;
    timers.set(id, { id, at: now + ms, delay: ms, fn, args });
    return id;
  };
  const fakeClearTimeout = (id) => {
    timers.delete(id);
  };
  const advanceBy = async (ms) => {
    const target = now + ms;
    while (true) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= target && (!earliest || t.at < earliest.at)) earliest = t;
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      now = earliest.at;
      earliest.fn(...earliest.args);
      await flushMicrotasks();
    }
    now = target;
  };

  return {
    fakeSetTimeout,
    fakeClearTimeout,
    advanceBy,
    activeCount: () => timers.size,
    activeDelays: () => [...timers.values()].map((t) => t.delay),
  };
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

// ------------------------------------------------------------------
// Loader modul frontend asli (Babel -> CommonJS -> VM)
// ------------------------------------------------------------------
function buatEnvAplikasi({ clock, storeAwal = {}, fetchImpl }) {
  const doc = createFakeDocument();
  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.HTMLIFrameElement = function HTMLIFrameElement() {};
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.setTimeout = clock.fakeSetTimeout;
  globalThis.clearTimeout = clock.fakeClearTimeout;
  globalThis.fetch = fetchImpl;
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:3000';

  const secureStoreMap = new Map(Object.entries(storeAwal));
  const routerCalls = [];

  const mocks = {
    react: React,
    'expo-secure-store': {
      async getItemAsync(k) { return secureStoreMap.has(k) ? secureStoreMap.get(k) : null; },
      async setItemAsync(k, v) { secureStoreMap.set(k, v); },
      async deleteItemAsync(k) { secureStoreMap.delete(k); },
    },
    'expo-router': {
      router: {
        replace: (p) => routerCalls.push({ type: 'replace', path: p }),
        push: (p) => routerCalls.push({ type: 'push', path: p }),
      },
      Stack: Object.assign(
        ({ children }) => React.createElement('mock-stack', null, children),
        { Screen: ({ name }) => React.createElement('mock-screen', { 'data-screen': name }) }
      ),
    },
    'expo-notifications': {
      getLastNotificationResponse: () => null,
      addNotificationResponseReceivedListener: () => ({ remove() {} }),
    },
    'react-native': {
      View: ({ children, ...p }) => React.createElement('div', p, children),
      Text: ({ children, ...p }) => React.createElement('span', p, children),
      TouchableOpacity: ({ children, onPress, activeOpacity: _ao, ...p }) =>
        React.createElement('button', { ...p, onClick: onPress }, children),
      ActivityIndicator: (p) => React.createElement('div', { ...p, 'data-testid': 'spinner' }),
      StyleSheet: { create: (s) => s },
    },
    '@expo/vector-icons': {
      Ionicons: ({ name }) => React.createElement('span', { 'data-icon': name }),
      MaterialCommunityIcons: ({ name }) => React.createElement('span', { 'data-icon': name }),
    },
    '../utils/notifications': {
      ambilExpoPushToken: async () => null,
    },
    '../services/notificationService': {
      daftarkanTokenPush: async () => {},
    },
    '../context/ProductContext': {
      ProductProvider: ({ children }) => React.createElement(React.Fragment, null, children),
    },
    '../context/TransaksiContext': {
      TransaksiProvider: ({ children }) => React.createElement(React.Fragment, null, children),
    },
  };

  const cache = new Map();

  function loadModule(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const source = fs.readFileSync(absPath, 'utf8');
    const transformed = babel.transformSync(source, {
      filename: absPath,
      plugins: [
        [requireFrontend.resolve('@babel/plugin-transform-modules-commonjs')],
        [requireFrontend.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'automatic' }],
      ],
    });

    const mod = { exports: {} };
    cache.set(absPath, mod);

    const localRequire = (spec) => {
      if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
      if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(absPath), spec);
        const target = fs.existsSync(resolved) ? resolved : `${resolved}.js`;
        return loadModule(target);
      }
      return requireFrontend(spec);
    };

    const fn = vm.runInThisContext(
      `(function (exports, require, module, __filename, __dirname) {\n${transformed.code}\n})`,
      { filename: absPath }
    );
    fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
    return mod.exports;
  }

  const layoutMod = loadModule(path.join(FRONTEND, 'app/_layout.js'));
  const authMod = loadModule(path.join(FRONTEND, 'context/AuthContext.js'));

  let latestAuth = null;
  function AuthSpy() {
    latestAuth = authMod.useAuth();
    return null;
  }

  function AppHarness() {
    return React.createElement(
      authMod.AuthProvider,
      null,
      React.createElement(AuthSpy),
      React.createElement(layoutMod.default)
    );
  }

  // Render RootLayout langsung (AuthProvider ada di dalam RootLayout)
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = ReactDOMClient.createRoot(container);

  return {
    doc,
    container,
    root,
    secureStoreMap,
    routerCalls,
    getAuth: () => latestAuth,
    mountRoot: async () => {
      await React.act(async () => {
        root.render(React.createElement(layoutMod.default));
        await flushMicrotasks();
      });
    },
    mountWithSpy: async () => {
      // Pakai AuthProvider + Navigator via AppHarness: cukup uji auth context langsung
      await React.act(async () => {
        root.render(React.createElement(AppHarness));
        await flushMicrotasks();
      });
    },
    unmount: async () => {
      await React.act(async () => {
        root.unmount();
        await flushMicrotasks();
      });
    },
    hasScreen: (name) =>
      findAll(container, (n) => n.tagName === 'MOCK-SCREEN' && n.props['data-screen'] === name).length > 0,
    hasSplash: () => container.textContent.includes('Frozzy') && container.textContent.includes('Cold Storage Suite'),
    hasErrorUi: () =>
      container.textContent.includes('Koneksi ke Server Gagal') && container.textContent.includes('Coba Lagi'),
    clickRetry: async () => {
      const btn = findAll(container, (n) => n.tagName === 'BUTTON' && n.textContent.includes('Coba Lagi'))[0];
      if (!btn) throw new Error('Tombol Coba Lagi tidak ditemukan');
      const propsKey = Object.keys(btn).find((k) => k.startsWith('__reactProps$'));
      await React.act(async () => {
        btn[propsKey].onClick();
        await flushMicrotasks();
      });
    },
  };
}

// ------------------------------------------------------------------
// Runner assertions
// ------------------------------------------------------------------
let lulus = 0;
let gagal = 0;
function cek(nama, kondisi, detail = '') {
  if (kondisi) {
    lulus += 1;
    console.log(`  PASS  ${nama}${detail ? ` -> ${detail}` : ''}`);
  } else {
    gagal += 1;
    console.log(`  FAIL  ${nama}${detail ? ` -> ${detail}` : ''}`);
  }
}

async function runTests() {
  console.log('\n[1] Auto-login dengan token valid & delay splash minimum 2500 ms');
  {
    const clock = buatFakeClock();
    const env = buatEnvAplikasi({
      clock,
      storeAwal: { access_token: 'jwt-valid-pemilik' },
      fetchImpl: async (url) => {
        if (url.endsWith('/auth/me')) {
          return { ok: true, status: 200, async json() { return { id: 1, nama: 'Owner', role: 'Pemilik' }; } };
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });
    await env.mountRoot();
    cek('t=0ms: Splash Screen Frozzy tampil', env.hasSplash() && !env.hasScreen('(app)') && !env.hasScreen('sign-in'));
    cek('timer 2500 ms aktif', clock.activeDelays().includes(2500));

    await React.act(async () => { await clock.advanceBy(2499); });
    cek('t=2499ms: masih bertahan di Splash Screen', env.hasSplash() && !env.hasScreen('(app)'));

    await React.act(async () => { await clock.advanceBy(1); });
    cek('t=2500ms: masuk ke area utama (app) setelah delay minimum', env.hasScreen('(app)') && !env.hasSplash());
    await env.unmount();
  }

  console.log('\n[2] Jaringan lambat (> 2500 ms) tidak menambah jeda ekstra setelah sesi selesai');
  {
    const clock = buatFakeClock();
    let resolveMe;
    const env = buatEnvAplikasi({
      clock,
      storeAwal: { access_token: 'jwt-lambat' },
      fetchImpl: () => new Promise((res) => { resolveMe = res; }),
    });
    await env.mountRoot();
    await React.act(async () => { await clock.advanceBy(2500); });
    cek('t=2500ms: tetap di Splash jika /auth/me belum selesai', env.hasSplash() && !env.hasScreen('(app)'));

    await React.act(async () => {
      resolveMe({ ok: true, status: 200, async json() { return { id: 2, nama: 'Kasir', role: 'Pegawai' }; } });
      await flushMicrotasks();
    });
    cek('begitu /auth/me selesai di t=2500+, langsung navigasi ke (app)', env.hasScreen('(app)'));
    await env.unmount();
  }

  console.log('\n[3] Belum login (tidak ada token) -> tampil splash 2500 ms lalu ke Login');
  {
    const clock = buatFakeClock();
    const env = buatEnvAplikasi({ clock, storeAwal: {}, fetchImpl: async () => { throw new Error('Should not fetch'); } });
    await env.mountRoot();
    cek('t=0ms: tampil Splash', env.hasSplash());
    await React.act(async () => { await clock.advanceBy(2499); });
    cek('t=2499ms: masih di Splash', env.hasSplash());
    await React.act(async () => { await clock.advanceBy(1); });
    cek('t=2500ms: diarahkan ke sign-in (Login)', env.hasScreen('sign-in'));
    await env.unmount();
  }

  console.log('\n[4] Token tidak valid (401) -> token dihapus dari SecureStore lalu ke Login');
  {
    const clock = buatFakeClock();
    const env = buatEnvAplikasi({
      clock,
      storeAwal: { access_token: 'jwt-expired' },
      fetchImpl: async () => ({ ok: false, status: 401, async json() { return { pesan: 'Token kadaluarsa' }; } }),
    });
    await env.mountRoot();
    await React.act(async () => { await clock.advanceBy(2500); });
    cek('token dihapus dari SecureStore', !env.secureStoreMap.has('access_token'));
    cek('diarahkan ke sign-in', env.hasScreen('sign-in'));
    await env.unmount();
  }

  console.log('\n[5] Koneksi backend gagal -> token dipertahankan, tampil error & Coba Lagi tanpa delay berulang');
  {
    const clock = buatFakeClock();
    let backendHidup = false;
    const env = buatEnvAplikasi({
      clock,
      storeAwal: { access_token: 'jwt-valid-offline' },
      fetchImpl: async (url) => {
        if (!backendHidup) throw new TypeError('Network request failed');
        if (url.endsWith('/auth/me')) {
          return { ok: true, status: 200, async json() { return { id: 3, nama: 'Pegawai', role: 'Pegawai' }; } };
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });
    await env.mountRoot();
    await React.act(async () => { await clock.advanceBy(2499); });
    cek('t=2499ms: splash tampil normal tanpa kedip error prematur', env.hasSplash() && !env.hasErrorUi());

    await React.act(async () => { await clock.advanceBy(1); });
    cek('t=2500ms: error koneksi & tombol Coba Lagi tampil', env.hasErrorUi());
    cek('token di SecureStore TETAP dipertahankan saat gagal koneksi', env.secureStoreMap.get('access_token') === 'jwt-valid-offline');

    backendHidup = true;
    await env.clickRetry();
    cek('klik Coba Lagi tidak menjadwalkan delay splash 2500 ms lagi', !clock.activeDelays().includes(2500));
    cek('klik Coba Lagi saat backend pulih langsung masuk ke (app)', env.hasScreen('(app)'));
    await env.unmount();
  }

  console.log('\n[6] Login normal & Logout tanpa delay splash');
  {
    const clock = buatFakeClock();
    const env = buatEnvAplikasi({
      clock,
      storeAwal: {},
      fetchImpl: async (url) => {
        if (url.endsWith('/auth/login')) {
          return {
            ok: true,
            status: 200,
            async json() {
              return { token: 'jwt-baru', user: { id: 4, nama: 'Kasir Baru', role: 'Pegawai' } };
            },
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });
    await env.mountWithSpy();
    await React.act(async () => { await clock.advanceBy(2500); });
    const delaysSebelumLogin = clock.activeCount();
    await React.act(async () => {
      await env.getAuth().signIn('kasir@frozzy.id', 'rahasia123');
      await flushMicrotasks();
    });
    cek('signIn menyimpan token ke SecureStore', env.secureStoreMap.get('access_token') === 'jwt-baru');
    cek('signIn memperbarui state token & user', env.getAuth().token === 'jwt-baru' && env.getAuth().user?.role === 'Pegawai');
    cek('signIn mengarahkan langsung ke /(app)/beranda tanpa delay', env.routerCalls.some((c) => c.path === '/(app)/beranda') && clock.activeCount() === delaysSebelumLogin);

    await React.act(async () => {
      await env.getAuth().signOut();
      await flushMicrotasks();
    });
    cek('signOut menghapus token dari SecureStore', !env.secureStoreMap.has('access_token'));
    cek('signOut mengosongkan state & kembali ke /sign-in', env.getAuth().token === null && env.routerCalls.some((c) => c.path === '/sign-in'));
    await env.unmount();
  }

  console.log('\n[7] Pembersihan timer & abort request saat unmount (anti memory leak)');
  {
    const clock = buatFakeClock();
    let aborted = false;
    const env = buatEnvAplikasi({
      clock,
      storeAwal: { access_token: 'jwt-abort' },
      fetchImpl: (_url, opts) =>
        new Promise((_res, rej) => {
          opts?.signal?.addEventListener('abort', () => {
            aborted = true;
            const err = new Error('Aborted');
            err.name = 'AbortError';
            rej(err);
          });
        }),
    });
    await env.mountRoot();
    cek('sebelum unmount ada timer aktif (splash 2500ms + timeout)', clock.activeCount() >= 1);
    await env.unmount();
    cek('setelah unmount semua timer dibersihkan (0 tersisa)', clock.activeCount() === 0, `tersisa=${clock.activeCount()}`);
    cek('request /auth/me yang menggantung ikut di-abort saat unmount', aborted);
  }

  console.log(`\nRingkasan: ${lulus} lulus, ${gagal} gagal`);
  process.exit(gagal > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Error uji-splash-auth:', err);
  process.exit(1);
});
