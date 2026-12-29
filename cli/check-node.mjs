const [major, minor, patch] = process.versions.node.split('.').map(Number)
const meets = (m,p) => minor > m || minor === m && patch >= p
if (!(major === 24 && meets(22,3) || major === 26 && meets(13,1) || major > 26)) {
  console.error('harnessEye requires Node.js ^24.22.3 or >=26.13.1, found ' + process.version)
  process.exit(1)
}
