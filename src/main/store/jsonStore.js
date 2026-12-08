import fs from 'fs'
import path from 'path'

// 通用 JSON 文件存储：启动时同步加载进内存，写操作改内存后防抖落盘（写临时文件再 rename，保证原子性）
export class JsonFile {
  constructor(filePath, defaultData) {
    this.filePath = filePath
    this.data = this._load(defaultData)
    this._flushTimer = null
  }

  _load(defaultData) {
    let raw
    try {
      raw = fs.readFileSync(this.filePath, 'utf-8')
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
      // 文件不存在（首次启动等正常情况）：创建默认文件
      const dir = path.dirname(this.filePath)
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(this.filePath, JSON.stringify(defaultData, null, 2), 'utf-8')
      return defaultData
    }

    try {
      return JSON.parse(raw)
    } catch (err) {
      // 文件存在但解析失败（损坏/被截断等异常情况）：备份损坏文件后再回退到默认值，
      // 避免把用户已有数据静默覆盖丢失
      try {
        fs.copyFileSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`)
      } catch {
        // 备份失败也不应阻塞应用启动
      }
      fs.writeFileSync(this.filePath, JSON.stringify(defaultData, null, 2), 'utf-8')
      return defaultData
    }
  }

  scheduleFlush() {
    if (this._flushTimer) clearTimeout(this._flushTimer)
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null
      this.flushNow()
    }, 300)
  }

  flushNow() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer)
      this._flushTimer = null
    }
    const dir = path.dirname(this.filePath)
    fs.mkdirSync(dir, { recursive: true })
    const tmpPath = `${this.filePath}.tmp`
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8')
    fs.renameSync(tmpPath, this.filePath)
  }
}
