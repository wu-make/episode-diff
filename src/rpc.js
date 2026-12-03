let worker = null,
  nextId = 0;
const pending = new Map();
function start() {
  const current = new Worker(new URL("./data.worker.js", import.meta.url), {
    type: "module",
  });
  worker = current;
  current.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.error) p.reject(new Error(data.error));
    else p.resolve(data.output);
  };
  current.onerror = (event) => {
    if (worker !== current) return;
    current.terminate();
    worker = null;
    const error = new Error(
      "数据读取中断，请重试。已打开的本地录制需要重新导入。\nThe data worker stopped. Retry the example or reimport your local recordings.",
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
