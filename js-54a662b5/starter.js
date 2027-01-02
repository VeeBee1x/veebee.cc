// A worker that only starts the graphics driver (see main.js).
try { new OffscreenCanvas(1, 1).getContext('webgl2', { powerPreference: 'high-performance' }); } catch { /* the page finds out by itself */ }
postMessage(0);
