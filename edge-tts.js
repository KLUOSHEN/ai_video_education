// edge-tts.js — 零依赖纯 Node 微软 Edge 免费神经网络语音客户端（Sec-MS-GEC v2 + 服务器时钟自动校准 + 词级时间戳）
"use strict";

const tls = require("node:tls");
const https = require("node:https");
const crypto = require("node:crypto");
const MOTION_SCHEMA = require("./motion-schema");

const HOST = "speech.platform.bing.com";
const BASE_PATH = "/consumer/speech/synthesize/readaloud";
const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "143.0.3650.75";
const CHROMIUM_MAJOR = "143";
const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`;
const WIN_EPOCH_SEC = 11644473600;
const TICKS_PER_MS = 10_000;

const EDGE_VOICES = [
  "zh-CN-XiaoxiaoNeural",
  "zh-CN-YunxiNeural",
  "zh-CN-YunjianNeural",
  "zh-CN-XiaoyiNeural",
  "en-US-AnaNeural",
  "en-US-JennyNeural",
];

// ── Sec-MS-GEC v2 哈希与 CS64 校验常量 ──
const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
  0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];
const SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
  0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
  0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];
const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const SHA256_ADJUSTMENT = 0xc9dc06a7;
const SHA256_BLOCK_CONSTANTS = SHA256_ROUND_CONSTANTS.map((v, i) => (i === 14 ? SHA256_ADJUSTMENT : v));
const SHA256_SIGMA0_ADJ = 0x059c0b80;
const SHA256_SIGMA1_ADJ = 0x000b92c0;

const CS64_COEFFICIENTS = [
  [0xe82e91b1, 0xb32700d0],
  [0x44de24c6, 0x88dff51d],
  [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5],
  [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6],
  [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464],
  [0xbed20560, 0x3c3c74f3],
  [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1],
  [0xcb49e3c6, 0xc5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJ0 = 0xf2f90b1a;
const CS64_ADJ1 = 0x0b1a0000;

function rotr32(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

function rol16(x) {
  const u = x >>> 0;
  return (((u & 0xffff) << 16) | (u >>> 16)) >>> 0;
}

function mul32(a, b) {
  return Math.imul(a >>> 0, b >>> 0) >>> 0;
}

function sigma0(v) {
  const u = v >>> 0;
  return (rotr32(u, 7) ^ rotr32(u, 18) ^ (u >>> 3)) >>> 0;
}

function sigma1(v) {
  const u = v >>> 0;
  return (rotr32(u, 17) ^ rotr32(u, 19) ^ (u >>> 10)) >>> 0;
}

function expandSha256Schedule(words, firstWord = 16) {
  for (let i = firstWord; i < 64; i++) {
    const s1 = sigma1(words[i - 2]);
    const s0 = sigma0(words[i - 15]);
    words[i] = (s1 + words[i - 7] + s0 + words[i - 16]) >>> 0;
  }
}

function sha256Rounds(state, words, firstRound = 0) {
  let [a, b, c, d, e, f, g, h] = state.map((x) => x >>> 0);
  const constants = firstRound === 14 ? SHA256_BLOCK_CONSTANTS : SHA256_ROUND_CONSTANTS;
  for (let i = firstRound; i < 64; i++) {
    const S1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0;
    const ch = (g ^ (e & (f ^ g))) >>> 0;
    const t1 = (h + S1 + ch + constants[i] + words[i]) >>> 0;
    const S0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0;
    const maj = ((a & b) | (c & (a | b))) >>> 0;
    const t2 = (S0 + maj) >>> 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function sha256InitV2(salt7) {
  const words = new Array(64).fill(0);
  words[14] = ((salt7[0] << 16) | (salt7[1] << 8) | salt7[2]) >>> 0;
  words[15] = salt7.readUInt32BE(3);
  for (let index = 16; index < 30; index++) {
    let val = SHA256_SCHEDULE[index - 16] >>> 0;
    if (index - 2 >= 14) {
      const s1 = sigma1(words[index - 2]);
      val = (val + (index === 16 ? (s1 ^ SHA256_SIGMA1_ADJ) >>> 0 : s1)) >>> 0;
    }
    if (index - 7 >= 14) {
      val = (val + words[index - 7]) >>> 0;
    }
    if (index - 15 >= 14) {
      const s0 = sigma0(words[index - 15]);
      val = (val + (index === 29 ? (s0 ^ SHA256_SIGMA0_ADJ) >>> 0 : s0)) >>> 0;
    }
    words[index] = val >>> 0;
  }
  words[30] =
    (sigma1(words[28]) +
      words[23] +
      sigma0(words[15]) +
      words[14] +
      SHA256_ADJUSTMENT -
      SHA256_ROUND_CONSTANTS[14]) >>>
    0;
  expandSha256Schedule(words, 31);
  const working = sha256Rounds(SHA256_STATE, words, 14);
  return SHA256_INITIAL.map((x, idx) => (x + working[idx]) >>> 0);
}

function sha256DigestV2(data) {
  const length = 57 + data.length;
  const tail = data.subarray(7);
  const zeroPadLen = (((55 - length) % 64) + 64) % 64;
  const padded = Buffer.alloc(tail.length + 1 + zeroPadLen + 8, 0);
  tail.copy(padded, 0);
  padded[tail.length] = 0x80;
  padded.writeBigUInt64BE(BigInt(length) * 8n, padded.length - 8);

  let state = sha256InitV2(data.subarray(0, 7));
  for (let off = 0; off < padded.length; off += 64) {
    const words = new Array(64).fill(0);
    for (let j = 0; j < 16; j++) words[j] = padded.readUInt32BE(off + j * 4);
    expandSha256Schedule(words, 16);
    const working = sha256Rounds(state, words, 0);
    state = state.map((x, idx) => (x + working[idx]) >>> 0);
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) out.writeUInt32BE(state[i], i * 4);
  return out;
}

function wordsLe4Even(data) {
  const rem = data.length % 4;
  const padLen = rem === 0 ? 0 : 4 - rem;
  const padded = padLen ? Buffer.concat([data, Buffer.alloc(padLen, 0)]) : data;
  const words = [];
  for (let off = 0; off < padded.length; off += 4) {
    words.push(padded.readUInt32LE(off));
  }
  if (words.length % 2 === 1) words.push(0);
  return words;
}

function cs64DigestV2(data, digest) {
  const keyA = (digest.readUInt32LE(0) | 1) >>> 0;
  const keyB = (digest.readUInt32LE(4) | 1) >>> 0;
  const factors = [mul32(keyA, CS64_FACTOR), mul32(keyB, CS64_FACTOR)];
  const terms = CS64_COEFFICIENTS.map(([coeff], idx) => mul32(coeff, factors[idx % 2]));
  const offsets = CS64_COEFFICIENTS.map(([, off]) => off >>> 0);

  const dataWords = wordsLe4Even(Buffer.concat([Buffer.from([0x00]), data]));
  dataWords.forEach((word, idx) => {
    let term = mul32(word, idx % 2 === 0 ? keyA : keyB);
    let off = mul32(rol16(word), idx % 2 === 0 ? 0xef0569fb : 0xc31713db);
    if (idx === 0) {
      term = (term + mul32(CS64_ADJ0, factors[0])) >>> 0;
      off = (off + CS64_ADJ1) >>> 0;
    }
    terms.push(term);
    offsets.push(off);
  });

  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;

  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i];
    const y = terms[i + 1];

    let t = rol16((offsets[i] + x) >>> 0);
    let q = mul32(t, 0x76f50f34);
    swapAcc = (swapAcc + ((mul32(rol16(q), 0xc3efea97) + q) >>> 0)) >>> 0;

    t = rol16((offsets[i + 1] + y) >>> 0);
    q = mul32(t, 0x1881ce3c);
    swapLast = (mul32(rol16(q), 0x35bd1ec9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    state = (mul32(state, keyA) + x) >>> 0;
    state = mul32(rol16(state), 0xcf98b111);
    state = mul32(rol16(state), 0x87085b9f);
    state = mul32(rol16(state), 0x12ceb96d);
    state = mul32(rol16(state), 0x257e1d83);
    acc = (acc + state) >>> 0;

    t = (mul32(state, keyB) + y) >>> 0;
    t = mul32(rol16(t), 0xa27416f5);
    t = mul32(rol16(t), 0xd38396ff);
    state = mul32(rol16(mul32(rol16(t), 0x7c932b89)), 0xbfa49f69);
    acc = (acc + state) >>> 0;
  }

  const csBuf = Buffer.alloc(8);
  csBuf.writeUInt32LE((swapLast ^ state) >>> 0, 0);
  csBuf.writeUInt32LE((swapAcc ^ acc) >>> 0, 4);
  return csBuf;
}

function generateSecMsGecV2(unixSec) {
  let ticksSec = Math.floor(unixSec) + WIN_EPOCH_SEC;
  ticksSec -= ticksSec % 300;
  const fileTimeTicks = BigInt(ticksSec) * 10000000n;
  const data = Buffer.from(`${fileTimeTicks.toString()}${TRUSTED_CLIENT_TOKEN}`, "ascii");
  const digest = sha256DigestV2(data);
  const cs64 = cs64DigestV2(data, digest);
  return `${cs64.toString("hex").toUpperCase()}-${digest.toString("hex").toUpperCase()}`;
}

// ── 时钟校准与原生 TLS WebSocket 通信 ──

let clockSkewSec = null;
let calibratingPromise = null;

function xmlEscape(str) {
  return String(str || "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function calibrateClockSkew(force = false) {
  if (clockSkewSec !== null && !force) return Promise.resolve(clockSkewSec);
  if (calibratingPromise && !force) return calibratingPromise;

  calibratingPromise = new Promise((resolve) => {
    const req = https.request(
      {
        hostname: HOST,
        port: 443,
        method: "GET",
        path: `${BASE_PATH}/voices/list?trustedclienttoken=${TRUSTED_CLIENT_TOKEN}`,
        headers: {
          "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR}.0.0.0`,
        },
        timeout: 8000,
      },
      (res) => {
        res.resume();
        const dateHdr = res.headers.date;
        if (dateHdr) {
          const serverMs = Date.parse(dateHdr);
          if (Number.isFinite(serverMs)) {
            clockSkewSec = (serverMs - Date.now()) / 1000;
          }
        }
        if (clockSkewSec === null) clockSkewSec = 0;
        resolve(clockSkewSec);
      },
    );
    req.on("error", () => {
      if (clockSkewSec === null) clockSkewSec = 0;
      resolve(clockSkewSec);
    });
    req.on("timeout", () => {
      req.destroy();
      if (clockSkewSec === null) clockSkewSec = 0;
      resolve(clockSkewSec);
    });
    req.end();
  }).finally(() => {
    calibratingPromise = null;
  });

  return calibratingPromise;
}

