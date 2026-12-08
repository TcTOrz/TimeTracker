# 本机 nvm-windows 默认激活的是 Node 14（不支持 ||= 等新语法，会导致 electron-vite 崩溃）。
# 这个脚本临时把 Node 20 目录插到 PATH 前面再启动 dev，不依赖手动切换 nvm。
Set-Location -Path $PSScriptRoot

$nvmHome = $env:NVM_HOME
if ($nvmHome) {
  $node20 = Get-ChildItem $nvmHome -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like 'v20.*' } |
    Sort-Object Name -Descending |
    Select-Object -First 1
  if ($node20) {
    $env:Path = "$($node20.FullName);" + $env:Path
  }
}
node -v
npm run dev
