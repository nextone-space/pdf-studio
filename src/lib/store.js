/** Files handed from the home page to a tool. */
export const store = {
  files: [],
  take(pred) { const m = this.files.filter(pred); if (m.length) this.files = this.files.filter((f) => !pred(f)); return m; },
};
