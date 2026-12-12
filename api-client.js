/**
 * Lapoire POS — Cloudflare Worker + D1 Client Adapter
 * ใช้แทน Supabase Client โดยรองรับคำสั่ง db.from(...) และ db.channel(...) เดิมทั้งหมด
 *
 * วิธีตั้งค่า:
 * 1. Deploy Cloudflare Worker จากโฟลเดอร์ cloudflare-api/
 * 2. นำ URL ของ Worker (เช่น "https://lapoire-api.yourname.workers.dev") มาใส่ใน API_URL ด้านล่าง
 */
const API_URL = "https://lapoire-api.lapoire168.workers.dev";

class CloudflareQueryBuilder {
  constructor(table) {
    this._table = table;
    this._action = 'select';
    this._select = '*';
    this._filters = [];
    this._order = [];
    this._limit = null;
    this._single = false;
    this._maybeSingle = false;
    this._payload = null;
  }

  select(columns = '*') {
    this._select = columns;
    return this;
  }

  insert(payload) {
    this._action = 'insert';
    this._payload = payload;
    return this;
  }

  upsert(payload) {
    this._action = 'upsert';
    this._payload = payload;
    return this;
  }

  update(payload) {
    this._action = 'update';
    this._payload = payload;
    return this;
  }

  delete() {
    this._action = 'delete';
    return this;
  }

  eq(col, val) {
    this._filters.push({ op: 'eq', col, val });
    return this;
  }

  neq(col, val) {
    this._filters.push({ op: 'neq', col, val });
    return this;
  }

  gte(col, val) {
    this._filters.push({ op: 'gte', col, val });
    return this;
  }

  lte(col, val) {
    this._filters.push({ op: 'lte', col, val });
    return this;
  }

  gt(col, val) {
    this._filters.push({ op: 'gt', col, val });
    return this;
  }

  lt(col, val) {
    this._filters.push({ op: 'lt', col, val });
    return this;
  }

  in(col, val) {
    this._filters.push({ op: 'in', col, val });
    return this;
  }

  order(col, opts = {}) {
    this._order.push({ col, ascending: opts.ascending !== false });
    return this;
  }

  limit(n) {
    this._limit = n;
    return this;
  }

  single() {
    this._single = true;
    return this;
  }

  maybeSingle() {
    this._maybeSingle = true;
    return this;
  }

  async _execute() {
    if (!API_URL || API_URL.includes('REPLACE_WITH_YOUR_SUBDOMAIN')) {
      return {
        data: null,
        error: { message: 'กรุณาตั้งค่า API_URL ของ Cloudflare Worker ในไฟล์ api-client.js ก่อนใช้งาน' },
      };
    }

    try {
      const response = await fetch(`${API_URL.replace(/\/+$/, '')}/api/db`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: this._action,
          table: this._table,
          select: this._select,
          filters: this._filters,
          order: this._order,
          limit: this._limit,
          single: this._single,
          maybeSingle: this._maybeSingle,
          payload: this._payload,
        }),
      });

      const json = await response.json();
      if (!response.ok && !json.error) {
        return { data: null, error: { message: `HTTP ${response.status}` } };
      }
      return json;
    } catch (err) {
      return { data: null, error: { message: err.message || 'Network error' } };
    }
  }

  then(resolve, reject) {
    return this._execute().then(resolve, reject);
  }
}

class CloudflarePollingChannel {
  constructor() {
    this._listeners = [];
    this._timer = null;
  }

  on(_event, config, callback) {
    this._listeners.push({ config, callback });
    return this;
  }

  subscribe() {
    this._timer = setInterval(async () => {
      for (const { config, callback } of this._listeners) {
        if (!config || !config.table) continue;
        let q = db.from(config.table).select('*');
        if (config.filter && config.filter.includes('=eq.')) {
          const [col, val] = config.filter.split('=eq.');
          q = q.eq(col, val);
        }
        const { data } = await q.maybeSingle();
        if (data) {
          callback({ new: data });
        }
      }
    }, 5000);

    return {
      unsubscribe: () => {
        if (this._timer) {
          clearInterval(this._timer);
          this._timer = null;
        }
      },
    };
  }
}

const db = {
  from(table) {
    return new CloudflareQueryBuilder(table);
  },
  channel(_name) {
    return new CloudflarePollingChannel();
  },
};
