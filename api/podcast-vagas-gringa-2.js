// Episode 2 audio embedded as base64 in parts: GitHub connector cannot push binary
// files and rejects large bodies; muse.ai media URL returns 403 on hotlink.
import p1 from "./_podcast-vagas-2-part1.js";
import p2 from "./_podcast-vagas-2-part2.js";
import p3 from "./_podcast-vagas-2-part3.js";
import p4 from "./_podcast-vagas-2-part4.js";
import p5 from "./_podcast-vagas-2-part5.js";
import p6 from "./_podcast-vagas-2-part6.js";
import p7 from "./_podcast-vagas-2-part7.js";
import p8 from "./_podcast-vagas-2-part8.js";
import p9 from "./_podcast-vagas-2-part9.js";
import p10 from "./_podcast-vagas-2-part10.js";
const buf = Buffer.from(p1+p2+p3+p4+p5+p6+p7+p8+p9+p10, "base64");
export default function handler(req, res) {
  const range = req.headers.range;
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : buf.length - 1;
    if (isNaN(start) || start < 0) start = 0;
    if (isNaN(end) || end >= buf.length) end = buf.length - 1;
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${buf.length}`);
    res.setHeader("Content-Length", end - start + 1);
    res.end(buf.subarray(start, end + 1));
  } else {
    res.statusCode = 200;
    res.setHeader("Content-Length", buf.length);
    res.end(buf);
  }
}
