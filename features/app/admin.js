import { showAppConfirmation, escapeHtml } from './shared.js';
import { SuperAppAuth } from './auth.js';

/** Métodos do SuperApp: admin. Aplicados ao protótipo em superApp.js. */
export const adminMethods = {
  async setupAdminUsers() {
      const modal = document.createElement('div');
      modal.id = 'profileAdminModal';
      modal.className = 'auth-legal-modal profile-admin-modal';
      modal.hidden = true;
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'profileAdminTitle');
      modal.innerHTML = `
                    <section class="auth-legal-card profile-admin-card">
                        <header class="profile-admin-header"><div><h3 id="profileAdminTitle">Administração do SUPERAPP</h3><p id="profileAdminEmail"></p></div><button type="button" id="profileAdminClose" class="auth-legal-close" aria-label="Fechar">Fechar</button></header>
                        <div id="profileAdminPane">
                            <form id="adminCreateUserForm" class="profile-admin-create" hidden>
                                <h4>Criar usuário</h4>
                                <label class="profile-admin-field"><span>Nome</span><input name="name" type="text" placeholder="Nome completo" required maxlength="120"></label>
                                
                                <label class="profile-admin-field"><span>Email</span><input name="email" type="email" placeholder="email@exemplo.com" required maxlength="254"></label>
                                <label class="profile-admin-field"><span>Senha inicial (8 a 128 caracteres)</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label>
                                <label class="profile-admin-field"><span>Confirmar senha</span><input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label>
                                <button type="submit" class="auth-submit">Criar usuário</button>
                            </form>
                            <form id="adminPasswordForm" class="profile-admin-create" hidden>
                                <h4>Alterar senha: <span id="adminPasswordTarget"></span></h4>
                                <input type="hidden" name="user_id">
                                <label class="profile-admin-field"><span>Nova senha (8 a 128 caracteres)</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label>
                                <label class="profile-admin-field"><span>Confirmar nova senha</span><input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label>
                                <button type="submit" class="auth-submit">Salvar senha</button>
                                <button type="button" class="auth-secondary" id="adminPasswordCancel">Cancelar</button>
                            </form>
                            <div id="adminTempSecret" class="profile-admin-temp-secret" hidden><strong>Senha temporária (exibida uma vez):</strong> <code id="adminTempSecretValue"></code><button type="button" id="adminTempSecretClose">Ocultar</button></div>
                            <p id="adminUsersMessage" role="status" class="profile-admin-message"></p>
                            <div id="adminUsersContent" class="profile-admin-table-wrap"></div>
                            <div class="profile-admin-toolbar"><div><h4>Canais dos alertas</h4><p>Ligue ou desligue quem recebe os alertas de saúde e do financeiro. O teste de WhatsApp fica no painel da mensageria (um envio por destinatário).</p></div><div class="profile-admin-channels"><button type="button" class="profile-alert-switch" id="adminAlertChannelWhatsApp" role="switch" aria-checked="false" aria-label="WhatsApp" disabled><span class="profile-alert-switch__track" aria-hidden="true"><span></span></span><span class="profile-alert-channel__name">WhatsApp</span><span data-switch-label>Consultando…</span></button></div></div>
                            <p id="adminAlertChannelsMessage" role="status" aria-live="polite" class="profile-admin-message"></p>
                        </div>
                    </section>`;
      document.body.appendChild(modal);
      const modalStyle = document.createElement('style');
      modalStyle.textContent = `
                    .profile-admin-card{
                        --pa-surface:#0d1a30;--pa-panel:#14243e;--pa-ink:#e7f0ff;
                        --pa-muted:#a4b6d1;--pa-border:rgba(125,211,252,.2);--pa-accent:#38bdf8;
                        --pa-input:#0b182d;--pa-head:#192d4b;
                        width:min(1040px,100%);max-height:min(92dvh,920px);padding:0;
                        border:1px solid var(--pa-border);border-radius:1.35rem;
                        background:var(--pa-surface);color:var(--pa-ink);overflow:auto;
                        box-shadow:0 28px 80px rgba(2,6,23,.58);
                    }
                    [data-theme="light"] .auth-legal-card.profile-admin-card{
                        --pa-surface:#f5f9ff;--pa-panel:#fff;--pa-ink:#17243a;
                        --pa-muted:#52647d;--pa-border:#dbe6f3;--pa-accent:#087bb8;
                        --pa-input:#fff;--pa-head:#eaf3fc;
                        background:var(--pa-surface);color:var(--pa-ink);
                    }
                    .profile-admin-header,.profile-admin-toolbar{display:flex;align-items:center;justify-content:space-between;gap:1rem}
                    .profile-admin-header{
                        padding:1.45rem 1.6rem;border-bottom:1px solid var(--pa-border);
                        background:linear-gradient(115deg,rgba(14,165,233,.16),rgba(34,197,94,.06) 70%),var(--pa-panel);
                    }
                    .profile-admin-header h3,.profile-admin-card h4{color:var(--pa-ink);font-family:'Space Grotesk',sans-serif;letter-spacing:-.025em}
                    .profile-admin-header h3{margin:0;font-size:clamp(1.2rem,2.2vw,1.65rem);font-weight:800;line-height:1.2}
                    .profile-admin-header p,.profile-admin-toolbar p{margin:.35rem 0 0;color:var(--pa-muted);overflow-wrap:anywhere}
                    .profile-admin-card p{color:var(--pa-muted)}
                    .profile-admin-header .auth-legal-close{
                        flex:none;border:1px solid var(--pa-border);background:var(--pa-panel);
                        color:var(--pa-ink);font:700 .88rem 'Space Grotesk',sans-serif;
                    }
                    .profile-admin-card button:focus-visible,.profile-admin-card input:focus-visible{
                        outline:2px solid var(--pa-accent);outline-offset:2px;
                    }
                    #profileAdminPane{padding:1.35rem 1.6rem 1.6rem}
                    .profile-admin-toolbar,.profile-admin-create{
                        border:1px solid var(--pa-border);border-radius:1rem;
                        background:var(--pa-panel);padding:1.1rem 1.2rem;
                    }
                    .profile-admin-card .profile-admin-toolbar h4,.profile-admin-card .profile-admin-create h4{margin:0 0 .25rem;font-size:1.04rem;font-weight:800}
                    .profile-admin-toolbar p{font-size:.88rem;line-height:1.4}
                    .profile-admin-card .auth-secondary{
                        flex:none;border:1px solid var(--pa-border);border-radius:.7rem;
                        background:var(--pa-input);color:var(--pa-ink);padding:.65rem .9rem;
                        font:700 .85rem 'Space Grotesk',sans-serif;cursor:pointer;
                    }
                    .profile-admin-card .profile-alert-switch {display:flex;align-items:center;gap:10px;flex:none;min-height:44px;padding:8px 10px;background:transparent;border:1px solid var(--pa-border);border-radius:10px;color:var(--pa-ink);font:700 .88rem Arial,sans-serif;cursor:pointer;}
                    .profile-alert-switch__track {display:flex;align-items:center;width:46px;height:26px;padding:3px;border-radius:20px;background:#64748b;box-sizing:border-box;transition:background .15s;}
                    .profile-alert-switch__track span {width:20px;height:20px;border-radius:50%;background:white;transition:transform .15s;box-shadow:0 1px 3px #0003;}
                    .profile-alert-switch[aria-checked="true"] .profile-alert-switch__track {background:#327746;}
                    .profile-alert-switch[aria-checked="true"] .profile-alert-switch__track span {transform:translateX(20px);}
                    .profile-alert-switch:disabled {opacity:.6;cursor:wait;}
                    .profile-alert-switch:focus-visible {outline:3px solid #95c11f;outline-offset:3px;}
                    .profile-admin-channels{display:flex;flex-wrap:wrap;gap:.6rem;flex:none}
                    .profile-alert-channel__name{min-width:5.2rem;text-align:left}
                    .profile-admin-create{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;align-items:end;gap:.7rem;margin:1rem 0 0}
                    .profile-admin-create[hidden],.profile-admin-temp-secret[hidden]{display:none}
                    .profile-admin-create h4{grid-column:1/-1}
                    .profile-admin-field{display:grid;gap:.35rem;min-width:0;color:var(--pa-ink);font-size:.82rem;font-weight:700}
                    .profile-admin-field input{
                        width:100%;min-width:0;padding:.72rem .8rem;border:1px solid var(--pa-border);
                        border-radius:.7rem;background:var(--pa-input);color:var(--pa-ink);font:inherit;
                    }
                    .profile-admin-field input::placeholder{color:var(--pa-muted);opacity:.85}
                    .profile-admin-create .auth-submit{
                        width:auto;margin:0;padding:.75rem 1.1rem;border:0;border-radius:.7rem;
                        background:linear-gradient(120deg,#0ea5e9,#10b981);color:#fff;
                        font:800 .88rem 'Space Grotesk',sans-serif;cursor:pointer;
                    }
                    .profile-admin-temp-secret{
                        margin:1rem 0;padding:.9rem 1rem;border:1px solid var(--pa-border);
                        border-radius:.8rem;background:var(--pa-head);color:var(--pa-ink);overflow-wrap:anywhere;
                    }
                    .profile-admin-temp-secret code{user-select:all}
                    .profile-admin-temp-secret button{margin-left:.5rem}
                    .profile-admin-message{min-height:1.3rem;margin:1rem 0 .55rem;color:var(--pa-muted);font-size:.84rem}
                    .profile-admin-table-wrap{overflow:auto;border:1px solid var(--pa-border);border-radius:1rem;background:var(--pa-panel)}
                    .profile-admin-table{width:100%;min-width:760px;border-collapse:collapse;background:var(--pa-panel);color:var(--pa-ink);font-size:.86rem}
                    .profile-admin-table th,.profile-admin-table td{padding:.85rem .7rem;text-align:center;border-bottom:1px solid var(--pa-border);vertical-align:middle}
                    .profile-admin-table th{background:var(--pa-head);color:var(--pa-ink);font-weight:800;white-space:nowrap}
                    .profile-admin-table th:first-child,.profile-admin-table td:first-child{text-align:left;min-width:195px}
                    .profile-admin-table tbody tr:last-child td{border-bottom:0}
                    .profile-admin-table tbody tr:hover{background:rgba(56,189,248,.06)}
                    .profile-admin-user{display:block;color:var(--pa-ink);font-weight:800}
                    .profile-admin-meta,.profile-admin-state{display:block;margin-top:.2rem;color:var(--pa-muted);font-size:.78rem;overflow-wrap:anywhere}
                    .profile-admin-role{display:block;margin-top:.25rem;color:var(--pa-accent);font-size:.78rem;font-weight:800}
                    .profile-admin-table input[type=checkbox]{width:1.15rem;height:1.15rem;accent-color:var(--pa-accent);cursor:pointer}
                    .profile-admin-table input[type=checkbox]:disabled{cursor:default;opacity:.7}
                    .profile-admin-status{
                        border:1px solid var(--pa-border);border-radius:.6rem;padding:.43rem .7rem;
                        background:var(--pa-input);color:var(--pa-ink);font:700 .8rem 'Space Grotesk',sans-serif;cursor:pointer;
                    }
                    .profile-admin-status:disabled{cursor:default;opacity:.75}
                    .profile-admin-status[data-blocked=true]{color:#dc4755}
                    .profile-admin-restricted{color:var(--pa-muted);font-size:.78rem}
                    .profile-admin-activity summary{display:grid;grid-template-columns:minmax(130px,auto) minmax(150px,auto) 1fr;gap:.7rem;align-items:center}
                    .profile-admin-activity-diff{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
                    .profile-alerts-form{display:grid;gap:1rem;margin-top:.8rem}
                    .profile-alerts-profile,.profile-alerts-group{border:1px solid var(--pa-border);border-radius:1rem;background:var(--pa-panel);padding:1rem 1.1rem}
                    .profile-alerts-profile select,.profile-alerts-group select{width:100%;margin-top:.45rem;padding:.72rem .8rem;border:1px solid var(--pa-border);border-radius:.7rem;background:var(--pa-input);color:var(--pa-ink);font:inherit}
                    .profile-alerts-group{display:grid;gap:.8rem}
                    .profile-alerts-group legend{padding:0 .3rem;font-weight:800;color:var(--pa-ink)}
                    .profile-alerts-group label{display:flex;align-items:center;gap:.55rem;color:var(--pa-ink);font-weight:700}
                    .profile-alerts-group label.profile-admin-field{display:grid;align-items:initial}
                    .profile-alerts-group input[type=checkbox]{width:1.1rem;height:1.1rem;accent-color:var(--pa-accent)}
                    .profile-alerts-times{display:flex;flex-wrap:wrap;gap:.45rem;margin:0;padding:0;list-style:none}
                    .profile-alerts-times li{padding:.38rem .65rem;border:1px solid var(--pa-border);border-radius:999px;background:var(--pa-head);font-size:.8rem;font-weight:800}
                    .profile-alerts-save-row{display:flex;align-items:center;flex-wrap:wrap;gap:.75rem}
                    .profile-alerts-save{justify-self:start;border:0;border-radius:.7rem;padding:.75rem 1.1rem;background:linear-gradient(120deg,#0ea5e9,#10b981);color:#fff;font:800 .88rem 'Space Grotesk',sans-serif;cursor:pointer}
                    .profile-alerts-save:disabled{opacity:.65;cursor:wait}
                    .profile-alerts-save-status{display:block;flex:1 1 100%;min-width:0;color:var(--pa-muted);font-size:.86rem;font-weight:700;overflow-wrap:anywhere}
                    .profile-alerts-save-status[data-state="error"]{padding:.65rem .8rem;border:1px solid #dc262655;border-radius:.65rem;background:#fff1f2;color:#991b1b}
                    @media(max-width:760px){
                        .profile-admin-activity summary{grid-template-columns:1fr;gap:.25rem}
                        .profile-admin-activity-diff{grid-template-columns:1fr}
                        .profile-admin-modal{padding:.5rem}
                        .profile-admin-card{max-height:calc(100dvh - 1rem)}
                        .profile-admin-header{padding:1rem;align-items:flex-start}
                        #profileAdminPane{padding:1rem}
                        .profile-admin-toolbar{align-items:stretch;flex-direction:column}
                        .profile-admin-channels{width:100%}
                        .profile-admin-channels .profile-alert-switch{flex:1}
                        .profile-admin-create{grid-template-columns:1fr}
                        .profile-admin-table{display:block;min-width:0}
                        .profile-admin-table thead{display:none}
                        .profile-admin-table tbody{display:grid;gap:.7rem;padding:.7rem}
                        .profile-admin-table tr{display:block;border:1px solid var(--pa-border);border-radius:.8rem;background:var(--pa-panel);overflow:hidden}
                        .profile-admin-table td,.profile-admin-table td:first-child{
                            display:flex;align-items:center;justify-content:space-between;gap:1rem;
                            width:100%;min-width:0;text-align:right;padding:.65rem .8rem;
                        }
                        .profile-admin-table td:first-child{display:block;text-align:left;background:var(--pa-head)}
                        .profile-admin-table td:not(:first-child)::before{content:attr(data-label);color:var(--pa-muted);font-weight:700;text-align:left}
                        .profile-admin-table tbody tr:last-child td:not(:last-child){border-bottom:1px solid var(--pa-border)}
                    }
                `;
      document.head.appendChild(modalStyle);
      const profileButton = document.getElementById('profileOpenBtn');
      profileButton.addEventListener('click', async () => {
          const { data } = await SuperAppAuth.client.auth.getSession();
          const user = data?.session?.user;
          document.getElementById('profileAdminEmail').textContent = user?.email || 'Conta local';
          modal.hidden = false;
          await this.loadAdminUsers();
          await this.loadAdminAlertChannels();
      });
      const closeProfile = () => {
          modal.hidden = true;
          this.hideAdminPasswordForm();
          this.hideAdminTempSecret();
          document.getElementById('adminCreateUserForm').reset();
      };
      document.getElementById('profileAdminClose').addEventListener('click', closeProfile);
      modal.addEventListener('click', (event) => { if (event.target === modal) closeProfile(); });
      document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !modal.hidden) closeProfile(); });

      document.getElementById('adminAlertChannelWhatsApp')?.addEventListener('click', () => this.toggleAdminAlertChannel());
      if (true) {
          const createForm = document.getElementById('adminCreateUserForm');
          createForm.hidden = false;
          createForm.addEventListener('submit', (event) => this.createAdminUser(event));
      }
      document.getElementById('adminPasswordForm').addEventListener('submit', (event) => this.saveAdminUserPassword(event));
      document.getElementById('adminPasswordCancel').addEventListener('click', () => this.hideAdminPasswordForm());
      document.getElementById('adminTempSecretClose')?.addEventListener('click', () => this.hideAdminTempSecret());
      document.getElementById('adminUsersContent')?.addEventListener('change', (event) => {
          const input = event.target.closest('[data-admin-user-permission]');
          if (input) this.saveAdminUserPermission(input);
      });
      document.getElementById('adminUsersContent')?.addEventListener('click', (event) => {
          const password = event.target.closest('[data-admin-user-password]');
          if (password) return this.openAdminPasswordForm(password);
          const reset = event.target.closest('[data-admin-user-reset]');
          if (reset) return this.resetAdminUserPassword(reset);
          const button = event.target.closest('[data-admin-user-status]');
          if (button) this.saveAdminUserStatus(button);
      });
      try {
          const response = await fetch('/api/admin/usuarios', { method: 'HEAD' });
          if (response.ok) {
              profileButton.style.display = 'inline-flex';
          }
      } catch (_error) {}
  },

  setAdminAlertChannelState(enabled) {
      const button = document.getElementById('adminAlertChannelWhatsApp');
      if (!button) return;
      button.setAttribute('aria-checked', enabled ? 'true' : 'false');
      button.setAttribute('aria-label', `WhatsApp ${enabled ? 'ligado' : 'desligado'}`);
      button.querySelector('[data-switch-label]').textContent = enabled ? 'Ligado' : 'Desligado';
  },

  async loadAdminAlertChannels() {
      const whatsapp = document.getElementById('adminAlertChannelWhatsApp');
      const message = document.getElementById('adminAlertChannelsMessage');
      if (!whatsapp || !message) return;
      whatsapp.disabled = true;
      try {
          const response = await fetch('/api/admin/usuarios?resource=alert_channels', { cache: 'no-store' });
          const payload = await response.json();
          if (!response.ok || !payload.ok || typeof payload.whatsapp !== 'boolean') {
              throw new Error(payload.error || 'Não foi possível consultar os canais.');
          }
          this.setAdminAlertChannelState(payload.whatsapp);
          whatsapp.disabled = false;
          message.textContent = '';
      } catch (error) {
          whatsapp.querySelector('[data-switch-label]').textContent = 'Indisponível';
          message.textContent = error.message;
      }
  },

  async toggleAdminAlertChannel() {
      const whatsapp = document.getElementById('adminAlertChannelWhatsApp');
      const message = document.getElementById('adminAlertChannelsMessage');
      if (!whatsapp || !message || whatsapp.disabled) return;
      const previous = whatsapp.getAttribute('aria-checked') === 'true';
      const next = !previous;
      whatsapp.disabled = true;
      whatsapp.querySelector('[data-switch-label]').textContent = 'Salvando…';
      message.textContent = 'Salvando canais de alerta…';
      try {
          const response = await fetch('/api/admin/usuarios', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'set_alert_channels', whatsapp: next }),
          });
          const payload = await response.json();
          if (!response.ok || !payload.ok || payload.whatsapp !== next) {
              throw new Error(payload.error || 'Não foi possível salvar os canais.');
          }
          this.setAdminAlertChannelState(payload.whatsapp);
          const summary = `WhatsApp ${payload.whatsapp ? 'ligado' : 'desligado'}.`;
          message.textContent = summary;
          showAppConfirmation(summary);
      } catch (error) {
          this.setAdminAlertChannelState(previous);
          message.textContent = error.message || 'Não foi possível salvar os canais.';
      } finally {
          whatsapp.disabled = false;
      }
  },

  async loadAdminUsers() {
      const message = document.getElementById('adminUsersMessage');
      const content = document.getElementById('adminUsersContent');
      if (!message || !content) return;
      message.textContent = 'Carregando usuários e permissões...';
      content.innerHTML = '';
      try {
          const response = await fetch('/api/admin/usuarios');
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao carregar usuários.');
          message.textContent = `${payload.users.length} usuário(s) cadastrado(s).`;
          if (!payload.users.length) {
              content.innerHTML = '<p>Nenhum usuário cadastrado.</p>';
              return;
          }
          content.innerHTML = `<table class="profile-admin-table">
                        <thead><tr><th>Usuário</th><th>Status</th>${true ? '<th>Senha</th>' : ''}${payload.apps.map((app) => `<th>${escapeHtml(app.title)}</th>`).join('')}${(payload.restricted_apps || []).map((app) => `<th title="Acesso multiusuário indisponível até o isolamento dos dados">${escapeHtml(app.title)} 🔒</th>`).join('')}</tr></thead>
                        <tbody>${payload.users.map((user) => `<tr>
                            <td><strong class="profile-admin-user">${escapeHtml(user.name || user.email || 'Usuário')}</strong>${user.name ? `<span class="profile-admin-meta">${escapeHtml(user.email)}</span>` : ''}${user.username ? `<span class="profile-admin-meta">@${escapeHtml(user.username)}</span>` : ''}${user.is_admin ? '<span class="profile-admin-role">Administrador</span>' : ''}<span class="profile-admin-meta">Cadastro: ${escapeHtml(user.created_at ? new Date(user.created_at).toLocaleDateString('pt-BR') : '—')}</span></td>
                            <td data-label="Status"><button type="button" class="profile-admin-status" data-admin-user-status data-user-id="${escapeHtml(user.id)}" data-blocked="${user.is_banned ? 'true' : 'false'}" ${user.is_admin ? 'disabled' : ''}>${user.is_admin ? 'Admin' : (user.is_banned ? 'Reativar' : 'Bloquear')}</button><span class="profile-admin-state">${user.is_banned ? 'Bloqueado' : 'Ativo'}</span></td>
                            <td data-label="Senha"><button type="button" class="profile-admin-status" data-admin-user-password data-user-id="${escapeHtml(user.id)}" data-user-email="${escapeHtml(user.email)}">${user.is_admin ? 'Alterar minha senha' : 'Alterar senha'}</button></td>
                            ${payload.apps.map((app) => `<td data-label="${escapeHtml(app.title)}"><input type="checkbox" aria-label="${escapeHtml(app.title)} para ${escapeHtml(user.email)}" data-admin-user-permission data-user-id="${escapeHtml(user.id)}" data-app-id="${escapeHtml(app.id)}" ${user.permissions.includes(app.id) ? 'checked' : ''} ${user.is_admin ? 'disabled' : ''}></td>`).join('')}
                            ${(payload.restricted_apps || []).map((app) => `<td data-label="${escapeHtml(app.title)}"><span class="profile-admin-restricted" aria-label="Restrito ao administrador" title="Acesso multiusuário indisponível até o isolamento dos dados">Admin</span></td>`).join('')}
                        </tr>`).join('')}</tbody>
                    </table>`;
      } catch (error) {
          message.textContent = error.message || 'Falha ao carregar usuários.';
      }
  },

  showAdminTempSecret(password) {
      const card = document.getElementById('adminTempSecret');
      const value = document.getElementById('adminTempSecretValue');
      if (!card || !value) return;
      value.textContent = password;
      card.hidden = false;
  },

  hideAdminTempSecret() {
      const card = document.getElementById('adminTempSecret');
      const value = document.getElementById('adminTempSecretValue');
      if (value) value.textContent = '';
      if (card) card.hidden = true;
  },

  async createAdminUser(event) {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      const message = document.getElementById('adminUsersMessage');
      const data = new FormData(form);
      const password = String(data.get('password') || '');
      if (password.length < 8 || password.length > 128) { message.textContent = 'A senha deve ter entre 8 e 128 caracteres.'; return; }
      if (password !== data.get('confirmPassword')) { message.textContent = 'As senhas não conferem.'; return; }
      button.disabled = true;
      this.hideAdminTempSecret();
      try {
          const response = await fetch('/api/admin/usuarios', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: data.get('name'), email: data.get('email'), password }),
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao criar usuário.');
          form.reset();
          await this.loadAdminUsers();
          if (payload.temporary_password) this.showAdminTempSecret(payload.temporary_password);
          message.textContent = 'Usuário criado com a senha definida. Libere os módulos abaixo e entregue as credenciais com segurança.';
          showAppConfirmation(message.textContent); message.textContent = '';
      } catch (error) {
          message.textContent = error.message || 'Falha ao criar usuário.';
      } finally {
          form.elements.password.value = '';
          form.elements.confirmPassword.value = '';
          button.disabled = false;
      }
  },

  openAdminPasswordForm(button) {
      const form = document.getElementById('adminPasswordForm');
      if (form.querySelector('[type="submit"]').disabled) return;
      form.reset();
      form.elements.user_id.value = button.dataset.userId;
      document.getElementById('adminPasswordTarget').textContent = button.dataset.userEmail || 'Conta selecionada';
      this.hideAdminTempSecret();
      form.hidden = false;
      form.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      form.elements.password.focus();
  },

  hideAdminPasswordForm() {
      const form = document.getElementById('adminPasswordForm');
      if (!form) return;
      form.reset();
      form.hidden = true;
      document.getElementById('adminPasswordTarget').textContent = '';
  },

  async saveAdminUserPassword(event) {
      event.preventDefault();
      const form = event.currentTarget;
      const message = document.getElementById('adminUsersMessage');
      const data = new FormData(form);
      const password = String(data.get('password') || '');
      if (password.length < 8 || password.length > 128) { message.textContent = 'A senha deve ter entre 8 e 128 caracteres.'; return; }
      if (password !== data.get('confirmPassword')) { message.textContent = 'As senhas não conferem.'; return; }
      const buttons = [...form.querySelectorAll('button')];
      buttons.forEach(button => { button.disabled = true; });
      message.textContent = 'Salvando nova senha...';
      try {
          const response = await fetch('/api/admin/usuarios', {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'set_password', user_id: data.get('user_id'), password }),
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao alterar a senha.');
          this.hideAdminPasswordForm();
          message.textContent = payload.simulated ? 'Troca simulada. O login mock continua fictício.' : 'Senha alterada. Use a nova senha no próximo login.';
          showAppConfirmation(message.textContent); message.textContent = '';
      } catch (error) {
          message.textContent = error.message || 'Falha ao alterar a senha.';
      } finally {
          form.elements.password.value = '';
          form.elements.confirmPassword.value = '';
          buttons.forEach(button => { button.disabled = false; });
      }
  },

  async resetAdminUserPassword(button) {
      if (button.dataset.confirm !== 'true') {
          button.dataset.confirm = 'true';
          button.textContent = 'Confirmar reset';
          window.setTimeout(() => {
              if (button.isConnected && button.dataset.confirm === 'true') {
                  button.dataset.confirm = '';
                  button.textContent = 'Redefinir';
              }
          }, 10000);
          return;
      }
      button.disabled = true;
      this.hideAdminTempSecret();
      const message = document.getElementById('adminUsersMessage');
      try {
          const response = await fetch('/api/admin/usuarios', {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'reset_password', user_id: button.dataset.userId }),
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao redefinir a senha.');
          await this.loadAdminUsers();
          this.showAdminTempSecret(payload.temporary_password);
          message.textContent = 'Senha redefinida. Entregue a nova senha com segurança.';
          showAppConfirmation(message.textContent); message.textContent = '';
      } catch (error) {
          button.dataset.confirm = '';
          button.textContent = 'Redefinir';
          message.textContent = error.message || 'Falha ao redefinir a senha.';
      } finally { button.disabled = false; }
  },

  async saveAdminUserPermission(input) {
      const priorValue = !input.checked;
      input.disabled = true;
      const message = document.getElementById('adminUsersMessage');
      try {
          const response = await fetch('/api/admin/usuarios', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ user_id: input.dataset.userId, app_id: input.dataset.appId, can_access: input.checked }),
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao salvar permissao.');
          message.textContent = 'Permissão atualizada.';
          showAppConfirmation(message.textContent); message.textContent = '';
      } catch (error) {
          input.checked = priorValue;
          message.textContent = error.message || 'Falha ao salvar permissao.';
      } finally {
          input.disabled = false;
      }
  },

  async saveAdminUserStatus(button) {
      const wasBlocked = button.dataset.blocked === 'true';
      const nextBlocked = !wasBlocked;
      const message = document.getElementById('adminUsersMessage');
      button.disabled = true;
      try {
          const response = await fetch('/api/admin/usuarios', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'status', user_id: button.dataset.userId, blocked: nextBlocked }),
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Falha ao atualizar status da conta.');
          button.dataset.blocked = String(nextBlocked);
          button.textContent = nextBlocked ? 'Reativar' : 'Bloquear';
          button.nextElementSibling.textContent = nextBlocked ? 'Bloqueado' : 'Ativo';
          button.setAttribute('aria-label', nextBlocked ? 'Reativar usuário' : 'Bloquear usuário');
          message.textContent = nextBlocked ? 'Conta bloqueada.' : 'Conta reativada.';
          showAppConfirmation(message.textContent); message.textContent = '';
      } catch (error) {
          message.textContent = error.message || 'Falha ao atualizar status da conta.';
      } finally {
          button.disabled = false;
      }
  },
};
