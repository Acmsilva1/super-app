/** Cliente de autenticação do SUPERAPP (Supabase ou modo fixo). */
import { createOfflineFetch, createSnapshotStore, loadAuthConfig, saveAuthConfig } from './offlineData.js';

export const SuperAppAuth = {
    client: null,
    session: null,
    initialized: false,
    authConfig: null,
    originalFetch: window.fetch.bind(window),
    // Sessão do navegador sem TTL local: o app permanece aberto pelo ícone/URL
    // enquanto o refresh token do Supabase continuar válido (persistSession + autoRefresh).
    SESSION_DEADLINE_KEY: 'superapp_session_deadline',

    clearSessionDeadline() {
        try { localStorage.removeItem(this.SESSION_DEADLINE_KEY); } catch { /* ignore */ }
        try { localStorage.removeItem('superapp_biometric'); } catch { /* ignore */ }
        try { localStorage.removeItem('superapp_biometric_verified_user'); } catch { /* ignore */ }
        try { sessionStorage.removeItem('superapp_biometric_verified_session'); } catch { /* ignore */ }
    },

    createPasswordAuthClient() {
        const { url, anonKey } = this.authConfig || {};
        if (!url || !anonKey) throw new Error('Configuração de autenticação indisponível.');
        return window.supabase.createClient(url, anonKey, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
                detectSessionInUrl: false,
            },
        });
    },

    async loadSupabaseSdk() {
        if (window.supabase?.createClient) return true;
        await new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-auth-sdk="supabase"]');
            if (existing) {
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', reject, { once: true });
                return;
            }
            const script = document.createElement('script');
            script.src = '/components/vendor/supabase.js';
            script.async = true;
            script.dataset.authSdk = 'supabase';
            script.onload = resolve;
            script.onerror = () => reject(new Error('Falha ao carregar Supabase Auth'));
            document.head.appendChild(script);
        });
        return Boolean(window.supabase?.createClient);
    },

    async configureClient() {
        if (this.client) return this.client;
        let config;
        try {
            const response = await this.originalFetch('/api/auth-config', { cache: 'no-store' });
            if (!response.ok) throw new Error('Supabase Auth nao esta configurado no servidor');
            config = await response.json();
        } catch (error) {
            // Sem rede: reabre com a configuração pública guardada e a sessão já salva no aparelho.
            try { config = error instanceof TypeError ? loadAuthConfig(localStorage) : null; } catch { config = null; }
            if (!config) throw error;
        }
        try { saveAuthConfig(localStorage, config); } catch { /* armazenamento bloqueado */ }
        this.authConfig = config;
        if (config.authMode === 'fixed') {
            this.fixedMode = true;
            const session = { access_token: '', user: config.user };
            this.client = { auth: { getSession: async () => ({ data: { session }, error: null }), signOut: async () => {} } };
            const logoutBtn = document.getElementById('authLogoutBtn');
            if (logoutBtn) logoutBtn.style.display = 'none';
            return this.client;
        }
        if (config.offlineMode) {
            this.offlineMode = true;
            this.offlineToken = config.fakeToken;
            this.offlineUser = config.user;
            this.client = { auth: { signInWithPassword: async () => ({ error: null }), signOut: async () => {}, getSession: async () => {
                const tok = sessionStorage.getItem('offline_token');
                if (!tok) return { data: { session: null }, error: null };
                return { data: { session: { access_token: tok, user: config.user } }, error: null };
            } } };
            const emailEl = document.getElementById('loginEmail');
            const passEl = document.getElementById('loginPassword');
            if (emailEl) { emailEl.value = 'admin'; emailEl.type = 'text'; emailEl.removeAttribute('required'); }
            if (passEl) { passEl.value = 'admin'; passEl.removeAttribute('minlength'); }
            const msgEl = document.getElementById('authMessage');
            if (msgEl) { msgEl.textContent = '🔒 Modo Local Offline — use admin / admin'; msgEl.style.color = '#22d3ee'; }
            return this.client;
        }
        await this.loadSupabaseSdk();
        this.client = window.supabase.createClient(config.url, config.anonKey, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
            },
        });
        return this.client;
    },

    setMessage(message, type = 'info') {
        const el = document.getElementById('authMessage');
        if (!el) return;
        el.textContent = message || '';
        el.classList.toggle('error', type === 'error');
    },

    formatAuthError(error) {
        const message = String(error?.message || error || '').toLowerCase();
        if (message.includes('email rate limit')) {
            return 'Limite de emails do Supabase atingido. Aguarde alguns minutos/1 hora ou configure SMTP proprio no Supabase.';
        }
        if (message.includes('already registered') || message.includes('user already registered')) {
            return 'Este email ja possui cadastro. Tente entrar.';
        }
        if (message.includes('invalid login credentials')) {
            return 'Email ou senha invalidos.';
        }
        if (message.includes('signup is disabled')) {
            return 'Cadastro esta desativado no Supabase Auth.';
        }
        if (message.includes('password')) {
            return 'Verifique a senha. Ela precisa atender aos criterios configurados no Supabase.';
        }
        return error?.message || 'Nao foi possivel concluir a operacao.';
    },

    setMode() {
        document.getElementById('loginForm').hidden = false;
        document.getElementById('authTabs').hidden = false;
        document.getElementById('authSubtitle').textContent = 'Entre para acessar seus dados.';
        document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.authTab === 'login');
        });
        this.setMessage('');
    },

    showGate(mode = 'login', message = '') {
        document.body.classList.add('auth-locked');
        document.body.classList.remove('auth-ready');
        this.setMode();
        this.setMessage(message);
    },

    showApp() {
        document.body.classList.remove('auth-locked');
        document.body.classList.add('auth-ready');
        // Sem saída manual: o PWA permanece aberto ao tocar no ícone/URL.
        const logoutBtn = document.getElementById('authLogoutBtn');
        if (logoutBtn) logoutBtn.style.display = 'none';
    },

    async restoreSession() {
        const { data } = await this.client.auth.getSession();
        this.session = data?.session || null;
        if (this.session) return this.session;
        if (this.fixedMode || this.offlineMode) return null;
        try {
            const { data: refreshed } = await this.client.auth.refreshSession();
            this.session = refreshed?.session || null;
        } catch {
            this.session = null;
        }
        return this.session;
    },

    async init() {
        try {
            await this.configureClient();
            this.bindEvents();
            this.installFetchAuth();
            // Remove TTL local legado (3h) para não forçar logout ao reabrir o ícone/URL.
            this.clearSessionDeadline();
            await this.restoreSession();

            // Com sessão persistida (refresh automático) ou modo fixed: abre direto, sem gate.
            if (this.session || this.fixedMode) {
                this.showApp();
                return true;
            }

            // Sem sessão salva (1º acesso ou dados limpos): único caso em que o login aparece.
            this.showGate('login');
            return false;
        } catch (error) {
            this.showGate('login', error?.message || 'Nao foi possivel iniciar o login.');
            return false;
        }
    },

    bindEvents() {
        if (this.initialized) return;
        this.initialized = true;

        document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
            btn.addEventListener('click', () => this.setMode(btn.dataset.authTab));
        });

        document.querySelectorAll('[data-password-toggle]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const input = document.getElementById(btn.dataset.passwordToggle);
                if (!input) return;
                const visible = input.type === 'text';
                input.type = visible ? 'password' : 'text';
                btn.setAttribute('aria-pressed', String(!visible));
                btn.setAttribute('aria-label', visible ? 'Mostrar senha' : 'Ocultar senha');
                btn.innerHTML = visible ? '<i class="fas fa-eye"></i>' : '<i class="fas fa-eye-slash"></i>';
            });
        });

        document.querySelectorAll('[data-auth-legal-open]').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.getElementById('authLegalModal').hidden = false;
            });
        });

        document.getElementById('authLegalClose')?.addEventListener('click', () => {
            document.getElementById('authLegalModal').hidden = true;
        });

        document.getElementById('authLegalModal')?.addEventListener('click', (event) => {
            if (event.target?.id === 'authLegalModal') event.currentTarget.hidden = true;
        });

        document.getElementById('loginForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (this.loginInProgress) return;
            this.loginInProgress = true;
            const submitButton = event.currentTarget.querySelector('[type="submit"]');
            if (submitButton) submitButton.disabled = true;
            try {
            const form = new FormData(event.currentTarget);
            this.setMessage('Entrando...');
            if (this.offlineMode) {
                sessionStorage.setItem('offline_token', this.offlineToken);
                sessionStorage.setItem('offline_user', JSON.stringify(this.offlineUser));
                window.location.replace(window.location.pathname);
                return;
            }
            const inputVal = String(form.get('email') || '').trim();
            let targetEmail = inputVal;

            if (this.client && inputVal) {
                try {
                    const { data: usuario } = await this.client
                        .from('usuarios')
                        .select('email')
                        .or(`username.eq.${inputVal},email.eq.${inputVal}`)
                        .limit(1)
                        .maybeSingle();
                    if (usuario?.email) {
                        targetEmail = usuario.email;
                    }
                } catch (_) {}
            }

            const passwordClient = this.fixedMode || this.offlineMode
                ? this.client
                : this.createPasswordAuthClient();
            const { data: signInData, error } = await passwordClient.auth.signInWithPassword({
                email: targetEmail,
                password: String(form.get('password') || ''),
            });
            if (error) return this.setMessage(this.formatAuthError(error), 'error');
            this.session = signInData?.session || null;
            if (passwordClient !== this.client && this.session) {
                const { error: sessionError } = await this.client.auth.setSession({
                    access_token: this.session.access_token,
                    refresh_token: this.session.refresh_token,
                });
                if (sessionError) throw sessionError;
            }
            this.clearSessionDeadline();
            window.location.replace(window.location.pathname);
            } catch (error) {
                this.setMessage(error?.message || 'Não foi possível entrar. Tente novamente.', 'error');
            } finally {
                this.loginInProgress = false;
                if (submitButton) submitButton.disabled = false;
            }
        });

        document.getElementById('authLogoutBtn')?.addEventListener('click', async () => {
            await (await import('../auth/privateClientData.js')).clearPrivateClientData();
            if (this.offlineMode) {
                sessionStorage.removeItem('offline_token');
                sessionStorage.removeItem('offline_user');
                this.offlineMode = false;
                this.client = null;
            }
            await this.client?.auth?.signOut?.().catch(() => {});
            this.clearSessionDeadline();
            window.location.replace(window.location.pathname);
        });
    },

    installFetchAuth() {
        if (window.__superappAuthFetchInstalled) return;
        window.__superappAuthFetchInstalled = true;
        window.fetch = async (input, init = {}) => {
            const requestUrl = typeof input === 'string' ? input : input?.url;
            const isApi = typeof requestUrl === 'string' && (requestUrl.startsWith('/api/') || requestUrl.startsWith(window.location.origin + '/api/'));
            if (!isApi || requestUrl.includes('/api/auth-config')) {
                return this.originalFetch(input, init);
            }
            const { data } = await this.client.auth.getSession();
            const token = data?.session?.access_token;
            if (!token) return this.originalFetch(input, init);
            const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined) || {});
            headers.set('Authorization', `Bearer ${token}`);
            return this.originalFetch(input, { ...init, headers });
        };
        // Leituras do Financeiro e da Lista de compras guardam o último estado e o devolvem sem rede.
        const store = createSnapshotStore({ storage: localStorage, getUserId: () => this.session?.user?.id || null });
        window.fetch = createOfflineFetch({
            fetchImpl: window.fetch.bind(window),
            store,
            onStatus: (detail) => window.dispatchEvent(new CustomEvent('superapp:connection', { detail })),
        });
    },
};
