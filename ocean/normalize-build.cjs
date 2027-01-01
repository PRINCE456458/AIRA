// Normalize trailing whitespace in bundled GLSL template literals for clean diffs.
const fs=require('node:fs'),path=require('node:path');
const p=path.resolve(__dirname,'../public/static/ocean/ocean.js');
fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(/[\t ]+$/gm,''));
