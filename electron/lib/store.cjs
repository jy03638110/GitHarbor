'use strict';

const fs = require('fs');
const path = require('path');

/** Shared JSON store used by renderer settings and main-process caches. */
class JsonStore {
  constructor(filePath, defaults = {}) {
    this.filePath = filePath;
    this.defaults = defaults;
    this.data = this._load();
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return { ...this.defaults, ...parsed };
    } catch {
      /* first run or corrupted file -> start from defaults */
    }
    return { ...this.defaults };
  }

  getAll() {
    return this.data;
  }

  get(key, fallback) {
    return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : fallback;
  }

  setMany(patch) {
    if (!patch || typeof patch !== 'object') return this.data;
    this.data = { ...this.data, ...patch };
    this._persist();
    return this.data;
  }

  _persist() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[GitHarbor] settings persist failed:', err.message);
    }
  }
}

module.exports = { JsonStore };
