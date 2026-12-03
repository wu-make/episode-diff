let worker = null,
  nextId = 0;
const pending = new Map();
function start() {
  worker = new Worker(new URL("./data.worker.js", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.error) p.reject(new Error(data.error));
    else p.resolve(data.output);
  };
  worker.onerror = (event) => {
    const error = new Error(
      "数据工具中断，请刷新页面并重新导入。\nThe data worker stopped. Reload and import your recordings again.",
    );
    for (const p of pending.values()) p.reject(error);
    pending.clear();
    console.error(event.message);
  };
}
export function request(type, payload) {
  return new Promise((resolve, reject) => {
    if (!worker) start();
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, payload });
  });
}
