// Écriture JSON atomique : fichier temporaire puis renommage, pour ne jamais laisser un fichier tronqué.
const fs = require('fs');
function writeJsonAtomic(file, data, pretty = true) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, pretty ? 2 : 0));
  fs.renameSync(tmp, file);
}
module.exports = { writeJsonAtomic };
