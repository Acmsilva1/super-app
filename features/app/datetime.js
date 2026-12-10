/** Métodos do SuperApp: datetime. Aplicados ao protótipo em superApp.js. */
export const datetimeMethods = {
  getBrazilDateIsoFrom(dateInput) {
      const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
      const fmt = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
      });
      return fmt.format(d);
  },

  getBrazilNowDateTime() {
      const fmt = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
      });
      const parts = fmt.formatToParts(new Date());
      const map = {};
      parts.forEach((p) => { map[p.type] = p.value; });
      return {
          date: `${map.year}-${map.month}-${map.day}`,
          time: `${map.hour}:${map.minute}`
      };
  },

  getFinanceiroDateTimeLocalValue(dateInput) {
      if (!dateInput) {
          const now = this.getBrazilNowDateTime();
          return `${now.date}T${now.time}`;
      }
      const raw = String(dateInput).trim();
      if (!raw) {
          const now = this.getBrazilNowDateTime();
          return `${now.date}T${now.time}`;
      }
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) {
          return raw.slice(0, 16);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
          return `${raw}T12:00`;
      }
      const date = new Date(raw);
      if (Number.isNaN(date.getTime())) {
          const now = this.getBrazilNowDateTime();
          return `${now.date}T${now.time}`;
      }
      const fmt = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
      });
      const parts = fmt.formatToParts(date);
      const map = {};
      parts.forEach((p) => { map[p.type] = p.value; });
      return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
  },

  getFinanceiroIsoFromDateTimeLocal(value) {
      const raw = String(value || '').trim();
      const m = raw.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
      if (!m) return null;
      const year = Number(m[1].slice(0, 4));
      const month = Number(m[1].slice(5, 7));
      const day = Number(m[1].slice(8, 10));
      const hour = Number(m[2]);
      const minute = Number(m[3]);
      const second = Number(m[4] || 0);
      const utc = new Date(Date.UTC(year, month - 1, day, hour + 3, minute, second, 0));
      if (Number.isNaN(utc.getTime())) return null;
      return utc.toISOString();
  },

  addDaysToIso(isoDate, amount) {
      const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return isoDate;
      const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      dt.setUTCDate(dt.getUTCDate() + amount);
      return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dt.getUTCDate()).padStart(2, '0');
  },

  normalizeIsoDate(v) {
      const t = String(v || '').trim();
      if (!t) return null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
      const br = t.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})$/);
      if (br) return `${br[3]}-${br[2]}-${br[1]}`;
      return null;
  },
};
