// Runs FFmpeg (the same program the Colab notebooks used) inside the browser, away from the page so it stays smooth.
importScripts('ffmpeg-core.js');
let core = null, logs = [];
async function getWasm() {
  const r = await fetch('ffmpeg-core.bin'); if (!r.ok) throw new Error('Could not load the converter. Check the internet once, then it works offline.');
  let b = await r.arrayBuffer(); const h = new Uint8Array(b, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();   // stored packed: GitHub takes at most 25 MB per file
  return b;
}
async function start() {
  if (core) return;                                  // the page starts a new worker every 15 songs, which gives the memory back
  const wasmBinary = await getWasm();
  core = await createFFmpegCore({ wasmBinary, mainScriptUrlOrBlob: 'ffmpeg-core.js#' + btoa(JSON.stringify({ wasmURL: 'ffmpeg-core.bin', workerURL: '' })) });
  core.setLogger(l => { logs.push(l.message); if (logs.length > 400) logs.splice(0, 200); });
}
function run(args) { logs = []; core.setTimeout(-1); core.exec(...args); const r = core.ret; core.reset(); return r; }
const rm = f => { try { core.FS.unlink(f); } catch (e) {} };
self.onmessage = async e => {
  const j = e.data;
  try {
    await start(); if (j.warm) return postMessage({ id: j.id, warm: true });
    const inp = 'in.' + (j.ext || 'mp3');
    core.FS.writeFile(inp, new Uint8Array(await j.file.arrayBuffer()));
    run(['-hide_banner', '-i', inp]);                // prints what the file is
    const txt = logs.join('\n'), d = txt.match(/Duration: (\d+):(\d+):([\d.]+)/), a = txt.match(/Audio: (\w+)/);
    if (!a) throw new Error(/drm|encrypt/i.test(txt) ? 'Protected file' : 'No sound found in this file');
    if (!d) throw new Error('Could not read its length');
    const len = +d[1] * 3600 + +d[2] * 60 + +d[3], copy = a[1] === 'aac' && /^(m4r|m4a|mp4)$/.test(j.ext);   // already AAC: cut without losing quality
    const cuts = []; if (j.split) for (let s = 0, n = 1; s < len; s += j.split, n++) { if (n > 1 && len - s < 3) break; cuts.push([s, Math.min(j.split, len - s), n]); } else cuts.push([0, len, 0]);
    postMessage({ id: j.id, info: { len, parts: cuts.length, copy } });
    for (const [s, t, n] of cuts) {
      const title = j.title + (n ? ' - part ' + n : '');
      // A clip has to stay under 30 seconds, so a full 30 is ended a tenth of a second early
      const args = ['-hide_banner', '-ss', String(s), '-i', inp, ...(n ? ['-t', String(Math.max(.5, t - (t >= j.split ? .1 : 0)))] : []), '-map', '0:a:0', '-vn', '-sn', '-dn', ...(copy ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k']), '-metadata', 'title=' + title, '-f', 'ipod', '-movflags', '+faststart', 'out.m4r'];
      if (run(args) !== 0) throw new Error((logs.filter(x => /error|invalid/i.test(x)).pop() || 'Could not convert').slice(0, 120));
      const out = core.FS.readFile('out.m4r'); rm('out.m4r'); if (out.length < 500) throw new Error('Could not convert');
      const buf = out.slice().buffer; postMessage({ id: j.id, part: n, dur: t, buf }, [buf]);
    }
    rm(inp); postMessage({ id: j.id, done: true });
  } catch (err) {
    const m = String(err && err.message || err); core = null;                                    // start clean after any trouble
    postMessage({ id: j.id, error: /memory|OOM|out of bounds/i.test(m) ? 'Not enough memory for this file' : m });
  }
};
