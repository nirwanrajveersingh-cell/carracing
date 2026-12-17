const fs=require('fs');
const t=fs.readFileSync('src/template.html','utf8');
const three=fs.readFileSync('node_modules/three/build/three.min.js','utf8');
const game=fs.readFileSync('src/game.js','utf8');
// use function replacers so "$" sequences in the code are not interpreted
const out=t.replace('/*__THREE__*/',()=>three).replace('/*__GAME__*/',()=>game);
fs.writeFileSync('www/index.html',out);
console.log('built',(out.length/1024).toFixed(0)+' KB');