function getCalibratedUnixSec() {
  return Date.now() / 1000 + (clockSkewSec || 0);
}

function jsDateString() {
  return new Date(getCalibratedUnixSec() * 1000)
    .toUTCString()
    .replace("GMT", "GMT+0000 (Coordinated Universal Time)");
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  const maskKey = crypto.randomBytes(4);
  let header;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x81;
    header[1] = 0x80 | len;
    maskKey.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
    maskKey.copy(header, 4);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
    maskKey.copy(header, 10);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ maskKey[i & 3];
  return Buffer.concat([header, masked]);
}

function encodeWsControlFrame(opcode, payload = Buffer.alloc(0)) {
  const maskKey = crypto.randomBytes(4);
  const len = Math.min(125, payload.length);
  const header = Buffer.alloc(6);
  header[0] = 0x80 | (opcode & 0x0f);
  header[1] = 0x80 | len;
  maskKey.copy(header, 2);
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ maskKey[i & 3];
  return Buffer.concat([header, masked]);
}

function synthesizeOnce(
  text,
  { voice = "zh-CN-XiaoxiaoNeural", rate = "+6%", pitch = "+0Hz", volume = "+0%", timeoutMs = 25000 } = {},
) {
  return new Promise((resolve, reject) => {
    const connId = crypto.randomUUID().replace(/-/g, "");
    const wsKey = crypto.randomBytes(16).toString("base64");
    const muid = crypto.randomBytes(16).toString("hex").toUpperCase();
    const gec = generateSecMsGecV2(getCalibratedUnixSec());
    const pathUrl =
      `${BASE_PATH}/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
      `&ConnectionId=${connId}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

    let settled = false;
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch {}
      reject(err);
    };

    const socket = tls.connect({
      host: HOST,
      port: 443,
      servername: HOST,
    });

    const timer = setTimeout(() => {
      finishErr(new Error("Edge-TTS 连接或合成超时"));
    }, timeoutMs);

    let upgraded = false;
    let recvBuf = Buffer.alloc(0);
    let fragOpcode = 0;
    let fragChunks = [];
    const audioChunks = [];
    const wordBoundaries = [];

    socket.on("secureConnect", () => {
      const upgradeReq = [
        `GET ${pathUrl} HTTP/1.1`,
        `Host: ${HOST}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Key: ${wsKey}`,
        "Sec-WebSocket-Version: 13",
        "Pragma: no-cache",
        "Cache-Control: no-cache",
        "Origin: chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR}.0.0.0`,
        "Accept-Encoding: gzip, deflate, br, zstd",
        "Accept-Language: en-US,en;q=0.9",
        `Cookie: muid=${muid};`,
        "",
        "",
      ].join("\r\n");
      socket.write(upgradeReq);
    });

    function handleMessage(opcode, data) {
      if (opcode === 0x01) {
        const str = data.toString("utf8");
        const sep = str.indexOf("\r\n\r\n");
        if (sep < 0) return;
        const hdrBlock = str.slice(0, sep);
        const body = str.slice(sep + 4);
        if (hdrBlock.includes("Path:audio.metadata")) {
          try {
            const parsed = JSON.parse(body);
            for (const item of parsed.Metadata || []) {
              if (item.Type === "WordBoundary" && item.Data) {
                const startMs = Math.round((item.Data.Offset || 0) / TICKS_PER_MS);
                const durMs = Math.round((item.Data.Duration || 0) / TICKS_PER_MS);
                const word = item.Data.text?.Text || "";
                if (word) wordBoundaries.push({ text: word, startMs, endMs: startMs + Math.max(20, durMs) });
              }
            }
          } catch {}
        } else if (hdrBlock.includes("Path:turn.end")) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { socket.write(encodeWsControlFrame(0x08)); socket.end(); } catch {}
          const mp3Buf = Buffer.concat(audioChunks);
          if (mp3Buf.length < 256) {
            return reject(new Error("Edge-TTS 未返回有效音频数据"));
          }
          const parsedMs = MOTION_SCHEMA.parseMp3DurationMs(mp3Buf);
          const cbrMs = Math.round((mp3Buf.length * 8 * 1000) / 48000);
          const durationMs = parsedMs > 0 ? parsedMs : cbrMs;
          const maxEnd = Math.max(
            durationMs,
            wordBoundaries.length ? wordBoundaries[wordBoundaries.length - 1].endMs : 1,
          );
          const wordTimings = wordBoundaries.map((w) => ({
            text: w.text,
            startRatio: Number(Math.min(1, Math.max(0, w.startMs / maxEnd)).toFixed(4)),
            endRatio: Number(Math.min(1, Math.max(0, w.endMs / maxEnd)).toFixed(4)),
          }));
          resolve({ buf: mp3Buf, durationMs, wordTimings });
        }
      } else if (opcode === 0x02) {
        if (data.length < 2) return;
        const hdrLen = data.readUInt16BE(0);
        if (2 + hdrLen > data.length) return;
        const hdrStr = data.subarray(2, 2 + hdrLen).toString("utf8");
        const audioPart = data.subarray(2 + hdrLen);
        if (hdrStr.includes("Path:audio") && audioPart.length > 0) {
          audioChunks.push(audioPart);
        }
      } else if (opcode === 0x09) {
        try { socket.write(encodeWsControlFrame(0x0a, data)); } catch {}
      } else if (opcode === 0x08) {
        if (!settled) finishErr(new Error("Edge-TTS 连接提前关闭"));
      }
    }

    function drainWsFrames() {
      while (recvBuf.length >= 2) {
        const b0 = recvBuf[0];
        const b1 = recvBuf[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (recvBuf.length < 4) return;
          payloadLen = recvBuf.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (recvBuf.length < 10) return;
          payloadLen = Number(recvBuf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskBytes = masked ? 4 : 0;
        if (recvBuf.length < offset + maskBytes + payloadLen) return;

        let payload = recvBuf.subarray(offset + maskBytes, offset + maskBytes + payloadLen);
        if (masked) {
          const mk = recvBuf.subarray(offset, offset + 4);
          payload = Buffer.from(payload);
          for (let i = 0; i < payload.length; i++) payload[i] ^= mk[i & 3];
        }
        recvBuf = recvBuf.subarray(offset + maskBytes + payloadLen);

        if (opcode >= 0x08) {
          handleMessage(opcode, payload);
        } else if (opcode !== 0) {
          if (fin) {
            handleMessage(opcode, payload);
          } else {
            fragOpcode = opcode;
            fragChunks = [payload];
          }
        } else if (fragOpcode) {
          fragChunks.push(payload);
          if (fin) {
            const full = Buffer.concat(fragChunks);
            const op = fragOpcode;
            fragOpcode = 0;
            fragChunks = [];
            handleMessage(op, full);
          }
        }
      }
    }

    socket.on("data", (chunk) => {
      recvBuf = Buffer.concat([recvBuf, chunk]);
      if (!upgraded) {
        const hdrEnd = recvBuf.indexOf("\r\n\r\n");
        if (hdrEnd < 0) return;
        const rawHdr = recvBuf.subarray(0, hdrEnd).toString("utf8");
        recvBuf = recvBuf.subarray(hdrEnd + 4);
        const statusLine = rawHdr.split("\r\n")[0] || "";
        const dateMatch = rawHdr.match(/^Date:\s*(.+)$/im);
        if (dateMatch) {
          const srvMs = Date.parse(dateMatch[1].trim());
          if (Number.isFinite(srvMs)) clockSkewSec = (srvMs - Date.now()) / 1000;
        }
        if (!statusLine.includes("101")) {
          const err = new Error(`Edge-TTS 握手返回: ${statusLine}`);
          err.statusCode = Number((statusLine.match(/\s(\d{3})\s/) || [])[1] || 0);
          return finishErr(err);
        }
        upgraded = true;

        const ts = jsDateString();
        const cfgMsg =
          `X-Timestamp:${ts}\r\n` +
          "Content-Type:application/json; charset=utf-8\r\n" +
          "Path:speech.config\r\n\r\n" +
          '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n';
        socket.write(encodeWsTextFrame(cfgMsg));

        const reqId = crypto.randomUUID().replace(/-/g, "");
        const xmlLang = /^[a-z]{2}-[a-z]{2}/i.test(voice) ? voice.slice(0, 5) : "zh-CN";
        const ssml =
          `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${xmlLang}'>` +
          `<voice name='${voice}'>` +
          `<prosody pitch='${pitch}' rate='${rate}' volume='${volume}'>${xmlEscape(text)}</prosody>` +
          `</voice></speak>`;
        const ssmlMsg =
          `X-RequestId:${reqId}\r\n` +
          "Content-Type:application/ssml+xml\r\n" +
          `X-Timestamp:${ts}Z\r\n` +
          `Path:ssml\r\n\r\n${ssml}`;
        socket.write(encodeWsTextFrame(ssmlMsg));
      }
      drainWsFrames();
    });

    socket.on("error", finishErr);
    socket.on("end", () => {
      if (!settled) finishErr(new Error("Edge-TTS 连接结束但未收到完整音频"));
    });
  });
}

async function synthesizeEdgeTts(text, opts = {}) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) throw new Error("Edge-TTS 文本为空");
  await calibrateClockSkew(false);

  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await synthesizeOnce(clean, opts);
    } catch (err) {
      lastErr = err;
      if (err && err.statusCode === 403) {
        await calibrateClockSkew(true);
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr || new Error("Edge-TTS 合成失败");
}

module.exports = {
  EDGE_VOICES,
  generateSecMsGecV2,
  calibrateClockSkew,
  synthesizeEdgeTts,
};
